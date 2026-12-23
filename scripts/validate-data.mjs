#!/usr/bin/env node
// Zero-dependency validator for the family.justinhall.dev public dataset.
// Usage: node scripts/validate-data.mjs [dataDir] [--dist <builtOutputDir>]
// Exit 0 = no errors. Warnings never fail the build.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const distIdx = args.indexOf("--dist");
const distDir = distIdx >= 0 ? resolve(args[distIdx + 1]) : null;
const dataDir = resolve(args.find((a, i) => !a.startsWith("--") && !(distIdx >= 0 && i === distIdx + 1)) ?? join(here, "..", "data"));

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
for (const f of readdirSync(dataDir)) if (!(f in FILES)) warn(f, "unexpected file in data directory (not validated)");

const people = data["people.json"] ?? [];
const unions = data["unions.json"] ?? [];
const events = data["events.json"] ?? [];
const places = data["places.json"] ?? [];
const sources = data["sources.json"] ?? [];
const stories = data["stories.json"] ?? [];
const chapters = data["chapters.json"] ?? [];
const questions = data["openQuestions.json"] ?? [];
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
function checkMediaUrl(url, where) {
  if (!isNonEmptyStr(url)) { err(where, "media url missing"); return; }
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
  if (/\.(json|md|txt|csv|ged|html)$/i.test(f)) scanText(readFileSync(f, "utf8"), relative(dataDir, join(dataDir, "..", "data", f)).replace(/\\/g, "/"));
}
if (distDir) {
  if (!existsSync(distDir)) err(distDir, "--dist directory does not exist");
  else for (const f of walk(distDir)) {
    if (/\.(html|js|json|css|txt|xml|svg|ged|map|webmanifest)$/i.test(f)) {
      const text = readFileSync(f, "utf8");
      scanText(text, "dist/" + relative(distDir, f), /\.js$/i.test(f) ? DIST_JS_PII_RULES : PII_RULES);
      for (const s of sources) if (s.visibility === "private" && text.includes('"' + s.id + '"')) { piiHits++; err("dist/" + relative(distDir, f), "private source " + s.id + " appears in built output"); }
    }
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
  const h = personById.get("hezekiah-chaney-sr");
  if (h && (h.military ?? []).some((m) => m.status !== "disputed")) err("people.json hezekiah-chaney-sr", "Revolutionary War service must be disputed");
}

// ---------- report ----------
const counts = Object.fromEntries(Object.keys(FILES).map((f) => [f, Array.isArray(data[f]) ? data[f].length : data[f] ? 1 : 0]));
console.log("Data directory: " + dataDir);
console.log("Records: " + Object.entries(counts).map(([f, n]) => f + "=" + n).join(", "));
console.log("Living people: " + people.filter((p) => p.living === true).length + "; highlighted (Key Stories) events: " + events.filter((e) => e.highlight === true).length);
for (const w of warnings) console.log("WARN  " + w);
for (const e of errors) console.log("ERROR " + e);
console.log("PII hits: " + piiHits);
console.log(errors.length === 0 ? "PASS: 0 errors, " + warnings.length + " warnings" : "FAIL: " + errors.length + " errors, " + warnings.length + " warnings");
process.exit(errors.length === 0 ? 0 : 1);
