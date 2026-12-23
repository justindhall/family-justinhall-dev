import type { AncestorNode } from "../../lib/relationships";
import { unknownParentQuestion } from "../../lib/relationships";
import type { Person } from "../../types";

export interface FanSlice {
  kind: "person" | "unknown";
  person?: Person;
  generation: number;
  side: AncestorNode["side"];
  slot: number;
  slotsInGen: number;
  startAngle: number;
  endAngle: number;
  innerR: number;
  outerR: number;
  path: string[];
  questionId?: string;
  disputed?: boolean;
  childId?: string;
}

export function ringThickness(generation: number): number {
  // Larger gen-0 hub so "Justin Hall" reads cleanly in the center semi-circle.
  if (generation <= 0) return 58;
  return generation <= 2 ? 72 : 64;
}

export function innerRadiusForGen(generation: number): number {
  if (generation <= 0) return 0;
  let r = ringThickness(0);
  for (let g = 1; g < generation; g++) r += ringThickness(g);
  return r;
}

export function outerRadiusForGen(maxGen: number): number {
  let r = ringThickness(0);
  for (let g = 1; g <= maxGen; g++) r += ringThickness(g);
  return r;
}

/**
 * Semi-circular fan opening upward (π → 2π).
 * Gen 1: slot 0 paternal left, slot 1 maternal right.
 * Deeper: father = 2*slot, mother = 2*slot+1.
 */
export function buildFanSlices(nodes: AncestorNode[], maxGen: number): FanSlice[] {
  const slices: FanSlice[] = [];
  const occupied = new Set<string>();
  const nodeAt = new Map<string, AncestorNode>();
  for (const n of nodes) {
    if (n.generation > maxGen) continue;
    nodeAt.set(`${n.generation}:${n.slot}`, n);
  }

  const root = nodes.find((n) => n.generation === 0);
  if (root) {
    slices.push({
      kind: "person",
      person: root.person,
      generation: 0,
      side: "root",
      slot: 0,
      slotsInGen: 1,
      startAngle: Math.PI,
      endAngle: Math.PI * 2,
      innerR: 0,
      outerR: ringThickness(0),
      path: root.path,
      disputed: root.person.disputed,
    });
    occupied.add("0:0");
  }

  for (const n of nodes) {
    if (n.generation === 0 || n.generation > maxGen) continue;
    const slots = Math.pow(2, n.generation);
    const innerR = innerRadiusForGen(n.generation);
    const outerR = innerR + ringThickness(n.generation);
    const t0 = n.slot / slots;
    const t1 = (n.slot + 1) / slots;
    slices.push({
      kind: "person",
      person: n.person,
      generation: n.generation,
      side: n.side,
      slot: n.slot,
      slotsInGen: slots,
      startAngle: Math.PI + t0 * Math.PI,
      endAngle: Math.PI + t1 * Math.PI,
      innerR,
      outerR,
      path: n.path,
      disputed: n.person.disputed,
    });
    occupied.add(`${n.generation}:${n.slot}`);
  }

  // Unknown parent slots for people who have fewer than 2 parents
  for (const n of nodes) {
    if (n.generation >= maxGen) continue;
    const parentCount = n.person.parentIds?.length ?? 0;
    if (parentCount >= 2) continue;

    const nextGen = n.generation + 1;
    const nextSlots = Math.pow(2, nextGen);
    const childSlots =
      n.generation === 0
        ? [0, 1]
        : [n.slot * 2, n.slot * 2 + 1];

    // Which parent slots are filled?
    const filled = childSlots.filter((s) => occupied.has(`${nextGen}:${s}`));
    for (const slot of childSlots) {
      if (occupied.has(`${nextGen}:${slot}`)) continue;
      // If one parent known, only add the empty complementary slot
      if (parentCount === 1 && filled.length === 0) continue;
      if (parentCount === 0 && slot !== childSlots[0] && filled.length === 0) {
        // show both when no parents — fall through
      }

      const innerR = innerRadiusForGen(nextGen);
      const outerR = innerR + ringThickness(nextGen);
      const t0 = slot / nextSlots;
      const t1 = (slot + 1) / nextSlots;
      slices.push({
        kind: "unknown",
        generation: nextGen,
        side: n.side === "root" ? (slot === childSlots[0] ? "paternal" : "maternal") : n.side,
        slot,
        slotsInGen: nextSlots,
        startAngle: Math.PI + t0 * Math.PI,
        endAngle: Math.PI + t1 * Math.PI,
        innerR,
        outerR,
        path: n.path,
        questionId: unknownParentQuestion(n.person.id),
        childId: n.person.id,
      });
      occupied.add(`${nextGen}:${slot}`);
    }
  }

  return slices;
}

export function polar(cx: number, cy: number, r: number, angle: number): { x: number; y: number } {
  return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
}

export function donutPath(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number,
): string {
  if (innerR <= 0.5) {
    const a0 = polar(cx, cy, outerR, startAngle);
    const a1 = polar(cx, cy, outerR, endAngle);
    const large = endAngle - startAngle > Math.PI ? 1 : 0;
    return `M ${cx} ${cy} L ${a0.x} ${a0.y} A ${outerR} ${outerR} 0 ${large} 1 ${a1.x} ${a1.y} Z`;
  }
  const i0 = polar(cx, cy, innerR, startAngle);
  const i1 = polar(cx, cy, innerR, endAngle);
  const o0 = polar(cx, cy, outerR, startAngle);
  const o1 = polar(cx, cy, outerR, endAngle);
  const large = endAngle - startAngle > Math.PI ? 1 : 0;
  return [
    `M ${i0.x} ${i0.y}`,
    `L ${o0.x} ${o0.y}`,
    `A ${outerR} ${outerR} 0 ${large} 1 ${o1.x} ${o1.y}`,
    `L ${i1.x} ${i1.y}`,
    `A ${innerR} ${innerR} 0 ${large} 0 ${i0.x} ${i0.y}`,
    "Z",
  ].join(" ");
}

export function arcPath(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string {
  const a0 = polar(cx, cy, r, startAngle);
  const a1 = polar(cx, cy, r, endAngle);
  const large = endAngle - startAngle > Math.PI ? 1 : 0;
  return `M ${a0.x} ${a0.y} A ${r} ${r} 0 ${large} 1 ${a1.x} ${a1.y}`;
}

export function midAngle(start: number, end: number): number {
  return (start + end) / 2;
}

export function notchPoints(
  cx: number,
  cy: number,
  innerR: number,
  startAngle: number,
  endAngle: number,
): string {
  const mid = midAngle(startAngle, endAngle);
  const tip = polar(cx, cy, Math.max(innerR - 6, 0), mid);
  const left = polar(cx, cy, innerR, mid - 0.04);
  const right = polar(cx, cy, innerR, mid + 0.04);
  return `M ${left.x} ${left.y} L ${tip.x} ${tip.y} L ${right.x} ${right.y} Z`;
}
