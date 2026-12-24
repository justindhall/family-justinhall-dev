import type {
  Confidence,
  DisplayMode,
  DocumentPage,
  DocumentTranscript,
  FuzzyDate,
  Provenance,
  RecordType,
} from "../../types";

export interface ArchiveMeta {
  id: string;
  title: string;
  recordType: RecordType;
  date?: FuzzyDate;
  yearStart?: number;
  yearEnd?: number;
  placeIds: string[];
  surnames: string[];
  sourceId: string;
  extraSourceIds: string[];
  personIds: string[];
  eventIds: string[];
  provenance: Provenance;
  arkUrl?: string;
  externalUrl?: string;
  rightsNote?: string;
  displayMode: DisplayMode;
  pages: DocumentPage[];
  thumbPage?: number;
  pdf?: string;
  transcript?: DocumentTranscript;
  abstract?: string;
  confidence?: Confidence;
  curationNote?: string;
  featured: boolean;
  hasTranscript: boolean;
  hasImage: boolean;
}

export interface DocumentsByRef {
  person: Record<string, string[]>;
  event: Record<string, string[]>;
  place: Record<string, string[]>;
  source: Record<string, string[]>;
}

export interface DocumentsSearchIndex {
  version: 1;
  docs: string[];
  postings: Record<string, [number, string[]][]>;
  transcripts: Record<string, string>;
}

export type DocumentSort = "relevance" | "date-asc" | "date-desc" | "title";
export type DocumentLayout = "grid" | "list";

export interface DocumentFilters {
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

export interface DocumentHit {
  doc: ArchiveMeta;
  score: number;
  snippet?: string;
  snippetHtml?: string;
}
