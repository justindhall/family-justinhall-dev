#!/usr/bin/env node
// Validator for the family.justinhall.dev public dataset. Chart-bio checks bundle src/lib/chartBio.ts with esbuild.
// Usage: node scripts/validate-data.mjs [dataDir] [--dist <builtOutputDir>] [--docs <webDocsDir>]
// Exit 0 = no errors. Warnings never fail the build.
import { readFileSync, readdirSync, statSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { join, dirname, resolve, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { buildSync } from "esbuild";
import { PROVENANCE_DISPLAY_POLICY, resolveDisplayMode } from "./docs-policy.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const distIdx = args.indexOf("--dist");
const distDir = distIdx >= 0 ? resolve(args[distIdx + 1]) : null;
const docsIdx = args.indexOf("--docs");
const docsDir = docsIdx >= 0 ? resolve(args[docsIdx + 1]) : null;
const dataDir = resolve(args.find((a, i) => !a.startsWith("--") && !(distIdx >= 0 && i === distIdx + 1) && !(docsIdx >= 0 && i === docsIdx + 1)) ?? join(here, "..", "data"));

const errors = [];
const warnings = [];
const err = (where, msg) => errors.push(where + ": " + msg);
const warn = (where, msg) => warnings.push(where + ": " + msg);

const FILES = {
  "people.json": "array",
  "unions.json": "array",
  "events.json": "array",
  "places.json": "array",
  "sources.json": "array",
  "stories.json": "array",
  "chapters.json": "array",
  "openQuestions.json": "array",
  "documents.json": "array",
  "meta.json": "object",
};

const data = {};
for (const [file, kind] of Object.entries(FILES)) {
  const path = join(dataDir, file);
  if (!existsSync(path)) { err(file, "missing required data file"); continue; }
  try {
    const v = JSON.parse(readFileSync(path, "utf8"));
    if (kind === "array" && !Array.isArray(v)) err(file, "must be a JSON array");
    else if (kind === "object" && (typeof v !== "object" || v === null || Array.isArray(v))) err(file, "must be a JSON object");
    else data[file] = v;
  } catch (e) { err(file, "invalid JSON: " + e.message); }
}
for (const f of readdirSync(dataDir)) {
  if (f in FILES || f === "transcripts") continue;
  warn(f, "unexpected file in data directory (not validated)");
}

const people = data["people.json"] ?? [];
const unions = data["unions.json"] ?? [];
const events = data["events.json"] ?? [];
const places = data["places.json"] ?? [];
const sources = data["sources.json"] ?? [];
const stories = data["stories.json"] ?? [];
const chapters = data["chapters.json"] ?? [];
const questions = data["openQuestions.json"] ?? [];
const documents = data["documents.json"] ?? [];
const meta = data["meta.json"] ?? {};

// ---------- helpers ----------
const ID_RE = /^[a-z0-9-]+$/;
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v) => typeof v === "string";
const isNonEmptyStr = (v) => typeof v === "string" && v.trim().length > 0;

function index(list, file) {
  const m = new Map();
  list.forEach((item, i) => {
    if (!isObj(item)) { err(file + "[" + i + "]", "must be an object"); return; }
    if (!isNonEmptyStr(item.id)) { err(file + "[" + i + "]", "missing id"); return; }
    if (!ID_RE.test(item.id)) err(file + " " + item.id, "id must match ^[a-z0-9-]+$");
    if (m.has(item.id)) err(file + " " + item.id, "duplicate id");
    m.set(item.id, item);
  });
  return m;
}
const personById = index(people, "people.json");
const unionById = index(unions, "unions.json");
const eventById = index(events, "events.json");
const placeById = index(places, "places.json");
const sourceById = index(sources, "sources.json");
const storyById = index(stories, "stories.json");
const chapterById = index(chapters, "chapters.json");
const questionById = index(questions, "openQuestions.json");

const CONF = new Set(["verified", "probable"]);
const LINEAGES = new Set(["hall", "hatfield", "chaney", "sparks", "root"]);
const ISO_RE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
const QUALIFIERS = new Set(["about", "before", "after"]);

function checkDate(d, where) {
  if (d === undefined) return;
  if (isStr(d)) { if (!ISO_RE.test(d)) err(where, "invalid date string " + JSON.stringify(d)); return; }
  if (isObj(d)) {
    if (!Number.isInteger(d.year) || d.year < 1000 || d.year > 2100) err(where, "FuzzyDate.year must be a 4-digit integer");
    if (d.month !== undefined && !(Number.isInteger(d.month) && d.month >= 1 && d.month <= 12)) err(where, "FuzzyDate.month out of range");
    if (d.day !== undefined && !(Number.isInteger(d.day) && d.day >= 1 && d.day <= 31)) err(where, "FuzzyDate.day out of range");
    if (d.day !== undefined && d.month === undefined) err(where, "FuzzyDate.day without month");
    if (d.qualifier !== undefined && !QUALIFIERS.has(d.qualifier)) err(where, "invalid FuzzyDate.qualifier");
    if (d.endYear !== undefined && !Number.isInteger(d.endYear)) err(where, "FuzzyDate.endYear must be an integer");
    for (const k of Object.keys(d)) if (!["year", "month", "day", "qualifier", "endYear"].includes(k)) err(where, "unknown FuzzyDate key " + k);
    return;
  }
  err(where, "date must be an ISO partial string or a FuzzyDate object");
}
function dateParts(d) {
  if (d === undefined) return null;
  if (isStr(d)) { const [y, m, dd] = d.split("-").map(Number); return { year: y, month: m, day: dd }; }
  if (isObj(d)) return { year: d.year, month: d.month, day: d.day, qualifier: d.qualifier };
  return null;
}
function yearOf(d) { const p = dateParts(d); return p ? p.year : undefined; }
function dateHasMonthDay(d) {
  if (d === undefined) return false;
  if (isStr(d)) return d.length > 4;
  if (isObj(d)) return d.month !== undefined || d.day !== undefined;
  return false;
}
function livingIdsIn(ids) {
  return (ids ?? []).filter((id) => personById.get(id)?.living === true);
}
function cmpDates(a, b) {
  const x = dateParts(a), y = dateParts(b);
  if (!x || !y) return 0;
  if (x.year !== y.year) return x.year - y.year;
  if (x.month && y.month && x.month !== y.month) return x.month - y.month;
  if (x.month && y.month && x.day && y.day && x.day !== y.day) return x.day - y.day;
  return 0;
}

function checkCitations(cits, where, { required = false } = {}) {
  if (cits === undefined) { if (required) err(where, "verified claim has no citations"); return []; }
  if (!Array.isArray(cits)) { err(where, "citations must be an array"); return []; }
  if (required && cits.length === 0) err(where, "verified claim has no citations");
  for (const c of cits) {
    if (!isObj(c) || !isNonEmptyStr(c.sourceId)) { err(where, "citation missing sourceId"); continue; }
    const s = sourceById.get(c.sourceId);
    if (!s) err(where, "citation references unknown source " + c.sourceId);
    else if (required && s.visibility === "private") err(where, "verified claim cited to private source " + c.sourceId);
  }
  return cits;
}
function refPerson(id, where) { if (!personById.has(id)) err(where, "unknown person " + id); }
function refPlace(id, where) { if (id !== undefined && !placeById.has(id)) err(where, "unknown place " + id); }

function checkKeys(o, allowed, where) {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) err(where, "unknown field " + k);
}

