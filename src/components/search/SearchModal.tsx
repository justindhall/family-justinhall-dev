import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "../ui/Avatar";
import { ConfidenceBadge } from "../ui/ConfidenceBadge";
import { searchAll, type SearchHit } from "../../lib/search";
import { useIsMobile } from "../../hooks/useMediaQuery";
import { sourceTypeLabel } from "../../lib/citations";

export function SearchModal({
  open,
  onClose,
  onSelectPerson,
  onSelectPlace,
  onSelectChapter,
}: {
  open: boolean;
  onClose: () => void;
  onSelectPerson: (id: string) => void;
  onSelectPlace: (id: string) => void;
  onSelectChapter: (id: string) => void;
}) {
  const mobile = useIsMobile();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const hits = useMemo(() => searchAll(query), [query]);

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery("");
    setActive(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      window.clearTimeout(t);
      restoreRef.current?.focus();
    };
  }, [open]);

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
        setActive((i) => Math.min(i + 1, Math.max(hits.length - 1, 0)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, hits, onClose]);

  useEffect(() => {
    if (!open) return;
    const el = sheetRef.current?.querySelector<HTMLElement>(".search-results button.is-active");
    el?.scrollIntoView({ block: "nearest" });
  }, [active, open, hits]);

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
  const sourceHits = hits.filter((h): h is Extract<SearchHit, { kind: "source" }> => h.kind === "source");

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
              if (e.key === "Enter" && hits[active]) {
                e.preventDefault();
                openHit(hits[active]!);
              }
            }}
            placeholder="Search people, places, stories, and sources"
            aria-label="Search people, places, stories, and sources"
          />
          <button type="button" className="pill" onClick={onClose}>
            × Close
          </button>
        </div>
        <div className="search-results">
          {query.trim() && hits.length === 0 ? (
            <p className="search-empty">No people, places, stories, or sources match.</p>
          ) : null}
          {people.length > 0 ? (
            <section>
              <h3>People</h3>
              <ul>
                {people.map((hit) => {
                  const idx = hits.indexOf(hit);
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
                  const idx = hits.indexOf(hit);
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
          {storyHits.length > 0 || chapterHits.length > 0 ? (
            <section>
              <h3>Stories</h3>
              <ul>
                {chapterHits.map((hit) => {
                  const idx = hits.indexOf(hit);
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
                  const idx = hits.indexOf(hit);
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
                  const idx = hits.indexOf(hit);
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
