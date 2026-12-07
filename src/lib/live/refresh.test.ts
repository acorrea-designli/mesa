import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ECHO_MS, GRACE_MS, isEcho, LIVE_DEBOUNCE_MS, noteLocalRefresh, queueLiveRefresh, resetRefreshState, ROUTER_GROUP } from "./refresh";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-07T12:00:00Z"));
  resetRefreshState();
});
afterEach(() => {
  resetRefreshState();
  vi.useRealTimers();
});

describe("live refresh queue", () => {
  it("runs one refresh for a burst of changes", () => {
    const run = vi.fn();
    for (let i = 0; i < 5; i++) {
      queueLiveRefresh(ROUTER_GROUP, run);
      vi.advanceTimersByTime(50);
    }
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(LIVE_DEBOUNCE_MS);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("runs once per group: hooks that share the router group refresh once, others keep their own", () => {
    const router = vi.fn();
    const own = vi.fn();
    queueLiveRefresh(ROUTER_GROUP, router);
    queueLiveRefresh(ROUTER_GROUP, router);
    queueLiveRefresh({}, own);
    vi.advanceTimersByTime(LIVE_DEBOUNCE_MS);
    expect(router).toHaveBeenCalledTimes(1);
    expect(own).toHaveBeenCalledTimes(1);
  });
});

describe("echo of the window's own write", () => {
  it("a local refresh followed by the change event of the same write is one refresh", () => {
    const refreshes = vi.fn();
    // The tap: POST answers, the screen refreshes (and says so)...
    noteLocalRefresh();
    refreshes();
    // ...and the stream delivers the change that POST produced.
    vi.advanceTimersByTime(120);
    queueLiveRefresh(ROUTER_GROUP, refreshes);
    vi.advanceTimersByTime(LIVE_DEBOUNCE_MS * 2);
    expect(refreshes).toHaveBeenCalledTimes(1);
  });

  it("drops the live refresh that was already waiting when the local refresh happens (the event came first)", () => {
    const live = vi.fn();
    queueLiveRefresh(ROUTER_GROUP, live); // the echo arrives before the POST answers
    vi.advanceTimersByTime(100);
    noteLocalRefresh();
    vi.advanceTimersByTime(LIVE_DEBOUNCE_MS * 2);
    expect(live).not.toHaveBeenCalled();
  });

  it("refreshes for changes again once the echo window is over", () => {
    const live = vi.fn();
    noteLocalRefresh();
    expect(isEcho()).toBe(true);
    vi.advanceTimersByTime(ECHO_MS + 1);
    expect(isEcho()).toBe(false);
    queueLiveRefresh(ROUTER_GROUP, live);
    vi.advanceTimersByTime(LIVE_DEBOUNCE_MS);
    expect(live).toHaveBeenCalledTimes(1);
  });

  it("holds a change that arrives after the grace and refreshes once when the echo window closes", () => {
    const live = vi.fn();
    noteLocalRefresh();
    vi.advanceTimersByTime(GRACE_MS + 100); // someone else's change, not the echo
    queueLiveRefresh(ROUTER_GROUP, live);
    queueLiveRefresh(ROUTER_GROUP, live);
    vi.advanceTimersByTime(ECHO_MS - GRACE_MS - 100 - 10);
    expect(live).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20);
    expect(live).toHaveBeenCalledTimes(1);
  });

  it("a change inside the grace is the echo and leaves no trailing refresh", () => {
    const live = vi.fn();
    noteLocalRefresh();
    vi.advanceTimersByTime(GRACE_MS - 50);
    queueLiveRefresh(ROUTER_GROUP, live);
    vi.advanceTimersByTime(ECHO_MS * 2);
    expect(live).not.toHaveBeenCalled();
  });

  it("never swallows a reconnect or poll change, which carries what the stream missed", () => {
    const live = vi.fn();
    noteLocalRefresh();
    queueLiveRefresh(ROUTER_GROUP, live, LIVE_DEBOUNCE_MS, true);
    vi.advanceTimersByTime(LIVE_DEBOUNCE_MS);
    expect(live).toHaveBeenCalledTimes(1);
  });
});
