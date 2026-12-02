"use client";
import { useFormStatus } from "react-dom";
import { Search } from "lucide-react";

export function SearchButton() {
  const { pending } = useFormStatus();
  return <button className="button primary" type="submit" disabled={pending} aria-busy={pending}><Search size={17} aria-hidden />{pending ? "Ricerca…" : "Cerca"}</button>;
}
