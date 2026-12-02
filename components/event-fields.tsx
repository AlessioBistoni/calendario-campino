"use client";
import { useActionState, useState } from "react";
import { updateEventFinance, updateMemberRole, updateEventTimes } from "@/app/actions";
import type { Booking } from "@/lib/bookings";
import { euro } from "@/lib/dates";

type FinanceBooking = Pick<Booking, "id" | "amount_cents" | "deposit_cents" | "paid" | "cleaning_booked">;
type TimedBooking = Pick<Booking, "id" | "start_time" | "end_time">;

export function FinanceFields({ booking }: { booking?: FinanceBooking }) {
  const [received, setReceived] = useState(booking && booking.deposit_cents > 0 ? "yes" : "no");
  return <fieldset className="event-finance-fields stack">
    <legend>Prezzo e pagamenti</legend>
    <label className="field"><span>Prezzo totale</span><input name="amount" type="number" min="0" max="999999.99" step="0.01" required defaultValue={booking ? (booking.amount_cents / 100).toFixed(2) : ""} inputMode="decimal" /></label>
    <label className="field"><span>Acconto</span><select name="depositReceived" value={received} onChange={event => setReceived(event.target.value)}><option value="no">No</option><option value="yes">Sì</option></select></label>
    {received === "yes" && <label className="field"><span>Importo acconto (€)</span><input name="deposit" type="number" min="0.01" max="999999.99" step="0.01" required defaultValue={booking?.deposit_cents ? (booking.deposit_cents / 100).toFixed(2) : ""} inputMode="decimal" /></label>}
    <label className="field"><span>È stato pagato interamente?</span><select name="paid" defaultValue={booking?.paid ? "yes" : "no"}><option value="no">No, saldo da pagare</option><option value="yes">Sì</option></select></label>
    <label className="field"><span>Pulizie prenotate?</span><select name="cleaning" defaultValue={booking?.cleaning_booked ? "yes" : "no"}><option value="no">No</option><option value="yes">Sì</option></select></label>
  </fieldset>;
}

export function EventFinanceForm({ booking }: { booking: FinanceBooking }) {
  const [state, action, pending] = useActionState(updateEventFinance.bind(null, booking.id), {});
  return <details className="event-finance-edit"><summary>Modifica pagamenti e pulizie</summary><form className="stack" action={action}>
    <FinanceFields key={`${booking.amount_cents}-${booking.deposit_cents}-${booking.paid}-${booking.cleaning_booked}`} booking={booking} />
    <p>Saldo attuale da versare: {euro(booking.paid ? 0 : booking.amount_cents - booking.deposit_cents)}</p>
    {state.error && <p role="alert" className="form-error">{state.error}</p>}{state.success && <p role="status">{state.success}</p>}
    <button className="button primary" disabled={pending}>{pending ? "Salvataggio…" : "Salva pagamenti"}</button>
  </form></details>;
}

export function RoleForm({ id, role }: { id: string; role: string }) {
  const [state, action, pending] = useActionState(updateMemberRole.bind(null, id), {});
  return <form action={action} className="stack"><label className="field"><span>Ruolo</span><select name="role" defaultValue={role}><option value="admin">Amministratore</option><option value="viewer">Normale · sola lettura</option></select></label><button className="button secondary" disabled={pending}>Salva ruolo</button>{state.error && <p role="alert">{state.error}</p>}{state.success && <p role="status">{state.success}</p>}</form>;
}

export function EventTimesForm({booking}: {booking: TimedBooking}) {
  const [state, action, pending] = useActionState(updateEventTimes.bind(null,booking.id), {});
  return <details className="event-finance-edit"><summary>Modifica orario</summary><form action={action} className="stack"><EventTimeFields booking={booking} />{state.error && <p role="alert">{state.error}</p>}{state.success && <p role="status">{state.success}</p>}<button className="button secondary" disabled={pending}>Salva orario</button></form></details>;
}

export function EventTimeFields({ booking }: { booking?: TimedBooking }) {
  const [start,setStart] = useState(booking?.start_time?.slice(0,5) ?? "");
  const [end,setEnd] = useState(booking?.end_time?.slice(0,5) ?? "");
  return <><div className="event-time-fields">
    <label className="field"><span>Ora inizio</span><input type="time" name="start" required value={start} onChange={event=>setStart(event.target.value)} /></label>
    <label className="field"><span>Ora fine</span><input type="time" name="end" required value={end} onChange={event=>setEnd(event.target.value)} /></label>
  </div><small role="status">{start && end && end < start ? `Termina alle ${end} del giorno successivo.` : "Se l’ora di fine precede l’inizio, l’evento termina il giorno dopo (es. 20:00–03:00)."}</small></>;
}
