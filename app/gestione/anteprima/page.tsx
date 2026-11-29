import { requireAccount } from "@/lib/auth";
import { todayInRome, validMonth } from "@/lib/dates";
import { ImagePreview } from "@/components/image-preview";

export default async function PreviewPage({ searchParams }: { searchParams: Promise<{ sezione?: string; tipo?: string; mese?: string }> }) {
  await requireAccount();
  const params = await searchParams;
  const events = params.sezione === "eventi";
  const report = events && params.tipo === "resoconto";
  const month = params.mese && validMonth(params.mese) ? params.mese : todayInRome().slice(0, 7);
  const path = events ? "/gestione/eventi" : "/gestione";
  return <ImagePreview
    source={report ? `${path}/prenotazioni.png` : `${path}/calendario.png?mese=${month}`}
    filename={report ? `resoconto-eventi-${todayInRome()}.png` : `calendario-${events ? "eventi" : "campino"}-${month}.png`}
    back={`${path}?mese=${month}`}
    title={report ? "Resoconto eventi" : "Calendario"}
    events={events}
  />;
}
