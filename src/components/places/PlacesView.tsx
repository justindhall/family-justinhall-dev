import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Marker,
  Pane,
  Polyline,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { events, people, personById, placeById, places } from "../../data";
import { formatDate, yearOf } from "../../lib/dates";
import { displayName } from "../../lib/names";
import type { LineageId, Place } from "../../types";
import { useIsMobile } from "../../hooks/useMediaQuery";
import { PlaceDocuments } from "../documents/DocumentIntegrations";

const ARC_COLORS: Record<LineageId, string> = {
  hall: "#9C8456",
  hatfield: "#A8786C",
  chaney: "#6F8560",
  sparks: "#5F7E8E",
  root: "#5B564E",
};

interface MigrationArc {
  id: string;
  from: Place;
  to: Place;
  title: string;
  year?: number;
  lineage: LineageId;
  probable: boolean;
  personIds: string[];
  points: [number, number][];
}

function linkedPlaceIds(): Set<string> {
  const ids = new Set<string>();
  for (const p of people) {
    if (p.birth?.placeId) ids.add(p.birth.placeId);
    if (p.death?.placeId) ids.add(p.death.placeId);
    if (p.burial?.placeId) ids.add(p.burial.placeId);
  }
  for (const e of events) {
    if (e.placeId) ids.add(e.placeId);
    if (e.fromPlaceId) ids.add(e.fromPlaceId);
    if (e.toPlaceId) ids.add(e.toPlaceId);
  }
  return ids;
}

function isUsPlace(place: Place): boolean {
  return place.country === "USA" || (!place.country && place.lng < -50);
}

function curvePoints(from: Place, to: Place): [number, number][] {
  const lat1 = from.lat;
  const lng1 = from.lng;
  const lat2 = to.lat;
  const lng2 = to.lng;
  const mx = (lat1 + lat2) / 2;
  const my = (lng1 + lng2) / 2;
  const dx = lat2 - lat1;
  const dy = lng2 - lng1;
  const len = Math.hypot(dx, dy) || 1;
  const bx = mx - (dy / len) * len * 0.18;
  const by = my + (dx / len) * len * 0.18;
  const pts: [number, number][] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const lat = (1 - t) * (1 - t) * lat1 + 2 * (1 - t) * t * bx + t * t * lat2;
    const lng = (1 - t) * (1 - t) * lng1 + 2 * (1 - t) * t * by + t * t * lng2;
    pts.push([lat, lng]);
  }
  return pts;
}

