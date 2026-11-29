import { requireAccount } from "@/lib/auth";
import { db } from "@/lib/db";
import { validDate } from "@/lib/dates";

export async function GET(request: Request) {
  await requireAccount();
  const day = new URL(request.url).searchParams.get("giorno") ?? "";
  if (!validDate(day)) return Response.json({ error: "Data non valida" }, { status: 400 });
  const result = await db().query("SELECT id, name, event_type, start_time::text, end_time::text FROM events WHERE booked_date=$1 ORDER BY start_time NULLS FIRST, id", [day]);
  return Response.json(result.rows, { headers: { "Cache-Control": "private, no-store" } });
}
