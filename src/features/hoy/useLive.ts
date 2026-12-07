"use client";
// Live updates for Hoy and Tablero: refresh on every change pushed by /api/stream (SSE,
// src/lib/live/useLive.ts), coalesced to one router.refresh() per burst and only for the entity
// types the screen shows. A light /api/health ping tells the phone when the tunnel to the PC is
// down ("Sin conexión con tu PC").
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { isCatchUp, refreshIfUp, useLive as useLiveStream, type LiveChange } from "@/lib/live/useLive";
import { LIVE_DEBOUNCE_MS, queueLiveRefresh, ROUTER_GROUP } from "@/lib/live/refresh";

const HEALTH_MS = 15_000;

/**
 * What Hoy shows: items, the tasks and tickets behind them, the pending salidas, approvals and
 * reviews that make a ticket need Andrés (plus its question cards, plan actions and handoffs),
 * source health, ignored projects, the lead's focus, reminders and the calendar strip. A "team",
 * "chip", "engram", "sweep" or "proyectos" change shows nothing here.
 */
export const HOY_TYPES = [
  "item",
  "task",
  "ticket",
  "salida",
  "approval",
  "review",
  "question",
  "action",
  "handoff",
  "source",
  "ignored_project",
  "lead",
  "reminder",
  "calendar",
];

/**
 * What the Tablero shows: the cards (tasks and their linked items), minus the ignored projects, and
 * the owner chip of each card, which comes from its ticket (status, pause) and the ticket's team.
 */
export const TABLERO_TYPES = ["task", "item", "ignored_project", "ticket", "agent"];

export interface Connection {
  offline: boolean;
  /** When the PC last answered ("10:30"), for the offline notice. */
  lastOk: Date | null;
  /** When it stopped answering. */
  downSince: Date | null;
  retry: () => void;
}

/** Calls `onChange` (default: router.refresh) whenever one of `entityTypes` changes on the board. */
export function useLive(onChange?: () => void, entityTypes: string[] = HOY_TYPES): Connection {
  const router = useRouter();
  const cb = useRef(onChange);
  useEffect(() => {
    cb.current = onChange;
  }, [onChange]);
  const [state, setState] = useState<{ offline: boolean; lastOk: Date | null; downSince: Date | null }>({
    offline: false,
    lastOk: null,
    downSince: null,
  });
  const offlineRef = useRef(false);

  // The router refresh shares one queue with the other live refreshers of the page (Rail, …).
  const own = useRef({});
  const refresh = useCallback(
    (force = false) => {
      queueLiveRefresh(
        cb.current ? own.current : ROUTER_GROUP,
        () =>
          refreshIfUp(() => {
            if (cb.current) cb.current();
            else router.refresh();
          }),
        LIVE_DEBOUNCE_MS,
        force,
      );
    },
    [router],
  );

  useLiveStream((c: LiveChange) => refresh(isCatchUp(c)), { entityTypes });

  const ping = useCallback(async () => {
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const wasOffline = offlineRef.current;
      offlineRef.current = false;
      setState({ offline: false, lastOk: new Date(), downSince: null });
      if (wasOffline) refresh(true);
    } catch {
      offlineRef.current = true;
      setState((s) => (s.offline ? s : { ...s, offline: true, downSince: new Date() }));
    }
  }, [refresh]);

  useEffect(() => {
    let alive = true;
    const run = () => alive && document.visibilityState === "visible" && void ping();
    const id = window.setInterval(run, HEALTH_MS);
    const offline = () => {
      offlineRef.current = true;
      setState((s) => ({ ...s, offline: true, downSince: s.downSince ?? new Date() }));
    };
    window.addEventListener("online", run);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", run);
    return () => {
      alive = false;
      window.clearInterval(id);
      window.removeEventListener("online", run);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", run);
    };
  }, [ping]);

  return { ...state, retry: () => void ping() };
}
