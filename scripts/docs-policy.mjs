/** Shared Documents Archive display policy. Keep in sync with src/lib/documents/policy.ts. */
import { existsSync } from "node:fs";

export const PROVENANCE_DISPLAY_POLICY = {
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

export function resolveDisplayMode(doc) {
  const hasPages = Array.isArray(doc.pages) && doc.pages.some((p) => p.image || p.thumb);
  const hasTranscript = Boolean(doc.transcript);
  const linkUrl = doc.arkUrl || doc.externalUrl;
  let mode = doc.displayModeOverride ?? PROVENANCE_DISPLAY_POLICY[doc.provenance] ?? "transcript-and-link";
  if (mode === "inline-image" && !hasPages) mode = hasTranscript ? "transcript-and-link" : "link-only";
  if (mode === "transcript-and-link" && !hasTranscript && !linkUrl && !hasPages) mode = "link-only";
  return mode;
}

export function docsMediaDir(root) {
  const candidates = [
    process.env.DOCS_MEDIA_DIR,
    `${root}/_docs-media`,
    `${root}/.docs-media`,
    "/tmp/pr5-handoff/media",
  ].filter(Boolean);
  return candidates.find((dir) => existsSync(dir + "/manifest.json") || existsSync(dir + "/d")) ?? null;
}
