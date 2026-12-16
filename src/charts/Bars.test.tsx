// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { Bars } from "./Bars";
import { getMetricChartConfig } from "./metricChartConfig";
import { linearScale } from "./linearScale";
import type { ChartGeom } from "./chartGeom";

const geom: ChartGeom = {
  plotLeft: 36,
  plotTop: 16,
  plotRight: 308,
  plotBottom: 152,
  plotWidth: 272,
  plotHeight: 136,
};
const yScalePct = linearScale([0, 100], [geom.plotBottom, geom.plotTop]);
// Hydration's inverted scale: 1 at top (small y), 8 at bottom (large y)
const yScaleHydration = linearScale([1, 8], [geom.plotTop, geom.plotBottom]);

function renderInSvg(ui: React.ReactElement) {
  return render(<svg viewBox="0 0 320 180">{ui}</svg>);
}

describe("Bars", () => {
  const data7 = [
    { date: "2026-04-30", value: 80 },
    { date: "2026-05-01", value: null },
    { date: "2026-05-02", value: 70 },
    { date: "2026-05-03", value: 90 },
    { date: "2026-05-04", value: 60 },
    { date: "2026-05-05", value: 88 },
    { date: "2026-05-06", value: 92 },
  ];

  it("renders one bar per non-null day (skips null slots)", () => {
    const { container } = renderInSvg(
      <Bars
        data={data7}
        goalRaw={75}
        config={getMetricChartConfig("sleepEfficiency")}
        yScale={yScalePct}
        geom={geom}
      />,
    );
    const bars = container.querySelectorAll(
      'rect[class*="barAtOrAboveGoal"], rect[class*="barBelowGoal"]',
    );
    expect(bars.length).toBe(6); // 7 days, 1 null
  });

  it("uses bright-green class for values at-or-above goal and muted for below", () => {
    const { container } = renderInSvg(
      <Bars
        data={data7}
        goalRaw={75}
        config={getMetricChartConfig("sleepEfficiency")}
        yScale={yScalePct}
        geom={geom}
      />,
    );
    expect(
      container.querySelectorAll('rect[class*="barAtOrAboveGoal"]').length,
    ).toBe(4); // 80, 90, 88, 92
    expect(
      container.querySelectorAll('rect[class*="barBelowGoal"]').length,
    ).toBe(2); // 70, 60
  });

  it("inverts the comparison for lowerIsBetter metrics like hydration (lower raw = at/above)", () => {
    const data = [
      { date: "2026-05-01", value: 2 }, // <= goal 3 → at/above
      { date: "2026-05-02", value: 5 }, // > goal 3 → below
    ];
    const { container } = renderInSvg(
      <Bars
        data={data}
        goalRaw={3}
        config={getMetricChartConfig("hydration")}
        yScale={yScaleHydration}
        geom={geom}
      />,
    );
    expect(
      container.querySelectorAll('rect[class*="barAtOrAboveGoal"]').length,
    ).toBe(1);
    expect(
      container.querySelectorAll('rect[class*="barBelowGoal"]').length,
    ).toBe(1);
  });

  it("treats a faster time as at/above goal for a lowerIsBetter perf metric (ascending axis)", () => {
    // fortyYardDash: lowerIsBetter, ascending axis (yBottom 4.2 < yTop 10).
    // A 5s run beats a 6s goal; an 8s run misses it.
    const data = [
      { date: "2026-05-01", value: 5 }, // <= goal 6 → at/above
      { date: "2026-05-02", value: 8 }, // > goal 6 → below
    ];
    const { container } = renderInSvg(
      <Bars
        data={data}
        goalRaw={6}
        config={getMetricChartConfig("fortyYardDash")}
        yScale={linearScale([4.2, 10], [geom.plotBottom, geom.plotTop])}
        geom={geom}
      />,
    );
    expect(
      container.querySelectorAll('rect[class*="barAtOrAboveGoal"]').length,
    ).toBe(1);
    expect(
      container.querySelectorAll('rect[class*="barBelowGoal"]').length,
    ).toBe(1);
  });

  it("clamps zero to a 2px sliver (perf metric where 0 is a valid score)", () => {
    const { container } = renderInSvg(
      <Bars
        data={[{ date: "2026-05-06", value: 0 }]}
        config={getMetricChartConfig("goals")}
        yScale={linearScale([0, 10], [geom.plotBottom, geom.plotTop])}
        geom={geom}
      />,
    );
    const bar = container.querySelector(
      'rect[class*="barAtOrAboveGoal"], rect[class*="barBelowGoal"]',
    )!;
    expect(Number(bar.getAttribute("height"))).toBeGreaterThanOrEqual(2);
  });

  it("treats all bars as at/above when no goal is supplied", () => {
    const { container } = renderInSvg(
      <Bars
        data={[
          { date: "2026-05-05", value: 1 },
          { date: "2026-05-06", value: 9 },
        ]}
        config={getMetricChartConfig("goals")}
        yScale={linearScale([0, 10], [geom.plotBottom, geom.plotTop])}
        geom={geom}
      />,
    );
    expect(
      container.querySelectorAll('rect[class*="barAtOrAboveGoal"]').length,
    ).toBe(2);
    expect(
      container.querySelectorAll('rect[class*="barBelowGoal"]').length,
    ).toBe(0);
  });
});

