import { cachedPng } from "@/lib/png-response-cache";
import { todayInRome } from "@/lib/dates";
import { requireAccount } from "@/lib/auth";
import { getBookings } from "@/lib/bookings";
import { eventsReportImage } from "@/lib/events-report-image";

export async function GET() {
  await requireAccount();
  const bookings = await getBookings(undefined, "eventi");
  return cachedPng(`report:${todayInRome()}`, bookings, () => eventsReportImage(bookings));
}
