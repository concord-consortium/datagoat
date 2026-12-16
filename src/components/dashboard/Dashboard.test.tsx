// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ProfileLoadState, UserProfile } from "../../types/profile";
import type { DataLoadState, HealthEntry, PerformanceEntry } from "../../types/data";
import type { MetricSchedule } from "../../types/metricSchedule";
import { HISTORY, dateAtOffset, isoAtDaysAgo, toISO } from "../../utils/dates";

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
  chartCards: [] as ChartCardProps[],
  gridRenders: [] as string[][],
  getOverride: (() => undefined) as (id: string) => { schedule?: MetricSchedule } | undefined,
  olderHealth: [] as HealthEntry[],
  olderRequests: [] as string[][],
}));

vi.mock("../../contexts/UserContext", () => ({ useUser: () => ({ loadState: ctx.loadState }) }));
vi.mock("../../contexts/DataContext", () => ({
  useData: () => ({
    health: ctx.health,
    performance: ctx.performance,
    competition: { status: "loaded", entries: [] },
  }),
  useOlderEntries: (metrics: Array<{ id: string }>) => {
    ctx.olderRequests.push(metrics.map((m) => m.id));
    return { healthEntries: ctx.olderHealth, performanceEntries: [], competitionEntries: [] };
  },
}));
vi.mock("../../contexts/CustomMetricsContext", () => ({
  useCustomMetrics: () => ({ metrics: [] }),
}));
vi.mock("../../contexts/MetricOverridesContext", () => ({
  useMetricOverrides: () => ({ getOverride: ctx.getOverride }),
}));
vi.mock("./DashboardChartCard", () => ({
  DashboardChartCard: (props: ChartCardProps) => {
    ctx.chartCards.push(props);
    return null;
  },
}));
vi.mock("./QuickViewsGrid", async () => {
  const actual = await vi.importActual<typeof import("./QuickViewsGrid")>("./QuickViewsGrid");
  return {
    ...actual,
    QuickViewsGrid: (props: Parameters<typeof actual.QuickViewsGrid>[0]) => {
      ctx.gridRenders.push(props.items.map((i) => i.id));
      return actual.QuickViewsGrid(props);
    },
  };
});
vi.mock("./CodapButton", () => ({ CodapButton: () => null }));

import { Dashboard } from "./Dashboard";
import { OpenCoachCards } from "../../test/coachCards";

interface ChartCardProps {
  tracked: Array<{ id: string }>;
  selectedMetricId: string;
  onSelect: (id: string) => void;
}

const lastCard = () => ctx.chartCards[ctx.chartCards.length - 1];

