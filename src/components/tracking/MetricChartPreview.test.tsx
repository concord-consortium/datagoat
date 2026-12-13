// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MetricChartPreview } from "./MetricChartPreview";
import { getBaseMetricChartConfig } from "../../charts/metricChartConfig";
import { computeAverage } from "../../charts/chartSeries";
import { generatePreviewSeries } from "../../charts/previewSeries";

// sleepEfficiency: axis 0%..100%, values formatted with "%".
const sleepEff = getBaseMetricChartConfig("sleepEfficiency");
// hydration (Urine Color): upside-down axis, top 1, bottom 8.
const hydration = getBaseMetricChartConfig("hydration");
// leanMass: a metric with a separate unit ("kg").
const leanMass = getBaseMetricChartConfig("leanMass");

function renderPreview(
  goal: number | undefined,
  config = sleepEff,
  name = "Sleep Efficiency",
) {
  render(
    <MetricChartPreview
      metricId="sleepEfficiency"
      name={name}
      config={config}
      random={config.random}
      goal={goal}
    />,
  );
  return screen.getByRole("region", { name: "Chart Preview" });
}

const OUTSIDE = /is outside the y-axis range/;

// The 7-day sample average for Sleep Efficiency, rounded like the chart's
// average badge (avgDecimals 0) and formatted with "%".
function sleepEffAverage(): string {
  const series = generatePreviewSeries(sleepEff.random, 7, "sleepEfficiency");
  const average = computeAverage(series)!;
  return sleepEff.formatValue(Number(average.toFixed(sleepEff.avgDecimals ?? 1)));
}

