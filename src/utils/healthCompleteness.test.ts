import { describe, it, expect } from "vitest";
import { dayChipState, getChipStateBy, isHealthFieldFilled } from "./healthCompleteness";
import type { CompetitionEntry, HealthEntry, PerformanceEntry } from "../types/data";

describe("getChipStateBy", () => {
  it("returns none for an empty tracked list", () => {
    expect(getChipStateBy([], () => true)).toBe("none");
  });

  it("returns none when nothing is filled", () => {
    expect(getChipStateBy(["a", "b"], () => false)).toBe("none");
  });

  it("returns all when everything is filled", () => {
    expect(getChipStateBy(["a", "b"], () => true)).toBe("all");
  });

  it("returns some when only part is filled", () => {
    expect(getChipStateBy(["a", "b"], (id) => id === "a")).toBe("some");
  });

  it("spans metrics from different entry shapes via the resolver", () => {
    // The merged log's case: a health named field, a competition map key.
    const healthEntry = { hydration: 3 } as never;
    const competitionMetrics: Record<string, number> = { scores: 12 };
    const isFilled = (id: string) =>
      id === "hydration"
        ? isHealthFieldFilled(healthEntry, id)
        : Number.isFinite(competitionMetrics[id]);
    expect(getChipStateBy(["hydration", "scores"], isFilled)).toBe("all");
    expect(getChipStateBy(["hydration", "scores", "times"], isFilled)).toBe("some");
  });
});

describe("isHealthFieldFilled", () => {
  it("reads named fields", () => {
    expect(isHealthFieldFilled({ hydration: 3 } as never, "hydration")).toBe(true);
    expect(isHealthFieldFilled({} as never, "hydration")).toBe(false);
  });

  it("reads custom metrics from the map", () => {
    expect(
      isHealthFieldFilled({ customMetrics: { mood: 4 } } as never, "mood"),
    ).toBe(true);
  });

  it("returns false for a null entry", () => {
    expect(isHealthFieldFilled(null, "hydration")).toBe(false);
  });
});

describe("dayChipState", () => {
  const WED = new Date(2026, 10, 25);
  const SUN = new Date(2026, 10, 22);
  const health = (patch: Partial<HealthEntry> = {}): HealthEntry =>
    ({ version: 1, date: "2026-11-25", availability: {}, ...patch }) as HealthEntry;
  const perf = (metrics: Record<string, number>): PerformanceEntry =>
    ({ version: 1, date: "2026-11-25", metrics }) as PerformanceEntry;
  const none = { health: null, performance: null, competition: null as CompetitionEntry | null };

  const hydration = { id: "hydration", type: "health" as const, schedule: { period: "daily" as const } };
  const sprint = { id: "fortyYardDash", type: "performance" as const, schedule: { period: "daily" as const } };
  const weeklyWed = { id: "verticalJump", type: "performance" as const, schedule: { period: "weekly" as const, days: [3 as const] } };
  const monthly = { id: "leanMass", type: "health" as const, schedule: { period: "monthly" as const } };

  it("'all' when nothing is due that day", () => {
    expect(dayChipState([weeklyWed, monthly], SUN, none)).toBe("all");
  });

  it("'none' when due metrics are unfilled", () => {
    expect(dayChipState([hydration, sprint], WED, none)).toBe("none");
  });

  it("'some' across categories", () => {
    expect(dayChipState([hydration, sprint], WED, { ...none, health: health({ hydration: 3 }) })).toBe("some");
  });

  it("'all' when every due metric in every category is filled", () => {
    expect(
      dayChipState([hydration, sprint], WED, {
        ...none,
        health: health({ hydration: 3 }),
        performance: perf({ fortyYardDash: 5.1 }),
      }),
    ).toBe("all");
  });

  it("ignores metrics not due that day", () => {
    expect(dayChipState([hydration, monthly], WED, { ...none, health: health({ hydration: 3 }) })).toBe("all");
  });

  it("counts a weekly metric on its due weekday", () => {
    expect(dayChipState([weeklyWed], WED, none)).toBe("none");
  });

  it("ignores metrics with no schedule", () => {
    expect(dayChipState([{ id: "hydration", type: "health" }], WED, none)).toBe("all");
  });
  describe("availability", () => {
    const availability = { id: "availability", type: "health" as const, schedule: { period: "daily" as const } };
    const day = (a: HealthEntry["availability"], patch: Partial<HealthEntry> = {}) => ({
      ...none,
      health: health({ availability: a, ...patch }),
    });

    it("unanswered + one numeric due field => 'some'", () => {
      expect(dayChipState([hydration, availability], WED, day({}, { hydration: 3 }))).toBe("some");
    });

    it("unanswered alone => 'none'", () => {
      expect(dayChipState([availability], WED, day({}))).toBe("none");
    });

    it("practiceHeld=true without participation does NOT count as filled", () => {
      expect(dayChipState([availability], WED, day({ practiceHeld: true, gameHeld: false }))).toBe("none");
    });

    it("both held=false counts as filled (the tree is answered)", () => {
      expect(dayChipState([availability], WED, day({ practiceHeld: false, gameHeld: false }))).toBe("all");
    });

    it("held=true + participation set counts as filled", () => {
      expect(
        dayChipState([availability], WED, day({ practiceHeld: true, practiceParticipation: true, gameHeld: false })),
      ).toBe("all");
    });
  });
});
