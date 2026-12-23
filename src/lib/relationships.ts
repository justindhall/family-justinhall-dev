import { personById, unions, meta, openQuestions } from "../data";
import type { Confidence, Person, Union } from "../types";
import { displayName } from "./names";

export type Side = "paternal" | "maternal" | "root";

export interface AncestorNode {
  person: Person;
  generation: number;
  side: Side;
  /** Path of person ids from root to this ancestor (inclusive). */
  path: string[];
  /** Slot index within generation for fan positioning. */
  slot: number;
  slotsInGen: number;
  isFatherSlot: boolean;
}

/** Walk parents upward; father/male parent first when sex known. */
export function orderedParents(person: Person): (Person | undefined)[] {
  const ids = person.parentIds ?? [];
  if (ids.length === 0) return [];
  const parents = ids.map((id) => personById.get(id)).filter(Boolean) as Person[];
  parents.sort((a, b) => {
    const rank = (p: Person) => (p.sex === "male" ? 0 : p.sex === "female" ? 1 : 2);
    return rank(a) - rank(b);
  });
  return parents;
}

/**
 * Build ancestor fan nodes from root.
 * Generation 1: paternal left (slot 0), maternal right (slot 1).
 * Deeper gens: each person has father in even slot, mother in odd (relative).
 */
export function buildAncestorTree(rootId: string = meta.rootPersonId): AncestorNode[] {
  const root = personById.get(rootId);
  if (!root) return [];
  const nodes: AncestorNode[] = [
    {
      person: root,
      generation: 0,
      side: "root",
      path: [root.id],
      slot: 0,
      slotsInGen: 1,
      isFatherSlot: true,
    },
  ];

  type Q = { id: string; generation: number; side: Side; path: string[]; slot: number; slots: number };
  const queue: Q[] = [{ id: root.id, generation: 0, side: "root", path: [root.id], slot: 0, slots: 1 }];

  while (queue.length) {
    const cur = queue.shift()!;
    const person = personById.get(cur.id);
    if (!person) continue;
    const parents = orderedParents(person);
    const nextGen = cur.generation + 1;
    const nextSlots = Math.pow(2, nextGen);

    // For root's children (gen 1): left = paternal, right = maternal
    // For deeper: father takes 2*slot, mother takes 2*slot+1 within that half
    for (let i = 0; i < 2; i++) {
      const parent = parents[i];
      const childSlot = cur.slot;
      const parentSlot = cur.generation === 0 ? i : childSlot * 2 + i;
      const side: Side =
        cur.generation === 0
          ? i === 0
            ? "paternal"
            : "maternal"
          : cur.side === "root"
            ? i === 0
              ? "paternal"
              : "maternal"
            : cur.side;

      if (parent) {
        const path = [...cur.path, parent.id];
        nodes.push({
          person: parent,
          generation: nextGen,
          side,
          path,
          slot: parentSlot,
          slotsInGen: nextSlots,
          isFatherSlot: i === 0,
        });
        queue.push({
          id: parent.id,
          generation: nextGen,
          side,
          path,
          slot: parentSlot,
          slots: nextSlots,
        });
      }
    }
  }

  return nodes;
}

export function maxAncestorGeneration(nodes: AncestorNode[]): number {
  return nodes.reduce((m, n) => Math.max(m, n.generation), 0);
}

