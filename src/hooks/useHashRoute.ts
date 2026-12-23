import { useCallback, useEffect, useState } from "react";
import { buildHash, navigate, parseHash } from "../lib/routing";
import type { RouteState } from "../types";

export function useHashRoute() {
  const [route, setRoute] = useState<RouteState>(() =>
    typeof window === "undefined" ? { view: "tree" } : parseHash(window.location.hash),
  );

  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", onHash);
    if (!window.location.hash || window.location.hash === "#") {
      navigate({ view: "tree" }, true);
    }
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const setRouteState = useCallback((patch: Partial<RouteState> | ((prev: RouteState) => RouteState), replace = false) => {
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
  }, []);

  const closeDrawer = useCallback(() => {
    setRoute((prev) => {
      const next = { ...prev, personId: undefined, drawerTab: undefined };
      const hash = buildHash(next);
      window.history.pushState(null, "", `${window.location.pathname}${window.location.search}${hash}`);
      return next;
    });
  }, []);

  return { route, setRouteState, closeDrawer };
}
