import { redirect } from "next/navigation";
import { BookingForm } from "@/components/forms";
import { Header } from "@/components/header";
import { requireAccount } from "@/lib/auth";
import { todayInRome } from "@/lib/dates";

export default async function Home() {
  const account = await requireAccount();
  if (account.access_role !== "admin") redirect("/gestione");
  return (
    <>
      <Header />
      <main className="public-main"><BookingForm today={todayInRome()} /></main>
    </>
  );
}
