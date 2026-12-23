import type { FuzzyDate } from "../types";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export interface DateParts {
  year: number;
  month?: number;
  day?: number;
  qualifier?: "about" | "before" | "after";
  endYear?: number;
}

export function parseDate(d: FuzzyDate | undefined): DateParts | null {
  if (d === undefined) return null;
  if (typeof d === "string") {
    const parts = d.split("-").map(Number);
    const y = parts[0];
    const m = parts[1];
    const day = parts[2];
    if (y === undefined || !Number.isFinite(y)) return null;
    return {
      year: y,
      month: m !== undefined && Number.isFinite(m) ? m : undefined,
      day: day !== undefined && Number.isFinite(day) ? day : undefined,
    };
  }
  return {
    year: d.year,
    month: d.month,
    day: d.day,
    qualifier: d.qualifier,
    endYear: d.endYear,
  };
}

export function yearOf(d: FuzzyDate | undefined): number | undefined {
  return parseDate(d)?.year;
}

/** Format a date for display. Living people always get year-only birth. */
export function formatDate(
  d: FuzzyDate | undefined,
  opts: { living?: boolean } = {},
): string {
  const parts = parseDate(d);
  if (!parts) return "Unknown";
  if (opts.living) return String(parts.year);

  let core: string;
  if (parts.month && parts.day) {
    core = `${MONTHS[parts.month - 1]} ${parts.day}, ${parts.year}`;
  } else if (parts.month) {
    core = `${MONTHS[parts.month - 1]} ${parts.year}`;
  } else {
    core = String(parts.year);
  }

  if (parts.qualifier === "about") return `about ${core}`;
  if (parts.qualifier === "before") {
    if (parts.endYear !== undefined) return `after ${parts.year}, before ${parts.endYear}`;
    return `before ${core}`;
  }
  if (parts.qualifier === "after") {
    if (parts.endYear !== undefined) return `after ${parts.year}, before ${parts.endYear}`;
    return `after ${core}`;
  }
  return core;
}

/** Life span line: "1932 – 2024" or "b. 1934 · Living" or "Living". */
export function formatLifespan(person: {
  living: boolean;
  birth?: { date?: FuzzyDate };
  death?: { date?: FuzzyDate };
}): string {
  if (person.living) {
    const y = yearOf(person.birth?.date);
    return y !== undefined ? `b. ${y} · Living` : "Living";
  }
  const birth = person.birth?.date ? formatDate(person.birth.date) : undefined;
  const death = person.death?.date ? formatDate(person.death.date) : undefined;
  if (birth && death) return `${birth} – ${death}`;
  if (birth) return `b. ${birth}`;
  if (death) return `d. ${death}`;
  return "Unknown";
}

/** Compact years for chart labels: "1904 – 1987" or "b. 1934 · Living". */
export function formatChartYears(person: {
  living: boolean;
  birth?: { date?: FuzzyDate };
  death?: { date?: FuzzyDate };
}): string {
  if (person.living) {
    const y = yearOf(person.birth?.date);
    return y !== undefined ? `b. ${y} · Living` : "Living";
  }
  const by = yearOf(person.birth?.date);
  const dy = yearOf(person.death?.date);
  if (by !== undefined && dy !== undefined) return `${by} – ${dy}`;
  if (by !== undefined) return `b. ${by}`;
  if (dy !== undefined) return `d. ${dy}`;
  return "";
}

export function compareDates(a: FuzzyDate | undefined, b: FuzzyDate | undefined): number {
  const x = parseDate(a);
  const y = parseDate(b);
  if (!x && !y) return 0;
  if (!x) return 1;
  if (!y) return -1;
  if (x.year !== y.year) return x.year - y.year;
  const xm = x.month ?? 0;
  const ym = y.month ?? 0;
  if (xm !== ym) return xm - ym;
  return (x.day ?? 0) - (y.day ?? 0);
}

/** GEDCOM DATE line: living => year only. */
export function formatGedcomDate(
  d: FuzzyDate | undefined,
  opts: { living?: boolean } = {},
): string | undefined {
  const parts = parseDate(d);
  if (!parts) return undefined;
  if (opts.living) return String(parts.year);
  const q =
    parts.qualifier === "about"
      ? "ABT "
      : parts.qualifier === "before"
        ? "BEF "
        : parts.qualifier === "after"
          ? "AFT "
          : "";
  if (parts.month && parts.day) {
    const mon = MONTHS[parts.month - 1];
    if (!mon) return `${q}${parts.year}`;
    return `${q}${String(parts.day).padStart(2, "0")} ${mon.toUpperCase()} ${parts.year}`;
  }
  if (parts.month) {
    const mon = MONTHS[parts.month - 1];
    if (!mon) return `${q}${parts.year}`;
    return `${q}${mon.toUpperCase()} ${parts.year}`;
  }
  return `${q}${parts.year}`;
}
