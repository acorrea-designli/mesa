"use client";
// Live updates for Tickets and Salidas: lane C's SSE hook (src/lib/live/useLive.ts on
// /api/stream), which falls back to polling when the stream cannot be opened.
import { useEffect, useState } from "react";
import { useLiveRefresh as useRouterLiveRefresh, useLocalRefresh, useLive as useLiveStream, type LiveChange } from "@/lib/live/useLive";

export type LiveEvent = LiveChange;

/**
 * What the Tickets screen shows: the tickets and what hangs off them (handoffs, team, question
 * cards, plan actions, engram links, linked items), the approvals, salidas and reviews that say
 * what a ticket needs, and reminders. Source health, calendar, tasks, chips and the like are not
 * on it.
 */
export const TICKETS_TYPES = ["ticket", "handoff", "agent", "question", "action", "engram", "item", "approval", "salida", "review", "reminder"];

/**
 * What Salidas shows: the queue and Historial (salidas), the ticket and handoffs behind each
 * card, the chips under the composer, the "source down" notice, and the review card actions that
 * create GitHub salidas.
 */
export const SALIDAS_TYPES = ["salida", "ticket", "handoff", "chip", "source", "review"];

/** Calls `cb` on every change on the board (`pollMs` only applies to the polling fallback). */
export function useLive(cb: (e: LiveEvent) => void, pollMs = 5000): void {
  useLiveStream(cb, { pollMs });
}

/**
 * Refresh the server components when one of `entityTypes` changes, coalesced per burst. Returns
 * the refresh for the screen's own writes: it does not refresh a second time for the change event
 * that write produces.
 */
export function useLiveRefresh(entityTypes: string[]): () => void {
  useRouterLiveRefresh({ entityTypes });
  return useLocalRefresh();
}

/**
 * The current time, ticking every `stepMs` while `active`. Starts from the server's
 * clock (`initial`) so the first client render matches the HTML.
 */
export function useNow(initial: string | number, active = true, stepMs = 1000): number {
  const [now, setNow] = useState(() => (typeof initial === "number" ? initial : Date.parse(initial)));
  useEffect(() => {
    if (!active) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), stepMs);
    return () => window.clearInterval(id);
  }, [active, stepMs]);
  return now;
}
