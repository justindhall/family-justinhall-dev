import peopleJson from "../../data/people.json";
import unionsJson from "../../data/unions.json";
import eventsJson from "../../data/events.json";
import placesJson from "../../data/places.json";
import sourcesJson from "../../data/sources.json";
import storiesJson from "../../data/stories.json";
import chaptersJson from "../../data/chapters.json";
import openQuestionsJson from "../../data/openQuestions.json";
import metaJson from "../../data/meta.json";
import type {
  Chapter,
  LifeEvent,
  Meta,
  OpenQuestion,
  Person,
  Place,
  Source,
  Story,
  Union,
} from "../types";

export const people = peopleJson as Person[];
export const unions = unionsJson as Union[];
export const events = eventsJson as LifeEvent[];
export const places = placesJson as Place[];
export const sources = sourcesJson as Source[];
export const stories = storiesJson as Story[];
export const chapters = chaptersJson as Chapter[];
export const openQuestions = openQuestionsJson as OpenQuestion[];
export const meta = metaJson as Meta;

export const personById = new Map(people.map((p) => [p.id, p]));
export const placeById = new Map(places.map((p) => [p.id, p]));
export const sourceById = new Map(sources.map((s) => [s.id, s]));
export const storyById = new Map(stories.map((s) => [s.id, s]));
export const chapterById = new Map(chapters.map((c) => [c.id, c]));
export const questionById = new Map(openQuestions.map((q) => [q.id, q]));
export const unionById = new Map(unions.map((u) => [u.id, u]));
export const eventById = new Map(events.map((e) => [e.id, e]));

export const rootPerson = personById.get(meta.rootPersonId)!;
export const sortedChapters = [...chapters].sort((a, b) => a.order - b.order);
export const openQuestionCount = openQuestions.filter(
  (q) => q.status === "open" || q.status === "partly-answered",
).length;
