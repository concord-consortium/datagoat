import { describe, it, expect } from "vitest";
import { findRuleMessage, ruleWindowStart } from "./messageRules";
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

function find(metrics: SummaryMetric[], e: Partial<SummaryEntries>, lastChosen: string | null = "2026-12-15") {
  return findRuleMessage({ metrics, entries: entries(e), today: TODAY, lastChosen });
}

describe("ruleWindowStart", () => {
  it("starts at the previous choice", () => {
    expect(ruleWindowStart(TODAY, "2026-12-14")).toBe("2026-12-14");
  });

  it("looks back 7 days with no previous choice or an older one", () => {
    expect(ruleWindowStart(TODAY, null)).toBe("2026-12-09");
    expect(ruleWindowStart(TODAY, "2026-11-30")).toBe("2026-12-09");
  });
});

describe("findRuleMessage", () => {
  it("finds nothing with no entries", () => {
    expect(find([SLEEP], {})).toBeNull();
  });

  describe("comeback", () => {
    it("fires when the newest day before the window is 7 or more days old", () => {
      expect(find([SLEEP], { healthEntries: [health("2026-12-09", 80)] }, "2026-12-15")).toEqual({ kind: "comeback" });
    });

    it("does not fire for a recent day before the window", () => {
      expect(find([SLEEP], { healthEntries: [health("2026-12-10", 80)] }, "2026-12-15")).toBeNull();
    });

    it("does not fire for someone who has never logged before the window", () => {
      expect(find([SLEEP], { healthEntries: [health("2026-12-15", 80)] }, "2026-12-15")).toBeNull();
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

  describe("time personal best", () => {
    it("fires for a faster time", () => {
      const performanceEntries = [
        perf("2026-12-10", { fortyYardDash: 5.2 }),
        perf("2026-12-11", { fortyYardDash: 5.1 }),
        perf("2026-12-15", { fortyYardDash: 4.9 }),
      ];
      expect(find([DASH], { performanceEntries }, "2026-12-14")).toEqual({ kind: "timePb" });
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
});
