// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ProfileLoadState, UserProfile } from "../../types/profile";
import type { DataLoadState, HealthEntry, PerformanceEntry } from "../../types/data";
import type { MetricSchedule } from "../../types/metricSchedule";
import { HISTORY, dateAtOffset, toISO } from "../../utils/dates";

const PROFILE: UserProfile = {
  version: 1,
  fullName: "T",
  email: "t@e.com",
  nickname: "",
  age: 18,
  heightFt: 5,
  heightIn: 9,
  weight: 150,
  gender: "male",
  athleteType: "endurance",
  competitionTerm: "game",
  trackedHealthMetrics: ["hydration"],
  trackedPerformanceMetrics: [],
  trackedCompetitionMetrics: [],
  profileComplete: true,
  trackingSetupComplete: true,
};

const ctx = vi.hoisted(() => ({
  loadState: { status: "loaded" } as ProfileLoadState,
  health: { status: "loaded", entries: [] } as DataLoadState<HealthEntry>,
  performance: { status: "loaded", entries: [] } as DataLoadState<PerformanceEntry>,
  chartCards: [] as Array<{ tracked: Array<{ id: string }> }>,
  getOverride: (() => undefined) as (id: string) => { schedule?: MetricSchedule } | undefined,
}));

vi.mock("../../contexts/UserContext", () => ({ useUser: () => ({ loadState: ctx.loadState }) }));
vi.mock("../../contexts/DataContext", () => ({
  useData: () => ({
    health: ctx.health,
    performance: ctx.performance,
    competition: { status: "loaded", entries: [] },
  }),
}));
vi.mock("../../contexts/CustomMetricsContext", () => ({
  useCustomMetrics: () => ({ metrics: [] }),
}));
vi.mock("../../contexts/MetricOverridesContext", () => ({
  useMetricOverrides: () => ({ getOverride: ctx.getOverride }),
}));
vi.mock("./DashboardChartCard", async () => {
  const { useEffect } = await vi.importActual<typeof import("react")>("react");
  return {
    DashboardChartCard: (props: { tracked: Array<{ id: string }>; onSelectedChange?: (id: string) => void }) => {
      ctx.chartCards.push(props);
      useEffect(() => props.onSelectedChange?.(props.tracked[0]?.id ?? ""), []);
      return null;
    },
  };
});
vi.mock("./CodapButton", () => ({ CodapButton: () => null }));

import { Dashboard } from "./Dashboard";

beforeEach(() => {
  ctx.loadState = { status: "loaded", profile: PROFILE } as ProfileLoadState;
  ctx.health = { status: "loaded", entries: [] } as DataLoadState<HealthEntry>;
  ctx.performance = { status: "loaded", entries: [] } as DataLoadState<PerformanceEntry>;
  ctx.chartCards = [];
  ctx.getOverride = () => undefined;
});

describe("Dashboard", () => {
  it("ignores a stored tracked id for a removed metric", () => {
    // relativeProteinIntake was removed as a metric but older profiles still
    // list it. With hydration filled, today must read as complete in both the
    // health CTA and the activity calendar.
    ctx.loadState = {
      status: "loaded",
      profile: { ...PROFILE, trackedHealthMetrics: ["hydration", "relativeProteinIntake"] },
    } as ProfileLoadState;
    const todayIso = toISO(dateAtOffset(HISTORY));
    ctx.health = {
      status: "loaded",
      entries: [{ version: 1, date: todayIso, hydration: 3, availability: {} }],
    } as DataLoadState<HealthEntry>;

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    expect(screen.getByText("Great! You've logged everything due today!")).toBeTruthy();
    expect(screen.getByText(/\(today\): all metrics logged/)).toBeTruthy();
  });

  it("renders one chart card over every category and no per-category sections", () => {
    ctx.loadState = {
      status: "loaded",
      profile: { ...PROFILE, trackedHealthMetrics: ["hydration"], trackedCompetitionMetrics: ["goals"] },
    } as ProfileLoadState;
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(new Set(ctx.chartCards.map((p) => p.tracked.map((m) => m.id).join()))).toEqual(new Set(["hydration,goals"]));
    expect(screen.queryByText("Performance Data")).toBeNull();
    expect(screen.queryByText("Competition Data")).toBeNull();
  });

  it("leaves the main chart's metric out of the Quick Views grid", () => {
    ctx.loadState = {
      status: "loaded",
      profile: { ...PROFILE, trackedHealthMetrics: ["hydration", "sleepTime"] },
    } as ProfileLoadState;
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.queryByText(/^Urine Color:/)).toBeNull();
    expect(screen.getByText(/^Total Sleep Time:/)).toBeTruthy();
  });

  it("header counts due metrics from every category", () => {
    ctx.loadState = {
      status: "loaded",
      profile: { ...PROFILE, trackedHealthMetrics: ["hydration"], trackedPerformanceMetrics: ["fortyYardDash"] },
    } as ProfileLoadState;
    const overrides = { fortyYardDash: { schedule: { period: "daily" as const } } };
    ctx.getOverride = (id: string) => overrides[id as keyof typeof overrides];
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByText("2 metrics")).toBeTruthy();
  });
});
