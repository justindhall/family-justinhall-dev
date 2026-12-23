import type { LineageId } from "../types";

export const LINEAGE_COLORS: Record<
  LineageId,
  { fill: string; tint: string; label: string; legend: string; arc: string }
> = {
  hall: {
    fill: "#E9DFC9",
    tint: "#DCCFB2",
    label: "#3E3322",
    legend: "Hall (incl. Mullins)",
    arc: "#9C8456",
  },
  hatfield: {
    fill: "#EAD6D0",
    tint: "#DDC2BA",
    label: "#4A2F2A",
    legend: "Hatfield (incl. Foster)",
    arc: "#A8786C",
  },
  chaney: {
    fill: "#DCE3D3",
    tint: "#CBD6BF",
    label: "#2E3A28",
    legend: "Chaney (incl. Syck, McClanahan, Raines, Smith/Slone)",
    arc: "#6F8560",
  },
  sparks: {
    fill: "#D6E0E6",
    tint: "#C3D2DB",
    label: "#26353D",
    legend: "Sparks (incl. Cordle, Brown, Duggins, Langford, Christian, Whitt, Hankins)",
    arc: "#5F7E8E",
  },
  root: {
    fill: "#FFFFFF",
    tint: "#F6F3EC",
    label: "#1F1D1A",
    legend: "Justin",
    arc: "#5B564E",
  },
};

export const CANVAS = "#F9F7F2";

/** Lighten a hex fill by mixing `pct` of canvas (4% per generation ring). */
export function generationFill(lineage: LineageId, generation: number): string {
  const base = LINEAGE_COLORS[lineage].fill;
  if (lineage === "root") return base;
  const g = Math.min(Math.max(generation, 0), 8);
  const mix = Math.min(g, 8) * 0.04;
  return mixHex(base, CANVAS, mix);
}

export function lightenTowardCanvas(hex: string, amount = 0.35): string {
  return mixHex(hex, CANVAS, amount);
}

function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const r = Math.round(ca.r + (cb.r - ca.r) * t);
  const g = Math.round(ca.g + (cb.g - ca.g) * t);
  const bl = Math.round(ca.b + (cb.b - ca.b) * t);
  return `#${toHex(r)}${toHex(g)}${toHex(bl)}`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace("#", "");
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

function toHex(n: number): string {
  return Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
}
