// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { MetricBarChart } from "./MetricBarChart";
import { getBaseMetricChartConfig } from "./metricChartConfig";

function renderInSvg(ui: React.ReactElement) {
  return render(<svg viewBox="0 0 320 180">{ui}</svg>);
}

const sampleData = [
  { date: "2026-04-30", value: 80 },
  { date: "2026-05-01", value: 70 },
  { date: "2026-05-02", value: 88 },
  { date: "2026-05-03", value: 92 },
  { date: "2026-05-04", value: 60 },
  { date: "2026-05-05", value: 78 },
  { date: "2026-05-06", value: null }, // today missing
];

describe("MetricBarChart — integration", () => {
  it("composes axes, bars, today-ghost, goal line+badge, and avg badge", () => {
    const { container } = renderInSvg(
      <MetricBarChart
        metricId="sleepEfficiency"
        data={sampleData}
        goalRaw={75}
        averageRaw={78}
        rangeKey="7d"
        width={320}
        height={180}
      />,
    );
    // Y-axis labels (Axes)
    const txts = Array.from(container.querySelectorAll("text")).map((t) => t.textContent);
    expect(txts).toContain("100%");
    expect(txts).toContain("0%");
    // Bars (6 non-null days)
    expect(
      container.querySelectorAll(
        'rect[class*="barAtOrAboveGoal"], rect[class*="barBelowGoal"]',
      ).length,
    ).toBe(6);
    // Today ghost (today is null)
    expect(container.querySelector('polyline[class*="todayGhost"]')).toBeTruthy();
    // Goal line + badge
    expect(container.querySelector('line[class*="goalLine"]')).toBeTruthy();
    expect(txts).toContain("Goal");
    expect(txts).toContain("75%");
    // Avg badge
    expect(container.querySelector('g[class*="avgBadge"]')).toBeTruthy();
    expect(txts.some((t) => t?.includes("Avg") && t?.includes("78%"))).toBe(true);
  });

  it("works without goal or average (just axes + bars)", () => {
    const { container } = renderInSvg(
      <MetricBarChart
        metricId="goals"
        data={[{ date: "2026-05-06", value: 3 }]}
        rangeKey="7d"
        width={320}
        height={180}
      />,
    );
    expect(container.querySelector('line[class*="goalLine"]')).toBeNull();
    expect(container.querySelector('g[class*="avgBadge"]')).toBeNull();
    expect(
      container.querySelectorAll(
        'rect[class*="barAtOrAboveGoal"], rect[class*="barBelowGoal"]',
      ).length,
    ).toBe(1);
  });

  it("does not pre-round the average for time metrics (sub-minute precision)", () => {
    // sleepTime is a time metric (h:mm). A true average of 5.283 hours is
    // 5h 16.98m, which rounds to "5:17". Pre-rounding averageRaw to the
    // metric's coarse avgDecimals (1) before formatting would yield 5.3
    // hours -> "5:18" instead. The average badge must show the raw,
    // unrounded value so formatValue's own seconds/minutes rounding is
    // the only rounding that happens.
    const { container } = renderInSvg(
      <MetricBarChart
        metricId="sleepTime"
        data={[
          { date: "2026-05-05", value: 5 },
          { date: "2026-05-06", value: 6 },
        ]}
        averageRaw={5.283}
        rangeKey="7d"
        width={320}
        height={180}
      />,
    );
    const txts = Array.from(container.querySelectorAll("text")).map(
      (t) => t.textContent,
    );
    expect(txts.some((t) => t?.includes("Avg") && t?.includes("5:17"))).toBe(
      true,
    );
    expect(txts.some((t) => t?.includes("5:18"))).toBe(false);
  });

  it("uses the inverted y-scale for hydration", () => {
    // Hydration: low raw = "good" displayed at top.
    const { container } = renderInSvg(
      <MetricBarChart
        metricId="hydration"
        data={[
          { date: "2026-05-05", value: 2 }, // good (<=3)
          { date: "2026-05-06", value: 6 }, // bad (>3)
        ]}
        goalRaw={3}
        rangeKey="7d"
        width={320}
        height={180}
      />,
    );
    // 1 at-or-above (the 2), 1 below (the 6)
    expect(
      container.querySelectorAll('rect[class*="barAtOrAboveGoal"]').length,
    ).toBe(1);
    expect(
      container.querySelectorAll('rect[class*="barBelowGoal"]').length,
    ).toBe(1);
    // The "good" bar (value 2) should be taller than the "bad" bar (value 6)
    // because the inverted axis puts 1 at the top (small y) and 8 at the bottom.
    const bars = Array.from(container.querySelectorAll("rect"))
      .filter((r) => r.getAttribute("class")?.includes("barAtOrAboveGoal") ||
                     r.getAttribute("class")?.includes("barBelowGoal"))
      .map((r) => Number(r.getAttribute("height")));
    expect(bars[0]).toBeGreaterThan(bars[1]);
  });
});

