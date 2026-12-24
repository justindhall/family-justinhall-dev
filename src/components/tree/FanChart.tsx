import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { events, placeById } from "../../data";
import { barePlace, formatChartBio } from "../../lib/chartBio";
import { formatChartYears } from "../../lib/dates";
import { generationFill, lightenTowardCanvas, LINEAGE_COLORS } from "../../lib/lineage";
import { displayName, shortName } from "../../lib/names";
import {
  buildAncestorTree,
  maxAncestorGeneration,
} from "../../lib/relationships";
import { useIsMobile } from "../../hooks/useMediaQuery";
import { ChartTooltip } from "./ChartTooltip";
import { ChartPreview, chartPersonAriaLabel, PersonChartTip } from "./PedigreeChart";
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

function unknownLabelBox(
  px: number,
  py: number,
  rotateDeg: number,
): { left: number; right: number; top: number; bottom: number } {
  const rad = (rotateDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = UNKNOWN_LABEL_WIDTH / 2;
  const hh = UNKNOWN_LABEL_HEIGHT / 2;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const [dx, dy] of [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ] as const) {
    const x = px + dx * cos - dy * sin;
    const y = py + dx * sin + dy * cos;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, right, top, bottom };
}

function boxesOverlap(
  a: { left: number; right: number; top: number; bottom: number },
  b: { left: number; right: number; top: number; bottom: number },
): boolean {
  return a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
}

function unknownLabelRotate(slice: FanSlice, tier: "overview" | "mid" | "close", cx: number, cy: number): number | null {
  if (tier === "overview" && slice.generation > 3) return null;
  const mid = midAngle(slice.startAngle, slice.endAngle);
  const r = (slice.innerR + slice.outerR) / 2;
  const p = polar(cx, cy, r, mid);
  const sweep = slice.endAngle - slice.startAngle;
  const arcLen = sweep * r;
  const thickness = slice.outerR - slice.innerR;
  const radial = slice.generation > 0 && arcLen < thickness * 1.1;
  const isTop = Math.abs(mid - (Math.PI * 3) / 2) < 0.45;
  const angleDeg = ((mid * 180) / Math.PI + 90) % 360;
  const tangentialRotate = isTop ? 0 : angleDeg > 90 && angleDeg < 270 ? angleDeg + 180 : angleDeg;
  const radialDeg = (mid * 180) / Math.PI;
  const radialRotate = radialDeg > 90 && radialDeg < 270 ? radialDeg + 180 : radialDeg;
  const fitsAlongArc =
    arcLen >= UNKNOWN_LABEL_WIDTH + UNKNOWN_LABEL_PAD &&
    thickness >= UNKNOWN_LABEL_HEIGHT + UNKNOWN_LABEL_PAD;
  const fitsRadial =
    radial &&
    thickness >= UNKNOWN_LABEL_WIDTH + UNKNOWN_LABEL_PAD &&
    arcLen >= UNKNOWN_LABEL_HEIGHT + 2;
  if (fitsAlongArc && unknownLabelFitsSlice(slice, cx, cy, p.x, p.y, tangentialRotate)) {
    return tangentialRotate;
  }
  if (fitsRadial && unknownLabelFitsSlice(slice, cx, cy, p.x, p.y, radialRotate)) {
    return radialRotate;
  }
  return null;
}