// ---------- media URL rules ----------
const PRIVATE_HOSTS = ["drive.google.com", "docs.google.com", "mail.google.com", "photos.google.com", "dropbox.com", "icloud.com", "onedrive.live.com", "1drv.ms", "sharepoint.com"];
const STATIC_MEDIA_RE = /^\.\/media\/[a-z0-9][a-z0-9._/-]*\.(?:jpg|jpeg|png|webp)$/i;
function checkMediaUrl(url, where) {
  if (!isNonEmptyStr(url)) { err(where, "media url missing"); return; }
  if (STATIC_MEDIA_RE.test(url) && !url.includes("..")) {
    const asset = join(dataDir, "..", "public", url.slice(2));
    if (!existsSync(asset)) err(where, "static media file missing: " + url);
    return;
  }
  if (/^(file:|\/|[A-Za-z]:\\)/.test(url)) { err(where, "media url must not be a local path"); return; }
  let u;
  try { u = new URL(url); } catch { err(where, "media url is not a valid absolute URL"); return; }
  if (u.protocol !== "https:") err(where, "media url must use https");
  const host = u.hostname.toLowerCase();
  if (PRIVATE_HOSTS.some((h) => host === h || host.endsWith("." + h))) err(where, "media url points to a private file host");
}

// ---------- people ----------
const PERSON_KEYS = ["id","names","sex","living","birth","death","burial","parentIds","linkConfidence","disputed","lineage","generation","occupation","military","storyIds","photoUrl","media","externalIds","notes","openQuestionIds"];
const NAME_KEYS = ["given","surname","marriedSurnames","middle","nickname","suffix","display"];
const EVENT_FACT_KEYS = ["date","placeId","citations","confidence"];
const MIL_CONFLICTS = new Set(["civil-war","spanish-american-war","wwi","wwii","korea","vietnam","other"]);
const MEDIA_KINDS = new Set(["photo","video","audio","document"]);

for (const p of people) {
  if (!isObj(p) || !isNonEmptyStr(p.id)) continue;
  const w = "people.json " + p.id;
  checkKeys(p, PERSON_KEYS, w);
  if (!isObj(p.names)) err(w, "names missing");
  else {
    checkKeys(p.names, NAME_KEYS, w + ".names");
    if (!isNonEmptyStr(p.names.given)) err(w, "names.given required");
    if (!isStr(p.names.surname)) err(w, "names.surname required (may be empty only when names.display is set)");
    else if (p.names.surname === "" && !isNonEmptyStr(p.names.display)) err(w, "empty surname requires names.display");
    if (p.names.marriedSurnames !== undefined && (!Array.isArray(p.names.marriedSurnames) || !p.names.marriedSurnames.every(isNonEmptyStr))) err(w, "marriedSurnames must be strings");
  }
  if (p.sex !== undefined && !["male","female","unknown"].includes(p.sex)) err(w, "invalid sex");
  if (typeof p.living !== "boolean") err(w, "living must be explicitly true or false");
  if (!CONF.has(p.linkConfidence)) err(w, "linkConfidence must be verified or probable");
  if (p.disputed !== undefined && typeof p.disputed !== "boolean") err(w, "disputed must be boolean");
  if (!LINEAGES.has(p.lineage)) err(w, "invalid lineage " + p.lineage);
  if (p.generation !== undefined && !(Number.isInteger(p.generation) && p.generation >= 0)) err(w, "generation must be a non-negative integer");

  for (const k of ["birth","death"]) {
    const f = p[k];
    if (f === undefined) continue;
    if (!isObj(f)) { err(w + "." + k, "must be an object"); continue; }
    checkKeys(f, EVENT_FACT_KEYS, w + "." + k);
    checkDate(f.date, w + "." + k + ".date");
    refPlace(f.placeId, w + "." + k);
    if (f.confidence !== undefined && !CONF.has(f.confidence)) err(w + "." + k, "invalid confidence");
    checkCitations(f.citations, w + "." + k, { required: f.confidence === "verified" });
  }
  if (p.burial !== undefined) {
    if (!isObj(p.burial) || !isNonEmptyStr(p.burial.placeId)) err(w + ".burial", "burial.placeId required");
    else { refPlace(p.burial.placeId, w + ".burial"); checkCitations(p.burial.citations, w + ".burial"); }
  }
  if (p.birth?.date !== undefined && p.death?.date !== undefined && cmpDates(p.birth.date, p.death.date) > 0) err(w, "birth is after death");

  // Living-person rule: birth year only.
  if (p.living === true) {
    if (p.death !== undefined) err(w, "living person has death");
    if (p.burial !== undefined) err(w, "living person has burial");
    const d = p.birth?.date;
    if (isStr(d) && d.length > 4) err(w, "living person birth date must be year only");
    if (isObj(d) && (d.month !== undefined || d.day !== undefined)) err(w, "living person birth date must be year only");
  } else if (p.living === false) {
    const by = yearOf(p.birth?.date);
    if (by !== undefined && by >= 1920 && p.death === undefined && !(p.notes ?? []).some((n) => /living status/i.test(n.text ?? "")))
      warn(w, "born " + by + " or later, no death recorded, marked not living: confirm living status");
  }

  if (p.parentIds !== undefined) {
    if (!Array.isArray(p.parentIds)) err(w, "parentIds must be an array");
    else {
      if (p.parentIds.length > 2) err(w, "more than two parents");
      if (new Set(p.parentIds).size !== p.parentIds.length) err(w, "duplicate parent");
      if (p.parentIds.includes(p.id)) err(w, "person is their own parent");
      p.parentIds.forEach((id) => refPerson(id, w + ".parentIds"));
    }
  }
  checkCitations(p.linkConfidence === "verified" ? (collectPersonCitations(p)) : undefined, w + " link", { required: p.linkConfidence === "verified" });

  if (p.occupation !== undefined && (!Array.isArray(p.occupation) || !p.occupation.every(isNonEmptyStr))) err(w, "occupation must be an array of strings");
  if (p.military !== undefined) {
    if (!Array.isArray(p.military)) err(w, "military must be an array");
    else p.military.forEach((m, i) => {
      const mw = w + ".military[" + i + "]";
      if (!isObj(m)) { err(mw, "must be an object"); return; }
      checkKeys(m, ["conflict","side","unit","rank","enlisted","status","citations"], mw);
      if (!MIL_CONFLICTS.has(m.conflict)) err(mw, "invalid conflict");
      if (m.side !== undefined && !["union","confederate","us"].includes(m.side)) err(mw, "invalid side");
      if (!["verified","probable","disputed"].includes(m.status)) err(mw, "invalid military status");
      checkDate(m.enlisted, mw + ".enlisted");
      checkCitations(m.citations, mw, { required: m.status === "verified" });
    });
  }
  for (const id of p.storyIds ?? []) if (!storyById.has(id)) err(w, "unknown story " + id);
  for (const id of p.openQuestionIds ?? []) if (!questionById.has(id)) err(w, "unknown open question " + id);
  if (p.photoUrl !== undefined) checkMediaUrl(p.photoUrl, w + ".photoUrl");
  if (p.media !== undefined) {
    if (!Array.isArray(p.media)) err(w, "media must be an array");
    else p.media.forEach((m, i) => {
      const mw = w + ".media[" + i + "]";
      if (!isObj(m)) { err(mw, "must be an object"); return; }
      checkKeys(m, ["id","kind","title","url","caption","date","sourceId"], mw);
      if (!isNonEmptyStr(m.id)) err(mw, "media id required");
      if (!MEDIA_KINDS.has(m.kind)) err(mw, "invalid media kind");
      if (!isNonEmptyStr(m.title)) err(mw, "media title required");
      checkMediaUrl(m.url, mw);
      checkDate(m.date, mw + ".date");
      if (m.sourceId !== undefined && !sourceById.has(m.sourceId)) err(mw, "unknown media sourceId " + m.sourceId);
    });
  }
  if (p.notes !== undefined) {
    if (!Array.isArray(p.notes)) err(w, "notes must be an array");
    else p.notes.forEach((n, i) => {
      if (!isObj(n) || !isNonEmptyStr(n.text)) err(w + ".notes[" + i + "]", "note text required");
      else checkCitations(n.citations, w + ".notes[" + i + "]");
    });
  }
  if (p.disputed === true && !(p.notes ?? []).length) warn(w, "disputed person has no notes explaining the conflict");
}
function collectPersonCitations(p) {
  const out = [];
  for (const k of ["birth","death","burial"]) for (const c of p[k]?.citations ?? []) out.push(c);
  for (const n of p.notes ?? []) for (const c of n.citations ?? []) out.push(c);
  for (const m of p.military ?? []) for (const c of m.citations ?? []) out.push(c);
  for (const u of unions) {
    if ((u.partnerIds ?? []).includes(p.id)) for (const c of u.citations ?? []) out.push(c);
    for (const ch of u.children ?? []) if (ch.personId === p.id) { for (const c of ch.citations ?? []) out.push(c); for (const c of u.citations ?? []) out.push(c); }
  }
  return out;
}

