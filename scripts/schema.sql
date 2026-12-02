CREATE TABLE IF NOT EXISTS bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booked_date date NOT NULL UNIQUE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  amount_cents integer NOT NULL DEFAULT 5000 CHECK (amount_cents > 0),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  revision integer NOT NULL DEFAULT 1
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'accounts' AND column_name = 'role') THEN
    ALTER TABLE accounts ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();
    ALTER TABLE sessions ADD COLUMN account_id uuid;
    UPDATE sessions SET account_id = accounts.id FROM accounts WHERE sessions.role = accounts.role;
    ALTER TABLE sessions DROP CONSTRAINT sessions_role_fkey;
    ALTER TABLE accounts DROP CONSTRAINT accounts_pkey;
    ALTER TABLE accounts ADD PRIMARY KEY (id);
    ALTER TABLE sessions DROP COLUMN role;
    ALTER TABLE accounts DROP COLUMN role;
    ALTER TABLE sessions ALTER COLUMN account_id SET NOT NULL;
    ALTER TABLE sessions ADD CONSTRAINT sessions_account_id_fkey FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  revision integer NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS login_limits (
  client_hash text PRIMARY KEY,
  attempts integer NOT NULL,
  window_started_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booked_date date NOT NULL UNIQUE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  event_type text NOT NULL CHECK (event_type IN ('Compleanno', 'Evento CVA', 'Evento esterno')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One-time role assignment; subsequent startups preserve administrator choices.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='accounts' AND column_name='access_role') THEN
    ALTER TABLE accounts ADD COLUMN access_role text NOT NULL DEFAULT 'viewer' CHECK (access_role IN ('admin','viewer'));
    UPDATE accounts SET access_role='admin' WHERE lower(username) IN ('alessio','filippo');
    IF NOT EXISTS (SELECT 1 FROM accounts WHERE access_role='admin') THEN
      UPDATE accounts SET access_role='admin' WHERE id=(SELECT id FROM accounts ORDER BY username LIMIT 1);
    END IF;
  END IF;
END $$;

ALTER TABLE events ADD COLUMN IF NOT EXISTS phone text NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN IF NOT EXISTS start_time time;
ALTER TABLE events ADD COLUMN IF NOT EXISTS end_time time;
ALTER TABLE events ADD COLUMN IF NOT EXISTS amount_cents integer NOT NULL DEFAULT 0 CHECK (amount_cents >= 0);
ALTER TABLE events ADD COLUMN IF NOT EXISTS deposit_cents integer NOT NULL DEFAULT 0 CHECK (deposit_cents >= 0 AND deposit_cents <= amount_cents);
ALTER TABLE events ADD COLUMN IF NOT EXISTS paid_at timestamptz;
ALTER TABLE events DROP CONSTRAINT IF EXISTS events_event_type_check;
UPDATE events SET event_type='Altro', description=CASE WHEN description='' THEN 'Evento esterno' ELSE description END WHERE event_type='Evento esterno';
ALTER TABLE events ADD CONSTRAINT events_event_type_check CHECK (event_type IN ('Compleanno','Evento CVA','Laurea','Riunione','Cena','Altro','Milan club','Osteria Pierantonio','Riunione comitato terremoto','Consiglio di quartiere'));
ALTER TABLE events DROP CONSTRAINT IF EXISTS events_booked_date_key;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='events_time_valid' AND conrelid='events'::regclass) THEN
    ALTER TABLE events ADD CONSTRAINT events_time_valid CHECK ((start_time IS NULL AND end_time IS NULL) OR (start_time IS NOT NULL AND end_time IS NOT NULL AND start_time < end_time));
    ALTER TABLE events ADD CONSTRAINT events_no_overlap EXCLUDE USING gist (tsrange(booked_date + coalesce(start_time, time '00:00'), booked_date + coalesce(end_time, time '24:00'), '[)') WITH &&);
  END IF;
END $$;

ALTER TABLE events ADD COLUMN IF NOT EXISTS cleaning_booked boolean NOT NULL DEFAULT false;

-- Support overnight reservations; range ends on the following date when needed.
ALTER TABLE events DROP CONSTRAINT IF EXISTS events_time_valid;
ALTER TABLE events ADD CONSTRAINT events_time_valid CHECK ((start_time IS NULL AND end_time IS NULL) OR (start_time IS NOT NULL AND end_time IS NOT NULL AND start_time <> end_time));
ALTER TABLE events DROP CONSTRAINT IF EXISTS events_no_overlap;
ALTER TABLE events ADD CONSTRAINT events_no_overlap EXCLUDE USING gist (
  tsrange(booked_date + coalesce(start_time,time '00:00'),
    booked_date + coalesce(end_time,time '24:00') + CASE WHEN end_time < start_time THEN interval '1 day' ELSE interval '0 days' END, '[)') WITH &&
);

-- Date lookup and monthly ordering, plus bounded cleanup scans during sign-in.
CREATE INDEX IF NOT EXISTS events_date_time_idx ON events (booked_date, start_time ASC NULLS FIRST, id);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions (expires_at);
CREATE INDEX IF NOT EXISTS login_limits_window_idx ON login_limits (window_started_at);