describe("MetricBarChart — goal outside the axis", () => {
  // sleepEfficiency's axis is 0%..100%; hydration's is upside down (1 at
  // the top, 8 at the bottom).
  function goalMarkers(metricId: string, goalRaw: number) {
    const { container } = renderInSvg(
      <MetricBarChart
        metricId={metricId}
        data={sampleData}
        goalRaw={goalRaw}
        rangeKey="7d"
        width={320}
        height={180}
      />,
    );
    return {
      line: container.querySelector('line[class*="goalLine"]'),
      badge: container.querySelector('g[class*="goalBadge"]'),
      coloredBars: container.querySelectorAll(
        'rect[class*="barAtOrAboveGoal"], rect[class*="barBelowGoal"]',
      ).length,
    };
  }

  it.each([
    ["above the top", "sleepEfficiency", 120],
    ["below the bottom", "sleepEfficiency", -5],
    ["above an upside-down axis", "hydration", 0],
    ["below an upside-down axis", "hydration", 9],
  ])("hides the goal line and badge for a goal %s", (_where, metricId, goal) => {
    const { line, badge, coloredBars } = goalMarkers(metricId, goal);
    expect(line).toBeNull();
    expect(badge).toBeNull();
    // The bars still use the goal for their colors.
    expect(coloredBars).toBe(6);
  });

  it.each([
    ["on the top bound", "sleepEfficiency", 100],
    ["on the bottom bound", "sleepEfficiency", 0],
    ["inside an upside-down axis", "hydration", 3],
  ])("draws the goal line and badge for a goal %s", (_where, metricId, goal) => {
    const { line, badge } = goalMarkers(metricId, goal);
    expect(line).not.toBeNull();
    expect(badge).not.toBeNull();
  });
});

describe("MetricBarChart — config prop", () => {
  it("draws the axis from the given config, not the registered one", () => {
    // sleepEfficiency's registered axis is 0%..100%.
    const config = {
      ...getBaseMetricChartConfig("sleepEfficiency"),
      yTopRaw: 90,
      yBottomRaw: 40,
    };
    const { container } = renderInSvg(
      <MetricBarChart
        metricId="sleepEfficiency"
        data={sampleData}
        rangeKey="7d"
        width={320}
        height={180}
        config={config}
      />,
    );
    const txts = Array.from(container.querySelectorAll("text")).map((t) => t.textContent);
    expect(txts).toContain("90%");
    expect(txts).toContain("40%");
    expect(txts).not.toContain("100%");
    expect(txts).not.toContain("0%");
  });
});

describe("MetricBarChart hero goal", () => {
  const base = getBaseMetricChartConfig("sleepEfficiency");

  it("draws no hero line without a hero", () => {
    const { container } = renderInSvg(
      <MetricBarChart metricId="sleepEfficiency" data={sampleData} rangeKey="7d"
        width={320} height={180} config={base} />,
    );
    expect(container.querySelector('line[class*="heroLine"]')).toBeNull();
  });

  it("draws the hero line and name on top of the goal line", () => {
    const { container } = renderInSvg(
      <MetricBarChart metricId="sleepEfficiency" data={sampleData} goalRaw={75}
        rangeKey="7d" width={320} height={180}
        config={{ ...base, heroName: "Coach", heroGoalRaw: 90 }} />,
    );
    const lines = Array.from(container.querySelectorAll("line"));
    const goalIdx = lines.findIndex((l) => l.getAttribute("class")?.includes("goalLine"));
    const heroIdx = lines.findIndex((l) => l.getAttribute("class")?.includes("heroLine"));
    expect(heroIdx).toBeGreaterThan(goalIdx);
    expect(container.querySelector('text[class*="heroLabel"]')!.textContent).toBe("Coach");
  });

  it("stretches the axis to an off-axis hero and labels the new bound", () => {
    const { container } = renderInSvg(
      <MetricBarChart metricId="sleepEfficiency" data={sampleData} rangeKey="7d"
        width={320} height={180}
        config={{ ...base, heroName: "Coach", heroGoalRaw: 120 }} />,
    );
    const txts = Array.from(container.querySelectorAll("text")).map((t) => t.textContent);
    expect(txts).toContain("120%");
    expect(txts).not.toContain("100%");
    // The hero sits at the new top of the plot.
    expect(container.querySelector('line[class*="heroLine"]')!.getAttribute("y1")).toBe("0");
  });

  it("draws the goal line when the stretched axis brings the goal onto it", () => {
    const { container } = renderInSvg(
      <MetricBarChart metricId="sleepEfficiency" data={sampleData} goalRaw={110}
        rangeKey="7d" width={320} height={180}
        config={{ ...base, heroName: "Coach", heroGoalRaw: 120 }} />,
    );
    expect(container.querySelector('line[class*="goalLine"]')).not.toBeNull();
  });

  it("stretches an inverted axis for a hero better than its top", () => {
    const { container } = renderInSvg(
      <MetricBarChart metricId="hydration" data={sampleData} rangeKey="7d"
        width={320} height={180}
        config={{ ...getBaseMetricChartConfig("hydration"), heroName: "Coach", heroGoalRaw: 0.5 }} />,
    );
    expect(container.querySelector('line[class*="heroLine"]')!.getAttribute("y1")).toBe("0");
  });

  it("does not stretch the axis when the hero is on it", () => {
    const { container } = renderInSvg(
      <MetricBarChart metricId="sleepEfficiency" data={sampleData} rangeKey="7d"
        width={320} height={180}
        config={{ ...base, heroName: "Coach", heroGoalRaw: 90 }} />,
    );
    const txts = Array.from(container.querySelectorAll("text")).map((t) => t.textContent);
    expect(txts).toContain("100%");
  });
});

