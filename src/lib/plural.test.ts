import { describe, expect, it } from "vitest";
import { plural } from "./plural";

describe("plural", () => {
  it("agrees the noun with the count", () => {
    expect(plural(1, "sounding")).toBe("1 sounding");
    expect(plural(0, "sounding")).toBe("0 soundings");
    expect(plural(12, "size")).toBe("12 sizes");
    expect(plural(2, "more pool")).toBe("2 more pools");
  });
});
