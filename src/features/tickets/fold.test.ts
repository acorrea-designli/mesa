// t280: what a ticket folds away.
import { describe, expect, it } from "vitest";
import type { SalidaStatus } from "@/lib/domain/types";
import { finishedSalidasLabel, finishedStepsLabel, foldLabel, olderVersionsLabel, splitSalidas } from "./fold";

const sal = (status: SalidaStatus) => ({ status });

describe("splitSalidas", () => {
  it("keeps every live status in view", () => {
    const live: SalidaStatus[] = ["draft", "pending", "scheduled", "sending", "queued_until_back", "failed", "draft_created"];
    const p = splitSalidas(live.map(sal));
    expect(p.live.map((s) => s.status)).toEqual(live);
    expect(p.finished).toEqual([]);
  });

  it("folds sent, withdrawn, denied, deleted and expired", () => {
    const done: SalidaStatus[] = ["sent", "withdrawn", "denied", "deleted", "expired"];
    const p = splitSalidas(done.map(sal));
    expect(p.live).toEqual([]);
    expect(p.finished.map((s) => s.status)).toEqual(done);
  });

  it("keeps the order inside each group", () => {
    const p = splitSalidas([{ id: "a", status: "sent" as const }, { id: "b", status: "pending" as const }, { id: "c", status: "denied" as const }, { id: "d", status: "failed" as const }]);
    expect(p.live.map((s) => s.id)).toEqual(["b", "d"]);
    expect(p.finished.map((s) => s.id)).toEqual(["a", "c"]);
  });
});

describe("labels", () => {
  it("counts the folded salidas and names only the kinds present", () => {
    expect(finishedSalidasLabel(["sent", "sent", "withdrawn"].map((s) => sal(s as SalidaStatus)))).toBe("3 enviadas/retiradas");
    expect(finishedSalidasLabel([sal("denied")])).toBe("1 denegadas");
    expect(finishedSalidasLabel([sal("expired"), sal("sent"), sal("deleted")])).toBe("3 enviadas/eliminadas/caducadas");
  });

  it("keeps the plan label of #77", () => {
    expect(finishedStepsLabel([{ state: "done" }, { state: "done" }, { state: "skipped" }])).toBe("3 hechos/saltados");
    expect(finishedStepsLabel([{ state: "rejected" }])).toBe("1 no hechos");
  });

  it("foldLabel ignores states it has no word for", () => {
    expect(foldLabel(["a", "b"], [["a", "x"]])).toBe("2 x");
  });

  it("pluralises older versions", () => {
    expect(olderVersionsLabel(1)).toBe("1 versión anterior");
    expect(olderVersionsLabel(3)).toBe("3 versiones anteriores");
  });
});
