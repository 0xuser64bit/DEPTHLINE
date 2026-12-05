import { describe, expect, it } from "vitest";
import { acquireLadderSlot, ladderInUse, checkInbound } from "./rate";

describe("ladder slots", () => {
  it("enforces the per-IP concurrency limit", () => {
    const a = acquireLadderSlot("slot-test-1");
    const b = acquireLadderSlot("slot-test-1");
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(acquireLadderSlot("slot-test-1")).toBeNull();
    expect(ladderInUse("slot-test-1")).toBe(2);
    a!.release();
    b!.release();
  });

  it("release is idempotent and frees exactly one slot", () => {
    const a = acquireLadderSlot("slot-test-2")!;
    const b = acquireLadderSlot("slot-test-2")!;
    a.release();
    a.release();
    expect(ladderInUse("slot-test-2")).toBe(1);
    const c = acquireLadderSlot("slot-test-2");
    expect(c).not.toBeNull();
    expect(acquireLadderSlot("slot-test-2")).toBeNull();
    b.release();
    c!.release();
    expect(ladderInUse("slot-test-2")).toBe(0);
  });

  it("slots are independent per IP", () => {
    const a = acquireLadderSlot("slot-test-3a")!;
    const b = acquireLadderSlot("slot-test-3a")!;
    expect(acquireLadderSlot("slot-test-3b")).not.toBeNull();
    a.release();
    b.release();
  });
});

describe("inbound limiter", () => {
  it("rejects after the burst capacity drains", () => {
    const ip = "inbound-burst-test";
    for (let i = 0; i < 45; i++) expect(checkInbound(ip).ok).toBe(true);
    const blocked = checkInbound(ip);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterS).toBeGreaterThanOrEqual(1);
  });
});
