import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { personById, placeById } from "../../data";
import { useDocumentsMeta } from "../../hooks/useDocuments";
import { useIsMobile } from "../../hooks/useMediaQuery";
import { applyDocumentFilters, defaultSort, sortDocuments } from "../../lib/documents/filters";
import { documentPlaceLabel, documentYearLabel, placeShort, recordTypeLabel } from "../../lib/documents/format";
import { loadDocumentsSearchIndex } from "../../lib/documents/load";
import { FAMILY_LINE_SURNAMES, PROVENANCE_LABELS } from "../../lib/documents/policy";
import { searchDocuments } from "../../lib/documents/search";
import type { ArchiveMeta, DocumentFilters, DocumentsSearchIndex } from "../../lib/documents/types";
import { displayName } from "../../lib/names";
import type { DocumentRouteFilters, Provenance, RecordType } from "../../types";
import { DocumentThumb } from "./DocumentThumb";
import { ProvenanceBadge } from "./ProvenanceBadge";

const TYPE_BUCKETS: { label: string; types: RecordType[] }[] = [
  { label: "Census", types: ["census"] },
  { label: "Vital records", types: ["vital-record", "marriage-record"] },
  { label: "Wills & probate", types: ["will", "probate"] },
  { label: "Court & chancery", types: ["court-record"] },
  { label: "Military & pensions", types: ["military-record", "draft-card", "pension"] },
  { label: "Land & deeds", types: ["land-record"] },
  { label: "Obituaries & newspapers", types: ["obituary", "death-notice", "newspaper"] },
  { label: "Books & compiled", types: ["compiled-genealogy", "reference", "user-tree", "book-excerpt"] },
];

const YEAR_PICKS = [
  { id: "before-1800", label: "Before 1800" },
  { id: "1800-1849", label: "1800–1849" },
  { id: "1850-1899", label: "1850–1899" },
  { id: "1900-1949", label: "1900–1949" },
  { id: "1950-present", label: "1950–present" },
  { id: "undated", label: "Undated" },
];

const PAGE = 36;

function toggle(list: string[] | undefined, value: string): string[] | undefined {
  const next = new Set(list ?? []);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next.size ? [...next] : undefined;
}

