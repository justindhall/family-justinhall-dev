import type { MilitaryService } from "../types";

export function militaryTag(m: MilitaryService): string {
  const parts: string[] = [];
  if (m.side === "union") parts.push("Union");
  else if (m.side === "confederate") parts.push("Confederate");
  else if (m.side === "us") parts.push("U.S. Army");

  if (m.conflict === "spanish-american-war" && !parts.includes("Spanish-American War")) {
    if (parts.length === 0) parts.push("Spanish-American War");
    else parts.push("Spanish-American War");
  } else if (m.conflict === "civil-war") {
    // side already covers it
  } else if (m.conflict === "wwi") parts.push("World War I");
  else if (m.conflict === "wwii") parts.push("World War II");
  else if (m.conflict === "korea") parts.push("Korea");
  else if (m.conflict === "vietnam") parts.push("Vietnam");

  const detail: string[] = [];
  if (m.rank) detail.push(m.rank);
  if (m.unit) detail.push(m.unit);
  if (detail.length) parts.push(detail.join(", "));

  let label = parts.filter(Boolean).join(" · ");
  if (!label && m.conflict === "spanish-american-war") label = "Spanish-American War";
  if (!label && m.side === "us") label = "U.S. Army";
  if (m.status === "disputed") label = label ? `${label} · Disputed` : "Disputed";
  return label || "Military service";
}
