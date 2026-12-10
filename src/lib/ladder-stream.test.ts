import { describe, expect, it } from "vitest";
import { ladderEvents, ladderStartProblem, type LadderEvent } from "./ladder-stream";

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<LadderEvent[]> {
  const out: LadderEvent[] = [];
  for await (const e of ladderEvents(stream)) out.push(e);
  return out;
}

describe("ladderEvents", () => {
  it("reassembles lines split across chunks", async () => {
    const events = await collect(
      streamOf([
        '{"type":"row","row":{"sizeUsd":100}}\n{"type":"cap',
        'acity","capacity":{"rows":[]}}\n{"type":"error","code":"x","message":"y"}\n',
      ]),
    );
    expect(events.map((e) => e.type)).toEqual(["row", "capacity", "error"]);
  });

  it("ignores a blank line and a truncated trailing line", async () => {
    const events = await collect(streamOf(['{"type":"meta","startedAt":1,"sizes":[1],"engines":["onchain-dex"]}\n\n{"type":"row"']));
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe("meta");
  });

  it("throws on a malformed line rather than silently skipping it", async () => {
    await expect(collect(streamOf(['not json\n']))).rejects.toThrow();
  });
});

describe("ladderStartProblem", () => {
  it("prefers the route's own message", () => {
    expect(ladderStartProblem(429, "Two runs from your network are already going.")).toEqual({
      title: "Too many runs at once",
      detail: "Two runs from your network are already going.",
    });
  });

  it("turns a bare gateway status into a sentence that ends properly", () => {
    expect(ladderStartProblem(504).detail).toBe("The server didn’t answer in time (HTTP 504). Try again in a moment.");
    expect(ladderStartProblem(500, null).detail).toBe("The server hit an error (HTTP 500). Try again in a moment.");
  });

  it("punctuates a server message before adding the retry hint, and never doubles it", () => {
    expect(ladderStartProblem(500, "Quote provider unavailable").detail).toBe(
      "Quote provider unavailable. Try again in a moment.",
    );
    expect(ladderStartProblem(503, "Busy — retry shortly.").detail).toBe("Busy — retry shortly.");
  });

  it("does not suggest retrying a rejected request", () => {
    const p = ladderStartProblem(400, "Invalid scenario.");
    expect(p.title).toBe("The quote run was rejected");
    expect(p.detail).toBe("Invalid scenario.");
  });
});
