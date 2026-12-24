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

export interface Meta {
  rootPersonId: string;
  lineages: { id: LineageId; label: string; side: string }[];
  lastUpdated: string;
}

export type ViewId = "tree" | "timeline" | "places" | "documents" | "summary";
export type DrawerTab = "story" | "family" | "sources" | "notes";
export type ChartKind = "fan" | "pedigree";
export type GenLimit = 4 | 6 | "all";

export type Provenance =
  | "public-domain-nara"
  | "lva-chancery"
  | "familysearch-ark"
  | "state-vital-record"
  | "county-court"
  | "newspaper-archive"
  | "fold3"
  | "findagrave"
  | "wikitree"
  | "family-supplied"
  | "other";

export type DisplayMode = "inline-image" | "transcript-and-link" | "link-only";

export type RecordType =
  | SourceType
  | "probate"
  | "land-record"
  | "pension"
  | "newspaper"
  | "book-excerpt"
  | "photo";

export interface DocumentPage {
  n: number;
  label?: string;
  image?: string;
  thumb?: string;
  zoom?: string;
  pdf?: string;
  width?: number;
  height?: number;
  transcript?: string;
}

export interface DocumentTranscript {
  kind: "full" | "partial" | "abstract" | "ocr-raw";
  path?: string;
  inline?: string;
  transcribedBy?: string;
}

export type DocumentSort = "relevance" | "date-asc" | "date-desc" | "title";
export type DocumentLayout = "grid" | "list";

export interface DocumentRouteFilters {
  q?: string;
  type?: string[];
  surname?: string[];
  year?: string;
  place?: string[];
  person?: string[];
  provenance?: string[];
  transcript?: boolean;
  image?: boolean;
  sort?: DocumentSort;
  layout?: DocumentLayout;
  line?: string[];
}

export interface RouteState {
  view: ViewId;
  personId?: string;
  drawerTab?: DrawerTab;
  placeId?: string;
  chapterId?: string;
  chart?: ChartKind;
  gens?: GenLimit;
  focus?: string;
  lineageFilters?: LineageId[];
  eventTypes?: EventType[];
  documentId?: string;
  documentPage?: number;
  documentFrom?: string;
  documentMissing?: boolean;
  docs?: DocumentRouteFilters;
}
