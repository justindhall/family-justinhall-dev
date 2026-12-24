import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const EDGE = 8;

export function ChartTooltip({
  x,
  y,
  children,
}: {
  x: number;
  y: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y, below: false });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const half = box.width / 2;
    const minLeft = EDGE + half;
    const maxLeft = window.innerWidth - EDGE - half;
    let left = x;
    if (left < minLeft) left = minLeft;
    if (left > maxLeft) left = Math.max(minLeft, maxLeft);
    const aboveTop = y - box.height * 1.2;
    setPos({ left, top: y, below: aboveTop < EDGE });
  }, [x, y, children]);

  return (
    <div
      ref={ref}
      className={`fan-tooltip${pos.below ? " is-below" : ""}`}
      style={{ left: pos.left, top: pos.top }}
    >
      {children}
    </div>
  );
}
