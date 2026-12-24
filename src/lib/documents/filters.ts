import { FAMILY_LINE_SURNAMES } from "./policy";
import type { ArchiveMeta, DocumentFilters, DocumentHit, DocumentSort } from "./types";

function parseYearRange(year?: string): { start: number; end: number } | "undated" | null {
  if (!year) return null;
  if (year === "undated") return "undated";
  if (year === "before-1800") return { start: 0, end: 1799 };
  if (year === "1800-1849") return { start: 1800, end: 1849 };
  if (year === "1850-1899") return { start: 1850, end: 1899 };
  if (year === "1900-1949") return { start: 1900, end: 1949 };
  if (year === "1950-present") return { start: 1950, end: 3000 };
  const range = year.match(/^(\d{4})-(\d{4})$/);
  if (range) return { start: Number(range[1]), end: Number(range[2]) };
  if (/^\d{4}$/.test(year)) return { start: Number(year), end: Number(year) };
  return null;
}

function overlaps(doc: ArchiveMeta, start: number, end: number): boolean {
  if (doc.yearStart == null) return false;
  const docEnd = doc.yearEnd ?? doc.yearStart;
  return doc.yearStart <= end && docEnd >= start;
}

export function surnamesForLines(lines: string[] | undefined): string[] {
  const out: string[] = [];
  for (const line of lines ?? []) {
    const names = FAMILY_LINE_SURNAMES[line as keyof typeof FAMILY_LINE_SURNAMES];
    if (names) out.push(...names);
  }
  return out;
}

export function applyDocumentFilters(
  docs: ArchiveMeta[],
  filters: DocumentFilters,
  hits?: DocumentHit[],
): ArchiveMeta[] {
  const hitIds = hits && filters.q ? new Set(hits.map((h) => h.doc.id)) : null;
  const lineSurnames = surnamesForLines(filters.line);
  const surnames = [...(filters.surname ?? []), ...lineSurnames];
  const year = parseYearRange(filters.year);

  return docs.filter((doc) => {
    if (hitIds && !hitIds.has(doc.id)) return false;
    if (filters.type?.length && !filters.type.includes(doc.recordType)) return false;
    if (surnames.length && !surnames.some((s) => doc.surnames.some((x) => x.toLowerCase() === s.toLowerCase()))) {
      return false;
    }
    if (filters.place?.length && !filters.place.some((id) => doc.placeIds.includes(id))) return false;
    if (filters.person?.length && !filters.person.some((id) => doc.personIds.includes(id))) return false;
    if (filters.provenance?.length && !filters.provenance.includes(doc.provenance)) return false;
    if (filters.transcript && !doc.hasTranscript) return false;
    if (filters.image && !doc.hasImage) return false;
    if (year === "undated" && doc.yearStart != null) return false;
    if (year && year !== "undated" && !overlaps(doc, year.start, year.end)) return false;
    return true;
  });
}

export function sortDocuments(
  docs: ArchiveMeta[],
  sort: DocumentSort,
  hits?: DocumentHit[],
  featuredDefault = false,
): ArchiveMeta[] {
  const score = new Map((hits ?? []).map((h) => [h.doc.id, h.score]));
  const copy = [...docs];
  copy.sort((a, b) => {
    if (featuredDefault && a.featured !== b.featured) return a.featured ? -1 : 1;
    if (sort === "relevance") return (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0) || a.title.localeCompare(b.title);
    if (sort === "title") return a.title.localeCompare(b.title);
    const ay = a.yearStart ?? (sort === "date-asc" ? 9999 : -1);
    const by = b.yearStart ?? (sort === "date-asc" ? 9999 : -1);
    if (sort === "date-desc") return by - ay || a.title.localeCompare(b.title);
    return ay - by || a.title.localeCompare(b.title);
  });
  return copy;
}

export function defaultSort(filters: DocumentFilters): DocumentSort {
  if (filters.sort) return filters.sort;
  return filters.q ? "relevance" : "date-asc";
}
