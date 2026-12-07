import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changeFromRequest } from "./bus";
import { markStreamDown, markStreamUp, refreshIfUp, streamNeedsProbe } from "./useLive";
import { HOY_TYPES, TABLERO_TYPES } from "@/features/hoy/useLive";
import { SALIDAS_TYPES, TICKETS_TYPES } from "@/features/salidas/live";
import { COUNT_TYPES } from "@/components/shell/counts";

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  markStreamUp();
});
afterEach(() => {
  vi.unstubAllGlobals();
  markStreamUp();
});

describe("refreshIfUp", () => {
  it("refreshes straight away, without a /api/health probe, while the stream is up", () => {
    const refresh = vi.fn();
    refreshIfUp(refresh);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("after the stream was down it probes first, refreshes when Mesa answers and stops probing", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    const refresh = vi.fn();
    markStreamDown();
    refreshIfUp(refresh);
    expect(refresh).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/health");
    expect(streamNeedsProbe()).toBe(false);

    refreshIfUp(refresh);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never refreshes while Mesa is down: a failed router.refresh() would navigate the tab to the error page", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const refresh = vi.fn();
    markStreamDown();
    refreshIfUp(refresh);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(refresh).not.toHaveBeenCalled();
    expect(streamNeedsProbe()).toBe(true); // the next one probes again

    fetchMock.mockResolvedValue({ ok: false, status: 502 });
    refreshIfUp(refresh);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await Promise.resolve();
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("entity types of the live refreshes", () => {
  const type = (method: string, path: string) => changeFromRequest(method, `http://x${path}`)?.entityType ?? "";

  it("each screen listens to the writes that change what it shows", () => {
    // Hoy
    for (const t of [type("PATCH", "/api/items/it_1"), type("POST", "/api/tasks/ta_1/move"), type("POST", "/api/tickets/t1/messages"), type("POST", "/api/approvals/ap_1/approve"), type("POST", "/api/salidas/sa_1/transition"), type("POST", "/api/reviews/rv_1/close"), type("POST", "/api/reminders/rm_1/done"), type("POST", "/api/ignored-projects"), type("PUT", "/api/lead/focus"), type("POST", "/api/questions/q1/withdraw")]) {
      expect(HOY_TYPES).toContain(t);
    }
    // Tablero
    // (ticket and team: the owner chip of a card comes from its ticket and the ticket's team)
    for (const t of [type("POST", "/api/tasks"), type("PATCH", "/api/tasks/ta_1"), type("POST", "/api/items/upsert"), type("POST", "/api/ignored-projects"), type("POST", "/api/tickets/t1/transition"), type("POST", "/api/team")]) {
      expect(TABLERO_TYPES).toContain(t);
    }
    // Tickets
    for (const t of [type("POST", "/api/tickets/t1/messages"), type("POST", "/api/handoffs"), type("POST", "/api/team"), type("POST", "/api/approvals/ap_1/deny"), type("POST", "/api/salidas/sa_1/edit"), type("POST", "/api/reviews/rv_1/actions"), type("POST", "/api/tickets/t1/plan/approve"), type("POST", "/api/actions/ac_1")]) {
      expect(TICKETS_TYPES).toContain(t);
    }
    // Salidas
    for (const t of [type("POST", "/api/reviews/rv_1/actions"), type("POST", "/api/salidas/sa_1/versions"), type("POST", "/api/salidas/sa_1/transition"), type("POST", "/api/tickets/t1/messages"), type("POST", "/api/handoffs"), type("POST", "/api/chips")]) {
      expect(SALIDAS_TYPES).toContain(t);
    }
    expect(SALIDAS_TYPES).toContain("source"); // "a source is down" notice
  });

  it("changes a screen does not show do not refresh it", () => {
    expect(HOY_TYPES).not.toContain("agent");
    expect(HOY_TYPES).not.toContain("proyectos");
    expect(TABLERO_TYPES).not.toContain("source");
    expect(TICKETS_TYPES).not.toContain("source");
    expect(TICKETS_TYPES).not.toContain("task");
    expect(SALIDAS_TYPES).not.toContain("task");
    expect(COUNT_TYPES).not.toContain("agent");
    expect(SALIDAS_TYPES).not.toContain("item");
  });
});