/** Relationship label from root to person via ancestor path. */
export function relationshipToRoot(personId: string, rootId: string = meta.rootPersonId): string {
  if (personId === rootId) return "Root of this tree";
  const nodes = buildAncestorTree(rootId);
  const node = nodes.find((n) => n.person.id === personId);
  if (node) return ancestorLabel(node.generation, node.side, node.person.sex);

  // Collateral / spouse via unions
  const root = personById.get(rootId);
  if (!root) return "Relative";

  // Spouse of root
  for (const u of unions) {
    if (u.partnerIds.includes(rootId) && u.partnerIds.includes(personId)) {
      const p = personById.get(personId);
      return p?.sex === "female" ? "Wife" : p?.sex === "male" ? "Husband" : "Spouse";
    }
  }

  // Child of root
  for (const u of unions) {
    if (u.partnerIds.includes(rootId) && (u.children ?? []).some((c) => c.personId === personId)) {
      const p = personById.get(personId);
      return p?.sex === "female" ? "Daughter" : p?.sex === "male" ? "Son" : "Child";
    }
  }

  // Sibling of an ancestor — find nearest ancestor connection
  const person = personById.get(personId);
  if (!person) return "Relative";

  // Check if sibling of someone on the tree
  for (const n of nodes) {
    if (areFullOrHalfSiblings(n.person.id, personId)) {
      const base = ancestorLabel(n.generation, n.side, person.sex);
      if (n.generation === 0) {
        return person.sex === "female" ? "Sister" : person.sex === "male" ? "Brother" : "Sibling";
      }
      // Uncle/aunt etc.
      if (n.generation === 1) {
        return person.sex === "female"
          ? n.side === "paternal"
            ? "Paternal aunt"
            : "Maternal aunt"
          : n.side === "paternal"
            ? "Paternal uncle"
            : "Maternal uncle";
      }
      if (n.generation === 2) {
        return person.sex === "female"
          ? `${sideAdj(n.side)} great-aunt`
          : `${sideAdj(n.side)} great-uncle`;
      }
      return `${base.replace(/father|mother|grandfather|grandmother|parent/, person.sex === "female" ? "aunt" : "uncle")}`;
    }
  }

  // Spouse of ancestor
  for (const n of nodes) {
    for (const u of unions) {
      if (u.partnerIds.includes(n.person.id) && u.partnerIds.includes(personId) && n.person.id !== personId) {
        if (n.generation === 1) {
          return person.sex === "female"
            ? n.side === "paternal"
              ? "Paternal stepmother"
              : "Maternal stepmother"
            : n.side === "paternal"
              ? "Paternal stepfather"
              : "Maternal stepfather";
        }
        return `Spouse of ${displayName(n.person)}`;
      }
    }
  }

  return "Relative";
}

function sideAdj(side: Side): string {
  if (side === "paternal") return "Paternal";
  if (side === "maternal") return "Maternal";
  return "";
}

