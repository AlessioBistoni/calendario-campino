"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSession, endSession, requireAccount, requireAdmin } from "@/lib/auth";
import { eventFinance, validTimes } from "@/lib/event-fields";
import { db } from "@/lib/db";
import { allowPasswordAttempt } from "@/lib/auth-limits";
import { managementPath, validEventType, type BookingKind, type EventType } from "@/lib/reservations";
import { todayInRome, validDate } from "@/lib/dates";
import { dummyPasswordHash, hashPassword, needsPasswordUpgrade, validPassword, validUsername, verifyPassword } from "@/lib/password.mjs";

export type FormState = { error?: string; success?: string; booking?: { name: string; day: string; eventType?: EventType } };

function field(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

export async function book(_state: FormState, form: FormData): Promise<FormState> {
  return reserve("campino", form);
}

export async function bookEvent(_state: FormState, form: FormData): Promise<FormState> {
  return reserve("eventi", form);
}

async function reserve(kind: BookingKind, form: FormData): Promise<FormState> {
  const account = await requireAdmin();
  const eventType = field(form, "eventType");
  if (kind === "eventi" && !validEventType(eventType)) return { error: "Seleziona una tipologia di evento." };
  const name = field(form, "name").trim().replace(/\s+/gu, " ");
  const day = field(form, "day");
  if (name.length < 2 || name.length > 80 || /[\p{Cc}\p{Cf}]/u.test(name)) {
    return { error: "Inserisci un nome valido da 2 a 80 caratteri." };
  }
  if (!validDate(day) || day < todayInRome()) return { error: "Scegli una data da oggi in poi." };
  const phone = field(form, "phone").trim();
  const description = field(form, "description").trim();
  const start = field(form, "start");
  const end = field(form, "end");
  const finance = kind === "eventi" ? eventFinance(form) : null;
  if (kind === "eventi") {
    if (!/^[+\d ()-]{6,30}$/.test(phone) || phone.replace(/\D/g, "").length < 6) return { error: "Inserisci un numero di telefono valido." };
    if (description.length > 2000 || (eventType === "Altro" && !description)) return { error: "Per Altro specifica l’evento nella descrizione (massimo 2000 caratteri)." };
    if (!validTimes(start, end)) return { error: "Inserisci orari validi e diversi. Se la fine precede l’inizio, si intende il giorno dopo." };
    if (!finance) return { error: "Controlla prezzo e acconto: l’acconto ricevuto deve essere maggiore di zero e non superare il prezzo." };
  }
  try {
    const result = kind === "eventi"
      ? await db().query(
          `INSERT INTO events (name, booked_date, event_type, phone, description, start_time, end_time, amount_cents, deposit_cents, paid_at, cleaning_booked)
           SELECT $1, $2::date, $3, $6, $7, $8::time, $9::time, $10, $11, CASE WHEN $12 THEN now() ELSE NULL END, $13
           FROM accounts WHERE id = $4 AND revision = $5 AND access_role='admin'`,
          [name, day, eventType, account.id, account.revision, phone, description, start, end, finance!.amount, finance!.deposit, finance!.paid, finance!.cleaning],
        )
      : await db().query(
          `INSERT INTO bookings (name, booked_date)
           SELECT $1, $2::date FROM accounts WHERE id = $3 AND revision = $4 AND access_role='admin'
           ON CONFLICT (booked_date) DO NOTHING`,
          [name, day, account.id, account.revision],
        );
    if (!result.rowCount) return { error: "Data non disponibile. Scegli un altro giorno o accedi di nuovo." };
  } catch (error) {
    if ((error as { code?: string }).code === "23P01") return { error: "Il CVA è già prenotato in questo intervallo. Scegli un altro orario." };
    console.error("Salvataggio prenotazione", error instanceof Error ? error.name : "Errore");
    return { error: "Salvataggio non riuscito. Riprova tra poco." };
  }
  revalidatePath(managementPath(kind));
  return { booking: { name, day, ...(kind === "eventi" && validEventType(eventType) ? { eventType } : {}) } };
}

export async function signIn(_state: FormState, form: FormData): Promise<FormState> {
  const username = field(form, "username").trim();
  const password = field(form, "password");
  const invalid = { error: "Nome utente o password non validi." };
  if (!validUsername(username) || !password || password.length > 128) return invalid;

  try {
    if (!(await allowPasswordAttempt(username))) return { error: "Troppi tentativi. Riprova tra 15 minuti." };

    const result = await db().query<{ username: string; password_hash: string; revision: number; id: string }>(
      "SELECT username, password_hash, revision, id FROM accounts WHERE username = $1",
      [username],
    );
    const account = result.rows[0];
    const valid = await verifyPassword(password, account?.password_hash ?? dummyPasswordHash);
    if (!valid || !account) return invalid;
    if (needsPasswordUpgrade(account.password_hash)) {
      await db().query(
        "UPDATE accounts SET password_hash = $1 WHERE id = $2 AND revision = $3 AND password_hash = $4",
        [await hashPassword(password), account.id, account.revision, account.password_hash],
      );
    }
    await createSession(account.id, account.revision);
  } catch (error) {
    console.error("Accesso Campino", error instanceof Error ? error.name : "Errore");
    return { error: "Accesso non disponibile. Riprova tra poco." };
  }
  redirect("/");
}

export async function signOut() {
  await endSession();
  redirect("/accesso");
}

export async function updateCredentials(_state: FormState, form: FormData): Promise<FormState> {
  const account = await requireAccount();
  const username = field(form, "username").trim();
  const password = field(form, "password");
  const currentPassword = field(form, "currentPassword");
  if (!validUsername(username)) return { error: "Usa 3–40 caratteri tra lettere, numeri, punti, trattini e underscore." };
  if (password && !validPassword(password)) return { error: "La nuova password può contenere al massimo 128 caratteri." };
  if (!currentPassword || currentPassword.length > 128) return { error: "La password attuale non è corretta." };
  if (!(await allowPasswordAttempt(account.username))) return { error: "Troppi tentativi. Riprova tra 15 minuti." };
  const result = await db().query<{ password_hash: string }>(
    "SELECT password_hash FROM accounts WHERE id = $1 AND revision = $2", [account.id, account.revision],
  );
  const existing = result.rows[0]?.password_hash;
  if (!existing || !(await verifyPassword(currentPassword, existing))) return { error: "La password attuale non è corretta." };
  try {
    const updated = await db().query(
      "UPDATE accounts SET username = $1, password_hash = $2, revision = revision + 1 WHERE id = $3 AND revision = $4",
      [username, await hashPassword(password || currentPassword), account.id, account.revision],
    );
    if (!updated.rowCount) return { error: "Account modificato. Accedi di nuovo." };
  } catch {
    return { error: "Salvataggio non riuscito. Verifica che il nome utente sia disponibile." };
  }
  await endSession();
  redirect("/accesso?aggiornato=1");
}

export async function addMember(_state: FormState, form: FormData): Promise<FormState> {
  const account = await requireAdmin();
  const username = field(form, "username").trim();
  const password = field(form, "password");
  if (!validUsername(username)) return { error: "Usa 3–40 caratteri tra lettere, numeri, punti, trattini e underscore." };
  if (!validPassword(password)) return { error: "Inserisci una password di massimo 128 caratteri." };
  try {
    const result = await db().query(
      `INSERT INTO accounts (username, password_hash, access_role)
       SELECT $1, $2, $5 FROM accounts WHERE id = $3 AND revision = $4 AND access_role='admin'
       ON CONFLICT (username) DO NOTHING RETURNING id`,
      [username, await hashPassword(password), account.id, account.revision, field(form, "role") === "admin" ? "admin" : "viewer"],
    );
    if (!result.rowCount) return { error: "Nome utente già in uso oppure sessione scaduta." };
  } catch {
    return { error: "Creazione non riuscita. Riprova." };
  }
  revalidatePath("/gestione/credenziali");
  return { success: "Membro aggiunto." };
}

export async function deleteMember(id: string, _state: FormState, _form: FormData): Promise<FormState> {
  const account = await requireAdmin();
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return { error: "Account non valido." };
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(53800921)");
    const active = await client.query("SELECT 1 FROM accounts WHERE id = $1 AND revision = $2 AND access_role='admin' FOR UPDATE", [account.id, account.revision]);
    if (!active.rowCount) {
      await client.query("ROLLBACK");
      return { error: "Sessione scaduta. Accedi di nuovo." };
    }
    const count = await client.query<{ count: number }>("SELECT count(*)::int AS count FROM accounts WHERE access_role='admin' AND id <> $1", [id]);
    if (count.rows[0].count === 0) {
      await client.query("ROLLBACK");
      return { error: "Deve rimanere almeno un amministratore." };
    }
    await client.query("DELETE FROM accounts WHERE id = $1", [id]);
    await client.query("COMMIT");
  } catch {
    await client.query("ROLLBACK");
    return { error: "Eliminazione non riuscita. Riprova." };
  } finally {
    client.release();
  }
  if (id === account.id) {
    await endSession();
    redirect("/accesso");
  }
  revalidatePath("/gestione/credenziali");
  return { success: "Membro eliminato." };
}

