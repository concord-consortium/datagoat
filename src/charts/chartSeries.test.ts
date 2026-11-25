import { describe, it, expect, afterEach } from "vitest";
import {
  lookupGoalLine,
  buildAlignedSeries,
  computeAverage,
  buildPeriodSeries,
  computeTrend,
} from "./chartSeries";
import { setMetricOverrides } from "./metricChartConfig";
import { emptyHealthEntry, type HealthEntry, type PerformanceEntry } from "../types/data";
import { isoAtDaysAgo } from "../utils/dates";

describe("lookupGoalLine", () => {
  it("returns the per-profile goal for sleepEfficiency", () => {
    expect(lookupGoalLine("sleepEfficiency", "Male/Strength and Power")).toBe(
      75
    );
    expect(lookupGoalLine("sleepEfficiency", "Female/Endurance")).toBe(75);
    expect(lookupGoalLine("sleepEfficiency", "Male/Endurance")).toBe(80);
  });

  it("falls back to the static config goal for hydration", () => {
    expect(lookupGoalLine("hydration", "Male/Strength and Power")).toBe(3);
    expect(lookupGoalLine("hydration", "Female/Endurance")).toBe(3);
  });

  it("returns the per-profile goal for competition metrics that have one", () => {
    expect(lookupGoalLine("goals", "Male/Strength and Power")).toBe(1);
    expect(lookupGoalLine("assists", "Female/Endurance")).toBe(2);
    expect(lookupGoalLine("yards", "Male/Endurance")).toBe(50);
    expect(lookupGoalLine("tackles", "Female/Strength and Power")).toBe(5);
  });

  it("returns undefined for competition metrics intentionally without a goal", () => {
    expect(lookupGoalLine("wins", "Male/Strength and Power")).toBeUndefined();
    expect(lookupGoalLine("losses", "Female/Endurance")).toBeUndefined();
  });
});

describe("buildAlignedSeries", () => {
  function makeHealthEntry(daysAgo: number, hydration?: number): HealthEntry {
    return {
      ...emptyHealthEntry(isoAtDaysAgo(daysAgo)),
      ...(hydration !== undefined ? { hydration } : {}),
    };
  }

  it("emits one entry per day in the range, oldest first, today last", () => {
    const out = buildAlignedSeries({
      type: "health",
      metricId: "hydration",
      healthEntries: [],
      competitionEntries: [],
      rangeDays: 7,
    });
    expect(out).toHaveLength(7);
    expect(out[0].date).toBe(isoAtDaysAgo(6));
    expect(out[6].date).toBe(isoAtDaysAgo(0));
  });

  it("returns null for days without an entry", () => {
    const out = buildAlignedSeries({
      type: "health",
      metricId: "hydration",
      healthEntries: [],
      competitionEntries: [],
      rangeDays: 7,
    });
    expect(out.every((d) => d.value === null)).toBe(true);
  });

  it("populates values from health entries and leaves other days null", () => {
    const out = buildAlignedSeries({
      type: "health",
      metricId: "hydration",
      healthEntries: [makeHealthEntry(2, 3), makeHealthEntry(0, 5)],
      competitionEntries: [],
      rangeDays: 7,
    });
    expect(out[4].value).toBe(3); // 2 days ago at index (rangeDays - 1) - 2 = 4
    expect(out[5].value).toBeNull();
    expect(out[6].value).toBe(5);
    expect(out.slice(0, 4).every((d) => d.value === null)).toBe(true);
  });

  it("treats missing hydration value as 'not logged' (consistent with buildSeries semantics)", () => {
    const out = buildAlignedSeries({
      type: "health",
      metricId: "hydration",
      healthEntries: [makeHealthEntry(1), makeHealthEntry(0, 4)],
      competitionEntries: [],
      rangeDays: 3,
    });
    expect(out[1].value).toBeNull(); // undefined → "not logged" → null
    expect(out[2].value).toBe(4);
  });

  it("preserves zero values for competition metrics (0 is a valid score)", () => {
    const out = buildAlignedSeries({
      type: "competition",
      metricId: "goals",
      healthEntries: [],
      competitionEntries: [
        { date: isoAtDaysAgo(1), metrics: { goals: 0 } },
        { date: isoAtDaysAgo(0), metrics: { goals: 2 } },
      ] as any,
      rangeDays: 3,
    });
    expect(out[1].value).toBe(0);
    expect(out[2].value).toBe(2);
  });

  it("reads health custom-metric values from entry.customMetrics", () => {
    // Custom health ids fall through readHealthMetric's switch to
    // a customMetrics lookup. Without that branch (the bug Copilot
    // flagged), the chart series would be all-null for any health
    // custom metric.
    const e0 = {
      ...emptyHealthEntry(isoAtDaysAgo(1)),
      customMetrics: { c_stretch: 30 },
    };
    const e1 = {
      ...emptyHealthEntry(isoAtDaysAgo(0)),
      customMetrics: { c_stretch: 45 },
    };
    const out = buildAlignedSeries({
      type: "health",
      metricId: "c_stretch",
      healthEntries: [e0, e1],
      competitionEntries: [],
      rangeDays: 3,
    });
    expect(out[1].value).toBe(30);
    expect(out[2].value).toBe(45);
  });

  it("preserves a logged zero for a health custom metric (DGT-53)", () => {
    const entry = {
      ...emptyHealthEntry(isoAtDaysAgo(0)),
      customMetrics: { c_stretch: 0 },
    };
    const out = buildAlignedSeries({
      type: "health",
      metricId: "c_stretch",
      healthEntries: [entry],
      competitionEntries: [],
      rangeDays: 1,
    });
    expect(out[0].value).toBe(0);
  });

  it("treats a missing customMetrics key as 'not logged' (DGT-53)", () => {
    const entry = emptyHealthEntry(isoAtDaysAgo(0));
    const out = buildAlignedSeries({
      type: "health",
      metricId: "c_stretch",
      healthEntries: [entry],
      competitionEntries: [],
      rangeDays: 1,
    });
    expect(out[0].value).toBeNull();
  });

  it("preserves a logged zero for a built-in health metric (DGT-53)", () => {
    const entry = {
      ...emptyHealthEntry(isoAtDaysAgo(0)),
      sleepTime: 0,
    };
    const out = buildAlignedSeries({
      type: "health",
      metricId: "sleepTime",
      healthEntries: [entry],
      competitionEntries: [],
      rangeDays: 1,
    });
    expect(out[0].value).toBe(0);
  });

  it("flows negative health custom values through unchanged", () => {
    // Customs with `yBottomRaw < 0` (e.g. a score-differential
    // metric) need negative values to reach the chart. The
    // readHealthMetric branch uses `Number.isFinite` so any finite
    // number (including 0 and negatives) flows through.
    const entry = {
      ...emptyHealthEntry(isoAtDaysAgo(0)),
      customMetrics: { c_diff: -3 },
    };
    const out = buildAlignedSeries({
      type: "health",
      metricId: "c_diff",
      healthEntries: [entry],
      competitionEntries: [],
      rangeDays: 1,
    });
    expect(out[0].value).toBe(-3);
  });
});

