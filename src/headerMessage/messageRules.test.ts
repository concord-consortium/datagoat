import { afterEach, describe, it, expect } from "vitest";
import { findRuleMessage, type RuleMessage } from "./messageRules";
import { customDefToChartConfig, setCustomChartConfigs } from "../charts/metricChartConfig";
import type { CustomMetricDef } from "../types/customMetrics";
import type { SummaryEntries, SummaryMetric } from "./weeklySummary";
import type { CompetitionEntry, HealthEntry, PerformanceEntry } from "../types/data";

// Wednesday.
const TODAY = new Date(2026, 11, 16);

const SLEEP: SummaryMetric = { id: "sleepEfficiency", name: "Sleep Efficiency", type: "health" };
const BENCH: SummaryMetric = { id: "oneRepMaxBench", name: "1 Rep Max Bench Press", type: "performance" };
const PEAK: SummaryMetric = { id: "peakVelocity", name: "Peak Velocity", type: "performance" };
const DASH: SummaryMetric = { id: "fortyYardDash", name: "40 Yard Dash", type: "performance" };
const WINS: SummaryMetric = { id: "winningPercentage", name: "Winning Percentage", type: "competition" };
const SCORES: SummaryMetric = { id: "scores", name: "Scores", type: "competition" };
const GOALS: SummaryMetric = { id: "goals", name: "Points/Goals", type: "competition" };

const health = (date: string, sleepEfficiency: number): HealthEntry =>
  ({ version: 1, date, availability: {}, sleepEfficiency }) as HealthEntry;
const perf = (date: string, metrics: Record<string, number>): PerformanceEntry => ({ version: 1, date, metrics });
const comp = (date: string, metrics: Record<string, number>): CompetitionEntry => ({ version: 1, date, metrics });

function entries(e: Partial<SummaryEntries>): SummaryEntries {
  return { healthEntries: [], performanceEntries: [], competitionEntries: [], ...e };
}

function find(
  metrics: SummaryMetric[],
  e: Partial<SummaryEntries>,
  lastChosen: string | null = "2026-12-15",
  skip?: RuleMessage["kind"],
) {
  return findRuleMessage({ metrics, entries: entries(e), today: TODAY, lastChosen, skip });
}

const TIMES: SummaryMetric = { id: "times", name: "Times", type: "competition" };
const SLEEP_TIME: SummaryMetric = { id: "sleepTime", name: "Sleep Time", type: "health" };
const sleepTime = (date: string, hours: number): HealthEntry =>
  ({ version: 1, date, availability: {}, sleepTime: hours }) as HealthEntry;

