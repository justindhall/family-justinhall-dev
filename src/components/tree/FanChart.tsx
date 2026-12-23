import { useMemo, useRef, useState } from "react";
import { formatChartYears, formatLifespan } from "../../lib/dates";
import { generationFill, lightenTowardCanvas, LINEAGE_COLORS } from "../../lib/lineage";
import { displayName, shortName } from "../../lib/names";
import {
  buildAncestorTree,
  maxAncestorGeneration,
  relationshipToRoot,
  type AncestorNode,
} from "../../lib/relationships";
import {
  arcPath,
  buildFanSlices,
  donutPath,
  midAngle,
  notchPoints,
  outerRadiusForGen,
  polar,
  type FanSlice,
} from "./treeGeometry";

const UNKNOWN_LABEL_WIDTH = 47;
const UNKNOWN_LABEL_HEIGHT = 13;
const UNKNOWN_LABEL_PAD = 4;

function unknownLabelFitsSlice(
  slice: FanSlice,
  cx: number,
  cy: number,
  px: number,
  py: number,
  rotateDeg: number,
): boolean {
  const rad = (rotateDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = UNKNOWN_LABEL_WIDTH / 2;
  const hh = UNKNOWN_LABEL_HEIGHT / 2;
  const corners: [number, number][] = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  for (const [dx, dy] of corners) {
    const x = px + dx * cos - dy * sin;
    const y = py + dx * sin + dy * cos;
    const rx = x - cx;
    const ry = y - cy;
    const radius = Math.hypot(rx, ry);
    if (radius < slice.innerR + UNKNOWN_LABEL_PAD || radius > slice.outerR - UNKNOWN_LABEL_PAD) {
      return false;
    }
    let angle = Math.atan2(ry, rx);
    if (angle < 0) angle += Math.PI * 2;
    const angularPad = UNKNOWN_LABEL_PAD / radius;
    if (angle < slice.startAngle + angularPad || angle > slice.endAngle - angularPad) {
      return false;
    }
  }
  return true;
}

export function FanChart({
  maxGen,
  zoom,
  pan,
  highlightId,
  onHover,
  onSelect,
}: {
  maxGen: number;
  zoom: number;
  pan: { x: number; y: number };
  highlightId?: string;
  onHover: (id: string | undefined) => void;
  onSelect: (id: string) => void;
}) {
  const nodes = useMemo(() => buildAncestorTree(), []);
  const deep = maxAncestorGeneration(nodes);
  const gen = Math.min(maxGen, deep);
  const slices = useMemo(() => buildFanSlices(nodes, gen), [nodes, gen]);
  const R = outerRadiusForGen(gen);
  // Generous framing: less empty top margin, hub sits cleanly above the bottom chrome.
  const width = R * 2 + 48;
  const height = R + 56;
  const cx = width / 2;
  const cy = height - 16;

  const [hoverId, setHoverId] = useState<string | undefined>();
  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    slice: FanSlice;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const activeId = hoverId ?? highlightId;
  const activePath = useMemo(() => {
    if (!activeId) return new Set<string>();
    const n = nodes.find((x) => x.person.id === activeId);
    return new Set(n?.path ?? []);
  }, [activeId, nodes]);

  const zoomTier: "overview" | "mid" | "close" =
    zoom < 0.6 ? "overview" : zoom > 1.4 ? "close" : "mid";

  return (
    <div className="fan-chart-wrap">
      <div className="fan-chart" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        role="img"
        aria-label="Family fan chart"
      >
        {slices.map((slice) => {
          const key = `${slice.kind}-${slice.generation}-${slice.slot}`;
          const isPerson = slice.kind === "person" && slice.person;
          const id = slice.person?.id;
          const onPath = id ? activePath.has(id) : false;
          const dimmed = Boolean(activeId) && !onPath && slice.kind === "person";
          const fill = isPerson
            ? slice.person!.linkConfidence === "probable"
              ? lightenTowardCanvas(generationFill(slice.person!.lineage, slice.generation), 0.35)
              : generationFill(slice.person!.lineage, slice.generation)
            : "transparent";
          const labelColor = isPerson
            ? LINEAGE_COLORS[slice.person!.lineage].label
            : "var(--ink-3)";

          return (
            <g
              key={key}
              className={`fan-slice ${slice.kind === "unknown" ? "is-unknown" : ""} ${dimmed ? "is-dimmed" : ""} ${onPath ? "is-path" : ""}`}
              style={{ opacity: dimmed ? 0.45 : 1 }}
              onMouseEnter={(e) => {
                if (id) {
                  setHoverId(id);
                  onHover(id);
                }
                setTooltip({ x: e.clientX, y: e.clientY, slice });
              }}
              onMouseMove={(e) => {
                setTooltip((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY, slice } : { x: e.clientX, y: e.clientY, slice }));
              }}
              onMouseLeave={() => {
                setHoverId(undefined);
                onHover(undefined);
                setTooltip(null);
              }}
              onClick={() => {
                if (id) onSelect(id);
              }}
            >
              <path
                d={donutPath(cx, cy, slice.innerR, slice.outerR, slice.startAngle, slice.endAngle)}
                fill={fill}
                stroke="#fff"
                strokeWidth={1}
                className={slice.kind === "unknown" ? "unknown-slice" : undefined}
                style={
                  slice.kind === "unknown"
                    ? { stroke: "#CFC8BA", strokeDasharray: "4 3", strokeWidth: 1, fill: "transparent" }
                    : undefined
                }
              />
              {isPerson && slice.person!.linkConfidence === "probable" ? (
                <path
                  d={arcPath(cx, cy, slice.outerR - 0.5, slice.startAngle, slice.endAngle)}
                  fill="none"
                  stroke={LINEAGE_COLORS[slice.person!.lineage].label}
                  strokeOpacity={0.35}
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                />
              ) : null}
              {isPerson && slice.disputed ? (
                <path d={notchPoints(cx, cy, slice.innerR, slice.startAngle, slice.endAngle)} fill="#7A3326" />
              ) : null}
              <SliceLabel
                slice={slice}
                cx={cx}
                cy={cy}
                tier={zoomTier}
                color={labelColor}
              />
              {/* Expanded hit area */}
              <path
                d={donutPath(cx, cy, slice.innerR, slice.outerR, slice.startAngle, slice.endAngle)}
                fill="transparent"
                stroke="none"
              >
                <title>
                  {isPerson
                    ? `${displayName(slice.person!)} · ${formatLifespan(slice.person!)}`
                    : "Unknown"}
                </title>
              </path>
            </g>
          );
        })}
      </svg>
      </div>
      {tooltip ? <FanTooltip slice={tooltip.slice} x={tooltip.x} y={tooltip.y} nodes={nodes} /> : null}
    </div>
  );
}

