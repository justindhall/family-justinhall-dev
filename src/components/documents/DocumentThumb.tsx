import { docsAssetUrl } from "../../lib/documents/load";
import { recordTypeLabel } from "../../lib/documents/format";
import type { ArchiveMeta } from "../../lib/documents/types";

export function DocumentThumb({
  doc,
  className,
  decorative = false,
}: {
  doc: ArchiveMeta;
  className?: string;
  decorative?: boolean;
}) {
  const thumb = doc.displayMode === "inline-image" ? doc.pages[0]?.thumb || doc.pages[0]?.image : undefined;
  if (thumb) {
    return (
      <img
        className={className}
        src={docsAssetUrl(thumb)}
        alt={decorative ? "" : doc.title}
        loading="lazy"
        decoding="async"
        width={doc.pages[0]?.width}
        height={doc.pages[0]?.height}
      />
    );
  }
  if (doc.displayMode === "link-only") {
    return (
      <div className={`doc-folio is-link ${className ?? ""}`} aria-hidden={decorative}>
        <span className="doc-folio-icon" />
        <span>Link only</span>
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
