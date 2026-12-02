import { createHash } from "node:crypto";

type Entry = { bytes: Uint8Array<ArrayBuffer>; headers: [string, string][]; expires: number };
const images = new Map<string, Entry>();
const pending = new Map<string, Promise<Entry>>();
const maxBytes = 8 * 1024 * 1024;
const maxEntries = 12;
let usedBytes = 0;

function remove(key: string) {
  const entry = images.get(key);
  if (entry) usedBytes -= entry.bytes.byteLength;
  images.delete(key);
}

// Call only AFTER authentication and a fresh database read. The content hash
// changes with every booking edit; nothing is cached in the browser or CDN.
export async function cachedPng(namespace: string, data: unknown, render: () => Response | Promise<Response>) {
  const key = createHash("sha256").update(namespace).update(JSON.stringify(data)).digest("hex");
  for (const [id, entry] of images) if (entry.expires <= Date.now()) remove(id);
  const hit = images.get(key);
  if (hit) {
    images.delete(key);
    images.set(key, hit);
    return new Response(hit.bytes, { headers: hit.headers });
  }
  let work = pending.get(key);
  if (!work) {
    work = (async () => {
      const response = await render();
      if (!response.ok) throw new Error("Generazione immagine non riuscita");
      const bytes = new Uint8Array(await response.arrayBuffer());
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", "private, no-store");
      const entry = { bytes, headers: Array.from(headers.entries()), expires: Date.now() + 60_000 };
      if (bytes.byteLength <= maxBytes) {
        remove(key);
        while (images.size >= maxEntries || usedBytes + bytes.byteLength > maxBytes) remove(images.keys().next().value!);
        images.set(key, entry);
        usedBytes += bytes.byteLength;
      }
      return entry;
    })();
    // Bound the in-flight registry as well as the completed image cache.
    if (pending.size < maxEntries) pending.set(key, work);
  }
  try {
    const entry = await work;
    return new Response(entry.bytes, { headers: entry.headers });
  } finally {
    if (pending.get(key) === work) pending.delete(key);
  }
}