function ancestorLabel(generation: number, side: Side, sex?: Person["sex"]): string {
  const sideWord = side === "paternal" ? "Paternal" : side === "maternal" ? "Maternal" : "";
  const male = sex !== "female";
  if (generation === 1) {
    if (sex === "female") return sideWord ? `${sideWord} mother` : "Mother";
    if (sex === "male") return sideWord ? `${sideWord} father` : "Father";
    return sideWord ? `${sideWord} parent` : "Parent";
  }
  if (generation === 2) {
    return male
      ? sideWord
        ? `${sideWord} grandfather`
        : "Grandfather"
      : sideWord
        ? `${sideWord} grandmother`
        : "Grandmother";
  }
  const greats = generation - 2;
  const greatPrefix = Array(greats).fill("great-").join("");
  const noun = male ? "grandfather" : "grandmother";
  return sideWord ? `${sideWord} ${greatPrefix}${noun}` : `${capitalize(greatPrefix)}${noun}`;
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function parentSet(id: string): Set<string> {
  return new Set(personById.get(id)?.parentIds ?? []);
}

export function areFullOrHalfSiblings(a: string, b: string): boolean {
  if (a === b) return false;
  const pa = parentSet(a);
  const pb = parentSet(b);
  if (pa.size === 0 || pb.size === 0) return false;
  for (const p of pa) if (pb.has(p)) return true;
  return false;
}

export function sharedParentCount(a: string, b: string): number {
  const pa = parentSet(a);
  const pb = parentSet(b);
  let n = 0;
  for (const p of pa) if (pb.has(p)) n++;
  return n;
}

export interface FamilyRow {
  person?: Person;
  label: string;
  confidence?: Confidence;
  twinOf?: string;
  unknownQuestionId?: string;
}

export interface FamilyGroups {
  parents: FamilyRow[];
  spouses: FamilyRow[];
  children: FamilyRow[];
  siblings: FamilyRow[];
  halfSiblings: FamilyRow[];
  stepSiblings: FamilyRow[];
}

function twinPartnerId(person: Person): string | undefined {
  for (const n of person.notes ?? []) {
    const m = n.text.match(/[Tt]win (?:brother|sister) of ([^.]+)/);
    if (!m) continue;
    const name = m[1]!.trim();
    // Find by display-ish match among siblings
    for (const u of unions) {
      const kids = u.children ?? [];
      if (!kids.some((c) => c.personId === person.id)) continue;
      for (const c of kids) {
        if (c.personId === person.id) continue;
        const sib = personById.get(c.personId);
        if (!sib) continue;
        const dn = displayName(sib);
        if (dn.includes(name.split(",")[0]!.trim().split(" ").slice(0, 2).join(" ")) || name.includes(sib.names.given)) {
          return sib.id;
        }
      }
    }
    // Fallback: search all people by given+surname fragment
    for (const p of personById.values()) {
      if (p.id === person.id) continue;
      if (displayName(p).startsWith(name.split(",")[0]!.trim()) || name.includes(`${p.names.given} ${p.names.surname}`)) {
        return p.id;
      }
    }
  }
  return undefined;
}

export function getFamilyGroups(personId: string): FamilyGroups {
  const person = personById.get(personId);
  const empty: FamilyGroups = {
    parents: [],
    spouses: [],
    children: [],
    siblings: [],
    halfSiblings: [],
    stepSiblings: [],
  };
  if (!person) return empty;

  const parents: FamilyRow[] = [];
  const parentIds = person.parentIds ?? [];
  const ordered = orderedParents(person);
  for (let i = 0; i < 2; i++) {
    const p = ordered[i];
    if (p) {
      parents.push({
        person: p,
        label: p.sex === "female" ? "Mother" : p.sex === "male" ? "Father" : "Parent",
        confidence: person.linkConfidence,
      });
    } else if (parentIds.length < 2 || i < Math.max(2, parentIds.length)) {
      // Unknown parent slot when we expect two parents or have open question
      const q = openQuestions.find(
        (oq) =>
          oq.personIds.includes(personId) &&
          (oq.status === "open" || oq.status === "partly-answered") &&
          /mother|father|parent|wife|maiden/i.test(oq.question),
      );
      if (parentIds.length === 1 && i === 1) {
        parents.push({
          label: "Unknown",
          unknownQuestionId: q?.id,
        });
      } else if (parentIds.length === 0 && i === 0) {
        parents.push({
          label: "Unknown",
          unknownQuestionId: q?.id,
        });
      }
    }
  }
  // If exactly one parent known and we didn't add unknown yet
  if (parentIds.length === 1 && parents.length === 1) {
    const q = openQuestions.find(
      (oq) =>
        oq.personIds.includes(personId) &&
        (oq.status === "open" || oq.status === "partly-answered"),
    );
    parents.push({ label: "Unknown", unknownQuestionId: q?.id });
  }

  const spouses: FamilyRow[] = [];
  const personUnions = unions
    .filter((u) => u.partnerIds.includes(personId))
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  personUnions.forEach((u, idx) => {
    const otherId = u.partnerIds.find((id) => id !== personId);
    const other = otherId ? personById.get(otherId) : undefined;
    const ord =
      personUnions.length > 1
        ? idx === 0
          ? "First marriage"
          : idx === 1
            ? "Second marriage"
            : `Marriage ${idx + 1}`
        : "Spouse";
    spouses.push({
      person: other,
      label: other ? ord : "Unknown spouse",
      confidence: u.confidence,
    });
  });

  const children: FamilyRow[] = [];
  for (const u of personUnions) {
    for (const ch of u.children ?? []) {
      const child = personById.get(ch.personId);
      if (!child) continue;
      children.push({
        person: child,
        label: child.sex === "female" ? "Daughter" : child.sex === "male" ? "Son" : "Child",
        confidence: ch.confidence,
        twinOf: twinPartnerId(child),
      });
    }
  }

  const siblings: FamilyRow[] = [];
  const halfSiblings: FamilyRow[] = [];
  const stepSiblings: FamilyRow[] = [];
  const myParents = parentSet(personId);

  if (myParents.size > 0) {
    const seen = new Set<string>([personId]);
    for (const u of unions) {
      const partners = new Set(u.partnerIds);
      const share = [...myParents].filter((p) => partners.has(p));
      if (share.length === 0) continue;
      for (const ch of u.children ?? []) {
        if (seen.has(ch.personId)) continue;
        seen.add(ch.personId);
        const sib = personById.get(ch.personId);
        if (!sib) continue;
        const shared = sharedParentCount(personId, ch.personId);
        const twin = twinPartnerId(person);
        const twinLabel =
          twin === ch.personId
            ? sib.sex === "female"
              ? "Twin sister"
              : "Twin brother"
            : undefined;
        const row: FamilyRow = {
          person: sib,
          label:
            twinLabel ??
            (sib.sex === "female" ? "Sister" : sib.sex === "male" ? "Brother" : "Sibling"),
          confidence: ch.confidence,
          twinOf: twin === ch.personId ? twin : twinPartnerId(sib) === personId ? sib.id : undefined,
        };
        if (shared >= 2) siblings.push(row);
        else if (shared === 1) {
          halfSiblings.push({ ...row, label: `Half-${row.label.toLowerCase()}` });
        }
      }
    }

    // Step-siblings: unions of a parent with someone who is not the other parent
    for (const parentId of myParents) {
      for (const u of unions) {
        if (!u.partnerIds.includes(parentId)) continue;
        const otherParents = u.partnerIds.filter((id) => id !== parentId);
        if (otherParents.some((id) => myParents.has(id))) continue;
        for (const ch of u.children ?? []) {
          if (seen.has(ch.personId)) continue;
          seen.add(ch.personId);
          const sib = personById.get(ch.personId);
          if (!sib) continue;
          stepSiblings.push({
            person: sib,
            label: sib.sex === "female" ? "Step-sister" : sib.sex === "male" ? "Step-brother" : "Step-sibling",
            confidence: ch.confidence,
          });
        }
      }
    }
  }

  // Fix twin labels on both sides
  for (const group of [siblings, halfSiblings, children]) {
    for (const row of group) {
      if (!row.person) continue;
      const t = twinPartnerId(row.person);
      if (t === personId || (person.notes ?? []).some((n) => n.text.toLowerCase().includes("twin") && n.text.includes(row.person!.names.given))) {
        row.twinOf = row.person.id;
        row.label = row.person.sex === "female" ? "Twin sister" : "Twin brother";
      }
      if ((row.person.notes ?? []).some((n) => /twin/i.test(n.text) && n.text.includes(person.names.given))) {
        row.twinOf = row.person.id;
        row.label = row.person.sex === "female" ? "Twin sister" : "Twin brother";
      }
    }
  }

  return { parents, spouses, children, siblings, halfSiblings, stepSiblings };
}

/** Unknown parent slots for tree: returns question id if any. */
export function unknownParentQuestion(childId: string): string | undefined {
  return openQuestions.find(
    (q) =>
      q.personIds.includes(childId) &&
      (q.status === "open" || q.status === "partly-answered") &&
      (/mother|father|parent|maiden|wife of/i.test(q.question) || q.id.includes("mother") || q.id.includes("father")),
  )?.id;
}

export function nearestAncestorOnTree(
  personId: string,
  rootId: string = meta.rootPersonId,
): string {
  const nodes = buildAncestorTree(rootId);
  if (nodes.some((n) => n.person.id === personId)) return personId;
  const person = personById.get(personId);
  if (!person) return rootId;
  // Walk parents until we hit an ancestor
  const queue = [...(person.parentIds ?? [])];
  const seen = new Set<string>();
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    if (nodes.some((n) => n.person.id === id)) return id;
    const p = personById.get(id);
    if (p?.parentIds) queue.push(...p.parentIds);
  }
  // Spouse of ancestor?
  for (const u of unions) {
    if (!u.partnerIds.includes(personId)) continue;
    for (const pid of u.partnerIds) {
      if (pid !== personId && nodes.some((n) => n.person.id === pid)) return pid;
    }
  }
  return rootId;
}

export function pathToRoot(personId: string, rootId: string = meta.rootPersonId): string[] {
  const nodes = buildAncestorTree(rootId);
  const node = nodes.find((n) => n.person.id === personId);
  return node?.path ?? [rootId];
}

export function unionsForPerson(personId: string): Union[] {
  return unions.filter((u) => u.partnerIds.includes(personId));
}
