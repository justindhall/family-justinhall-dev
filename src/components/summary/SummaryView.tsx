import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { meta, people, personById, sortedChapters, sourceById } from "../../data";
import { parseInlineCitations } from "../../lib/citations";
import { displayName } from "../../lib/names";
import { GazetteDocumentIndex } from "../documents/DocumentIntegrations";
import { useDocumentsByRef } from "../../hooks/useDocuments";

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

export function SummaryView({
  chapterId,
  onSelectPerson,
  onExport,
  onOpenDocument,
}: {
  chapterId?: string;
  onSelectPerson: (id: string) => void;
  onExport: () => void;
  onOpenDocument: (id: string) => void;
}) {
  const [active, setActive] = useState(chapterId ?? sortedChapters[0]?.id);
  const refs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (chapterId && refs.current[chapterId]) {
      refs.current[chapterId]?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
      setActive(chapterId);
    }
  }, [chapterId]);

  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) setActive(visible.target.id.replace("chapter-", ""));
      },
      { rootMargin: "-20% 0px -55% 0px", threshold: [0.2, 0.5] },
    );
    for (const ch of sortedChapters) {
      const el = refs.current[ch.id];
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
  }, []);

  const compiled = useMemo(() => {
    const d = new Date(meta.lastUpdated + "T00:00:00");
    return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  }, []);

  return (
    <div className="summary-page">
      <div className="gazette-masthead" hidden>
        <div className="rules-top" />
        <div className="gazette-kicker">Family history · The Hall, Hatfield, Chaney & Sparks families</div>
        <div className="gazette-title">The Hall Family Gazette</div>
        <div className="gazette-dateline">
          <span>family.justinhall.dev</span>
          <span>Compiled {compiled}</span>
          <span>For the family</span>
        </div>
        <div className="rules-bottom" />
      </div>

      <header className="summary-screen-header">
        <p className="kicker">The Hall Family</p>
        <h1>Family Stories</h1>
        <p className="intro">
          A short, sourced account of how the Hall, Hatfield, Chaney, and Sparks families meet in this tree.
        </p>
        <button type="button" className="print-gazette-btn no-print" onClick={() => window.print()}>
          <PrinterIcon /> Print Family Gazette
        </button>
      </header>

      <nav className="tick-tracker no-print" aria-label="Chapters">
        {sortedChapters.map((ch) => (
          <button
            key={ch.id}
            type="button"
            className={active === ch.id ? "is-active" : undefined}
            title={ch.title}
            aria-label={ch.title}
            aria-current={active === ch.id ? "true" : undefined}
            onClick={() => refs.current[ch.id]?.scrollIntoView({ behavior: scrollBehavior() })}
          >
            <span />
          </button>
        ))}
      </nav>

      <div className="summary-body">
        {sortedChapters.map((ch, idx) => (
          <ChapterBlock
            key={ch.id}
            id={ch.id}
            order={idx + 1}
            title={ch.title}
            body={ch.body}
            personIds={ch.personIds}
            setRef={(el) => {
              refs.current[ch.id] = el;
            }}
            onSelectPerson={onSelectPerson}
            onExport={onExport}
            onOpenDocument={onOpenDocument}
            isLast={idx === sortedChapters.length - 1}
          />
        ))}
      </div>
      <GazetteDocumentIndex />
    </div>
  );
}

