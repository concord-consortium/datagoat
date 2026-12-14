// @vitest-environment jsdom
import { afterEach, describe, it, expect } from "vitest";
import { render as rtlRender, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import CustomMetricIcon from "@/icons/custom-metric.svg?react";
import { QuickViewsGrid, buildQuickViewItems, type QuickViewItem } from "./QuickViewsGrid";
import { DEFAULT_PROFILE_KEY } from "../../data/profileVariants";
import { resolveSchedule } from "../../types/metricSchedule";
import { sectionFor } from "../../metrics/logSections";
import type { TrackedMetric } from "../logs/useTrackedMetrics";
import { setMetricOverrides } from "../../charts/metricChartConfig";
import { generateDemoSeries } from "../../charts/useChartSeries";
import type { SchedulePeriod } from "../../types/metricSchedule";

// Cards are links, so they need a router.
const render = (ui: ReactElement) => rtlRender(ui, { wrapper: MemoryRouter });

const series = (...vals: Array<number | null>) => vals.map((value, i) => ({ date: `2026-01-${String(i + 1).padStart(2, "0")}`, value }));

const item = (patch: Partial<QuickViewItem> = {}): QuickViewItem => {
  const s = patch.series ?? series(80, 82, 81, 85, 88, 90, 91);
  return { id: "sleepEfficiency", name: "Sleep Efficiency", period: "daily", series: s, loggedValues: s, ...patch };
};

describe("QuickViewsGrid", () => {
  afterEach(() => setMetricOverrides({}));

  it("marks only the first card for the guided tour", () => {
    const { container } = render(
      <QuickViewsGrid items={[item(), item({ id: "sleepTime", name: "Sleep Time" })]} />,
    );
    const marked = container.querySelectorAll('[data-tour="dash-quick-view"]');
    expect(marked).toHaveLength(1);
    expect(marked[0].textContent).toContain("Sleep Efficiency");
  });

  it("renders one card per item with name, average, and trend", () => {
    render(<QuickViewsGrid items={[item()]} />);
    expect(screen.getByText("Sleep Efficiency")).toBeTruthy();
    expect(screen.getByText("85%")).toBeTruthy();
    expect(screen.getByText(/▲ \d+%/)).toBeTruthy();
  });

  it("shows 'No data yet' and a dash with no points", () => {
    render(<QuickViewsGrid items={[item({ series: series(null, null, null, null, null, null, null) })]} />);
    expect(screen.getByText("No data yet")).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
  });

  it("labels each card with what its bars span", () => {
    const { rerender } = render(<QuickViewsGrid items={[item()]} />);
    expect(screen.getByText("Days")).toBeTruthy();
    rerender(<QuickViewsGrid items={[item({ period: "weekly" })]} />);
    expect(screen.getByText("Weeks")).toBeTruthy();
    rerender(<QuickViewsGrid items={[item({ period: "irregular" })]} />);
    expect(screen.getByText("Year")).toBeTruthy();
  });

  it.each<SchedulePeriod>(["daily", "yearly"])("shows a %s card's value from a single point, with no trend", (period) => {
    render(<QuickViewsGrid items={[item({ period, series: series(null, null, null, null, null, null, 80) })]} />);
    expect(screen.getByText("80%")).toBeTruthy();
    expect(screen.getByText("No trend")).toBeTruthy();
    expect(screen.getByText("Sleep Efficiency: average 80%, no trend")).toBeTruthy();
  });

  it("shows the goal-met percentage and a small donut for a donut metric", () => {
    setMetricOverrides({ sleepEfficiency: { chartType: "donut" } });
    const { container } = render(
      <QuickViewsGrid items={[item({ series: series(80, 90, 70, null), goalRaw: 80 })]} />,
    );
    expect(screen.getByText("67%")).toBeInTheDocument();
    expect(container.querySelector('circle[class*="donutMet"]')).toBeTruthy();
    expect(container.querySelector('rect[class*="barAtOrAboveGoal"]')).toBeNull();
    expect(screen.getByText(/goal met on 67% of days/)).toBeInTheDocument();
  });

  it("counts each logged value, not the period averages, for a donut metric", () => {
    setMetricOverrides({ sleepEfficiency: { chartType: "donut" } });
    // One weekly period averaging 80 from a 70 and a 90: one of two entries met.
    render(
      <QuickViewsGrid
        items={[item({ period: "weekly", series: series(80), loggedValues: [{ value: 70 }, { value: 90 }], goalRaw: 85 })]}
      />,
    );
    expect(screen.getByText("50%")).toBeInTheDocument();
  });

  it("gives each card a visually-hidden summary", () => {
    render(<QuickViewsGrid items={[item({ period: "monthly" })]} />);
    expect(screen.getByText(/Sleep Efficiency: average 85%, up \d+% over the last 7 months, improving$/)).toBeTruthy();
  });

  it("says worsening when the trend moves away from the goal", () => {
    render(<QuickViewsGrid items={[item({ series: series(91, 90, 88, 85, 82, 81, 80) })]} />);
    expect(screen.getByText(/Sleep Efficiency: average 85%, down \d+% over the last 7 days, worsening$/)).toBeTruthy();
  });

  it("shows only the arrow when the trend starts from a zero average", () => {
    render(<QuickViewsGrid items={[item({ series: series(0, 0, 0, 0, 50, 60, 70) })]} />);
    expect(screen.getByText("▲")).toBeTruthy();
    expect(screen.getByText(/Sleep Efficiency: average \d+%, up over the last 7 days, improving$/)).toBeTruthy();
  });

  it("falls back to the custom-metric icon for a metric without its own glyph", () => {
    const schedule = resolveSchedule(undefined);
    const custom: TrackedMetric = { id: "mood", name: "Mood", type: "health", section: sectionFor(schedule), schedule };
    const items = buildQuickViewItems(
      [custom],
      { healthEntries: [], performanceEntries: [], competitionEntries: [] },
      DEFAULT_PROFILE_KEY,
    );
    const { container } = render(<QuickViewsGrid items={items} />);
    const icon = container.querySelector("[class*='qvIc'] svg");
    const expected = render(<CustomMetricIcon />).container.querySelector("svg");
    expect(icon?.innerHTML).toBeTruthy();
    expect(icon?.innerHTML).toBe(expected?.innerHTML);
  });

  it("in demo mode fills every cadence with the demo generator's values on ISO dates", () => {
    const tracked = (id: string, type: TrackedMetric["type"], period: SchedulePeriod): TrackedMetric => {
      const schedule = resolveSchedule({ period });
      return { id, name: id, type, section: sectionFor(schedule), schedule };
    };
    const metrics = [
      tracked("hydration", "health", "daily"),
      tracked("fortyYardDash", "performance", "weekly"),
      tracked("leanMass", "health", "monthly"),
      tracked("verticalJump", "performance", "yearly"),
      tracked("scores", "competition", "irregular"),
    ];
    const items = buildQuickViewItems(
      metrics,
      { healthEntries: [], performanceEntries: [], competitionEntries: [] },
      DEFAULT_PROFILE_KEY,
      { demoMode: true },
    );
    for (const qv of items) {
      expect(qv.series).toHaveLength(7);
      for (const point of qv.series) expect(point.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(qv.series.map((p) => p.value)).toEqual(generateDemoSeries(qv.id, 7).map((p) => p.value));
    }
  });

  it("renders the empty message with no items", () => {
    render(<QuickViewsGrid items={[]} />);
    expect(screen.getByText("Track metrics to see their trends here.")).toBeTruthy();
  });

  it("links each card to its metric on the log page, named by its summary", () => {
    render(<QuickViewsGrid items={[item({ series: series(null, null, null, null, null, null, 80) })]} />);
    const link = screen.getByRole("link", { name: "Sleep Efficiency: average 80%, no trend, log data" });
    expect(link.getAttribute("href")).toBe("/log?metric=sleepEfficiency");
  });
});