describe("computeAverage", () => {
  const sample = [
    { value: 1 },
    { value: null },
    { value: 3 },
    { value: 5 },
  ];

  it("filters nulls by default — averages only the days with data", () => {
    expect(computeAverage(sample)).toBe((1 + 3 + 5) / 3);
  });

  it("returns undefined when there are no filled values (default mode)", () => {
    expect(computeAverage([{ value: null }, { value: null }])).toBeUndefined();
    expect(computeAverage([])).toBeUndefined();
  });

  it("treats nulls as 0 when nullsCountAsZero is true", () => {
    // (1 + 0 + 3 + 5) / 4 = 2.25
    expect(
      computeAverage(sample, { nullsCountAsZero: true }),
    ).toBe((1 + 0 + 3 + 5) / 4);
  });

  it("returns undefined for an empty series even with nullsCountAsZero", () => {
    expect(computeAverage([], { nullsCountAsZero: true })).toBeUndefined();
  });

  it("returns 0 when every value is null and nullsCountAsZero is true", () => {
    expect(
      computeAverage([{ value: null }, { value: null }], {
        nullsCountAsZero: true,
      }),
    ).toBe(0);
  });
});

describe("lookupGoalLine with metric overrides", () => {
  afterEach(() => {
    setMetricOverrides({});
  });

  it("an override goal beats a profile-keyed goal", () => {
    const profileGoal = lookupGoalLine("leanMass", "Male/Strength and Power");
    expect(typeof profileGoal).toBe("number");
    setMetricOverrides({ leanMass: { goalRaw: 88 } });
    expect(lookupGoalLine("leanMass", "Male/Strength and Power")).toBe(88);
  });

  it("an override goal beats a static config goal", () => {
    expect(lookupGoalLine("hydration", "Male/Endurance")).toBe(3);
    setMetricOverrides({ hydration: { goalRaw: 2 } });
    expect(lookupGoalLine("hydration", "Male/Endurance")).toBe(2);
  });

  it("falls through to the normal resolution when no override is set", () => {
    expect(lookupGoalLine("hydration", "Male/Endurance")).toBe(3);
  });
});

// Wednesday 2026-11-25, local time.
const TODAY = new Date(2026, 10, 25);

function perf(date: string, v: number): PerformanceEntry {
  return { version: 1, date, metrics: { fortyYardDash: v } } as PerformanceEntry;
}

function periodArgs(
  entries: PerformanceEntry[],
  period: "daily" | "weekly" | "monthly" | "yearly" | "irregular",
) {
  return {
    type: "performance" as const,
    metricId: "fortyYardDash",
    healthEntries: [],
    competitionEntries: [],
    performanceEntries: entries,
    period,
    today: TODAY,
  };
}

