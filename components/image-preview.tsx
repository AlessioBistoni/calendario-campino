"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export function ImagePreview({ source, filename, back, title, events }: { source: string; filename: string; back: string; title: string; events: boolean }) {
  const [image, setImage] = useState<{ url: string; file: File }>();
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    setImage(undefined);
    setError("");
    async function load() {
      try {
        const response = await fetch(source, { signal: controller.signal, cache: "no-store" });
        if (!response.ok || !response.headers.get("content-type")?.startsWith("image/png")) throw new Error("image");
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setImage({ url, file: new File([blob], filename, { type: "image/png" }) });
      } catch {
        if (!controller.signal.aborted) setError("Immagine non disponibile. Riprova o torna al calendario per accedere nuovamente.");
      }
    }
    void load();
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [source, filename, retry]);

  async function save() {
    if (!image) return;
    setError("");
    if (navigator.canShare?.({ files: [image.file] })) {
      setSharing(true);
      try { await navigator.share({ files: [image.file], title }); }
      catch (error) { if (!(error instanceof Error && error.name === "AbortError")) setError("Condivisione non riuscita. Puoi tenere premuta l’immagine per salvarla."); }
      finally { setSharing(false); }
    } else if (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) {
      setError("Tieni premuta l’immagine e scegli Salva in Foto o Condividi.");
    } else {
      const link = document.createElement("a");
      link.href = image.url;
      link.download = filename;
      link.target = "_blank";
      link.rel = "noopener";
      link.click();
    }
  }

  return <main className={`image-preview${events ? " event-theme" : ""}`}>
    <header className="image-preview-toolbar">
      <Link className="button secondary" href={back}>← Torna al calendario</Link>
      <button className="button primary" disabled={!image || sharing} onClick={save}>Salva o condividi PNG</button>
    </header>
    <section className="image-preview-content" aria-label={title}>
      <h1>{title}</h1>
      {!image && !error && <p role="status">Preparazione immagine…</p>}
      {error && <p role="status">{error}</p>}
      {!image && error && <button className="button secondary" onClick={() => setRetry(retry + 1)}>Riprova</button>}
      {image && <img src={image.url} alt={title} className="image-preview-image" />}
    </section>
  </main>;
}
