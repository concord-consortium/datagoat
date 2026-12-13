# Yes/No Bar Charts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Draw every Yes/No metric (Winning Percentage, Availability, custom Y/N metrics) as answers: Yes a bar up from a mid-plot baseline, No a bar down, no answer a gap, with Y/N (W/L) axis labels, no goal line, hero line or average badge, and never an averaged bar.

**Architecture:** `config.isYesNo` is the only switch. Three small helpers in existing files carry the rules: `isYesAnswer` and `yesNoWords` in `metricChartConfig.ts`, `yesNoBaseline` in `chartGeom.ts`. `Bars`, `Axes`, `TodayGhost` and `MetricSparkline` branch on `config.isYesNo`; `MetricBarChart` skips its goal, hero and average layers; the three description builders call one new `describeYesNo`. Quick-view cards of a non-daily Yes/No metric get a new `recentAnswerSeries` in place of period averages. Every non-Yes/No path keeps its current code.

**Tech Stack:** React 19 + TypeScript, Vite 7, CSS Modules (`clsx`), Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-13-dgt-110-related-metrics-design.md`, section "Yes/No bar charts".

---

## Conventions

- Branch: `DGT-110-graphs-for-related-practice-game-metrics` (already checked out). Do not push until the user OKs the localhost check.
- One test file: `npx vitest run <path>`. Vitest does not type-check, so run `npm run build` before every commit.
- Commits: Conventional Commits with `[DGT-110]`, message written with `printf` to a temp file and committed with `git commit -F` (heredocs fail in this shell), ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Comments only for a non-obvious why. No ticket numbers in comments or test names. No new file for one small helper. No em dashes in prose.
- 23 auth tests (`ProtectedRoute`, `VerificationBanner`, `returningUser`) fail on this machine regardless. Everything else must pass.

## Facts this plan relies on

- **Values.** Winning Percentage stores 1/0 on a 0..1 axis. Custom Y/N metrics are ordinals with `YN_LEVELS` (No 0, Yes 1); the form derives `yTopRaw` 1 / `yBottomRaw` 0 and `customDefToChartConfig` sets `isYesNo`, `goalRaw: undefined`, and a `formatValue` that prints "1" / "0". Availability stores 100/0 on 0..100 with `goalRaw` 80 and `formatValue` "100%" / "0%".
- **Main graph is already per answer.** `useChartSeries` always calls `buildAlignedSeries`: one slot per day, holding that day's value, never an average. `rangeForPeriod` only widens the range (weekly, monthly, yearly and as-needed open at `3mo`). So "one bar per logged answer by date, whatever the schedule" already holds; Task 3 adds a test that proves it and no code changes.
- **Quick-view cards average.** `buildPeriodSeries` averages each period for a non-daily metric. Task 4 replaces that for Yes/No metrics only.
- **Existing `isYesNo` uses all still hold:**
  - `goalAttainment`: `goalRaw ?? (config.isYesNo ? 1 : undefined)`. Availability has a stored goal (80), so its donut still counts 100 as met and 0 as not. Winning Percentage and custom Y/N have none, so Yes (1) stays the goal. Unchanged.
  - `customDefToChartConfig`: sets the flag and drops a stale goal. Unchanged.
- **Why `isYesAnswer` is `value > 0`, not "above `yBottomRaw`".** Every No is stored as 0 (a loss, a missed session, the preset's No), and the edit sheet lets a user override a built-in's y-axis, which would move `yBottomRaw` under the answers. The rule lives in one function.
- **Why `answerWords`, not `formatValue`, for the axis.** `formatValue` gives W/L only for Winning Percentage; Availability's gives "100%" and a custom's gives "1". The donut, table, tooltips and pill all use `formatValue`, so it cannot change. One optional config field names the two answers ("Win", "Loss"); the axis shows their initials and the description shows the words.

## Decisions the spec left open

- **Baseline line.** The x-axis line moves to the mid baseline on Yes/No charts (main chart and sparkline); date labels stay under the plot.
- **TodayGhost.** An unanswered today is ghosted as the Yes it waits for: baseline to top, open along the baseline. The goal is ignored.
- **Unit.** A Yes/No chart never shows a unit on the axis (a custom Y/N metric can carry one).
- **Screen-reader text.** Bar charts say "Yes 4, No 2." ("Win 3, Loss 1." for Winning Percentage; "Practice: Yes 5, No 1. Match: Yes 2, No 0." for a pair) in place of the goal, hero and average sentences. Trend stays.
- **Pill.** Unchanged code: the average of the card's series. With one answer per bar, that is the share of Yes in the metric's units ("86%" for Availability, "0.7" for Winning Percentage and customs), no longer an average of averages.
- **Card foot and trend phrase.** A non-daily Yes/No bar card reads "Answers" (not "Weeks") and its trend says "over the latest answers". A donut card keeps its period label, since its ring still covers the seven periods.
- **Empty card slots.** Fewer than 7 answers: empty slots come first, dated the days before the oldest answer, so bars keep their width and the latest answer sits at the right.
- **Unchanged on purpose:** bar tooltips and the "Show data" table keep `formatValue` ("100%", "W", "1"); the donut; the log page sparkline's data (its drawing follows `Bars`).
- **Edit-sheet note.** The "goal is outside the y-axis" note is not shown for a Yes/No metric, which draws no goal line at all.

## File Structure

| File | Change |
|---|---|
| `src/charts/metricChartConfig.ts` | `answerWords` field, `isYesAnswer`, `yesNoWords`; Availability `isYesNo`; Winning Percentage `answerWords` |
| `src/charts/chartGeom.ts` | `yesNoBaseline(geom)` |
| `src/charts/chartSeries.ts` | `describeYesNo`, `recentAnswerSeries` |
| `src/charts/Bars.tsx` | Yes up / No down from the baseline |
| `src/charts/Axes.tsx` | Y/N (W/L) labels, no unit, x-axis line at the baseline |
| `src/charts/TodayGhost.tsx` | `yesNo` prop: baseline to top |
| `src/charts/MetricSparkline.tsx` | axis line at the baseline |
| `src/charts/MetricBarChart.tsx` | no goal line, hero or average for Yes/No; passes `yesNo` to the ghost |
| `src/components/dashboard/DashboardChartCard.tsx`, `src/charts/MetricDetail.tsx`, `src/components/tracking/MetricChartPreview.tsx` | Yes/No description; preview note |
| `src/components/dashboard/QuickViewsGrid.tsx` | latest answers for non-daily Yes/No cards; "Answers" foot |

No new source or test files. Existing tests that drew **Availability** as a numeric pair (in `Bars.test.tsx`, `MetricBarChart.test.tsx`, `MetricChart.test.tsx`, `MetricChartPreview.test.tsx`) move to **Peak Velocity**, a related metric that is not Yes/No, so paired numeric coverage survives while Availability's drawing changes as the spec requires. No other existing test changes.

---

### Task 1: Yes/No rules and description

**Files:**
- Modify: `src/charts/metricChartConfig.ts`
- Modify: `src/charts/chartSeries.ts`
- Test: `src/charts/metricChartConfig.test.ts`, `src/charts/chartSeries.test.ts`

- [ ] **Step 1: Write the failing config tests**

In `src/charts/metricChartConfig.test.ts`, add `isYesAnswer, yesNoWords` to the import from `./metricChartConfig`, then replace the test `it("marks winning percentage as the built-in Y/N metric", ...)` with:

```ts
  it("marks Winning Percentage and Availability as Yes/No", () => {
    expect(getMetricChartConfig("winningPercentage").isYesNo).toBe(true);
    expect(getMetricChartConfig("availability").isYesNo).toBe(true);
    expect(getMetricChartConfig("mood").isYesNo).toBeUndefined();
  });
  it("keeps Availability's goal for the donut", () => {
    expect(getMetricChartConfig("availability").goalRaw).toBe(80);
  });
  it("names Winning Percentage's answers Win and Loss, others Yes and No", () => {
    expect(yesNoWords(getMetricChartConfig("winningPercentage"))).toEqual(["Win", "Loss"]);
    expect(yesNoWords(getMetricChartConfig("availability"))).toEqual(["Yes", "No"]);
  });
  it("reads any stored answer above 0 as Yes", () => {
    expect([1, 100, 0].map((v) => isYesAnswer(v))).toEqual([true, true, false]);
  });
