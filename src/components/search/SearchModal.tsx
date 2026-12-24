import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "../ui/Avatar";
import { ConfidenceBadge } from "../ui/ConfidenceBadge";
import { searchAll, type SearchHit } from "../../lib/search";
import { useIsMobile } from "../../hooks/useMediaQuery";
import { sourceTypeLabel } from "../../lib/citations";
import { loadDocumentsByRef, loadDocumentsMeta, loadDocumentsSearchIndex } from "../../lib/documents/load";
import { documentYearLabel, recordTypeLabel } from "../../lib/documents/format";
import { searchDocuments } from "../../lib/documents/search";
import type { ArchiveMeta, DocumentHit } from "../../lib/documents/types";
import { DocumentThumb } from "../documents/DocumentThumb";

export function SearchModal({
  open,
  onClose,
  onSelectPerson,
  onSelectPlace,
  onSelectChapter,
  onSelectDocument,
  onSeeAllDocuments,
}: {
  open: boolean;
  onClose: () => void;
  onSelectPerson: (id: string) => void;
  onSelectPlace: (id: string) => void;
  onSelectChapter: (id: string) => void;
  onSelectDocument: (id: string) => void;
  onSeeAllDocuments: (q: string) => void;
}) {
  const mobile = useIsMobile();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [docHits, setDocHits] = useState<DocumentHit[]>([]);
  const [docTotal, setDocTotal] = useState(0);
  const [coveredSources, setCoveredSources] = useState<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const hits = useMemo(() => searchAll(query), [query]);

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery("");
    setActive(0);
    setDocHits([]);
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    Promise.all([loadDocumentsMeta(), loadDocumentsSearchIndex(), loadDocumentsByRef()])
      .then(([docs, index, byRef]) => {
        const covered = new Set(Object.keys(byRef.source));
        setCoveredSources(covered);
        void docs;
        void index;
      })
      .catch(() => undefined);
    return () => {
      window.clearTimeout(t);
      restoreRef.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open || !query.trim()) {
      setDocHits([]);
      setDocTotal(0);
      return;
    }
    let cancelled = false;
    Promise.all([loadDocumentsMeta(), loadDocumentsSearchIndex()]).then(([docs, index]) => {
      if (cancelled) return;
      const all = searchDocuments(query, docs, index, 50);
      setDocTotal(all.length);
      setDocHits(all.slice(0, 5));
    });
    return () => {
      cancelled = true;
    };
  }, [open, query]);

  const sourceHits = hits.filter(
    (h): h is Extract<SearchHit, { kind: "source" }> => h.kind === "source" && !coveredSources.has(h.source.id),
  );
  const combinedCount = hits.filter((h) => h.kind !== "source" || !coveredSources.has(h.source.id)).length + docHits.length;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === "Tab" && sheetRef.current) {
        const focusable = [
          ...sheetRef.current.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
          ),
        ].filter((el) => !el.hasAttribute("disabled"));
        if (!focusable.length) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((i) => Math.min(i + 1, Math.max(combinedCount - 1, 0)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, combinedCount, onClose]);

  useEffect(() => {
    if (!open) return;
    const el = sheetRef.current?.querySelector<HTMLElement>(".search-results button.is-active");
    el?.scrollIntoView({ block: "nearest" });
  }, [active, open, hits, docHits]);

  function openHit(hit: SearchHit) {
    switch (hit.kind) {
      case "person":
        onSelectPerson(hit.person.id);
        break;
      case "place":
        onSelectPlace(hit.place.id);
        break;
      case "story":
        if (hit.personId) onSelectPerson(hit.personId);
        break;
      case "chapter":
        onSelectChapter(hit.chapter.id);
        break;
      case "source":
        if (hit.personId) onSelectPerson(hit.personId);
        break;
      default: {
        const _exhaustive: never = hit;
        return _exhaustive;
      }
    }
    onClose();
  }

  if (!open) return null;

  const people = hits.filter((h): h is Extract<SearchHit, { kind: "person" }> => h.kind === "person");
  const placeHits = hits.filter((h): h is Extract<SearchHit, { kind: "place" }> => h.kind === "place");
  const storyHits = hits.filter((h): h is Extract<SearchHit, { kind: "story" }> => h.kind === "story");
  const chapterHits = hits.filter((h): h is Extract<SearchHit, { kind: "chapter" }> => h.kind === "chapter");

  let cursor = 0;
  const nextIndex = () => cursor++;

  return (
    <div
      className={`search-modal no-print ${mobile ? "is-mobile" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="search-sheet" ref={sheetRef}>
        <div className="search-header">
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              const buttons = sheetRef.current?.querySelectorAll<HTMLButtonElement>(".search-results button");
              buttons?.[active]?.click();
            }}
            placeholder="Search people, places, documents, stories, and sources"
            aria-label="Search people, places, documents, stories, and sources"
          />
          <button type="button" className="pill" onClick={onClose}>
            × Close
          </button>
        </div>
        <div className="search-results">
          {query.trim() && combinedCount === 0 ? (
            <p className="search-empty">No people, places, documents, stories, or sources match.</p>
          ) : null}
          {people.length > 0 ? (
            <section>
              <h3>People</h3>
              <ul>
                {people.map((hit) => {
                  const idx = nextIndex();
                  return (
                    <li key={hit.person.id}>
                      <button
                        type="button"
                        className={idx === active ? "is-active" : undefined}
                        onMouseEnter={() => setActive(idx)}
                        onClick={() => openHit(hit)}
                      >
                        <Avatar person={hit.person} size={36} />
                        <span className="search-meta">
                          <strong>{hit.name}</strong>
                          <span>
                            {hit.lifespan} · {hit.relationship}
                          </span>
                        </span>
                        <ConfidenceBadge
                          confidence={hit.person.linkConfidence}
                          disputed={hit.person.disputed}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {placeHits.length > 0 ? (
            <section>
              <h3>Places</h3>
              <ul>
                {placeHits.map((hit) => {
                  const idx = nextIndex();
                  return (
                    <li key={hit.place.id}>
                      <button
                        type="button"
                        className={idx === active ? "is-active" : undefined}
                        onMouseEnter={() => setActive(idx)}
                        onClick={() => openHit(hit)}
                      >
                        <span className="place-dot" aria-hidden />
                        <span className="search-meta">
                          <strong>{hit.place.name}</strong>
                          <span>{hit.subtitle || hit.place.kind}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {docHits.length > 0 ? (
            <section>
              <h3>Documents</h3>
              <ul>
                {docHits.map((hit) => {
                  const idx = nextIndex();
                  return (
                    <li key={hit.doc.id}>
                      <button
                        type="button"
                        className={idx === active ? "is-active" : undefined}
                        onMouseEnter={() => setActive(idx)}
                        onClick={() => {
                          onSelectDocument(hit.doc.id);
                          onClose();
                        }}
                      >
                        <span className="search-doc-thumb">
                          <DocumentThumb doc={hit.doc as ArchiveMeta} decorative compact />
                        </span>
                        <span className="search-meta">
                          <strong>{hit.doc.title}</strong>
                          <span>
                            {recordTypeLabel(hit.doc.recordType)} · {documentYearLabel(hit.doc)}
                          </span>
                          {hit.snippetHtml ? (
                            <span className="search-snippet" dangerouslySetInnerHTML={{ __html: hit.snippetHtml }} />
                          ) : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {docTotal > 5 ? (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    onSeeAllDocuments(query);
                    onClose();
                  }}
                >
                  See all {docTotal} documents
                </button>
              ) : null}
            </section>
          ) : null}
          {storyHits.length > 0 || chapterHits.length > 0 ? (
            <section>
              <h3>Stories</h3>
              <ul>
                {chapterHits.map((hit) => {
                  const idx = nextIndex();
                  return (
                    <li key={`ch-${hit.chapter.id}`}>
                      <button
                        type="button"
                        className={idx === active ? "is-active" : undefined}
                        onMouseEnter={() => setActive(idx)}
                        onClick={() => openHit(hit)}
                      >
                        <span className="search-meta">
                          <strong>{hit.chapter.title}</strong>
                          <span>Chapter</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
                {storyHits.map((hit) => {
                  const idx = nextIndex();
                  return (
                    <li key={hit.story.id}>
                      <button
                        type="button"
                        className={idx === active ? "is-active" : undefined}
                        onMouseEnter={() => setActive(idx)}
                        onClick={() => openHit(hit)}
                      >
                        <span className="search-meta">
                          <strong>{hit.story.title}</strong>
                          <span>Story</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {sourceHits.length > 0 ? (
            <section>
              <h3>Sources</h3>
              <ul>
                {sourceHits.map((hit) => {
                  const idx = nextIndex();
                  return (
                    <li key={hit.source.id}>
                      <button
                        type="button"
                        className={idx === active ? "is-active" : undefined}
                        onMouseEnter={() => setActive(idx)}
                        onClick={() => openHit(hit)}
                      >
                        <span className="search-meta">
                          <strong>{hit.source.title}</strong>
                          <span>
                            {sourceTypeLabel(hit.source.type)}
                            {hit.source.publisher ? ` · ${hit.source.publisher}` : ""}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
