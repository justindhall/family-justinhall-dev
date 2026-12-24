import type { FuzzyDate, LifeEvent, MilitaryService, Person, Place } from "../types";
import { yearOf } from "./dates";
import { militaryTag } from "./military";

export interface ChartBioData {
  events: readonly LifeEvent[];
  placeById: ReadonlyMap<string, Place>;
}

export type ChartPlaceSrc = "lived" | "birth" | "death";

export interface ChartPlace {
  key: string;
  label: string;
  src: ChartPlaceSrc;
  state?: string;
  countyOrTown: boolean;
}

export interface ChartBio {
  places: ChartPlace[];
  source: "lived" | "birthDeath";
  compactPlace: string | null;
  tooltipPlace: string | null;
  shortRole: string | null;
  fullRole: string | null;
  isMilitaryRole: boolean;
}

interface RawPlace {
  placeId: string;
  year: number;
  k: number;
  order: number;
  src: ChartPlaceSrc;
}

const STATE_NAMES: Record<string, string> = {
  VA: "Virginia",
  KY: "Kentucky",
  NC: "North Carolina",
  TN: "Tennessee",
  WV: "West Virginia",
  OH: "Ohio",
  FL: "Florida",
  MD: "Maryland",
  TX: "Texas",
};

const STATE_CODES: [string, string][] = [
  ["North Carolina", "NC"],
  ["West Virginia", "WV"],
  ["South Carolina", "SC"],
  ["Kentucky", "KY"],
  ["Virginia", "VA"],
  ["Tennessee", "TN"],
  ["Florida", "FL"],
  ["Maryland", "MD"],
  ["Ohio", "OH"],
  ["Texas", "TX"],
];

const UNDATED_LIVED_YEAR = Number.POSITIVE_INFINITY;

function eventYear(date: FuzzyDate | undefined, fallback: number): number {
  return yearOf(date) ?? fallback;
}

function countyLabel(county: string, state: string): string {
  const short = county.endsWith(" County") ? `${county.slice(0, -" County".length)} Co.,` : `${county},`;
  return `${short} ${state}`;
}

function normalizePlace(place: Place): ChartPlace | null {
  if (place.kind === "cemetery") {
    if (place.county && place.state) {
      return {
        key: `c:${place.county}|${place.state}`,
        label: countyLabel(place.county, place.state),
        src: "lived",
        state: place.state,
        countyOrTown: true,
      };
    }
    if (place.state) {
      return {
        key: `s:${place.state}`,
        label: STATE_NAMES[place.state] ?? place.name,
        src: "lived",
        state: place.state,
        countyOrTown: false,
      };
    }
    return null;
  }

  if (place.county && place.state) {
    return {
      key: `c:${place.county}|${place.state}`,
      label: countyLabel(place.county, place.state),
      src: "lived",
      state: place.state,
      countyOrTown: true,
    };
  }

  if ((place.kind === "town" || place.kind === "region") && !place.county && place.state) {
    return {
      key: `c:town:${place.id}`,
      label: `${place.name}, ${place.state}`,
      src: "lived",
      state: place.state,
      countyOrTown: true,
    };
  }

  if (place.kind === "state" || (place.state && !place.county && place.kind !== "country")) {
    const state = place.state ?? "";
    return {
      key: `s:${state || place.id}`,
      label: (state && STATE_NAMES[state]) || place.name,
      src: "lived",
      state: state || undefined,
      countyOrTown: false,
    };
  }

  if (place.kind === "country" || (!place.state && !place.county)) {
    return {
      key: `n:${place.name}`,
      label: place.name,
      src: "lived",
      countyOrTown: false,
    };
  }

  return null;
}

function collectLived(person: Person, events: readonly LifeEvent[]): RawPlace[] {
  const out: RawPlace[] = [];
  events.forEach((event, order) => {
    if (!event.personIds.includes(person.id)) return;
    if ((event.type === "residence" || event.type === "census") && event.placeId) {
      out.push({
        placeId: event.placeId,
        year: eventYear(event.date, UNDATED_LIVED_YEAR),
        k: 1,
        order,
        src: "lived",
      });
      return;
    }
    if (event.type !== "migration") return;
    const year = eventYear(event.date, UNDATED_LIVED_YEAR);
    if (event.fromPlaceId || event.toPlaceId) {
      if (event.fromPlaceId) {
        out.push({ placeId: event.fromPlaceId, year, k: 0, order, src: "lived" });
      }
      if (event.toPlaceId) {
        out.push({ placeId: event.toPlaceId, year, k: 2, order, src: "lived" });
      }
      return;
    }
    if (event.placeId) {
      out.push({ placeId: event.placeId, year, k: 1, order, src: "lived" });
    }
  });
  return out;
}