function ChapterBlock({
  id,
  order,
  title,
  body,
  personIds,
  setRef,
  onSelectPerson,
  onExport,
  onOpenDocument,
  isLast,
}: {
  id: string;
  order: number;
  title: string;
  body: string;
  personIds?: string[];
  setRef: (el: HTMLElement | null) => void;
  onSelectPerson: (id: string) => void;
  onExport: () => void;
  onOpenDocument: (id: string) => void;
  isLast: boolean;
}) {
  const byRef = useDocumentsByRef(true);
  const citeMap = useMemo(() => {
    const ids: string[] = [];
    for (const m of body.matchAll(/\[@([a-z0-9-]+)\]/g)) {
      if (!ids.includes(m[1]!)) ids.push(m[1]!);
    }
    return ids;
  }, [body]);

  const numberFor = (sourceId: string) => citeMap.indexOf(sourceId) + 1;
  const segments = parseInlineCitations(body, numberFor);
  const nameIndex = buildNameIndex(personIds);

  return (
    <section id={`chapter-${id}`} className="summary-chapter" ref={setRef}>
      <p className="chapter-kicker">
        Chapter {order} of {sortedChapters.length}
      </p>
      <h2>{title}</h2>
      <div className="chapter-body">
        {renderParagraphs(segments, nameIndex, onSelectPerson, id, citeMap, byRef, onOpenDocument)}
      </div>
      {id === "overview" ? <DisagreeBlock onSelectPerson={onSelectPerson} /> : null}
      {citeMap.length > 0 ? (
        <ol className="chapter-footnotes">
          {citeMap.map((sid, i) => {
            const s = sourceById.get(sid);
            const docIds = byRef?.source[sid] ?? [];
            return (
              <li key={sid} id={`fn-${id}-${i + 1}`}>
                {s?.title ?? sid}
                {s?.publisher ? ` — ${s.publisher}` : ""}
                {s?.date ? ` (${s.date})` : ""}
                {docIds[0] ? (
                  <>
                    {" "}
                    <button type="button" className="text-link no-print" onClick={() => onOpenDocument(docIds[0]!)}>
                      View document
                    </button>
                  </>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}
      {isLast ? (
        <p className="gedcom-link no-print">
          <button type="button" className="text-link" onClick={onExport}>
            Download the family tree (GEDCOM .ged)
          </button>
        </p>
      ) : null}
    </section>
  );
}

function buildNameIndex(personIds?: string[]): { name: string; id: string }[] {
  const list = (personIds ?? [])
    .map((id) => personById.get(id))
    .filter(Boolean)
    .map((p) => ({ id: p!.id, name: displayName(p!) }))
    .sort((a, b) => b.name.length - a.name.length);
  return list;
}

function renderParagraphs(
  segments: ReturnType<typeof parseInlineCitations>,
  names: { name: string; id: string }[],
  onSelectPerson: (id: string) => void,
  chapterId: string,
  citeMap: string[],
  byRef: { source: Record<string, string[]> } | null,
  onOpenDocument: (id: string) => void,
) {
  const text = segments
    .map((s) => (s.type === "text" ? s.text ?? "" : `⟦${s.n}⟧`))
    .join("");
  const paras = text.split(/\n\n+/);
  return paras.map((para, i) => (
    <p key={i}>
      {linkify(para, names, onSelectPerson, chapterId, citeMap, byRef, onOpenDocument)}
    </p>
  ));
}

/** Render inline `**bold**` / `*italic*` markdown plus plain text. */
function renderInlineMarkdown(text: string, keyBase: number): { nodes: ReactNode[]; nextKey: number } {
  const nodes: ReactNode[] = [];
  let key = keyBase;
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      nodes.push(<strong key={key++}>{m[1]}</strong>);
    } else if (m[2] !== undefined) {
      nodes.push(<em key={key++}>{m[2]}</em>);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return { nodes, nextKey: key };
}

function linkify(
  para: string,
  names: { name: string; id: string }[],
  onSelectPerson: (id: string) => void,
  chapterId: string,
  citeMap: string[],
  byRef: { source: Record<string, string[]> } | null,
  onOpenDocument: (id: string) => void,
) {
  // Replace citation markers, person names, then inline markdown on leftover text.
  const parts: ReactNode[] = [];
  let remaining = para;
  let key = 0;

  const pushText = (text: string) => {
    if (!text) return;
    const { nodes, nextKey } = renderInlineMarkdown(text, key);
    key = nextKey;
    for (const n of nodes) parts.push(n);
  };

  while (remaining.length) {
    const cite = remaining.match(/⟦(\d+)⟧/);
    let nextName: { index: number; name: string; id: string } | null = null;
    for (const n of names) {
      const idx = remaining.indexOf(n.name);
      if (idx >= 0 && (nextName === null || idx < nextName.index)) {
        nextName = { index: idx, name: n.name, id: n.id };
      }
    }
    const citeIdx = cite?.index ?? -1;
    const nameIdx = nextName?.index ?? -1;
    if (citeIdx < 0 && nameIdx < 0) {
      pushText(remaining);
      break;
    }
    if (citeIdx >= 0 && (nameIdx < 0 || citeIdx <= nameIdx)) {
      if (citeIdx > 0) pushText(remaining.slice(0, citeIdx));
      const n = Number(cite![1]);
      const fnId = `fn-${chapterId}-${n}`;
      const sourceId = citeMap[n - 1];
      const docIds = sourceId ? (byRef?.source[sourceId] ?? []) : [];
      parts.push(
        <sup key={key++}>
          <a
            href={docIds[0] ? `#/documents/${docIds[0]}` : `#${fnId}`}
            onClick={(e) => {
              e.preventDefault();
              if (docIds[0]) onOpenDocument(docIds[0]);
              else document.getElementById(fnId)?.scrollIntoView({ behavior: scrollBehavior(), block: "nearest" });
            }}
          >
            {n}
          </a>
        </sup>,
      );
      remaining = remaining.slice(citeIdx + cite![0].length);
    } else if (nextName) {
      if (nextName.index > 0) pushText(remaining.slice(0, nextName.index));
      parts.push(
        <button key={key++} type="button" className="person-link" onClick={() => onSelectPerson(nextName!.id)}>
          {nextName.name}
        </button>,
      );
      remaining = remaining.slice(nextName.index + nextName.name.length);
    }
  }
  return parts;
}

function DisagreeBlock({ onSelectPerson }: { onSelectPerson: (id: string) => void }) {
  const disputed = people.filter((p) => p.disputed);
  if (!disputed.length) return null;
  return (
    <aside className="disagree-block">
      <h3>Where records disagree</h3>
      <ul>
        {disputed.map((person) => (
          <li key={person.id}>
            <button type="button" className="person-link" onClick={() => onSelectPerson(person.id)}>
              {displayName(person)}
            </button>
            <span>
              {((person.notes ?? [])[0]?.text ?? "Sources give different accounts.").replace(/\s+/g, " ").slice(0, 140)}
              {((person.notes ?? [])[0]?.text ?? "").length > 140 ? "…" : ""}
            </span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function PrinterIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M4 6V2.5h8V6M4 12H3a1.5 1.5 0 0 1-1.5-1.5v-3A1.5 1.5 0 0 1 3 6h10a1.5 1.5 0 0 1 1.5 1.5v3A1.5 1.5 0 0 1 13 12h-1M4 9.5h8V14H4V9.5Z"
        stroke="currentColor"
        strokeWidth="1.3"
      />
    </svg>
  );
}
