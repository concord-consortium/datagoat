import { describe, it, expect } from "vitest";
import { buildWasLogged, dayChipState, type DayMetric } from "./healthCompleteness";
import type { CompetitionEntry, HealthEntry, PerformanceEntry } from "../types/data";

describe("dayChipState", () => {
  const WED = new Date(2026, 10, 25);
  const SUN = new Date(2026, 10, 22);
  const health = (patch: Partial<HealthEntry> = {}): HealthEntry =>
    ({ version: 1, date: "2026-11-25", availability: {}, ...patch }) as HealthEntry;
  const perf = (metrics: Record<string, number>): PerformanceEntry =>
    ({ version: 1, date: "2026-11-25", metrics }) as PerformanceEntry;
  const none = { health: null as HealthEntry | null, performance: null as PerformanceEntry | null, competition: null as CompetitionEntry | null };
  // Chip state for `date` given that day's entries (each at most one per type).
  const chip = (metrics: DayMetric[], date: Date, day: typeof none) =>
    dayChipState(
      metrics,
      date,
      buildWasLogged(metrics, {
        healthEntries: day.health ? [day.health] : [],
        performanceEntries: day.performance ? [day.performance] : [],
        competitionEntries: day.competition ? [day.competition] : [],
      }),
    );

  const hydration = { id: "hydration", type: "health" as const, schedule: { period: "daily" as const } };
  const sprint = { id: "fortyYardDash", type: "performance" as const, schedule: { period: "daily" as const } };
  const weeklyWed = { id: "verticalJump", type: "performance" as const, schedule: { period: "weekly" as const, days: [3 as const] } };
  const monthly = { id: "leanMass", type: "health" as const, schedule: { period: "monthly" as const } };

  it("'all' when nothing is due that day", () => {
    expect(chip([weeklyWed, monthly], SUN, none)).toBe("all");
  });

  it("'none' when due metrics are unfilled", () => {
    expect(chip([hydration, sprint], WED, none)).toBe("none");
  });

  it("'some' across categories", () => {
    expect(chip([hydration, sprint], WED, { ...none, health: health({ hydration: 3 }) })).toBe("some");
  });

  it("'all' when every due metric in every category is filled", () => {
    expect(
      chip([hydration, sprint], WED, {
        ...none,
        health: health({ hydration: 3 }),
        performance: perf({ fortyYardDash: 5.1 }),
      }),
    ).toBe("all");
  });

  it("ignores metrics not due that day", () => {
    expect(chip([hydration, monthly], WED, { ...none, health: health({ hydration: 3 }) })).toBe("all");
  });

  it("counts a weekly metric on its due weekday", () => {
    expect(chip([weeklyWed], WED, none)).toBe("none");
  });

  it("a weekly metric logged earlier in its week satisfies its later due day", () => {
    const monday = perf({ verticalJump: 20 });
    monday.date = "2026-11-23";
    expect(chip([weeklyWed], WED, { ...none, performance: monday })).toBe("all");
  });

  it("a weekly metric with nothing logged this week reads 'none' on its due day", () => {
    const lastWeek = perf({ verticalJump: 20 });
    lastWeek.date = "2026-11-18";
    expect(chip([weeklyWed], WED, { ...none, performance: lastWeek })).toBe("none");
  });

  it("ignores metrics with no schedule", () => {
    expect(chip([{ id: "hydration", type: "health" }], WED, none)).toBe("all");
  });
  describe("availability", () => {
    const availability = { id: "availability", type: "health" as const, schedule: { period: "daily" as const } };
    const day = (a: HealthEntry["availability"], patch: Partial<HealthEntry> = {}) => ({
      ...none,
      health: health({ availability: a, ...patch }),
    });

    it("unanswered + one numeric due field => 'some'", () => {
      expect(chip([hydration, availability], WED, day({}, { hydration: 3 }))).toBe("some");
    });

    it("unanswered alone => 'none'", () => {
      expect(chip([availability], WED, day({}))).toBe("none");
    });

    it("practiceHeld=true without participation does NOT count as filled", () => {
      expect(chip([availability], WED, day({ practiceHeld: true, gameHeld: false }))).toBe("none");
    });

    it("both held=false counts as filled (the tree is answered)", () => {
      expect(chip([availability], WED, day({ practiceHeld: false, gameHeld: false }))).toBe("all");
    });

    it("held=true + participation set counts as filled", () => {
      expect(
        chip([availability], WED, day({ practiceHeld: true, practiceParticipation: true, gameHeld: false })),
      ).toBe("all");
    });
  });
});
