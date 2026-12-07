"use client";
// The nav counts and "N permisos esperan" come from the layout, which a screen refreshes only for the
// entity types it shows. This keeps them current on every screen without a page refresh: the Rail
// (which already holds a live stream on every screen, so this opens none) calls reloadCounts() on a
// change that moves a count, and the provider re-reads GET /api/counts. A page refresh brings fresh
// counts of its own (the `initial` prop changes) and takes over again.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Counts } from "@/lib/domain/types";

/** What the counts are made of: items (Hoy, Hecho hoy), tasks, tickets, salidas, approvals, ignored projects, calendar. */
export const COUNT_TYPES = ["item", "task", "ticket", "salida", "approval", "ignored_project", "calendar"];

/** The queue group of the counts reload (see queueLiveRefresh). */
export const COUNTS_GROUP = "counts";
const Ctx = createContext<{ counts: Counts; reload: () => void } | null>(null);

/** The live counts; `fallback` (the server's) when there is no provider. */
export function useCounts(fallback: Counts): Counts {
  return useContext(Ctx)?.counts ?? fallback;
}

/** Re-reads the counts (no-op without a provider). */
export function useReloadCounts(): () => void {
  const ctx = useContext(Ctx);
  return ctx?.reload ?? NOOP;
}
const NOOP = () => {};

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

  // Counts from a newer server render win over the ones fetched against an older render.
  const value = state.base === initial ? state.value : initial;
  return <Ctx.Provider value={{ counts: value, reload }}>{children}</Ctx.Provider>;
}
