import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { eventById, personById, placeById, sourceById } from "../../data";
import { useIsMobile } from "../../hooks/useMediaQuery";
import { formatDate } from "../../lib/dates";
import { docsAssetUrl, loadTranscript } from "../../lib/documents/load";
import {
  documentLink,
  documentPlaceLabel,
  documentRightsNote,
  documentYearLabel,
  hostLabel,
  recordTypeLabel,
} from "../../lib/documents/format";
import type { ArchiveMeta } from "../../lib/documents/types";
import { displayName } from "../../lib/names";
import { ConfidenceBadge } from "../ui/ConfidenceBadge";
import { ProvenanceBadge } from "./ProvenanceBadge";

export function DocumentReader({
  doc,
  page,
  neighbors,
  onPage,
  onClose,
  onPrev,
  onNext,
  onSelectPerson,
  onSelectPlace,
  onToast,
}: {
  doc: ArchiveMeta;
  page: number;
  neighbors: { prev?: ArchiveMeta; next?: ArchiveMeta };
  onPage: (n: number) => void;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSelectPerson: (id: string) => void;
  onSelectPlace: (id: string) => void;
  onToast: (msg: string) => void;
}) {
  const mobile = useIsMobile();
  const split = !useMediaQueryMin(1024);
  const [pane, setPane] = useState<"scan" | "text">("scan");
  const [zoom, setZoom] = useState(1);
  const [rotate, setRotate] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hidePanel, setHidePanel] = useState(false);
  const [transcript, setTranscript] = useState<string | null>(doc.transcript?.inline ?? (doc.hasTranscript ? null : ""));
  const closeRef = useRef<HTMLButtonElement>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);
  const current = doc.pages.find((p) => p.n === page) ?? doc.pages[0];
  const inline = doc.displayMode === "inline-image" && Boolean(current?.image);
  const link = documentLink(doc);
  const rightsNote = documentRightsNote(doc);

  const rotatePage = useCallback(() => {
    setRotate((r) => (r + 90) % 360);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      restoreRef.current?.focus();
    };
  }, []);

  useEffect(() => {
    closeRef.current?.focus();
    setZoom(1);
    setRotate(0);
    setPan({ x: 0, y: 0 });
  }, [doc.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !readerRef.current) return;
      if (document.querySelector(".search-modal")) return;
      const focusable = [
        ...readerRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => !el.hasAttribute("disabled") && el.getClientRects().length > 0);
      if (!focusable.length) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement;
      const inside = active instanceof HTMLElement && readerRef.current.contains(active);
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
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doc.id, hidePanel, pane, split, mobile]);

  useEffect(() => {
    setPan({ x: 0, y: 0 });
  }, [page, rotate]);

  useEffect(() => {
    if (doc.transcript?.inline) {
      setTranscript(doc.transcript.inline);
      return;
    }
    if (!doc.hasTranscript) {
      setTranscript("");
      return;
    }
    let cancelled = false;
    setTranscript(null);
    loadTranscript(doc.id)
      .then((text) => {
        if (!cancelled) setTranscript(text);
      })
      .catch(() => {
        if (!cancelled) setTranscript("");
      });
    return () => {
      cancelled = true;
    };
  }, [doc]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(".search-modal")) return;
      if (e.key === "ArrowRight") {
        if (e.shiftKey) onNext?.();
        else if (page < doc.pages.length) onPage(page + 1);
      } else if (e.key === "ArrowLeft") {
        if (e.shiftKey) onPrev?.();
        else if (page > 1) onPage(page - 1);
      } else if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(4, z + 0.25));
      else if (e.key === "-") setZoom((z) => Math.max(0.25, z - 0.25));
      else if (e.key === "0") {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else if (e.key === "r" || e.key === "R") rotatePage();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doc.pages.length, onNext, onPage, onPrev, page, rotatePage]);

  const citation = useMemo(() => {
    const src = sourceById.get(doc.sourceId);
    return [src?.title, src?.publisher, src?.date, link].filter(Boolean).join(". ");
  }, [doc.sourceId, link]);

  async function copyCitation() {
    const url = `${window.location.origin}${window.location.pathname}#/documents/${doc.id}`;
    try {
      await navigator.clipboard.writeText(`${citation}\n${url}`);
      onToast("Citation copied");
    } catch {
      onToast("Couldn't copy the citation");
    }
  }

  const showScan = inline && (!split || pane === "scan");
  const showText = !inline || !split || pane === "text" || !mobile;

  return (
    <div
      ref={readerRef}
      className={`document-reader ${inline ? "is-inline" : "is-text"}`}
      role="dialog"
      aria-modal="true"
      aria-label={doc.title}
    >
      <div className="reader-top">
        <button ref={closeRef} type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          ×
        </button>
        {split && inline ? (
          <div className="scan-text-switch" role="tablist" aria-label="Scan or text">
            <button type="button" role="tab" aria-selected={pane === "scan"} className={pane === "scan" ? "is-on" : ""} onClick={() => setPane("scan")}>
              Scan
            </button>
            <button type="button" role="tab" aria-selected={pane === "text"} className={pane === "text" ? "is-on" : ""} onClick={() => setPane("text")}>
              Text
            </button>
          </div>
        ) : (
          <span />
        )}
        <div className="reader-nav">
          {onPrev ? (
            <button type="button" className="icon-btn" aria-label="Previous document" onClick={onPrev}>
              ‹
            </button>
          ) : null}
          {onNext ? (
            <button type="button" className="icon-btn" aria-label="Next document" onClick={onNext}>
              ›
            </button>
          ) : null}
          {!split && inline ? (
            <button type="button" className="pill" onClick={() => setHidePanel((v) => !v)}>
              {hidePanel ? "Show panel" : "Hide panel"}
            </button>
          ) : null}
        </div>
      </div>

      <div className={`reader-body ${hidePanel ? "panel-hidden" : ""}`}>
        {showScan ? (
          <div className="reader-stage">
            <div
              className="reader-viewport"
              onWheel={(e) => {
                e.preventDefault();
                const next = Math.min(4, Math.max(0.25, zoom + (e.deltaY < 0 ? 0.25 : -0.25)));
                setZoom(next);
                if (next <= 1) setPan({ x: 0, y: 0 });
              }}
              onDoubleClick={() => {
                if (zoom === 1) setZoom(2);
                else {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }
              }}
              onPointerDown={(e) => {
                if (e.pointerType === "touch" && e.isPrimary === false) return;
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                dragRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y, moved: false };
              }}
              onPointerMove={(e) => {
                const drag = dragRef.current;
                if (!drag) return;
                const dx = e.clientX - drag.x;
                const dy = e.clientY - drag.y;
                if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
                if (zoom > 1) setPan({ x: drag.panX + dx, y: drag.panY + dy });
              }}
              onPointerUp={(e) => {
                const drag = dragRef.current;
                dragRef.current = null;
                if (!drag) return;
                const dx = e.clientX - drag.x;
                const dy = e.clientY - drag.y;
                if (zoom <= 1 && Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                  if (dx < 0 && page < doc.pages.length) onPage(page + 1);
                  if (dx > 0 && page > 1) onPage(page - 1);
                }
              }}
              onTouchStart={(e) => {
                if (e.touches.length === 2) {
                  const a = e.touches[0]!;
                  const b = e.touches[1]!;
                  pinchRef.current = { dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), zoom };
                }
              }}
              onTouchMove={(e) => {
                if (e.touches.length === 2 && pinchRef.current) {
                  e.preventDefault();
                  const a = e.touches[0]!;
                  const b = e.touches[1]!;
                  const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
                  const next = Math.min(4, Math.max(0.25, pinchRef.current.zoom * (dist / pinchRef.current.dist)));
                  setZoom(next);
                }
              }}
              onTouchEnd={() => {
                pinchRef.current = null;
              }}
            >
              {current?.image ? (
                <img
                  className={rotate % 180 === 90 ? "is-sideways" : undefined}
                  src={docsAssetUrl(zoom > 2 && current.zoom ? current.zoom : current.image)}
                  alt={`${doc.title}${current.label ? `, ${current.label}` : `, page ${current.n}`}`}
                  style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotate}deg)` }}
                  draggable={false}
                />
              ) : null}
            </div>
            {doc.pages.length > 1 ? (
              <div className="page-strip">
                {doc.pages.map((p) => (
                  <button
                    key={p.n}
                    type="button"
                    className={p.n === page ? "is-on" : ""}
                    aria-label={p.label ?? `Page ${p.n}`}
                    onClick={() => onPage(p.n)}
                  >
                    {p.thumb ? <img src={docsAssetUrl(p.thumb)} alt="" /> : p.n}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="reader-controls">
              <button type="button" onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))} aria-label="Zoom out">
                −
              </button>
              <span>{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label="Zoom in">
                +
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
              >
                Fit
              </button>
              <button type="button" onClick={rotatePage}>
                Rotate
              </button>
              {doc.pages.length > 1 ? (
                <span>
                  {page} / {doc.pages.length}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        {!inline ? (
          <div className="reader-paper">
            {doc.abstract ? <p>{doc.abstract}</p> : null}
            {link ? (
              <a className="pill is-dark" href={link} target="_blank" rel="noreferrer">
                View the original at {hostLabel(link)} ↗
              </a>
            ) : null}
          </div>
        ) : null}

        {showText && (!split || pane === "text" || !inline) && !hidePanel ? (
          <aside className="reader-panel">
            <p className="doc-type">{recordTypeLabel(doc.recordType)}</p>
            <h2>{doc.title}</h2>
            <p className="doc-meta">
              {doc.date ? formatDate(doc.date) : documentYearLabel(doc)}
              {documentPlaceLabel(doc) ? ` · ${documentPlaceLabel(doc)}` : ""}
            </p>
            <ProvenanceBadge provenance={doc.provenance} mode={doc.displayMode} />
            {rightsNote ? <p className="rights-note">{rightsNote}</p> : null}
            {doc.confidence ? <ConfidenceBadge confidence={doc.confidence} /> : null}
            {doc.abstract ? <p className="reader-abstract">{doc.abstract}</p> : null}
            {doc.hasTranscript ? (
              <section>
                <h3>{doc.transcript?.kind && doc.transcript.kind !== "full" ? `${doc.transcript.kind} transcript` : "Transcript"}</h3>
                <div className="reader-transcript">
                  {(transcript ?? "Loading transcript…").split(/\n{2,}/).map((para, i) => (
                    <p key={i}>{para}</p>
                  ))}
                </div>
              </section>
            ) : (
              <p className="muted">{doc.abstract ? "" : "No transcript yet."}</p>
            )}
            <section>
              <h3>Citation</h3>
              <p>{citation}</p>
              <button type="button" className="pill" onClick={copyCitation}>
                Copy citation
              </button>
            </section>
            <section className="reader-connected">
              {doc.personIds.length ? (
                <div>
                  <h3>People</h3>
                  {doc.personIds.map((id) => {
                    const p = personById.get(id);
                    if (!p) return null;
                    return (
                      <button key={id} type="button" className="person-chip" onClick={() => onSelectPerson(id)}>
                        {displayName(p)}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              {doc.eventIds.length ? (
                <div>
                  <h3>Events</h3>
                  {doc.eventIds.map((id) => {
                    const ev = eventById.get(id);
                    return ev ? <span key={id} className="chip">{ev.title}</span> : null;
                  })}
                </div>
              ) : null}
              {doc.placeIds.length ? (
                <div>
                  <h3>Places</h3>
                  {doc.placeIds.map((id) => {
                    const pl = placeById.get(id);
                    return pl ? (
                      <button key={id} type="button" className="person-chip" onClick={() => onSelectPlace(id)}>
                        {pl.name}
                      </button>
                    ) : null;
                  })}
                </div>
              ) : null}
            </section>
            <section className="reader-actions">
              {link ? (
                <a className="pill is-dark" href={link} target="_blank" rel="noreferrer">
                  Open original ↗
                </a>
              ) : null}
              {doc.pdf ? (
                <a className="text-link" href={docsAssetUrl(doc.pdf)} download>
                  Download PDF ↗
                </a>
              ) : null}
            </section>
            {neighbors.prev || neighbors.next ? (
              <section className="reader-neighbors">
                {neighbors.prev ? (
                  <button type="button" onClick={onPrev}>
                    Previous: {neighbors.prev.title}
                  </button>
                ) : null}
                {neighbors.next ? (
                  <button type="button" onClick={onNext}>
                    Next: {neighbors.next.title}
                  </button>
                ) : null}
              </section>
            ) : null}
            {doc.curationNote ? <p className="curation-note">{doc.curationNote}</p> : null}
          </aside>
        ) : null}
      </div>
    </div>
  );
}

function useMediaQueryMin(px: number): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(`(min-width: ${px}px)`).matches : true,
  );
  useEffect(() => {
    const mql = window.matchMedia(`(min-width: ${px}px)`);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [px]);
  return matches;
}
