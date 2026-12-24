import { useDocumentsByRef, useDocumentsMeta } from "../../hooks/useDocuments";
import { documentYearLabel, recordTypeLabel } from "../../lib/documents/format";
import type { ArchiveMeta } from "../../lib/documents/types";
import { DocumentThumb } from "./DocumentThumb";

export function PersonDocuments({
  personId,
  compact = false,
  onOpen,
  onSeeAll,
}: {
  personId: string;
  compact?: boolean;
  onOpen: (id: string) => void;
  onSeeAll: () => void;
}) {
  const byRef = useDocumentsByRef(true);
  const { byId } = useDocumentsMeta(true);
  const ids = byRef?.person[personId] ?? [];
  const docs = ids.map((id) => byId.get(id)).filter((d): d is ArchiveMeta => Boolean(d));
  if (!docs.length) return null;
  const shown = compact ? docs.slice(0, 6) : docs;
  return (
    <section className="person-documents">
      <h3>
        {compact ? "Photos & records" : "Documents"} <span>({docs.length})</span>
      </h3>
      <div className="doc-carousel">
        {shown.map((doc) => (
          <button key={doc.id} type="button" className="doc-tile" onClick={() => onOpen(doc.id)}>
            <span className="doc-tile-frame">
              <DocumentThumb doc={doc} decorative />
            </span>
            <span>
              {recordTypeLabel(doc.recordType)} · {documentYearLabel(doc)}
            </span>
          </button>
        ))}
        {compact && docs.length > 6 ? (
          <button type="button" className="doc-tile is-more" onClick={onSeeAll}>
            See all {docs.length} →
          </button>
        ) : null}
      </div>
    </section>
  );
}

export function TimelineDocBadge({
  eventId,
  onOpen,
}: {
  eventId: string;
  onOpen: (id: string) => void;
}) {
  const byRef = useDocumentsByRef(true);
  const { byId } = useDocumentsMeta(true);
  const ids = byRef?.event[eventId] ?? [];
  const docs = ids.map((id) => byId.get(id)).filter((d): d is ArchiveMeta => Boolean(d));
  if (!docs.length) return null;
  return (
    <div className="timeline-docs">
      <span className="doc-badge" title={`${docs.length} document${docs.length === 1 ? "" : "s"}`}>
        {docs.length}
      </span>
      <div className="timeline-doc-thumbs">
        {docs.slice(0, 3).map((doc) => (
          <button key={doc.id} type="button" className="doc-tile" onClick={() => onOpen(doc.id)} aria-label={`Open document: ${doc.title}`}>
            <span className="doc-tile-frame">
              <DocumentThumb doc={doc} decorative />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function PlaceDocuments({
  placeId,
  onOpen,
  onSeeAll,
}: {
  placeId: string;
  onOpen: (id: string) => void;
  onSeeAll: () => void;
}) {
  const byRef = useDocumentsByRef(true);
  const { byId } = useDocumentsMeta(true);
  const ids = byRef?.place[placeId] ?? [];
  const docs = ids.map((id) => byId.get(id)).filter((d): d is ArchiveMeta => Boolean(d));
  if (!docs.length) return null;
  return (
    <section className="place-documents">
      <h3>Documents from here</h3>
      <ul>
        {docs.slice(0, 6).map((doc) => (
          <li key={doc.id}>
            <button type="button" onClick={() => onOpen(doc.id)}>
              <span className="doc-tile-frame">
                <DocumentThumb doc={doc} decorative />
              </span>
              <span>{doc.title}</span>
            </button>
          </li>
        ))}
      </ul>
      {docs.length > 6 ? (
        <button type="button" className="text-link" onClick={onSeeAll}>
          See all
        </button>
      ) : null}
    </section>
  );
}

export function GazetteDocumentIndex() {
  const { docs } = useDocumentsMeta(true);
  if (!docs?.length) return null;
  return (
    <section className="gazette-doc-index">
      <h2>Document index</h2>
      <ol>
        {docs.map((doc) => (
          <li key={doc.id}>
            {doc.title} · {recordTypeLabel(doc.recordType)} · {documentYearLabel(doc)}
            {doc.placeIds[0] ? ` · ${doc.placeIds[0]}` : ""}
            {doc.arkUrl || doc.externalUrl ? ` · ${doc.arkUrl || doc.externalUrl}` : ` · #/documents/${doc.id}`}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function sourceDocumentIds(byRef: { source: Record<string, string[]> } | null, sourceId: string): string[] {
  return byRef?.source[sourceId] ?? [];
}
