import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import {
  lookupGoalLine,
  buildAlignedSeries,
  computeAverage,
  buildPeriodSeries,
  periodWindowValues,
  computeTrend,
  describeHeroGoal,
  goalAttainment,
  describeGoalAttainment,
  formatConfigValue,
  readHealthMetric,
  withGameValues,
  gameSeries,
  isPaired,
  trendSeries,
  describePairedAverages,
  goalAttainmentLines,
  describeYesNo,
  recentAnswerSeries,
} from "./chartSeries";
import { setMetricOverrides } from "./metricChartConfig";
import { emptyHealthEntry, type CompetitionEntry, type HealthEntry, type PerformanceEntry } from "../types/data";
import { isoAtDaysAgo } from "../utils/dates";

describe("lookupGoalLine", () => {
  it("returns the recommended 85% sleepEfficiency goal for every profile", () => {
    expect(lookupGoalLine("sleepEfficiency", "Male/Strength and Power")).toBe(85);
    expect(lookupGoalLine("sleepEfficiency", "Female/Endurance")).toBe(85);
    expect(lookupGoalLine("sleepEfficiency", "Male/Endurance")).toBe(85);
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
  };
}

describe("buildPeriodSeries", () => {
  // Wednesday 2026-11-25, local time.
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 25, 12));
  });
  afterEach(() => vi.useRealTimers());

  it("weekly: 7 seven-day periods ending today, oldest first, average of each period", () => {
    const out = buildPeriodSeries(
      periodArgs([perf("2026-11-23", 5.1), perf("2026-11-24", 5.0), perf("2026-11-10", 5.4)], "weekly"),
    );
    expect(out.map((d) => d.date)).toEqual([
      "2026-10-14", "2026-10-21", "2026-10-28", "2026-11-04", "2026-11-11", "2026-11-18", "2026-11-25",
    ]);
    expect(out.map((d) => d.value)).toEqual([null, null, null, null, 5.4, null, 5.05]);
  });

  it("weekly: a period's last day is in it, the next day starts the next period", () => {
    const out = buildPeriodSeries(periodArgs([perf("2026-11-18", 4.9), perf("2026-11-19", 4.8)], "weekly"));
    expect(out[5]).toEqual({ date: "2026-11-18", value: 4.9 });
    expect(out[6]).toEqual({ date: "2026-11-25", value: 4.8 });
  });

  it("periodWindowValues: every logged value inside the 7 weekly periods", () => {
    const out = periodWindowValues(
      periodArgs([perf("2026-11-23", 5.1), perf("2026-11-24", 5.0), perf("2026-10-07", 9.9)], "weekly"),
    );
    // 2026-10-07 is before the oldest period starts (after 2026-10-07).
    expect(out.map((d) => d.value).sort()).toEqual([5, 5.1]);
  });

  it("monthly: 7 month-long periods ending today", () => {
    const out = buildPeriodSeries(periodArgs([perf("2026-06-15", 5.5), perf("2026-11-02", 5.2)], "monthly"));
    expect(out.map((d) => d.date)).toEqual([
      "2026-05-25", "2026-06-25", "2026-07-25", "2026-08-25", "2026-09-25", "2026-10-25", "2026-11-25",
    ]);
    expect(out.map((d) => d.value)).toEqual([null, 5.5, null, null, null, null, 5.2]);
  });

  it("monthly: a period ends on the last day of a shorter month", () => {
    vi.setSystemTime(new Date(2026, 2, 31, 12));
    const out = buildPeriodSeries(periodArgs([], "monthly"));
    expect(out.map((d) => d.date)).toEqual([
      "2025-09-30", "2025-10-31", "2025-11-30", "2025-12-31", "2026-01-31", "2026-02-28", "2026-03-31",
    ]);
  });

  it("yearly: 7 year-long periods ending today", () => {
    const out = buildPeriodSeries(periodArgs([perf("2025-03-01", 6.0)], "yearly"));
    expect(out[0].date).toBe("2020-11-25");
    expect(out[6].date).toBe("2026-11-25");
    expect(out[5].value).toBe(6.0);
  });

  it("irregular: the main chart's year, ending today, in 7 periods", () => {
    const out = buildPeriodSeries(
      periodArgs([perf(isoAtDaysAgo(400), 5.9), perf(isoAtDaysAgo(330), 5.6), perf(isoAtDaysAgo(0), 5.3)], "irregular"),
    );
    expect(out.map((d) => d.date)).toEqual([313, 261, 209, 156, 104, 52, 0].map(isoAtDaysAgo));
    expect(out.map((d) => d.value)).toEqual([5.6, null, null, null, null, null, 5.3]);
  });

  it("irregular: a bar averages every entry in its period", () => {
    const out = buildPeriodSeries(
      periodArgs([perf(isoAtDaysAgo(14), 4), perf(isoAtDaysAgo(7), 6), perf(isoAtDaysAgo(0), 5)], "irregular"),
    );
    expect(out[6].value).toBe(5);
  });

  it("daily: the 7 days ending today", () => {
    const out = buildPeriodSeries(periodArgs([perf("2026-11-25", 5.0)], "daily"));
    expect(out.map((d) => d.date)).toEqual([6, 5, 4, 3, 2, 1, 0].map(isoAtDaysAgo));
    expect(out[6].value).toBe(5.0);
  });

  it("no data: 7 null slots for every period", () => {
    for (const p of ["daily", "weekly", "monthly", "yearly", "irregular"] as const) {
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

describe("describeHeroGoal", () => {
  afterEach(() => setMetricOverrides({}));

  it("names the hero and formats the value with the metric's unit", () => {
    setMetricOverrides({ leanMass: { heroName: "Coach", heroGoalRaw: 70 } });
    expect(describeHeroGoal("leanMass")).toBe("Hero goal: Coach, 70 kg.");
  });

  it("returns null without a hero", () => {
    setMetricOverrides({});
    expect(describeHeroGoal("leanMass")).toBeNull();
  });
});

const day = (value: number | null, i: number) => ({ date: `2026-01-0${i + 1}`, value });
const days = (...v: Array<number | null>) => v.map(day);

describe("goalAttainment", () => {
  it("counts logged days only and rounds to a whole percent", () => {
    expect(goalAttainment(days(5, 6, null, 2, 7, null), 5, {})).toEqual({
      status: "ok", goalRaw: 5, met: 3, total: 4, percent: 75,
    });
  });
  it("respects lower-is-better", () => {
    expect(goalAttainment(days(4.3, 4.6, 4.5), 4.5, { lowerIsBetter: true })).toMatchObject({ met: 2, total: 3, percent: 67 });
  });
  it("leaves blank days out", () => {
    expect(goalAttainment(days(100, null, 0), 80, {})).toMatchObject({ met: 1, total: 2, percent: 50 });
  });
  it("takes Yes as the goal for a Y/N metric with none stored", () => {
    expect(goalAttainment(days(1, 0, 1, 1), undefined, { isYesNo: true })).toMatchObject({ goalRaw: 1, percent: 75 });
  });
  it("reports no goal and no entries", () => {
    expect(goalAttainment(days(5), undefined, {})).toEqual({ status: "noGoal" });
    expect(goalAttainment(days(null, null), 5, {})).toEqual({ status: "noEntries", goalRaw: 5 });
  });
  it("shows 100% only when every day met the goal, and 0% only when none did", () => {
    const run = (met: number, missed: number) =>
      days(...Array<number>(met).fill(5), ...Array<number>(missed).fill(0));
    expect(goalAttainment(run(199, 1), 5, {})).toMatchObject({ percent: 99 });
    expect(goalAttainment(run(1, 200), 5, {})).toMatchObject({ percent: 1 });
    expect(goalAttainment(run(3, 0), 5, {})).toMatchObject({ percent: 100 });
    expect(goalAttainment(run(0, 3), 5, {})).toMatchObject({ percent: 0 });
  });
});

describe("describeGoalAttainment", () => {
  const config = { formatValue: (v: number) => `${v}`, unit: "kg", avgDecimals: 1 };
  it("states the goal and the percentage", () => {
    expect(describeGoalAttainment(config, days(70, 60), 65)).toBe("Goal of 65 kg achieved 50% of days this period.");
  });
  it("states the empty cases", () => {
    expect(describeGoalAttainment(config, days(70), undefined)).toBe("No goal set.");
    expect(describeGoalAttainment(config, days(null), 65)).toBe("No entries.");
  });
});

describe("formatConfigValue", () => {
  it("rounds, formats and appends the unit", () => {
    expect(formatConfigValue({ formatValue: (v) => `${v}`, unit: "kg", avgDecimals: 1 }, 65.04)).toBe("65 kg");
  });
});

describe("readHealthMetric for availability", () => {
  const entry = (availability: HealthEntry["availability"]): HealthEntry => ({
    ...emptyHealthEntry("2026-12-01"),
    availability,
  });

  it("reads participation as 100 or 0 for each side", () => {
    const e = entry({ practiceHeld: true, practiceParticipation: true, gameHeld: true, gameParticipation: false });
    expect(readHealthMetric(e, "availability")).toBe(100);
    expect(readHealthMetric(e, "availabilityGame")).toBe(0);
  });

  it("is not logged when there was no event or no answer", () => {
    const e = entry({ practiceHeld: false, practiceParticipation: true, gameHeld: true });
    expect(readHealthMetric(e, "availability")).toBeUndefined();
    expect(readHealthMetric(e, "availabilityGame")).toBeUndefined();
    expect(readHealthMetric(entry({}), "availability")).toBeUndefined();
  });
});

const slots = (...v: Array<number | null>) =>
  v.map((value, i) => ({ date: `2026-02-0${i + 1}`, value }));

describe("paired practice and game series", () => {
  const practice = slots(7, null, 0);
  const game = slots(6, 8, null);

  it("adds each day's game reading beside the practice one, one-sided days included", () => {
    expect(withGameValues(practice, game)).toEqual([
      { date: "2026-02-01", value: 7, gameValue: 6 },
      { date: "2026-02-02", value: null, gameValue: 8 },
      { date: "2026-02-03", value: 0, gameValue: null },
    ]);
  });
  it("reads a day missing from the game series as not logged", () => {
    expect(withGameValues(practice, game.slice(0, 1))[1].gameValue).toBeNull();
  });
  it("takes the game side out as its own series", () => {
    expect(gameSeries(withGameValues(practice, game))).toEqual(game);
  });
  it("tells a paired series from a plain one", () => {
    expect(isPaired(withGameValues(practice, game))).toBe(true);
    expect(isPaired(practice)).toBe(false);
    expect(isPaired([])).toBe(false);
  });
  it("trends on practice, or on the game side when practice has no readings", () => {
    const paired = withGameValues(practice, game);
    expect(trendSeries(paired)).toBe(paired);
    const gameOnly = withGameValues(practice.map((d) => ({ ...d, value: null })), game);
    expect(trendSeries(gameOnly)).toEqual(game);
  });
});

describe("describePairedAverages", () => {
  it("names both series and both averages", () => {
    expect(describePairedAverages("peakVelocity", withGameValues(slots(7, 8), slots(6, null)), "Game")).toBe(
      "Practice and Game bars side by side. Practice average: 7.5 m/s. Game average: 6 m/s.",
    );
  });
  it("leaves out the average of a side with no readings", () => {
    expect(describePairedAverages("peakVelocity", withGameValues(slots(7, 8), slots(null, null)), "Match")).toBe(
      "Practice and Match bars side by side. Practice average: 7.5 m/s.",
    );
  });
});

describe("goalAttainmentLines", () => {
  const pct = { formatValue: (v: number) => `${v}%`, avgDecimals: 0 };
  it("keeps the two-line label for a plain series", () => {
    expect(goalAttainmentLines(pct, slots(100, 0), 80, "Game")).toEqual([
      "Goal of 80% achieved",
      "50% of days this period",
    ]);
  });
  it("words each side of a pair", () => {
    const s = withGameValues(slots(100, 100, 0, 100), slots(0, 100, null, null));
    expect(goalAttainmentLines(pct, s, 80, "Match")).toEqual([
      "Goal of 80% achieved",
      "Practice: 75% of practices",
      "Match: 50% of matches",
    ]);
  });
  it("says No entries for a side with no readings", () => {
    const s = withGameValues(slots(null, null), slots(100, null));
    expect(goalAttainmentLines(pct, s, 80, "Game")).toEqual([
      "Goal of 80% achieved",
      "Practice: No entries",
      "Game: 100% of games",
    ]);
  });
  it("keeps No goal set", () => {
    expect(goalAttainmentLines(pct, withGameValues(slots(1), slots(1)), undefined, "Game")).toEqual(["No goal set"]);
  });
});

describe("describeGoalAttainment for a pair", () => {
  const pct = { formatValue: (v: number) => `${v}%`, avgDecimals: 0 };
  it("reads the label lines as sentences", () => {
    const s = withGameValues(slots(100, 100, 0, 100), slots(0, 100, null, null));
    expect(describeGoalAttainment(pct, s, 80, "Match")).toBe(
      "Goal of 80% achieved. Practice: 75% of practices. Match: 50% of matches.",
    );
  });
  it("keeps No goal set.", () => {
    expect(describeGoalAttainment(pct, withGameValues(slots(1), slots(1)), undefined, "Game")).toBe("No goal set.");
  });
});

describe("describeYesNo", () => {
  it("counts the Yes and No answers, leaving blank days out", () => {
    expect(describeYesNo({}, slots(1, null, 0, 1))).toBe("Yes 2, No 1.");
  });
  it("uses the metric's own words", () => {
    expect(describeYesNo({ answerWords: ["Win", "Loss"] }, slots(1, 0, 0))).toBe("Win 1, Loss 2.");
  });
  it("counts each side of a pair", () => {
    expect(describeYesNo({}, withGameValues(slots(100, 0, 100), slots(0, null, null)), "Match")).toBe(
      "Practice: Yes 2, No 1. Match: Yes 0, No 1.",
    );
  });
});

describe("recentAnswerSeries", () => {
  // Wednesday 2026-11-25, local time.
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 25, 12));
  });
  afterEach(() => vi.useRealTimers());

  const comp = (date: string, win: number): CompetitionEntry => ({ version: 1, date, metrics: { winningPercentage: win } });
  const args = (competitionEntries: CompetitionEntry[]) => ({
    type: "competition" as const,
    metricId: "winningPercentage",
    healthEntries: [],
    competitionEntries,
    performanceEntries: [],
  });

  it("keeps the latest seven answers, oldest first, one slot each", () => {
    const dates = [
      "2026-09-01", "2026-10-02", "2026-10-20", "2026-11-01", "2026-11-02",
      "2026-11-03", "2026-11-10", "2026-11-24", "2026-11-25",
    ];
    const out = recentAnswerSeries(args(dates.map((d, i) => comp(d, i % 2))));
    expect(out.map((d) => d.date)).toEqual(dates.slice(2));
    expect(out.map((d) => d.value)).toEqual([0, 1, 0, 1, 0, 1, 0]);
  });

  it("puts empty slots first, dated the days before the oldest answer", () => {
    expect(recentAnswerSeries(args([comp("2026-11-20", 1), comp("2026-11-24", 0)]))).toEqual([
      { date: "2026-11-15", value: null },
      { date: "2026-11-16", value: null },
      { date: "2026-11-17", value: null },
      { date: "2026-11-18", value: null },
      { date: "2026-11-19", value: null },
      { date: "2026-11-20", value: 1 },
      { date: "2026-11-24", value: 0 },
    ]);
  });

  it("no answers: the seven days ending today, all empty", () => {
    const out = recentAnswerSeries(args([]));
    expect(out.map((d) => d.date)).toEqual([6, 5, 4, 3, 2, 1, 0].map(isoAtDaysAgo));
    expect(out.every((d) => d.value === null)).toBe(true);
  });

  it("leaves out an entry dated after today", () => {
    const out = recentAnswerSeries(args([comp("2026-11-24", 0), comp("2026-11-26", 1)]));
    expect(out[6]).toEqual({ date: "2026-11-24", value: 0 });
  });

  it("pairs the game answers by date, one-sided days included", () => {
    const health = (date: string, availability: HealthEntry["availability"]): HealthEntry => ({
      ...emptyHealthEntry(date),
      availability,
    });
    const out = recentAnswerSeries(
      {
        type: "health",
        metricId: "availability",
        healthEntries: [
          health("2026-11-23", { practiceHeld: true, practiceParticipation: true }),
          health("2026-11-24", { gameHeld: true, gameParticipation: false }),
        ],
        competitionEntries: [],
        performanceEntries: [],
      },
      "availabilityGame",
    );
    expect(out[0]).toEqual({ date: "2026-11-18", value: null, gameValue: null });
    expect(out.slice(-2)).toEqual([
      { date: "2026-11-23", value: 100, gameValue: null },
      { date: "2026-11-24", value: null, gameValue: 0 },
    ]);
  });
});
