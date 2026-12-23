import { sourceById } from "../data";
import type { Citation, Source } from "../types";

export function resolveCitation(c: Citation): Source | undefined {
  return sourceById.get(c.sourceId);
}

export function collectSourceIds(citations: Citation[] | undefined): string[] {
  if (!citations) return [];
  const ids: string[] = [];
  for (const c of citations) {
    if (!ids.includes(c.sourceId)) ids.push(c.sourceId);
  }
  return ids;
}

/** Parse [@source-id] markers; return segments with citation numbers. */
export function parseInlineCitations(
  body: string,
  numberFor: (sourceId: string) => number,
): { type: "text" | "cite"; text?: string; sourceId?: string; n?: number }[] {
  const re = /\[@([a-z0-9-]+)\]/g;
  const out: { type: "text" | "cite"; text?: string; sourceId?: string; n?: number }[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    if (m.index > last) out.push({ type: "text", text: body.slice(last, m.index) });
    const sourceId = m[1]!;
    out.push({ type: "cite", sourceId, n: numberFor(sourceId) });
    last = m.index + m[0].length;
  }
  if (last < body.length) out.push({ type: "text", text: body.slice(last) });
  return out;
}

export function sourceTypeLabel(type: Source["type"]): string {
  const map: Record<Source["type"], string> = {
    obituary: "Obituary",
    "death-notice": "Death notice",
    census: "Census",
    "vital-record": "Vital record",
    "marriage-record": "Marriage record",
    "draft-card": "Draft card",
    "military-record": "Military record",
    "court-record": "Court record",
    will: "Will",
    findagrave: "Find a Grave",
    "compiled-genealogy": "Compiled genealogy",
    "user-tree": "User tree",
    "family-source": "Family source",
    reference: "Reference",
  };
  return map[type];
}
