// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render as rtlRender, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import type { ProfileLoadState, UserProfile } from "../../types/profile";
import { isoAtDaysAgo } from "../../utils/dates";
import { emptyCompetitionEntry, emptyPerformanceEntry, type PerformanceEntry } from "../../types/data";

const ctx = vi.hoisted(() => ({
  loadState: {
    status: "loaded",
    profile: {
      version: 1,
      fullName: "Test Athlete",
      email: "t@e.com",
      nickname: "",
      age: 18,
      heightFt: 5,
      heightIn: 9,
      weight: 150,
      gender: "male" as const,
      athleteType: "endurance" as const,
      competitionTerm: "game",
      trackedHealthMetrics: [],
      trackedCompetitionMetrics: [],
      profileComplete: true,
      trackingSetupComplete: true,
    } as UserProfile,
  } as ProfileLoadState,
  updateProfile: vi.fn(() => Promise.resolve()),
  saveOverride: vi.fn(() => Promise.resolve()),
  updateMetric: vi.fn(() => Promise.resolve()),
}));

vi.mock("../../contexts/UserContext", () => ({
  useUser: () => ({
    loadState: ctx.loadState,
    updateProfile: ctx.updateProfile,
  }),
}));

vi.mock("../../contexts/MetricOverridesContext", () => ({
  useMetricOverrides: () => ({ saveOverride: ctx.saveOverride }),
}));
vi.mock("../../contexts/CustomMetricsContext", () => ({
  useCustomMetrics: () => ({ updateMetric: ctx.updateMetric }),
}));

import { HEALTH_METRICS } from "../../metrics/healthMetrics";
import { PERFORMANCE_METRICS } from "../../metrics/performanceMetrics";
import { COMPETITION_METRICS } from "../../metrics/competitionMetrics";
import { ADDABLE_COMPETITION, ADDABLE_HEALTH, ADDABLE_PERFORMANCE } from "../../metrics/addableMetrics";
import { sectionFor } from "../../metrics/logSections";
import { resolveSchedule } from "../../types/metricSchedule";
import type { CustomMetricDef } from "../../types/customMetrics";
import type { MetricType, TrackedMetric } from "../logs/useTrackedMetrics";

const DEFS = {
  health: [...HEALTH_METRICS, ...ADDABLE_HEALTH],
  performance: [...PERFORMANCE_METRICS, ...ADDABLE_PERFORMANCE],
  competition: [...COMPETITION_METRICS, ...ADDABLE_COMPETITION],
};

function trackedOf(type: MetricType, ids: string[]): TrackedMetric[] {
  return ids.map((id) => {
    const def = DEFS[type].find((m) => m.id === id);
    if (!def) throw new Error(`unknown ${type} metric ${id}`);
    const schedule = resolveSchedule(def.schedule);
    return { id, name: def.name, type, section: sectionFor(schedule), schedule, builtInDef: def };
  });
}

// Convenience: set the loaded profile's persisted dashboard picks for a
// single test, then restore the default afterward via the returned reset.
function setProfile(partial: Partial<UserProfile>) {
  const loaded = ctx.loadState as Extract<
    ProfileLoadState,
    { status: "loaded" }
  >;
  const original = loaded.profile;
  loaded.profile = { ...original, ...partial };
  return () => {
    loaded.profile = original;
  };
}

import { useState, type ComponentProps, type ReactElement } from "react";
import CustomMetricIcon from "@/icons/custom-metric.svg?react";
import { DashboardChartCard } from "./DashboardChartCard";
import { customDefToChartConfig, setCustomChartConfigs, setMetricOverrides } from "../../charts/metricChartConfig";

// Stands in for the dashboard, which owns the selection. Fallback for an
// untracked or saved id is the dashboard's job and is tested there.
function Card({
  initialMetric,
  ...props
}: Omit<ComponentProps<typeof DashboardChartCard>, "selectedMetricId" | "onSelect"> & {
  initialMetric?: string;
}) {
  const [id, setId] = useState(initialMetric ?? props.tracked[0]?.id ?? "");
  return <DashboardChartCard {...props} selectedMetricId={id} onSelect={setId} />;
}

// The plot is a link, so the card needs a router.
const render = (ui: ReactElement) => rtlRender(ui, { wrapper: MemoryRouter });

function getSelect(container: HTMLElement): HTMLSelectElement {
  const select = container.querySelector("select");
  if (!select) throw new Error("select not found");
  return select as HTMLSelectElement;
}

