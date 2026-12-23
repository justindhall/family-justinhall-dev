import type {
  ChartKind,
  DrawerTab,
  EventType,
  GenLimit,
  LineageId,
  RouteState,
  ViewId,
} from "../types";

const VIEWS = new Set<ViewId>(["tree", "timeline", "places", "summary", "questions"]);
const TABS = new Set<DrawerTab>(["story", "family", "sources", "notes"]);

function parseQuery(qs: string): URLSearchParams {
  return new URLSearchParams(qs.startsWith("?") ? qs.slice(1) : qs);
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
      questionId: q.get("question") ?? undefined,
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

  if (head === "questions") {
    return {
      ...base,
      view: "questions",
      questionId: segments[1],
      personId: q.get("person") ?? undefined,
    };
  }

  if (VIEWS.has(head as ViewId)) {
    return { ...base, view: head as ViewId };
  }

  return base;
}

function appendSharedQuery(q: URLSearchParams, state: RouteState): void {
  if (state.chart && state.chart !== "fan") q.set("chart", state.chart);
  if (state.gens && state.gens !== "all") q.set("gens", String(state.gens));
  if (state.focus) q.set("focus", state.focus);
  if (state.lineageFilters?.length) q.set("lineage", state.lineageFilters.join(","));
  if (state.eventTypes?.length) q.set("type", state.eventTypes.join(","));
}

export function buildHash(state: RouteState): string {
  const q = new URLSearchParams();

  let path = "/";
  if (state.personId) {
    // Drawer overlays the current view — preserve view + tree/place context in the query.
    path = `/person/${state.personId}`;
    if (state.drawerTab && state.drawerTab !== "story") path += `/${state.drawerTab}`;
    if (state.view !== "tree") q.set("view", state.view);
    appendSharedQuery(q, state);
    if (state.placeId) q.set("place", state.placeId);
    if (state.chapterId) q.set("chapter", state.chapterId);
    if (state.questionId) q.set("question", state.questionId);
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
  } else if (state.view === "questions") {
    path = state.questionId ? `/questions/${state.questionId}` : "/questions";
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