export async function setPayment(id: string, paid: boolean) {
  const account = await requireAdmin();
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) || typeof paid !== "boolean") return;
  await db().query(
    `UPDATE bookings SET paid_at = CASE WHEN $2 THEN coalesce(paid_at, now()) ELSE NULL END
     WHERE id = $1 AND EXISTS (SELECT 1 FROM accounts WHERE id = $3 AND revision = $4 AND access_role='admin')`,
    [id, paid, account.id, account.revision],
  );
  revalidatePath("/gestione");
}

export async function deleteBooking(id: string, _state: FormState, _form: FormData): Promise<FormState> {
  return deleteReservation("campino", id);
}

export async function deleteEvent(id: string, _state: FormState, _form: FormData): Promise<FormState> {
  return deleteReservation("eventi", id);
}

async function deleteReservation(kind: BookingKind, id: string): Promise<FormState> {
  const account = await requireAdmin();
  const table = kind === "eventi" ? "events" : "bookings";
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return { error: "Prenotazione non valida." };
  try {
    await db().query(
      `DELETE FROM ${table} WHERE id = $1
       AND EXISTS (SELECT 1 FROM accounts WHERE id = $2 AND revision = $3 AND access_role='admin')`,
      [id, account.id, account.revision],
    );
  } catch {
    return { error: "Eliminazione non riuscita. Riprova." };
  }
  revalidatePath(managementPath(kind));
  return { success: "Prenotazione eliminata." };
}

