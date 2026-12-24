import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { personById } from "./data";
import { useDocumentsMeta } from "./hooks/useDocuments";
import { useHashRoute } from "./hooks/useHashRoute";
import { useIsMobile } from "./hooks/useMediaQuery";
import { useToast } from "./hooks/useToast";
import { downloadGedcom } from "./lib/gedcomDownload";
import { displayName } from "./lib/names";
import { nearestAncestorOnTree } from "./lib/relationships";
import { BottomNav } from "./components/shell/BottomNav";
import { TopBar } from "./components/shell/TopBar";
import { SearchModal } from "./components/search/SearchModal";
import { PersonDrawer } from "./components/person-drawer/PersonDrawer";
import { TreeView } from "./components/tree/TreeView";
import { TimelineView } from "./components/timeline/TimelineView";
import { PlacesView } from "./components/places/PlacesView";
import { SummaryView } from "./components/summary/SummaryView";
import type { ChartKind, DocumentRouteFilters, DrawerTab, EventType, GenLimit, LineageId, RouteState, ViewId } from "./types";
import "./styles/shell.css";
import "./styles/search.css";
import "./styles/tree.css";
import "./styles/drawer.css";
import "./styles/timeline.css";
import "./styles/views.css";
import "./styles/documents.css";
import "./styles/print.css";

const DocumentsView = lazy(() => import("./components/documents/DocumentsView").then((m) => ({ default: m.DocumentsView })));
const DocumentReader = lazy(() => import("./components/documents/DocumentReader").then((m) => ({ default: m.DocumentReader })));

const VIEW_TITLES: Record<ViewId, string> = {
  tree: "Tree · Hall Family Tree",
  timeline: "Timeline · Hall Family Tree",
  places: "Places · Hall Family Tree",
  documents: "Documents · Hall Family Tree",
  summary: "Stories · Hall Family Tree",
};

