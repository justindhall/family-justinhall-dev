import { useCallback, useEffect, useState } from "react";
import { buildHash, navigate, parseHash } from "../lib/routing";
import type { RouteState } from "../types";

function isDocumentAnchor(hash: string): boolean {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  return raw.startsWith("fn-");
}

function isRemovedRoute(hash: string): boolean {
  return /^#?\/?questions(?:[/?]|$)/.test(hash);
}

export function useHashRoute() {
  const [route, setRoute] = useState<RouteState>(() =>
    typeof window === "undefined" ? { view: "tree" } : parseHash(window.location.hash),
  );

  useEffect(() => {
    const onHash = () => {
      const hash = window.location.hash;
      if (isDocumentAnchor(hash)) return;
      if (isRemovedRoute(hash)) {
        setRoute({ view: "tree" });
        navigate({ view: "tree" }, true);
        return;
      }
      setRoute(parseHash(hash));
    };
    window.addEventListener("hashchange", onHash);
    const hash = window.location.hash;
    if (!hash || hash === "#" || isRemovedRoute(hash)) {
      navigate({ view: "tree" }, true);
    }
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const setRouteState = useCallback(
    (patch: Partial<RouteState> | ((prev: RouteState) => RouteState), replace = false) => {
      setRoute((prev) => {
        const next = typeof patch === "function" ? patch(prev) : { ...prev, ...patch };
        const hash = buildHash(next);
        if (replace) {
          const url = `${window.location.pathname}${window.location.search}${hash}`;
          window.history.replaceState(null, "", url);
        } else if (window.location.hash !== hash) {
          window.location.hash = hash;
        }
        return next;
      });
    },
    [],
  );

  const closeDrawer = useCallback(() => {
    setRoute((prev) => {
      const next = { ...prev, personId: undefined, drawerTab: undefined };
      const hash = buildHash(next);
      // Replace the person entry so Back does not reopen the drawer.
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${window.location.search}${hash}`,
      );
      return next;
    });
  }, []);

  return { route, setRouteState, closeDrawer };
}