function segmentBearing(a: [number, number], b: [number, number]): number {
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function arrowIcon(color: string, bearing: number) {
  return L.divIcon({
    className: "arc-arrowhead",
    html: `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" style="transform:rotate(${bearing}deg)"><path d="M1.5 1.5 L12.5 7 L1.5 12.5 Z" fill="${color}"/></svg>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
}

function FitBounds({
  places: pls,
  fitAll,
  enabled,
}: {
  places: Place[];
  fitAll: boolean;
  enabled: boolean;
}) {
  const map = useMap();
  const fitted = useRef("");
  useEffect(() => {
    if (!enabled || !pls.length) return;
    const key = `${fitAll ? "all" : "us"}:${pls.map((p) => p.id).join(",")}`;
    if (fitted.current === key) return;
    fitted.current = key;
    const b = L.latLngBounds(pls.map((p) => [p.lat, p.lng] as [number, number]));
    map.fitBounds(b.pad(0.2), { maxZoom: fitAll ? 4 : 6 });
  }, [map, pls, fitAll, enabled]);
  return null;
}

function FlyToPlace({ place, mobile }: { place?: Place; mobile: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (!place) return;
    const zoom = Math.max(map.getZoom(), 8);
    const point = map.project([place.lat, place.lng], zoom);
    if (!mobile) point.x += 180;
    else point.y += 80;
    map.flyTo(map.unproject(point, zoom), zoom, { duration: 0.4 });
  }, [map, place, mobile]);
  return null;
}

function MapBridge({
  onReady,
  onZoom,
}: {
  onReady: (map: L.Map) => void;
  onZoom: (z: number) => void;
}) {
  const map = useMap();
  useEffect(() => {
    onReady(map);
    onZoom(map.getZoom());
  }, [map, onReady, onZoom]);
  useMapEvents({
    zoomend: () => onZoom(map.getZoom()),
  });
  return null;
}

function clusterKey(p: Place, zoom: number): string {
  if (zoom >= 9) return p.id;
  if (zoom >= 7) return `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`;
  if (zoom >= 5) return `${p.lat.toFixed(1)},${p.lng.toFixed(1)}`;
  return `${p.lat.toFixed(0)},${p.lng.toFixed(0)}`;
}

function buildClusters(zoom: number): Place[][] {
  const buckets = new Map<string, Place[]>();
  for (const p of places) {
    const key = clusterKey(p, zoom);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(p);
  }
  return [...buckets.values()];
}

export function PlacesView({
  placeId,
  onSelectPlace,
  onSelectPerson,
  onClosePlace,
  onOpenDocument,
  onSeeAllDocuments,
}: {
  placeId?: string;
  onSelectPlace: (id: string) => void;
  onSelectPerson: (id: string) => void;
  onClosePlace: () => void;
  onOpenDocument: (id: string, placeId: string) => void;
  onSeeAllDocuments: (placeId: string) => void;
}) {
  const mobile = useIsMobile();
  const [arcsOn, setArcsOn] = useState(() => {
    try {
      const v = sessionStorage.getItem("migration-arcs");
      return v === null ? true : v === "1";
    } catch {
      return true;
    }
  });
  const [lineages, setLineages] = useState<LineageId[]>([]);
  const [hoverArc, setHoverArc] = useState<string | undefined>();
  const [zoom, setZoom] = useState(5);
  const [map, setMap] = useState<L.Map | null>(null);
  const [fitAll, setFitAll] = useState(false);

  const onMapReady = useCallback((m: L.Map) => setMap(m), []);
  const onZoom = useCallback((z: number) => setZoom(z), []);

  useEffect(() => {
    try {
      sessionStorage.setItem("migration-arcs", arcsOn ? "1" : "0");
    } catch {
      // ignore
    }
  }, [arcsOn]);

  const linked = useMemo(() => linkedPlaceIds(), []);
  const defaultPlaces = useMemo(
    () => places.filter((p) => linked.has(p.id) && isUsPlace(p)),
    [linked],
  );
  const fitPlaces = fitAll ? places : defaultPlaces;

  const arcs = useMemo(() => {
    const out: MigrationArc[] = [];
    for (const e of events) {
      if (e.type !== "migration" || !e.fromPlaceId || !e.toPlaceId) continue;
      const from = placeById.get(e.fromPlaceId);
      const to = placeById.get(e.toPlaceId);
      if (!from || !to) continue;
      const persons = e.personIds.map((id) => personById.get(id)).filter(Boolean);
      const lineageCounts = new Map<LineageId, number>();
      for (const p of persons) {
        if (!p || p.lineage === "root") continue;
        lineageCounts.set(p.lineage, (lineageCounts.get(p.lineage) ?? 0) + 1);
      }
      let lineage: LineageId = "root";
      if (lineageCounts.size === 1) lineage = [...lineageCounts.keys()][0]!;
      else if (lineageCounts.size > 1) lineage = "root";
      else if (persons[0]) lineage = persons[0]!.lineage;

      out.push({
        id: e.id,
        from,
        to,
        title: e.title,
        year: yearOf(e.date),
        lineage,
        probable: e.confidence === "probable",
        personIds: e.personIds,
        points: curvePoints(from, to),
      });
    }
    return out;
  }, []);

  const filteredArcs = arcs.filter(
    (a) => !lineages.length || lineages.includes(a.lineage) || a.lineage === "root",
  );

  const selected = placeId ? placeById.get(placeId) : undefined;
  const placePeople = useMemo(() => {
    if (!selected) return [];
    const rows: { personId: string; type: string; date?: string }[] = [];
    for (const p of people) {
      if (p.birth?.placeId === selected.id) {
        rows.push({
          personId: p.id,
          type: "Birth",
          date: formatDate(p.birth.date, { living: p.living }),
        });
      }
      if (!p.living && p.death?.placeId === selected.id) {
        rows.push({ personId: p.id, type: "Death", date: formatDate(p.death.date) });
      }
    }
    for (const e of events) {
      if (e.placeId === selected.id || e.fromPlaceId === selected.id || e.toPlaceId === selected.id) {
        for (const pid of e.personIds) {
          rows.push({
            personId: pid,
            type: e.type[0]!.toUpperCase() + e.type.slice(1),
            date: formatDate(e.date, {
              living: e.personIds.some((id) => personById.get(id)?.living),
            }),
          });
        }
      }
    }
    return rows;
  }, [selected]);

  const clusters = useMemo(() => buildClusters(zoom), [zoom]);
  const worldFade = zoom <= 4;

  const zoomIntoCluster = (group: Place[]) => {
    if (!map || group.length === 0) return;
    const b = L.latLngBounds(group.map((p) => [p.lat, p.lng] as [number, number]));
    map.fitBounds(b.pad(0.35), { animate: true });
  };

  return (
    <div className="places-view">
      <h1 className="sr-only">Places</h1>
      <div className="places-map">
        <MapContainer
          center={[37.5, -82]}
          zoom={5}
          style={{ height: "100%", width: "100%", background: "#F4F1EA" }}
          scrollWheelZoom
          zoomControl={false}
          attributionControl
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitBounds places={fitPlaces} fitAll={fitAll} enabled={!selected} />
          <FlyToPlace place={selected} mobile={mobile} />
          <MapBridge onReady={onMapReady} onZoom={onZoom} />
          <Pane name="arcs" style={{ zIndex: 350 }}>
            {arcsOn &&
              filteredArcs.map((arc) => {
                const dim = hoverArc && hoverArc !== arc.id;
                const color = arc.lineage === "root" ? "#5B564E" : ARC_COLORS[arc.lineage];
                const tip = arc.points[arc.points.length - 1]!;
                const prev = arc.points[arc.points.length - 2] ?? tip;
                const bearing = segmentBearing(prev, tip);
                return (
                  <Fragment key={arc.id}>
                    <Polyline
                      positions={arc.points}
                      pathOptions={{
                        color,
                        weight: hoverArc === arc.id ? 3 : mobile ? 1.5 : 2,
                        opacity: dim ? 0.3 : hoverArc === arc.id ? 1 : worldFade ? 0.4 : 0.7,
                        dashArray: arc.probable ? "6 4" : undefined,
                        lineCap: "round",
                      }}
                      eventHandlers={{
                        mouseover: () => setHoverArc(arc.id),
                        mouseout: () => setHoverArc(undefined),
                        click: () => setHoverArc(arc.id),
                      }}
                    >
                      <Tooltip sticky>
                        {`${arc.from.name} → ${arc.to.name}${arc.year ? ` · ${arc.year}` : ""}`}
                      </Tooltip>
                    </Polyline>
                    <Marker
                      position={tip}
                      interactive={false}
                      keyboard={false}
                      icon={arrowIcon(color, bearing)}
                      opacity={dim ? 0.3 : worldFade ? 0.4 : 1}
                    />
                  </Fragment>
                );
              })}
          </Pane>
          {clusters.map((group, i) => {
            if (group.length === 1) {
              const p = group[0]!;
              const isCemetery = p.kind === "cemetery";
              return (
                <CircleMarker
                  key={p.id}
                  center={[p.lat, p.lng]}
                  radius={isCemetery ? 6 : 5}
                  pathOptions={{
                    color: "#2B2A27",
                    fillColor: "#2B2A27",
                    fillOpacity: 1,
                    weight: 1,
                  }}
                  eventHandlers={{ click: () => onSelectPlace(p.id) }}
                >
                  <Tooltip direction="top">{p.name}</Tooltip>
                </CircleMarker>
              );
            }
            const lat = group.reduce((s, p) => s + p.lat, 0) / group.length;
            const lng = group.reduce((s, p) => s + p.lng, 0) / group.length;
            const size = group.length >= 8 ? 44 : group.length >= 4 ? 36 : 28;
            const icon = L.divIcon({
              className: "place-cluster",
              html: `<span style="width:${size}px;height:${size}px">${group.length}</span>`,
              iconSize: [size, size],
              iconAnchor: [size / 2, size / 2],
            });
            return (
              <Marker
                key={`c-${i}-${group.map((g) => g.id).join("-")}`}
                position={[lat, lng]}
                icon={icon}
                title={`${group.length} places`}
                alt={`${group.length} places`}
                eventHandlers={{
                  click: () => zoomIntoCluster(group),
                }}
              />
            );
          })}
        </MapContainer>
      </div>

      <div className="context-controls no-print">
        <div className="control-pill">
          <button
            type="button"
            className={arcsOn ? "is-on" : undefined}
            aria-pressed={arcsOn}
            onClick={() => setArcsOn((v) => !v)}
          >
            Migration arcs
          </button>
        </div>
        <div className="control-pill">
          <button type="button" aria-label="Zoom out" disabled={!map} onClick={() => map?.zoomOut()}>
            −
          </button>
          <button type="button" aria-label="Zoom in" disabled={!map} onClick={() => map?.zoomIn()}>
            +
          </button>
        </div>
        <div className="control-pill">
          <button
            type="button"
            onClick={() => {
              setFitAll(true);
              if (!map) return;
              const b = L.latLngBounds(places.map((p) => [p.lat, p.lng] as [number, number]));
              map.fitBounds(b.pad(0.2));
            }}
          >
            Fit all
          </button>
        </div>
        <div className="control-pill lineage-chips">
          {(["hall", "hatfield", "chaney", "sparks"] as LineageId[]).map((id) => (
            <button
              key={id}
              type="button"
              className={lineages.includes(id) ? "is-on" : undefined}
              aria-pressed={lineages.includes(id)}
              onClick={() =>
                setLineages((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
              }
            >
              {id[0]!.toUpperCase() + id.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {selected ? (
        <aside className={`place-drawer ${mobile ? "is-mobile" : "is-desktop"}`} aria-label={selected.name}>
          <div className="drawer-top">
            <button type="button" className="icon-btn ghost" aria-label="Close" onClick={onClosePlace}>
              ×
            </button>
          </div>
          <div className="place-header">
            <h2>{selected.name}</h2>
            <p>{[selected.county, selected.state, selected.country].filter(Boolean).join(", ")}</p>
            {selected.historicalNote ? <p className="hist">{selected.historicalNote}</p> : null}
          </div>
          <ul className="place-people">
            {placePeople.map((row, i) => {
              const p = personById.get(row.personId);
              if (!p) return null;
              return (
                <li key={`${row.personId}-${i}`}>
                  <button type="button" onClick={() => onSelectPerson(p.id)}>
                    <strong>{displayName(p)}</strong>
                    <span>
                      {row.type}
                      {row.date ? ` · ${row.date}` : ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <PlaceDocuments
            placeId={selected.id}
            onOpen={(id) => onOpenDocument(id, selected.id)}
            onSeeAll={() => onSeeAllDocuments(selected.id)}
          />
        </aside>
      ) : null}
    </div>
  );
}
