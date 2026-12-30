import { useEffect, useMemo, useRef, useState } from "react";
import { events, personById, placeById, sourceById, stories, unions } from "../../data";
import { formatDate, formatLifespan, yearOf } from "../../lib/dates";
import { displayName } from "../../lib/names";
import { militaryTag } from "../../lib/military";
import { getFamilyGroups, relationshipToRoot } from "../../lib/relationships";
import { parseInlineCitations, sourceTypeLabel } from "../../lib/citations";
import { useIsMobile } from "../../hooks/useMediaQuery";
import type { Citation, DrawerTab, Person, Story } from "../../types";
import { Avatar } from "../ui/Avatar";
import { ConfidenceBadge } from "../ui/ConfidenceBadge";
import { PersonDocuments } from "../documents/DocumentIntegrations";
import { DocumentThumb } from "../documents/DocumentThumb";
import { useDocumentsByRef, useDocumentsMeta } from "../../hooks/useDocuments";

function placeLabel(placeId?: string): string | undefined {
  const pl = placeId ? placeById.get(placeId) : undefined;
  if (!pl) return undefined;
  const parts = [pl.name, pl.county !== pl.name ? pl.county : undefined, pl.state !== pl.name ? pl.state : undefined].filter(
    Boolean,
  );
  return parts.join(", ");
}