function SliceLabel({
  slice,
  cx,
  cy,
  tier,
  color,
}: {
  slice: FanSlice;
  cx: number;
  cy: number;
  tier: "overview" | "mid" | "close";
  color: string;
}) {
  if (slice.kind === "unknown") {
    if (tier === "overview" && slice.generation > 3) return null;
    const mid = midAngle(slice.startAngle, slice.endAngle);
    const r = (slice.innerR + slice.outerR) / 2;
    const p = polar(cx, cy, r, mid);
    const sweep = slice.endAngle - slice.startAngle;
    const arcLen = sweep * r;
    const thickness = slice.outerR - slice.innerR;
    const isTop = Math.abs(mid - (Math.PI * 3) / 2) < 0.45;
    const angleDeg = ((mid * 180) / Math.PI + 90) % 360;
    const rotate = isTop ? 0 : angleDeg > 90 && angleDeg < 270 ? angleDeg + 180 : angleDeg;
    const fitsAlongArc =
      arcLen >= UNKNOWN_LABEL_WIDTH + UNKNOWN_LABEL_PAD &&
      thickness >= UNKNOWN_LABEL_HEIGHT + UNKNOWN_LABEL_PAD;
    if (!fitsAlongArc || !unknownLabelFitsSlice(slice, cx, cy, p.x, p.y, rotate)) return null;
    return (
      <text
        x={p.x}
        y={p.y}
        textAnchor="middle"
        dominantBaseline="middle"
        fill="#8A847A"
        fontSize={10}
        fontFamily="var(--font-serif)"
        transform={rotate ? `rotate(${rotate} ${p.x} ${p.y})` : undefined}
        style={{ pointerEvents: "none" }}
      >
        Unknown
      </text>
    );
  }
  if (!slice.person) return null;

  // Generation-0 hub: name only inside the semi-circle (years live in the hover tooltip).
  if (slice.generation === 0) {
    const hubY = cy - slice.outerR * 0.38;
    return (
      <text
        x={cx}
        y={hubY}
        textAnchor="middle"
        dominantBaseline="middle"
        fill={color}
        fontSize={15}
        fontFamily="var(--font-serif)"
        fontWeight={500}
        style={{ pointerEvents: "none" }}
      >
        {shortName(slice.person)}
      </text>
    );
  }

  if (tier === "overview" && slice.generation > 3) return null;

  const mid = midAngle(slice.startAngle, slice.endAngle);
  const r = (slice.innerR + slice.outerR) / 2;
  const p = polar(cx, cy, r, mid);
  const sweep = slice.endAngle - slice.startAngle;
  const arcLen = sweep * r;
  const isTop = Math.abs(mid - (Math.PI * 3) / 2) < 0.45;
  const angleDeg = ((mid * 180) / Math.PI + 90) % 360;
  const rotate = isTop ? 0 : angleDeg > 90 && angleDeg < 270 ? angleDeg + 180 : angleDeg;

  let label = "";
  if (tier === "overview") {
    label = slice.generation <= 3 ? slice.person.names.surname || shortName(slice.person) : "";
  } else if (tier === "mid") {
    label = `${shortName(slice.person)}\n${formatChartYears(slice.person)}`;
  } else {
    label = displayName(slice.person);
  }

  if (!label) return null;
  const lines = label.split("\n").filter(Boolean);
  // Hide if won't fit
  const maxChars = Math.max(3, Math.floor(arcLen / (tier === "close" ? 6 : 7)));
  const fitted = lines.map((ln) => (ln.length > maxChars ? "" : ln)).filter(Boolean);
  if (fitted.length === 0) return null;

  const fontSize = slice.generation <= 2 ? 11 : 9;

  return (
    <text
      x={p.x}
      y={p.y}
      textAnchor="middle"
      dominantBaseline="middle"
      fill={color}
      fontSize={fontSize}
      fontFamily="var(--font-serif)"
      transform={rotate ? `rotate(${rotate} ${p.x} ${p.y})` : undefined}
      style={{ pointerEvents: "none" }}
    >
      {fitted.map((ln, i) => (
        <tspan key={i} x={p.x} dy={i === 0 ? (fitted.length > 1 ? "-0.35em" : 0) : "1.15em"}>
          {ln}
        </tspan>
      ))}
    </text>
  );
}

function FanTooltip({
  slice,
  x,
  y,
  nodes,
}: {
  slice: FanSlice;
  x: number;
  y: number;
  nodes: AncestorNode[];
}) {
  void nodes;
  if (slice.kind === "unknown") {
    return (
      <div className="fan-tooltip" style={{ left: x, top: y }}>
        Unknown
      </div>
    );
  }
  if (!slice.person) return null;
  const p = slice.person;
  return (
    <div className="fan-tooltip" style={{ left: x, top: y }}>
      <strong>{displayName(p)}</strong>
      <span>{formatLifespan(p)}</span>
      <span>{relationshipToRoot(p.id)}</span>
      <span>
        {p.linkConfidence === "verified" ? "Verified" : "Probable"}
        {p.disputed ? " · Disputed" : ""}
      </span>
    </div>
  );
}
