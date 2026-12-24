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

export function loadDocumentsMeta(): Promise<ArchiveMeta[]> {
  cache.meta ??= fetchJson<ArchiveMeta[]>("documents-meta.json");
  return cache.meta;
}

export function loadDocumentsByRef(): Promise<DocumentsByRef> {
  cache.byRef ??= fetchJson<DocumentsByRef>("documents-by-ref.json");
  return cache.byRef;
}

export function loadDocumentsSearchIndex(): Promise<DocumentsSearchIndex> {
  cache.index ??= fetchJson<DocumentsSearchIndex>("documents-search-index.json");
  return cache.index;
}

export function loadTranscript(id: string): Promise<string> {
  const existing = cache.transcripts.get(id);
  if (existing) return existing;
  const pending = fetch(docsUrl(`transcripts/${id}.txt`)).then(async (res) => {
    if (!res.ok) throw new Error(`Could not load transcript ${id}`);
    return res.text();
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
