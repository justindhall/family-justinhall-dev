import type { ArchiveMeta, DocumentsByRef, DocumentsSearchIndex } from "./types";

const cache: {
  meta?: Promise<ArchiveMeta[]>;
  byRef?: Promise<DocumentsByRef>;
  index?: Promise<DocumentsSearchIndex>;
  transcripts: Map<string, Promise<string>>;
} = { transcripts: new Map() };

function docsUrl(path: string): string {
  return `./docs/${path}`;
}

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(docsUrl(path));
  if (!res.ok) throw new Error(`Could not load ${path}`);
  return (await res.json()) as T;
}

function remember<T>(slot: "meta" | "byRef" | "index", load: () => Promise<T>): Promise<T> {
  const existing = cache[slot] as Promise<T> | undefined;
  if (existing) return existing;
  const pending = load().catch((error: unknown) => {
    if (cache[slot] === pending) cache[slot] = undefined;
    throw error;
  });
  cache[slot] = pending as never;
  return pending;
}

export function loadDocumentsMeta(): Promise<ArchiveMeta[]> {
  return remember("meta", () => fetchJson<ArchiveMeta[]>("documents-meta.json"));
}

export function loadDocumentsByRef(): Promise<DocumentsByRef> {
  return remember("byRef", () => fetchJson<DocumentsByRef>("documents-by-ref.json"));
}

export function loadDocumentsSearchIndex(): Promise<DocumentsSearchIndex> {
  return remember("index", () => fetchJson<DocumentsSearchIndex>("documents-search-index.json"));
}

export function loadTranscript(id: string): Promise<string> {
  const existing = cache.transcripts.get(id);
  if (existing) return existing;
  const pending = fetch(docsUrl(`transcripts/${id}.txt`))
    .then(async (res) => {
      if (!res.ok) throw new Error(`Could not load transcript ${id}`);
      return res.text();
    })
    .catch((error: unknown) => {
      if (cache.transcripts.get(id) === pending) cache.transcripts.delete(id);
      throw error;
    });
  cache.transcripts.set(id, pending);
  return pending;
}

export function docsAssetUrl(path: string): string {
  return docsUrl(path);
}

export function resetDocumentsCache(): void {
  cache.meta = undefined;
  cache.byRef = undefined;
  cache.index = undefined;
  cache.transcripts.clear();
}