describe("buildPeriodSeries", () => {
  it("weekly: 7 Sunday-start weeks, oldest first, latest entry per week", () => {
    const out = buildPeriodSeries(
      periodArgs([perf("2026-11-23", 5.1), perf("2026-11-24", 5.0), perf("2026-11-10", 5.4)], "weekly"),
    );
    expect(out.map((d) => d.date)).toEqual([
      "2026-10-11", "2026-10-18", "2026-10-25", "2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22",
    ]);
    expect(out.map((d) => d.value)).toEqual([null, null, null, null, 5.4, null, 5.0]);
  });

  it("weekly: a Saturday entry belongs to the week that started the previous Sunday", () => {
    const out = buildPeriodSeries(periodArgs([perf("2026-11-21", 4.9)], "weekly"));
    expect(out[5]).toEqual({ date: "2026-11-15", value: 4.9 });
  });

  it("monthly: 7 calendar months ending with the current month", () => {
    const out = buildPeriodSeries(periodArgs([perf("2026-06-15", 5.5), perf("2026-11-02", 5.2)], "monthly"));
    expect(out.map((d) => d.date)).toEqual([
      "2026-05-01", "2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01",
    ]);
    expect(out.map((d) => d.value)).toEqual([null, 5.5, null, null, null, null, 5.2]);
  });

  it("yearly: 7 calendar years ending with the current year", () => {
    const out = buildPeriodSeries(periodArgs([perf("2025-03-01", 6.0)], "yearly"));
    expect(out[0].date).toBe("2020-01-01");
    expect(out[6].date).toBe("2026-01-01");
    expect(out[5].value).toBe(6.0);
  });

  it("irregular: last 7 entries by date, padded at the front when fewer", () => {
    const out = buildPeriodSeries(
      periodArgs([perf("2026-01-05", 5.6), perf("2026-03-09", 5.3), perf("2026-02-01", 5.4)], "irregular"),
    );
    expect(out).toHaveLength(7);
    expect(out.slice(0, 4).every((d) => d.value === null)).toBe(true);
    expect(out.slice(4).map((d) => d.value)).toEqual([5.6, 5.4, 5.3]);
    expect(new Set(out.map((d) => d.date)).size).toBe(7);
  });

  it("irregular: keeps only the 7 most recent of more entries", () => {
    const entries = Array.from({ length: 9 }, (_, i) => perf(`2026-0${i + 1}-01`, i));
    const out = buildPeriodSeries(periodArgs(entries, "irregular"));
    expect(out.map((d) => d.value)).toEqual([2, 3, 4, 5, 6, 7, 8]);
  });

  it("daily: delegates to the 7-day aligned series", () => {
    const out = buildPeriodSeries(periodArgs([], "daily"));
    expect(out).toHaveLength(7);
    expect(out.every((d) => d.value === null)).toBe(true);
  });

  it("no data: 7 null slots for every period", () => {
    for (const p of ["weekly", "monthly", "yearly", "irregular"] as const) {
      const out = buildPeriodSeries(periodArgs([], p));
      expect(out).toHaveLength(7);
      expect(out.every((d) => d.value === null)).toBe(true);
    }
  });
});

describe("computeTrend", () => {
  const s = (...vals: Array<number | null>) => vals.map((value, i) => ({ date: `d${i}`, value }));
  const UP_AXIS = { yTopRaw: 100, yBottomRaw: 0 };

  it("none with fewer than 2 data points", () => {
    expect(computeTrend(s(null, 5, null), UP_AXIS)).toEqual({ kind: "none" });
  });

  it("better + up arrow when the second half rises on a higher-is-better metric", () => {
    expect(computeTrend(s(40, 40, 60, 60), UP_AXIS)).toEqual({ kind: "better", arrow: "▲", pct: 50 });
  });

  it("worse + down arrow when it falls", () => {
    expect(computeTrend(s(80, 80, 60, 60), UP_AXIS)).toEqual({ kind: "worse", arrow: "▼", pct: 25 });
  });

  it("lower-is-better: a falling value is better, arrow still shows the raw direction", () => {
    const hydration = { yTopRaw: 1, yBottomRaw: 8, lowerIsBetter: true };
    expect(computeTrend(s(6, 6, 3, 3), hydration)).toEqual({ kind: "better", arrow: "▼", pct: 50 });
  });

  it("lower-is-better: a rising value is worse", () => {
    const hydration = { yTopRaw: 1, yBottomRaw: 8, lowerIsBetter: true };
    expect(computeTrend(s(2, 2, 4, 4), hydration)).toEqual({ kind: "worse", arrow: "▲", pct: 100 });
  });

  it("steady when the change is under 1% of the axis span", () => {
    expect(computeTrend(s(50, 50.5), UP_AXIS)).toEqual({ kind: "steady" });
  });

  it("steady when the change rounds to 0%, even past 1% of the span", () => {
    expect(computeTrend(s(60, 60, 60.25, 60.25), { yTopRaw: 20, yBottomRaw: 0 })).toEqual({ kind: "steady" });
  });

  it("a zero first-half average gives direction with no magnitude", () => {
    expect(computeTrend(s(0, 0, 2, 3), UP_AXIS)).toEqual({ kind: "better", arrow: "▲" });
  });

  it("odd point counts put the middle point in the first half", () => {
    // halves [10, 20] and [30] -> 15 vs 30
    expect(computeTrend(s(10, 20, 30), UP_AXIS)).toEqual({ kind: "better", arrow: "▲", pct: 100 });
  });
});
