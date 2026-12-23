export type Confidence = "verified" | "probable";

export type FuzzyDate =
  | string
  | {
      year: number;
      month?: number;
      day?: number;
      qualifier?: "about" | "before" | "after";
      endYear?: number;
    };

export type LineageId = "hall" | "hatfield" | "chaney" | "sparks" | "root";

export interface Citation {
  sourceId: string;
  locator?: string;
  note?: string;
}

export interface Person {
  id: string;
  names: {
    given: string;
    surname: string;
    marriedSurnames?: string[];
    middle?: string;
    nickname?: string;
    suffix?: string;
    display?: string;
  };
  sex?: "male" | "female" | "unknown";
  living: boolean;
  birth?: {
    date?: FuzzyDate;
    placeId?: string;
    citations?: Citation[];
    confidence?: Confidence;
  };
  death?: {
    date?: FuzzyDate;
    placeId?: string;
    citations?: Citation[];
    confidence?: Confidence;
  };
  burial?: { placeId: string; citations?: Citation[] };
  parentIds?: string[];
  linkConfidence: Confidence;
  disputed?: boolean;
  lineage: LineageId;
  generation?: number;
  occupation?: string[];
  military?: MilitaryService[];
  storyIds?: string[];
  photoUrl?: string;
  media?: MediaItem[];
  externalIds?: { findagrave?: string; wikitree?: string; familysearch?: string };
  notes?: ResearchNote[];
  openQuestionIds?: string[];
}

export interface MediaItem {
  id: string;
  kind: "photo" | "video" | "audio" | "document";
  title: string;
  url: string;
  caption?: string;
  date?: FuzzyDate;
  sourceId?: string;
}

export interface MilitaryService {
  conflict:
    | "civil-war"
    | "spanish-american-war"
    | "wwi"
    | "wwii"
    | "korea"
    | "vietnam"
    | "other";
  side?: "union" | "confederate" | "us";
  unit?: string;
  rank?: string;
  enlisted?: FuzzyDate;
  status: Confidence | "disputed";
  citations: Citation[];
}

export interface ResearchNote {
  text: string;
  citations?: Citation[];
}

export interface Union {
  id: string;
  partnerIds: [string] | [string, string];
  type?: "marriage" | "partnership" | "unknown";
  start?: { date?: FuzzyDate; placeId?: string; citations?: Citation[] };
  end?: {
    date?: FuzzyDate;
    reason?: "death" | "divorce" | "separation" | "unknown";
  };
  children?: {
    personId: string;
    relation?: "biological" | "adopted" | "step";
    confidence: Confidence;
    citations?: Citation[];
  }[];
  order?: number;
  confidence: Confidence;
  disputed?: boolean;
  citations?: Citation[];
}

export type EventType =
  | "birth"
  | "baptism"
  | "marriage"
  | "residence"
  | "migration"
  | "occupation"
  | "military"
  | "census"
  | "death"
  | "burial"
  | "other";

export interface LifeEvent {
  id: string;
  type: EventType;
  personIds: string[];
  date?: FuzzyDate;
  placeId?: string;
  fromPlaceId?: string;
  toPlaceId?: string;
  title: string;
  description?: string;
  highlight?: boolean;
  confidence: Confidence;
  citations?: Citation[];
}

export interface Place {
  id: string;
  name: string;
  county?: string;
  state?: string;
  country?: string;
  kind: "town" | "county" | "state" | "cemetery" | "region" | "country";
  lat: number;
  lng: number;
  historicalNote?: string;
}

export type SourceType =
  | "obituary"
  | "death-notice"
  | "census"
  | "vital-record"
  | "marriage-record"
  | "draft-card"
  | "military-record"
  | "court-record"
  | "will"
  | "findagrave"
  | "compiled-genealogy"
  | "user-tree"
  | "family-source"
  | "reference";

export interface Source {
  id: string;
  title: string;
  type: SourceType;
  url?: string;
  publisher?: string;
  date?: string;
  visibility: "public" | "private";
  informant?: { name: string; date: string };
  notes?: string;
}

export interface Story {
  id: string;
  title: string;
  body: string;
  personIds: string[];
  placeIds?: string[];
  confidence: Confidence;
  citations?: Citation[];
}

export interface Chapter {
  id: string;
  order: number;
  title: string;
  body: string;
  personIds?: string[];
}

export interface OpenQuestion {
  id: string;
  question: string;
  askedOf: ("sherry" | "justin" | "records")[];
  personIds: string[];
  priority?: number;
  status: "open" | "partly-answered" | "answered";
  answer?: string;
  answerCitations?: Citation[];
  origin: string;
}

export interface Meta {
  rootPersonId: string;
  lineages: { id: LineageId; label: string; side: string }[];
  lastUpdated: string;
}

export type ViewId = "tree" | "timeline" | "places" | "summary" | "questions";
export type DrawerTab = "story" | "family" | "sources" | "notes";
export type ChartKind = "fan" | "pedigree";
export type GenLimit = 4 | 6 | "all";

export interface RouteState {
  view: ViewId;
  personId?: string;
  drawerTab?: DrawerTab;
  placeId?: string;
  chapterId?: string;
  questionId?: string;
  chart?: ChartKind;
  gens?: GenLimit;
  focus?: string;
  lineageFilters?: LineageId[];
  eventTypes?: EventType[];
}
