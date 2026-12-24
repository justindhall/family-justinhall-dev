import type { DisplayMode, Provenance } from "../../types";

export const PROVENANCE_DISPLAY_POLICY: Record<Provenance, DisplayMode> = {
  "public-domain-nara": "inline-image",
  "lva-chancery": "inline-image",
  "familysearch-ark": "inline-image",
  "state-vital-record": "inline-image",
  "county-court": "inline-image",
  "newspaper-archive": "transcript-and-link",
  fold3: "transcript-and-link",
  findagrave: "transcript-and-link",
  wikitree: "link-only",
  "family-supplied": "inline-image",
  other: "transcript-and-link",
};

export interface DisplayInput {
  provenance: Provenance;
  displayModeOverride?: DisplayMode;
  hasPages: boolean;
  hasTranscript: boolean;
  linkUrl?: string;
}

export function resolveDisplayMode(doc: DisplayInput): DisplayMode {
  let mode: DisplayMode = doc.displayModeOverride ?? PROVENANCE_DISPLAY_POLICY[doc.provenance];
  if (mode === "inline-image" && !doc.hasPages) mode = doc.hasTranscript ? "transcript-and-link" : "link-only";
  if (mode === "transcript-and-link" && !doc.hasTranscript && !doc.linkUrl && !doc.hasPages) mode = "link-only";
  return mode;
}

export const PROVENANCE_LABELS: Record<Provenance, string> = {
  "public-domain-nara": "National Archives",
  "lva-chancery": "Library of Virginia",
  "familysearch-ark": "FamilySearch",
  "state-vital-record": "State vital records",
  "county-court": "County court records",
  "newspaper-archive": "Newspapers",
  fold3: "Fold3",
  findagrave: "Find a Grave",
  wikitree: "WikiTree",
  "family-supplied": "Family photos & papers",
  other: "Other archive",
};

export const FAMILY_LINE_SURNAMES: Record<"hall" | "hatfield" | "chaney" | "sparks", string[]> = {
  hall: ["Hall"],
  hatfield: ["Hatfield"],
  chaney: ["Chaney", "Cheney"],
  sparks: ["Sparks"],
};
