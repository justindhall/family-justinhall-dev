import type { ArchiveMeta, DocumentHit, DocumentsSearchIndex } from "./types";

const STOP = new Set([
  "the", "and", "for", "that", "with", "this", "from", "were", "was", "are", "his", "her",
  "their", "have", "has", "had", "not", "but", "you", "all", "any", "can", "she", "him",
]);

export function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function tokenize(text: string, dropStop = false): string[] {
  return normalize(text)
    .split(/\s+/)
    .filter((t) => t.length >= 2 && (!dropStop || !STOP.has(t)));
}

function damerau(a: string, b: string): number {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (Math.abs(al - bl) > 1) return 2;
  const dp: number[][] = Array.from({ length: al + 1 }, () => Array(bl + 1).fill(0));
  for (let i = 0; i <= al; i++) dp[i]![0] = i;
  for (let j = 0; j <= bl; j++) dp[0]![j] = j;
  for (let i = 1; i <= al; i++) {
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i]![j] = Math.min(dp[i]![j]!, dp[i - 2]![j - 2]! + 1);
      }
    }
  }
  return dp[al]![bl]!;
}

function matchingTokens(index: DocumentsSearchIndex, word: string): string[] {
  if (index.postings[word]) return [word];
  const keys = Object.keys(index.postings);
  const prefix = keys.filter((k) => k.startsWith(word));
  if (prefix.length) return prefix.slice(0, 24);
  if (word.length >= 5) return keys.filter((k) => k.length >= 5 && damerau(k, word) <= 1).slice(0, 12);
  return [];
}

function yearQuery(query: string): number | null {
  return /^\d{4}$/.test(query.trim()) ? Number(query.trim()) : null;
}

function coversYear(doc: ArchiveMeta, year: number): boolean {
  const start = doc.yearStart;
  const end = doc.yearEnd ?? start;
  if (start == null) return false;
  return year >= start && year <= (end ?? start);
}

function snippetFor(text: string, words: string[]): string | undefined {
  const lower = text.toLowerCase();
  let at = -1;
  for (const word of words) {
    const idx = lower.indexOf(word);
    if (idx >= 0 && (at < 0 || idx < at)) at = idx;
  }
  if (at < 0) return undefined;
  const start = Math.max(0, at - 40);
  const slice = text.slice(start, start + 120).replace(/\s+/g, " ").trim();
  return (start > 0 ? "…" : "") + slice + (start + 120 < text.length ? "…" : "");
}

export function highlightSnippet(snippet: string, words: string[]): string {
  let html = snippet
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  for (const word of words) {
    if (word.length < 2) continue;
    const re = new RegExp(`(${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig");
    html = html.replace(re, "<mark>$1</mark>");
  }
  return html;
}

export function searchDocuments(
  query: string,
  docs: ArchiveMeta[],
  index: DocumentsSearchIndex | null,
  limit = 40,
): DocumentHit[] {
  const trimmed = query.trim();
  if (!trimmed) return docs.map((doc) => ({ doc, score: 0 }));
  const byId = new Map(docs.map((d) => [d.id, d]));
  const year = yearQuery(trimmed);
  if (year && !index) {
    return docs.filter((d) => coversYear(d, year)).map((doc) => ({ doc, score: 5 }));
  }

  const phrase = trimmed.match(/^"(.+)"$/)?.[1];
  const words = tokenize(phrase ?? trimmed);
  if (!words.length) return [];

  const scores = new Map<string, { score: number; transcript: boolean }>();

  if (year) {
    for (const doc of docs) {
      if (coversYear(doc, year)) scores.set(doc.id, { score: 8, transcript: false });
    }
  }

  if (index) {
    const perWord: Set<string>[] = [];
    for (const word of words) {
      const ids = new Set<string>();
      for (const token of matchingTokens(index, word)) {
        for (const [docIndex, fields] of index.postings[token] ?? []) {
          const id = index.docs[docIndex];
          if (!id) continue;
          ids.add(id);
          const prev = scores.get(id) ?? { score: 0, transcript: false };
          const fieldScore = fields.includes("title")
            ? 6
            : fields.includes("surname") || fields.includes("person")
              ? 4
              : fields.includes("transcript")
                ? 2
                : 3;
          scores.set(id, {
            score: prev.score + fieldScore + (token === word ? 2 : 0),
            transcript: prev.transcript || fields.includes("transcript"),
          });
        }
      }
      perWord.push(ids);
    }
    const andIds = perWord.reduce((acc, set) => {
      if (!acc) return set;
      return new Set([...acc].filter((id) => set.has(id)));
    }, null as Set<string> | null);
    for (const id of [...scores.keys()]) {
      if (andIds && !andIds.has(id) && !(year && scores.get(id)?.score === 8)) scores.delete(id);
    }
    if (phrase) {
      const needle = normalize(phrase);
      for (const id of [...scores.keys()]) {
        const text = normalize(index.transcripts[id] ?? "");
        const title = normalize(byId.get(id)?.title ?? "");
        if (!text.includes(needle) && !title.includes(needle)) scores.delete(id);
      }
    }
  } else {
    for (const doc of docs) {
      const hay = normalize([doc.title, doc.abstract, doc.surnames.join(" "), doc.recordType].join(" "));
      if (words.every((w) => hay.includes(w))) scores.set(doc.id, { score: 3, transcript: false });
    }
  }

  const hits: DocumentHit[] = [];
  for (const [id, info] of scores) {
    const doc = byId.get(id);
    if (!doc) continue;
    const transcript = index?.transcripts[id];
    const snippet = info.transcript && transcript ? snippetFor(transcript, words) : undefined;
    hits.push({
      doc,
      score: info.score,
      snippet,
      snippetHtml: snippet ? highlightSnippet(snippet, words) : undefined,
    });
  }
  hits.sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title));
  return hits.slice(0, limit);
}
