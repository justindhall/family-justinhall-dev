import { PROVENANCE_LABELS } from "../../lib/documents/policy";
import type { DisplayMode, Provenance } from "../../types";

export function ProvenanceBadge({
  provenance,
  mode,
}: {
  provenance: Provenance;
  mode?: DisplayMode;
}) {
  const extra = mode === "transcript-and-link" ? " · Transcript & link" : mode === "link-only" ? " · Link only" : "";
  return (
    <span className="provenance-badge">
      {PROVENANCE_LABELS[provenance]}
      {extra}
    </span>
  );
}
