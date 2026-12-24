import { useMemo, useState } from "react";
import { events, people, personById, placeById } from "../../data";
import { formatDate, yearOf } from "../../lib/dates";
import { displayName } from "../../lib/names";
import { LINEAGE_COLORS } from "../../lib/lineage";
import type { EventType, LineageId, LifeEvent, Person } from "../../types";
import { ConfidenceBadge } from "../ui/ConfidenceBadge";
import { TimelineDocBadge } from "../documents/DocumentIntegrations";

const ERAS: { title: string; start: number; end: number }[] = [
  { title: "Colonial Maryland & Virginia", start: 0, end: 1775 },
  { title: "Early Republic & Appalachian settlement", start: 1776, end: 1860 },
  { title: "Civil War & after", start: 1861, end: 1899 },
  { title: "Coal country", start: 1900, end: 1945 },
  { title: "Moving to Florida", start: 1946, end: 1979 },
  { title: "Today", start: 1980, end: 3000 },
];

const LINEAGE_FILTERS: LineageId[] = ["hall", "hatfield", "chaney", "sparks"];
const TYPE_FILTERS: { id: EventType; label: string }[] = [
  { id: "military", label: "Military" },
  { id: "migration", label: "Migration" },
  { id: "marriage", label: "Marriage" },
  { id: "birth", label: "Birth" },
  { id: "death", label: "Death" },
  { id: "census", label: "Census" },
];

interface TimelineItem {
  id: string;
  year: number;
  label: string;
  title: string;
  description?: string;
  personIds: string[];
  confidence: "verified" | "probable";
  type: EventType;
  highlight?: boolean;
}

