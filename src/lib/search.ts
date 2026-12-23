import { people, places, events, placeById } from "../data";
import type { Person, Place } from "../types";
import { formatLifespan } from "./dates";
import { displayName, searchTokens } from "./names";
import { relationshipToRoot } from "./relationships";

export interface PersonHit {
  kind: "person";
  person: Person;
  name: string;
  lifespan: string;
  relationship: string;
}

export interface PlaceHit {
  kind: "place";
  place: Place;
  subtitle: string;
}

export type SearchHit = PersonHit | PlaceHit;

export function searchAll(query: string, limit = 40): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const personHits: PersonHit[] = [];
  for (const person of people) {
    const tokens = searchTokens(person);
    const hay = tokens.join(" ");
    if (!hay.includes(q) && !tokens.some((t) => t.startsWith(q))) continue;
    personHits.push({
      kind: "person",
      person,
      name: displayName(person),
      lifespan: formatLifespan(person),
      relationship: relationshipToRoot(person.id),
    });
  }

  const placeHits: PlaceHit[] = [];
  for (const place of places) {
    const hay = [place.name, place.county, place.state, place.country, place.historicalNote]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (!hay.includes(q)) continue;
    placeHits.push({
      kind: "place",
      place,
      subtitle: [place.county, place.state, place.country].filter(Boolean).join(", "),
    });
  }

  // Also match people via event place names
  for (const e of events) {
    const pl = e.placeId ? placeById.get(e.placeId) : undefined;
    if (!pl) continue;
    const hay = [pl.name, pl.county, pl.state].filter(Boolean).join(" ").toLowerCase();
    if (!hay.includes(q)) continue;
    for (const pid of e.personIds) {
      if (personHits.some((h) => h.person.id === pid)) continue;
      const person = people.find((p) => p.id === pid);
      if (!person) continue;
      personHits.push({
        kind: "person",
        person,
        name: displayName(person),
        lifespan: formatLifespan(person),
        relationship: relationshipToRoot(person.id),
      });
    }
  }

  return [...personHits, ...placeHits].slice(0, limit);
}