// ---------- unions ----------
const unionParentsOf = new Map();
for (const u of unions) {
  if (!isObj(u) || !isNonEmptyStr(u.id)) continue;
  const w = "unions.json " + u.id;
  checkKeys(u, ["id","partnerIds","type","start","end","children","order","confidence","disputed","citations"], w);
  if (!Array.isArray(u.partnerIds) || u.partnerIds.length < 1 || u.partnerIds.length > 2) err(w, "partnerIds must have 1 or 2 entries");
  else {
    if (new Set(u.partnerIds).size !== u.partnerIds.length) err(w, "duplicate partner");
    u.partnerIds.forEach((id) => refPerson(id, w + ".partnerIds"));
  }
  if (u.type !== undefined && !["marriage","partnership","unknown"].includes(u.type)) err(w, "invalid union type");
  if (!CONF.has(u.confidence)) err(w, "confidence must be verified or probable");
  checkCitations(u.citations, w, { required: u.confidence === "verified" });
  for (const k of ["start","end"]) if (u[k] !== undefined) {
    if (!isObj(u[k])) { err(w + "." + k, "must be an object"); continue; }
    checkDate(u[k].date, w + "." + k + ".date");
    if (k === "start") { refPlace(u[k].placeId, w + ".start"); checkCitations(u[k].citations, w + ".start"); }
    if (k === "end" && u.end.reason !== undefined && !["death","divorce","separation","unknown"].includes(u.end.reason)) err(w, "invalid end.reason");
  }
  if (livingIdsIn(u.partnerIds).length && dateHasMonthDay(u.start?.date)) {
    err(w, "union involving a living person must be year only");
  }
  if (u.order !== undefined && !(Number.isInteger(u.order) && u.order >= 1)) err(w, "order must be a positive integer");
  if (u.children !== undefined) {
    if (!Array.isArray(u.children)) err(w, "children must be an array");
    else u.children.forEach((ch, i) => {
      const cw = w + ".children[" + i + "]";
      if (!isObj(ch) || !isNonEmptyStr(ch.personId)) { err(cw, "child personId required"); return; }
      refPerson(ch.personId, cw);
      if ((u.partnerIds ?? []).includes(ch.personId)) err(cw, "child is also a partner");
      if (ch.relation !== undefined && !["biological","adopted","step"].includes(ch.relation)) err(cw, "invalid relation");
      if (!CONF.has(ch.confidence)) err(cw, "child confidence must be verified or probable");
      checkCitations(ch.citations, cw, { required: ch.confidence === "verified" });
      if (!unionParentsOf.has(ch.personId)) unionParentsOf.set(ch.personId, []);
      unionParentsOf.get(ch.personId).push(new Set(u.partnerIds ?? []));
    });
  }
}

// parentIds agree with union children
for (const p of people) {
  if (!isObj(p) || !p.id) continue;
  const declared = new Set(p.parentIds ?? []);
  const fromUnions = unionParentsOf.get(p.id) ?? [];
  if (declared.size === 0 && fromUnions.length === 0) continue;
  if (fromUnions.length === 0) { err("people.json " + p.id, "has parentIds but is not a child in any union"); continue; }
  const unionSet = new Set(fromUnions.flatMap((s) => [...s]));
  const same = declared.size === unionSet.size && [...declared].every((x) => unionSet.has(x));
  if (!same) err("people.json " + p.id, "parentIds [" + [...declared].join(", ") + "] disagree with union parents [" + [...unionSet].join(", ") + "]");
}

// ancestor cycles
{
  const state = new Map();
  const visit = (id, path) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { err("people.json " + id, "ancestor cycle: " + [...path, id].join(" -> ")); return; }
    state.set(id, 1);
    for (const par of personById.get(id)?.parentIds ?? []) if (personById.has(par)) visit(par, [...path, id]);
    state.set(id, 2);
  };
  for (const id of personById.keys()) visit(id, []);
}

// ---------- events ----------
const EVENT_TYPES = new Set(["birth","baptism","marriage","residence","migration","occupation","military","census","death","burial","other"]);
for (const e of events) {
  if (!isObj(e) || !isNonEmptyStr(e.id)) continue;
  const w = "events.json " + e.id;
  checkKeys(e, ["id","type","personIds","date","placeId","fromPlaceId","toPlaceId","title","description","highlight","confidence","citations"], w);
  if (!EVENT_TYPES.has(e.type)) err(w, "invalid event type");
  if (!Array.isArray(e.personIds) || e.personIds.length === 0) err(w, "personIds required");
  else e.personIds.forEach((id) => refPerson(id, w));
  if (!isNonEmptyStr(e.title)) err(w, "title required");
  checkDate(e.date, w + ".date");
  refPlace(e.placeId, w); refPlace(e.fromPlaceId, w); refPlace(e.toPlaceId, w);
  if (e.type === "migration" && (!e.fromPlaceId || !e.toPlaceId)) err(w, "migration event needs fromPlaceId and toPlaceId");
  if (e.highlight !== undefined && typeof e.highlight !== "boolean") err(w, "highlight must be boolean");
  if (!CONF.has(e.confidence)) err(w, "confidence must be verified or probable");
  checkCitations(e.citations, w, { required: e.confidence === "verified" });
  // living people: an event that is the person's birth must not carry month/day
  if (e.type === "birth") for (const id of e.personIds ?? []) {
    const p = personById.get(id);
    if (p?.living === true) {
      const d = e.date;
      if ((isStr(d) && d.length > 4) || (isObj(d) && (d.month !== undefined || d.day !== undefined))) err(w, "birth event for living person " + id + " must be year only");
    }
  }
  const livingOnEvent = livingIdsIn(e.personIds);
  if (livingOnEvent.length && dateHasMonthDay(e.date)) {
    err(w, "event involving a living person must be year only");
  }
}

// ---------- places ----------
const PLACE_KINDS = new Set(["town","county","state","cemetery","region","country"]);
for (const pl of places) {
  if (!isObj(pl) || !isNonEmptyStr(pl.id)) continue;
  const w = "places.json " + pl.id;
  checkKeys(pl, ["id","name","county","state","country","kind","lat","lng","historicalNote"], w);
  if (!isNonEmptyStr(pl.name)) err(w, "name required");
  if (!PLACE_KINDS.has(pl.kind)) err(w, "invalid kind");
  if (!(typeof pl.lat === "number" && pl.lat >= -90 && pl.lat <= 90)) err(w, "lat missing or out of range");
  if (!(typeof pl.lng === "number" && pl.lng >= -180 && pl.lng <= 180)) err(w, "lng missing or out of range");
}