function visibleUnknownKeys(
  slices: FanSlice[],
  cx: number,
  cy: number,
  tier: "overview" | "mid" | "close",
): Set<string> {
  const accepted: { left: number; right: number; top: number; bottom: number }[] = [];
  const keys = new Set<string>();
  const candidates = slices
    .filter((slice) => slice.kind === "unknown")
    .map((slice) => {
      const rotate = unknownLabelRotate(slice, tier, cx, cy);
      if (rotate == null) return null;
      const mid = midAngle(slice.startAngle, slice.endAngle);
      const r = (slice.innerR + slice.outerR) / 2;
      const p = polar(cx, cy, r, mid);
      return { key: `${slice.kind}-${slice.generation}-${slice.slot}`, box: unknownLabelBox(p.x, p.y, rotate), gen: slice.generation };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .sort((a, b) => a.gen - b.gen);
  for (const item of candidates) {
    if (accepted.some((box) => boxesOverlap(box, item.box))) continue;
    accepted.push(item.box);
    keys.add(item.key);
  }
  return keys;
}

const LABEL_CHAR_EM = 0.62;
const CHART_BIO_DATA = { events, placeById };

function estimateLabelWidth(text: string, fontSize: number): number {
  return text.length * fontSize * LABEL_CHAR_EM;
}

function firstLineDy(lineCount: number): string | number {
  if (lineCount <= 1) return 0;
  if (lineCount === 2) return "-0.4em";
  if (lineCount === 3) return "-1.2em";
  return "-1.8em";
}

function bioLineFitsSlice(
  line: SVGGraphicsElement,
  path: SVGGeometryElement,
  svg: SVGSVGElement,
  screenToUser: DOMMatrix,
): boolean {
  const bb = line.getBBox();
  if (bb.width <= 0 || bb.height <= 0) return true;
  const lineCtm = line.getScreenCTM();
  if (!lineCtm) return true;
  for (let ix = 0; ix <= 8; ix++) {
    for (let iy = 0; iy <= 2; iy++) {
      const pt = svg.createSVGPoint();
      pt.x = bb.x + (bb.width * ix) / 8;
      pt.y = bb.y + (bb.height * iy) / 2;
      const user = pt.matrixTransform(lineCtm).matrixTransform(screenToUser);
      if (!path.isPointInFill(user)) return false;
    }
  }
  return true;
}

function labelBoxFitsSlice(text: SVGTextElement): boolean {
  const svg = text.ownerSVGElement;
  const slice = text.closest(".fan-slice");
  const path = slice?.querySelector(":scope > path.fan-slice-fill");
  if (!svg || !(path instanceof SVGGeometryElement)) return true;
  const svgCtm = svg.getScreenCTM();
  if (!svgCtm) return true;
  const screenToUser = svgCtm.inverse();
  const bioLines = [...text.querySelectorAll(".fan-bio-place, .fan-bio-role")];
  if (!bioLines.length) return true;
  return bioLines.every(
    (line) => line instanceof SVGGraphicsElement && bioLineFitsSlice(line, path, svg, screenToUser),
  );
}

function fitName(person: NonNullable<FanSlice["person"]>, maxChars: number, preferFull: boolean): string {
  const candidates = preferFull
    ? [displayName(person), shortName(person), person.names.surname, person.names.given]
    : [shortName(person), person.names.surname, person.names.given];
  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (value && value.length <= maxChars) return value;
  }
  const fallback = (person.names.surname || person.names.given || "").trim();
  if (fallback && fallback.length <= maxChars) return fallback;
  if (fallback) return `${fallback.slice(0, Math.max(1, maxChars - 1))}…`;
  return "";
}

function fitLabelText(
  person: NonNullable<FanSlice["person"]>,
  along: number,
  fontSize: number,
  preferFull: boolean,
): string {
  const maxChars = Math.max(3, Math.floor(along / (fontSize * LABEL_CHAR_EM)));
  let name = fitName(person, maxChars, preferFull);
  while (name.length > 2 && estimateLabelWidth(name, fontSize) > along) {
    name = `${name.replace(/…$/, "").slice(0, -1)}…`;
  }
  return name;
}

export function FanChart({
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
  const slices = useMemo(() => buildFanSlices(nodes, gen), [nodes, gen]);
  const R = outerRadiusForGen(gen);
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
  const [preview, setPreview] = useState<FanSlice | null>(null);
  const previewId = preview?.person?.id;
  const svgRef = useRef<SVGSVGElement>(null);

  const activeId = hoverId ?? highlightId;
  const activePath = useMemo(() => {
    if (!activeId) return new Set<string>();
    const n = nodes.find((x) => x.person.id === activeId);
    return new Set(n?.path ?? []);
  }, [activeId, nodes]);

  const zoomTier: "overview" | "mid" | "close" =
    zoom < 0.6 ? "overview" : zoom > 1.4 ? "close" : "mid";
  const unknownKeys = useMemo(
    () => visibleUnknownKeys(slices, cx, cy, zoomTier),
    [slices, cx, cy, zoomTier],
  );

  function activate(slice: FanSlice) {
    const id = slice.person?.id;
    if (!id) return;
    if (mobile) {
      if (preview?.person?.id === id) {
        onSelect(id);
        setPreview(null);
        return;
      }
      setPreview(slice);
      return;
    }
    onSelect(id);
  }

  return (
    <div className="fan-chart-wrap">
      <div className="fan-chart" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          width={width}
          height={height}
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
                className={`fan-slice ${slice.kind === "unknown" ? "is-unknown" : ""} ${dimmed ? "is-dimmed" : ""} ${onPath ? "is-path" : ""} ${previewId && previewId === id ? "is-preview" : ""}`}
                style={{ opacity: dimmed ? 0.45 : 1 }}
                data-person-id={id}
                role={id ? "button" : undefined}
                tabIndex={id ? 0 : undefined}
                aria-label={isPerson ? chartPersonAriaLabel(slice.person!) : undefined}
                onMouseEnter={(e) => {
                  if (id) setHoverId(id);
                  if (!mobile) setTooltip({ x: e.clientX, y: e.clientY, slice });
                }}
                onMouseMove={(e) => {
                  if (mobile) return;
                  setTooltip((prev) =>
                    prev ? { ...prev, x: e.clientX, y: e.clientY, slice } : { x: e.clientX, y: e.clientY, slice },
                  );
                }}
                onMouseLeave={() => {
                  setHoverId(undefined);
                  setTooltip(null);
                }}
                onClick={() => activate(slice)}
                onKeyDown={(e) => {
                  if (!id) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    activate(slice);
                  }
                }}
              >
                <clipPath id={`fan-label-clip-${slice.generation}-${slice.slot}`}>
                  <path d={donutPath(cx, cy, slice.innerR, slice.outerR, slice.startAngle, slice.endAngle)} />
                </clipPath>
                <path
                  d={donutPath(cx, cy, slice.innerR, slice.outerR, slice.startAngle, slice.endAngle)}
                  fill={fill}
                  stroke="#fff"
                  strokeWidth={1}
                  className={`fan-slice-fill${slice.kind === "unknown" ? " unknown-slice" : ""}`}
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
                <g clipPath={`url(#fan-label-clip-${slice.generation}-${slice.slot})`}>
                  <SliceLabel
                    slice={slice}
                    cx={cx}
                    cy={cy}
                    tier={zoomTier}
                    color={labelColor}
                    showUnknown={unknownKeys.has(key)}
                  />
                </g>
                <path
                  d={donutPath(cx, cy, slice.innerR, slice.outerR, slice.startAngle, slice.endAngle)}
                  fill="transparent"
                  stroke="none"
                >
                  <title>
                    {isPerson ? chartPersonAriaLabel(slice.person!) : "Unknown"}
                  </title>
                </path>
              </g>
            );
          })}
        </svg>
      </div>
      {tooltip ? <FanTooltip slice={tooltip.slice} x={tooltip.x} y={tooltip.y} /> : null}
      {mobile && preview?.person && previewHost
        ? createPortal(
            <ChartPreview person={preview.person} onSelect={() => onSelect(preview.person!.id)} />,
            previewHost,
          )
        : null}
    </div>
  );
}

