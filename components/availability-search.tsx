import { timeOnDay } from "@/lib/event-times";
import Link from "next/link";
import { Search } from "lucide-react";
import { db } from "@/lib/db";
import { formatDay, validDate } from "@/lib/dates";
import { requireAccount } from "@/lib/auth";

type Event = { day: string; id: string; name: string; event_type: string; description: string; start_time: string | null; end_time: string | null };

export async function AvailabilitySearch({ day }: { day?: string }) {
  await requireAccount();
  const valid = !!day && validDate(day);
  const [campino, cva] = valid ? await Promise.all([
    db().query<{ id: string; name: string }>("SELECT id, name FROM bookings WHERE booked_date=$1 ORDER BY id", [day]),
    db().query<Event>("SELECT id, booked_date::text AS day, name, event_type, description, start_time::text, end_time::text FROM events WHERE (booked_date=$1::date OR (booked_date=$1::date - 1 AND end_time < start_time AND end_time > time '00:00')) ORDER BY start_time NULLS FIRST, id", [day]),
  ]) : [null, null];
  return <section className="availability-search" aria-labelledby="availability-title">
    <h2 id="availability-title">Cerca disponibilità</h2>
    <p>Scegli una data per vedere se Campino e CVA sono liberi e cosa è prenotato.</p>
    <form action="/" method="get" className="availability-search-form">
      <label className="field"><span>Data da cercare</span><input key={day ?? "empty"} type="date" name="giorno" required max="9999-12-31" defaultValue={valid ? day : ""} /></label>
      <button className="button primary" type="submit"><Search size={17} aria-hidden /> Cerca</button>
    </form>
    {day && !valid && <p className="form-error" role="alert">Inserisci una data valida.</p>}
    {valid && campino && cva && <div className="availability-results" aria-live="polite">
      <h3>{formatDay(day!)}</h3>
      <section className="availability-result" aria-label="Disponibilità Campino">
        <div className="availability-result-heading"><h3>Campino</h3><strong>{campino.rows.length ? "Occupato" : "Libero"}</strong></div>
        {campino.rows.length ? <ul>{campino.rows.map(booking => <li key={booking.id}><strong>{booking.name}</strong><span>Partita · prenotazione giornaliera</span></li>)}</ul> : <p>Nessuna prenotazione per questa data.</p>}
        <Link href={`/gestione?mese=${day!.slice(0,7)}`} className="back-link">Vedi calendario Campino →</Link>
      </section>
      <section className="availability-result event-theme" aria-label="Disponibilità CVA">
        <div className="availability-result-heading"><h3>CVA</h3><strong>{cva.rows.length ? "Prenotato" : "Libero"}</strong></div>
        {cva.rows.length ? <>
          <p>{cva.rows.some(event => !event.start_time) ? "Occupato per l’intera giornata: orario ancora da definire." : "Occupato negli orari sotto indicati. Puoi prenotare solo intervalli senza sovrapposizioni."}</p>
          <ul>{cva.rows.map(event => <li key={event.id}>
            <strong>{timeOnDay(event, day!)} · {event.event_type}</strong>
            <span>{event.name}</span>
            {event.description && <p className="event-description">{event.description}</p>}
          </li>)}</ul>
        </> : <p>Nessuna prenotazione: CVA libero per tutta la giornata.</p>}
        <Link href={`/gestione/eventi?mese=${day!.slice(0,7)}`} className="back-link">Vedi calendario CVA →</Link>
      </section>
    </div>}
  </section>;
}