function getSvgTitle(container: HTMLElement): string {
  const svg = container.querySelector("svg.chartSvg, svg[class*='chartSvg']");
  if (!svg) throw new Error("chart svg not found");
  const labelledBy = svg.getAttribute("aria-labelledby");
  if (!labelledBy) throw new Error("svg missing aria-labelledby");
  const title = container.querySelector(`#${CSS.escape(labelledBy)}`);
  return title?.textContent ?? "";
}

function getSvgDesc(container: HTMLElement): string {
  const svg = container.querySelector("svg.chartSvg, svg[class*='chartSvg']");
  if (!svg) throw new Error("chart svg not found");
  const describedBy = svg.getAttribute("aria-describedby");
  if (!describedBy) throw new Error("svg missing aria-describedby");
  const desc = container.querySelector(`#${CSS.escape(describedBy)}`);
  return desc?.textContent ?? "";
}

describe("DashboardChartCard", () => {
  it("marks the picker, chart and range picker for the guided tour", () => {
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["hydration"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    const hook = (id: string) => container.querySelector(`[data-tour="${id}"]`);
    expect(hook("dash-chart-picker")?.querySelector("select")).toBeTruthy();
    expect(hook("dash-chart")?.tagName.toLowerCase()).toBe("svg");
    expect(hook("dash-range")?.getAttribute("role")).toBe("group");
    expect(hook("dash-chart-type")?.getAttribute("aria-label")).toMatch(/graph type/);
  });

  it("seeds the dropdown to the first tracked metric and reflects its name in the chart <title>", () => {
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["hydration", "sleepTime"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    expect(getSelect(container).value).toBe("hydration");
    expect(getSvgTitle(container)).toBe("Urine Color");
    // Range picker label includes the metric name (per the
    // DashboardChartCard wiring `${metric.name} time range`).
    expect(
      container.querySelector('[role="group"][aria-label="Urine Color time range"]'),
    ).toBeTruthy();
  });

  it("changing the dropdown updates both the SVG <title> and the picker label", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["hydration", "sleepTime"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    await user.selectOptions(getSelect(container), "sleepTime");
    expect(getSelect(container).value).toBe("sleepTime");
    expect(getSvgTitle(container)).toBe("Total Sleep Time");
    expect(
      container.querySelector(
        '[role="group"][aria-label="Total Sleep Time time range"]',
      ),
    ).toBeTruthy();
  });

  it("re-rendered with a smaller tracked list and its new selection, shows no stale name (desync regression)", () => {
    // This is the regression that the QA finding's HIGH item called out:
    // the SVG <title> / dropdown could continue to show a metric that was
    // no longer in the tracked list. The dashboard picks the fallback
    // selection; the card must follow it everywhere.
    const { container, rerender } = render(
      <DashboardChartCard
        tracked={trackedOf("health", ["hydration", "sleepTime"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
        selectedMetricId="sleepTime"
        onSelect={() => {}}
      />,
    );
    expect(getSvgTitle(container)).toBe("Total Sleep Time");

    rerender(
      <DashboardChartCard
        tracked={trackedOf("health", ["hydration"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
        selectedMetricId="hydration"
        onSelect={() => {}}
      />,
    );

    // SelectField always renders a disabled placeholder <option value="">,
    // so filter it out before asserting on the real choices.
    const select = getSelect(container);
    const optionValues = Array.from(select.options)
      .map((o) => o.value)
      .filter((v) => v !== "");
    expect(optionValues).toEqual(["hydration"]);
    expect(select.value).toBe("hydration");
    expect(getSvgTitle(container)).toBe("Urine Color");
    expect(getSvgDesc(container)).toContain("Urine Color");
    expect(getSvgDesc(container)).not.toContain("Total Sleep Time");
  });

  it("offers the custom-metric icon for a metric without its own glyph", () => {
    const schedule = resolveSchedule(undefined);
    const custom: TrackedMetric = { id: "mood", name: "Mood", type: "health", section: sectionFor(schedule), schedule };
    const { container } = render(
      <Card tracked={[custom]} healthEntries={[]} performanceEntries={[]} competitionEntries={[]} />,
    );
    const trigger = container.querySelector("svg[class*='triggerIcon']");
    const expected = render(<CustomMetricIcon />).container.querySelector("svg");
    expect(trigger?.innerHTML).toBeTruthy();
    expect(trigger?.innerHTML).toBe(expected?.innerHTML);
  });

  it("renders the loading skeleton variant when loading=true (does not flash zero-axes)", () => {
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["hydration"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
        loading
      />,
    );
    // Per spec the loading text replaces the placeholder copy.
    const text = container.querySelector("svg text");
    expect(text?.textContent).toBe("Loading chart data...");
    // SR description switches to the loading sentence.
    expect(getSvgDesc(container)).toBe("Urine Color chart is loading.");
  });

  it("works with competition metric definitions and renders an empty state when nothing is tracked", () => {
    const { container, rerender } = render(
      <Card
        tracked={trackedOf("competition", ["goals"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    const initialName = getSvgTitle(container);
    expect(initialName.length).toBeGreaterThan(0);
    // Un-track everything: chart and picker disappear, replaced by a
    // human-readable empty-state message. Previously the chart fell
    // back to allMetrics[0], producing a chart for an untracked metric
    // while the picker sat empty — exactly the inconsistency we want
    // to avoid.
    rerender(
      <Card
        tracked={[]}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    expect(container.querySelector("svg")).toBeNull();
    expect(container.querySelector("select")).toBeNull();
    expect(container.textContent).toContain("No tracked metrics.");
  });

  it("dropdown lists exactly the tracked metrics by name (catches label/value mismatches)", () => {
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["hydration", "protein"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    const select = getSelect(container);
    // SelectField always renders a disabled placeholder option as the
    // first <option value="">; filter it out so the assertion is on the
    // real choices.
    const realOptions = Array.from(select.options).filter(
      (o) => o.value !== "",
    );
    const labels = realOptions.map((o) => o.textContent);
    expect(labels).toContain("Urine Color");
    expect(labels).toContain("Protein Intake");
    expect(labels.length).toBe(2);
    // One picker spans every category, so its label names no category.
    const label = within(container as HTMLElement).getByText("Metric");
    expect(label).toBeTruthy();
  });

  it("adds the hero goal to the chart description", () => {
    setMetricOverrides({ leanMass: { heroName: "Coach", heroGoalRaw: 70 } });
    try {
      const { container } = render(
        <Card
          tracked={trackedOf("health", ["leanMass"])}
          healthEntries={[]}
          performanceEntries={[]}
          competitionEntries={[]}
        />,
      );
      expect(getSvgDesc(container)).toContain("Hero goal: Coach, 70 kg.");
    } finally {
      setMetricOverrides({});
    }
  });
});

// The metric pick is saved to the profile; the range is exploratory and
// follows the shown metric's cadence.
describe("DashboardChartCard - metric pick and range", () => {
  let resetProfile: (() => void) | null = null;

  beforeEach(() => {
    ctx.updateProfile.mockClear();
  });
  afterEach(() => {
    resetProfile?.();
    resetProfile = null;
  });

  function getActiveRange(container: HTMLElement): string {
    const pressed = container.querySelector(
      '[role="group"] button[aria-pressed="true"]',
    );
    // textContent is e.g. "30d (Last 30 days)"; the leading token is the key.
    return pressed?.textContent?.trim().split(" ")[0] ?? "";
  }

  function clickRange(container: HTMLElement, key: string) {
    const btn = within(container)
      .getAllByRole("button")
      .find((b) => b.textContent?.startsWith(key));
    if (!btn) throw new Error(`${key} range button not found`);
    return userEvent.setup().click(btn);
  }

  const monthlyLeanMass = () => ({
    ...trackedOf("health", ["leanMass"])[0],
    schedule: { period: "monthly" as const },
  });

  it("ignores a saved range and opens at the metric's own range", () => {
    resetProfile = setProfile({
      dashboardCharts: { main: { metric: "hydration", range: "30d" } },
    });
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["hydration"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    expect(getActiveRange(container)).toBe("7d");
  });

  it("opens a less-than-daily first metric at its cadence's range", () => {
    const { container } = render(
      <Card
        initialMetric="leanMass"
        tracked={[monthlyLeanMass()]}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    expect(getActiveRange(container)).toBe("3mo");
  });

  it("saves only the metric when the dropdown changes", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["hydration", "sleepTime"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    await user.selectOptions(getSelect(container), "sleepTime");
    expect(ctx.updateProfile).toHaveBeenCalledWith({
      dashboardCharts: { main: { metric: "sleepTime" } },
    });
  });

  it("shows the trend over the chart's range next to the metric picker", () => {
    const healthEntries = [6, 6, 6, 7, 8, 8, 8].map((sleepTime, i) => ({
      version: 1,
      date: isoAtDaysAgo(6 - i),
      sleepTime,
      availability: {},
    }));
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["sleepTime"])}
        healthEntries={healthEntries}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    const controls = getSelect(container).closest("[class*='chartCardControls']") as HTMLElement;
    expect(within(controls).getByText(/^▲ \d+%$/)).toBeTruthy();
    expect(getSvgDesc(container)).toMatch(/Trend: up \d+% over the last 7 days, improving\.$/);
  });

  it("does not save a range pick, and drops it when the metric changes", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["hydration", "sleepTime"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    await clickRange(container, "30d");
    expect(getActiveRange(container)).toBe("30d");
    expect(ctx.updateProfile).not.toHaveBeenCalled();
    await user.selectOptions(getSelect(container), "sleepTime");
    expect(getActiveRange(container)).toBe("7d");
  });

  it("moves to each metric's range when switching between cadences", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Card
        tracked={[...trackedOf("health", ["hydration"]), monthlyLeanMass()]}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    await user.selectOptions(getSelect(container), "leanMass");
    expect(getActiveRange(container)).toBe("3mo");
    await user.selectOptions(getSelect(container), "hydration");
    expect(getActiveRange(container)).toBe("7d");
  });

  it("lists metrics from every category in one dropdown", () => {
    const tracked = [...trackedOf("health", ["hydration"]), ...trackedOf("competition", ["goals"])];
    const { container } = render(
      <Card tracked={tracked} healthEntries={[]} performanceEntries={[]} competitionEntries={[]} />,
    );
    const labels = Array.from(getSelect(container).options).map((o) => o.textContent);
    expect(labels).toEqual(["Urine Color", expect.stringMatching(/Goals/)]);
  });

  it("links the plot to logging the selected metric, and follows the picker", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["hydration", "sleepTime"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    const link = () => within(container).getByRole("link");
    expect(link().getAttribute("href")).toBe("/log?metric=hydration");
    expect(link().getAttribute("aria-label")).toBe("Log Urine Color data");
    await user.selectOptions(getSelect(container), "sleepTime");
    expect(link().getAttribute("href")).toBe("/log?metric=sleepTime");
  });

  it("keeps the picker and Show data toggle outside the link", () => {
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["hydration"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    const link = within(container).getByRole("link");
    expect(link.contains(getSelect(container))).toBe(false);
    expect(link.contains(within(container).getByRole("button", { name: "Show data" }))).toBe(false);
  });

  it("reports a pick to the parent through onSelect", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const { container } = render(
      <DashboardChartCard
        tracked={trackedOf("health", ["hydration", "sleepTime"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
        selectedMetricId="hydration"
        onSelect={onSelect}
      />,
    );
    await user.selectOptions(getSelect(container), "sleepTime");
    expect(onSelect).toHaveBeenCalledWith("sleepTime");
  });
});

describe("graph type", () => {
  afterEach(() => {
    setMetricOverrides({});
    setCustomChartConfigs({});
  });

  it("draws a donut when the metric's type is donut", () => {
    setMetricOverrides({ leanMass: { chartType: "donut" } });
    const { container } = render(
      <Card tracked={trackedOf("health", ["leanMass"])} healthEntries={[]} performanceEntries={[]} competitionEntries={[]} />,
    );
    expect(container.querySelector('circle[class*="donutTrack"]')).toBeTruthy();
    expect(screen.getByRole("button", { name: "Average Goal Achievement" })).toHaveAttribute("aria-pressed", "true");
  });

  it("saves a built-in's pick, clearing it when it matches the default", async () => {
    render(<Card tracked={trackedOf("health", ["leanMass"])} healthEntries={[]} performanceEntries={[]} competitionEntries={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Average Goal Achievement" }));
    expect(ctx.saveOverride).toHaveBeenLastCalledWith("leanMass", { chartType: "donut" });
    // The mocked save does not reach the overlay, so apply it as the provider would.
    act(() => setMetricOverrides({ leanMass: { chartType: "donut" } }));
    await userEvent.click(screen.getByRole("button", { name: "Daily values" }));
    expect(ctx.saveOverride).toHaveBeenLastCalledWith("leanMass", { chartType: null });
  });

  it("describes the donut to screen readers", () => {
    setMetricOverrides({ leanMass: { chartType: "donut" } });
    const { container } = render(
      <Card tracked={trackedOf("health", ["leanMass"])} healthEntries={[]} performanceEntries={[]} competitionEntries={[]} />,
    );
    expect(container.querySelector("desc")!.textContent).toMatch(/No entries\.|achieved \d+% of days this period\./);
  });

  it("does not save when the pressed type is picked again", async () => {
    ctx.saveOverride.mockClear();
    render(<Card tracked={trackedOf("health", ["leanMass"])} healthEntries={[]} performanceEntries={[]} competitionEntries={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Daily values" }));
    expect(ctx.saveOverride).not.toHaveBeenCalled();
  });

  it("saves a custom metric's pick through updateMetric", async () => {
    ctx.saveOverride.mockClear();
    ctx.updateMetric.mockClear();
    const customDef: CustomMetricDef = {
      id: "c_w",
      ownerId: "u1",
      name: "Stretch Time",
      metricType: "health",
      primitive: "numeric",
      unit: "min",
      goalRaw: 10,
      yTopRaw: 20,
      yBottomRaw: 0,
      inputType: "numeric",
      referenceUrl: "",
      createdAt: 0,
      updatedAt: 0,
    };
    setCustomChartConfigs({ c_w: customDefToChartConfig(customDef) });
    const tracked: TrackedMetric[] = [
      { id: "c_w", name: "Stretch Time", type: "health", section: "daily", customDef } as TrackedMetric,
    ];
    render(<Card tracked={tracked} healthEntries={[]} performanceEntries={[]} competitionEntries={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Average Goal Achievement" }));
    expect(ctx.updateMetric).toHaveBeenLastCalledWith("c_w", { chartType: "donut" });
    expect(ctx.saveOverride).not.toHaveBeenCalled();
  });
});

describe("related practice and game metric", () => {
  afterEach(() => setMetricOverrides({}));

  const todayWith = (metrics: PerformanceEntry["metrics"]): PerformanceEntry[] => [
    { ...emptyPerformanceEntry(isoAtDaysAgo(0)), metrics },
  ];
  const draw = (metrics: PerformanceEntry["metrics"]) =>
    render(
      <Card
        tracked={trackedOf("performance", ["peakVelocity"])}
        healthEntries={[]}
        performanceEntries={todayWith(metrics)}
        competitionEntries={[]}
      />,
    );

  it("names both series and averages with the profile's game term, and heads the table with it", () => {
    const reset = setProfile({ competitionTerm: "match" });
    try {
      const { container } = draw({ peakVelocity: 7, peakVelocityGame: 6 });
      expect(getSvgDesc(container)).toContain(
        "Practice and Match bars side by side. Practice average: 7 m/s. Match average: 6 m/s.",
      );
      expect(screen.getByRole("columnheader", { name: "Match" })).toBeInTheDocument();
    } finally {
      reset();
    }
  });

  it("describes both donut percentages in the label's words", () => {
    setMetricOverrides({ peakVelocity: { chartType: "donut", goalRaw: 6.5 } });
    const { container } = draw({ peakVelocity: 7, peakVelocityGame: 6 });
    expect(getSvgDesc(container)).toContain(
      "Goal of 6.5 m/s achieved. Practice: 100% of practices. Game: 0% of games.",
    );
  });
});

describe("DashboardChartCard, Yes/No", () => {
  it("draws one bar per answer by date and describes the counts, not a goal or average", () => {
    const answer = (daysAgo: number, win: number) => ({
      ...emptyCompetitionEntry(isoAtDaysAgo(daysAgo)),
      metrics: { winningPercentage: win },
    });
    // Winning Percentage is as-needed, so the card opens at 3 months.
    const { container } = render(
      <Card
        tracked={trackedOf("competition", ["winningPercentage"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[answer(40, 1), answer(10, 0), answer(3, 1)]}
      />,
    );
    expect(container.querySelectorAll('rect[class*="barAtOrAboveGoal"]')).toHaveLength(2);
    expect(container.querySelectorAll('rect[class*="barBelowGoal"]')).toHaveLength(1);
    const desc = getSvgDesc(container);
    expect(desc).toContain("Win 2, Loss 1.");
    expect(desc).not.toMatch(/Goal|average/);
  });
});
