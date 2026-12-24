import { docsAssetUrl } from "../../lib/documents/load";
import { recordTypeLabel } from "../../lib/documents/format";
import type { ArchiveMeta } from "../../lib/documents/types";

function thumbPage(doc: ArchiveMeta) {
  if (doc.thumbPage) {
    const match = doc.pages.find((p) => p.n === doc.thumbPage);
    if (match) return match;
  }
  return doc.pages[0];
}

export function DocumentThumb({
  doc,
  className,
  decorative = false,
  compact = false,
}: {
  doc: ArchiveMeta;
  className?: string;
  decorative?: boolean;
  compact?: boolean;
}) {
  const page = thumbPage(doc);
  const thumb = doc.displayMode === "inline-image" ? page?.thumb || page?.image : undefined;
  if (thumb) {
    return (
      <img
        className={className}
        src={docsAssetUrl(thumb)}
        alt={decorative ? "" : doc.title}
        loading="lazy"
        decoding="async"
        width={page?.width}
        height={page?.height}
      />
    );
  }
  if (compact || doc.displayMode === "link-only") {
    return (
      <div className={`doc-folio is-link ${className ?? ""}`} aria-hidden={decorative}>
        <span className="doc-folio-icon" />
        {compact ? null : <span>Link only</span>}
      </div>
    );
  }
  const preview = (doc.abstract || doc.title).slice(0, 140);
  return (
    <div className={`doc-folio ${className ?? ""}`} aria-hidden={decorative}>
      <span className="doc-folio-kicker">{recordTypeLabel(doc.recordType)}</span>
      <p>{preview}</p>
    </div>
  );
}
