export function cents(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || !/^\d{1,6}(?:[.,]\d{1,2})?$/.test(value.trim())) return null;
  const [whole, decimal = ""] = value.trim().replace(",", ".").split(".");
  return Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
}
export function eventFinance(form: FormData) {
  const amount = cents(form.get("amount"));
  const received = form.get("depositReceived");
  const deposit = received === "yes" ? cents(form.get("deposit")) : 0;
  const paid = form.get("paid");
  const cleaning = form.get("cleaning");
  if (cleaning !== "yes" && cleaning !== "no") return null;
  if (amount === null || deposit === null || deposit > amount || (received !== "yes" && received !== "no") || (received === "yes" && deposit <= 0) || (paid !== "yes" && paid !== "no")) return null;
  return { amount, deposit, paid: paid === "yes", cleaning: cleaning === "yes" };
}
export function validTimes(start: string, end: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(start) && /^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/.test(end) && start !== end;
}
