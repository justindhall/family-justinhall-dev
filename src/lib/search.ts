import { chapters, events, people, placeById, places, sources, stories } from "../data";
import type { Chapter, Person, Place, Source, Story } from "../types";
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

export interface StoryHit {
  kind: "story";
  story: Story;
  personId?: string;
}

export interface ChapterHit {
  kind: "chapter";
  chapter: Chapter;
}

export interface SourceHit {
  kind: "source";
  source: Source;
  personId?: string;
}

export type SearchHit = PersonHit | PlaceHit | StoryHit | ChapterHit | SourceHit;

function wordsOf(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

function haystack(parts: Array<string | undefined>): string {
  return parts.filter(Boolean).join(" ").toLowerCase();
}

function matchesWords(hay: string, words: string[]): boolean {
  return words.every((word) => hay.includes(word));
}

function wordStartScore(hay: string, tokens: string[], words: string[]): number {
  let score = 0;
  for (const word of words) {
    if (tokens.some((token) => token.startsWith(word)) || hay.split(/\s+/).some((part) => part.startsWith(word))) {
      score += 3;
    } else if (hay.includes(word)) {
      score += 1;
    }
  }
  return score;
}

function sourceHay(source: Source): string {
  return haystack([source.title, source.publisher, source.type.replace(/-/g, " ")]);
}

function peopleCiting(sourceId: string): string | undefined {
  for (const person of people) {
    const cites = [
      ...(person.birth?.citations ?? []),
      ...(person.death?.citations ?? []),
      ...(person.burial?.citations ?? []),
      ...(person.notes ?? []).flatMap((n) => n.citations ?? []),
      ...(person.military ?? []).flatMap((m) => m.citations ?? []),
    ];
    if (cites.some((c) => c.sourceId === sourceId)) return person.id;
  }
  for (const story of stories) {
    if ((story.citations ?? []).some((c) => c.sourceId === sourceId) || story.body.includes(`[@${sourceId}]`)) {
      return story.personIds[0];
    }
  }
  return undefined;
}

export function searchAll(query: string, limit = 40): SearchHit[] {
  const words = wordsOf(query);
  if (!words.length) return [];

  const personHits: { hit: PersonHit; score: number }[] = [];
  for (const person of people) {
    const tokens = searchTokens(person);
    const hay = tokens.join(" ");
    if (!matchesWords(hay, words) && !words.every((word) => tokens.some((token) => token.startsWith(word)))) {
      continue;
    }
    personHits.push({
      hit: {
        kind: "person",
        person,
        name: displayName(person),
        lifespan: formatLifespan(person),
        relationship: relationshipToRoot(person.id),
      },
      score: wordStartScore(hay, tokens, words),
    });
  }

  for (const e of events) {
    const pl = e.placeId ? placeById.get(e.placeId) : undefined;
    if (!pl) continue;
    const hay = haystack([pl.name, pl.county, pl.state]);
    if (!matchesWords(hay, words)) continue;
    for (const pid of e.personIds) {
      if (personHits.some((h) => h.hit.person.id === pid)) continue;
      const person = people.find((p) => p.id === pid);
      if (!person) continue;
      personHits.push({
        hit: {
          kind: "person",
          person,
          name: displayName(person),
          lifespan: formatLifespan(person),
          relationship: relationshipToRoot(person.id),
        },
        score: 1,
      });
    }
  }

  personHits.sort((a, b) => b.score - a.score || a.hit.name.localeCompare(b.hit.name));

  const placeHits: PlaceHit[] = [];
  for (const place of places) {
    const hay = haystack([place.name, place.county, place.state, place.country, place.historicalNote]);
    if (!matchesWords(hay, words)) continue;
    placeHits.push({
      kind: "place",
      place,
      subtitle: [place.county, place.state, place.country].filter(Boolean).join(", "),
    });
  }

  const storyHits: StoryHit[] = [];
  for (const story of stories) {
    if (!matchesWords(story.title.toLowerCase(), words)) continue;
    storyHits.push({ kind: "story", story, personId: story.personIds[0] });
  }

  const chapterHits: ChapterHit[] = [];
  for (const chapter of chapters) {
    if (!matchesWords(chapter.title.toLowerCase(), words)) continue;
    chapterHits.push({ kind: "chapter", chapter });
  }

  const sourceHits: SourceHit[] = [];
  for (const source of sources) {
    if (source.visibility !== "public") continue;
    if (!matchesWords(sourceHay(source), words)) continue;
    sourceHits.push({ kind: "source", source, personId: peopleCiting(source.id) });
  }

  return [
    ...personHits.map((row) => row.hit),
    ...placeHits,
    ...chapterHits,
    ...storyHits,
    ...sourceHits,
  ].slice(0, limit);
}
