import type { DisplayMode, Provenance } from "../../types";
import policyJson from "./provenance-display-policy.json";

export const PROVENANCE_DISPLAY_POLICY = policyJson as Record<Provenance, DisplayMode>;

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