describe("Bars, practice and game pair", () => {
  const peakVelocity = getMetricChartConfig("peakVelocity");
  const yScaleVelocity = linearScale([0, 15], [geom.plotBottom, geom.plotTop]);
  // Four slots: both sides; game only; practice 0 only; neither.
  const paired = [
    { date: "2026-05-01", value: 10, gameValue: 0 },
    { date: "2026-05-02", value: null, gameValue: 10 },
    { date: "2026-05-03", value: 0, gameValue: null },
    { date: "2026-05-04", value: null, gameValue: null },
  ];
  const drawn = (gameLabel?: string) => {
    const { container } = renderInSvg(
      <Bars data={paired} goalRaw={8} config={peakVelocity} yScale={yScaleVelocity} geom={geom} gameLabel={gameLabel} />,
    );
    return [...container.querySelectorAll("rect")].map((r) => ({
      x: Number(r.getAttribute("x")),
      y: Number(r.getAttribute("y")),
      w: Number(r.getAttribute("width")),
      h: Number(r.getAttribute("height")),
      cls: r.getAttribute("class") ?? "",
      tip: r.querySelector("title")?.textContent ?? "",
    }));
  };

  // cell 68, bar 54.4, each half (54.4 - 1) / 2 = 26.7, slot inset 6.8.
  it("draws practice on the left half and game on the right half, leaving a not-logged side empty", () => {
    const bars = drawn();
    expect(bars).toHaveLength(4);
    expect(bars[0].x).toBeCloseTo(42.8);
    expect(bars[0].w).toBeCloseTo(26.7);
    expect(bars[1].x).toBeCloseTo(70.5);
    expect(bars[1].w).toBeCloseTo(26.7);
    // Slot 2 has only its game half; slot 3 only its practice half; slot 4 nothing.
    expect(bars[2].x).toBeCloseTo(138.5);
    expect(bars[3].x).toBeCloseTo(178.8);
  });

  it("draws a 0 on either side as the 2px stub", () => {
    const bars = drawn();
    expect(bars[1]).toMatchObject({ h: 2, y: geom.plotBottom - 2 });
    expect(bars[3]).toMatchObject({ h: 2, y: geom.plotBottom - 2 });
  });

  it("colors practice green and game accent, met or not", () => {
    const [practiceMet, gameMissed, gameMet, practiceMissed] = drawn().map((b) => b.cls);
    expect(practiceMet).toMatch(/barAtOrAboveGoal/);
    expect(gameMissed).toMatch(/barGameBelowGoal/);
    expect(gameMet).toMatch(/barGameMet/);
    expect(practiceMissed).toMatch(/barBelowGoal/);
  });

  it("names the side in each tooltip, using the game term", () => {
    const bars = drawn("Match");
    expect(bars[0].tip).toMatch(/^Practice: 10 m\/s on /);
    expect(bars[1].tip).toMatch(/^Match: 0 m\/s on /);
  });
});

describe("Bars, Yes/No", () => {
  const rects = (ui: React.ReactElement) =>
    [...renderInSvg(ui).container.querySelectorAll("rect")].map((r) => ({
      x: Number(r.getAttribute("x")),
      y: Number(r.getAttribute("y")),
      h: Number(r.getAttribute("height")),
      cls: r.getAttribute("class") ?? "",
    }));
  const winning = getMetricChartConfig("winningPercentage");
  const yScaleWin = linearScale([0, 1], [geom.plotBottom, geom.plotTop]);

  // Plot 16..152, so the baseline is 84.
  it("draws a Yes from the baseline to the top, a No from the baseline to the bottom, and a gap for no answer", () => {
    const bars = rects(
      <Bars
        data={[
          { date: "2026-05-01", value: 1 },
          { date: "2026-05-02", value: null },
          { date: "2026-05-03", value: 0 },
        ]}
        config={winning}
        yScale={yScaleWin}
        geom={geom}
      />,
    );
    expect(bars).toHaveLength(2);
    expect(bars[0]).toMatchObject({ y: 16, h: 68 });
    expect(bars[0].cls).toMatch(/barAtOrAboveGoal/);
    expect(bars[1]).toMatchObject({ y: 84, h: 68 });
    expect(bars[1].cls).toMatch(/barBelowGoal/);
  });

  it("colors by the answer, not the goal", () => {
    const [win] = rects(
      <Bars data={[{ date: "2026-05-01", value: 1 }]} goalRaw={2} config={winning} yScale={yScaleWin} geom={geom} />,
    );
    expect(win.cls).toMatch(/barAtOrAboveGoal/);
  });

  it("keeps a pair's halves, with the game side in the game colors", () => {
    const bars = rects(
      <Bars
        data={[
          { date: "2026-05-01", value: 100, gameValue: 0 },
          { date: "2026-05-02", value: null, gameValue: 100 },
          { date: "2026-05-03", value: 0, gameValue: null },
          { date: "2026-05-04", value: null, gameValue: null },
        ]}
        goalRaw={80}
        config={getMetricChartConfig("availability")}
        yScale={yScalePct}
        geom={geom}
      />,
    );
    expect(bars.map((b) => [Math.round(b.x * 10) / 10, b.y])).toEqual([
      [42.8, 16],
      [70.5, 84],
      [138.5, 16],
      [178.8, 84],
    ]);
    expect(bars.map((b) => b.cls.match(/bar[A-Za-z]+/)![0])).toEqual([
      "barAtOrAboveGoal",
      "barGameBelowGoal",
      "barGameMet",
      "barBelowGoal",
    ]);
  });

  it("names the answer in each tooltip", () => {
    const tips = [
      ...renderInSvg(
        <Bars
          data={[{ date: "2026-05-01", value: 100, gameValue: 0 }]}
          config={getMetricChartConfig("availability")}
          yScale={yScalePct}
          geom={geom}
          gameLabel="Match"
        />,
      ).container.querySelectorAll("title"),
    ].map((t) => t.textContent);
    expect(tips).toEqual([expect.stringMatching(/^Practice: Yes on /), expect.stringMatching(/^Match: No on /)]);
  });
});