beforeEach(() => {
  ctx.loadState = { status: "loaded", profile: PROFILE } as ProfileLoadState;
  ctx.health = { status: "loaded", entries: [] } as DataLoadState<HealthEntry>;
  ctx.performance = { status: "loaded", entries: [] } as DataLoadState<PerformanceEntry>;
  ctx.chartCards = [];
  ctx.gridRenders = [];
  ctx.getOverride = () => undefined;
  ctx.olderHealth = [];
  ctx.olderRequests = [];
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

  it("never shows the main chart's metric in the grid, even on the first render", () => {
    ctx.loadState = {
      status: "loaded",
      profile: {
        ...PROFILE,
        trackedHealthMetrics: ["hydration", "sleepTime"],
        dashboardCharts: { main: { metric: "sleepTime" } },
      },
    } as ProfileLoadState;
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(ctx.gridRenders[0]).toEqual(["hydration"]);
    expect(ctx.gridRenders.every((ids) => !ids.includes("sleepTime"))).toBe(true);
  });

  describe("main chart selection", () => {
    const withProfile = (patch: Partial<UserProfile>) => {
      ctx.loadState = { status: "loaded", profile: { ...PROFILE, ...patch } } as ProfileLoadState;
    };

    it("defaults to the first tracked metric", () => {
      withProfile({ trackedHealthMetrics: ["hydration", "sleepTime"] });
      render(<MemoryRouter><Dashboard /></MemoryRouter>);
      expect(lastCard().selectedMetricId).toBe("hydration");
    });

    it("restores the persisted metric instead of defaulting to the first tracked", () => {
      withProfile({ trackedHealthMetrics: ["hydration", "sleepTime"], dashboardCharts: { health: { metric: "sleepTime" } } });
      render(<MemoryRouter><Dashboard /></MemoryRouter>);
      expect(lastCard().selectedMetricId).toBe("sleepTime");
    });

    it("reads main before health", () => {
      withProfile({
        trackedHealthMetrics: ["hydration", "sleepTime"],
        dashboardCharts: { main: { metric: "sleepTime" }, health: { metric: "hydration" } },
      });
      render(<MemoryRouter><Dashboard /></MemoryRouter>);
      expect(lastCard().selectedMetricId).toBe("sleepTime");
    });

    it("falls back to the first tracked metric when the persisted metric is no longer tracked", () => {
      withProfile({ trackedHealthMetrics: ["hydration"], dashboardCharts: { main: { metric: "sleepTime" } } });
      render(<MemoryRouter><Dashboard /></MemoryRouter>);
      expect(lastCard().selectedMetricId).toBe("hydration");
    });

    it("follows the card's pick and moves the old metric back into the grid", () => {
      withProfile({ trackedHealthMetrics: ["hydration", "sleepTime"] });
      render(<MemoryRouter><Dashboard /></MemoryRouter>);
      act(() => lastCard().onSelect("sleepTime"));
      expect(lastCard().selectedMetricId).toBe("sleepTime");
      expect(ctx.gridRenders.at(-1)).toEqual(["hydration"]);
    });

    it("un-tracking the selected metric snaps to a valid value", () => {
      withProfile({ trackedHealthMetrics: ["hydration", "sleepTime"] });
      const { rerender } = render(<MemoryRouter><Dashboard /></MemoryRouter>);
      act(() => lastCard().onSelect("sleepTime"));
      withProfile({ trackedHealthMetrics: ["hydration"] });
      rerender(<MemoryRouter><Dashboard /></MemoryRouter>);
      expect(lastCard().selectedMetricId).toBe("hydration");
      expect(lastCard().tracked.map((m) => m.id)).toEqual(["hydration"]);
    });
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

  it("gives yearly cards the entries from before the one-year window", () => {
    ctx.loadState = {
      status: "loaded",
      profile: { ...PROFILE, trackedHealthMetrics: ["hydration", "leanMass"] },
    } as ProfileLoadState;
    const overrides = { leanMass: { schedule: { period: "yearly" as const } } };
    ctx.getOverride = (id: string) => overrides[id as keyof typeof overrides];
    ctx.olderHealth = [
      { version: 1, date: isoAtDaysAgo(800), leanMass: 140, availability: {} },
      { version: 1, date: isoAtDaysAgo(400), leanMass: 150, availability: {} },
    ] as HealthEntry[];
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(ctx.olderRequests.at(-1)).toEqual(["leanMass"]);
    expect(screen.getByText(/^Lean Mass: average 145/)).toBeTruthy();
  });

  it("also asks for a yearly pair's game key and a Yes/No card's older answers", () => {
    ctx.loadState = {
      status: "loaded",
      profile: {
        ...PROFILE,
        trackedHealthMetrics: ["hydration"],
        trackedPerformanceMetrics: ["peakVelocity"],
        trackedCompetitionMetrics: ["winningPercentage"],
      },
    } as ProfileLoadState;
    const overrides = {
      peakVelocity: { schedule: { period: "yearly" as const } },
      winningPercentage: { schedule: { period: "weekly" as const } },
    };
    ctx.getOverride = (id: string) => overrides[id as keyof typeof overrides];
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect([...ctx.olderRequests.at(-1)!].sort()).toEqual(["peakVelocity", "peakVelocityGame", "winningPercentage"]);
  });
});

describe("Dashboard coach card", () => {
  it("renders the Dashboard card", () => {
    ctx.loadState = { status: "loaded", profile: PROFILE } as ProfileLoadState;
    render(<MemoryRouter><Dashboard /></MemoryRouter>, { wrapper: OpenCoachCards });
    expect(screen.getByRole("region", { name: "Your Dashboard" })).toBeTruthy();
  });
});