describe("MetricBarChart, practice and game pair", () => {
  const paired = [
    { date: "2026-05-04", value: 10, gameValue: 0 },
    { date: "2026-05-05", value: 10, gameValue: 10 },
    { date: "2026-05-06", value: 5, gameValue: null },
  ];
  const draw = (props: Partial<React.ComponentProps<typeof MetricBarChart>> = {}) =>
    renderInSvg(
      <MetricBarChart
        metricId="peakVelocity"
        data={paired}
        goalRaw={8}
        averageRaw={25 / 3}
        rangeKey="7d"
        width={320}
        height={180}
        {...props}
      />,
    );
  const badgeTexts = (c: HTMLElement) =>
    [...c.querySelectorAll('g[class*="avgBadge"] text')].map((t) => t.textContent);

  it("stacks the game average over the practice average", () => {
    const { container } = draw({ gameLabel: "Match" });
    expect(badgeTexts(container)).toEqual(["Match Avg. 5 m/s", "Practice Avg. 8.3 m/s"]);
    const [game, practice] = [...container.querySelectorAll('g[class*="avgBadge"] rect')];
    expect(Number(practice.getAttribute("y"))).toBeGreaterThan(Number(game.getAttribute("y")));
  });

  it("leaves out the badge of a side with no readings", () => {
    const { container } = draw({ data: paired.map((d) => ({ ...d, gameValue: null })) });
    expect(badgeTexts(container)).toEqual(["Practice Avg. 8.3 m/s"]);
  });

  it("draws one goal line for both sides", () => {
    expect(draw().container.querySelectorAll('line[class*="goalLine"]')).toHaveLength(1);
  });
});

describe("MetricBarChart, Yes/No", () => {
  const answers = [
    { date: "2026-05-04", value: 100, gameValue: 0 },
    { date: "2026-05-05", value: 0, gameValue: 100 },
    { date: "2026-05-06", value: null, gameValue: null },
  ];
  const draw = (props: Partial<React.ComponentProps<typeof MetricBarChart>> = {}) =>
    renderInSvg(
      <MetricBarChart
        metricId="availability"
        data={answers}
        goalRaw={80}
        averageRaw={50}
        rangeKey="7d"
        width={320}
        height={180}
        {...props}
      />,
    ).container;
  const texts = (c: HTMLElement) => [...c.querySelectorAll("text")].map((t) => t.textContent);

  it("draws no goal line and no average badges", () => {
    const c = draw();
    expect(c.querySelector('line[class*="goalLine"]')).toBeNull();
    expect(c.querySelector('g[class*="avgBadge"]')).toBeNull();
  });

  it("draws no hero line", () => {
    const c = draw({ config: { ...getBaseMetricChartConfig("availability"), heroName: "Coach", heroGoalRaw: 90 } });
    expect(c.querySelector('line[class*="heroLine"]')).toBeNull();
  });

  it("labels the axis Y and N", () => {
    const t = texts(draw());
    expect(t).toEqual(expect.arrayContaining(["Y", "N"]));
    expect(t).not.toContain("100%");
  });

  // Plot 0..152, so the baseline is 76.
  it("ghosts an unanswered today from the baseline up", () => {
    const points = draw().querySelector('polyline[class*="todayGhost"]')!.getAttribute("points")!.trim().split(/\s+/);
    expect(points.map((p) => Number(p.split(",")[1]))).toEqual([76, 0, 0, 76]);
  });

  it("labels Winning Percentage W and L", () => {
    const c = renderInSvg(
      <MetricBarChart metricId="winningPercentage" data={[{ date: "2026-05-06", value: 1 }]} rangeKey="7d" width={320} height={180} />,
    ).container;
    expect(texts(c)).toEqual(expect.arrayContaining(["W", "L"]));
  });
});
