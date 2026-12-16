// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { GoalDonut, MiniDonut } from "./GoalDonut";
import { getMetricChartConfig } from "./metricChartConfig";
import { withGameValues } from "./chartSeries";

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
    expect(container.querySelector('text[class*="donutValue"]')!.textContent).toBe("75%");
    const box = [...container.querySelectorAll('text[class*="goalBadgeText"]')].map((t) => t.textContent);
    expect(box).toEqual(["Goal of 65 kg achieved", "75% of days this period"]);
  });
  it("uses the bar chart's green for scales too, label included", () => {
    const { container } = donut({ data: days(4, 5), goalRaw: 4, config: getMetricChartConfig("mood") });
    expect(container.querySelector('circle[class*="donutMet"]')).toBeTruthy();
    expect(container.querySelector('g[class*="donutLabel"]')).toBeTruthy();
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
    expect(box).toEqual(["Goal of 65 kg achieved", "No entries"]);
  });
});

describe("MiniDonut", () => {
  it("draws the met arc to the percentage", () => {
    const { container } = render(<MiniDonut percent={40} />);
    const arc = container.querySelector('circle[class*="donutMet"]')!;
    const r = Number(arc.getAttribute("r"));
    const [len] = arc.getAttribute("stroke-dasharray")!.split(" ").map(Number);
    expect(len).toBeCloseTo(2 * Math.PI * r * 0.4, 1);
  });
  it("draws only the outline at 0%", () => {
    const { container } = render(<MiniDonut percent={0} />);
    expect(container.querySelectorAll('circle[class*="donutTrack"]')).toHaveLength(2);
    expect(container.querySelector('circle[class*="donutMet"]')).toBeNull();
  });
});
describe("GoalDonut, practice and game pair", () => {
  const availability = getMetricChartConfig("availability");
  const paired = withGameValues(days(100, 100, 0, 100), days(0, 100, null, null));
  const draw = (props: Partial<React.ComponentProps<typeof GoalDonut>> = {}) =>
    donut({ data: paired, goalRaw: 80, config: availability, gameLabel: "Match", ...props });
  const boxLines = (c: HTMLElement) =>
    [...c.querySelectorAll('text[class*="goalBadgeText"]')].map((t) => t.textContent);
  const share = (arc: Element) => {
    const [len, circumference] = arc.getAttribute("stroke-dasharray")!.split(" ").map(Number);
    return len / circumference;
  };

  it("nests a thinner game ring inside a thinner practice ring", () => {
    const { container } = draw();
    const [practice, game] = [...container.querySelectorAll('circle[class*="donutMet"]')];
    expect(practice.getAttribute("class")).not.toMatch(/donutMetGame/);
    expect(game.getAttribute("class")).toMatch(/donutMetGame/);
    expect(Number(game.getAttribute("r"))).toBeLessThan(Number(practice.getAttribute("r")));
    expect(Number(practice.getAttribute("stroke-width"))).toBeLessThan(18);
    expect(Number(game.getAttribute("stroke-width"))).toBeLessThan(18);
    expect(share(practice)).toBeCloseTo(0.75, 3);
    expect(share(game)).toBeCloseTo(0.5, 3);
  });

  it("labels each side and centres the practice percent", () => {
    const { container } = draw();
    expect(boxLines(container)).toEqual([
      "Goal of 80% achieved",
      "Practice: 75% of practices",
      "Match: 50% of matches",
    ]);
    expect(container.querySelector('text[class*="donutValue"]')!.textContent).toBe("75%");
  });

  it("says No entries for a side with none and puts a dash at the centre with no practice", () => {
    const { container } = draw({ data: withGameValues(days(null, null), days(100, null)) });
    expect(boxLines(container)).toEqual([
      "Goal of 80% achieved",
      "Practice: No entries",
      "Match: 100% of matches",
    ]);
    expect(container.querySelector('text[class*="donutValue"]')!.textContent).toBe("—");
  });

  it("keeps No goal set", () => {
    // A Yes/No metric with no goal counts Yes as the goal, so use a numeric one.
    const peakVelocity = getMetricChartConfig("peakVelocity");
    expect(boxLines(draw({ goalRaw: undefined, config: peakVelocity }).container)).toEqual(["No goal set"]);
  });

  it("clears the label box above the outer ring", () => {
    const { container } = draw();
    const box = container.querySelector('rect[class*="goalBadgeRect"]')!;
    const boxBottom = Number(box.getAttribute("y")) + Number(box.getAttribute("height"));
    const outerTrack = [...container.querySelectorAll('circle[class*="donutTrack"]')]
      .map((c) => ({ cy: Number(c.getAttribute("cy")), r: Number(c.getAttribute("r")) }))
      .sort((a, b) => b.r - a.r)[0];
    expect(outerTrack.cy - outerTrack.r).toBeGreaterThan(boxBottom);
  });
});

describe("MiniDonut, practice and game pair", () => {
  it("nests a game ring when given the game percent", () => {
    const { container } = render(<MiniDonut percent={75} gamePercent={50} />);
    expect(container.querySelectorAll('circle[class*="donutMet"]')).toHaveLength(2);
    expect(container.querySelectorAll('circle[class*="donutMetGame"]')).toHaveLength(1);
  });
  it("draws the game ring's track at 0%", () => {
    const { container } = render(<MiniDonut percent={75} gamePercent={0} />);
    expect(container.querySelectorAll('circle[class*="donutTrack"]')).toHaveLength(4);
    expect(container.querySelector('circle[class*="donutMetGame"]')).toBeNull();
  });
});
