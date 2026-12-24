#!/usr/bin/env node
/**
 * Stage verified docs-media files plus generated indexes into dist/docs/.
 * Non-inline documents keep transcripts and metadata; images, zooms, and PDFs stay unpublished.
 * manifest.json is never copied.
 */
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { docsMediaDir, resolveDisplayMode } from "./docs-policy.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const distDocs = resolve(process.argv[2] ?? join(root, "dist", "docs"));
const mediaDir = resolve(process.argv[3] ?? docsMediaDir(root) ?? "");
const indexDir = resolve(process.argv[4] ?? join(root, ".docs-index"));
const dataDir = join(root, "data");

if (!mediaDir || !existsSync(join(mediaDir, "manifest.json"))) {
  console.error("docs-media directory with manifest.json is required");
  process.exit(1);
}
if (!existsSync(join(indexDir, "documents-meta.json"))) {
  console.error("generated index missing; run node scripts/build-docs-index.mjs first");
  process.exit(1);
}

const docs = JSON.parse(readFileSync(join(dataDir, "documents.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(mediaDir, "manifest.json"), "utf8"));
const byId = new Map(docs.map((d) => [d.id, d]));

for (const entry of manifest.entries ?? []) {
  for (const file of entry.files ?? []) {
    const full = join(mediaDir, file.path);
    if (!existsSync(full)) {
      console.error("missing " + file.path);
      process.exit(1);
    }
    const buf = readFileSync(full);
    const sha = createHash("sha256").update(buf).digest("hex");
    if (buf.length !== file.bytes || sha !== file.sha256) {
      console.error("sha256/bytes mismatch for " + file.path);
      process.exit(1);
    }
  }
}

rmSync(distDocs, { recursive: true, force: true });
mkdirSync(distDocs, { recursive: true });

let copied = 0;
let skipped = 0;
for (const doc of docs) {
  const mode = resolveDisplayMode(doc);
  const inline = mode === "inline-image";
  const entry = (manifest.entries ?? []).find((e) => e.documentId === doc.id);
  if (!entry) continue;
  for (const file of entry.files ?? []) {
    const isMedia = /\.(webp|jpe?g|pdf)$/i.test(file.path);
    if (isMedia && !inline) {
      skipped += 1;
      continue;
    }
    const dest = join(distDocs, file.path);
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(join(mediaDir, file.path), dest);
    copied += 1;
  }
}

mkdirSync(join(distDocs, "transcripts"), { recursive: true });
for (const doc of docs) {
  if (!doc.transcript?.path) continue;
  const src = join(dataDir, doc.transcript.path);
  if (!existsSync(src)) {
    console.error("transcript missing: " + doc.transcript.path);
    process.exit(1);
  }
  cpSync(src, join(distDocs, "transcripts", doc.id + ".txt"));
}

for (const name of ["documents-meta.json", "documents-search-index.json", "documents-by-ref.json"]) {
  cpSync(join(indexDir, name), join(distDocs, name));
}

writeFileSync(
  join(root, ".docs-index", "stage-report.json"),
  JSON.stringify({ copied, skipped, distDocs }, null, 2),
);
console.log("Staged dist/docs: copied " + copied + " media files, skipped " + skipped + " non-inline files");