export function App() {
  const { route, setRouteState, closeDrawer } = useHashRoute();
  const mobile = useIsMobile();
  const { toast, showToast } = useToast();
  const [searchOpen, setSearchOpen] = useState(false);
  const readerReturnRef = useRef<{ route: RouteState; scroll: number } | null>(null);
  const readerOpen = Boolean(route.documentId);
  const { docs, byId } = useDocumentsMeta(readerOpen || route.view === "documents");

  const chart: ChartKind = route.chart ?? (mobile ? "pedigree" : "fan");
  const gens: GenLimit = route.gens ?? (mobile ? 4 : "all");
  const drawerTab: DrawerTab = route.drawerTab ?? "story";
  const personOpen = Boolean(route.personId && personById.has(route.personId) && !readerOpen);
  const placeOpen = Boolean(route.view === "places" && route.placeId);
  const currentDoc = route.documentId ? byId.get(route.documentId) : undefined;
  const missingDoc = Boolean(route.documentId && docs && !currentDoc);

  useEffect(() => {
    document.title = VIEW_TITLES[route.view];
  }, [route.view]);

  useEffect(() => {
    if (!missingDoc) return;
    setRouteState((prev) => ({ ...prev, documentId: undefined, documentFrom: undefined, documentPage: undefined }), true);
  }, [missingDoc, setRouteState]);

  const closeReader = useCallback(() => {
    const ret = readerReturnRef.current;
    readerReturnRef.current = null;
    if (ret) {
      setRouteState(() => ({
        ...ret.route,
        documentId: undefined,
        documentFrom: undefined,
        documentPage: undefined,
      }));
      window.requestAnimationFrame(() => window.scrollTo(0, ret.scroll));
      return;
    }
    const from = route.documentFrom;
    if (from?.startsWith("person:")) {
      const id = from.slice("person:".length);
      setRouteState({
        view: "tree",
        personId: id,
        drawerTab: "sources",
        documentId: undefined,
        documentFrom: undefined,
        documentPage: undefined,
      });
      return;
    }
    if (from?.startsWith("event:")) {
      setRouteState({ view: "timeline", documentId: undefined, documentFrom: undefined, documentPage: undefined });
      return;
    }
    if (from?.startsWith("place:")) {
      setRouteState({
        view: "places",
        placeId: from.slice("place:".length),
        documentId: undefined,
        documentFrom: undefined,
        documentPage: undefined,
      });
      return;
    }
    if (from === "summary") {
      setRouteState({ view: "summary", documentId: undefined, documentFrom: undefined, documentPage: undefined });
      return;
    }
    setRouteState({ view: "documents", docs: route.docs, documentId: undefined, documentFrom: undefined, documentPage: undefined });
  }, [route.documentFrom, route.docs, setRouteState]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key !== "Escape") return;
      if (searchOpen) {
        e.preventDefault();
        setSearchOpen(false);
        return;
      }
      if (readerOpen) {
        e.preventDefault();
        closeReader();
        return;
      }
      if (placeOpen) {
        e.preventDefault();
        setRouteState((prev) => ({ ...prev, placeId: undefined }), true);
        return;
      }
      if (personOpen) {
        e.preventDefault();
        closeDrawer();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchOpen, placeOpen, personOpen, readerOpen, closeDrawer, closeReader, setRouteState]);

  const openPerson = useCallback(
    (id: string, tab: DrawerTab = "story") => {
      if (!personById.has(id)) return;
      setRouteState((prev) => ({
        ...prev,
        documentId: undefined,
        documentFrom: undefined,
        personId: id,
        drawerTab: tab,
        chart: prev.view === "tree" || prev.chart ? (prev.chart ?? chart) : prev.chart,
        gens: prev.view === "tree" || prev.gens ? (prev.gens ?? gens) : prev.gens,
      }));
    },
    [setRouteState, chart, gens],
  );

  const changeView = useCallback(
    (view: ViewId) => {
      setRouteState({
        view,
        personId: undefined,
        drawerTab: undefined,
        placeId: undefined,
        chapterId: undefined,
        documentId: undefined,
        documentFrom: undefined,
        chart: view === "tree" ? chart : undefined,
        gens: view === "tree" ? gens : undefined,
      });
    },
    [setRouteState, chart, gens],
  );

  const openDocument = useCallback(
    (id: string, from?: string) => {
      setRouteState((prev) => {
        if (!prev.documentId) {
          readerReturnRef.current = { route: prev, scroll: window.scrollY };
        }
        return {
          ...prev,
          view: "documents",
          documentId: id,
          documentFrom: from ?? (prev.view === "documents" ? "documents" : prev.documentFrom),
          documentPage: 1,
          docs: prev.docs,
        };
      });
    },
    [setRouteState],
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
          : route.view === "documents"
            ? "is-documents"
            : "";

  const shellClass = [
    "app-shell",
    personOpen ? "has-person-drawer" : "",
    placeOpen ? "has-place-drawer" : "",
    readerOpen ? "has-document-reader" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const neighborIds = docs?.map((d) => d.id) ?? [];
  const neighborIndex = route.documentId ? neighborIds.indexOf(route.documentId) : -1;

  return (
    <div className={shellClass}>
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
            drawerOpen={personOpen}
            onChartChange={(c) => setRouteState((prev) => ({ ...prev, view: "tree", chart: c, gens }))}
            onGensChange={(g) => setRouteState((prev) => ({ ...prev, view: "tree", gens: g, chart }))}
            onSelectPerson={(id) => openPerson(id)}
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
            onOpenDocument={(id, eventId) => openDocument(id, `event:${eventId}`)}
          />
        ) : null}
        {route.view === "places" ? (
          <PlacesView
            placeId={route.placeId}
            onSelectPlace={(id) => setRouteState((prev) => ({ ...prev, view: "places", placeId: id }))}
            onClosePlace={() => setRouteState((prev) => ({ ...prev, placeId: undefined }), true)}
            onSelectPerson={(id) => openPerson(id)}
            onOpenDocument={(id, placeId) => openDocument(id, `place:${placeId}`)}
            onSeeAllDocuments={(placeId) =>
              setRouteState({
                view: "documents",
                docs: { place: [placeId] },
                placeId: undefined,
                personId: undefined,
                drawerTab: undefined,
                documentId: undefined,
                documentFrom: undefined,
                documentPage: undefined,
              })
            }
          />
        ) : null}
        {route.view === "documents" ? (
          <Suspense fallback={<p className="documents-subtitle">Loading documents…</p>}>
            <DocumentsView
              filters={route.docs ?? {}}
              missingId={missingDoc ? route.documentId : undefined}
              onFiltersChange={(docs: DocumentRouteFilters) =>
                setRouteState((prev) => ({ ...prev, view: "documents", docs, documentId: prev.documentId }))
              }
              onOpenDocument={(id) => openDocument(id, "documents")}
            />
          </Suspense>
        ) : null}
        {route.view === "summary" ? (
          <SummaryView
            chapterId={route.chapterId}
            onSelectPerson={(id) => openPerson(id)}
            onExport={onExport}
            onOpenDocument={(id) => openDocument(id, "summary")}
          />
        ) : null}
      </main>

      {personOpen ? (
        <PersonDrawer
          personId={route.personId!}
          tab={drawerTab}
          onTabChange={(t) => setRouteState((prev) => ({ ...prev, drawerTab: t }), true)}
          onClose={closeDrawer}
          onSelectPerson={(id) => openPerson(id)}
          onOpenDocument={(id) => openDocument(id, `person:${route.personId}`)}
          onSeeAllDocuments={() =>
            setRouteState({
              view: "documents",
              docs: { person: [route.personId!] },
              personId: undefined,
              drawerTab: undefined,
              documentId: undefined,
              documentFrom: undefined,
              documentPage: undefined,
            })
          }
          onShowInTree={(id) => {
            const person = personById.get(id);
            const onTree = nearestAncestorOnTree(id) === id;
            const focusId = onTree ? id : nearestAncestorOnTree(id);
            if (!onTree && person) {
              const ancestor = personById.get(focusId);
              showToast(
                ancestor
                  ? `Centered on ${displayName(ancestor)}`
                  : "Centered on the nearest ancestor on this chart",
              );
            }
            setRouteState(
              {
                view: "tree",
                personId: undefined,
                drawerTab: undefined,
                focus: focusId,
                chart,
                gens,
              },
              true,
            );
          }}
          onCopyLink={(ok = true) => showToast(ok ? "Link copied" : "Couldn't copy the link")}
        />
      ) : null}

      {readerOpen && currentDoc ? (
        <Suspense fallback={null}>
          <DocumentReader
            doc={currentDoc}
            page={route.documentPage ?? 1}
            neighbors={{
              prev: neighborIndex > 0 ? byId.get(neighborIds[neighborIndex - 1]!) : undefined,
              next: neighborIndex >= 0 && neighborIndex < neighborIds.length - 1 ? byId.get(neighborIds[neighborIndex + 1]!) : undefined,
            }}
            onPage={(n) => setRouteState((prev) => ({ ...prev, documentPage: n }), true)}
            onClose={closeReader}
            onPrev={
              neighborIndex > 0
                ? () => openDocument(neighborIds[neighborIndex - 1]!, route.documentFrom)
                : undefined
            }
            onNext={
              neighborIndex >= 0 && neighborIndex < neighborIds.length - 1
                ? () => openDocument(neighborIds[neighborIndex + 1]!, route.documentFrom)
                : undefined
            }
            onSelectPerson={(id) => openPerson(id)}
            onSelectPlace={(id) => {
              readerReturnRef.current = null;
              setRouteState({
                view: "places",
                placeId: id,
                personId: undefined,
                drawerTab: undefined,
                documentId: undefined,
                documentFrom: undefined,
                documentPage: undefined,
              });
            }}
            onToast={showToast}
          />
        </Suspense>
      ) : null}

      <BottomNav active={route.view} onChange={changeView} />

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectPerson={(id) => {
          readerReturnRef.current = null;
          setRouteState({
            view: "tree",
            personId: id,
            drawerTab: "story",
            focus: id,
            chart,
            gens,
            documentId: undefined,
            documentFrom: undefined,
            documentPage: undefined,
          });
        }}
        onSelectPlace={(id) => {
          readerReturnRef.current = null;
          setRouteState({
            view: "places",
            placeId: id,
            personId: undefined,
            drawerTab: undefined,
            documentId: undefined,
            documentFrom: undefined,
            documentPage: undefined,
          });
        }}
        onSelectChapter={(id) => {
          readerReturnRef.current = null;
          setRouteState({
            view: "summary",
            chapterId: id,
            personId: undefined,
            drawerTab: undefined,
            placeId: undefined,
            documentId: undefined,
            documentFrom: undefined,
            documentPage: undefined,
          });
        }}
        onSelectDocument={(id) => openDocument(id)}
        onSeeAllDocuments={(q) => {
          readerReturnRef.current = null;
          setRouteState({
            view: "documents",
            docs: { q },
            personId: undefined,
            drawerTab: undefined,
            documentId: undefined,
            documentFrom: undefined,
            documentPage: undefined,
          });
        }}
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
