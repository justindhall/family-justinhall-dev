import { useMemo, useState } from "react";
import { formatChartYears, formatLifespan } from "../../lib/dates";
import { generationFill, lightenTowardCanvas, LINEAGE_COLORS } from "../../lib/lineage";
import { displayName, shortName } from "../../lib/names";
import {
  buildAncestorTree,
  maxAncestorGeneration,
  relationshipToRoot,
  unknownParentQuestion,
} from "../../lib/relationships";
import type { Person } from "../../types";

const COL_W = 180;
const ROW_H = 56;

export function PedigreeChart({
  maxGen,
  zoom,
  pan,
  highlightId,
  onHover,
  onSelect,
  onSelectQuestion,
}: {
  maxGen: number;
  zoom: number;
  pan: { x: number; y: number };
  highlightId?: string;
  onHover: (id: string | undefined) => void;
  onSelect: (id: string) => void;
  onSelectQuestion: (id: string) => void;
}) {
  const nodes = useMemo(() => buildAncestorTree(), []);
  const deep = maxAncestorGeneration(nodes);
  const gen = Math.min(maxGen, deep);
  const filtered = nodes.filter((n) => n.generation <= gen);

  const rowsForGen = (g: number) => Math.pow(2, g);
  const totalRows = rowsForGen(gen);
  const width = (gen + 1) * COL_W + 40;
  const height = totalRows * ROW_H + 40;

  const [hoverId, setHoverId] = useState<string | undefined>();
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

  return (
    <div
      className="pedigree-chart"
      style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
    >
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Pedigree chart">
        {/* connectors */}
        {filtered.map((n) => {
          if (n.generation === 0) return null;
          const childGen = n.generation - 1;
          const childSlot = Math.floor(n.slot / 2);
          const child = filtered.find((c) => c.generation === childGen && c.slot === childSlot);
          if (!child) return null;
          const x1 = child.generation * COL_W + COL_W - 8;
          const y1 = cellY(child.generation, child.slot) + ROW_H / 2;
          const x2 = n.generation * COL_W + 8;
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
              onHover={(id) => {
                setHoverId(id);
                onHover(id);
              }}
              onSelect={onSelect}
            />
          );
        })}

        {/* Unknown slots */}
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
            const qid = unknownParentQuestion(n.person.id);
            return (
              <g
                key={`u-${n.person.id}-${slot}`}
                transform={`translate(${x}, ${y})`}
                className="pedigree-unknown"
                onClick={() => qid && onSelectQuestion(qid)}
                style={{ cursor: qid ? "pointer" : "default" }}
              >
                <rect
                  width={COL_W - 28}
                  height={ROW_H - 8}
                  rx={8}
                  fill="transparent"
                  stroke="#CFC8BA"
                  strokeDasharray="4 3"
                />
                <text
                  x={(COL_W - 28) / 2}
                  y={(ROW_H - 8) / 2 + 4}
                  textAnchor="middle"
                  fill="#8A847A"
                  fontSize={qid ? 16 : 12}
                  fontFamily="var(--font-serif)"
                >
                  {qid ? "?" : "Unknown"}
                </text>
              </g>
            );
          });
        })}
      </svg>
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
  onHover: (id: string | undefined) => void;
  onSelect: (id: string) => void;
}) {
  const fill =
    person.linkConfidence === "probable"
      ? lightenTowardCanvas(generationFill(person.lineage, person.generation ?? 1), 0.35)
      : generationFill(person.lineage, person.generation ?? 1);
  const color = LINEAGE_COLORS[person.lineage].label;
  const [tip, setTip] = useState(false);

  return (
    <g
      transform={`translate(${x}, ${y})`}
      opacity={dimmed ? 0.45 : 1}
      onMouseEnter={() => {
        onHover(person.id);
        setTip(true);
      }}
      onMouseLeave={() => {
        onHover(undefined);
        setTip(false);
      }}
      onClick={() => onSelect(person.id)}
      style={{ cursor: "pointer" }}
    >
      <rect
        width={COL_W - 28}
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
          points={`${COL_W - 42},6 ${COL_W - 32},6 ${COL_W - 37},15`}
          fill="#7A3326"
          style={{ pointerEvents: "none" }}
        />
      ) : null}
      <text x={12} y={22} fill={color} fontSize={13} fontFamily="var(--font-serif)">
        {shortName(person)}
      </text>
      <text x={12} y={38} fill={color} fontSize={11} fontFamily="var(--font-sans)" opacity={0.85}>
        {formatChartYears(person)}
      </text>
      {tip ? (
        <foreignObject x={0} y={-64} width={220} height={60}>
          <div className="fan-tooltip pedigree-tip">
            <strong>{displayName(person)}</strong>
            <span>{formatLifespan(person)}</span>
            <span>{relationshipToRoot(person.id)}</span>
          </div>
        </foreignObject>
      ) : null}
    </g>
  );
}