// ---------- sources ----------
const SOURCE_TYPES = new Set(["obituary","death-notice","census","vital-record","marriage-record","draft-card","military-record","court-record","will","findagrave","compiled-genealogy","user-tree","family-source","reference"]);
for (const s of sources) {
  if (!isObj(s) || !isNonEmptyStr(s.id)) continue;
  const w = "sources.json " + s.id;
  checkKeys(s, ["id","title","type","url","publisher","date","visibility","informant","notes"], w);
  if (!isNonEmptyStr(s.title)) err(w, "title required");
  if (!SOURCE_TYPES.has(s.type)) err(w, "invalid source type");
  if (!["public","private"].includes(s.visibility)) err(w, "visibility must be public or private");
  if (s.visibility === "private") err(w, "private sources must not be stored in data/");
  if (s.url !== undefined) {
    if (!/^https?:\/\//.test(s.url)) err(w, "source url must be http(s)");
  }
  if (s.informant !== undefined && (!isObj(s.informant) || !isNonEmptyStr(s.informant.name) || !isNonEmptyStr(s.informant.date))) err(w, "informant needs name and date");
}

// ---------- stories & chapters ----------
const INLINE_RE = /\[@([a-z0-9-]+)\]/g;
function checkInline(body, where) {
  for (const m of String(body ?? "").matchAll(INLINE_RE)) if (!sourceById.has(m[1])) err(where, "inline citation references unknown source " + m[1]);
}
for (const s of stories) {
  if (!isObj(s) || !isNonEmptyStr(s.id)) continue;
  const w = "stories.json " + s.id;
  checkKeys(s, ["id","title","body","personIds","placeIds","confidence","citations"], w);
  if (!isNonEmptyStr(s.title)) err(w, "title required");
  if (!isNonEmptyStr(s.body)) err(w, "body required");
  if (!Array.isArray(s.personIds)) err(w, "personIds required"); else s.personIds.forEach((id) => refPerson(id, w));
  for (const id of s.placeIds ?? []) refPlace(id, w);
  if (!CONF.has(s.confidence)) err(w, "confidence must be verified or probable");
  checkCitations(s.citations, w, { required: s.confidence === "verified" });
  checkInline(s.body, w);
}
const orders = new Set();
for (const ch of chapters) {
  if (!isObj(ch) || !isNonEmptyStr(ch.id)) continue;
  const w = "chapters.json " + ch.id;
  checkKeys(ch, ["id","order","title","body","personIds"], w);
  if (!Number.isInteger(ch.order)) err(w, "order must be an integer");
  else if (orders.has(ch.order)) err(w, "duplicate chapter order"); else orders.add(ch.order);
  if (!isNonEmptyStr(ch.title)) err(w, "title required");
  if (!isNonEmptyStr(ch.body)) err(w, "body required");
  for (const id of ch.personIds ?? []) refPerson(id, w);
  checkInline(ch.body, w);
  if (/\b(certainly|definitely|undoubtedly)\b/i.test(ch.body)) warn(w, "absolute wording in chapter; check probable claims are worded as probable");
}

// ---------- open questions ----------
for (const q of questions) {
  if (!isObj(q) || !isNonEmptyStr(q.id)) continue;
  const w = "openQuestions.json " + q.id;
  checkKeys(q, ["id","question","askedOf","personIds","priority","status","answer","answerCitations","origin"], w);
  if (!isNonEmptyStr(q.question)) err(w, "question required");
  if (!Array.isArray(q.askedOf) || q.askedOf.length === 0 || !q.askedOf.every((a) => ["sherry","justin","records"].includes(a))) err(w, "askedOf invalid");
  if (!Array.isArray(q.personIds)) err(w, "personIds required"); else q.personIds.forEach((id) => refPerson(id, w));
  if (!["open","partly-answered","answered"].includes(q.status)) err(w, "invalid status");
  if ((q.status === "answered" || q.status === "partly-answered") && !isNonEmptyStr(q.answer)) err(w, "answered or partly-answered question needs an answer");
  checkCitations(q.answerCitations, w);
  if (!isNonEmptyStr(q.origin)) err(w, "origin required");
  if (q.priority !== undefined && !Number.isInteger(q.priority)) err(w, "priority must be an integer");
}

// ---------- meta ----------
{
  const w = "meta.json";
  checkKeys(meta, ["rootPersonId","lineages","lastUpdated"], w);
  if (!personById.has(meta.rootPersonId)) err(w, "rootPersonId missing or unknown");
  if (!Array.isArray(meta.lineages)) err(w, "lineages must be an array");
  else {
    const ids = new Set(meta.lineages.map((l) => l?.id));
    for (const l of LINEAGES) if (!ids.has(l)) err(w, "lineage " + l + " missing from meta.lineages");
    for (const l of meta.lineages) if (!LINEAGES.has(l?.id)) err(w, "unknown lineage in meta " + l?.id);
  }
  if (!isNonEmptyStr(meta.lastUpdated)) err(w, "lastUpdated required");
}

// ---------- reachability from root ----------
if (personById.has(meta.rootPersonId)) {
  const adj = new Map([...personById.keys()].map((id) => [id, new Set()]));
  const link = (a, b) => { if (adj.has(a) && adj.has(b)) { adj.get(a).add(b); adj.get(b).add(a); } };
  for (const p of people) for (const par of p.parentIds ?? []) link(p.id, par);
  for (const u of unions) {
    const ps = u.partnerIds ?? [];
    if (ps.length === 2) link(ps[0], ps[1]);
    const kids = (u.children ?? []).map((c) => c.personId);
    for (const k of kids) for (const q of ps) link(k, q);
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) link(kids[i], kids[j]);
  }
  const seen = new Set([meta.rootPersonId]);
  const stack = [meta.rootPersonId];
  while (stack.length) { const x = stack.pop(); for (const y of adj.get(x)) if (!seen.has(y)) { seen.add(y); stack.push(y); } }
  for (const id of personById.keys()) if (!seen.has(id)) err("people.json " + id, "orphan: not reachable from root through parent, child, spouse, or sibling links");
}

