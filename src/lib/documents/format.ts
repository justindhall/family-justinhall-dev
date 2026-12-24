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
  if (pl.kind === "state") return pl.name;
  if (pl.kind === "county" && pl.county && pl.state) return `${pl.county.replace(/ County$/i, "")} Co., ${pl.state}`;
  if (pl.county && pl.state) {
    return `${pl.name}, ${pl.state}`;
  }
  if (pl.state && (pl.name === pl.state || pl.name.endsWith(`, ${pl.state}`) || pl.name.endsWith(` ${pl.state}`))) {
    return pl.name;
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
  const entries = doc.placeIds
    .map((id) => {
      const pl = placeById.get(id);
      return { pl, label: placeShort(id) };
    })
    .filter((entry) => entry.label);
  const coveredStates = new Set<string>();
  for (const entry of entries) {
    if (entry.pl && entry.pl.kind !== "state" && entry.pl.state) {
      coveredStates.add(entry.pl.state.toUpperCase());
    }
  }
  return entries
    .filter((entry) => {
      if (!entry.pl || entry.pl.kind !== "state" || !entry.pl.state) return true;
      return !coveredStates.has(entry.pl.state.toUpperCase());
    })
    .map((entry) => entry.label)
    .join(" · ");
}

export function documentLink(doc: ArchiveMeta): string | undefined {
  return doc.arkUrl || doc.externalUrl;
}

export function documentRightsNote(doc: ArchiveMeta): string | undefined {
  if (doc.provenance === "familysearch-ark") {
    return documentLink(doc) ? "Image from FamilySearch · Open original" : "Image from FamilySearch (ARK link pending)";
  }
  return doc.rightsNote;
}

export function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the original archive";
  }
}
