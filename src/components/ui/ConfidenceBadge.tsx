import type { Confidence } from "../../types";

export function ConfidenceBadge({
  confidence,
  disputed,
}: {
  confidence: Confidence;
  disputed?: boolean;
}) {
  return (
    <>
      <span className={`badge ${confidence}`}>
        {confidence === "verified" ? (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
            <circle cx="6" cy="6" r="5" fill="currentColor" opacity="0.2" />
            <path
              d="M3.5 6.2 5.2 8l3.3-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
            <circle cx="6" cy="6" r="5" fill="none" stroke="currentColor" strokeWidth="1.2" />
            <path d="M6 1a5 5 0 0 1 0 10Z" fill="currentColor" opacity="0.55" />
          </svg>
        )}
        {confidence === "verified" ? "Verified" : "Probable"}
      </span>
      {disputed ? (
        <span className="badge disputed">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
            <path d="M3 10V2l6 1.2v6.6L3 10Z" fill="currentColor" />
          </svg>
          Disputed
        </span>
      ) : null}
    </>
  );
}
