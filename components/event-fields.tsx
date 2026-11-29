"use client";
import { useActionState, useEffect, useState } from "react";
import { updateEventFinance, updateMemberRole, updateEventTimes } from "@/app/actions";
import type { Booking } from "@/lib/bookings";
import { euro } from "@/lib/dates";

export function FinanceFields({ booking }: { booking?: Booking }) {
  const [received, setReceived] = useState(booking && booking.deposit_cents > 0 ? "yes" : "no");
  return <fieldset className="event-finance-fields stack">
    <legend>Prezzo e pagamenti</legend>
    <label className="field"><span>Prezzo totale (€)</span><input name="amount" type="number" min="0" max="999999.99" step="0.01" required defaultValue={booking ? (booking.amount_cents / 100).toFixed(2) : ""} inputMode="decimal" /></label>
    <label className="field"><span>Acconto ricevuto?</span><select name="depositReceived" value={received} onChange={event => setReceived(event.target.value)}><option value="no">No</option><option value="yes">Sì</option></select></label>
    {received === "yes" && <label className="field"><span>Importo acconto (€)</span><input name="deposit" type="number" min="0.01" max="999999.99" step="0.01" required defaultValue={booking?.deposit_cents ? (booking.deposit_cents / 100).toFixed(2) : ""} inputMode="decimal" /></label>}
    <label className="field"><span>Pagato interamente?</span><select name="paid" defaultValue={booking?.paid ? "yes" : "no"}><option value="no">No, saldo da pagare</option><option value="yes">Sì, tutto pagato</option></select></label>
    <small>L’acconto è compreso nel prezzo totale. “Tutto pagato” indica che è stato versato anche il saldo.</small>
  </fieldset>;
}

export function EventFinanceForm({ booking }: { booking: Booking }) {
  const [state, action, pending] = useActionState(updateEventFinance.bind(null, booking.id), {});
  return <details className="event-finance-edit"><summary>Modifica prezzo / acconto / pagamento</summary><form className="stack" action={action}>
    <FinanceFields key={`${booking.amount_cents}-${booking.deposit_cents}-${booking.paid}`} booking={booking} />
    <p>Saldo attuale da versare: {euro(booking.paid ? 0 : booking.amount_cents - booking.deposit_cents)}</p>
    {state.error && <p role="alert" className="form-error">{state.error}</p>}{state.success && <p role="status">{state.success}</p>}
    <button className="button primary" disabled={pending}>{pending ? "Salvataggio…" : "Salva pagamenti"}</button>
  </form></details>;
}

export function RoleForm({ id, role }: { id: string; role: string }) {
  const [state, action, pending] = useActionState(updateMemberRole.bind(null, id), {});
  return <form action={action} className="stack"><label className="field"><span>Ruolo</span><select name="role" defaultValue={role}><option value="admin">Amministratore</option><option value="viewer">Normale · sola lettura</option></select></label><button className="button secondary" disabled={pending}>Salva ruolo</button>{state.error && <p role="alert">{state.error}</p>}{state.success && <p role="status">{state.success}</p>}</form>;
}

type Slot = { id: string; name: string; event_type: string; start_time: string | null; end_time: string | null };
export function Availability({ day }: { day: string }) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [status, setStatus] = useState("Seleziona un giorno per verificare il CVA.");
  useEffect(() => {
    const controller = new AbortController();
    setSlots([]);
    if (!day) { setStatus("Seleziona un giorno per verificare il CVA."); return; }
    setStatus("Ricerca prenotazioni…");
    fetch(`/gestione/eventi/disponibilita?giorno=${encodeURIComponent(day)}`, { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) throw Error();
      const result: Slot[] = await response.json();
      if (controller.signal.aborted) return;
      setSlots(result);
      setStatus(result.length ? "Orari già prenotati" : "Nessuna prenotazione: giornata disponibile.");
    }).catch(() => { if (!controller.signal.aborted) setStatus("Verifica non disponibile. Riprova selezionando la data."); });
    return () => controller.abort();
  }, [day]);
  return <div className="availability"><strong>Disponibilità CVA</strong><p role="status">{status}</p><ul>{slots.map(slot => <li key={slot.id}><strong>{slot.start_time ? `${slot.start_time.slice(0,5)}–${slot.end_time?.slice(0,5)}` : "Giornata intera · orario da definire"}</strong><span>{slot.name} · {slot.event_type}</span></li>)}</ul>{slots.length > 0 && <small>Puoi prenotare gli intervalli liberi. Gli eventi adiacenti sono consentiti.</small>}</div>;
}

export function EventTimesForm({booking}: {booking: Booking}) {
  const [state, action, pending] = useActionState(updateEventTimes.bind(null,booking.id), {});
  return <details className="event-finance-edit"><summary>Modifica orario</summary><form action={action} className="stack"><div className="event-time-fields"><label className="field"><span>Ora inizio</span><input type="time" name="start" required defaultValue={booking.start_time?.slice(0,5)} /></label><label className="field"><span>Ora fine</span><input type="time" name="end" required defaultValue={booking.end_time?.slice(0,5)} /></label></div>{state.error && <p role="alert">{state.error}</p>}{state.success && <p role="status">{state.success}</p>}<button className="button secondary" disabled={pending}>Salva orario</button></form></details>;
}
