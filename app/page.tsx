import { AvailabilitySearch } from "@/components/availability-search";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Header } from "@/components/header";
import { requireAccount } from "@/lib/auth";

export default async function Home({ searchParams }: { searchParams: Promise<{ giorno?: string }> }) {
  const { giorno } = await searchParams;
  const account = await requireAccount();
  return (
    <>
      <Header home />
      <main className="public-main">
        <section className="form-section" aria-labelledby="home-heading">
          <h1 id="home-heading">Prenotazioni</h1>
          <div className="section-choices">
            <Link href={account.access_role === "admin" ? "/campino" : "/gestione"} className="section-choice">Campino <ArrowRight size={22} aria-hidden /></Link>
            <Link href={account.access_role === "admin" ? "/eventi" : "/gestione/eventi"} className="section-choice event-theme">Eventi CVA <ArrowRight size={22} aria-hidden /></Link>
          </div>
          <AvailabilitySearch day={typeof giorno === "string" ? giorno : undefined} />
        </section>
      </main>
    </>
  );
}