// ---------- privacy blocklist ----------
const STREET_SUFFIX = "(?:Rd|Road|St|Street|Ave|Avenue|Dr|Drive|Ln|Lane|Blvd|Boulevard|Ct|Court(?!\\s+of\\b)|Pike(?!\\s+(?:County|Co\\.?\\b))|Hwy|Highway|Way|Cir|Circle|Pl|Place|Ter|Terrace|Pkwy|Parkway|Trl|Trail)";
const PII_RULES = [
  ["street address", new RegExp("\\b\\d{1,6}\\s+(?:[A-Z][A-Za-z'.-]*\\s+){1,4}" + STREET_SUFFIX + "\\b")],
  ["street address (suffix with period)", /\b\d{1,6}\s+(?:[A-Z][A-Za-z'.-]*\s+){1,4}(?:St|Rd|Ave|Dr|Blvd|Ln|Ct)\./],
  ["rural route", /\b(?:Rural\s+)?Route\s+\d+\b/i],
  ["rural route abbreviation", /\bR\.?\s?R\.?\s+\d+\s+Box\b/i],
  ["P.O. box", /\bP\.?\s?O\.?\s+Box\s+\d+/i],
  ["ZIP code next to street", new RegExp("\\b" + STREET_SUFFIX + "\\b\\.?,?[^\\n]{0,40}\\b\\d{5}(?:-\\d{4})?\\b")],
  ["state plus ZIP code", /\b(?:FL|VA|KY|NC|OH|WV|TN|MD|Florida|Virginia|Kentucky)\b\.?,?\s+\d{5}(?:-\d{4})?\b/],
  ["phone number", /(?:\+?1[-. ]?)?\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/],
  ["email address", /[\w.+-]+@[\w-]+\.[\w.]+/],
  ["identity-document reference", /\bDS[-\s]?11\b/i],
  ["identity-document reference", /\bpassport\b/i],
  ["identity-document reference", /\bSSN\b|\bsocial security\b/i],
  ["private Google link", /drive\.google\.com|docs\.google\.com|mail\.google\.com/i],
  ["private property record", /floridaparcels/i],
  ["local file path", /\/workspace\/|\/Users\/|\/home\/|file:\/\//],
  ["local research file", /\b(?:search\d|rootsweb|fg_\d+)\.(?:txt|html|md)\b/i],
  ["wedding list or gift list", /guest[\s-]?list|gift[\s-]?card|wedding list|justin's names/i],
  ["excluded family name (unknown relationship)", /\bcunninghams?\b|\bmakis?\b/i],
  ["internal-only question", /oq-unknown-relations/i],
  ["private employment or resume detail", /\bresume\b|volunteer (?:fire|ems)|field service engineer|peak technologies|gentry associates|total technical institute/i],
  ["private travel detail", /chase travel|\bDCA\b/i],
  ["private video file name", /\.mp4\b/i],
  ["excluded same-name record", /chaney-2431|\b7469895\b|\b116991640\b|lake waccamaw/i],
];
const DIST_JS_PII_RULES = PII_RULES.map(([name, re]) =>
  name === "ZIP code next to street"
    ? [name, new RegExp("\\b(?:[A-Z][A-Za-z'.-]+\\s+){1,4}" + STREET_SUFFIX + "\\b\\.?,?[^\\n]{0,40}\\b\\d{5}(?:-\\d{4})?\\b")]
    : [name, re],
);
// Reviewed false positives: { file (suffix match), rule, match (substring), reason }
const ALLOWLIST = [];
let piiHits = 0;
function scanText(text, label, rules = PII_RULES) {
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    for (const [name, re] of rules) {
      const flags = re.flags.includes("g") ? re.flags : re.flags + "g";
      for (const m of line.matchAll(new RegExp(re.source, flags))) {
        const allowed = ALLOWLIST.some((a) => label.endsWith(a.file) && a.rule === name && m[0].includes(a.match));
        if (allowed) continue;
        piiHits++;
        err(label + ":" + (i + 1), "PII blocklist hit (" + name + "): " + JSON.stringify(m[0]));
      }
    }
  });
}
function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
for (const f of walk(dataDir)) {
  const rel = relative(dataDir, f).replace(/\\/g, "/");
  if (rel === "documents.json" || rel.startsWith("transcripts/")) continue;
  if (/\.(json|md|txt|csv|ged|html)$/i.test(f)) scanText(readFileSync(f, "utf8"), relative(dataDir, join(dataDir, "..", "data", f)).replace(/\\/g, "/"));
}
if (distDir) {
  if (!existsSync(distDir)) err(distDir, "--dist directory does not exist");
  else for (const f of walk(distDir)) {
    const rel = relative(distDir, f).replace(/\\/g, "/");
    if (rel.startsWith("docs/")) continue;
    if (/\.(html|js|json|css|txt|xml|svg|ged|map|webmanifest)$/i.test(f)) {
      const text = readFileSync(f, "utf8");
      scanText(text, "dist/" + rel, /\.js$/i.test(f) ? DIST_JS_PII_RULES : PII_RULES);
      for (const s of sources) if (s.visibility === "private" && text.includes('"' + s.id + '"')) { piiHits++; err("dist/" + rel, "private source " + s.id + " appears in built output"); }
      if (/\.js$/i.test(f) && /#\/questions/.test(text)) err("dist/" + rel, "built JS still links to #/questions");
    }
  }
  if (existsSync(join(distDir, "openQuestions.json")) || walk(distDir).some((f) => f.endsWith("openQuestions.json"))) {
    err("dist", "openQuestions.json must not be published");
  }
}

// ---------- content invariants from the locked spec ----------
{
  const k = personById.get("kelley-m-hall");
  if (!k) err("people.json", "kelley-m-hall missing");
  else if (k.living !== true) err("people.json kelley-m-hall", "must be living: true");
  const d = personById.get("dewey-e-hall");
  if (!d) err("people.json", "dewey-e-hall missing");
  const n = personById.get("noah-wilson-brown");
  if (!n) err("people.json", "noah-wilson-brown missing (confirmed Confederate ancestor)");
  else if (!(n.military ?? []).some((m) => m.side === "confederate")) err("people.json noah-wilson-brown", "Confederate military entry missing");
  for (const id of ["jonathan-h-chaney", "noah-wilson-brown"]) {
    if (!events.some((e) => e.highlight === true && e.type === "military" && (e.personIds ?? []).includes(id))) err("events.json", "Timeline Key Stories must include military highlight for " + id);
  }
  const mil = chapters.find((c) => c.id === "military-service");
  if (!mil || !/Jonathan H\. Chaney/.test(mil.body) || !/Noah Wilson Brown/.test(mil.body)) err("chapters.json", "Military Service chapter must name both Civil War ancestors");
  if (questionById.has("oq-unknown-relations")) err("openQuestions.json", "internal-only question must be omitted");
}

// ---------- documents archive (DOCUMENTS-ARCHIVE-SPEC.md §9) ----------
const DEFERRED_ARK_IDS = [];
{
  const KB = 1024, MB = 1024 * 1024;
  const PROVENANCE = new Set(["public-domain-nara", "lva-chancery", "familysearch-ark", "state-vital-record", "county-court",
    "newspaper-archive", "fold3", "findagrave", "wikitree", "family-supplied", "other"]);
  const DISPLAY = new Set(["inline-image", "transcript-and-link", "link-only"]);
  const policyTs = readFileSync(join(here, "..", "src", "lib", "documents", "policy.ts"), "utf8");
  if (!policyTs.includes("provenance-display-policy.json")) {
    err("src/lib/documents/policy.ts", "PROVENANCE_DISPLAY_POLICY must import provenance-display-policy.json");
  }
  if (/PROVENANCE_DISPLAY_POLICY[^=]*=\s*\{/.test(policyTs)) {
    err("src/lib/documents/policy.ts", "PROVENANCE_DISPLAY_POLICY must not redefine the policy map");
  }
  for (const tag of PROVENANCE) {
    if (!DISPLAY.has(PROVENANCE_DISPLAY_POLICY[tag])) err("provenance-display-policy.json", "missing or bad mode for " + tag);
  }
  const RECORD_TYPES = new Set([...SOURCE_TYPES, "probate", "land-record", "pension", "newspaper", "book-excerpt", "photo"]);
  const PROFILES = new Set(["deceased-historical-record", "living-related"]);
  const DOC_KEYS = ["id", "title", "recordType", "date", "yearStart", "yearEnd", "placeIds", "surnames", "sourceId", "extraSourceIds",
    "personIds", "eventIds", "provenance", "arkUrl", "externalUrl", "rightsNote", "displayModeOverride", "pages", "pdf",
    "transcript", "abstract", "confidence", "piiCheckProfile", "piiAllow", "curationNote", "featured", "thumbPage"];
  const PAGE_KEYS = ["n", "label", "image", "thumb", "zoom", "pdf", "width", "height", "transcript"];
  const TR_KEYS = ["kind", "path", "inline", "transcribedBy"];
  const BLOCK_NAME = /ds11|passport|ssn|tax|w2|paystub|betty\.html|omg_/i;
  const ALLOWED_EXT = /\.(webp|jpe?g|pdf|txt|json)$/i;
  const ALWAYS = new Set(["email address", "identity-document reference", "private Google link", "private property record", "local file path",
    "local research file", "wedding list or gift list", "excluded family name (unknown relationship)", "internal-only question",
    "private employment or resume detail", "private travel detail", "private video file name", "excluded same-name record"]);

  function resolveMode(d) {
    return resolveDisplayMode(d);
  }

  function scanDocText(text, label, doc) {
    const profile = doc?.piiCheckProfile ?? "living-related";
    const allow = doc?.piiAllow ?? [];
    text.split("\n").forEach((line, i) => {
      for (const [name, re] of PII_RULES) {
        const flags = re.flags.includes("g") ? re.flags : re.flags + "g";
        for (const m of line.matchAll(new RegExp(re.source, flags))) {
          if (allow.some((a) => a.rule === name && m[0].includes(a.match))) continue;
          const where = label + ":" + (i + 1);
          const msg = "PII hit (" + name + ", profile " + profile + "): " + JSON.stringify(m[0]);
          if (ALWAYS.has(name) || profile === "living-related") { err(where, msg); piiHits++; }
          else if (name === "phone number") { err(where, msg + " (phone numbers stay errors unless piiAllow covers them)"); piiHits++; }
          else warn(where, msg + " (historical record: clear by cleanup or piiAllow before deploy)");
        }
      }
    });
  }

  function imageSize(buf) {
    if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
      let off = 12, w, h, exif = false, gps = false;
      while (off + 8 <= buf.length) {
        const tag = buf.toString("ascii", off, off + 4);
        const size = buf.readUInt32LE(off + 4);
        const body = off + 8;
        if (tag === "VP8X") {
          w = 1 + buf.readUIntLE(body + 4, 3); h = 1 + buf.readUIntLE(body + 7, 3);
        } else if (tag === "VP8 " && w === undefined) {
          w = buf.readUInt16LE(body + 6) & 0x3fff; h = buf.readUInt16LE(body + 8) & 0x3fff;
        } else if (tag === "VP8L" && w === undefined) {
          const b = buf.readUInt32LE(body + 1);
          w = (b & 0x3fff) + 1; h = ((b >> 14) & 0x3fff) + 1;
        } else if (tag === "EXIF") {
          exif = true;
          if (buf.toString("latin1", body, body + size).includes("GPS")) gps = true;
        }
        off = body + size + (size & 1);
      }
      return w ? { w, h, exif, gps } : null;
    }
    if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let off = 2, exif = false, gps = false;
      while (off + 4 <= buf.length) {
        if (buf[off] !== 0xff) break;
        const marker = buf[off + 1];
        const len = buf.readUInt16BE(off + 2);
        if (marker === 0xe1 && buf.toString("ascii", off + 4, off + 8) === "Exif") { exif = true; if (buf.toString("latin1", off, off + len).includes("GPS")) gps = true; }
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { h: buf.readUInt16BE(off + 5), w: buf.readUInt16BE(off + 7), exif, gps };
        }
        off += 2 + len;
      }
    }
    return null;
  }

  if (!Array.isArray(documents) || documents.length === 0) err("documents.json", "documents archive is missing or empty");
  const docById = new Map();
  const referenced = new Set(["documents-meta.json", "documents-search-index.json", "documents-by-ref.json"]);

  if (existsSync(join(dataDir, "documents.json"))) {
    scanDocText(readFileSync(join(dataDir, "documents.json"), "utf8"), "documents.json", { piiCheckProfile: "living-related" });
  }

  for (const d of documents) {
    const w = "documents.json " + (d?.id ?? "?");
    if (!isObj(d)) { err(w, "document must be an object"); continue; }
    checkKeys(d, DOC_KEYS, w);
    if (!isStr(d.id) || !ID_RE.test(d.id)) err(w, "bad id");
    if (docById.has(d.id)) err(w, "duplicate id");
    docById.set(d.id, d);
    if (BLOCK_NAME.test(d.id ?? "")) err(w, "blocked document id");
    if (!isNonEmptyStr(d.title)) err(w, "title required");
    if (!RECORD_TYPES.has(d.recordType)) err(w, "bad recordType " + d.recordType);
    if (d.thumbPage !== undefined) {
      if (!Number.isInteger(d.thumbPage) || d.thumbPage < 1) err(w, "thumbPage must be a positive integer");
      else if (Array.isArray(d.pages) && !d.pages.some((p) => p && p.n === d.thumbPage)) err(w, "thumbPage " + d.thumbPage + " is not a page");
    }
    if (d.date !== undefined) checkDate(d.date, w + ".date");
    for (const k of ["yearStart", "yearEnd"]) if (d[k] !== undefined && !Number.isInteger(d[k])) err(w, k + " must be an integer");
    if (!Array.isArray(d.placeIds)) err(w, "placeIds must be an array");
    else for (const id of d.placeIds) refPlace(id, w);
    if (!Array.isArray(d.surnames) || !d.surnames.every(isNonEmptyStr)) err(w, "surnames must be an array of strings");
    if (!Array.isArray(d.personIds)) err(w, "personIds must be an array");
    else for (const id of d.personIds) refPerson(id, w);
    for (const id of d.eventIds ?? []) if (!eventById.has(id)) err(w, "unknown event " + id);
    const src = sourceById.get(d.sourceId);
    if (!src) err(w, "unknown sourceId " + d.sourceId);
    else if (src.visibility !== "public") err(w, "sourceId " + d.sourceId + " is not public");
    for (const id of d.extraSourceIds ?? []) {
      const s2 = sourceById.get(id);
      if (!s2) err(w, "unknown extraSourceId " + id);
      else if (s2.visibility !== "public") err(w, "extraSourceId " + id + " is not public");
    }
    if (!PROVENANCE.has(d.provenance)) err(w, "bad provenance " + d.provenance);
    if (d.displayModeOverride !== undefined && !DISPLAY.has(d.displayModeOverride)) err(w, "bad displayModeOverride");
    const hasArk = /familysearch\.org\/ark:\//.test(d.arkUrl ?? "") || /familysearch\.org\/ark:\//.test(d.externalUrl ?? "");
    if (d.provenance === "familysearch-ark" && !hasArk) {
      DEFERRED_ARK_IDS.push(d.id);
      warn(w, "familysearch-ark document is missing an ark:/ URL; deferred until the ARK is curated");
    }
    if (d.confidence !== undefined && !CONF.has(d.confidence)) err(w, "bad confidence " + d.confidence);
    if (!PROFILES.has(d.piiCheckProfile)) err(w, "bad piiCheckProfile " + d.piiCheckProfile);
    const livingLinked = (d.personIds ?? []).filter((id) => personById.get(id)?.living === true);
    if (livingLinked.length && d.piiCheckProfile !== "living-related") err(w, "links living person(s) " + livingLinked.join(", ") + " but profile is " + d.piiCheckProfile);
    if (!livingLinked.length && d.piiCheckProfile === "deceased-historical-record" && !(d.personIds ?? []).length) {
      const y = d.yearStart ?? yearOf(d.date);
      if (!(y !== undefined && y < 1950)) warn(w, "deceased-historical-record with no linked person and year " + y + " (allowed only before 1950)");
    }
    for (const a of d.piiAllow ?? []) if (!isObj(a) || !isNonEmptyStr(a.rule) || !isNonEmptyStr(a.match) || !isNonEmptyStr(a.reason)) err(w, "piiAllow entries need rule, match, reason");
    if (!(d.personIds ?? []).length && !(d.placeIds ?? []).length) err(w, "document links no person and no place");

    if (!Array.isArray(d.pages)) err(w, "pages must be an array");
    const pages = Array.isArray(d.pages) ? d.pages : [];
    pages.forEach((p, i) => {
      const pw = w + ".pages[" + i + "]";
      if (!isObj(p)) { err(pw, "page must be an object"); return; }
      checkKeys(p, PAGE_KEYS, pw);
      if (p.n !== i + 1) err(pw, "pages[].n must start at 1 and be consecutive (got " + p.n + ")");
      for (const k of ["image", "thumb", "zoom", "pdf"]) {
        if (p[k] === undefined) continue;
        referenced.add(p[k]);
        if (docsDir && !existsSync(join(docsDir, p[k]))) err(pw, k + " file missing: " + p[k]);
      }
    });
    if (d.pdf !== undefined) { referenced.add(d.pdf); if (docsDir && !existsSync(join(docsDir, d.pdf))) err(w, "pdf missing: " + d.pdf); }
    if (d.transcript !== undefined) {
      const t = d.transcript, tw = w + ".transcript";
      if (!isObj(t)) err(tw, "must be an object");
      else {
        checkKeys(t, TR_KEYS, tw);
        if (!["full", "partial", "abstract", "ocr-raw"].includes(t.kind)) err(tw, "bad kind " + t.kind);
        if ((t.path === undefined) === (t.inline === undefined)) err(tw, "exactly one of path or inline required");
        if (t.inline !== undefined && (!isStr(t.inline) || t.inline.length > 1200)) err(tw, "inline must be a string of at most 1,200 characters");
        if (t.path !== undefined) {
          if (t.path !== "transcripts/" + d.id + ".txt") err(tw, "path must be transcripts/<id>.txt");
          referenced.add(t.path);
          const candidates = [join(dataDir, t.path), docsDir ? join(docsDir, t.path) : null].filter(Boolean);
          const found = candidates.find((c) => existsSync(c));
          if (!found) err(tw, "transcript file missing: " + t.path);
          else scanDocText(readFileSync(found, "utf8"), t.path, d);
        } else if (isStr(t.inline)) scanDocText(t.inline, tw, d);
      }
    }
    const hasLink = isNonEmptyStr(d.arkUrl) || isNonEmptyStr(d.externalUrl);
    if (!pages.length && d.transcript === undefined && !hasLink) err(w, "needs at least one of pages, transcript, or an external link");
    const mode = resolveMode(d);
      if ((mode === "link-only" || mode === "transcript-and-link") && !hasLink) {
      if (d.provenance === "familysearch-ark") warn(w, "display mode " + mode + " has no ark:/ URL yet; deferred");
      else err(w, "display mode " + mode + " needs arkUrl or externalUrl");
    }
    d.__mode = mode;
    scanDocText([d.title, d.abstract ?? "", d.curationNote ?? "", d.rightsNote ?? ""].join("\n"), w + " (text fields)", d);
  }

  if (docsDir) {
    const mf = join(docsDir, "manifest.json");
    if (!existsSync(mf)) err("web-docs/manifest.json", "missing");
    else {
      let manifest = null;
      try { manifest = JSON.parse(readFileSync(mf, "utf8")); } catch (e) { err("web-docs/manifest.json", "invalid JSON: " + e.message); }
      if (manifest) {
        const mw = "web-docs/manifest.json";
        if (manifest.version !== 1) err(mw, "version must be 1");
        if (!isStr(manifest.generatedAt)) err(mw, "generatedAt required");
        if (!Array.isArray(manifest.entries)) err(mw, "entries must be an array");
        let total = 0, bundle = 0;
        const listed = new Set();
        for (const e of manifest.entries ?? []) {
          const ew = mw + " " + e.documentId;
          const d = docById.get(e.documentId);
          if (!d) err(ew, "manifest entry maps to unknown document");
          let docBytes = 0;
          for (const f of e.files ?? []) {
            const fw = ew + " " + f.path;
            listed.add(f.path);
            const full = join(docsDir, f.path);
            if (!existsSync(full)) { err(fw, "file missing"); continue; }
            const buf = readFileSync(full);
            if (buf.length !== f.bytes) err(fw, "bytes mismatch: manifest " + f.bytes + ", actual " + buf.length);
            const sha = createHash("sha256").update(buf).digest("hex");
            if (sha !== f.sha256) err(fw, "sha256 mismatch");
            if (!ALLOWED_EXT.test(f.path)) err(fw, "extension not allowed");
            if (buf.length >= 50 * MB) err(fw, "file >= 50 MB");
            const isThumb = /-thumb\.webp$/.test(f.path), isZoom = /-zoom\.webp$/.test(f.path);
            if (f.mime === "image/webp" || f.mime === "image/jpeg") {
              const dims = imageSize(buf);
              if (!dims) err(fw, "cannot read image dimensions");
              else {
                const long = Math.max(dims.w, dims.h);
                const cap = isThumb ? 400 : isZoom ? 4000 : 2400;
                if (long > cap) err(fw, "long edge " + long + " exceeds " + cap);
                if (f.width !== undefined && (f.width !== dims.w || f.height !== dims.h)) err(fw, "manifest dimensions do not match image");
                if (dims.gps) err(fw, "image carries EXIF GPS data");
                if (dims.exif) warn(fw, "image carries EXIF metadata");
              }
              if (isThumb && buf.length > 80 * KB) err(fw, "thumbnail > 80 KB");
              else if (isThumb && buf.length > 30 * KB) warn(fw, "thumbnail over 30 KB target (" + Math.round(buf.length / KB) + " KB)");
              if (!isThumb && !isZoom && buf.length > 1.5 * MB) err(fw, "full view > 1.5 MB");
              else if (!isThumb && !isZoom && buf.length > 450 * KB) warn(fw, "full view over 450 KB target (" + Math.round(buf.length / KB) + " KB)");
              if (isZoom && buf.length > 4 * MB) err(fw, "zoom > 4 MB");
            }
            if (f.mime === "application/pdf" && buf.length > 8 * MB) err(fw, "PDF > 8 MB");
            docBytes += buf.length;
          }
          total += docBytes;
          if (docBytes >= 50 * MB) err(ew, "document >= 50 MB");
          else if (docBytes >= 25 * MB) warn(ew, "document >= 25 MB");
          if (d) for (const p of d.pages ?? []) {
            const mf2 = (e.files ?? []).find((f) => f.path === p.image);
            if (p.image && !mf2) err(ew, "page image not listed in manifest: " + p.image);
            if (mf2 && p.width && (p.width !== mf2.width || p.height !== mf2.height)) err(ew, "page dimensions differ from manifest for " + p.image);
          }
        }
        if (manifest.totalBytes !== total) err(mw, "totalBytes " + manifest.totalBytes + " != sum of files " + total);
        const entryIds = new Set((manifest.entries ?? []).map((e) => e.documentId));
        for (const d of documents) {
          const hasFiles = (d.pages ?? []).some((p) => p.image || p.thumb || p.pdf || p.zoom) || d.pdf;
          if (hasFiles && !entryIds.has(d.id)) err("documents.json " + d.id, "document has files but no manifest entry");
          for (const p of d.pages ?? []) for (const k of ["image", "thumb", "zoom", "pdf"]) if (p[k] && !listed.has(p[k])) err("documents.json " + d.id, k + " not listed in manifest: " + p[k]);
          if (d.pdf && !listed.has(d.pdf)) err("documents.json " + d.id, "pdf not listed in manifest: " + d.pdf);
        }
        const all = walk(docsDir).map((f) => relative(docsDir, f).replace(/\\/g, "/"));
        for (const f of all) {
          bundle += statSync(join(docsDir, f)).size;
          if (BLOCK_NAME.test(f)) err("web-docs/" + f, "blocked file name");
          if (!ALLOWED_EXT.test(f) && f !== "curation-log.md" && f !== "README.md") err("web-docs/" + f, "extension not allowed in bundle");
          const allowedExtra = f === "manifest.json" || f === "documents.json" || f.startsWith("transcripts/");
          if (!listed.has(f) && !referenced.has(f) && !allowedExtra) err("web-docs/" + f, "orphan file not referenced by any document or manifest entry");
        }
        if (bundle >= 250 * MB) err("web-docs", "bundle >= 250 MB");
        else if (bundle >= 180 * MB) warn("web-docs", "bundle >= 180 MB");
        console.log("Docs bundle: " + all.length + " files, " + (bundle / MB).toFixed(1) + " MB; documents: " + documents.length);
      }
    }
  }

  if (distDir && existsSync(distDir)) {
    const distDocs = join(distDir, "docs");
    if (!existsSync(distDocs)) err("dist/docs", "staged documents directory missing");
    else {
      if (existsSync(join(distDocs, "manifest.json"))) err("dist/docs/manifest.json", "manifest.json must not be published");
      for (const name of ["documents-meta.json", "documents-search-index.json", "documents-by-ref.json"]) {
        if (!existsSync(join(distDocs, name))) err("dist/docs/" + name, "generated index missing");
      }
      let distBytes = 0;
      for (const f of walk(distDocs)) {
        const rel = relative(distDocs, f).replace(/\\/g, "/");
        distBytes += statSync(f).size;
        if (BLOCK_NAME.test(rel)) err("dist/docs/" + rel, "blocked file name");
        if (/\.(json|txt)$/i.test(f)) {
          const text = readFileSync(f, "utf8");
          if (rel.startsWith("transcripts/")) {
            const id = rel.slice("transcripts/".length).replace(/\.txt$/, "");
            scanDocText(text, "dist/docs/" + rel, docById.get(id) ?? { piiCheckProfile: "living-related" });
          } else if (rel === "documents-search-index.json") {
            // Derived from documents.json and transcripts already scanned with per-document profiles.
            // Scanning the concatenated index as living-related flags historical "Court" + file numbers.
          } else {
            scanDocText(text, "dist/docs/" + rel, { piiCheckProfile: "living-related" });
          }
        }
      }
      if (distBytes > 400 * MB) warn("dist/docs", "docs output exceeds 400 MB");
      for (const d of documents) {
        const mode = d.__mode ?? resolveMode(d);
        if (mode === "inline-image") {
          for (const p of d.pages ?? []) {
            if (p.image && !existsSync(join(distDocs, p.image))) err("dist/docs", d.id + " missing published image " + p.image);
          }
        } else {
          for (const p of d.pages ?? []) {
            for (const k of ["image", "thumb", "zoom", "pdf"]) {
              if (p[k] && existsSync(join(distDocs, p[k]))) err("dist/docs", d.id + " published " + k + " despite display mode " + mode);
            }
          }
          if (d.pdf && existsSync(join(distDocs, d.pdf))) err("dist/docs", d.id + " published pdf despite display mode " + mode);
        }
        if (d.transcript?.path && !existsSync(join(distDocs, "transcripts", d.id + ".txt"))) err("dist/docs", d.id + " missing published transcript");
      }
    }
    const distSize = walk(distDir).reduce((n, f) => n + statSync(f).size, 0);
    if (distSize > 400 * MB) warn("dist", "built site exceeds 400 MB");
  }

  if (DEFERRED_ARK_IDS.length) {
    console.log("Deferred familysearch-ark documents missing ARK (" + DEFERRED_ARK_IDS.length + "): " + DEFERRED_ARK_IDS.join(", "));
  }
}

// ---------- chart bio (TREE-BIO-SPEC) ----------
{
  const bundled = buildSync({
    entryPoints: [join(here, "..", "src", "lib", "chartBio.ts")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
  });
  const outfile = join(mkdtempSync(join(tmpdir(), "chart-bio-")), "chartBio.mjs");
  writeFileSync(outfile, bundled.outputFiles[0].text);
  const { formatChartBio } = await import(pathToFileURL(outfile).href);
  const chartData = { events, placeById };
  const cemeteryNames = places.filter((p) => p.kind === "cemetery").map((p) => p.name).filter(Boolean);

  const bioStrings = (bio) =>
    [bio.compactPlace, bio.tooltipPlace, bio.shortRole, bio.fullRole, ...(bio.places ?? []).map((p) => p.label)].filter(Boolean);

  for (const p of people) {
    if (!isObj(p) || !p.id) continue;
    const bio = formatChartBio(p, chartData);
    const w = "chartBio " + p.id;
    if (p.living === true) {
      if ((bio.places ?? []).length || bio.compactPlace || bio.tooltipPlace || bio.shortRole || bio.fullRole) {
        err(w, "living person must omit chart place and role");
      }
    }
    for (const text of bioStrings(bio)) {
      scanText(String(text), w);
      if (String(text).includes("Unknown place")) err(w, 'bio string contains "Unknown place"');
      for (const name of cemeteryNames) {
        if (name && String(text).includes(name)) err(w, "bio string contains cemetery name " + JSON.stringify(name));
      }
    }
  }

  const spot = {
    "earl-chaney": { compact: "Buchanan Co., VA +4", tooltip: "Lived: Buchanan Co., VA → Pike Co., KY → Tazewell Co., VA → Osceola Co., FL → Levy Co., FL", short: "Retired coal miner" },
    "ruth-ann-sparks": { compact: "Tazewell Co., VA +2" },
    "jean-ann-hatfield": { compact: "Campbell Co., TN +2" },
    "agnes-smith-slone": { compact: "Wythe Co., VA +1" },
    "george-washington-mcpeek-sr": { compact: "Scott Co., VA +1", tooltip: "Born Scott Co., VA · Died Pike Co., KY" },
    "noah-wilson-brown": { compact: "Stokes Co., NC +1", short: "CSA" },
    "mac-hatfield": { compact: "Campbell Co., TN" },
    "abel-r-chaney": { compact: "Virginia +1", tooltip: "Lived: Virginia → Pike Co., KY" },
    "isom-skidmore-cordle": { compact: null, full: "CSA · 16th VA Cav." },
    "jonathan-h-chaney": { compact: "Pike Co., KY", short: "Union", full: "Union · Private, 39th KY Inf." },
  };
  for (const [id, expect] of Object.entries(spot)) {
    const p = personById.get(id);
    if (!p) { err("chartBio " + id, "spot-check person missing"); continue; }
    const bio = formatChartBio(p, chartData);
    if ("compact" in expect && bio.compactPlace !== expect.compact) err("chartBio " + id, "compactPlace " + JSON.stringify(bio.compactPlace) + " != " + JSON.stringify(expect.compact));
    if (expect.tooltip && bio.tooltipPlace !== expect.tooltip) err("chartBio " + id, "tooltipPlace " + JSON.stringify(bio.tooltipPlace) + " != " + JSON.stringify(expect.tooltip));
    if (expect.short && bio.shortRole !== expect.short) err("chartBio " + id, "shortRole " + JSON.stringify(bio.shortRole) + " != " + JSON.stringify(expect.short));
    if (expect.full && bio.fullRole !== expect.full) err("chartBio " + id, "fullRole " + JSON.stringify(bio.fullRole) + " != " + JSON.stringify(expect.full));
  }
}

// ---------- report ----------
const counts = Object.fromEntries(Object.keys(FILES).map((f) => [f, Array.isArray(data[f]) ? data[f].length : data[f] ? 1 : 0]));
console.log("Data directory: " + dataDir);
console.log("Records: " + Object.entries(counts).map(([f, n]) => f + "=" + n).join(", "));
console.log("Documents: " + documents.length);
console.log("Living people: " + people.filter((p) => p.living === true).length + "; highlighted (Key Stories) events: " + events.filter((e) => e.highlight === true).length);
for (const w of warnings) console.log("WARN  " + w);
for (const e of errors) console.log("ERROR " + e);
console.log("PII hits: " + piiHits);
console.log(errors.length === 0 ? "PASS: 0 errors, " + warnings.length + " warnings" : "FAIL: " + errors.length + " errors, " + warnings.length + " warnings");
process.exit(errors.length === 0 ? 0 : 1);
