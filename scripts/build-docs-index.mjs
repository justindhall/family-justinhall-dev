#!/usr/bin/env node
/**
 * Build documents-meta.json, documents-search-index.json, and documents-by-ref.json
 * from data/documents.json and data/transcripts/. Applies the display policy so
 * non-inline documents never advertise image paths.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveDisplayMode } from "./docs-policy.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const dataDir = resolve(process.argv[2] ?? join(root, "data"));
const outDir = resolve(process.argv[3] ?? join(root, ".docs-index"));

const STOP = new Set([
  "the", "and", "for", "that", "with", "this", "from", "were", "was", "are", "his", "her",
  "their", "have", "has", "had", "not", "but", "you", "all", "any", "can", "she", "him",
]);

function normalize(text) {
  return String(text ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokens(text, { dropStop = false } = {}) {
  return normalize(text)
    .split(/\s+/)
    .filter((t) => t.length >= 2 && (!dropStop || !STOP.has(t)));
}

function yearOf(date) {
  if (date == null) return undefined;
  if (typeof date === "string") return Number(date.slice(0, 4)) || undefined;
  if (typeof date === "object" && Number.isInteger(date.year)) return date.year;
  return undefined;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

const docs = readJson(join(dataDir, "documents.json"));
const people = readJson(join(dataDir, "people.json"));
const places = readJson(join(dataDir, "places.json"));
const personById = new Map(people.map((p) => [p.id, p]));
const placeById = new Map(places.map((p) => [p.id, p]));

function personSearchText(id) {
  const p = personById.get(id);
  if (!p) return "";
  const n = p.names ?? {};
  return [n.given, n.middle, n.nickname, n.surname, n.display, ...(n.marriedSurnames ?? [])].filter(Boolean).join(" ");
}

function placeSearchText(id) {
  const pl = placeById.get(id);
  if (!pl) return "";
  return [pl.name, pl.county, pl.state, pl.country].filter(Boolean).join(" ");
}

function stripPages(pages, inline) {
  return (pages ?? []).map((p) => {
    const out = { n: p.n };
    if (p.label) out.label = p.label;
    if (p.width) out.width = p.width;
    if (p.height) out.height = p.height;
    if (p.transcript) out.transcript = p.transcript;
    if (inline) {
      if (p.image) out.image = p.image;
      if (p.thumb) out.thumb = p.thumb;
      if (p.zoom) out.zoom = p.zoom;
      if (p.pdf) out.pdf = p.pdf;
    }
    return out;
  });
}

const meta = [];
const byRef = { person: {}, event: {}, place: {}, source: {} };
const postings = {};
const transcripts = {};

function addPosting(token, docIndex, field) {
  if (!postings[token]) postings[token] = [];
  const list = postings[token];
  const last = list[list.length - 1];
  if (last && last[0] === docIndex) {
    if (!last[1].includes(field)) last[1].push(field);
    return;
  }
  list.push([docIndex, [field]]);
}

function indexText(text, docIndex, field, dropStop = false) {
  for (const token of tokens(text, { dropStop })) addPosting(token, docIndex, field);
}

function pushRef(map, key, id) {
  if (!key) return;
  if (!map[key]) map[key] = [];
  if (!map[key].includes(id)) map[key].push(id);
}

docs.forEach((doc, docIndex) => {
  const displayMode = resolveDisplayMode(doc);
  const inline = displayMode === "inline-image";
  const yearStart = doc.yearStart ?? yearOf(doc.date);
  const yearEnd = doc.yearEnd ?? yearStart;
  let transcriptText = "";
  if (doc.transcript?.inline) transcriptText = doc.transcript.inline;
  else if (doc.transcript?.path) {
    const path = join(dataDir, doc.transcript.path);
    if (existsSync(path)) transcriptText = readFileSync(path, "utf8");
  }
  if (transcriptText) transcripts[doc.id] = transcriptText;

  const pages = stripPages(doc.pages, inline);
  const entry = {
    id: doc.id,
    title: doc.title,
    recordType: doc.recordType,
    date: doc.date,
    yearStart,
    yearEnd,
    placeIds: doc.placeIds ?? [],
    surnames: doc.surnames ?? [],
    sourceId: doc.sourceId,
    extraSourceIds: doc.extraSourceIds ?? [],
    personIds: doc.personIds ?? [],
    eventIds: doc.eventIds ?? [],
    provenance: doc.provenance,
    arkUrl: doc.arkUrl,
    externalUrl: doc.externalUrl,
    rightsNote: doc.rightsNote,
    displayMode,
    pages,
    thumbPage: doc.thumbPage,
    pdf: inline ? doc.pdf : undefined,
    transcript: doc.transcript
      ? {
          kind: doc.transcript.kind,
          path: doc.transcript.path ? `transcripts/${doc.id}.txt` : undefined,
          inline: doc.transcript.inline,
          transcribedBy: doc.transcript.transcribedBy,
        }
      : undefined,
    abstract: doc.abstract,
    confidence: doc.confidence,
    curationNote: doc.curationNote,
    featured: Boolean(doc.featured),
    hasTranscript: Boolean(doc.transcript),
    hasImage: inline && pages.some((p) => p.image || p.thumb),
  };
  meta.push(entry);

  for (const id of doc.personIds ?? []) pushRef(byRef.person, id, doc.id);
  for (const id of doc.eventIds ?? []) pushRef(byRef.event, id, doc.id);
  for (const id of doc.placeIds ?? []) pushRef(byRef.place, id, doc.id);
  pushRef(byRef.source, doc.sourceId, doc.id);
  for (const id of doc.extraSourceIds ?? []) pushRef(byRef.source, id, doc.id);

  indexText(doc.title, docIndex, "title");
  indexText(doc.recordType.replace(/-/g, " "), docIndex, "type");
  if (yearStart) indexText(String(yearStart), docIndex, "year");
  if (yearEnd && yearEnd !== yearStart) indexText(String(yearEnd), docIndex, "year");
  for (const s of doc.surnames ?? []) indexText(s, docIndex, "surname");
  for (const id of doc.placeIds ?? []) indexText(placeSearchText(id), docIndex, "place");
  for (const id of doc.personIds ?? []) indexText(personSearchText(id), docIndex, "person");
  indexText(doc.abstract ?? "", docIndex, "abstract");
  indexText(transcriptText, docIndex, "transcript", true);
});

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "documents-meta.json"), JSON.stringify(meta));
writeFileSync(
  join(outDir, "documents-search-index.json"),
  JSON.stringify({ version: 1, docs: meta.map((d) => d.id), postings, transcripts }),
);
writeFileSync(join(outDir, "documents-by-ref.json"), JSON.stringify(byRef));

console.log(
  "Wrote docs index for " +
    meta.length +
    " documents to " +
    outDir +
    " (meta " +
    readFileSync(join(outDir, "documents-meta.json")).length +
    " B, search " +
    readFileSync(join(outDir, "documents-search-index.json")).length +
    " B, by-ref " +
    readFileSync(join(outDir, "documents-by-ref.json")).length +
    " B)",
);
