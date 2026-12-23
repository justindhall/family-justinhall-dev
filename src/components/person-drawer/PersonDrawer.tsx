import { useEffect, useMemo, useState } from "react";
import {
  events,
  openQuestions,
  personById,
  placeById,
  sourceById,
  stories,
  unions,
} from "../../data";
import { formatDate, formatLifespan, yearOf } from "../../lib/dates";
import { displayName } from "../../lib/names";
import { militaryTag } from "../../lib/military";
import { getFamilyGroups, nearestAncestorOnTree, relationshipToRoot } from "../../lib/relationships";
import { parseInlineCitations, sourceTypeLabel } from "../../lib/citations";
import { useIsMobile } from "../../hooks/useMediaQuery";
import type { DrawerTab, Person, Story } from "../../types";
import { Avatar } from "../ui/Avatar";
import { ConfidenceBadge } from "../ui/ConfidenceBadge";

export function PersonDrawer({
  personId,
  tab,
  onTabChange,
  onClose,
  onSelectPerson,
  onShowInTree,
  onOpenQuestion,
}: {
  personId: string;
  tab: DrawerTab;
  onTabChange: (t: DrawerTab) => void;
  onClose: () => void;
  onSelectPerson: (id: string) => void;
  onShowInTree: (id: string) => void;
  onOpenQuestion: (id: string) => void;
}) {
  const mobile = useIsMobile();
  const person = personById.get(personId);
  const [snap, setSnap] = useState<"half" | "full">("half");

  useEffect(() => {
    setSnap("half");
  }, [personId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!person) return null;

  const rel = relationshipToRoot(person.id);
  const life = formatLifespan(person);

  async function copyLink() {
    const url = `${window.location.origin}${window.location.pathname}#/person/${person!.id}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // ignore
    }
  }

  return (
    <>
      {mobile ? <div className="drawer-dim no-print" onClick={onClose} /> : null}
      <aside
        className={`person-drawer no-print ${mobile ? "is-mobile" : "is-desktop"} ${mobile ? `snap-${snap}` : ""}`}
        aria-label={displayName(person)}
      >
        {mobile ? (
          <button
            type="button"
            className="sheet-handle"
            aria-label="Drag sheet"
            onClick={() => setSnap((s) => (s === "half" ? "full" : "half"))}
          />
        ) : null}

        <div className="drawer-top">
          <button type="button" className="icon-btn ghost" aria-label="Copy link" onClick={copyLink}>
            ⋯
          </button>
          <button type="button" className="icon-btn ghost" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="drawer-header">
          <Avatar person={person} size={72} />
          <h1>{displayName(person)}</h1>
          <p className="drawer-meta">
            {rel} · {life}
          </p>
          <div className="drawer-pills">
            <ConfidenceBadge confidence={person.linkConfidence} disputed={person.disputed} />
            {(person.military ?? []).map((m, i) => (
              <span key={i} className={`badge ${m.status === "disputed" ? "disputed" : "verified"}`}>
                {militaryTag(m)}
              </span>
            ))}
          </div>
          <button
            type="button"
            className="pill is-dark full"
            onClick={() => {
              const focus = nearestAncestorOnTree(person.id);
              onShowInTree(focus === person.id ? person.id : focus);
              if (focus !== person.id) onSelectPerson(person.id);
            }}
          >
            Show in tree
          </button>
          <button type="button" className="pill full" onClick={copyLink}>
            Copy link
          </button>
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

        <div className="drawer-body">
          {tab === "story" ? (
            <StoryTab person={person} onSelectPerson={onSelectPerson} onOpenQuestion={onOpenQuestion} />
          ) : null}
          {tab === "family" ? (
            <FamilyTab person={person} onSelectPerson={onSelectPerson} onOpenQuestion={onOpenQuestion} />
          ) : null}
          {tab === "sources" ? <SourcesTab person={person} /> : null}
          {tab === "notes" ? (
            <NotesTab person={person} onOpenQuestion={onOpenQuestion} />
          ) : null}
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
            return <sup key={i}>{part.n}</sup>;
          }
          return <span key={i}>{part.text}</span>;
        })}
      </p>
      {order.length > 0 ? (
        <ol className="story-citations">
          {order.map((id, i) => {
            const src = sourceById.get(id);
            return (
              <li key={id}>
                <span className="cite-n">{i + 1}.</span>{" "}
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
  onSelectPerson,
  onOpenQuestion,
}: {
  person: Person;
  onSelectPerson: (id: string) => void;
  onOpenQuestion: (id: string) => void;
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

      <EvidenceCallouts person={person} onOpenQuestion={onOpenQuestion} onSelectPerson={onSelectPerson} />
    </div>
  );
}

function buildLifeEvents(person: Person) {
  const items: { id: string; when: string; title: string; place?: string; sort: number }[] = [];
  if (person.birth?.date || person.birth?.placeId) {
    const pl = person.birth.placeId ? placeById.get(person.birth.placeId) : undefined;
    items.push({
      id: `birth-${person.id}`,
      when: person.living
        ? yearOf(person.birth?.date)?.toString() ?? "Unknown"
        : formatDate(person.birth?.date),
      title: "Birth",
      place: pl ? [pl.name, pl.county, pl.state].filter(Boolean).join(", ") : undefined,
      sort: yearOf(person.birth?.date) ?? 0,
    });
  }
  if (!person.living && (person.death?.date || person.death?.placeId)) {
    const pl = person.death.placeId ? placeById.get(person.death.placeId) : undefined;
    items.push({
      id: `death-${person.id}`,
      when: formatDate(person.death?.date),
      title: "Death",
      place: pl ? [pl.name, pl.county, pl.state].filter(Boolean).join(", ") : undefined,
      sort: yearOf(person.death?.date) ?? 9999,
    });
  }
  for (const e of events) {
    if (!e.personIds.includes(person.id)) continue;
    if (e.type === "birth" || e.type === "death") continue;
    const pl = e.placeId ? placeById.get(e.placeId) : undefined;
    items.push({
      id: e.id,
      when: formatDate(e.date),
      title: e.title,
      place: pl ? [pl.name, pl.county, pl.state].filter(Boolean).join(", ") : undefined,
      sort: yearOf(e.date) ?? 0,
    });
  }
  items.sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title));
  return items;
}

function FamilyTab({
  person,
  onSelectPerson,
  onOpenQuestion,
}: {
  person: Person;
  onSelectPerson: (id: string) => void;
  onOpenQuestion: (id: string) => void;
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
                    <button
                      type="button"
                      className="family-row unknown"
                      onClick={() => row.unknownQuestionId && onOpenQuestion(row.unknownQuestionId)}
                    >
                      <span className="avatar-unknown">?</span>
                      <span className="family-meta">
                        <strong>Unknown</strong>
                        <span>{row.unknownQuestionId ? "Still a question" : "Parent"}</span>
                      </span>
                    </button>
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

function SourcesTab({ person }: { person: Person }) {
  const sourceIds = new Set<string>();
  for (const c of person.birth?.citations ?? []) sourceIds.add(c.sourceId);
  for (const c of person.death?.citations ?? []) sourceIds.add(c.sourceId);
  for (const c of person.burial?.citations ?? []) sourceIds.add(c.sourceId);
  for (const n of person.notes ?? []) for (const c of n.citations ?? []) sourceIds.add(c.sourceId);
  for (const m of person.military ?? []) for (const c of m.citations ?? []) sourceIds.add(c.sourceId);
  for (const e of events) {
    if (!e.personIds.includes(person.id)) continue;
    for (const c of e.citations ?? []) sourceIds.add(c.sourceId);
  }
  for (const u of unions) {
    if (!u.partnerIds.includes(person.id) && !(u.children ?? []).some((c) => c.personId === person.id)) continue;
    for (const c of u.citations ?? []) sourceIds.add(c.sourceId);
    for (const c of u.start?.citations ?? []) sourceIds.add(c.sourceId);
  }

  const list = [...sourceIds].map((id) => sourceById.get(id)).filter(Boolean);

  return (
    <div className="sources-tab">
      {list.map((s) => (
        <article key={s!.id} className="source-card">
          <span className="source-type">{sourceTypeLabel(s!.type)}</span>
          <h3>{s!.title}</h3>
          <p>
            {[s!.publisher, s!.date].filter(Boolean).join(" · ") || "Family record"}
          </p>
          {s!.url && s!.visibility === "public" ? (
            <a href={s!.url} target="_blank" rel="noreferrer">
              View source ↗
            </a>
          ) : null}
        </article>
      ))}
      <p className="sources-note">
        Verified facts cite public records or family confirmations. Probable facts rest on compiled genealogy or family
        memory until a record agrees.
      </p>
    </div>
  );
}

function NotesTab({
  person,
  onOpenQuestion,
}: {
  person: Person;
  onOpenQuestion: (id: string) => void;
}) {
  const qs = (person.openQuestionIds ?? [])
    .map((id) => openQuestions.find((q) => q.id === id))
    .filter(Boolean);

  if (!(person.notes ?? []).length && qs.length === 0 && !person.disputed) {
    return <p className="empty-notes">No research notes yet.</p>;
  }

  return (
    <div className="notes-tab">
      <EvidenceCallouts person={person} onOpenQuestion={onOpenQuestion} onSelectPerson={() => undefined} />
      {(person.notes ?? []).map((n, i) => (
        <div key={i} className="note-block">
          <p>{n.text}</p>
        </div>
      ))}
      {qs.map((q) => (
        <button key={q!.id} type="button" className="question-row" onClick={() => onOpenQuestion(q!.id)}>
          <span className={`badge ${q!.status === "answered" ? "verified" : q!.status === "partly-answered" ? "probable" : ""}`}>
            {q!.status === "answered" ? "Answered" : q!.status === "partly-answered" ? "Partly answered" : "Open"}
          </span>
          <span>{q!.question}</span>
        </button>
      ))}
    </div>
  );
}

function EvidenceCallouts({
  person,
  onOpenQuestion,
}: {
  person: Person;
  onOpenQuestion: (id: string) => void;
  onSelectPerson: (id: string) => void;
}) {
  const linkedQs = (person.openQuestionIds ?? [])
    .map((id) => openQuestions.find((q) => q.id === id))
    .filter((q) => q && (q.status === "open" || q.status === "partly-answered"));

  return (
    <>
      {person.disputed ? (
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
      ) : null}
      {linkedQs.map((q) => (
        <aside key={q!.id} className="callout question">
          <header>
            <span className="qmark">?</span>
            <div>
              <h4>Still a question</h4>
            </div>
          </header>
          <p className="callout-body">{q!.question}</p>
          <div className="callout-footer">
            <span className={`badge ${q!.status === "partly-answered" ? "probable" : ""}`}>
              {q!.status === "partly-answered" ? "Partly answered" : "Open"}
            </span>
            <span className="asked">
              Asked of {q!.askedOf.map((a) => (a === "records" ? "record research" : a[0]!.toUpperCase() + a.slice(1))).join(", ")}
            </span>
          </div>
          {q!.status === "partly-answered" && q!.answer ? (
            <p className="partial">
              <strong>What we know so far</strong> {q!.answer}
            </p>
          ) : null}
          <button type="button" className="text-link" onClick={() => onOpenQuestion(q!.id)}>
            View question
          </button>
        </aside>
      ))}
    </>
  );
}

