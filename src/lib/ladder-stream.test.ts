import { describe, expect, it } from "vitest";
import { ladderEvents, type LadderEvent } from "./ladder-stream";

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
