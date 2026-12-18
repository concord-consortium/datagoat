import { describe, it, expect } from "vitest";
import { buildWeeklySummary, type SummaryEntries, type SummaryMetric } from "./weeklySummary";
import { DEFAULT_PROFILE_KEY } from "../data/profileVariants";
import type { HealthEntry, PerformanceEntry } from "../types/data";

const TODAY = new Date(2026, 11, 16);

const SLEEP: SummaryMetric = { id: "sleepEfficiency", name: "Sleep Efficiency", type: "health" };
const PEAK: SummaryMetric = { id: "peakVelocity", name: "GPS Max Velocity", type: "performance" };
const HYDRATION: SummaryMetric = { id: "hydration", name: "Hydration", type: "health" };
const AVAILABILITY: SummaryMetric = { id: "availability", name: "Availability", type: "health" };

const health = (date: string, fields: Partial<HealthEntry>): HealthEntry =>
  ({ version: 1, date, availability: {}, ...fields }) as HealthEntry;
const perf = (date: string, metrics: PerformanceEntry["metrics"]): PerformanceEntry =>
  ({ version: 1, date, metrics }) as PerformanceEntry;
const entries = (h: HealthEntry[], p: PerformanceEntry[] = []): SummaryEntries => ({
  healthEntries: h,
  performanceEntries: p,
  competitionEntries: [],
});

function summarize(metrics: SummaryMetric[], e: SummaryEntries, mainMetricId?: string) {
  return buildWeeklySummary({ metrics, entries: e, mainMetricId, profileKey: DEFAULT_PROFILE_KEY, today: TODAY });
}

describe("the summarized week", () => {
  it("starts on the Sunday of the week before the current one", () => {
    const e = entries([health("2026-12-07", { sleepEfficiency: 90 }), health("2026-12-14", { sleepEfficiency: 80 })]);
    const weekStart = (today: Date) =>
      buildWeeklySummary({ metrics: [SLEEP], entries: e, mainMetricId: undefined, profileKey: DEFAULT_PROFILE_KEY, today })
        ?.weekStart;
    expect(weekStart(new Date(2026, 11, 16))).toBe("2026-12-06");
    expect(weekStart(new Date(2026, 11, 13))).toBe("2026-12-06");
    expect(weekStart(new Date(2026, 11, 19))).toBe("2026-12-06");
    expect(weekStart(new Date(2026, 11, 20))).toBe("2026-12-13");
  });
});

describe("buildWeeklySummary", () => {
  it("writes the three lines for the week, counting practice and game readings separately", () => {
    const summary = summarize(
      [SLEEP, PEAK],
      entries(
        [
          health("2026-12-01", { sleepEfficiency: 70 }),
          health("2026-12-07", { sleepEfficiency: 90 }),
          health("2026-12-08", { sleepEfficiency: 80 }),
          health("2026-12-14", { sleepEfficiency: 50 }),
        ],
        [perf("2026-12-09", { peakVelocity: 6, peakVelocityGame: 7 })],
      ),
      "sleepEfficiency",
    );
    expect(summary).toEqual({
      weekStart: "2026-12-06",
      lines: [
        "Over the last week, your average Sleep Efficiency was 85%, compared to 70% the week before.",
        "Over the last week, you logged 2 metrics, 4 times.",
        "Over the last week, you reached your goal for 1 metric, 1 time.",
      ],
    });
  });

  it("includes both end days of the week and of the week before, and nothing past them", () => {
    const summary = summarize(
      [SLEEP],
      entries([
        health("2026-11-28", { sleepEfficiency: 10 }),
        health("2026-11-29", { sleepEfficiency: 80 }),
        health("2026-12-05", { sleepEfficiency: 40 }),
        health("2026-12-06", { sleepEfficiency: 60 }),
        health("2026-12-12", { sleepEfficiency: 100 }),
        health("2026-12-13", { sleepEfficiency: 10 }),
      ]),
      "sleepEfficiency",
    );
    expect(summary?.lines.slice(0, 2)).toEqual([
      "Over the last week, your average Sleep Efficiency was 80%, compared to 60% the week before.",
      "Over the last week, you logged 1 metric, 2 times.",
    ]);
  });

  it("is null when nothing was logged that week", () => {
    const summary = summarize(
      [SLEEP],
      entries([health("2026-12-01", { sleepEfficiency: 70 }), health("2026-12-14", { sleepEfficiency: 90 })]),
      "sleepEfficiency",
    );
    expect(summary).toBeNull();
  });

  it("drops the comparison when the week before has no readings", () => {
    const summary = summarize([SLEEP], entries([health("2026-12-07", { sleepEfficiency: 90 })]), "sleepEfficiency");
    expect(summary?.lines[0]).toBe("Over the last week, your average Sleep Efficiency was 90%.");
  });

  it("says the main metric wasn't logged when only other metrics were", () => {
    const summary = summarize(
      [SLEEP, PEAK],
      entries([], [perf("2026-12-09", { peakVelocity: 6 })]),
      "sleepEfficiency",
    );
    expect(summary?.lines[0]).toBe("You didn't log Sleep Efficiency over the last week.");
  });

  it("uses the first metric when the main metric isn't tracked", () => {
    const summary = summarize([SLEEP], entries([health("2026-12-07", { sleepEfficiency: 90 })]), "notTracked");
    expect(summary?.lines[0]).toBe("Over the last week, your average Sleep Efficiency was 90%.");
  });

  it("shows a Yes/No metric's share of Yes and counts each Yes as meeting the goal", () => {
    const summary = summarize(
      [AVAILABILITY],
      entries([
        health("2026-12-07", {
          availability: { practiceHeld: true, practiceParticipation: true, gameHeld: true, gameParticipation: false },
        }),
        health("2026-12-08", { availability: { practiceHeld: true, practiceParticipation: true } }),
      ]),
      "availability",
    );
    expect(summary?.lines).toEqual([
      "Over the last week, your average Availability was 67%.",
      "Over the last week, you logged 1 metric, 3 times.",
      "Over the last week, you reached your goal for 1 metric, 2 times.",
    ]);
  });

  it("meets a lower-is-better goal with a lower reading", () => {
    const summary = summarize(
      [HYDRATION],
      entries([health("2026-12-07", { hydration: 2 }), health("2026-12-08", { hydration: 5 })]),
      "hydration",
    );
    expect(summary?.lines[2]).toBe("Over the last week, you reached your goal for 1 metric, 1 time.");
  });

  it("says 0 times when no goal was met, and uses the singular for one", () => {
    const summary = summarize([SLEEP], entries([health("2026-12-07", { sleepEfficiency: 80 })]), "sleepEfficiency");
    expect(summary?.lines[1]).toBe("Over the last week, you logged 1 metric, 1 time.");
    expect(summary?.lines[2]).toBe("Over the last week, you reached your goal 0 times.");
  });
});
