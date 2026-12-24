import type {
  ChartKind,
  DocumentLayout,
  DocumentRouteFilters,
  DocumentSort,
  DrawerTab,
  EventType,
  GenLimit,
  LineageId,
  RouteState,
  ViewId,
} from "../types";

const VIEWS = new Set<ViewId>(["tree", "timeline", "places", "documents", "summary"]);
const TABS = new Set<DrawerTab>(["story", "family", "sources", "notes"]);
const SORTS = new Set<DocumentSort>(["relevance", "date-asc", "date-desc", "title"]);
const LAYOUTS = new Set<DocumentLayout>(["grid", "list"]);

function parseQuery(qs: string): URLSearchParams {
  return new URLSearchParams(qs.startsWith("?") ? qs.slice(1) : qs);
}

function splitList(value: string | null): string[] | undefined {
  if (!value) return undefined;
  const parts = value.split(",").map((s) => s.trim()).filter(Boolean);
  return parts.length ? parts : undefined;
}

function parseSharedQuery(q: URLSearchParams): Partial<RouteState> {
  const chart = q.get("chart");
  const gens = q.get("gens");
  const focus = q.get("focus") ?? undefined;
  const lineage = q.get("lineage");
  const type = q.get("type");
  return {
    chart: chart === "pedigree" || chart === "fan" ? (chart as ChartKind) : undefined,
    gens:
      gens === "4" || gens === "6" || gens === "all"
        ? gens === "all"
          ? "all"
          : (Number(gens) as GenLimit)
        : undefined,
    focus,
    lineageFilters: lineage
      ? (lineage
          .split(",")
          .filter((l) => ["hall", "hatfield", "chaney", "sparks"].includes(l)) as LineageId[])
      : undefined,
    eventTypes: type ? (type.split(",").filter(Boolean) as EventType[]) : undefined,
  };
}

export function parseDocumentFilters(q: URLSearchParams): DocumentRouteFilters {
  const sort = q.get("sort");
  const layout = q.get("layout");
  return {
    q: q.get("q") ?? undefined,
    type: splitList(q.get("type")),
    surname: splitList(q.get("surname")),
    year: q.get("year") ?? undefined,
    place: splitList(q.get("place")),
    person: splitList(q.get("person")),
    provenance: splitList(q.get("provenance")),
    transcript: q.get("transcript") === "1" ? true : undefined,
    image: q.get("image") === "1" ? true : undefined,
    sort: sort && SORTS.has(sort as DocumentSort) ? (sort as DocumentSort) : undefined,
    layout: layout && LAYOUTS.has(layout as DocumentLayout) ? (layout as DocumentLayout) : undefined,
    line: splitList(q.get("line")),
  };
}

export function parseHash(hash: string): RouteState {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  const [pathPart, queryPart = ""] = raw.split("?");
  const path = (pathPart || "/").replace(/\/+$/, "") || "/";
  const segments = path.split("/").filter(Boolean);
  const q = parseQuery(queryPart);
  const shared = parseSharedQuery(q);

  const base: RouteState = {
    view: "tree",
    ...shared,
  };

  if (segments.length === 0) return base;

  const head = segments[0]!;

  if (head === "person" && segments[1]) {
    const tab = segments[2];
    const viewParam = q.get("view");
    const view =
      viewParam && VIEWS.has(viewParam as ViewId) ? (viewParam as ViewId) : "tree";
    return {
      ...base,
      view,
      personId: segments[1],
      drawerTab: tab && TABS.has(tab as DrawerTab) ? (tab as DrawerTab) : "story",
      placeId: q.get("place") ?? undefined,
      chapterId: q.get("chapter") ?? undefined,
      docs: view === "documents" ? parseDocumentFilters(q) : undefined,
    };
  }

  if (head === "tree") {
    return { ...base, view: "tree" };
  }

  if (head === "timeline") {
    return { ...base, view: "timeline", personId: q.get("person") ?? undefined };
  }

  if (head === "places") {
    return { ...base, view: "places", placeId: segments[1], personId: q.get("person") ?? undefined };
  }

  if (head === "summary") {
    return {
      ...base,
      view: "summary",
      chapterId: segments[1],
      personId: q.get("person") ?? undefined,
    };
  }

  if (head === "documents") {
    const docs = parseDocumentFilters(q);
    const page = Number(q.get("page"));
    const from = q.get("from") ?? undefined;
    const personFrom = from?.startsWith("person:") ? from.slice("person:".length) : undefined;
    return {
      ...base,
      view: "documents",
      documentId: segments[1],
      documentPage: Number.isInteger(page) && page > 0 ? page : undefined,
      documentFrom: from,
      docs,
      personId: personFrom,
      drawerTab: personFrom ? "sources" : undefined,
    };
  }

  if (VIEWS.has(head as ViewId)) {
    return { ...base, view: head as ViewId };
  }

  return base;
}

