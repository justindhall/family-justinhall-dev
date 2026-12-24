import { useEffect, useState } from "react";
import { loadDocumentsByRef, loadDocumentsMeta } from "../lib/documents/load";
import type { ArchiveMeta, DocumentsByRef } from "../lib/documents/types";

export function useDocumentsMeta(enabled: boolean): {
  docs: ArchiveMeta[] | null;
  byId: Map<string, ArchiveMeta>;
  error: string | null;
  reload: () => void;
} {
  const [docs, setDocs] = useState<ArchiveMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setError(null);
    loadDocumentsMeta()
      .then((list) => {
        if (!cancelled) setDocs(list);
      })
      .catch(() => {
        if (!cancelled) setError("The documents couldn't be loaded.");
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, tick]);

  return {
    docs,
    byId: new Map((docs ?? []).map((d) => [d.id, d])),
    error,
    reload: () => {
      setDocs(null);
      setTick((n) => n + 1);
    },
  };
}

export function useDocumentsByRef(enabled: boolean): DocumentsByRef | null {
  const [byRef, setByRef] = useState<DocumentsByRef | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadDocumentsByRef()
      .then((value) => {
        if (!cancelled) setByRef(value);
      })
      .catch(() => {
        if (!cancelled) setByRef({ person: {}, event: {}, place: {}, source: {} });
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return byRef;
}