```

- [ ] **Step 2: Write the failing description test**

In `src/charts/chartSeries.test.ts`, add `describeYesNo` to the import from `./chartSeries`, then append at the end of the file (after the existing `slots` helper and paired tests):

```ts
describe("describeYesNo", () => {
  it("counts the Yes and No answers, leaving blank days out", () => {
    expect(describeYesNo({}, slots(1, null, 0, 1))).toBe("Yes 2, No 1.");
  });
  it("uses the metric's own words", () => {
    expect(describeYesNo({ answerWords: ["Win", "Loss"] }, slots(1, 0, 0))).toBe("Win 1, Loss 2.");
  });
  it("counts each side of a pair", () => {
    expect(describeYesNo({}, withGameValues(slots(100, 0, 100), slots(0, null, null)), "Match")).toBe(
      "Practice: Yes 2, No 1. Match: Yes 0, No 1.",
    );
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/charts/metricChartConfig.test.ts src/charts/chartSeries.test.ts`
Expected: FAIL. `isYesAnswer`, `yesNoWords` and `describeYesNo` are not exported; Availability's `isYesNo` is undefined.

- [ ] **Step 4: Implement the config rules**

In `src/charts/metricChartConfig.ts`, replace the `isYesNo` field comment and add `answerWords` below it in `MetricChartConfig`:

```ts
  // A Yes/No metric: bars go up for Yes and down for No, with no goal line
  // or average. With no stored goal, the donut counts Yes (1) as meeting it.
  isYesNo?: boolean;
  // A Yes/No metric's words for its answers, when not "Yes" and "No".
  answerWords?: [yes: string, no: string];
```

Below `meetsGoal`, add:

```ts
// Every No is stored as 0 (a loss, a missed session, the Y/N preset's No).
// The y-axis can't decide it: a user can override a built-in's axis.
export function isYesAnswer(value: number): boolean {
  return value > 0;
}

export function yesNoWords(config: Pick<MetricChartConfig, "answerWords">): [string, string] {
  return config.answerWords ?? ["Yes", "No"];
}
```

In `AVAILABILITY`, add `isYesNo: true,` after `chartType: "bar",`. In `WINNING_PERCENTAGE`, add `answerWords: ["Win", "Loss"],` after `isYesNo: true,`.

- [ ] **Step 5: Implement `describeYesNo`**

In `src/charts/chartSeries.ts`, add `isYesAnswer` and `yesNoWords` to the import from `./metricChartConfig`. Append below `describePairedAverages`:

```ts
// What a Yes/No bar chart shows, for its description.
export function describeYesNo(
  config: Pick<MetricChartConfig, "answerWords">,
  series: SeriesPoint[],
  gameLabel = "Game",
): string {
  const [yes, no] = yesNoWords(config);
  const counts = (points: Array<{ value: number | null }>) => {
    const answers = points.map((d) => d.value).filter((v): v is number => v !== null);
    const yesCount = answers.filter((v) => isYesAnswer(v)).length;
    return `${yes} ${yesCount}, ${no} ${answers.length - yesCount}`;
  };
  if (!isPaired(series)) return `${counts(series)}.`;
  return `Practice: ${counts(series)}. ${gameLabel}: ${counts(gameSeries(series))}.`;
}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run src/charts/metricChartConfig.test.ts src/charts/chartSeries.test.ts src/charts/GoalDonut.test.tsx`
Expected: PASS (the donut file confirms Availability's donut still counts against 80).

- [ ] **Step 7: Build and commit**

Run: `npm run build`
Expected: success.

```bash
git add src/charts/metricChartConfig.ts src/charts/chartSeries.ts src/charts/metricChartConfig.test.ts src/charts/chartSeries.test.ts
printf '%s\n' 'feat(charts): Yes/No answer rules and description [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 2: Draw answers up and down from a mid baseline

**Files:**
- Modify: `src/charts/chartGeom.ts`, `src/charts/Bars.tsx`, `src/charts/Axes.tsx`, `src/charts/TodayGhost.tsx`, `src/charts/MetricSparkline.tsx`
- Test: `src/charts/Bars.test.tsx`, `src/charts/Axes.test.tsx`, `src/charts/TodayGhost.test.tsx`, `src/charts/MetricSparkline.test.tsx`

All four test files share the geometry `plotTop 16, plotBottom 152` (sparkline: 16px tall, so plot 1..14), so the baseline is 84 (sparkline 7.5).

- [ ] **Step 1: Move the numeric pair tests in `Bars.test.tsx` to Peak Velocity**

Availability's 0 will now hang below the baseline, so the "0 is a 2px stub" test no longer describes it. Replace the whole `describe("Bars, practice and game pair", ...)` block with:

```ts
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
```

- [ ] **Step 2: Write the failing Yes/No tests**

Append to `src/charts/Bars.test.tsx`:

```ts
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
    expect(bars.map((b) => b.cls.match(/bar\w+/)![0])).toEqual([
      "barAtOrAboveGoal",
      "barGameBelowGoal",
      "barGameMet",
      "barBelowGoal",
    ]);
  });
});
```

Append to `src/charts/Axes.test.tsx`:

```ts
describe("Axes, Yes/No", () => {
  const draw = (config: React.ComponentProps<typeof Axes>["config"]) =>
    renderInSvg(<Axes config={config} geom={geom} data={[]} rangeKey="7d" />).container;

  it("labels the top Y and the bottom N in place of numbers", () => {
    expect(texts(draw(getMetricChartConfig("availability")))).toEqual(["Y", "N"]);
  });

  it("reads W and L for Winning Percentage", () => {
    expect(texts(draw(getMetricChartConfig("winningPercentage")))).toEqual(["W", "L"]);
  });

  it("leaves out a unit", () => {
    const config = { ...getMetricChartConfig("availability"), unit: "g/kg", isLongUnit: true };
    expect(texts(draw(config))).toEqual(["Y", "N"]);
  });

  it("draws the x-axis line at the middle baseline", () => {
    const xAxis = draw(getMetricChartConfig("availability")).querySelector('line[class*="xAxisLine"]')!;
    expect(Number(xAxis.getAttribute("y1"))).toBe(84);
    expect(Number(xAxis.getAttribute("y2"))).toBe(84);
  });
});
```

Append inside `describe("TodayGhost", ...)` in `src/charts/TodayGhost.test.tsx`:

```ts
  it("ghosts a Yes/No today from the baseline to the top, ignoring the goal", () => {
    const { container } = renderInSvg(
      <TodayGhost data={[{ date: "2026-05-06", value: null }]} goalRaw={75} yScale={yScalePct} geom={geom} yesNo />,
    );
    const points = container.querySelector("polyline")!.getAttribute("points")!.trim().split(/\s+/);
    expect(points.map((p) => Number(p.split(",")[1]))).toEqual([84, 16, 16, 84]);
  });
```

Append inside `describe("MetricSparkline", ...)` in `src/charts/MetricSparkline.test.tsx`:

```ts
  it("draws Yes/No answers up and down from a middle baseline", () => {
    const { container } = render(<MetricSparkline metricId="winningPercentage" data={series([1, 0])} />);
    // 16px tall: plot 1..14, baseline 7.5.
    expect(container.querySelector("line")!.getAttribute("y1")).toBe("7.5");
    const [win, loss] = [...container.querySelectorAll("rect")];
    expect([win.getAttribute("y"), win.getAttribute("height")]).toEqual(["1", "6.5"]);
    expect([loss.getAttribute("y"), loss.getAttribute("height")]).toEqual(["7.5", "6.5"]);
  });
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/charts/Bars.test.tsx src/charts/Axes.test.tsx src/charts/TodayGhost.test.tsx src/charts/MetricSparkline.test.tsx`
Expected: the new Yes/No tests FAIL (bars rise from the bottom, labels read "100%"/"0%", `yesNo` is not a prop). The moved Peak Velocity tests PASS.

- [ ] **Step 4: Add the baseline helper**

Append to `src/charts/chartGeom.ts`:

```ts
// A Yes/No chart's baseline: Yes bars rise from it, No bars hang from it.
export function yesNoBaseline(geom: ChartGeom): number {
  return (geom.plotTop + geom.plotBottom) / 2;
}
```

- [ ] **Step 5: Draw Yes/No in `Bars`**

In `src/charts/Bars.tsx`, change the imports:

```ts
import { isYesAnswer, meetsGoal, type MetricChartConfig } from "./metricChartConfig";
import { isPaired, type SeriesPoint } from "./chartSeries";
import { yesNoBaseline, type ChartGeom } from "./chartGeom";
```

Replace the `met` line and the start of `bar` (through the `h` line) so the body reads:

```tsx
  const met = (v: number): boolean =>
    config.isYesNo ? isYesAnswer(v) : goalRaw === undefined || meetsGoal(v, goalRaw, config);

  const span = (value: number): { y: number; h: number } => {
    if (config.isYesNo) {
      const baseline = yesNoBaseline(geom);
      return isYesAnswer(value)
        ? { y: geom.plotTop, h: baseline - geom.plotTop }
        : { y: baseline, h: geom.plotBottom - baseline };
    }
    // Clamp yTop into the plot vertical range so values outside the
    // configured y-axis domain (e.g., a Lean Mass entry of 130 kg
    // when the chart tops out at 100) cap at the top/bottom edge
    // instead of overflowing into the y-axis label area.
    const yTop = Math.max(geom.plotTop, Math.min(yScale(value), geom.plotBottom));
    return { y: Math.min(yTop, geom.plotBottom - 2), h: Math.max(2, geom.plotBottom - yTop) };
  };

  const bar = (
    key: string,
    value: number,
    date: string,
    x: number,
    width: number,
    className: string,
    side?: string,
  ) => {
    const { y, h } = span(value);
```

and in the returned `<rect>`, change `y={Math.min(yTop, geom.plotBottom - 2)}` to `y={y}`. The tooltip code between them stays as it is.

- [ ] **Step 6: Y/N labels and baseline in `Axes`**

In `src/charts/Axes.tsx`, change the imports:

```ts
import { yesNoWords, type MetricChartConfig } from "./metricChartConfig";
import { yesNoBaseline, type ChartGeom } from "./chartGeom";
```

Replace the function body down to the first `<text>` element's closing tag and the long-unit block, so the top of the component reads:

```tsx
export function Axes({ config, geom, data, rangeKey }: AxesProps) {
  const N = data.length;
  const cellW = N > 0 ? geom.plotWidth / N : 0;
  const labelSet = xAxisLabelIndices(rangeKey, N);
  const [yes, no] = yesNoWords(config);
  const topLabel = config.isYesNo
    ? yes.charAt(0)
    : config.unit && !config.isLongUnit
      ? `${config.formatValue(config.yTopRaw)} ${config.unit}`
      : config.formatValue(config.yTopRaw);
  const bottomLabel = config.isYesNo ? no.charAt(0) : config.formatValue(config.yBottomRaw);
  const xAxisY = config.isYesNo ? yesNoBaseline(geom) : geom.plotBottom;

  return (
    <g aria-hidden="true">
      <line
        className={css.yAxisLine}
        x1={geom.plotLeft}
        x2={geom.plotLeft}
        y1={geom.plotTop}
        y2={geom.plotBottom}
      />
      <line
        className={css.xAxisLine}
        x1={geom.plotLeft}
        x2={geom.plotRight}
        y1={xAxisY}
        y2={xAxisY}
      />
      <text
        className={css.yLabel}
        x={geom.plotLeft - 8}
        y={geom.plotTop + 12}
        textAnchor="end"
      >
        {topLabel}
      </text>
      {config.unit && config.isLongUnit && !config.isYesNo ? (
        <text
          className={css.yLabel}
          x={geom.plotLeft - 8}
          y={geom.plotTop + 28}
          textAnchor="end"
        >
          {config.unit}
        </text>
      ) : null}
      <text
        className={css.yLabel}
        x={geom.plotLeft - 8}
        y={geom.plotBottom}
        textAnchor="end"
      >
        {bottomLabel}
      </text>
```

The x-label `data.map(...)` and `formatXLabel` stay as they are.

- [ ] **Step 7: Yes/No ghost**

In `src/charts/TodayGhost.tsx`, change the geometry import to `import { yesNoBaseline, type ChartGeom } from "./chartGeom";`, add to `TodayGhostProps`:

```ts
  // Ghost the Yes an unanswered Yes/No day waits for: baseline to top.
  yesNo?: boolean;
```

take `yesNo = false` in the destructured props, and replace the block from `const rawGhostTop` through `const ghostBottom = geom.plotBottom;` with:

```ts
  const ghostBottom = yesNo ? yesNoBaseline(geom) : geom.plotBottom;
  // Clamp ghostTop into [plotTop, ghostBottom - 4] so there's always at
  // least 4px of visible height (matters for goals near yMin).
  const rawGhostTop =
    !yesNo && goalRaw !== undefined ? yScale(goalRaw) : geom.plotTop;
  const ghostTop = Math.max(
    geom.plotTop,
    Math.min(rawGhostTop, ghostBottom - 4),
  );
```

- [ ] **Step 8: Sparkline baseline**

In `src/charts/MetricSparkline.tsx`, change the geometry import to `import { yesNoBaseline, type ChartGeom } from "./chartGeom";`, add after the `yScale` declaration:

```ts
  const axisY = config.isYesNo ? yesNoBaseline(geom) : geom.plotBottom;
```

and set the axis `<line>`'s `y1={axisY}` and `y2={axisY}`.

- [ ] **Step 9: Run the tests to verify they pass**

Run: `npx vitest run src/charts`
Expected: PASS. `MetricBarChart.test.tsx`, `MetricChart.test.tsx` and the Availability sparkline pair test still pass: their assertions are about badges, goal lines and class names, which this task does not change.

- [ ] **Step 10: Build and commit**

Run: `npm run build`
Expected: success.

```bash
git add src/charts/chartGeom.ts src/charts/Bars.tsx src/charts/Axes.tsx src/charts/TodayGhost.tsx src/charts/MetricSparkline.tsx src/charts/Bars.test.tsx src/charts/Axes.test.tsx src/charts/TodayGhost.test.tsx src/charts/MetricSparkline.test.tsx
printf '%s\n' 'feat(charts): draw Yes/No answers up and down from a mid baseline [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 3: No goal, hero or average; describe the answers

**Files:**
- Modify: `src/charts/MetricBarChart.tsx`, `src/components/dashboard/DashboardChartCard.tsx`, `src/charts/MetricDetail.tsx`, `src/components/tracking/MetricChartPreview.tsx`
- Test: `src/charts/MetricBarChart.test.tsx`, `src/charts/MetricChart.test.tsx`, `src/components/dashboard/DashboardChartCard.test.tsx`, `src/charts/MetricDetail.test.tsx`, `src/components/tracking/MetricChartPreview.test.tsx`

- [ ] **Step 1: Move the numeric pair tests to Peak Velocity**

In `src/charts/MetricBarChart.test.tsx`, replace the whole `describe("MetricBarChart, practice and game pair", ...)` block with:

```ts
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
```

In `src/charts/MetricChart.test.tsx`, replace the test `it("passes the game term to a pair's average badge and table", ...)` with:

```tsx
  it("passes the game term to a pair's average badge and table", () => {
    render(
      <MetricChart
        type="bar"
        metricId="peakVelocity"
        data={[{ date: "2026-05-06", value: 10, gameValue: 0 }]}
        goalLine={8}
        averageLine={10}
        title="Peak Velocity"
        description="d"
        gameLabel="Meet"
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Meet" })).toBeInTheDocument();
    expect(screen.getByText("Meet Avg. 0 m/s")).toBeInTheDocument();
    expect(screen.getByText("Practice Avg. 10 m/s")).toBeInTheDocument();
  });
```

In `src/components/tracking/MetricChartPreview.test.tsx`, replace the test `it("draws a related metric's sample data as a practice and game pair", ...)` with:

```tsx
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
```

- [ ] **Step 2: Write the failing Yes/No tests**

Append to `src/charts/MetricBarChart.test.tsx`:

```tsx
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
```

In `src/components/dashboard/DashboardChartCard.test.tsx`, change the data import to `import { emptyCompetitionEntry, emptyPerformanceEntry, type PerformanceEntry } from "../../types/data";` and append:

```tsx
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
```

In `src/charts/MetricDetail.test.tsx`, add `emptyHealthEntry,` to the import from `../types/data`, and append:

```tsx
describe("MetricDetail - Yes/No", () => {
  const healthData = dataMock.health as { status: string; entries: HealthEntry[] };
  afterEach(() => {
    healthData.entries = [];
  });

  it("counts each side's Yes and No instead of a goal and averages", () => {
    healthData.entries = [
      {
        ...emptyHealthEntry(isoAtDaysAgo(0)),
        availability: { practiceHeld: true, practiceParticipation: true, gameHeld: true, gameParticipation: false },
      },
    ];
    renderAt("/health/availability", "health");
    const desc = document.querySelector("svg desc")!.textContent!;
    expect(desc).toContain("Practice: Yes 1, No 0. Game: Yes 0, No 1.");
    expect(desc).not.toMatch(/Goal|average/);
  });
});
```

In `src/components/tracking/MetricChartPreview.test.tsx`, append inside the `describe` that holds the related-metric tests (or at the end of the file in a new `describe("MetricChartPreview, Yes/No", ...)`):

```tsx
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
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/charts/MetricBarChart.test.tsx src/charts/MetricChart.test.tsx src/components/dashboard/DashboardChartCard.test.tsx src/charts/MetricDetail.test.tsx src/components/tracking/MetricChartPreview.test.tsx`
Expected: the new Yes/No tests FAIL (goal line and badges drawn, descriptions mention goal and average, ghost runs to the bottom). The moved Peak Velocity tests PASS. The DashboardChartCard bar counts already PASS: the main graph is per answer today.

- [ ] **Step 4: Drop the goal, hero and average layers in `MetricBarChart`**

In `src/charts/MetricBarChart.tsx`:

Replace `const hero = heroGoalOf(baseConfig);` with:

```ts
  // A Yes/No chart shows each answer, with nothing to read it against.
  const yesNo = !!baseConfig.isYesNo;
  const hero = yesNo ? undefined : heroGoalOf(baseConfig);
```

Replace `const roundedAverage = averageRaw === undefined ? undefined : roundAverage(averageRaw);` with:

```ts
  const roundedAverage = averageRaw === undefined || yesNo ? undefined : roundAverage(averageRaw);
```

Replace `if (paired) {` (the stack builder) with `if (paired && !yesNo) {`.

Replace the `goalY` declaration with:

```ts
  const goalY =
    !yesNo && goalRaw !== undefined && isOnAxis(goalRaw, config)
      ? yScale(goalRaw)
      : undefined;
```

Add `yesNo={yesNo}` to the `<TodayGhost ... />` props. Nothing else changes: with `roundedAverage` undefined and an empty stack, the average badges and their `avoid` bands are not drawn, and `goalY` undefined hides `GoalLineAndBadge`.

- [ ] **Step 5: Yes/No descriptions**

In `src/components/dashboard/DashboardChartCard.tsx`, add `describeYesNo,` to the import from `../../charts/chartSeries`, and add a Yes/No branch between the donut branch and the bar branch of `description`:

```ts
  const description = loading
    ? `${metric.name} chart is loading.`
    : chartKind === "donut"
    ? [
        `${metric.name} ${rangeDescriptionPhrase(range)}.`,
        describeGoalAttainment(config, series, goalLine, gameLabel),
        `Trend: ${trend.summary}.`,
      ].join(" ")
    : config.isYesNo
    ? [
        `${metric.name} ${rangeDescriptionPhrase(range)}.`,
        describeYesNo(config, series, gameLabel),
        `Trend: ${trend.summary}.`,
      ].join(" ")
    : [
```

(the existing bar array follows unchanged).

In `src/charts/MetricDetail.tsx`, add `describeYesNo,` to the import from `./chartSeries`, and change `description` to:

```ts
  const description = dataLoading
    ? `${metric.name} chart is loading.`
    : config.chartType === "donut"
    ? `${metric.name} ${rangeDescriptionPhrase(range)}. ${describeGoalAttainment(config, series, goalLine, gameLabel)}`
    : config.isYesNo
    ? `${metric.name} ${rangeDescriptionPhrase(range)}. ${describeYesNo(config, series, gameLabel)}`
    : composeDescription(metric, range, goalLine, average, series, gameLabel);
```

In `src/components/tracking/MetricChartPreview.tsx`, add `describeYesNo,` to the import from `../../charts/chartSeries`, add a branch to the description:

```ts
  if (isDonut) {
    description = `Sample data. ${describeGoalAttainment(config, series, goal, gameLabel)}`;
  } else if (config.isYesNo) {
    description = `Sample data. ${describeYesNo(config, series, gameLabel)}`;
  } else {
```

and change the y-axis note's condition to `goalOutside && !goalOutsideRange && !isDonut && !config.isYesNo`.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run src/charts src/components/dashboard src/components/tracking`
Expected: PASS.

- [ ] **Step 7: Build and commit**

Run: `npm run build`
Expected: success.

```bash
git add src/charts/MetricBarChart.tsx src/components/dashboard/DashboardChartCard.tsx src/charts/MetricDetail.tsx src/components/tracking/MetricChartPreview.tsx src/charts/MetricBarChart.test.tsx src/charts/MetricChart.test.tsx src/components/dashboard/DashboardChartCard.test.tsx src/charts/MetricDetail.test.tsx src/components/tracking/MetricChartPreview.test.tsx
printf '%s\n' 'feat(charts): no goal, hero or average on Yes/No bars; describe the answers [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 4: Quick-view cards show the latest answers

**Files:**
- Modify: `src/charts/chartSeries.ts`, `src/components/dashboard/QuickViewsGrid.tsx`
- Test: `src/charts/chartSeries.test.ts`, `src/components/dashboard/QuickViewsGrid.test.tsx`

- [ ] **Step 1: Write the failing series tests**

In `src/charts/chartSeries.test.ts`, add `recentAnswerSeries` to the import from `./chartSeries` and `type CompetitionEntry` to the import from `../types/data`. Append:

```ts
describe("recentAnswerSeries", () => {
  // Wednesday 2026-11-25, local time.
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 25, 12));
  });
  afterEach(() => vi.useRealTimers());

  const comp = (date: string, win: number): CompetitionEntry => ({ version: 1, date, metrics: { winningPercentage: win } });
  const args = (competitionEntries: CompetitionEntry[]) => ({
    type: "competition" as const,
    metricId: "winningPercentage",
    healthEntries: [],
    competitionEntries,
    performanceEntries: [],
  });

  it("keeps the latest seven answers, oldest first, one slot each", () => {
    const dates = [
      "2026-09-01", "2026-10-02", "2026-10-20", "2026-11-01", "2026-11-02",
      "2026-11-03", "2026-11-10", "2026-11-24", "2026-11-25",
    ];
    const out = recentAnswerSeries(args(dates.map((d, i) => comp(d, i % 2))));
    expect(out.map((d) => d.date)).toEqual(dates.slice(2));
    expect(out.map((d) => d.value)).toEqual([0, 1, 0, 1, 0, 1, 0]);
  });

  it("puts empty slots first, dated the days before the oldest answer", () => {
    expect(recentAnswerSeries(args([comp("2026-11-20", 1), comp("2026-11-24", 0)]))).toEqual([
      { date: "2026-11-15", value: null },
      { date: "2026-11-16", value: null },
      { date: "2026-11-17", value: null },
      { date: "2026-11-18", value: null },
      { date: "2026-11-19", value: null },
      { date: "2026-11-20", value: 1 },
      { date: "2026-11-24", value: 0 },
    ]);
  });

  it("no answers: the seven days ending today, all empty", () => {
    const out = recentAnswerSeries(args([]));
    expect(out.map((d) => d.date)).toEqual([6, 5, 4, 3, 2, 1, 0].map(isoAtDaysAgo));
    expect(out.every((d) => d.value === null)).toBe(true);
  });

  it("leaves out an entry dated after today", () => {
    const out = recentAnswerSeries(args([comp("2026-11-24", 0), comp("2026-11-26", 1)]));
    expect(out[6]).toEqual({ date: "2026-11-24", value: 0 });
  });

  it("pairs the game answers by date, one-sided days included", () => {
    const health = (date: string, availability: HealthEntry["availability"]): HealthEntry => ({
      ...emptyHealthEntry(date),
      availability,
    });
    const out = recentAnswerSeries(
      {
        type: "health",
        metricId: "availability",
        healthEntries: [
          health("2026-11-23", { practiceHeld: true, practiceParticipation: true }),
          health("2026-11-24", { gameHeld: true, gameParticipation: false }),
        ],
        competitionEntries: [],
        performanceEntries: [],
      },
      "availabilityGame",
    );
    expect(out[0]).toEqual({ date: "2026-11-18", value: null, gameValue: null });
    expect(out.slice(-2)).toEqual([
      { date: "2026-11-23", value: 100, gameValue: null },
      { date: "2026-11-24", value: null, gameValue: 0 },
    ]);
  });
});
```

- [ ] **Step 2: Write the failing card tests**

In `src/components/dashboard/QuickViewsGrid.test.tsx`, change the data import to `import { emptyCompetitionEntry, emptyPerformanceEntry } from "../../types/data";` and append:

```tsx
describe("QuickViewsGrid, Yes/No on a slower schedule", () => {
  const irregular = resolveSchedule({ period: "irregular" });
  const winning: TrackedMetric = {
    id: "winningPercentage",
    name: "Winning Percentage",
    type: "competition",
    section: sectionFor(irregular),
    schedule: irregular,
  };
  const answer = (daysAgo: number, win: number) => ({
    ...emptyCompetitionEntry(isoAtDaysAgo(daysAgo)),
    metrics: { winningPercentage: win },
  });

  it("draws the latest answers, one bar each, oldest on the left", () => {
    const [built] = buildQuickViewItems(
      [winning],
      { healthEntries: [], performanceEntries: [], competitionEntries: [answer(40, 1), answer(3, 0), answer(2, 1)] },
      DEFAULT_PROFILE_KEY,
    );
    expect(built.series.map((d) => d.value)).toEqual([null, null, null, null, 1, 0, 1]);
    expect(built.series.slice(4).map((d) => d.date)).toEqual([40, 3, 2].map(isoAtDaysAgo));
  });

  it("labels the bars as answers and says so in the trend", () => {
    render(
      <QuickViewsGrid
        items={[
          item({
            id: "winningPercentage",
            name: "Winning Percentage",
            period: "irregular",
            series: series(null, null, null, null, 1, 0, 1),
          }),
        ]}
      />,
    );
    expect(screen.getByText("Answers")).toBeInTheDocument();
    expect(screen.getByText(/^Winning Percentage: .*over the latest answers/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/charts/chartSeries.test.ts src/components/dashboard/QuickViewsGrid.test.tsx`
Expected: FAIL. `recentAnswerSeries` is not exported; the card shows period averages and reads "Year".

- [ ] **Step 4: Implement `recentAnswerSeries`**

In `src/charts/chartSeries.ts`, append below `periodWindowValues`:

```ts
// A Yes/No quick-view card's seven slots: the latest answers, one per slot,
// oldest first. Slots without an answer come first, dated the days before
// the oldest answer, so the latest answer always sits at the right.
export function recentAnswerSeries(
  args: Omit<BuildSeriesArgs, "rangeDays">,
  gameId?: string,
): SeriesPoint[] {
  const practice = metricValuesByDate(args);
  const game = gameId === undefined ? undefined : metricValuesByDate({ ...args, metricId: gameId });
  const today = toISO(todayMidnight());
  const dates = [...new Set([...practice.keys(), ...(game?.keys() ?? [])])]
    .filter((d) => d <= today)
    .sort()
    .slice(-QUICK_VIEW_SLOTS);
  const empty = QUICK_VIEW_SLOTS - dates.length;
  const oldestAgo = dates.length > 0 ? daysAgoFromISO(dates[0]) : -1;
  const slotDates = [
    ...Array.from({ length: empty }, (_, i) => isoAtDaysAgo(oldestAgo + empty - i)),
    ...dates,
  ];
  return slotDates.map((date) => {
    const value = practice.get(date) ?? null;
    return game ? { date, value, gameValue: game.get(date) ?? null } : { date, value };
  });
}
```

- [ ] **Step 5: Use it for non-daily Yes/No cards**

In `src/components/dashboard/QuickViewsGrid.tsx`, add `recentAnswerSeries,` to the import from `../../charts/chartSeries`. Add below `SPAN_PHRASE`:

```ts
// A Yes/No metric on a slower schedule shows its latest answers, since a
// period's average of Yes and No is not an answer.
function showsLatestAnswers(id: string, period: SchedulePeriod): boolean {
  return !!getMetricChartConfig(id).isYesNo && period !== "daily";
}
```

In `buildQuickViewItems`, replace the two lines

```ts
    const practice = buildPeriodSeries(args);
    const real = related ? withGameValues(practice, buildPeriodSeries(gameArgs)) : practice;
```

with:

```ts
    const real = showsLatestAnswers(m.id, period)
      ? recentAnswerSeries(args, related ? gameArgs.metricId : undefined)
      : related
        ? withGameValues(buildPeriodSeries(args), buildPeriodSeries(gameArgs))
        : buildPeriodSeries(args);
```

In `QuickViewCard`, add after `const isDonut = ...`:

```ts
  const latestAnswers = showsLatestAnswers(item.id, item.period);
```

replace `const trend = describeTrend(item.series, config, SPAN_PHRASE[item.period]);` with:

```ts
  const trend = describeTrend(item.series, config, latestAnswers ? "over the latest answers" : SPAN_PHRASE[item.period]);
```

and replace `<span className={css.qvCad}>{SCALE_LABEL[item.period]}</span>` with:

```tsx
        <span className={css.qvCad}>{latestAnswers && !isDonut ? "Answers" : SCALE_LABEL[item.period]}</span>
```

The pill, `loggedValues` (the donut's count) and demo mode (`demoSeries` fills whatever slots the real series has) stay as they are.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run src/charts src/components/dashboard`
Expected: PASS, including the existing paired Availability card tests (Availability is daily, so its cards still use `buildPeriodSeries`).

- [ ] **Step 7: Build and commit**

Run: `npm run build`
Expected: success.

```bash
git add src/charts/chartSeries.ts src/components/dashboard/QuickViewsGrid.tsx src/charts/chartSeries.test.ts src/components/dashboard/QuickViewsGrid.test.tsx
printf '%s\n' 'feat(dashboard): Yes/No quick-view cards show the latest answers [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 5: Verify and hand off for a look

**Files:** none

- [ ] **Step 1: Full checks**

Run: `npm run build`
Expected: type check and build pass.

Run: `npx vitest run`
Expected: only the 23 known auth failures (`ProtectedRoute`, `VerificationBanner`, `returningUser`).

- [ ] **Step 2: Self-review**

Run the `code-self-review` skill over `git diff origin/main...HEAD` and apply its MUST items. Check that no plan document is in the diff and no comment cites a ticket.

- [ ] **Step 3: Localhost**

The dev server is already running at http://localhost:5173. Confirm it shows 0 compile errors (restart it if the bundle looks stale). Then hand the user this list:

- Track Winning Percentage, Availability and a custom Y/N metric (Tracking setup, add metric, Y/N). Log a few answers of each, including a No and an unanswered today.
- Dashboard main graph for each: baseline across the middle; Yes bars up in green, No bars down in the muted color; gaps for unanswered days; axis reads Y / N (W / L for Winning Percentage); no goal line, hero line or average badge; the ghost for an unanswered today runs from the baseline to the top.
- Availability: practice and game halves keep their layout; game Yes in blue, game No in the muted game color.
- Switch Availability and a custom Y/N metric to the donut: unchanged, Availability still against 80%.
- Set a custom Y/N metric to weekly (or keep Winning Percentage, which is as-needed) and pick another metric for the main graph: its quick-view card shows the latest answers, one bar each, oldest left, newest at the right; foot reads "Answers". A daily card still reads "Days".
- Log page: the per-metric sparkline draws Yes/No the same way.
- Edit sheet for Availability and Winning Percentage, and the custom Y/N form: the preview draws Yes/No bars with Y/N or W/L labels and no goal line; no "outside the y-axis" note.
- A non-Yes/No metric (Lean Mass, a GPS metric) looks exactly as before.
- Demo mode (`?demo`): Yes/No metrics draw up and down; a weekly Yes/No card fills its answer slots.

Do not push until the user OKs it.

---

## Self-review against the spec

- **Which metrics:** `isYesNo` on Winning Percentage (existing), customs (existing, via `isYesNoLevels`), Availability (Task 1). Availability's 100 is Yes through `isYesAnswer`.
- **Drawing:** baseline mid-plot, Yes up, No down, gap for no answer, met/muted colors, blue game Yes (Task 2).
- **Axis:** Y/N, W/L for Winning Percentage (Tasks 1, 2).
- **No goal line and no average badge:** Task 3, plus no hero line. Donut unchanged (Task 1 check); pill keeps the average of the card's answers, which is the share of Yes (Task 4 leaves it as is).
- **Never averaged:** main graph already per answer by date, proved in Task 3; quick-view cards for non-daily Yes/No metrics use the latest answers (Task 4).
- **Sparklines and edit-sheet preview:** sparkline drawing via `Bars` and its own baseline (Task 2); preview via `MetricBarChart` and its description (Task 3).
- **Additive:** every change is behind `config.isYesNo`. Only tests that drew Availability as a numeric pair change, and their pair coverage moves to Peak Velocity.
