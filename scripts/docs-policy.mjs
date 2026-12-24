/** Shared Documents Archive display policy. Source of truth: src/lib/documents/provenance-display-policy.json */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const PROVENANCE_DISPLAY_POLICY = JSON.parse(
  readFileSync(join(here, "..", "src", "lib", "documents", "provenance-display-policy.json"), "utf8"),
);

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
