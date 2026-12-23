import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LINEAGE_COLORS } from "../../lib/lineage";
import { buildAncestorTree, maxAncestorGeneration } from "../../lib/relationships";
import { useIsMobile } from "../../hooks/useMediaQuery";
import type { ChartKind, GenLimit } from "../../types";
import { FanChart } from "./FanChart";
import { PedigreeChart } from "./PedigreeChart";

export function TreeView({
  chart,
  gens,
  focus,
  highlightId,
  onChartChange,
  onGensChange,
  onSelectPerson,
  onSelectQuestion,
}: {
  chart: ChartKind;
  gens: GenLimit;
  focus?: string;
  highlightId?: string;
  onChartChange: (c: ChartKind) => void;
  onGensChange: (g: GenLimit) => void;
  onSelectPerson: (id: string) => void;
  onSelectQuestion: (id: string) => void;
}) {
  const mobile = useIsMobile();
  const effectiveChart: ChartKind = mobile && chart === "fan" ? chart : chart;
  // Spec: clean Pedigree on mobile as default preference when narrow — keep user toggle
  const nodes = useMemo(() => buildAncestorTree(), []);
  const deep = maxAncestorGeneration(nodes);
  const maxGen = gens === "all" ? deep : Math.min(gens, deep);

  // Desktop fan defaults larger/higher so the chart fills the viewport generously.
  const defaultZoom = mobile ? 0.9 : effectiveChart === "fan" ? 1.22 : 1;
  const defaultPan = mobile ? { x: 0, y: 0 } : effectiveChart === "fan" ? { x: 0, y: -36 } : { x: 0, y: 0 };
  const [zoom, setZoom] = useState(defaultZoom);
  const [pan, setPan] = useState(defaultPan);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(zoom);
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);
  zoomRef.current = zoom;

  const recenter = useCallback(() => {
    setPan(mobile ? { x: 0, y: 0 } : effectiveChart === "fan" ? { x: 0, y: -36 } : { x: 0, y: 0 });
    setZoom(mobile ? 0.9 : effectiveChart === "fan" ? 1.22 : 1);
  }, [mobile, effectiveChart]);

  useEffect(() => {
    // Initial framing: gens 0-6 desktop, 0-4 mobile implied by default gens in App
    recenter();
  }, [chart, recenter]);

  useEffect(() => {
    if (focus) {
      setZoom((z) => Math.max(z, 1.1));
    }
  }, [focus]);

  // Pinch-zoom on touch devices (tree-stage uses touch-action: none).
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
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || pinchRef.current) return;
    setPan({
      x: drag.current.px + (e.clientX - drag.current.x),
      y: drag.current.py + (e.clientY - drag.current.y),
    });
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    setZoom((z) => Math.min(2.5, Math.max(0.35, z * (e.deltaY > 0 ? 0.92 : 1.08))));
  };

  const zoomPct = Math.round(zoom * 100);

  return (
    <div className="tree-view">
      <div
        className="tree-stage"
        ref={stageRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
      >
        {effectiveChart === "pedigree" ? (
          <PedigreeChart
            maxGen={maxGen}
            zoom={zoom}
            pan={pan}
            highlightId={highlightId ?? focus}
            onHover={() => undefined}
            onSelect={onSelectPerson}
            onSelectQuestion={onSelectQuestion}
          />
        ) : (
          <FanChart
            maxGen={maxGen}
            zoom={zoom}
            pan={pan}
            highlightId={highlightId ?? focus}
            onHover={() => undefined}
            onSelect={onSelectPerson}
            onSelectQuestion={onSelectQuestion}
          />
        )}
      </div>

      {!mobile ? (
        <div className="tree-legend no-print" aria-label="Legend">
          {(["hall", "hatfield", "chaney", "sparks"] as const).map((id) => (
            <span key={id}>
              <span className="swatch" style={{ background: LINEAGE_COLORS[id].fill }} />
              {id === "hall" ? "Hall" : id === "hatfield" ? "Hatfield" : id === "chaney" ? "Chaney" : "Sparks"}
            </span>
          ))}
          <span>
            <span className="swatch" style={{ background: "#E3EBDD" }} />
            Verified
          </span>
          <span>
            <span
              className="swatch"
              style={{ background: "#F3E8D2", borderStyle: "dashed" }}
            />
            Probable
          </span>
          <span>
            <span className="swatch" style={{ background: "#F1DDD6" }} />
            Disputed
          </span>
          <span>
            <span
              className="swatch"
              style={{ background: "transparent", borderStyle: "dashed" }}
            />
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
            <option value="all">All generations</option>
          </select>
        </div>
        <div className="control-pill">
          <select
            aria-label="Chart type"
            value={effectiveChart}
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
          <button type="button" aria-label="Re-center" onClick={recenter}>
            ◎
          </button>
        </div>
      </div>
    </div>
  );
}
