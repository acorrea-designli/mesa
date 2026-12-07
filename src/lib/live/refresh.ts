// One refresh per tap. A screen refreshes the server components in two ways: right after its own
// write (router.refresh() once the POST answers) and when the live stream reports a change. The
// write's own change event comes back through the stream a moment later and used to cause a
// second, full-page refresh. Here the live path yields to the local one:
//  - noteLocalRefresh() marks "this window just refreshed after its own write": it drops the live
//    refreshes still waiting for their debounce and ignores the live changes of the next GRACE_MS
//    (the echo lands within about one round trip);
//  - queueLiveRefresh() is the one shared debounce every live refresher goes through, so a burst
//    of changes (and several hooks on the same screen) refreshes once.
// A refresh reads the board after the write committed, so what the echo reports is already on the
// screen. A change that arrives later, still inside the ECHO_MS window, is not taken for the echo:
// it is held and refreshes once when the window closes.

/** After a local refresh, live changes inside this window are the echo of that write. */
export const GRACE_MS = 400;
/** After a local refresh, changes between GRACE_MS and this are held until the window closes. */
export const ECHO_MS = 1500;
/** The debounce of live refreshes: one refresh per burst of changes. */
export const LIVE_DEBOUNCE_MS = 250;

/** The queue group of every plain router.refresh(): refreshers of one page share it and refresh once. */
export const ROUTER_GROUP = "router";

let echoUntil = 0;
let graceUntil = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let forced = false;
const queued = new Map<unknown, () => void>();

/** True while live changes are the echo of this window's own last refresh. */
export function isEcho(now: number = Date.now()): boolean {
  return now < echoUntil;
}

/** Call right before a local router.refresh() that follows this window's own write. */
export function noteLocalRefresh(now: number = Date.now()): void {
  echoUntil = now + ECHO_MS;
  graceUntil = now + GRACE_MS;
  queued.clear();
  forced = false;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

/**
 * Queue a live refresh. Everything queued runs after `wait` ms of quiet; entries with the same
 * `group` run once (router-based refreshers share the group "router"). Dropped when the change is
 * the echo of the window's own write (within GRACE_MS of it), unless `force` (a reconnect or poll
 * change carries what the stream missed, never an echo). A change later in the echo window is held
 * and runs once when the window closes.
 */
export function queueLiveRefresh(group: unknown, run: () => void, wait: number = LIVE_DEBOUNCE_MS, force = false): void {
  const now = Date.now();
  let delay = wait;
  if (!force && isEcho(now)) {
    if (now < graceUntil) return;
    delay = Math.max(wait, echoUntil - now + 5);
  }
  queued.set(group, run);
  forced ||= force;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    const skip = !forced && isEcho();
    forced = false;
    const runs = skip ? [] : [...queued.values()];
    queued.clear();
    for (const fn of runs) fn();
  }, delay);
}

/** Forget everything (tests). */
export function resetRefreshState(): void {
  echoUntil = 0;
  graceUntil = 0;
  forced = false;
  queued.clear();
  if (timer) clearTimeout(timer);
  timer = null;
}