export function TimelineView({
  lineageFilters,
  eventTypes,
  onFiltersChange,
  onSelectPerson,
  onOpenDocument,
}: {
  lineageFilters?: LineageId[];
  eventTypes?: EventType[];
  onFiltersChange: (lineage: LineageId[], types: EventType[]) => void;
  onSelectPerson: (id: string) => void;
  onOpenDocument: (id: string, eventId: string) => void;
}) {
  const [mode, setMode] = useState<"key" | "all">("key");
  const lineages = lineageFilters ?? [];
  const types = eventTypes ?? [];

  const allItems = useMemo(() => {
    const list: TimelineItem[] = [];
    if (mode === "key") {
      for (const e of events) {
        if (!e.highlight) continue;
        list.push(fromEvent(e));
      }
    } else {
      for (const e of events) list.push(fromEvent(e));
      const coveredBirth = new Set(
        events.filter((e) => e.type === "birth").flatMap((e) => e.personIds),
      );
      const coveredDeath = new Set(
        events.filter((e) => e.type === "death").flatMap((e) => e.personIds),
      );
      for (const p of people) {
        if (p.birth?.date && !coveredBirth.has(p.id)) {
          list.push({
            id: `p-birth-${p.id}`,
            year: yearOf(p.birth.date) ?? 0,
            label: formatDate(p.birth.date, { living: p.living }),
            title: `Birth of ${displayName(p)}`,
            personIds: [p.id],
            confidence: p.birth.confidence ?? p.linkConfidence,
            type: "birth",
          });
        }
        if (!p.living && p.death?.date && !coveredDeath.has(p.id)) {
          list.push({
            id: `p-death-${p.id}`,
            year: yearOf(p.death.date) ?? 0,
            label: formatDate(p.death.date),
            title: `Death of ${displayName(p)}`,
            personIds: [p.id],
            confidence: p.death.confidence ?? p.linkConfidence,
            type: "death",
          });
        }
      }
    }
    return list.filter((item) => item.year > 0).sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
  }, [mode]);

  const items = useMemo(() => {
    return allItems.filter((item) => {
      if (types.length && !types.includes(item.type)) return false;
      if (lineages.length) {
        const ok = item.personIds.some((id) => {
          const p = personById.get(id);
          return p && lineages.includes(p.lineage as LineageId) && p.lineage !== "root";
        });
        if (!ok) return false;
      }
      return true;
    });
  }, [allItems, lineages, types]);

  const byEra = ERAS.map((era) => ({
    era,
    items: items.filter((i) => i.year >= era.start && i.year <= era.end),
  })).filter((g) => g.items.length > 0);

  function toggleLineage(id: LineageId) {
    const next = lineages.includes(id) ? lineages.filter((l) => l !== id) : [...lineages, id];
    onFiltersChange(next, types);
  }
  function toggleType(id: EventType) {
    const next = types.includes(id) ? types.filter((t) => t !== id) : [...types, id];
    onFiltersChange(lineages, next);
  }

  const keyCount = events.filter((e) => e.highlight).length;
  const filtersOn = lineages.length > 0 || types.length > 0;

  function countForLineage(id: LineageId): number {
    return allItems.filter((item) =>
      item.personIds.some((pid) => {
        const p = personById.get(pid);
        return p && p.lineage === id;
      }),
    ).length;
  }
  function countForType(id: EventType): number {
    return allItems.filter((item) => item.type === id).length;
  }

  return (
    <div className="timeline-view">
      <header className="timeline-header">
        <h1>Timeline</h1>
        <div className="mode-toggle" role="tablist">
          <button
            type="button"
            className={mode === "key" ? "is-active" : undefined}
            aria-pressed={mode === "key"}
            onClick={() => setMode("key")}
          >
            Key Stories
          </button>
          <button
            type="button"
            className={mode === "all" ? "is-active" : undefined}
            aria-pressed={mode === "all"}
            onClick={() => setMode("all")}
          >
            All Events
          </button>
        </div>
      </header>
      <p className="timeline-explainer">
        {mode === "key"
          ? `Key Stories: the ${keyCount} events that explain this family.`
          : "All Events includes births, deaths, and other dated records."}
      </p>

      <div className="filter-chips no-print">
        {LINEAGE_FILTERS.map((id) => (
          <button
            key={id}
            type="button"
            className={`chip ${lineages.includes(id) ? "is-on" : ""}`}
            style={{ ["--chip" as string]: LINEAGE_COLORS[id].fill }}
            aria-pressed={lineages.includes(id)}
            onClick={() => toggleLineage(id)}
          >
            {id[0]!.toUpperCase() + id.slice(1)} ({countForLineage(id)})
          </button>
        ))}
        {TYPE_FILTERS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`chip ${types.includes(t.id) ? "is-on" : ""}`}
            aria-pressed={types.includes(t.id)}
            onClick={() => toggleType(t.id)}
          >
            {t.label} ({countForType(t.id)})
          </button>
        ))}
        {filtersOn ? (
          <button type="button" className="chip" onClick={() => onFiltersChange([], [])}>
            Reset
          </button>
        ) : null}
      </div>

      <div className="timeline-list">
        {byEra.length === 0 ? (
          <div className="timeline-empty">
            <p>No events match — clear filters</p>
            <button
              type="button"
              className="pill"
              onClick={() => {
                setMode("all");
                onFiltersChange([], []);
              }}
            >
              Show All Events
            </button>
          </div>
        ) : (
          byEra.map(({ era, items: eraItems }) => (
            <section key={era.title} className="era-block">
              <h2 className="era-title">{era.title}</h2>
              {eraItems.map((item) => (
                <article key={item.id} className="timeline-row">
                  <div className="timeline-year">
                    <span className="year tabular">
                      {/^(about|before|after)\b/i.test(item.label) ? item.label : item.year}
                    </span>
                    <span className="dot" />
                  </div>
                  <div className="timeline-card">
                    <h3>{item.title}</h3>
                    {item.description ? <p>{item.description}</p> : null}
                    <div className="card-meta">
                      {item.personIds.map((id) => {
                        const p = personById.get(id);
                        if (!p) return null;
                        return (
                          <button key={id} type="button" className="person-chip" onClick={() => onSelectPerson(id)}>
                            {displayName(p)}
                          </button>
                        );
                      })}
                      <ConfidenceBadge confidence={item.confidence} />
                    </div>
                    <TimelineDocBadge eventId={item.id} onOpen={(docId) => onOpenDocument(docId, item.id)} />
                  </div>
                </article>
              ))}
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function fromEvent(e: LifeEvent): TimelineItem {
  const livingPerson = e.personIds
    .map((id) => personById.get(id))
    .find((p): p is Person => Boolean(p?.living));
  const place = e.placeId ? placeById.get(e.placeId) : undefined;
  return {
    id: e.id,
    year: yearOf(e.date) ?? 0,
    label: formatDate(e.date, { living: Boolean(livingPerson) }),
    title: e.title,
    description: e.description ?? (place ? [place.name, place.state].filter(Boolean).join(", ") : undefined),
    personIds: e.personIds,
    confidence: e.confidence,
    type: e.type,
    highlight: e.highlight,
  };
}