export function chartPlaces(person: Person, data: ChartBioData): ChartPlace[] {
  if (person.living === true) return [];

  const lived = collectLived(person, data.events);
  const raw: RawPlace[] = [...lived];
  if (person.birth?.placeId) {
    raw.push({
      placeId: person.birth.placeId,
      year: eventYear(person.birth.date, Number.NEGATIVE_INFINITY),
      k: -1,
      order: -1,
      src: "birth",
    });
  }
  if (person.death?.placeId) {
    raw.push({
      placeId: person.death.placeId,
      year: eventYear(person.death.date, Number.POSITIVE_INFINITY),
      k: 3,
      order: data.events.length,
      src: "death",
    });
  }

  raw.sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    if (a.k !== b.k) return a.k - b.k;
    return a.order - b.order;
  });

  const normalized: ChartPlace[] = [];
  for (const entry of raw) {
    const place = data.placeById.get(entry.placeId);
    if (!place) continue;
    const next = normalizePlace(place);
    if (!next) continue;
    normalized.push({ ...next, src: entry.src });
  }

  const detailedStates = new Set(
    normalized.filter((p) => p.countyOrTown && p.state).map((p) => p.state as string),
  );
  const withoutRedundantStates = normalized.filter(
    (p) => p.countyOrTown || !p.state || !detailedStates.has(p.state),
  );

  const seen = new Set<string>();
  const deduped: ChartPlace[] = [];
  for (const place of withoutRedundantStates) {
    if (seen.has(place.key)) continue;
    seen.add(place.key);
    deduped.push(place);
  }
  return deduped;
}

export function compactPlace(places: readonly ChartPlace[]): string | null {
  if (places.length === 0) return null;
  if (places.length === 1) return places[0]!.label;
  return `${places[0]!.label} +${places.length - 1}`;
}

export function tooltipPlace(
  places: readonly ChartPlace[],
  source: "lived" | "birthDeath",
): string | null {
  if (places.length === 0) return null;
  if (source === "lived") return `Lived: ${places.map((p) => p.label).join(" → ")}`;
  if (places.length === 2 && places[0]!.src === "birth" && places[1]!.src === "death") {
    return `Born ${places[0]!.label} · Died ${places[1]!.label}`;
  }
  if (places.length === 1) return places[0]!.label;
  return places.map((p) => p.label).join(" → ");
}

function shortenMilitaryText(value: string): string {
  let text = value.replace(/\s*\([^)]*\)/g, "");
  text = text.replace(/\b(?:Co\.|Company)\s+[A-Z]\b,?\s*/gi, "");
  text = text.replace(/\bRegiment\b/gi, "");
  text = text.replace(/\bInfantry\b/gi, "Inf.");
  text = text.replace(/\bCavalry\b/gi, "Cav.");
  for (const [name, code] of STATE_CODES) {
    text = text.replace(new RegExp(`\\b${name}\\b`, "g"), code);
  }
  return text.replace(/\s+,/g, ",").replace(/,{2,}/g, ",").replace(/\s{2,}/g, " ").replace(/^,\s*/, "").trim();
}

function militaryFullRole(m: MilitaryService): string {
  const disputed = m.status === "disputed";
  const raw = militaryTag(disputed ? { ...m, status: "probable" } : m);
  let label = raw;
  if (m.side === "confederate") label = label.replace(/^Confederate\b/, "CSA");
  const shortened = shortenMilitaryText(label);
  const base = shortened || label;
  return disputed ? `${base} · Disputed` : base;
}

function militaryShortRole(m: MilitaryService): string {
  if (m.side === "union") return "Union";
  if (m.side === "confederate") return "CSA";
  if (m.conflict === "spanish-american-war") return "Spanish-American War";
  if (m.conflict === "wwi") return "World War I";
  if (m.conflict === "wwii") return "World War II";
  if (m.conflict === "korea") return "Korea";
  if (m.conflict === "vietnam") return "Vietnam";
  if (m.side === "us" || m.conflict === "other") return "U.S. Army";
  return "U.S. Army";
}

export function isMilitaryRole(person: Person): boolean {
  return person.living !== true && Boolean(person.military?.[0]);
}

export function shortRole(person: Person): string | null {
  if (person.living === true) return null;
  const military = person.military?.[0];
  if (military) return militaryShortRole(military);
  const occupation = person.occupation?.[0]?.trim();
  return occupation || null;
}

export function fullRole(person: Person): string | null {
  if (person.living === true) return null;
  const military = person.military?.[0];
  if (military) return militaryFullRole(military);
  if (person.occupation?.length) return person.occupation.join(" · ");
  return null;
}

export function formatChartBio(person: Person, data: ChartBioData): ChartBio {
  if (person.living === true) {
    return {
      places: [],
      source: "birthDeath",
      compactPlace: null,
      tooltipPlace: null,
      shortRole: null,
      fullRole: null,
      isMilitaryRole: false,
    };
  }
  const lived = collectLived(person, data.events);
  const places = chartPlaces(person, data);
  const source = lived.length > 0 ? "lived" : "birthDeath";
  return {
    places,
    source,
    compactPlace: compactPlace(places),
    tooltipPlace: tooltipPlace(places, source),
    shortRole: shortRole(person),
    fullRole: fullRole(person),
    isMilitaryRole: isMilitaryRole(person),
  };
}

export function chartBioAriaSuffix(person: Person, data: ChartBioData): string {
  const bio = formatChartBio(person, data);
  return [bio.compactPlace, bio.shortRole].filter(Boolean).join(" · ");
}

export function chartPreviewBio(person: Person, data: ChartBioData): string | null {
  const bio = formatChartBio(person, data);
  const line = [bio.tooltipPlace, bio.fullRole].filter(Boolean).join(" · ");
  return line || null;
}

export function barePlace(places: readonly ChartPlace[]): string | null {
  return places[0]?.label ?? null;
}
