import { placeById } from "../../data";
import type { FuzzyDate, RecordType } from "../../types";
import { formatDate } from "../dates";
import type { ArchiveMeta } from "./types";

const RECORD_LABELS: Record<RecordType, string> = {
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
  probate: "Probate",
  "land-record": "Land record",
  pension: "Pension",
  newspaper: "Newspaper",
  "book-excerpt": "Book excerpt",
  photo: "Photo",
};

export function recordTypeLabel(type: RecordType): string {
  return RECORD_LABELS[type];
}

export function placeShort(placeId: string): string {
  const pl = placeById.get(placeId);
  if (!pl) return placeId;
  if (pl.kind === "county" && pl.county && pl.state) return `${pl.county.replace(/ County$/i, "")} Co., ${pl.state}`;
  if (pl.county && pl.state && pl.kind !== "state") {
    return `${pl.name}, ${pl.state}`;
  }
  return [pl.name, pl.state].filter(Boolean).join(", ");
}

export function documentYearLabel(doc: ArchiveMeta): string {
  if (doc.yearStart && doc.yearEnd && doc.yearEnd !== doc.yearStart) return `${doc.yearStart}–${doc.yearEnd}`;
  if (doc.yearStart) return String(doc.yearStart);
  if (doc.date) return formatDate(doc.date as FuzzyDate);
  return "Undated";
}

export function documentPlaceLabel(doc: ArchiveMeta): string {
  return doc.placeIds.map(placeShort).filter(Boolean).join(" · ");
}

export function documentLink(doc: ArchiveMeta): string | undefined {
  return doc.arkUrl || doc.externalUrl;
}

export function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the original archive";
  }
}
