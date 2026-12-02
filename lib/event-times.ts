type Timed = { day: string; start_time: string | null; end_time: string | null };
export function overnight(event: Pick<Timed, "start_time" | "end_time">) {
  return !!event.start_time && !!event.end_time && event.end_time < event.start_time;
}
export function nextDay(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().split("T")[0];
}
export function eventTimeLabel(event: Pick<Timed, "start_time" | "end_time">) {
  return event.start_time ? `${event.start_time.slice(0,5)}–${event.end_time?.slice(0,5)}${overnight(event) ? " (+1 giorno)" : ""}` : "Giornata intera";
}
export function timeOnDay(event: Timed, day: string) {
  if (day !== event.day) return `00:00–${event.end_time?.slice(0,5)} (dal giorno prima)`;
  return eventTimeLabel(event);
}
export function bookingsByDay<T extends Timed>(bookings: T[]) {
  const result = new Map<string,T[]>();
  for (const booking of bookings) {
    const days = [booking.day];
    if (overnight(booking) && booking.end_time! > "00:00:00") days.push(nextDay(booking.day));
    for (const day of days) result.set(day, [...(result.get(day) ?? []), booking]);
  }
  return result;
}
