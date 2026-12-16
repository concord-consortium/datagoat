// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { useHealthSummaries, usePairedSummaries } from "./useHealthSummaries";
import { DEFAULT_PROFILE_KEY } from "../../data/profileVariants";
import type { HealthEntry, PerformanceEntry } from "../../types/data";
import { formatMetricValue } from "../../charts/chartSeries";

describe("useHealthSummaries", () => {
  it("returns an empty summary for an untracked id", () => {
    const { result } = renderHook(() =>
      useHealthSummaries(["hydration"], [], DEFAULT_PROFILE_KEY),
    );
    expect(result.current("not-tracked")).toEqual({
      sparklineData: undefined,
      sparklineGoal: undefined,
      avgLabel: undefined,
    });
  });

  it("returns sparkline data for a tracked id", () => {
    const { result } = renderHook(() =>
      useHealthSummaries(["hydration"], [] as HealthEntry[], DEFAULT_PROFILE_KEY),
    );
    const summary = result.current("hydration");
    // buildAlignedSeries pads the 7-day window even with no entries.
    expect(summary.sparklineData).toHaveLength(7);
  });

  it("formats an average from logged entries", () => {
    const entries = [
      { version: 1, date: todayIso(), hydration: 4, availability: {} },
    ] as HealthEntry[];
    const { result } = renderHook(() =>
      useHealthSummaries(["hydration"], entries, DEFAULT_PROFILE_KEY),
    );
    expect(result.current("hydration").avgLabel).toBeTruthy();
  });
});

describe("usePairedSummaries", () => {
  it("averages each side from its own readings", () => {
    const entries = [
      { date: todayIso(), metrics: { peakVelocity: 6, peakVelocityGame: 9 } },
      { date: daysAgoIso(1), metrics: { peakVelocity: 8 } },
    ] as unknown as PerformanceEntry[];
    const { result } = renderHook(() => usePairedSummaries([{ id: "peakVelocity", type: "performance" }], [], entries, DEFAULT_PROFILE_KEY));
    const paired = result.current("peakVelocity")!;
    expect(paired.practice.avgLabel).toBe(formatMetricValue("peakVelocity", 7));
    expect(paired.game.avgLabel).toBe(formatMetricValue("peakVelocity", 9));
    expect(paired.game.sparklineData).toHaveLength(7);
  });

  it("has no average for a side with no readings", () => {
    const entries = [{ date: todayIso(), metrics: { peakVelocityGame: 9 } }] as unknown as PerformanceEntry[];
    const { result } = renderHook(() => usePairedSummaries([{ id: "peakVelocity", type: "performance" }], [], entries, DEFAULT_PROFILE_KEY));
    expect(result.current("peakVelocity")!.practice.avgLabel).toBeUndefined();
  });
});

describe("Yes/No summaries", () => {
  it("show the goal-met share for each side of Availability, as the donut does", () => {
    const entries = [
      { date: todayIso(), availability: { practiceHeld: true, practiceParticipation: true, gameHeld: true, gameParticipation: false } },
      { date: daysAgoIso(1), availability: { practiceHeld: true, practiceParticipation: false } },
    ] as unknown as HealthEntry[];
    const { result } = renderHook(() =>
      usePairedSummaries([{ id: "availability", type: "health" }], entries, [], DEFAULT_PROFILE_KEY),
    );
    const paired = result.current("availability")!;
    expect(paired.practice.avgLabel).toBe("50%");
    expect(paired.game.avgLabel).toBe("0%");
  });
});

function daysAgoIso(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function todayIso(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