describe("MetricChartPreview", () => {
  it("describes the hero and the axis stretched to reach it", () => {
    const region = renderPreview(85, { ...sleepEff, heroName: "Coach", heroGoalRaw: 120 });
    expect(
      within(region).getByRole("img", { name: "Sleep Efficiency chart preview" }),
    ).toHaveAccessibleDescription(
      `Sample data. Goal 85%, hero goal Coach 120%, average ${sleepEffAverage()}, y-axis from 0% to 120%.`,
    );
  });

  it("titles the card and the chart with the metric name", () => {
    const region = renderPreview(85);
    expect(within(region).getByText("Sleep Efficiency")).toBeInTheDocument();
    expect(
      within(region).getByRole("img", { name: "Sleep Efficiency chart preview" }),
    ).toHaveAccessibleDescription(
      `Sample data. Goal 85%, average ${sleepEffAverage()}, y-axis from 0% to 100%.`,
    );
  });

  it("gives the goal and average with the unit, as the badges show them", () => {
    render(
      <MetricChartPreview
        metricId="leanMass"
        name="Lean Mass"
        config={leanMass}
        random={leanMass.random}
        goal={65}
      />,
    );
    const series = generatePreviewSeries(leanMass.random, 7, "leanMass");
    const average = Number(
      computeAverage(series)!.toFixed(leanMass.avgDecimals ?? 1),
    );
    const avgText = `${leanMass.formatValue(average)} kg`;
    const chart = screen.getByRole("img", { name: "Lean Mass chart preview" });
    expect(chart).toHaveAccessibleDescription(
      `Sample data. Goal 65 kg, average ${avgText}, y-axis from ${leanMass.formatValue(
        leanMass.yBottomRaw,
      )} to ${leanMass.formatValue(leanMass.yTopRaw)}.`,
    );
    // The same text as the visible goal and average badges.
    expect(screen.getByText("65 kg")).toBeInTheDocument();
    expect(screen.getByText(`Avg: ${avgText}`)).toBeInTheDocument();
  });

  it("leaves the goal out of the description when there is no goal", () => {
    const region = renderPreview(undefined);
    expect(
      within(region).getByRole("img", { name: "Sleep Efficiency chart preview" }),
    ).toHaveAccessibleDescription(
      `Sample data. Average ${sleepEffAverage()}, y-axis from 0% to 100%.`,
    );
  });

  it("has no Show data button", () => {
    const region = renderPreview(85);
    expect(within(region).queryByRole("button", { name: /show data/i })).toBeNull();
  });

  it("has a time range picker", () => {
    const region = renderPreview(85);
    expect(
      within(region).getByRole("group", { name: "Sleep Efficiency preview time range" }),
    ).toBeInTheDocument();
  });

  it("redraws the sample data and the date line for another time range", () => {
    const region = renderPreview(85);
    const bars = () => region.querySelectorAll("rect > title");
    expect(bars()).toHaveLength(7);
    expect(within(region).getByText("Last 7 days")).toBeInTheDocument();

    fireEvent.click(within(region).getByRole("button", { name: /^2w/ }));

    expect(bars()).toHaveLength(14);
    expect(within(region).getByText("Last 2 weeks")).toBeInTheDocument();
    expect(within(region).queryByText("Last 7 days")).toBeNull();
  });

  it.each([
    ["above the top", 120, "120%"],
    ["below the bottom", -5, "-5%"],
  ])("notes a goal %s of the y-axis", (_where, goal, shown) => {
    const region = renderPreview(goal);
    expect(within(region).getByText(OUTSIDE)).toHaveTextContent(
      `Your goal (${shown}) is outside the y-axis range`,
    );
  });

  it("says in the description that an off-axis goal isn't shown", () => {
    const region = renderPreview(120);
    expect(
      within(region).getByRole("img", { name: "Sleep Efficiency chart preview" }),
    ).toHaveAccessibleDescription(
      `Sample data. Goal 120% (outside the y-axis, not shown), average ${sleepEffAverage()}, y-axis from 0% to 100%.`,
    );
  });

  it("puts the note in a status region that is there before the note", () => {
    const { rerender } = render(
      <MetricChartPreview
        metricId="sleepEfficiency"
        name="Sleep Efficiency"
        config={sleepEff}
        random={sleepEff.random}
        goal={85}
      />,
    );
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();

    rerender(
      <MetricChartPreview
        metricId="sleepEfficiency"
        name="Sleep Efficiency"
        config={sleepEff}
        random={sleepEff.random}
        goal={120}
      />,
    );
    expect(screen.getByRole("status")).toBe(status);
    expect(status).toHaveTextContent(OUTSIDE);
  });

  it("gives the goal's unit in the note", () => {
    render(
      <MetricChartPreview
        metricId="leanMass"
        name="Lean Mass"
        config={leanMass}
        random={leanMass.random}
        goal={leanMass.yTopRaw + 100}
      />,
    );
    expect(screen.getByText(OUTSIDE)).toHaveTextContent(
      `Your goal (${leanMass.formatValue(leanMass.yTopRaw + 100)} kg) is outside`,
    );
  });

  it("gives the goal range instead of y-axis advice for a goal outside it", () => {
    render(
      <MetricChartPreview
        metricId="sleepEfficiency"
        name="Sleep Efficiency"
        config={sleepEff}
        random={sleepEff.random}
        goal={120}
        goalRange={{ min: 0, max: 100 }}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Your goal (120%) must be between 0 and 100.",
    );
    expect(screen.queryByText(OUTSIDE)).toBeNull();
  });

  it("has no note for a goal inside the range", () => {
    expect(within(renderPreview(85)).queryByText(OUTSIDE)).toBeNull();
  });

  it("has no note when there is no goal", () => {
    expect(within(renderPreview(undefined)).queryByText(OUTSIDE)).toBeNull();
  });

  it("checks an upside-down axis the right way around", () => {
    // Top 1, bottom 8: 3 is inside, 0 and 9 are outside.
    expect(
      within(renderPreview(3, hydration, "Urine Color")).queryByText(OUTSIDE),
    ).toBeNull();
  });

  it.each([0, 9])("notes goal %s outside an upside-down axis", (goal) => {
    expect(
      within(renderPreview(goal, hydration, "Urine Color")).getByText(OUTSIDE),
    ).toBeInTheDocument();
  });

  it("describes the donut instead of the axis when the type is donut", () => {
    render(
      <MetricChartPreview
        metricId="leanMass"
        name="Lean Mass"
        config={{ ...leanMass, chartType: "donut" }}
        random={leanMass.random}
        goal={65}
      />,
    );
    const desc = document.querySelector("svg desc")!.textContent!;
    expect(desc).toMatch(/^Sample data\. Goal of 65 kg achieved \d+% of days this period\.$/);
  });

  it("draws a related metric's sample data as a practice and game pair", () => {
    const peakVelocity = getBaseMetricChartConfig("peakVelocity");
    render(
      <MetricChartPreview
        metricId="peakVelocity"
        name="Peak Velocity"
        config={peakVelocity}
        random={peakVelocity.random}
        goal={8}
        gameLabel="Match"
      />,
    );
    expect(document.querySelectorAll('rect[class*="barGame"]')).toHaveLength(7);
    expect(document.querySelector("svg desc")!.textContent).toMatch(
      /^Sample data\. Goal 8 m\/s, practice average [\d.]+ m\/s, Match average [\d.]+ m\/s, y-axis from 0 to 15\.$/,
    );
  });

  it("describes a related metric's donut in the label's words", () => {
    const availability = getBaseMetricChartConfig("availability");
    render(
      <MetricChartPreview
        metricId="availability"
        name="Availability"
        config={{ ...availability, chartType: "donut" }}
        random={(rng) => (rng() < 0.75 ? 100 : 0)}
        goal={80}
        gameLabel="Match"
      />,
    );
    expect(document.querySelector("svg desc")!.textContent).toMatch(
      /^Sample data\. Goal of 80% achieved\. Practice: \d+% of practices\. Match: \d+% of matches\.$/,
    );
  });

  it("counts each side's sample Yes and No, with no goal or average", () => {
    const availability = getBaseMetricChartConfig("availability");
    render(
      <MetricChartPreview
        metricId="availability"
        name="Availability"
        config={availability}
        random={(rng) => (rng() < 0.75 ? 100 : 0)}
        goal={80}
        gameLabel="Match"
      />,
    );
    expect(document.querySelectorAll('rect[class*="barGame"]')).toHaveLength(7);
    expect(document.querySelector("svg desc")!.textContent).toMatch(
      /^Sample data\. Practice: Yes \d, No \d\. Match: Yes \d, No \d\.$/,
    );
  });

  it("words Winning Percentage's sample answers as wins and losses", () => {
    const winning = getBaseMetricChartConfig("winningPercentage");
    render(<MetricChartPreview metricId="winningPercentage" name="Winning Percentage" config={winning} random={winning.random} />);
    expect(document.querySelector("svg desc")!.textContent).toMatch(/^Sample data\. Win \d, Loss \d\.$/);
  });

  it("gives no y-axis note for a Yes/No metric, which draws no goal line", () => {
    const availability = getBaseMetricChartConfig("availability");
    render(
      <MetricChartPreview
        metricId="availability"
        name="Availability"
        config={{ ...availability, yTopRaw: 50 }}
        random={availability.random}
        goal={80}
      />,
    );
    expect(screen.queryByText(/outside the y-axis range/)).toBeNull();
  });
});
