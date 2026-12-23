import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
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

export const PEDIGREE_COL_W = 180;
const COL_W = PEDIGREE_COL_W;
const ROW_H = 56;
const CARD_W = COL_W - 28;

function ellipsize(value: string, max = 19): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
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
  const [tip, setTip] = useState<{ x: number; y: number; person: Person } | null>(null);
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
                <g transform={`translate(${x}, ${y})`} className="pedigree-unknown" style={{ cursor: "default" }}>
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
        <div className="fan-tooltip" style={{ left: tip.x, top: tip.y }}>
          <strong>{displayName(tip.person)}</strong>
          <span>{formatLifespan(tip.person)}</span>
          <span>{relationshipToRoot(tip.person.id)}</span>
        </div>
      ) : null}
      {mobile && preview && previewHost
        ? createPortal(
            <div className="fan-preview no-print" role="status">
              <div>
                <strong>{displayName(preview)}</strong>
                <span>
                  {formatLifespan(preview)} · {relationshipToRoot(preview.id)}
                </span>
              </div>
              <button type="button" className="pill is-dark" onClick={() => onSelect(preview.id)}>
                View
              </button>
            </div>,
            previewHost,
          )
        : null}
    </div>
  );
}

function PedigreeNode({
  person,
  x,
  y,
  dimmed,
  onPath,
  onHover,
  onSelect,
}: {
  person: Person;
  x: number;
  y: number;
  dimmed: boolean;
  onPath: boolean;
  onHover: (id: string | undefined, point?: { x: number; y: number }) => void;
  onSelect: () => void;
}) {
  const fill =
    person.linkConfidence === "probable"
      ? lightenTowardCanvas(generationFill(person.lineage, person.generation ?? 1), 0.35)
      : generationFill(person.lineage, person.generation ?? 1);
  const color = LINEAGE_COLORS[person.lineage].label;

  return (
    <g
      transform={`translate(${x}, ${y})`}
      opacity={dimmed ? 0.45 : 1}
      data-person-id={person.id}
      role="button"
      tabIndex={0}
      aria-label={`${displayName(person)} · ${formatLifespan(person)}`}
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
      <text x={12} y={22} fill={color} fontSize={13} fontFamily="var(--font-serif)">
        {ellipsize(shortName(person))}
      </text>
      <text x={12} y={38} fill={color} fontSize={11} fontFamily="var(--font-sans)" opacity={0.85}>
        {formatChartYears(person)}
      </text>
    </g>
  );
}