function appendSharedQuery(q: URLSearchParams, state: RouteState): void {
  if (state.chart) q.set("chart", state.chart);
  if (state.gens) q.set("gens", String(state.gens));
  if (state.focus) q.set("focus", state.focus);
  if (state.lineageFilters?.length) q.set("lineage", state.lineageFilters.join(","));
  if (state.eventTypes?.length) q.set("type", state.eventTypes.join(","));
}

function appendDocumentQuery(q: URLSearchParams, docs?: DocumentRouteFilters): void {
  if (!docs) return;
  if (docs.q) q.set("q", docs.q);
  if (docs.type?.length) q.set("type", docs.type.join(","));
  if (docs.surname?.length) q.set("surname", docs.surname.join(","));
  if (docs.year) q.set("year", docs.year);
  if (docs.place?.length) q.set("place", docs.place.join(","));
  if (docs.person?.length) q.set("person", docs.person.join(","));
  if (docs.provenance?.length) q.set("provenance", docs.provenance.join(","));
  if (docs.transcript) q.set("transcript", "1");
  if (docs.image) q.set("image", "1");
  if (docs.sort) q.set("sort", docs.sort);
  if (docs.layout && docs.layout !== "grid") q.set("layout", docs.layout);
  if (docs.line?.length) q.set("line", docs.line.join(","));
}

export function buildHash(state: RouteState): string {
  const q = new URLSearchParams();

  let path = "/";
  if (state.documentId) {
    path = `/documents/${state.documentId}`;
    appendDocumentQuery(q, state.docs);
    if (state.documentPage && state.documentPage > 1) q.set("page", String(state.documentPage));
    if (state.documentFrom) q.set("from", state.documentFrom);
  } else if (state.personId) {
    path = `/person/${state.personId}`;
    if (state.drawerTab && state.drawerTab !== "story") path += `/${state.drawerTab}`;
    if (state.view !== "tree") q.set("view", state.view);
    appendSharedQuery(q, state);
    if (state.placeId) q.set("place", state.placeId);
    if (state.chapterId) q.set("chapter", state.chapterId);
    if (state.view === "documents") appendDocumentQuery(q, state.docs);
  } else if (state.view === "tree") {
    appendSharedQuery(q, state);
    path = q.toString() ? "/tree" : "/";
  } else if (state.view === "timeline") {
    appendSharedQuery(q, state);
    path = "/timeline";
  } else if (state.view === "places") {
    path = state.placeId ? `/places/${state.placeId}` : "/places";
  } else if (state.view === "summary") {
    path = state.chapterId ? `/summary/${state.chapterId}` : "/summary";
  } else if (state.view === "documents") {
    path = "/documents";
    appendDocumentQuery(q, state.docs);
  }

  const qs = q.toString();
  return `#${path}${qs ? `?${qs}` : ""}`;
}

export function navigate(state: RouteState, replace = false): void {
  const next = buildHash(state);
  if (replace) {
    const url = `${window.location.pathname}${window.location.search}${next}`;
    window.history.replaceState(null, "", url);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else if (window.location.hash !== next) {
    window.location.hash = next;
  }
}

export function documentsHash(filters?: DocumentRouteFilters): string {
  return buildHash({ view: "documents", docs: filters });
}

export function documentReaderHash(
  id: string,
  opts?: { page?: number; from?: string; docs?: DocumentRouteFilters },
): string {
  return buildHash({
    view: "documents",
    documentId: id,
    documentPage: opts?.page,
    documentFrom: opts?.from,
    docs: opts?.docs,
  });
}
