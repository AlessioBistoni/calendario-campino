import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { BookingForm } from "@/components/forms";
import { Header } from "@/components/header";
import { requireAccount } from "@/lib/auth";
import { todayInRome } from "@/lib/dates";

export const metadata: Metadata = { title: "Prenota un evento" };

export default async function Events() {
  const account = await requireAccount();
  if (account.access_role !== "admin") redirect("/gestione/eventi");
  return (
    <div className="event-theme">
      <Header section="eventi" />
      <main className="public-main"><BookingForm kind="eventi" today={todayInRome()} /></main>
    </div>
  );
}
