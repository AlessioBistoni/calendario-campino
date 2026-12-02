import { db } from "./db";
import type { BookingKind, EventType } from "./reservations";

export type Booking = {
  id: string;
  day: string;
  name: string;
  amount_cents: number;
  paid: boolean;
  cleaning_booked: boolean;
  event_type: EventType | null;
  phone: string;
  description: string;
  start_time: string | null;
  end_time: string | null;
  deposit_cents: number;
};

export async function getBookings(month?: string, kind: BookingKind = "campino", includeCarryover = false) {
  const table = kind === "eventi" ? "events" : "bookings";
  const columns = kind === "eventi"
    ? "id, booked_date::text AS day, name, event_type, amount_cents, paid_at IS NOT NULL AS paid, phone, description, start_time::text, end_time::text, deposit_cents, cleaning_booked"
    : "id, booked_date::text AS day, name, NULL AS event_type, amount_cents, paid_at IS NOT NULL AS paid, '' AS phone, '' AS description, NULL AS start_time, NULL AS end_time, 0 AS deposit_cents, false AS cleaning_booked";
  const result = month
    ? await db().query<Booking>(
        `SELECT ${columns} FROM ${table}
         WHERE (booked_date >= $1::date ${kind === "eventi" && includeCarryover ? "OR (booked_date = $1::date - 1 AND end_time < start_time AND end_time > time '00:00')" : ""}) AND booked_date < $1::date + interval '1 month' ORDER BY booked_date, start_time NULLS FIRST, id`,
        [`${month}-01`],
      )
    : await db().query<Booking>(`SELECT ${columns} FROM ${table} ORDER BY booked_date, start_time NULLS FIRST, id`);
  return result.rows;
}

export function totals(bookings: Booking[]) {
  return bookings.reduce((sum, booking) => {
    sum.expected += booking.amount_cents;
    if (booking.paid) sum.paid += booking.amount_cents;
    return sum;
  }, { expected: 0, paid: 0 });
}