export async function updateEventFinance(id: string, _state: FormState, form: FormData): Promise<FormState> {
  const account = await requireAdmin();
  const finance = eventFinance(form);
  if (!finance || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return { error: "Controlla prezzo e acconto. L’acconto non può superare il prezzo." };
  const result = await db().query(`UPDATE events SET amount_cents=$2, deposit_cents=$3, cleaning_booked=$7, paid_at=CASE WHEN $4 THEN coalesce(paid_at,now()) ELSE NULL END WHERE id=$1 AND EXISTS (SELECT 1 FROM accounts WHERE id=$5 AND revision=$6 AND access_role='admin')`, [id, finance.amount, finance.deposit, finance.paid, account.id, account.revision, finance.cleaning]);
  if (!result.rowCount) return { error: "Prenotazione non disponibile." };
  revalidatePath("/gestione/eventi");
  return { success: "Prezzo, pagamenti e pulizie aggiornati." };
}

export async function updateMemberRole(id: string, _state: FormState, form: FormData): Promise<FormState> {
  const account = await requireAdmin();
  const role = field(form, "role");
  if (!["admin","viewer"].includes(role) || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return { error: "Ruolo non valido." };
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(53800921)");
    const active = await client.query("SELECT 1 FROM accounts WHERE id=$1 AND revision=$2 AND access_role='admin' FOR UPDATE", [account.id,account.revision]);
    if (!active.rowCount) throw new Error("Sessione scaduta");
    const other = await client.query("SELECT 1 FROM accounts WHERE access_role='admin' AND id<>$1", [id]);
    if (role === "viewer" && !other.rowCount) { await client.query("ROLLBACK"); return { error: "Deve rimanere almeno un amministratore." }; }
    await client.query("UPDATE accounts SET access_role=$2, revision=revision+1 WHERE id=$1 AND access_role<>$2", [id,role]);
    await client.query("COMMIT");
  } catch { await client.query("ROLLBACK"); return { error: "Modifica non riuscita." }; }
  finally { client.release(); }
  revalidatePath("/gestione/credenziali");
  return { success: "Ruolo aggiornato. Il membro dovrà accedere nuovamente." };
}

export async function updateEventTimes(id: string, _state: FormState, form: FormData): Promise<FormState> {
  const account = await requireAdmin();
  const start = field(form, "start"), end = field(form, "end");
  if (!validTimes(start, end) || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return { error: "Indica orari validi e diversi. La fine può essere il giorno dopo." };
  try {
    const result = await db().query("UPDATE events SET start_time=$2::time, end_time=$3::time WHERE id=$1 AND EXISTS (SELECT 1 FROM accounts WHERE id=$4 AND revision=$5 AND access_role='admin')", [id,start,end,account.id,account.revision]);
    if (!result.rowCount) return { error: "Prenotazione non disponibile." };
  } catch(error) {
    if ((error as {code?: string}).code === "23P01") return { error: "Orario sovrapposto a un’altra prenotazione." };
    return { error: "Salvataggio non riuscito." };
  }
  revalidatePath("/gestione/eventi");
  return { success: "Orario aggiornato." };
}
