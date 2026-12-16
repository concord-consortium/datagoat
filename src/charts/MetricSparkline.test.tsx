// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { MetricSparkline } from "./MetricSparkline";

function series(values: Array<number | null>) {
  return values.map((value, i) => ({
    date: `2026-07-${String(i + 1).padStart(2, "0")}`,
    value,
  }));
}

describe("MetricSparkline", () => {
  it("renders one bar per non-null day", () => {
    const { container } = render(
      <MetricSparkline metricId="hydration" data={series([1, null, 3, null, 5, 2, 4])} />,
    );
    // 5 non-null values -> 5 bar rects; null days render nothing.
    expect(container.querySelectorAll("rect")).toHaveLength(5);
  });

  it("renders the x-axis baseline and no bars for an all-null series", () => {
    const { container } = render(
      <MetricSparkline metricId="hydration" data={series([null, null, null])} />,
    );
    expect(container.querySelectorAll("rect")).toHaveLength(0);
    expect(container.querySelectorAll("line")).toHaveLength(1); // x-axis only (no y-axis)
  });

  it("renders an svg for an inverted metric (hydration) without throwing", () => {
    const { container } = render(
      <MetricSparkline metricId="hydration" data={series([1, 2, 3, 4, 5, 6, 7])} />,
    );
    expect(container.querySelector("svg")).toBeTruthy();
    expect(container.querySelectorAll("rect")).toHaveLength(7);
  });

  it("draws a paired series as practice and game halves", () => {
    const { container } = render(
      <MetricSparkline
        metricId="availability"
        goalRaw={80}
        data={[
          { date: "2026-07-01", value: 100, gameValue: 0 },
          { date: "2026-07-02", value: null, gameValue: 100 },
        ]}
      />,
    );
    expect(container.querySelectorAll('rect[class*="barGame"]')).toHaveLength(2);
    expect(container.querySelectorAll('rect[class*="barAtOrAboveGoal"]')).toHaveLength(1);
  });

  it("draws Yes/No answers up and down from a middle baseline", () => {
    const { container } = render(<MetricSparkline metricId="winningPercentage" data={series([1, 0])} />);
    // 16px tall: plot 1..14, baseline 7.5.
    expect(container.querySelector("line")!.getAttribute("y1")).toBe("7.5");
    const [win, loss] = [...container.querySelectorAll("rect")];
    expect([win.getAttribute("y"), win.getAttribute("height")]).toEqual(["1", "6.5"]);
    expect([loss.getAttribute("y"), loss.getAttribute("height")]).toEqual(["7.5", "6.5"]);
  });
});
