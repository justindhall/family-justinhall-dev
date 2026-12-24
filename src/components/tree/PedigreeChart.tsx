import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { events, placeById } from "../../data";
import {
  barePlace,
  chartBioAriaSuffix,
  chartPreviewBio,
  formatChartBio,
} from "../../lib/chartBio";
import { formatChartYears, formatLifespan } from "../../lib/dates";
import { generationFill, lightenTowardCanvas, LINEAGE_COLORS } from "../../lib/lineage";
import { displayName, shortName } from "../../lib/names";
import {
  buildAncestorTree,
  maxAncestorGeneration,
  relationshipToRoot,
} from "../../lib/relationships";
import { useIsMobile } from "../../hooks/useMediaQuery";
import type { Person } from "../../types";
import { ChartTooltip } from "./ChartTooltip";

export const PEDIGREE_COL_W = 180;
const COL_W = PEDIGREE_COL_W;
const ROW_H = 56;
const CARD_W = COL_W - 28;
const LINE3_BUDGET = 132;
const LINE3_FONT = 10;
const CHART_BIO_DATA = { events, placeById };

function ellipsize(value: string, max = 19): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function estimateLine3Width(text: string): number {
  return text.length * LINE3_FONT * 0.56;
}

function fitPedigreeBioLine(
  compact: string | null,
  bare: string | null,
  role: string | null,
  military: boolean,
  measure: (text: string) => number,
): string {
  const fits = (text: string) => measure(text) <= LINE3_BUDGET;
  const ellipsizeMeasured = (text: string) => {
    if (fits(text)) return text;
    let lo = 1;
    let hi = Math.max(1, text.length - 1);
    let best = "…";
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const candidate = `${text.slice(0, mid)}…`;
      if (fits(candidate)) {
        best = candidate;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best;
  };
  const fitPlace = (place: string) => {
    if (fits(place)) return place;
    if (bare && bare !== place && fits(bare)) return bare;
    return ellipsizeMeasured(bare ?? place);
  };

  if (!compact && role) return role;
  if (compact && !role) return fitPlace(compact);
  if (compact && role) {
    const combined = `${compact} · ${role}`;
    if (fits(combined)) return combined;
    if (!military) return fitPlace(compact);
    if (bare && fits(`${bare} · ${role}`)) return `${bare} · ${role}`;
    return role;
  }
  return "";
}

export function PedigreeChart({
  maxGen,
  zoom,
  pan,
  highlightId,
  previewHost,
  onSelect,
}: {
  maxGen: number;
  zoom: number;
  pan: { x: number; y: number };
  highlightId?: string;
  previewHost?: HTMLElement | null;
  onSelect: (id: string) => void;
}) {
  const mobile = useIsMobile();
  const nodes = useMemo(() => buildAncestorTree(), []);
  const deep = maxAncestorGeneration(nodes);
  const gen = Math.min(maxGen, deep);
  const filtered = nodes.filter((n) => n.generation <= gen);

  const rowsForGen = (g: number) => Math.pow(2, g);
  const totalRows = rowsForGen(gen);
  const width = (gen + 1) * COL_W + 40;
  const height = totalRows * ROW_H + 40;

  const [hoverId, setHoverId] = useState<string | undefined>();
  const [tip, setTip] = useState<{ x: number; y: number; person: Person | null } | null>(null);
  const [preview, setPreview] = useState<Person | null>(null);
  const activeId = hoverId ?? highlightId;
  const activePath = useMemo(() => {
    if (!activeId) return new Set<string>();
    const n = filtered.find((x) => x.person.id === activeId);
    return new Set(n?.path ?? []);
  }, [activeId, filtered]);

  function cellY(generation: number, slot: number): number {
    const span = totalRows / rowsForGen(generation);
    return 20 + slot * span * ROW_H + (span * ROW_H) / 2 - ROW_H / 2;
  }

  function activate(person: Person) {
    if (mobile) {
      if (preview?.id === person.id) {
        onSelect(person.id);
        setPreview(null);
        return;
      }
      setPreview(person);
      return;
    }
    onSelect(person.id);
  }

  return (
    <div className="pedigree-chart-wrap">
      <div
        className="pedigree-chart"
        style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
      >
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-label="Pedigree chart">
        {filtered.map((n) => {
          if (n.generation === 0) return null;
          const childGen = n.generation - 1;
          const childSlot = Math.floor(n.slot / 2);
          const child = filtered.find((c) => c.generation === childGen && c.slot === childSlot);
          if (!child) return null;
          const x1 = child.generation * COL_W + 20 + CARD_W;
          const y1 = cellY(child.generation, child.slot) + ROW_H / 2;
          const x2 = n.generation * COL_W + 20;
          const y2 = cellY(n.generation, n.slot) + ROW_H / 2;
          const mid = (x1 + x2) / 2;
          return (
            <path
              key={`e-${n.person.id}`}
              d={`M ${x1} ${y1} H ${mid} V ${y2} H ${x2}`}
              fill="none"
              stroke="#CFC8BA"
              strokeWidth={1}
            />
          );
        })}

        {filtered.map((n) => {
          const x = n.generation * COL_W + 20;
          const y = cellY(n.generation, n.slot);
          const onPath = activePath.has(n.person.id);
          const dimmed = Boolean(activeId) && !onPath;
          return (
            <PedigreeNode
              key={n.person.id}
              person={n.person}
              x={x}
              y={y}
              dimmed={dimmed}
              onPath={onPath}
              previewed={preview?.id === n.person.id}
              onHover={(id, point) => {
                setHoverId(id);
                if (!mobile && id && point) setTip({ ...point, person: n.person });
                if (!id) setTip(null);
              }}
              onSelect={() => activate(n.person)}
            />
          );
        })}

        {filtered.map((n) => {
          if (n.generation >= gen) return null;
          const parents = n.person.parentIds?.length ?? 0;
          if (parents >= 2) return null;
          const nextGen = n.generation + 1;
          const slots = [n.generation === 0 ? 0 : n.slot * 2, n.generation === 0 ? 1 : n.slot * 2 + 1];
          return slots.map((slot, idx) => {
            if (filtered.some((p) => p.generation === nextGen && p.slot === slot)) return null;
            if (parents === 1 && idx === 0) return null;
            const x = nextGen * COL_W + 20;
            const y = cellY(nextGen, slot);
            const x1 = n.generation * COL_W + 20 + CARD_W;
            const y1 = cellY(n.generation, n.slot) + ROW_H / 2;
            const y2 = y + ROW_H / 2;
            const mid = (x1 + x) / 2;
            return (
              <g key={`u-${n.person.id}-${slot}`}>
                <path
                  d={`M ${x1} ${y1} H ${mid} V ${y2} H ${x}`}
                  fill="none"
                  stroke="#CFC8BA"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <g
                  transform={`translate(${x}, ${y})`}
                  className="pedigree-unknown"
                  style={{ cursor: "default" }}
                  onMouseEnter={(e) => {
                    if (!mobile) setTip({ x: e.clientX, y: e.clientY, person: null });
                  }}
                  onMouseMove={(e) => {
                    if (!mobile) setTip({ x: e.clientX, y: e.clientY, person: null });
                  }}
                  onMouseLeave={() => setTip(null)}
                >
                  <rect
                    width={CARD_W}
                    height={ROW_H - 8}
                    rx={8}
                    fill="transparent"
                    stroke="#CFC8BA"
                    strokeDasharray="4 3"
                  />
                  <text
                    x={CARD_W / 2}
                    y={(ROW_H - 8) / 2 + 4}
                    textAnchor="middle"
                    fill="#6f695f"
                    fontSize={12}
                    fontFamily="var(--font-serif)"
                  >
                    Unknown
                  </text>
                </g>
              </g>
            );
          });
        })}
      </svg>
      </div>
      {tip ? (
        <ChartTooltip x={tip.x} y={tip.y}>
          {tip.person ? <PersonChartTip person={tip.person} /> : "Unknown"}
        </ChartTooltip>
      ) : null}
      {mobile && preview && previewHost
        ? createPortal(
            <ChartPreview person={preview} onSelect={() => onSelect(preview.id)} />,
            previewHost,
          )
        : null}
    </div>
  );
}

export function PersonChartTip({ person }: { person: Person }) {
  const bio = formatChartBio(person, CHART_BIO_DATA);
  return (
    <>
      <strong>{displayName(person)}</strong>
      <span>{formatLifespan(person)}</span>
      <span>{relationshipToRoot(person.id)}</span>
      {bio.tooltipPlace ? <span>{bio.tooltipPlace}</span> : null}
      {bio.fullRole ? <span>{bio.fullRole}</span> : null}
      <span>
        {person.linkConfidence === "verified" ? "Verified" : "Probable"}
        {person.disputed ? " · Disputed" : ""}
      </span>
    </>
  );
}

export function ChartPreview({ person, onSelect }: { person: Person; onSelect: () => void }) {
  const bioLine = chartPreviewBio(person, CHART_BIO_DATA);
  return (
    <div className="fan-preview no-print" role="status">
      <div>
        <strong>{displayName(person)}</strong>
        <span>
          {formatLifespan(person)} · {relationshipToRoot(person.id)}
        </span>
        {bioLine ? <span className="fan-preview-bio">{bioLine}</span> : null}
      </div>
      <button type="button" className="pill is-dark" onClick={onSelect}>
        View
      </button>
    </div>
  );
}

export function chartPersonAriaLabel(person: Person): string {
  const suffix = chartBioAriaSuffix(person, CHART_BIO_DATA);
  const base = `${displayName(person)} · ${formatLifespan(person)}`;
  return suffix ? `${base} · ${suffix}` : base;
}

function PedigreeBioLine({
  compact,
  bare,
  role,
  military,
  color,
}: {
  compact: string | null;
  bare: string | null;
  role: string | null;
  military: boolean;
  color: string;
}) {
  const ref = useRef<SVGTextElement>(null);
  const [text, setText] = useState(() =>
    fitPedigreeBioLine(compact, bare, role, military, estimateLine3Width),
  );

  useLayoutEffect(() => {
    const el = ref.current;
    const measure = (value: string) => {
      if (!el) return estimateLine3Width(value);
      const previous = el.textContent;
      el.textContent = value;
      const width = el.getComputedTextLength();
      el.textContent = previous;
      return width > 0 ? width : estimateLine3Width(value);
    };
    const apply = () => {
      const next = fitPedigreeBioLine(compact, bare, role, military, measure);
      setText((prev) => (prev === next ? prev : next));
    };
    apply();
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled) apply();
    });
    return () => {
      cancelled = true;
    };
  }, [compact, bare, role, military]);

  if (!text) return null;
  return (
    <text
      ref={ref}
      className="pedigree-line-3"
      x={12}
      y={43.5}
      fill={color}
      fontSize={10}
      fontFamily="var(--font-sans)"
      fontWeight={500}
      opacity={0.8}
    >
      {text}
    </text>
  );
}

