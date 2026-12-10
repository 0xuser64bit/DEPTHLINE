import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readRecents, rememberRecent } from "./recents";

const KEY = "depthline.recent.v1";
const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

describe("recents", () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    const localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    (globalThis as { window?: unknown }).window = { localStorage };
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("drops damaged entries instead of handing them to the page", () => {
    store.set(
      KEY,
      JSON.stringify([
        null,
        "junk",
        { mint: "../../api/quote", symbol: "X", at: 1 },
        { mint: WIF, symbol: { evil: true }, name: 7, at: 2 },
        { mint: JUP, symbol: "  ", name: " Jupiter ", at: Number.NaN },
        { mint: JUP, symbol: "  ", name: " Jupiter ", at: 3 },
      ]),
    );
    expect(readRecents()).toEqual([
      { mint: WIF, symbol: null, name: null, at: 2 },
      { mint: JUP, symbol: null, name: "Jupiter", at: 3 },
    ]);
  });

  it("reads nothing from storage that is not a list", () => {
    store.set(KEY, "{not json");
    expect(readRecents()).toEqual([]);
    store.set(KEY, JSON.stringify({ mint: JUP }));
    expect(readRecents()).toEqual([]);
  });

  it("keeps the most recent visit first, once per mint", () => {
    rememberRecent({ mint: JUP, symbol: "JUP" });
    rememberRecent({ mint: WIF, symbol: "WIF" });
    rememberRecent({ mint: JUP, symbol: "JUP" });
    expect(readRecents().map((r) => r.mint)).toEqual([JUP, WIF]);
  });
});
