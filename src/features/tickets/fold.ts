// What a ticket folds away (t280): finished plan steps, salidas that already went or were cancelled, and older
// versions of a document. Pure, so the rules are unit tested.
import type { PlannedAction, SalidaStatus } from "@/lib/domain/types";

/** "30 hechos/saltados": the count, then only the kinds that exist, in the order of `kinds`. */
export function foldLabel<K extends string>(states: readonly K[], kinds: readonly (readonly [K, string])[]): string {
  const words = kinds.filter(([s]) => states.includes(s)).map(([, w]) => w);
  return `${states.length} ${words.join("/")}`;
}

// ---------- plan steps ----------

export const FINISHED_STEPS: PlannedAction["state"][] = ["done", "skipped", "rejected"];

const STEP_WORDS = [["done", "hechos"], ["skipped", "saltados"], ["rejected", "no hechos"]] as const;
export const finishedStepsLabel = (finished: Pick<PlannedAction, "state">[]): string =>
  foldLabel(finished.map((a) => a.state), STEP_WORDS);

// ---------- salidas ----------

/**
 * Over for good: it went out (sent), or it never will (withdrawn, denied, deleted, expired). Everything else is still
 * live: draft, pending, scheduled, sending, queued_until_back, failed (needs a decision) and draft_created (waits in
 * Slack or Basecamp until Andrés marks it "Ya lo envié", which makes it sent).
 */
export const FINISHED_SALIDAS: SalidaStatus[] = ["sent", "withdrawn", "denied", "deleted", "expired"];

export function splitSalidas<T extends { status: SalidaStatus }>(list: T[]): { live: T[]; finished: T[] } {
  return { live: list.filter((s) => !FINISHED_SALIDAS.includes(s.status)), finished: list.filter((s) => FINISHED_SALIDAS.includes(s.status)) };
}

const SALIDA_WORDS = [["sent", "enviadas"], ["withdrawn", "retiradas"], ["denied", "denegadas"], ["deleted", "eliminadas"], ["expired", "caducadas"]] as const;
/** "3 enviadas/retiradas" */
export const finishedSalidasLabel = (finished: { status: SalidaStatus }[]): string =>
  foldLabel(finished.map((s) => s.status), SALIDA_WORDS);

// ---------- document versions ----------

/** "1 versión anterior", "3 versiones anteriores" */
export const olderVersionsLabel = (n: number): string => (n === 1 ? "1 versión anterior" : `${n} versiones anteriores`);