function PedigreeNode({
  person,
  x,
  y,
  dimmed,
  onPath,
  previewed,
  onHover,
  onSelect,
}: {
  person: Person;
  x: number;
  y: number;
  dimmed: boolean;
  onPath: boolean;
  previewed: boolean;
  onHover: (id: string | undefined, point?: { x: number; y: number }) => void;
  onSelect: () => void;
}) {
  const fill =
    person.linkConfidence === "probable"
      ? lightenTowardCanvas(generationFill(person.lineage, person.generation ?? 1), 0.35)
      : generationFill(person.lineage, person.generation ?? 1);
  const color = LINEAGE_COLORS[person.lineage].label;
  const bio = formatChartBio(person, CHART_BIO_DATA);
  const threeLine = person.living !== true && Boolean(bio.compactPlace || bio.shortRole);

  return (
    <g
      className={`pedigree-card${previewed ? " is-preview" : ""}`}
      transform={`translate(${x}, ${y})`}
      opacity={dimmed ? 0.45 : 1}
      data-person-id={person.id}
      role="button"
      tabIndex={0}
      aria-label={chartPersonAriaLabel(person)}
      onMouseEnter={(e) => onHover(person.id, { x: e.clientX, y: e.clientY })}
      onMouseMove={(e) => onHover(person.id, { x: e.clientX, y: e.clientY })}
      onMouseLeave={() => onHover(undefined)}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      style={{ cursor: "pointer" }}
    >
      <rect
        className="pedigree-card-fill"
        width={CARD_W}
        height={ROW_H - 8}
        rx={8}
        fill={fill}
        stroke={onPath ? color : "#fff"}
        strokeWidth={onPath ? 1.5 : 1}
        strokeDasharray={person.linkConfidence === "probable" ? "3 3" : undefined}
      />
      {person.disputed ? (
        <polygon
          className="pedigree-disputed-notch"
          points={`${CARD_W - 14},6 ${CARD_W - 4},6 ${CARD_W - 9},15`}
          fill="#7A3326"
          style={{ pointerEvents: "none" }}
        />
      ) : null}
      {threeLine ? (
        <>
          <text x={12} y={20} fill={color} fontSize={13} fontFamily="var(--font-serif)" fontWeight={400}>
            {ellipsize(shortName(person))}
          </text>
          <text x={12} y={32} fill={color} fontSize={10.5} fontFamily="var(--font-sans)" fontWeight={400} opacity={0.85}>
            {formatChartYears(person)}
          </text>
          <PedigreeBioLine
            compact={bio.compactPlace}
            bare={barePlace(bio.places)}
            role={bio.shortRole}
            military={bio.isMilitaryRole}
            color={color}
          />
        </>
      ) : (
        <>
          <text x={12} y={22} fill={color} fontSize={13} fontFamily="var(--font-serif)">
            {ellipsize(shortName(person))}
          </text>
          <text x={12} y={38} fill={color} fontSize={11} fontFamily="var(--font-sans)" opacity={0.85}>
            {formatChartYears(person)}
          </text>
        </>
      )}
    </g>
  );
}
