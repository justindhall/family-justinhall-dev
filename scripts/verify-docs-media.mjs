#!/usr/bin/env node
/** Verify every docs-media manifest entry against bytes and sha256. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { docsMediaDir } from "./docs-policy.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const mediaDir = resolve(process.argv[2] ?? process.env.DOCS_MEDIA_DIR ?? docsMediaDir(root) ?? ".docs-media");
const manifestPath = join(mediaDir, "manifest.json");
if (!existsSync(manifestPath)) {
  console.error("manifest.json missing in " + mediaDir);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const errors = [];
let files = 0;
let bytes = 0;

for (const entry of manifest.entries ?? []) {
  for (const file of entry.files ?? []) {
    const full = join(mediaDir, file.path);
    if (!existsSync(full)) {
      errors.push(file.path + ": missing");
      continue;
    }
    const buf = readFileSync(full);
    files += 1;
    bytes += buf.length;
    if (buf.length !== file.bytes) errors.push(file.path + ": bytes " + buf.length + " != " + file.bytes);
    const sha = createHash("sha256").update(buf).digest("hex");
    if (sha !== file.sha256) errors.push(file.path + ": sha256 mismatch");
  }
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const listed = new Set((manifest.entries ?? []).flatMap((e) => (e.files ?? []).map((f) => f.path)));
for (const full of walk(join(mediaDir, "d"))) {
  const rel = full.slice(mediaDir.length + 1).replace(/\\/g, "/");
  if (!listed.has(rel)) errors.push(rel + ": not listed in manifest");
}

if (manifest.totalBytes !== bytes) errors.push("totalBytes " + manifest.totalBytes + " != " + bytes);

console.log("docs-media: " + files + " files, " + bytes + " bytes, " + (manifest.entries ?? []).length + " documents");
if (errors.length) {
  for (const e of errors) console.error("ERROR " + e);
  process.exit(1);
}
console.log("PASS: every manifest file matches bytes and sha256");