function SliceLabel({
  slice,
  cx,
  cy,
  tier,
  color,
  showUnknown,
}: {
  slice: FanSlice;
  cx: number;
  cy: number;
  tier: "overview" | "mid" | "close";
  color: string;
  showUnknown: boolean;
}) {
  const mid = midAngle(slice.startAngle, slice.endAngle);
  const r = (slice.innerR + slice.outerR) / 2;
  const p = polar(cx, cy, r, mid);
  const sweep = slice.endAngle - slice.startAngle;
  const arcLen = sweep * r;
  const thickness = slice.outerR - slice.innerR;
  const radial = slice.generation > 0 && arcLen < thickness * 1.1;
  const narrow = (radial ? Math.min(arcLen, sweep * Math.max(slice.innerR, 1)) : thickness) < 18;
  const pad = narrow ? 1.5 : 3;
  const along = Math.max(8, (radial ? thickness : arcLen) - pad * 2);
  const across = Math.max(
    6,
    (radial ? Math.min(arcLen, sweep * Math.max(slice.innerR, 1)) : thickness) - pad * 2,
  );
  const isTop = Math.abs(mid - (Math.PI * 3) / 2) < 0.45;
  const angleDeg = ((mid * 180) / Math.PI + 90) % 360;
  let rotate = isTop ? 0 : angleDeg > 90 && angleDeg < 270 ? angleDeg + 180 : angleDeg;
  if (radial) {
    const radialDeg = (mid * 180) / Math.PI;
    rotate = radialDeg > 90 && radialDeg < 270 ? radialDeg + 180 : radialDeg;
  }
  if (slice.kind === "unknown") {
    if (!showUnknown) return null;
    const chosen = unknownLabelRotate(slice, tier, cx, cy);
    if (chosen == null) return null;
    rotate = chosen;
    return (
      <text
        x={p.x}
        y={p.y}
        textAnchor="middle"
        dominantBaseline="middle"
        fill="#6f695f"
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

  if (tier === "overview" && slice.generation > 3 && !radial) return null;

  let fontSize = slice.generation <= 2 ? 11 : slice.generation <= 4 ? 9 : 8;
  while (fontSize > 6.5 && fontSize * 1.12 > across) fontSize -= 0.5;
  const name = fitLabelText(slice.person, along, fontSize, tier === "close");
  if (!name) return null;
  const years = formatChartYears(slice.person);
  const showYears =
    Boolean(years) &&
    tier !== "overview" &&
    estimateLabelWidth(years, fontSize) <= along &&
    fontSize * 2.45 <= across;

  return (
    <FanPersonLabel
      person={slice.person}
      generation={slice.generation}
      tier={tier}
      x={p.x}
      y={p.y}
      rotate={rotate}
      color={color}
      fontSize={fontSize}
      along={along}
      across={across}
      name={name}
      years={years}
      showYears={showYears}
    />
  );
}

function FanPersonLabel({
  person,
  generation,
  tier,
  x,
  y,
  rotate,
  color,
  fontSize,
  along,
  across,
  name,
  years,
  showYears,
}: {
  person: NonNullable<FanSlice["person"]>;
  generation: number;
  tier: "overview" | "mid" | "close";
  x: number;
  y: number;
  rotate: number;
  color: string;
  fontSize: number;
  along: number;
  across: number;
  name: string;
  years: string;
  showYears: boolean;
}) {
  const bio = formatChartBio(person, CHART_BIO_DATA);
  const bioFont = Math.max(6.5, fontSize - 1);
  const bare = barePlace(bio.places);
  const textRef = useRef<SVGTextElement>(null);

  const canShowPlace =
    showYears &&
    person.living !== true &&
    tier !== "overview" &&
    generation >= 1 &&
    generation <= 3 &&
    fontSize * 3.65 <= across;
  const canShowRoleLine4 =
    tier === "close" &&
    generation >= 1 &&
    generation <= 2 &&
    fontSize * 4.85 <= across;
  const canShowRoleAsPlace =
    canShowPlace && !bio.compactPlace && Boolean(bio.shortRole);

  const estimatedPlace =
    canShowPlace && bio.compactPlace
      ? bio.compactPlace
      : canShowRoleAsPlace
        ? bio.shortRole
        : null;
  const estimatedRole =
    canShowRoleLine4 && bio.shortRole && bio.compactPlace ? bio.shortRole : null;
  const fitKey = `${person.id}|${along}|${estimatedPlace ?? ""}|${estimatedRole ?? ""}`;
  const [fit, setFit] = useState({ key: fitKey, place: estimatedPlace, role: estimatedRole });
  const [fontTick, setFontTick] = useState(0);
  const placeLine = fit.key === fitKey ? fit.place : estimatedPlace;
  const roleLine = fit.key === fitKey ? fit.role : estimatedRole;

  useLayoutEffect(() => {
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled) setFontTick((n) => n + 1);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useLayoutEffect(() => {
    if (fit.key !== fitKey) {
      setFit({ key: fitKey, place: estimatedPlace, role: estimatedRole });
      return;
    }

    const node = textRef.current?.querySelector(".fan-bio-place, .fan-bio-role");
    const measureText = (value: string) => {
      if (!(node instanceof SVGTextContentElement)) return estimateLabelWidth(value, bioFont);
      const previous = node.textContent;
      node.textContent = value;
      const width = node.getComputedTextLength();
      node.textContent = previous;
      return width > 0 ? width : estimateLabelWidth(value, bioFont);
    };

    let nextPlace = fit.place;
    let nextRole = fit.role;
    if (nextPlace && measureText(nextPlace) > along) {
      if (bio.compactPlace && nextPlace === bio.compactPlace && bare && bare !== nextPlace && measureText(bare) <= along) {
        nextPlace = bare;
      } else {
        nextPlace = null;
      }
    }
    if (nextRole) {
      const roleNode = textRef.current?.querySelector(".fan-bio-role");
      let roleWidth = estimateLabelWidth(nextRole, bioFont);
      if (roleNode instanceof SVGTextContentElement) {
        const previous = roleNode.textContent;
        roleNode.textContent = nextRole;
        const width = roleNode.getComputedTextLength();
        roleNode.textContent = previous;
        if (width > 0) roleWidth = width;
      }
      if (!nextPlace || !bio.compactPlace || roleWidth > along) nextRole = null;
    }

    const text = textRef.current;
    if (text && (nextPlace || nextRole) && nextPlace === fit.place && nextRole === fit.role && !labelBoxFitsSlice(text)) {
      if (nextRole) nextRole = null;
      else if (bio.compactPlace && nextPlace === bio.compactPlace && bare && bare !== nextPlace) nextPlace = bare;
      else nextPlace = null;
    }

    setFit((prev) =>
      prev.key === fitKey && prev.place === nextPlace && prev.role === nextRole
        ? prev
        : { key: fitKey, place: nextPlace, role: nextRole },
    );
  }, [along, bare, bio.compactPlace, bio.shortRole, bioFont, estimatedPlace, estimatedRole, fit, fitKey, fontTick]);

  const roleAsPlace = Boolean(placeLine && placeLine === bio.shortRole && !bio.compactPlace);
  const lines: { text: string; bio?: "place" | "role" }[] = [{ text: name }];
  if (showYears) lines.push({ text: years });
  if (placeLine) lines.push({ text: placeLine, bio: roleAsPlace ? "role" : "place" });
  if (roleLine && placeLine && bio.compactPlace) lines.push({ text: roleLine, bio: "role" });

  return (
    <text
      ref={textRef}
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="middle"
      fill={color}
      fontSize={fontSize}
      fontFamily="var(--font-serif)"
      transform={rotate ? `rotate(${rotate} ${x} ${y})` : undefined}
      style={{ pointerEvents: "none" }}
    >
      {lines.map((ln, i) => (
        <tspan
          key={`${ln.bio ?? "base"}-${i}`}
          className={ln.bio === "place" ? "fan-bio-place" : ln.bio === "role" ? "fan-bio-role" : undefined}
          x={x}
          dy={i === 0 ? firstLineDy(lines.length) : "1.2em"}
          fontSize={ln.bio ? bioFont : undefined}
          opacity={ln.bio ? 0.8 : undefined}
        >
          {ln.text}
        </tspan>
      ))}
    </text>
  );
}

function FanTooltip({ slice, x, y }: { slice: FanSlice; x: number; y: number }) {
  if (slice.kind === "unknown") {
    return (
      <ChartTooltip x={x} y={y}>
        Unknown
      </ChartTooltip>
    );
  }
  if (!slice.person) return null;
  return (
    <ChartTooltip x={x} y={y}>
      <PersonChartTip person={slice.person} />
    </ChartTooltip>
  );
}
