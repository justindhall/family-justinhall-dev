import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "../ui/Avatar";
import { ConfidenceBadge } from "../ui/ConfidenceBadge";
import { searchAll, type SearchHit } from "../../lib/search";
import { useIsMobile } from "../../hooks/useMediaQuery";

export function SearchModal({
  open,
  onClose,
  onSelectPerson,
  onSelectPlace,
}: {
  open: boolean;
  onClose: () => void;
  onSelectPerson: (id: string) => void;
  onSelectPlace: (id: string) => void;
}) {
  const mobile = useIsMobile();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => searchAll(query), [query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((i) => Math.min(i + 1, Math.max(hits.length - 1, 0)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter" && hits[active]) {
        e.preventDefault();
        openHit(hits[active]!);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, hits, active, onClose]);

  function openHit(hit: SearchHit) {
    if (hit.kind === "person") onSelectPerson(hit.person.id);
    else onSelectPlace(hit.place.id);
    onClose();
  }

  if (!open) return null;

  const people = hits.filter((h): h is Extract<SearchHit, { kind: "person" }> => h.kind === "person");
  const placeHits = hits.filter((h): h is Extract<SearchHit, { kind: "place" }> => h.kind === "place");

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
      <div className="search-sheet">
        <div className="search-header">
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            placeholder="Search people and places"
            aria-label="Search people and places"
          />
          <button type="button" className="pill" onClick={onClose}>
            Esc
          </button>
        </div>
        <div className="search-results">
          {query.trim() && hits.length === 0 ? (
            <p className="search-empty">No one by that name yet.</p>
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
        </div>
      </div>
    </div>
  );
}
