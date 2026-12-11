// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { GoalDonut, GoalBar, metClass } from "./GoalDonut";
import { getMetricChartConfig } from "./metricChartConfig";

const days = (...v: Array<number | null>) => v.map((value, i) => ({ date: `2026-01-0${i + 1}`, value }));
const R = 52;
const C = 2 * Math.PI * R;

function donut(props: Partial<React.ComponentProps<typeof GoalDonut>> = {}) {
  return render(
    <svg>
      <GoalDonut data={days(70, 60, 80, 90)} goalRaw={65} config={getMetricChartConfig("leanMass")} width={320} height={180} {...props} />
    </svg>,
  );
}

describe("GoalDonut", () => {
  it("draws the met arc to the percentage with the labels", () => {
    const { container } = donut();
    const arc = container.querySelector('circle[class*="donutMet"]')!;
    const [len] = arc.getAttribute("stroke-dasharray")!.split(" ").map(Number);
    expect(len).toBeCloseTo(C * 0.75, 1);
    expect(arc.getAttribute("class")).not.toMatch(/donutMetScale/);
    expect(container.querySelector('text[class*="donutValue"]')!.textContent).toBe("75%");
    const box = [...container.querySelectorAll('text[class*="goalBadgeText"]')].map((t) => t.textContent);
    expect(box).toEqual(["Goal 65 kg Achieved", "75% of days"]);
  });
  it("uses the goal color for scales", () => {
    const { container } = donut({ data: days(4, 5), goalRaw: 4, config: getMetricChartConfig("mood") });
    expect(container.querySelector('circle[class*="donutMetScale"]')).toBeTruthy();
  });
  it("draws only the track at 0%", () => {
    const { container } = donut({ data: days(10, 20), goalRaw: 65 });
    expect(container.querySelector('circle[class*="donutTrack"]')).toBeTruthy();
    expect(container.querySelector('circle[class*="donutMet"]')).toBeNull();
    expect(container.querySelector('text[class*="donutValue"]')!.textContent).toBe("0%");
  });
  it("shows the empty states", () => {
    expect(donut({ goalRaw: undefined }).container.textContent).toContain("No goal set");
    const empty = donut({ data: days(null) }).container;
    const box = [...empty.querySelectorAll('text[class*="goalBadgeText"]')].map((t) => t.textContent);
    expect(box).toEqual(["Goal 65 kg Achieved", "No entries"]);
  });
});

describe("GoalBar", () => {
  it("fills to the percentage", () => {
    const { container } = render(<GoalBar percent={40} met={metClass(getMetricChartConfig("leanMass"))} />);
    const fill = container.querySelector('rect[class*="goalBarFill"]')!;
    expect(fill.getAttribute("width")).toBe("60");
    expect(fill.getAttribute("class")).toMatch(/donutMet/);
    expect(fill.getAttribute("class")).not.toMatch(/donutMetScale/);
  });
});
