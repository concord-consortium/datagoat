import { describe, expect, it } from "vitest";
import { METRIC_CATEGORY_LABELS, METRIC_CATEGORY_ORDER } from "./category";

describe("metric categories", () => {
  it("maps each type to its user-facing label", () => {
    expect(METRIC_CATEGORY_LABELS.health).toBe("Wellness");
    expect(METRIC_CATEGORY_LABELS.performance).toBe("Performance");
    expect(METRIC_CATEGORY_LABELS.competition).toBe("Competition");
  });

  it("lists the categories as Wellness, Performance, Competition", () => {
    expect(METRIC_CATEGORY_ORDER.map((t) => METRIC_CATEGORY_LABELS[t])).toEqual(
      ["Wellness", "Performance", "Competition"],
    );
  });
});
