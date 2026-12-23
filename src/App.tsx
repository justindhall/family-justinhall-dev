import { useCallback, useEffect, useState } from "react";
import { personById } from "./data";
import { useHashRoute } from "./hooks/useHashRoute";
import { useIsMobile } from "./hooks/useMediaQuery";
import { useToast } from "./hooks/useToast";
import { downloadGedcom } from "./lib/gedcomDownload";
import { BottomNav } from "./components/shell/BottomNav";
import { TopBar } from "./components/shell/TopBar";
import { SearchModal } from "./components/search/SearchModal";
import { PersonDrawer } from "./components/person-drawer/PersonDrawer";
import { TreeView } from "./components/tree/TreeView";
import { TimelineView } from "./components/timeline/TimelineView";
import { PlacesView } from "./components/places/PlacesView";
import { SummaryView } from "./components/summary/SummaryView";
import { QuestionsView } from "./components/questions/QuestionsView";
import type { ChartKind, DrawerTab, EventType, GenLimit, LineageId, ViewId } from "./types";
import "./styles/shell.css";
import "./styles/search.css";
import "./styles/tree.css";
import "./styles/drawer.css";
import "./styles/timeline.css";
import "./styles/views.css";

export function App() {
  const { route, setRouteState, closeDrawer } = useHashRoute();
  const mobile = useIsMobile();
  const { toast, showToast } = useToast();
  const [searchOpen, setSearchOpen] = useState(false);

  const chart: ChartKind = route.chart ?? (mobile ? "pedigree" : "fan");
  // Spec: selector default is "all"; 6/4 are camera framing only (handled in TreeView).
  const gens: GenLimit = route.gens ?? "all";
  const drawerTab: DrawerTab = route.drawerTab ?? "story";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Browser Back closes drawer first
  useEffect(() => {
    const onPop = () => {
      // hashchange handler already updates route
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const openPerson = useCallback(
    (id: string, tab: DrawerTab = "story") => {
      if (!personById.has(id)) return;
      setRouteState((prev) => ({
        ...prev,
        personId: id,
        drawerTab: tab,
      }));
    },
    [setRouteState],
  );

  const changeView = useCallback(
    (view: ViewId) => {
      setRouteState({
        view,
        personId: undefined,
        drawerTab: undefined,
        placeId: undefined,
        chapterId: undefined,
        questionId: undefined,
        chart: view === "tree" ? chart : undefined,
        gens: view === "tree" ? gens : undefined,
      });
    },
    [setRouteState, chart, gens],
  );

  const onExport = useCallback(async () => {
    const ok = await downloadGedcom();
    showToast(ok ? "Family tree downloaded" : "Couldn't download the file. Try again.");
  }, [showToast]);

  const viewClass =
    route.view === "tree"
      ? "is-tree"
      : route.view === "places"
        ? "is-map"
        : route.view === "summary"
          ? "is-summary"
          : "";

  return (
    <div className="app-shell">
      <TopBar
        onSearch={() => setSearchOpen(true)}
        onExport={onExport}
        showPrint={route.view === "summary"}
        onPrint={() => window.print()}
      />

      <main className={`view-root ${viewClass}`}>
        {route.view === "tree" ? (
          <TreeView
            chart={chart}
            gens={gens}
            focus={route.focus}
            highlightId={route.personId}
            onChartChange={(c) => setRouteState((prev) => ({ ...prev, view: "tree", chart: c }))}
            onGensChange={(g) => setRouteState((prev) => ({ ...prev, view: "tree", gens: g }))}
            onSelectPerson={(id) => openPerson(id)}
            onSelectQuestion={(id) =>
              setRouteState({ view: "questions", questionId: id, personId: undefined })
            }
          />
        ) : null}
        {route.view === "timeline" ? (
          <TimelineView
            lineageFilters={route.lineageFilters}
            eventTypes={route.eventTypes}
            onFiltersChange={(lineage, types) =>
              setRouteState((prev) => ({
                ...prev,
                view: "timeline",
                lineageFilters: lineage as LineageId[],
                eventTypes: types as EventType[],
              }))
            }
            onSelectPerson={(id) => openPerson(id)}
          />
        ) : null}
        {route.view === "places" ? (
          <PlacesView
            placeId={route.placeId}
            onSelectPlace={(id) => setRouteState((prev) => ({ ...prev, view: "places", placeId: id }))}
            onClosePlace={() => setRouteState((prev) => ({ ...prev, placeId: undefined }))}
            onSelectPerson={(id) => openPerson(id)}
          />
        ) : null}
        {route.view === "summary" ? (
          <SummaryView
            chapterId={route.chapterId}
            onSelectPerson={(id) => openPerson(id)}
            onOpenQuestions={() => changeView("questions")}
            onExport={onExport}
          />
        ) : null}
        {route.view === "questions" ? (
          <QuestionsView
            questionId={route.questionId}
            onSelectPerson={(id) => openPerson(id)}
            onSelectQuestion={(id) =>
              setRouteState((prev) => ({ ...prev, view: "questions", questionId: id }))
            }
          />
        ) : null}
      </main>

      {route.personId && personById.has(route.personId) ? (
        <PersonDrawer
          personId={route.personId}
          tab={drawerTab}
          onTabChange={(t) => setRouteState((prev) => ({ ...prev, drawerTab: t }))}
          onClose={closeDrawer}
          onSelectPerson={(id) => openPerson(id)}
          onShowInTree={(id) =>
            setRouteState({
              view: "tree",
              personId: route.personId,
              focus: id,
              chart,
              gens,
            })
          }
          onOpenQuestion={(id) =>
            setRouteState({ view: "questions", questionId: id, personId: undefined })
          }
        />
      ) : null}

      <BottomNav active={route.view} onChange={changeView} />

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectPerson={(id) => {
          openPerson(id);
          setRouteState((prev) => ({ ...prev, view: "tree", focus: id }));
        }}
        onSelectPlace={(id) => setRouteState({ view: "places", placeId: id })}
      />

      {toast ? (
        <div className="toast no-print" role="status" aria-live="polite">
          {toast.includes("downloaded") ? "✓ " : ""}
          {toast}
        </div>
      ) : null}
    </div>
  );
}