export function PersonDrawer({
  personId,
  tab,
  onTabChange,
  onClose,
  onSelectPerson,
  onShowInTree,
  onCopyLink,
  onOpenDocument,
  onSeeAllDocuments,
}: {
  personId: string;
  tab: DrawerTab;
  onTabChange: (t: DrawerTab) => void;
  onClose: () => void;
  onSelectPerson: (id: string) => void;
  onShowInTree: (id: string) => void;
  onCopyLink: (ok?: boolean) => void;
  onOpenDocument: (id: string) => void;
  onSeeAllDocuments: () => void;
}) {
  const mobile = useIsMobile();
  const person = personById.get(personId);
  const [snap, setSnap] = useState<"half" | "full">("half");
  const drawerRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const swipe = useRef<{ y: number } | null>(null);
  const swiped = useRef(false);

  useEffect(() => {
    setSnap("half");
  }, [personId]);

  useEffect(() => {
    bodyRef.current?.scrollTo(0, 0);
  }, [personId, tab]);

  useEffect(() => {
    restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const t = window.setTimeout(() => {
      drawerRef.current?.querySelector<HTMLElement>('[aria-label="Close"]')?.focus();
    }, 20);
    return () => {
      window.clearTimeout(t);
      restoreRef.current?.focus();
    };
  }, [personId]);

  useEffect(() => {
    if (!mobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !drawerRef.current) return;
      const focusable = [
        ...drawerRef.current.querySelectorAll<HTMLElement>(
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
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobile, personId]);

  if (!person) return null;

  const rel = relationshipToRoot(person.id);
  const life = formatLifespan(person);

  async function copyLink() {
    const url = `${window.location.origin}${window.location.pathname}#/person/${person!.id}`;
    try {
      await navigator.clipboard.writeText(url);
      onCopyLink();
    } catch {
      onCopyLink(false);
    }
  }

  return (
    <>
      {mobile ? <div className="drawer-dim no-print" onClick={onClose} /> : null}
      <aside
        ref={drawerRef}
        className={`person-drawer no-print ${mobile ? "is-mobile" : "is-desktop"} ${mobile ? `snap-${snap}` : ""}`}
        aria-label={displayName(person)}
        role="dialog"
        aria-modal={mobile}
      >
        {mobile ? (
          <button
            type="button"
            className="sheet-handle"
            aria-label="Drag sheet"
            onClick={() => {
              if (swiped.current) {
                swiped.current = false;
                return;
              }
              setSnap((s) => (s === "half" ? "full" : "half"));
            }}
            onPointerDown={(e) => {
              swiped.current = false;
              swipe.current = { y: e.clientY };
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerUp={(e) => {
              if (!swipe.current) return;
              const dy = e.clientY - swipe.current.y;
              swipe.current = null;
              if (dy < -24) {
                swiped.current = true;
                setSnap("full");
              } else if (dy > 24) {
                swiped.current = true;
                setSnap("half");
              }
            }}
          />
        ) : null}

        <div className="drawer-top">
          <button type="button" className="icon-btn ghost" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="drawer-header">
          <Avatar person={person} size={mobile ? 48 : 72} />
          <div className="drawer-identity">
            <h1>{displayName(person)}</h1>
            <p className="drawer-meta">
              {rel} · {life}
            </p>
          </div>
          <div className="drawer-pills">
            <ConfidenceBadge confidence={person.linkConfidence} disputed={person.disputed} />
            {(person.military ?? []).map((m, i) => (
              <span key={i} className={`badge ${m.status === "disputed" ? "disputed" : "verified"}`}>
                {militaryTag(m)}
              </span>
            ))}
          </div>
          <div className="drawer-actions">
            <button
              type="button"
              className="pill is-dark"
              onClick={() => {
                onShowInTree(person.id);
              }}
            >
              Show in tree
            </button>
            <button type="button" className="pill" onClick={copyLink}>
              Copy link
            </button>
          </div>
        </div>

        <div className="drawer-tabs" role="tablist">
          {(["story", "family", "sources", "notes"] as DrawerTab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={tab === t ? "is-active" : undefined}
              onClick={() => onTabChange(t)}
            >
              {t[0]!.toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>

        <div className="drawer-body" ref={bodyRef}>
          {tab === "story" ? (
            <StoryTab person={person} onOpenDocument={onOpenDocument} onSeeAllDocuments={onSeeAllDocuments} />
          ) : null}
          {tab === "family" ? <FamilyTab person={person} onSelectPerson={onSelectPerson} /> : null}
          {tab === "sources" ? (
            <SourcesTab person={person} onOpenDocument={onOpenDocument} onSeeAllDocuments={onSeeAllDocuments} />
          ) : null}
          {tab === "notes" ? <NotesTab person={person} /> : null}
        </div>
      </aside>
    </>
  );
}

function StoryBio({ story }: { story: Story }) {
  const order: string[] = [];
  const numberFor = (sourceId: string) => {
    let i = order.indexOf(sourceId);
    if (i < 0) {
      order.push(sourceId);
      i = order.length - 1;
    }
    return i + 1;
  };
  const parts = parseInlineCitations(story.body, numberFor);
  return (
    <article className="bio-block">
      <h3>{story.title}</h3>
      <p>
        {parts.map((part, i) => {
          if (part.type === "cite") {
            const fnId = `fn-story-${story.id}-${part.n}`;
            return (
              <sup key={i}>
                <a
                  href={`#${fnId}`}
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(fnId)?.scrollIntoView({
                      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
                      block: "nearest",
                    });
                  }}
                >
                  {part.n}
                </a>
              </sup>
            );
          }
          return <span key={i}>{part.text}</span>;
        })}
      </p>
      {order.length > 0 ? (
        <ol className="story-citations">
          {order.map((id, i) => {
            const src = sourceById.get(id);
            return (
              <li key={id} id={`fn-story-${story.id}-${i + 1}`}>
                {src ? (
                  <>
                    {sourceTypeLabel(src.type)}
                    {src.title ? ` — ${src.title}` : ""}
                    {src.url ? (
                      <>
                        {" "}
                        <a href={src.url} target="_blank" rel="noreferrer">
                          View source ↗
                        </a>
                      </>
                    ) : null}
                  </>
                ) : (
                  id
                )}
              </li>
            );
          })}
        </ol>
      ) : null}
    </article>
  );
}

function StoryTab({
  person,
  onOpenDocument,
  onSeeAllDocuments,
}: {
  person: Person;
  onOpenDocument: (id: string) => void;
  onSeeAllDocuments: () => void;
}) {
  const bios = (person.storyIds ?? [])
    .map((id) => stories.find((s) => s.id === id))
    .filter(Boolean);
  const media = person.media ?? [];
  const lifeEvents = useMemo(() => buildLifeEvents(person), [person]);

  return (
    <div className="story-tab">
      {bios.map((s) => (
        <StoryBio key={s!.id} story={s!} />
      ))}

      {media.length > 0 ? (
        <section className="media-strip">
          <h3>
            Photos & recordings <span>({media.length})</span>
          </h3>
          <div className="media-row">
            {media.map((m) => (
              <figure key={m.id}>
                {m.kind === "photo" ? (
                  <img src={m.url} alt={m.title} loading="lazy" width={120} height={90} />
                ) : (
                  <div className="media-tile">{m.kind === "audio" ? "Audio" : m.kind}</div>
                )}
                <figcaption>
                  {m.title}
                  {m.date ? ` · ${formatDate(m.date, { living: person.living })}` : ""}
                  {m.caption ? <span className="media-caption">{m.caption}</span> : null}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <h3>Life events</h3>
        <ol className="life-events">
          {lifeEvents.map((ev) => (
            <li key={ev.id}>
              <span className="ev-date tabular">{ev.when}</span>
              <span className="ev-title">{ev.title}</span>
              {ev.place ? <span className="ev-place">{ev.place}</span> : null}
            </li>
          ))}
        </ol>
      </section>

      <PersonDocuments
        personId={person.id}
        compact
        onOpen={onOpenDocument}
        onSeeAll={onSeeAllDocuments}
      />

      <EvidenceCallouts person={person} />
    </div>
  );
}

function buildLifeEvents(person: Person) {
  const items: { id: string; when: string; title: string; place?: string; sort: number }[] = [];
  if (person.birth?.date || person.birth?.placeId) {
    items.push({
      id: `birth-${person.id}`,
      when: person.living
        ? yearOf(person.birth?.date)?.toString() ?? "Unknown"
        : formatDate(person.birth?.date),
      title: "Birth",
      place: placeLabel(person.birth.placeId),
      sort: yearOf(person.birth?.date) ?? 0,
    });
  }
  if (!person.living && (person.death?.date || person.death?.placeId)) {
    items.push({
      id: `death-${person.id}`,
      when: formatDate(person.death?.date),
      title: "Death",
      place: placeLabel(person.death.placeId),
      sort: yearOf(person.death?.date) ?? 9999,
    });
  }
  for (const e of events) {
    if (!e.personIds.includes(person.id)) continue;
    if (e.type === "birth" || e.type === "death") continue;
    const livingInvolved = e.personIds.some((id) => personById.get(id)?.living);
    items.push({
      id: e.id,
      when: formatDate(e.date, { living: livingInvolved }),
      title: e.title,
      place: placeLabel(e.placeId),
      sort: yearOf(e.date) ?? 0,
    });
  }
  items.sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title));
  return items;
}

function FamilyTab({
  person,
  onSelectPerson,
}: {
  person: Person;
  onSelectPerson: (id: string) => void;
}) {
  const groups = getFamilyGroups(person.id);
  const sections: { title: string; rows: typeof groups.parents }[] = [
    { title: "Parents", rows: groups.parents },
    { title: "Spouses", rows: groups.spouses },
    { title: "Children", rows: groups.children },
    { title: "Siblings", rows: groups.siblings },
    { title: "Half-siblings", rows: groups.halfSiblings },
    { title: "Step-siblings", rows: groups.stepSiblings },
  ];

  return (
    <div className="family-tab">
      {sections.map((sec) =>
        sec.rows.length === 0 ? null : (
          <section key={sec.title}>
            <h3>{sec.title}</h3>
            <ul>
              {sec.rows.map((row, i) => (
                <li key={row.person?.id ?? `u-${i}`}>
                  {row.person ? (
                    <button type="button" className="family-row" onClick={() => onSelectPerson(row.person!.id)}>
                      <Avatar person={row.person} size={36} />
                      <span className="family-meta">
                        <strong>{displayName(row.person)}</strong>
                        <span>
                          {formatLifespan(row.person)}
                          {row.label ? ` · ${row.label}` : ""}
                          {row.twinOf ? (
                            <>
                              {" "}
                              <TwinIcon /> {row.label.startsWith("Twin") ? "" : "Twin"}
                            </>
                          ) : null}
                        </span>
                      </span>
                      {row.confidence ? <ConfidenceBadge confidence={row.confidence} /> : null}
                      <span className="chevron">›</span>
                    </button>
                  ) : (
                    <div className="family-row unknown">
                      <span className="avatar-unknown">?</span>
                      <span className="family-meta">
                        <strong>Unknown</strong>
                        <span>Parent</span>
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ),
      )}
    </div>
  );
}

function TwinIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden className="twin-icon">
      <circle cx="5" cy="7" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="9" cy="7" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function collectCitations(person: Person): Citation[] {
  const out: Citation[] = [];
  const add = (cits?: Citation[]) => {
    for (const c of cits ?? []) out.push(c);
  };
  add(person.birth?.citations);
  add(person.death?.citations);
  add(person.burial?.citations);
  for (const n of person.notes ?? []) add(n.citations);
  for (const m of person.military ?? []) add(m.citations);
  for (const e of events) {
    if (!e.personIds.includes(person.id)) continue;
    add(e.citations);
  }
  for (const u of unions) {
    if (!u.partnerIds.includes(person.id) && !(u.children ?? []).some((c) => c.personId === person.id)) continue;
    add(u.citations);
    add(u.start?.citations);
  }
  return out;
}

function SourcesTab({
  person,
  onOpenDocument,
  onSeeAllDocuments,
}: {
  person: Person;
  onOpenDocument: (id: string) => void;
  onSeeAllDocuments: () => void;
}) {
  const citations = collectCitations(person);
  const bySource = new Map<string, Citation[]>();
  const byRef = useDocumentsByRef(true);
  const { byId } = useDocumentsMeta(true);
  for (const c of citations) {
    const list = bySource.get(c.sourceId) ?? [];
    list.push(c);
    bySource.set(c.sourceId, list);
  }

  return (
    <div className="sources-tab">
      <PersonDocuments personId={person.id} onOpen={onOpenDocument} onSeeAll={onSeeAllDocuments} />
      {[...bySource.entries()].map(([id, cits]) => {
        const s = sourceById.get(id);
        if (!s) return null;
        const details = [...new Set(cits.map((c) => [c.locator, c.note].filter(Boolean).join(" · ")).filter(Boolean))];
        const docId = byRef?.source[id]?.[0];
        const doc = docId ? byId.get(docId) : undefined;
        return (
          <article key={id} className={`source-card${doc ? " has-document" : ""}`}>
            {doc ? (
              <button type="button" className="source-doc-thumb" onClick={() => onOpenDocument(doc.id)} aria-label={`Inspect document: ${doc.title}`}>
                <DocumentThumb doc={doc} decorative />
              </button>
            ) : null}
            <div className="source-card-body">
              <span className="source-type">{sourceTypeLabel(s.type)}</span>
              <h3>{s.title}</h3>
              <p className="source-card-meta">
                {s.publisher ? <span className="source-card-meta-token">{s.publisher}</span> : null}
                {s.publisher && s.date ? (
                  <span className="source-card-meta-sep" aria-hidden="true">
                    {" "}
                    ·{" "}
                  </span>
                ) : null}
                {s.date ? <span className="source-card-date">{s.date}</span> : null}
                {!s.publisher && !s.date ? "Family record" : null}
              </p>
              {details.map((detail) => (
                <p key={detail} className="source-detail">
                  {detail}
                </p>
              ))}
              <div className="source-card-actions">
                {doc ? (
                  <button type="button" className="pill" onClick={() => onOpenDocument(doc.id)}>
                    Inspect document
                  </button>
                ) : null}
                {s.url && s.visibility === "public" ? (
                  <a href={s.url} target="_blank" rel="noreferrer">
                    View source ↗
                  </a>
                ) : null}
              </div>
            </div>
          </article>
        );
      })}
      <p className="sources-note">
        Verified facts cite public records or family confirmations. Probable facts rest on compiled genealogy or family
        memory until a record agrees.
      </p>
    </div>
  );
}

function NotesTab({ person }: { person: Person }) {
  if (!(person.notes ?? []).length && !person.disputed) {
    return <p className="empty-notes">No research notes yet.</p>;
  }

  return (
    <div className="notes-tab">
      {(person.notes ?? []).map((n, i) => (
        <div key={i} className="note-block">
          <p>{n.text}</p>
        </div>
      ))}
    </div>
  );
}

function EvidenceCallouts({ person }: { person: Person }) {
  if (!person.disputed) return null;
  return (
    <aside className="callout conflict">
      <header>
        <span className="flag">⚑</span>
        <div>
          <h4>Records disagree</h4>
          <p className="caption">Conflicting evidence for this person</p>
        </div>
      </header>
      <p className="callout-body">
        {(person.notes ?? [])[0]?.text ?? "Sources give different accounts of this relationship or identity."}
      </p>
    </aside>
  );
}
