import type { Person } from "../types";

export function displayName(person: Person): string {
  if (person.names.display) return person.names.display;
  const parts: string[] = [person.names.given];
  if (person.names.middle) parts.push(person.names.middle);
  if (person.names.nickname) parts.push(`"${person.names.nickname}"`);
  if (person.names.surname) parts.push(person.names.surname);
  if (person.names.suffix) parts.push(person.names.suffix);
  if (person.names.marriedSurnames?.length) {
    parts.push(person.names.marriedSurnames[person.names.marriedSurnames.length - 1]!);
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export function shortName(person: Person): string {
  if (person.names.display) return person.names.display;
  const surname =
    person.names.marriedSurnames?.[person.names.marriedSurnames.length - 1] ??
    person.names.surname;
  return [person.names.given, surname].filter(Boolean).join(" ");
}

export function initials(person: Person): string {
  const g = person.names.given.trim().charAt(0).toUpperCase();
  const s = (person.names.surname || person.names.marriedSurnames?.[0] || "").trim().charAt(0).toUpperCase();
  return `${g}${s}` || "?";
}

export function searchTokens(person: Person): string[] {
  const tokens = [
    person.names.given,
    person.names.middle,
    person.names.nickname,
    person.names.surname,
    person.names.suffix,
    person.names.display,
    ...(person.names.marriedSurnames ?? []),
  ].filter((t): t is string => Boolean(t && t.trim()));
  return tokens.map((t) => t.toLowerCase());
}
