import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LINEAGE_COLORS } from "../../lib/lineage";
import { buildAncestorTree, maxAncestorGeneration } from "../../lib/relationships";
import { useIsMobile } from "../../hooks/useMediaQuery";
import type { ChartKind, GenLimit } from "../../types";
import { FanChart } from "./FanChart";
import { PEDIGREE_COL_W, PedigreeChart } from "./PedigreeChart";
import { outerRadiusForGen } from "./treeGeometry";

const DRAG_THRESHOLD = 4;

export function TreeView({
  chart,
  gens,
  focus,
  highlightId,
  drawerOpen,
  onChartChange,
  onGensChange,
  onSelectPerson,
}: {
  chart: ChartKind;
  gens: GenLimit;
  focus?: string;
  highlightId?: string;
  drawerOpen?: boolean;
  onChartChange: (c: ChartKind) => void;
  onGensChange: (g: GenLimit) => void;
  onSelectPerson: (id: string) => void;
}) {
  const mobile = useIsMobile();
  const nodes = useMemo(() => buildAncestorTree(), []);
  const deep = maxAncestorGeneration(nodes);
  const maxGen = gens === "all" ? deep : Math.min(gens, deep);
  const treeIds = useMemo(() => new Set(nodes.map((n) => n.person.id)), [nodes]);
  const safeHighlight = highlightId && treeIds.has(highlightId) ? highlightId : undefined;
  const safeFocus = focus && treeIds.has(focus) ? focus : undefined;

  const stageRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(0);
  const fanWidth = outerRadiusForGen(maxGen) * 2 + 48;
  const fittedFanZoom = stageWidth ? Math.min(mobile ? 1 : 1.22, Math.max(0.35, (stageWidth - 32) / fanWidth)) : mobile ? 0.9 : 1.22;
  const pedigreeCols = Math.min(maxGen + 1, mobile ? 3 : maxGen + 1);
  const pedigreeWidth = pedigreeCols * PEDIGREE_COL_W + 40;
  const fittedPedigreeZoom = stageWidth
    ? Math.min(mobile ? 0.85 : 1, Math.max(0.42, (stageWidth - 24) / pedigreeWidth))
    : mobile
      ? 0.62
      : 1;
  const defaultZoom = chart === "fan" ? fittedFanZoom : fittedPedigreeZoom;
  const defaultPanX = chart === "fan" ? 0 : mobile ? 16 : 24;
  const defaultPanY = chart === "fan" ? (mobile ? 0 : -36) : 0;

  const [zoom, setZoom] = useState(defaultZoom);
  const [pan, setPan] = useState({ x: defaultPanX, y: defaultPanY });
  const [fitToken, setFitToken] = useState(0);
  const [focusSettled, setFocusSettled] = useState(0);
  const [fitting, setFitting] = useState(false);
  const pendingFocus = useRef(false);
  const [previewHost, setPreviewHost] = useState<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{
    x: number;
    y: number;
    px: number;
    py: number;
    pointerId: number;
    captured: boolean;
  } | null>(null);
  const zoomRef = useRef(zoom);
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);
  zoomRef.current = zoom;

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => setStageWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const controls = document.querySelector(".tree-view .context-controls");
    if (!controls) return;
    const pills = [...controls.querySelectorAll<HTMLElement>(".control-pill")].filter((pill) =>
      pill.querySelector("select"),
    );
    const sync = () => {
      const previewOpen = Boolean(mobile && previewHost?.querySelector(".fan-preview"));
      for (const pill of pills) {
        pill.inert = previewOpen;
        const active = document.activeElement;
        if (previewOpen && active instanceof HTMLElement && pill.contains(active)) active.blur();
      }
    };
    sync();
    if (!previewHost) {
      return () => {
        for (const pill of pills) pill.inert = false;
      };
    }
    const observer = new MutationObserver(sync);
    observer.observe(previewHost, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      for (const pill of pills) pill.inert = false;
    };
  }, [mobile, previewHost]);

  const recenter = useCallback(() => {
    setFitting(true);
    setPan({ x: defaultPanX, y: defaultPanY });
    setZoom(defaultZoom);
    setFitToken((n) => n + 1);
  }, [defaultPanX, defaultPanY, defaultZoom]);

  useEffect(() => {
    recenter();
  }, [chart, gens, recenter]);

  useLayoutEffect(() => {
    if (!safeFocus) {
      pendingFocus.current = false;
      return;
    }
    pendingFocus.current = true;
    setFitting(true);
  }, [safeFocus, chart, gens, fitToken]);

  useLayoutEffect(() => {
    if (!safeFocus || !pendingFocus.current || !fitting) return;
    if (zoom < 1.1) {
      setZoom(1.1);
      return;
    }
    const stage = stageRef.current;
    const target = stage?.querySelector<SVGElement>(`[data-person-id="${safeFocus}"]`);
    if (!stage || !target) {
      pendingFocus.current = false;
      setFocusSettled((n) => n + 1);
      return;
    }
    const stageBox = stage.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    const dx = stageBox.left + stageBox.width / 2 - (box.left + box.width / 2);
    const dy = stageBox.top + stageBox.height / 2 - (box.top + box.height / 2);
    pendingFocus.current = false;
    setFocusSettled((n) => n + 1);
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
  }, [safeFocus, chart, gens, fitToken, fitting, zoom]);

  useEffect(() => {
    if (!fitting) return;
    let inner = 0;
    const outer = window.requestAnimationFrame(() => {
      inner = window.requestAnimationFrame(() => {
        if (!pendingFocus.current) setFitting(false);
      });
    });
    return () => {
      window.cancelAnimationFrame(outer);
      window.cancelAnimationFrame(inner);
    };
  }, [fitting, pan.x, pan.y, zoom, fitToken, focusSettled]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const distOf = (t: TouchList) =>
      Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchRef.current = { dist: distOf(e.touches), zoom: zoomRef.current };
        drag.current = null;
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinchRef.current) return;
      e.preventDefault();
      const ratio = distOf(e.touches) / (pinchRef.current.dist || 1);
      setZoom(Math.min(2.5, Math.max(0.35, pinchRef.current.zoom * ratio)));
    };
    const onTouchEnd = () => {
      pinchRef.current = null;
    };
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd);
    el.addEventListener("touchcancel", onTouchEnd);
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    if (pinchRef.current) return;
    if ((e.target as HTMLElement).closest("button, select, a")) return;
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      px: pan.x,
      py: pan.y,
      pointerId: e.pointerId,
      captured: false,
    };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || pinchRef.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    if (!drag.current.captured) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.current.captured = true;
      setDragging(true);
      (e.currentTarget as HTMLElement).setPointerCapture(drag.current.pointerId);
    }
    setPan({
      x: drag.current.px + dx,
      y: drag.current.py + dy,
    });
  };
  const onPointerUp = () => {
    drag.current = null;
    setDragging(false);
  };

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    setZoom((z) => Math.min(2.5, Math.max(0.35, z * (e.deltaY > 0 ? 0.92 : 1.08))));
  };

  const zoomPct = Math.round(zoom * 100);
  const activeHighlight = drawerOpen ? safeHighlight ?? safeFocus : safeFocus;

  return (
    <div className="tree-view">
      <h1 className="sr-only">Family tree</h1>
      <div
        className={`tree-stage ${chart === "pedigree" ? "is-pedigree" : "is-fan"} ${dragging ? "is-dragging" : ""} ${fitting ? "is-fitting" : ""}`}
        ref={stageRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        {chart === "pedigree" ? (
          <PedigreeChart
            maxGen={maxGen}
            zoom={zoom}
            pan={pan}
            highlightId={activeHighlight}
            previewHost={previewHost}
            onSelect={onSelectPerson}
          />
        ) : (
          <FanChart
            maxGen={maxGen}
            zoom={zoom}
            pan={pan}
            highlightId={activeHighlight}
            previewHost={previewHost}
            onSelect={onSelectPerson}
          />
        )}
      </div>
      <div className="tree-preview-layer" ref={setPreviewHost} />

      {!mobile ? (
        <div className="tree-legend no-print" aria-label="Legend">
          {(["hall", "hatfield", "chaney", "sparks"] as const).map((id) => (
            <span key={id}>
              <span className="swatch" style={{ background: LINEAGE_COLORS[id].fill }} />
              {id === "hall" ? "Hall" : id === "hatfield" ? "Hatfield" : id === "chaney" ? "Chaney" : "Sparks"}
            </span>
          ))}
          <span>
            <span className="legend-glyph is-verified" aria-hidden />
            Verified
          </span>
          <span>
            <span className="legend-glyph is-probable" aria-hidden />
            Probable
          </span>
          <span>
            <span className="legend-glyph is-disputed" aria-hidden />
            Disputed
          </span>
          <span>
            <span className="legend-glyph is-unknown" aria-hidden />
            Unknown
          </span>
        </div>
      ) : null}

      <div className="context-controls no-print">
        <div className="control-pill">
          <select
            aria-label="Generations"
            value={gens === "all" ? "all" : String(gens)}
            onChange={(e) => {
              const v = e.target.value;
              onGensChange(v === "all" ? "all" : (Number(v) as 4 | 6));
            }}
          >
            <option value="4">4 generations</option>
            <option value="6">6 generations</option>
            <option value="all">All ({deep}) generations</option>
          </select>
        </div>
        <div className="control-pill">
          <select
            aria-label="Chart type"
            value={chart}
            onChange={(e) => onChartChange(e.target.value as ChartKind)}
          >
            <option value="fan">Fan chart</option>
            <option value="pedigree">Pedigree</option>
          </select>
        </div>
        <div className="control-pill">
          <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.35, z * 0.9))}>
            −
          </button>
          <span className="zoom-pct tabular">{zoomPct}%</span>
          <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(2.5, z * 1.1))}>
            +
          </button>
        </div>
        <div className="control-pill">
          <button type="button" aria-label="Fit" onClick={recenter}>
            Fit
          </button>
        </div>
      </div>
    </div>
  );
}
