import { describe, it, expect } from "vitest";
import { rangeForPeriod } from "./timeRanges";

describe("rangeForPeriod", () => {
  it("maps each cadence to a range that shows several entries", () => {
    expect(rangeForPeriod("daily")).toBe("7d");
    expect(rangeForPeriod("weekly")).toBe("3mo");
    expect(rangeForPeriod("monthly")).toBe("3mo");
    expect(rangeForPeriod("yearly")).toBe("3mo");
    expect(rangeForPeriod("irregular")).toBe("3mo");
  });
});
