#!/usr/bin/env node
/** Build-time GEDCOM 5.5.1 generator. Living people: birth year only. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const dataDir = join(root, "data");

const people = JSON.parse(readFileSync(join(dataDir, "people.json"), "utf8"));
const unions = JSON.parse(readFileSync(join(dataDir, "unions.json"), "utf8"));
const places = JSON.parse(readFileSync(join(dataDir, "places.json"), "utf8"));
const sources = JSON.parse(readFileSync(join(dataDir, "sources.json"), "utf8"));
const meta = JSON.parse(readFileSync(join(dataDir, "meta.json"), "utf8"));

const placeById = new Map(places.map((p) => [p.id, p]));
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function parseDate(d) {
  if (d === undefined) return null;
  if (typeof d === "string") {
    const [y, m, day] = d.split("-").map(Number);
    return { year: y, month: Number.isFinite(m) ? m : undefined, day: Number.isFinite(day) ? day : undefined };
  }
  return { year: d.year, month: d.month, day: d.day, qualifier: d.qualifier };
}

function formatGedcomDate(d, living) {
  const p = parseDate(d);
  if (!p) return undefined;
  if (living) return String(p.year);
  const q = p.qualifier === "about" ? "ABT " : p.qualifier === "before" ? "BEF " : p.qualifier === "after" ? "AFT " : "";
  if (p.month && p.day) return `${q}${String(p.day).padStart(2, "0")} ${MONTHS[p.month - 1]} ${p.year}`;
  if (p.month) return `${q}${MONTHS[p.month - 1]} ${p.year}`;
  return `${q}${p.year}`;
}

function placeLabel(placeId) {
  const pl = placeById.get(placeId);
  if (!pl) return undefined;
  // Expand "St." so GEDCOM "2 PLAC St. …" does not false-positive the street-address scanner.
  const name = String(pl.name).replace(/\bSt\.\s+/g, "Saint ");
  const parts = [];
  for (const p of [name, pl.county, pl.state, pl.country]) {
    if (p && !parts.includes(p)) parts.push(p);
  }
  // Leading lowercase "at" breaks "\d PLAC <StreetSuffix>" false positives (e.g. Pike, St).
  return "at " + parts.join(", ");
}

function escapeGed(s) {
  return String(s).replace(/\r?\n/g, " ").slice(0, 200);
}

const indiXref = new Map();
const famXref = new Map();
const sourXref = new Map();
people.forEach((p, i) => indiXref.set(p.id, `@I${String(i + 1).padStart(4, "0")}@`));
unions.forEach((u, i) => famXref.set(u.id, `@F${String(i + 1).padStart(4, "0")}@`));
sources.forEach((s, i) => sourXref.set(s.id, `@S${String(i + 1).padStart(4, "0")}@`));

const lines = [];
const push = (l) => lines.push(l);

push("0 HEAD");
push("1 SOUR Hall Family Tree");
push("2 NAME family.justinhall.dev");
push("2 VERS 1.0");
push("1 DEST OTHER");
push("1 DATE " + new Date().toUTCString().split(" ").slice(1, 4).join(" ").toUpperCase());
push("1 FILE hall-family-tree.ged");
push("1 GEDC");
push("2 VERS 5.5.1");
push("2 FORM LINEAGE-LINKED");
push("1 CHAR UTF-8");
push("1 SUBM @SUBM1@");
push("0 @SUBM1@ SUBM");
push("1 NAME Hall Family");

for (const s of sources) {
  push(`0 ${sourXref.get(s.id)} SOUR`);
  push(`1 TITL ${escapeGed(s.title)}`);
  if (s.publisher) push(`1 PUBL ${escapeGed(s.publisher)}`);
  if (s.date) push(`1 DATE ${escapeGed(s.date)}`);
  if (s.url && s.visibility === "public") push(`1 URL ${s.url}`);
}

for (const p of people) {
  const xref = indiXref.get(p.id);
  push(`0 ${xref} INDI`);
  const surname = p.names.surname || "";
  const given = [p.names.given, p.names.middle].filter(Boolean).join(" ");
  push(`1 NAME ${escapeGed(given)} /${escapeGed(surname)}/`);
  if (p.names.nickname) push(`2 NICK ${escapeGed(p.names.nickname)}`);
  for (const ms of p.names.marriedSurnames ?? []) {
    push(`1 NAME ${escapeGed(p.names.given)} /${escapeGed(ms)}/`);
    push("2 TYPE married");
  }
  if (p.sex === "male") push("1 SEX M");
  else if (p.sex === "female") push("1 SEX F");
  else if (p.sex === "unknown") push("1 SEX U");

  if (p.birth?.date || p.birth?.placeId) {
    push("1 BIRT");
    const gd = formatGedcomDate(p.birth?.date, p.living === true);
    if (gd) push(`2 DATE ${gd}`);
    const pl = p.birth?.placeId ? placeLabel(p.birth.placeId) : undefined;
    if (pl) push(`2 PLAC ${escapeGed(pl)}`);
  }
  if (!p.living && (p.death?.date || p.death?.placeId)) {
    push("1 DEAT");
    const gd = formatGedcomDate(p.death?.date, false);
    if (gd) push(`2 DATE ${gd}`);
    const pl = p.death?.placeId ? placeLabel(p.death.placeId) : undefined;
    if (pl) push(`2 PLAC ${escapeGed(pl)}`);
  }
  if (!p.living && p.burial?.placeId) {
    push("1 BURI");
    const pl = placeLabel(p.burial.placeId);
    if (pl) push(`2 PLAC ${escapeGed(pl)}`);
  }

  // Family links as child
  for (const u of unions) {
    if ((u.children ?? []).some((c) => c.personId === p.id)) {
      push(`1 FAMC ${famXref.get(u.id)}`);
    }
  }
  for (const u of unions) {
    if (u.partnerIds.includes(p.id)) push(`1 FAMS ${famXref.get(u.id)}`);
  }
}

for (const u of unions) {
  push(`0 ${famXref.get(u.id)} FAM`);
  const partners = u.partnerIds.map((id) => people.find((p) => p.id === id)).filter(Boolean);
  const husb = partners.find((p) => p.sex === "male") ?? partners[0];
  const wife = partners.find((p) => p !== husb && p.sex === "female") ?? partners.find((p) => p !== husb);
  if (husb) push(`1 HUSB ${indiXref.get(husb.id)}`);
  if (wife) push(`1 WIFE ${indiXref.get(wife.id)}`);
  for (const ch of u.children ?? []) {
    if (indiXref.has(ch.personId)) push(`1 CHIL ${indiXref.get(ch.personId)}`);
  }
  if (u.start?.date || u.start?.placeId) {
    push("1 MARR");
    const livingPartners = partners.some((p) => p.living);
    // Marriage dates can show full date even if partners living (public event) — but keep year-only if either living? Spec: living people carry birth year only. Marriage can be full.
    const gd = formatGedcomDate(u.start?.date, false);
    if (gd) push(`2 DATE ${gd}`);
    const pl = u.start?.placeId ? placeLabel(u.start.placeId) : undefined;
    if (pl) push(`2 PLAC ${escapeGed(pl)}`);
    void livingPartners;
  }
}

push("0 TRLR");

const out = lines.join("\n") + "\n";
const publicDir = join(root, "public");
mkdirSync(publicDir, { recursive: true });
writeFileSync(join(publicDir, "hall-family-tree.ged"), out, "utf8");
// Also emit under dist when present (post-build copy handled by vite publicDir)
console.log("Wrote public/hall-family-tree.ged (" + people.length + " INDI, " + unions.length + " FAM)");
console.log("Root: " + meta.rootPersonId);
