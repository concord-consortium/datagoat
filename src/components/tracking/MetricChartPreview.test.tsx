// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MetricChartPreview } from "./MetricChartPreview";
import { getBaseMetricChartConfig } from "../../charts/metricChartConfig";

// sleepEfficiency: axis 0%..100%, values formatted with "%".
const sleepEff = getBaseMetricChartConfig("sleepEfficiency");
// hydration (Urine Color): upside-down axis, top 1, bottom 8.
const hydration = getBaseMetricChartConfig("hydration");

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

describe("MetricChartPreview", () => {
  it("titles the card and the chart with the metric name", () => {
    const region = renderPreview(85);
    expect(within(region).getByText("Sleep Efficiency")).toBeInTheDocument();
    expect(
      within(region).getByRole("img", { name: "Sleep Efficiency chart preview" }),
    ).toHaveAccessibleDescription("Sample data. Goal 85%, y-axis from 0% to 100%.");
  });

  it("leaves the goal out of the description when there is no goal", () => {
    const region = renderPreview(undefined);
    expect(
      within(region).getByRole("img", { name: "Sleep Efficiency chart preview" }),
    ).toHaveAccessibleDescription("Sample data. Y-axis from 0% to 100%.");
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

  it.each([
    ["above the top", 120, "120%"],
    ["below the bottom", -5, "-5%"],
  ])("notes a goal %s of the y-axis", (_where, goal, shown) => {
    const region = renderPreview(goal);
    expect(within(region).getByText(OUTSIDE)).toHaveTextContent(
      `Your goal (${shown}) is outside the y-axis range`,
    );
  });

  it("has no note for a goal inside the range", () => {
    expect(within(renderPreview(85)).queryByText(OUTSIDE)).toBeNull();
  });

  it("has no note when there is no goal", () => {
    expect(within(renderPreview(undefined)).queryByText(OUTSIDE)).toBeNull();
  });

  it("checks an upside-down axis the right way round", () => {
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
});