describe("findRuleMessage", () => {
  it("finds nothing with no entries", () => {
    expect(find([SLEEP], {})).toBeNull();
  });

  describe("window", () => {
    const win = (date: string) => ({ competitionEntries: [comp(date, { winningPercentage: 1 })] });

    it("starts at the previous choice", () => {
      expect(find([WINS], win("2026-12-14"), "2026-12-14")).toEqual({ kind: "bigWin" });
      expect(find([WINS], win("2026-12-13"), "2026-12-14")).toBeNull();
    });

    it("looks back 7 days with no previous choice or an older one", () => {
      expect(find([WINS], win("2026-12-09"), null)).toEqual({ kind: "bigWin" });
      expect(find([WINS], win("2026-12-08"), null)).toBeNull();
      expect(find([WINS], win("2026-12-09"), "2026-11-30")).toEqual({ kind: "bigWin" });
      expect(find([WINS], win("2026-12-08"), "2026-11-30")).toBeNull();
    });
  });

  describe("comeback", () => {
    it("fires for an athlete returning after a week or more", () => {
      const healthEntries = [health("2026-12-01", 80), health("2026-12-15", 80)];
      expect(find([SLEEP], { healthEntries }, "2026-12-14")).toEqual({ kind: "comeback" });
    });

    it("fires at exactly 7 days and not at 6", () => {
      expect(find([SLEEP], { healthEntries: [health("2026-12-08", 80), health("2026-12-15", 80)] }, "2026-12-14"))
        .toEqual({ kind: "comeback" });
      expect(find([SLEEP], { healthEntries: [health("2026-12-09", 80), health("2026-12-15", 80)] }, "2026-12-14"))
        .toBeNull();
    });

    it("fires for a return later in the window than its first logged day", () => {
      const healthEntries = [health("2026-12-08", 80), health("2026-12-09", 80), health("2026-12-16", 80)];
      expect(find([SLEEP], { healthEntries }, "2026-12-09")).toEqual({ kind: "comeback" });
    });

    it("does not fire for a daily logger on a first visit", () => {
      const healthEntries = Array.from({ length: 15 }, (_, i) => health(`2026-12-${String(i + 1).padStart(2, "0")}`, 80));
      expect(find([SLEEP], { healthEntries }, null)).not.toEqual({ kind: "comeback" });
    });

    it("does not fire for someone visiting without logging", () => {
      expect(find([SLEEP], { healthEntries: [health("2026-11-20", 80)] }, "2026-12-15")).toBeNull();
    });

    it("does not fire for someone who has never logged before the window", () => {
      expect(find([SLEEP], { healthEntries: [health("2026-12-15", 80)] }, "2026-12-15")).toBeNull();
    });

    it("beats a personal best", () => {
      const performanceEntries = [
        perf("2026-12-01", { oneRepMaxBench: 90 }),
        perf("2026-12-02", { oneRepMaxBench: 95 }),
        perf("2026-12-15", { oneRepMaxBench: 100 }),
      ];
      expect(find([BENCH], { performanceEntries }, "2026-12-14")).toEqual({ kind: "comeback" });
    });
  });

  describe("personal best", () => {
    const earlier = [perf("2026-12-10", { oneRepMaxBench: 90 }), perf("2026-12-11", { oneRepMaxBench: 95 })];

    it("fires when a reading in the window beats every earlier one", () => {
      expect(find([BENCH], { performanceEntries: [...earlier, perf("2026-12-15", { oneRepMaxBench: 100 })] }, "2026-12-14"))
        .toEqual({ kind: "pb" });
    });

    it("needs a strict improvement", () => {
      expect(find([BENCH], { performanceEntries: [...earlier, perf("2026-12-15", { oneRepMaxBench: 95 })] }, "2026-12-14"))
        .toBeNull();
    });

    it("needs at least 2 earlier readings", () => {
      expect(find([BENCH], { performanceEntries: [earlier[1], perf("2026-12-15", { oneRepMaxBench: 100 })] }, "2026-12-14"))
        .toBeNull();
    });

    it("ignores a best from before the window", () => {
      expect(find([BENCH], { performanceEntries: [...earlier, perf("2026-12-12", { oneRepMaxBench: 100 })] }, "2026-12-14"))
        .toBeNull();
    });

    it("treats practice and game readings as one series", () => {
      const performanceEntries = [
        perf("2026-12-10", { peakVelocity: 6 }),
        perf("2026-12-11", { peakVelocityGame: 7 }),
        perf("2026-12-15", { peakVelocityGame: 8 }),
      ];
      expect(find([PEAK], { performanceEntries }, "2026-12-14")).toEqual({ kind: "pb" });
    });
  });

  describe("yes/no performance metric", () => {
    afterEach(() => setCustomChartConfigs({}));

    it("never fires a personal best", () => {
      const def = {
        id: "didStretch",
        name: "Stretched",
        metricType: "performance",
        primitive: "ordinal",
        inputType: "radio",
        levels: [{ label: "No", value: 0 }, { label: "Yes", value: 1 }],
      } as CustomMetricDef;
      setCustomChartConfigs({ didStretch: customDefToChartConfig(def) });
      const performanceEntries = [
        perf("2026-12-10", { didStretch: 0 }),
        perf("2026-12-11", { didStretch: 0 }),
        perf("2026-12-15", { didStretch: 1 }),
      ];
      const metric: SummaryMetric = { id: "didStretch", name: "Stretched", type: "performance" };
      expect(find([metric], { performanceEntries }, "2026-12-14")).toBeNull();
    });
  });

  describe("time personal best", () => {
    it("fires for a faster competition time", () => {
      const competitionEntries = [
        comp("2026-12-10", { times: 12 }),
        comp("2026-12-11", { times: 11 }),
        comp("2026-12-15", { times: 10 }),
      ];
      expect(find([TIMES], { competitionEntries }, "2026-12-14")).toEqual({ kind: "timePb" });
    });

    it("does not fire for a health metric with a time layout", () => {
      const healthEntries = [sleepTime("2026-12-10", 6), sleepTime("2026-12-11", 7), sleepTime("2026-12-15", 9)];
      expect(find([SLEEP_TIME], { healthEntries }, "2026-12-14")).toBeNull();
    });

    it("fires for a faster time", () => {
      const performanceEntries = [
        perf("2026-12-10", { fortyYardDash: 5.2 }),
        perf("2026-12-11", { fortyYardDash: 5.1 }),
        perf("2026-12-15", { fortyYardDash: 4.9 }),
      ];
      expect(find([DASH], { performanceEntries }, "2026-12-14")).toEqual({ kind: "timePb" });
    });

    it("does not fire for a custom time with no direction set", () => {
      const def = {
        id: "c_lap",
        name: "Lap",
        metricType: "performance",
        primitive: "numeric",
        inputType: "numeric",
        unit: "sec",
        timePrecision: "s",
      } as CustomMetricDef;
      setCustomChartConfigs({ c_lap: customDefToChartConfig(def) });
      const performanceEntries = [
        perf("2026-12-10", { c_lap: 10 }),
        perf("2026-12-11", { c_lap: 11 }),
        perf("2026-12-15", { c_lap: 12 }),
      ];
      const metric: SummaryMetric = { id: "c_lap", name: "Lap", type: "performance" };
      expect(find([metric], { performanceEntries }, "2026-12-14")).toBeNull();
      setCustomChartConfigs({});
    });

    it("does not fire for a slower time", () => {
      const performanceEntries = [
        perf("2026-12-10", { fortyYardDash: 5.2 }),
        perf("2026-12-11", { fortyYardDash: 5.1 }),
        perf("2026-12-15", { fortyYardDash: 5.5 }),
      ];
      expect(find([DASH], { performanceEntries }, "2026-12-14")).toBeNull();
    });
  });

  it("finds a big win", () => {
    expect(find([WINS], { competitionEntries: [comp("2026-12-15", { winningPercentage: 1 })] })).toEqual({ kind: "bigWin" });
    expect(find([WINS], { competitionEntries: [comp("2026-12-15", { winningPercentage: 0 })] })).toBeNull();
  });

  it("finds a score or points above 0", () => {
    expect(find([SCORES], { competitionEntries: [comp("2026-12-15", { scores: 12 })] })).toEqual({ kind: "scoreboard" });
    expect(find([GOALS], { competitionEntries: [comp("2026-12-15", { goals: 2 })] })).toEqual({ kind: "scoreboard" });
    expect(find([GOALS], { competitionEntries: [comp("2026-12-15", { goals: 0 })] })).toBeNull();
  });

  describe("streak", () => {
    it("counts consecutive logged days up to yesterday", () => {
      const healthEntries = ["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15"].map((d) => health(d, 80));
      expect(find([SLEEP], { healthEntries }, "2026-12-15")).toEqual({ kind: "streak", days: 5 });
    });

    it("needs 3 days", () => {
      const healthEntries = ["2026-12-14", "2026-12-15"].map((d) => health(d, 80));
      expect(find([SLEEP], { healthEntries }, "2026-12-15")).toBeNull();
    });

    it("must reach yesterday", () => {
      const healthEntries = ["2026-12-12", "2026-12-13", "2026-12-14"].map((d) => health(d, 80));
      expect(find([SLEEP], { healthEntries }, "2026-12-15")).toBeNull();
    });
  });

  it("ignores metrics that aren't tracked", () => {
    expect(find([SLEEP], { competitionEntries: [comp("2026-12-15", { scores: 12 })] })).toBeNull();
  });

  it("takes the first rule in order when several fire", () => {
    const healthEntries = ["2026-12-13", "2026-12-14", "2026-12-15"].map((d) => health(d, 80));
    const competitionEntries = [comp("2026-12-15", { winningPercentage: 1, scores: 3 })];
    expect(find([SLEEP, WINS, SCORES], { healthEntries, competitionEntries }, "2026-12-15")).toEqual({ kind: "bigWin" });
  });

  describe("skipping the previous choice's rule", () => {
    const comebackEntries = [health("2026-12-01", 80), health("2026-12-15", 80)];

    it("falls through to the next rule that fires", () => {
      const competitionEntries = [comp("2026-12-15", { scores: 3 })];
      expect(find([SLEEP, SCORES], { healthEntries: comebackEntries, competitionEntries }, "2026-12-14", "comeback"))
        .toEqual({ kind: "scoreboard" });
    });

    it("finds nothing when no other rule fires", () => {
      expect(find([SLEEP], { healthEntries: comebackEntries }, "2026-12-14", "comeback")).toBeNull();
    });

    it("never skips a streak", () => {
      const healthEntries = ["2026-12-13", "2026-12-14", "2026-12-15"].map((d) => health(d, 80));
      expect(find([SLEEP], { healthEntries }, "2026-12-15", "streak")).toEqual({ kind: "streak", days: 3 });
    });
  });
});
