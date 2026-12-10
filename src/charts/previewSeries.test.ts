import { describe, expect, it } from "vitest";
import {
  generatePreviewSeries,
  parseAxisPair,
  parseHeroGoal,
  parseOptionalNumber,
  previewRandomForCustomNumeric,
} from "./previewSeries";
import { isoAtDaysAgo } from "../utils/dates";

describe("generatePreviewSeries", () => {
  const random = (rng: () => number) => Math.round(rng() * 100);

  it("gives the same series for the same seed", () => {
    expect(generatePreviewSeries(random, 7, "m1")).toEqual(
      generatePreviewSeries(random, 7, "m1"),
    );
  });

  it("gives a different series for a different seed", () => {
    expect(generatePreviewSeries(random, 7, "m1")).not.toEqual(
      generatePreviewSeries(random, 7, "m2"),
    );
  });

  it("has one value per day, ending today, with no empty days", () => {
    const series = generatePreviewSeries(random, 14, "m1");
    expect(series).toHaveLength(14);
    expect(series[0].date).toBe(isoAtDaysAgo(13));
    expect(series[13].date).toBe(isoAtDaysAgo(0));
    for (const point of series) {
      expect(typeof point.value).toBe("number");
      expect(Number.isFinite(point.value)).toBe(true);
    }
  });
});

describe("previewRandomForCustomNumeric", () => {
  it("keeps values from 40% to 90% of the axis, rounded to the decimals", () => {
    const random = previewRandomForCustomNumeric(0, 200, 0);
    const series = generatePreviewSeries(random, 365, "range");
    for (const { value } of series) {
      expect(value).toBeGreaterThanOrEqual(80);
      expect(value).toBeLessThanOrEqual(180);
      expect(Number.isInteger(value)).toBe(true);
    }
  });

  it("does not round when no decimals are given (time metrics)", () => {
    // An hour axis of 0 to 0.01 (36 seconds): rounding to 1 decimal
    // would make every value 0.
    const random = previewRandomForCustomNumeric(0, 0.01, undefined);
    const series = generatePreviewSeries(random, 30, "time");
    for (const { value } of series) {
      expect(value).toBeGreaterThanOrEqual(0.004);
      expect(value).toBeLessThanOrEqual(0.009);
    }
  });

  it("does not round when rounding would move values out of the sample band", () => {
    // With 0 decimals, an axis of 0.1 to 0.2 would round every value to 0.
    const random = previewRandomForCustomNumeric(0.1, 0.2, 0);
    const series = generatePreviewSeries(random, 30, "frac");
    for (const { value } of series) {
      expect(value).toBeGreaterThanOrEqual(0.14);
      expect(value).toBeLessThanOrEqual(0.19);
    }
  });

  it("rounds to the given decimals", () => {
    const random = previewRandomForCustomNumeric(0, 1, 2);
    const series = generatePreviewSeries(random, 30, "dec");
    for (const { value } of series) {
      expect(Math.round(value * 100) / 100).toBe(value);
    }
  });
});

describe("parseOptionalNumber", () => {
  it.each([
    ["", undefined],
    ["  ", undefined],
    ["abc", undefined],
    ["0", 0],
    ["12.5", 12.5],
    [" 7 ", 7],
  ])("parses %j as %j", (text, expected) => {
    expect(parseOptionalNumber(text)).toBe(expected);
  });
});

describe("parseAxisPair", () => {
  it("returns a complete pair the right way around", () => {
    expect(parseAxisPair("200", "0", true)).toEqual({ top: 200, bottom: 0 });
  });

  it.each([
    ["200", ""],
    ["", "0"],
    ["200", "  "],
    ["  ", "  "],
    ["abc", "0"],
  ])("rejects a half-blank or non-number pair (%j, %j)", (top, bottom) => {
    expect(parseAxisPair(top, bottom, true)).toBeUndefined();
  });

  it("rejects a reversed or equal pair on an ascending axis", () => {
    expect(parseAxisPair("0", "200", true)).toBeUndefined();
    expect(parseAxisPair("5", "5", true)).toBeUndefined();
  });

  it("rejects a pair too far apart to subtract", () => {
    expect(parseAxisPair("1e308", "-1e308", true)).toBeUndefined();
  });

  it("wants top below bottom on an upside-down axis", () => {
    expect(parseAxisPair("1", "8", false)).toEqual({ top: 1, bottom: 8 });
    expect(parseAxisPair("8", "1", false)).toBeUndefined();
  });
});

describe("parseHeroGoal", () => {
  it("returns undefined when both are blank", () => {
    expect(parseHeroGoal("  ", "")).toBeUndefined();
  });

  it("returns the trimmed name and the value", () => {
    expect(parseHeroGoal(" Lamar ", "4.34")).toEqual({ heroName: "Lamar", heroGoalRaw: 4.34 });
  });

  it("names the missing half", () => {
    expect(() => parseHeroGoal("Lamar", "")).toThrow("Add the hero's goal.");
    expect(() => parseHeroGoal("", "4.34")).toThrow("Add the hero's name.");
  });

  it("rejects a value that isn't a number", () => {
    expect(() => parseHeroGoal("Lamar", "abc")).toThrow("Hero goal must be a number.");
  });
});
