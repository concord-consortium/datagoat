// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { ProfileLoadState, UserProfile } from "../../types/profile";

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
}));

vi.mock("../../contexts/UserContext", () => ({
  useUser: () => ({
    loadState: ctx.loadState,
    updateProfile: ctx.updateProfile,
  }),
}));

import { HEALTH_METRICS } from "../../metrics/healthMetrics";
import { PERFORMANCE_METRICS } from "../../metrics/performanceMetrics";
import { COMPETITION_METRICS } from "../../metrics/competitionMetrics";
import { ADDABLE_COMPETITION, ADDABLE_HEALTH, ADDABLE_PERFORMANCE } from "../../metrics/addableMetrics";
import { sectionFor } from "../../metrics/logSections";
import { resolveSchedule } from "../../types/metricSchedule";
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

import { useState, type ComponentProps } from "react";
import CustomMetricIcon from "@/icons/custom-metric.svg?react";
import { DashboardChartCard } from "./DashboardChartCard";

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
    // Both names should be present.
    expect(labels).toContain("Urine Color");
    expect(labels).toContain("Protein Intake");
    expect(labels.length).toBe(2);
    // One picker spans every category, so its label names no category.
    const label = within(container as HTMLElement).getByText("Metric");
    expect(label).toBeTruthy();
  });
});

// DGT-64: the dashboard should remember which graph (metric) and time
// range the user picked per section, restoring them on reload and
// persisting changes to the profile doc.
describe("DashboardChartCard - persisted graph picks (DGT-64)", () => {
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

  it("restores the persisted time range instead of defaulting to 7d", () => {
    resetProfile = setProfile({
      dashboardCharts: { health: { range: "30d" } },
    });
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["hydration"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    expect(getActiveRange(container)).toBe("30d");
  });

  it("ignores an unknown persisted range and falls back to 7d", () => {
    resetProfile = setProfile({
      dashboardCharts: { health: { range: "bogus" } },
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

  it("rejects an Object.prototype key as a persisted range (own-property guard)", () => {
    // "toString" is inherited on every object, so an `in` check would
    // wrongly accept it; TIME_RANGE_DAYS["toString"] is a function, not
    // a day count. Must fall back to 7d.
    resetProfile = setProfile({
      dashboardCharts: { health: { range: "toString" } },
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

  it("persists the metric pick to the profile when the dropdown changes", async () => {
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
    // The write carries the full section (both picks from live local
    // state), so the sibling range "7d" rides along with the new metric.
    expect(ctx.updateProfile).toHaveBeenCalledWith({
      dashboardCharts: { main: { metric: "sleepTime", range: "7d" } },
    });
  });

  it("persists the time-range pick to the profile when a range button is clicked", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Card
        tracked={trackedOf("health", ["hydration"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    const btn = within(container)
      .getAllByRole("button")
      .find((b) => b.textContent?.startsWith("30d"));
    if (!btn) throw new Error("30d range button not found");
    await user.click(btn);
    expect(ctx.updateProfile).toHaveBeenCalledWith({
      dashboardCharts: { main: { metric: "hydration", range: "30d" } },
    });
  });

  it("preserves the section's other pick when persisting a change", async () => {
    // A pre-existing persisted range must survive a metric change (and
    // vice versa) - the write merges into the section's existing pick.
    resetProfile = setProfile({
      dashboardCharts: { health: { range: "30d" } },
    });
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
      dashboardCharts: { main: { range: "30d", metric: "sleepTime" } },
    });
  });

  it("reads the range from main before health and writes only main", async () => {
    // Which saved metric wins is the dashboard's call, tested there.
    const user = userEvent.setup();
    resetProfile = setProfile({
      dashboardCharts: { main: { metric: "sleepTime", range: "2w" }, health: { metric: "hydration", range: "30d" } },
    });
    const { container } = render(
      <Card
        initialMetric="sleepTime"
        tracked={trackedOf("health", ["hydration", "sleepTime"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    expect(getActiveRange(container)).toBe("2w");
    await user.selectOptions(getSelect(container), "hydration");
    expect(ctx.updateProfile).toHaveBeenLastCalledWith({
      dashboardCharts: { main: { metric: "hydration", range: "2w" } },
    });
  });

  it("lists metrics from every category in one dropdown", () => {
    const tracked = [...trackedOf("health", ["hydration"]), ...trackedOf("competition", ["goals"])];
    const { container } = render(
      <Card tracked={tracked} healthEntries={[]} performanceEntries={[]} competitionEntries={[]} />,
    );
    const labels = Array.from(getSelect(container).options).map((o) => o.textContent);
    expect(labels).toEqual(["Urine Color", expect.stringMatching(/Goals/)]);
  });

  it("jumps the range when a monthly metric is picked, and saves it", async () => {
    const user = userEvent.setup();
    const monthly = { ...trackedOf("health", ["leanMass"])[0], schedule: { period: "monthly" as const } };
    const { container } = render(
      <Card
        tracked={[...trackedOf("health", ["hydration"]), monthly]}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    await user.selectOptions(getSelect(container), "leanMass");
    expect(getActiveRange(container)).toBe("6mo");
    expect(ctx.updateProfile).toHaveBeenLastCalledWith({
      dashboardCharts: { main: { metric: "leanMass", range: "6mo" } },
    });
  });

  it("leaves the range alone when a daily metric is picked", async () => {
    resetProfile = setProfile({ dashboardCharts: { main: { range: "30d" } } });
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
    expect(getActiveRange(container)).toBe("30d");
    expect(ctx.updateProfile).toHaveBeenLastCalledWith({
      dashboardCharts: { main: { metric: "sleepTime", range: "30d" } },
    });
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

  it("sources the sibling pick from live local state, not the stale snapshot", async () => {
    // Regression for the metric-then-range race: updateProfile does not
    // optimistically update loadState.profile, so a second change before
    // the snapshot lands must still carry the first change. Because the
    // mock never feeds the write back into ctx.loadState, `savedChart`
    // stays empty across both changes - so if the range write sourced
    // its sibling from savedChart it would omit/clobber the metric. It
    // must instead come from live local state (the just-picked metric).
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
    const btn = within(container)
      .getAllByRole("button")
      .find((b) => b.textContent?.startsWith("30d"));
    if (!btn) throw new Error("30d range button not found");
    await user.click(btn);
    // The range write must preserve the just-picked metric "sleepTime".
    expect(ctx.updateProfile).toHaveBeenLastCalledWith({
      dashboardCharts: { main: { metric: "sleepTime", range: "30d" } },
    });
  });
});
