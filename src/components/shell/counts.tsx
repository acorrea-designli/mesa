"use client";
// The nav counts and "N permisos esperan" come from the layout, which a screen refreshes only for the
// entity types it shows. This keeps them current on every screen without a page refresh: on a change
// that moves a count it re-reads GET /api/counts. A page refresh brings fresh counts of its own
// (the `initial` prop changes) and takes over again.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Counts } from "@/lib/domain/types";
import { LIVE_DEBOUNCE_MS, queueLiveRefresh } from "@/lib/live/refresh";
import { isCatchUp, useLive, type LiveChange } from "@/lib/live/useLive";

/** What the counts are made of: items (Hoy, Hecho hoy), tasks, tickets, salidas, approvals, ignored projects, calendar. */
export const COUNT_TYPES = ["item", "task", "ticket", "salida", "approval", "ignored_project", "calendar"];

const COUNTS_GROUP = "counts";
const Ctx = createContext<Counts | null>(null);

/** The live counts; `fallback` (the server's) when there is no provider. */
export function useCounts(fallback: Counts): Counts {
  return useContext(Ctx) ?? fallback;
}

export function CountsProvider({ initial, children }: { initial: Counts; children: ReactNode }) {
  const [state, setState] = useState<{ base: Counts; value: Counts }>({ base: initial, value: initial });
  const baseRef = useRef(initial);
  useEffect(() => {
    baseRef.current = initial;
  }, [initial]);

  const reload = useCallback(() => {
    const base = baseRef.current;
    void fetch("/api/counts", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<Counts>) : null))
      .then((value) => {
        if (value) setState({ base, value });
      })
      .catch(() => {});
  }, []);

  useLive((c: LiveChange) => queueLiveRefresh(COUNTS_GROUP, reload, LIVE_DEBOUNCE_MS, isCatchUp(c)), { entityTypes: COUNT_TYPES });

  // Counts from a newer server render win over the ones fetched against an older render.
  const value = state.base === initial ? state.value : initial;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
