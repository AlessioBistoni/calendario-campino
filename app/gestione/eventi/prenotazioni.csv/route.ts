import { overnight, nextDay } from "@/lib/event-times";
import { requireAccount } from "@/lib/auth";
import { getBookings } from "@/lib/bookings";
import { csvText } from "@/lib/csv";
import { todayInRome } from "@/lib/dates";

export async function GET() {
  await requireAccount();
  const events = await getBookings(undefined, "eventi");
  const rows = [
    ["Data evento", "Prenotato da", "Tipologia", "Inizio", "Fine", "Telefono", "Descrizione", "Prezzo EUR", "Acconto EUR", "Pagato", "Saldo EUR", "Data fine"],
    ...events.map((event) => [
      event.day.split("-").reverse().join("/"),
      csvText(event.name),
      csvText(event.event_type ?? ""),
      csvText(event.start_time?.slice(0,5) ?? "Giornata intera"), csvText(event.end_time?.slice(0,5) ?? ""), csvText(event.phone), csvText(event.description),
      (event.amount_cents/100).toFixed(2), (event.deposit_cents/100).toFixed(2), event.paid ? "Sì" : "No", ((event.paid ? 0 : event.amount_cents-event.deposit_cents)/100).toFixed(2),
      (overnight(event) ? nextDay(event.day) : event.day).split("-").reverse().join("/"),
    ]),
  ];
  return new Response(`\uFEFF${rows.map((row) => row.join(";")).join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="prenotazioni-eventi-${todayInRome()}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