export function DocumentsView({
  filters,
  missingId,
  onFiltersChange,
  onOpenDocument,
}: {
  filters: DocumentRouteFilters;
  missingId?: string;
  onFiltersChange: (next: DocumentRouteFilters) => void;
  onOpenDocument: (id: string) => void;
}) {
  const mobile = useIsMobile();
  const { docs, error, reload } = useDocumentsMeta(true);
  const [index, setIndex] = useState<DocumentsSearchIndex | null>(null);
  const [sheet, setSheet] = useState(false);
  const [visible, setVisible] = useState(PAGE);
  const [draftQ, setDraftQ] = useState(filters.q ?? "");
  const sheetRef = useRef<HTMLDivElement>(null);
  const sheetRestoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setDraftQ(filters.q ?? "");
  }, [filters.q]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if ((filters.q ?? "") !== draftQ) onFiltersChange({ ...filters, q: draftQ || undefined });
    }, 120);
    return () => window.clearTimeout(t);
  }, [draftQ, filters, onFiltersChange]);

  useEffect(() => {
    loadDocumentsSearchIndex()
      .then(setIndex)
      .catch(() => setIndex(null));
  }, []);

  useEffect(() => {
    setVisible(PAGE);
  }, [filters]);

  useLayoutEffect(() => {
    if (!sheet) return;
    sheetRestoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    sheetRef.current?.querySelector<HTMLElement>('[aria-label="Close"]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (!sheetRef.current) return;
      if (document.querySelector(".search-modal")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setSheet(false);
        return;
      }
      if (e.key !== "Tab") return;
      const focusable = [
        ...sheetRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => !el.hasAttribute("disabled"));
      if (!focusable.length) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement;
      const inside = active instanceof HTMLElement && sheetRef.current.contains(active);
      if (!inside) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      sheetRestoreRef.current?.focus();
    };
  }, [sheet]);

  const hits = useMemo(() => {
    if (!docs) return [];
    return searchDocuments(filters.q ?? "", docs, index, 200);
  }, [docs, filters.q, index]);

  const filtered = useMemo(() => {
    if (!docs) return [];
    const matched = applyDocumentFilters(docs, filters as DocumentFilters, filters.q ? hits : undefined);
    const sort = defaultSort(filters as DocumentFilters);
    return sortDocuments(matched, sort, hits, !filters.q && sort === "date-asc");
  }, [docs, filters, hits]);

  const shown = filtered.slice(0, visible);
  const layout = filters.layout ?? "grid";
  const snippetById = new Map(hits.map((h) => [h.doc.id, h]));

  const surnames = useMemo(() => [...new Set((docs ?? []).flatMap((d) => d.surnames))].sort(), [docs]);
  const places = useMemo(() => [...new Set((docs ?? []).flatMap((d) => d.placeIds))].sort(), [docs]);
  const people = useMemo(() => [...new Set((docs ?? []).flatMap((d) => d.personIds))].sort(), [docs]);
  const provenances = useMemo(
    () => [...new Set((docs ?? []).map((d) => d.provenance))] as Provenance[],
    [docs],
  );

  const activeCount =
    (filters.type?.length ?? 0) +
    (filters.surname?.length ?? 0) +
    (filters.place?.length ?? 0) +
    (filters.person?.length ?? 0) +
    (filters.provenance?.length ?? 0) +
    (filters.line?.length ?? 0) +
    (filters.year ? 1 : 0) +
    (filters.transcript ? 1 : 0) +
    (filters.image ? 1 : 0);

  function patch(next: Partial<DocumentRouteFilters>) {
    onFiltersChange({ ...filters, ...next });
  }

  function clearAll() {
    onFiltersChange({ layout: filters.layout, sort: filters.sort });
    setDraftQ("");
  }

  return (
    <div className="documents-view">
      <header className="documents-header">
        <h1>Documents</h1>
        <p className="documents-subtitle">
          {docs ? `${docs.length} scans and transcriptions behind the family tree.` : "Loading the archive…"}
        </p>
      </header>

      {missingId ? <p className="documents-notice">That document isn't in the archive.</p> : null}

      <div className="documents-toolbar">
        <label className="documents-search">
          <span className="sr-only">Search documents</span>
          <input
            value={draftQ}
            onChange={(e) => setDraftQ(e.target.value)}
            placeholder={mobile ? "Search documents, people, transcripts" : "Search documents, people, places, transcripts"}
          />
        </label>
        {mobile ? (
          <>
            <button type="button" className="pill" onClick={() => setSheet(true)}>
              Filters{activeCount ? ` · ${activeCount}` : ""}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={layout === "grid" ? "Show as list" : "Show as grid"}
              onClick={() => patch({ layout: layout === "grid" ? "list" : "grid" })}
            >
              {layout === "grid" ? "List" : "Grid"}
            </button>
          </>
        ) : (
          <>
            <FacetSelect
              label="Record type"
              values={filters.type}
              options={TYPE_BUCKETS.filter((b) => (docs ?? []).some((d) => b.types.includes(d.recordType))).map((b) => ({
                id: b.types.join(","),
                label: b.label,
              }))}
              onToggle={(id) => {
                const types = id.split(",");
                const current = new Set(filters.type ?? []);
                const allOn = types.every((t) => current.has(t));
                for (const t of types) {
                  if (allOn) current.delete(t);
                  else current.add(t);
                }
                patch({ type: current.size ? [...current] : undefined });
              }}
            />
            <FacetSelect
              label="Surname"
              values={filters.surname}
              options={surnames.map((s) => ({ id: s, label: s }))}
              extra={
                <div className="line-picks">
                  {(Object.keys(FAMILY_LINE_SURNAMES) as Array<keyof typeof FAMILY_LINE_SURNAMES>).map((line) => (
                    <button
                      key={line}
                      type="button"
                      className={`chip ${filters.line?.includes(line) ? "is-on" : ""}`}
                      onClick={() => patch({ line: toggle(filters.line, line) })}
                    >
                      {line[0]!.toUpperCase() + line.slice(1)}
                    </button>
                  ))}
                </div>
              }
              onToggle={(id) => patch({ surname: toggle(filters.surname, id) })}
            />
            <FacetSelect
              label="Place"
              values={filters.place}
              options={places.map((id) => ({ id, label: placeShort(id) }))}
              onToggle={(id) => patch({ place: toggle(filters.place, id) })}
            />
            <FacetSelect
              label="Years"
              values={filters.year ? [filters.year] : undefined}
              options={YEAR_PICKS}
              onToggle={(id) => patch({ year: filters.year === id ? undefined : id })}
            />
            <FacetSelect
              label="Person"
              values={filters.person}
              options={people.map((id) => ({ id, label: personById.get(id) ? displayName(personById.get(id)!) : id }))}
              onToggle={(id) => patch({ person: toggle(filters.person, id) })}
            />
            <FacetSelect
              label="Archive"
              values={filters.provenance}
              options={provenances.map((id) => ({ id, label: PROVENANCE_LABELS[id] }))}
              onToggle={(id) => patch({ provenance: toggle(filters.provenance, id) })}
            />
            <button
              type="button"
              className={`chip ${filters.transcript ? "is-on" : ""}`}
              aria-pressed={Boolean(filters.transcript)}
              onClick={() => patch({ transcript: filters.transcript ? undefined : true })}
            >
              Has transcript
            </button>
            <button
              type="button"
              className={`chip ${filters.image ? "is-on" : ""}`}
              aria-pressed={Boolean(filters.image)}
              onClick={() => patch({ image: filters.image ? undefined : true })}
            >
              Has image
            </button>
            <label className="documents-sort">
              <span className="sr-only">Sort</span>
              <select
                value={defaultSort(filters as DocumentFilters)}
                onChange={(e) => patch({ sort: e.target.value as DocumentRouteFilters["sort"] })}
              >
                <option value="date-asc">Oldest first</option>
                <option value="date-desc">Newest first</option>
                <option value="title">Title A–Z</option>
                <option value="relevance">Most relevant</option>
              </select>
            </label>
            <div className="layout-toggle" role="group" aria-label="Layout">
              <button type="button" className={layout === "grid" ? "is-on" : ""} onClick={() => patch({ layout: "grid" })}>
                Grid
              </button>
              <button type="button" className={layout === "list" ? "is-on" : ""} onClick={() => patch({ layout: "list" })}>
                List
              </button>
            </div>
          </>
        )}
      </div>

      {activeCount > 0 ? (
        <div className="active-filters">
          {(filters.line ?? []).map((line) => (
            <button key={line} type="button" className="chip is-on" onClick={() => patch({ line: toggle(filters.line, line) })}>
              {line} ×
            </button>
          ))}
          {(filters.type ?? []).map((type) => (
            <button key={type} type="button" className="chip is-on" onClick={() => patch({ type: toggle(filters.type, type) })}>
              {recordTypeLabel(type as RecordType)} ×
            </button>
          ))}
          {(filters.surname ?? []).map((s) => (
            <button key={s} type="button" className="chip is-on" onClick={() => patch({ surname: toggle(filters.surname, s) })}>
              {s} ×
            </button>
          ))}
          {filters.year ? (
            <button type="button" className="chip is-on" onClick={() => patch({ year: undefined })}>
              {filters.year} ×
            </button>
          ) : null}
          {(filters.place ?? []).map((id) => (
            <button key={id} type="button" className="chip is-on" onClick={() => patch({ place: toggle(filters.place, id) })}>
              {placeById.get(id)?.name ?? id} ×
            </button>
          ))}
          {filters.transcript ? (
            <button type="button" className="chip is-on" onClick={() => patch({ transcript: undefined })}>
              Has transcript ×
            </button>
          ) : null}
          {filters.image ? (
            <button type="button" className="chip is-on" onClick={() => patch({ image: undefined })}>
              Has image ×
            </button>
          ) : null}
          <button type="button" className="text-link" onClick={clearAll}>
            Clear all
          </button>
        </div>
      ) : null}

      <p className="documents-count" aria-live="polite">
        {docs ? `${filtered.length} document${filtered.length === 1 ? "" : "s"}` : ""}
      </p>

      {error ? (
        <div className="documents-empty">
          <p>{error}</p>
          <button type="button" className="pill" onClick={reload}>
            Try again
          </button>
        </div>
      ) : null}

      {!docs && !error ? (
        <div className="documents-grid">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="doc-card is-skeleton" />
          ))}
        </div>
      ) : null}

      {docs && filtered.length === 0 ? (
        <div className="documents-empty">
          <p>No documents match these filters.</p>
          <button type="button" className="pill is-dark" onClick={clearAll}>
            Clear all
          </button>
        </div>
      ) : null}

      {docs && filtered.length > 0 && layout === "grid" ? (
        <div className="documents-grid">
          {shown.map((doc) => (
            <DocumentCard key={doc.id} doc={doc} snippet={snippetById.get(doc.id)?.snippetHtml} onOpen={onOpenDocument} />
          ))}
        </div>
      ) : null}

      {docs && filtered.length > 0 && layout === "list" ? (
        <div className="documents-list">
          {shown.map((doc) => (
            <button key={doc.id} type="button" className="doc-row" onClick={() => onOpenDocument(doc.id)}>
              <span className="doc-row-thumb">
                <DocumentThumb doc={doc} decorative />
              </span>
              <span className="doc-row-main">
                <strong>{doc.title}</strong>
                <span>
                  {documentYearLabel(doc)} · {recordTypeLabel(doc.recordType)}
                  {documentPlaceLabel(doc) ? ` · ${documentPlaceLabel(doc)}` : ""}
                </span>
                {snippetById.get(doc.id)?.snippetHtml ? (
                  <span className="doc-snippet" dangerouslySetInnerHTML={{ __html: snippetById.get(doc.id)!.snippetHtml! }} />
                ) : null}
              </span>
              <span className="doc-row-meta">{PROVENANCE_LABELS[doc.provenance]}</span>
            </button>
          ))}
        </div>
      ) : null}

      {filtered.length > visible ? (
        <button type="button" className="pill documents-more" onClick={() => setVisible((n) => n + PAGE)}>
          Load more
        </button>
      ) : null}

      {sheet ? (
        <div className="filter-sheet" role="dialog" aria-modal="true" aria-label="Filters" ref={sheetRef}>
          <div className="filter-sheet-panel">
            <header className="filter-sheet-header">
              <div className="filter-sheet-title-row">
                <h2>Filters</h2>
                <button type="button" className="icon-btn" aria-label="Close" onClick={() => setSheet(false)}>
                  ×
                </button>
              </div>
              <button type="button" className="text-link" onClick={clearAll}>
                Clear all
              </button>
            </header>
            <FacetBlock title="Record type">
              {TYPE_BUCKETS.map((b) => (
                <label key={b.label} className="filter-row">
                  <input
                    type="checkbox"
                    checked={b.types.every((t) => filters.type?.includes(t))}
                    ref={(el) => {
                      if (el) el.indeterminate = b.types.some((t) => filters.type?.includes(t)) && !b.types.every((t) => filters.type?.includes(t));
                    }}
                    onChange={() => {
                      const current = new Set(filters.type ?? []);
                      const allOn = b.types.every((t) => current.has(t));
                      for (const t of b.types) {
                        if (allOn) current.delete(t);
                        else current.add(t);
                      }
                      patch({ type: current.size ? [...current] : undefined });
                    }}
                  />
                  {b.label}
                </label>
              ))}
            </FacetBlock>
            <FacetBlock title="Family line">
              {(Object.keys(FAMILY_LINE_SURNAMES) as Array<keyof typeof FAMILY_LINE_SURNAMES>).map((line) => (
                <label key={line} className="filter-row">
                  <input
                    type="checkbox"
                    checked={Boolean(filters.line?.includes(line))}
                    onChange={() => patch({ line: toggle(filters.line, line) })}
                  />
                  {line[0]!.toUpperCase() + line.slice(1)}
                </label>
              ))}
            </FacetBlock>
            <FacetBlock title="Surname">
              {surnames.map((surname) => (
                <label key={surname} className="filter-row">
                  <input
                    type="checkbox"
                    checked={Boolean(filters.surname?.includes(surname))}
                    onChange={() => patch({ surname: toggle(filters.surname, surname) })}
                  />
                  {surname}
                </label>
              ))}
            </FacetBlock>
            <FacetBlock title="Place">
              {places.map((id) => (
                <label key={id} className="filter-row">
                  <input
                    type="checkbox"
                    checked={Boolean(filters.place?.includes(id))}
                    onChange={() => patch({ place: toggle(filters.place, id) })}
                  />
                  {placeShort(id)}
                </label>
              ))}
            </FacetBlock>
            <FacetBlock title="Years">
              {YEAR_PICKS.map((year) => (
                <label key={year.id} className="filter-row">
                  <input
                    type="checkbox"
                    checked={filters.year === year.id}
                    onChange={() => patch({ year: filters.year === year.id ? undefined : year.id })}
                  />
                  {year.label}
                </label>
              ))}
            </FacetBlock>
            <FacetBlock title="Person">
              {people.map((id) => (
                <label key={id} className="filter-row">
                  <input
                    type="checkbox"
                    checked={Boolean(filters.person?.includes(id))}
                    onChange={() => patch({ person: toggle(filters.person, id) })}
                  />
                  {personById.get(id) ? displayName(personById.get(id)!) : id}
                </label>
              ))}
            </FacetBlock>
            <FacetBlock title="Archive">
              {provenances.map((id) => (
                <label key={id} className="filter-row">
                  <input
                    type="checkbox"
                    checked={Boolean(filters.provenance?.includes(id))}
                    onChange={() => patch({ provenance: toggle(filters.provenance, id) })}
                  />
                  {PROVENANCE_LABELS[id]}
                </label>
              ))}
            </FacetBlock>
            <FacetBlock title="Show only">
              <label className="filter-row">
                <input
                  type="checkbox"
                  checked={Boolean(filters.transcript)}
                  onChange={() => patch({ transcript: filters.transcript ? undefined : true })}
                />
                Has transcript
              </label>
              <label className="filter-row">
                <input
                  type="checkbox"
                  checked={Boolean(filters.image)}
                  onChange={() => patch({ image: filters.image ? undefined : true })}
                />
                Has image
              </label>
            </FacetBlock>
            <FacetBlock title="Sort">
              {(
                [
                  ["date-asc", "Oldest first"],
                  ["date-desc", "Newest first"],
                  ["title", "Title A–Z"],
                  ["relevance", "Most relevant"],
                ] as const
              ).map(([id, label]) => (
                <label key={id} className="filter-row">
                  <input
                    type="radio"
                    name="documents-sort"
                    checked={defaultSort(filters as DocumentFilters) === id}
                    onChange={() => patch({ sort: id })}
                  />
                  {label}
                </label>
              ))}
            </FacetBlock>
            <button type="button" className="pill is-dark filter-apply" onClick={() => setSheet(false)}>
              Show {filtered.length} documents
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DocumentCard({
  doc,
  snippet,
  onOpen,
}: {
  doc: ArchiveMeta;
  snippet?: string;
  onOpen: (id: string) => void;
}) {
  return (
    <button type="button" className="doc-card" onClick={() => onOpen(doc.id)} aria-label={`Open document: ${doc.title}`}>
      <span className="doc-frame">
        <DocumentThumb doc={doc} decorative />
        {doc.pages.length > 1 ? <span className="doc-pages-pill">{doc.pages.length} pages</span> : null}
      </span>
      <span className="doc-card-body">
        <span className="doc-type">{recordTypeLabel(doc.recordType)}</span>
        <strong>{doc.title}</strong>
        <span className="doc-meta">
          {documentYearLabel(doc)}
          {documentPlaceLabel(doc) ? ` · ${documentPlaceLabel(doc)}` : ""}
        </span>
        <span className="doc-footer">
          <ProvenanceBadge provenance={doc.provenance} mode={doc.displayMode === "inline-image" ? undefined : doc.displayMode} />
          {doc.hasTranscript ? " · Transcript" : ""}
        </span>
        {snippet ? <span className="doc-snippet" dangerouslySetInnerHTML={{ __html: snippet }} /> : null}
      </span>
    </button>
  );
}

function FacetSelect({
  label,
  values,
  options,
  onToggle,
  extra,
}: {
  label: string;
  values?: string[];
  options: { id: string; label: string }[];
  onToggle: (id: string) => void;
  extra?: ReactNode;
}) {
  return (
    <details className="facet-select">
      <summary>
        {label}
        {values?.length ? ` · ${values.length}` : ""}
      </summary>
      <div className="facet-panel">
        {extra}
        {options.map((opt) => (
          <label key={opt.id} className="filter-row">
            <input
              type="checkbox"
              checked={opt.id.split(",").every((id) => values?.includes(id))}
              ref={(el) => {
                if (!el) return;
                const ids = opt.id.split(",");
                const selected = ids.filter((id) => values?.includes(id)).length;
                el.indeterminate = selected > 0 && selected < ids.length;
              }}
              onChange={() => onToggle(opt.id)}
            />
            {opt.label}
          </label>
        ))}
      </div>
    </details>
  );
}

function FacetBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3>{title}</h3>
      {children}
    </section>
  );
}
