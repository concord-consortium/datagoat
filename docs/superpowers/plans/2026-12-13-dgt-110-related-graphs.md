# Related Practice/Game Graphs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Draw Availability and the three GPS metrics with their practice and game readings side by side on every graph: paired bars, stacked averages, nested donut rings, paired quick-view cards, and screen-reader text and tables that name both sides.

**Architecture:** The series point type gains an optional `gameValue`. A related metric's series is its practice series zipped by date with the series for `gameMetricId(id)` (`withGameValues`); every chart primitive treats "the series carries `gameValue`" as the paired form and otherwise draws exactly as today. The profile's game term is threaded down as a `gameLabel` prop from the screens that already hold the profile; chart primitives never read context.

**Tech Stack:** React 19 + TypeScript, Vite 7, CSS Modules (`clsx` for class lists), Vitest + Testing Library (jsdom, globals off).

**Spec:** `docs/superpowers/specs/2026-12-13-dgt-110-related-metrics-design.md` (section "Stage 2: graphs" and the Stage 2 testing bullet).

---

## Conventions

- Branch: `DGT-110-graphs-for-related-practice-game-metrics` (already checked out). Do not push until the user OKs the localhost check.
- Run a single test file: `npx vitest run <path>`. Type-check and build: `npm run build` (tests are type-checked too: `tsconfig.app.json` includes all of `src`).
- Commit subjects use Conventional Commits with the key in brackets, e.g. `feat(charts): paired bars for related metrics [DGT-110]`, and end with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Heredocs fail in this shell, so write the message with `printf` to a temp file and use `git commit -F`.
- Comments: only what the code can't say (a why, a constraint). No ticket numbers in comments or test names.
- Use `clsx` for conditional class names. No em dashes in user-facing text (the "—" glyph for an empty value is existing UI and stays).
- 23 auth tests (`ProtectedRoute`, `VerificationBanner`, `returningUser`) fail on this machine regardless. Ignore them; everything else must pass.

## Stage 1 dependencies

This plan assumes Stage 1 (logging and storage) has landed on this branch:

- `isRelatedMetric(id)` and `gameMetricId(id)` (returns `${id}Game`) are exported from `src/metrics/metricAccessor.ts`. Related ids: `availability`, `peakVelocity`, `averageVelocity`, `distance`.
- The existing series builders read a game id: a performance metric's game value is `PerformanceEntry.metrics[gameMetricId(id)]`; `readHealthMetric(e, "availability")` and `readHealthMetric(e, "availabilityGame")` return 100 / 0 / undefined.
- `nullsCountAsZero` is gone everywhere. `computeAverage(series)` averages non-null values and takes no options; `goalAttainment`'s config no longer reads the flag.

## File Structure

| File | Change |
|---|---|
| `src/charts/chartSeries.ts` | `SeriesPoint` type; `withGameValues`, `gameSeries`, `isPaired`; `goalAttainmentLines`; `describeGoalAttainment` reads a pair; `describePairedAverages` |
| `src/charts/useChartSeries.ts` | pairs related metrics (real and demo); `generateDemoSeries` takes a seed key |
| `src/charts/Bars.tsx` | half-width practice/game bars per slot |
| `src/charts/TodayGhost.tsx` | ghost only when neither side is logged today |
| `src/charts/MetricSparkline.tsx` | accepts a paired series (type only) |
| `src/charts/AverageBadge.tsx` | optional `label`, `game`, `top`; band sized for a stack |
| `src/charts/MetricBarChart.tsx` | stacked game/practice average badges; forwards `gameLabel` |
| `src/charts/GoalDonut.tsx` | nested rings and three-line label; `MiniDonut` takes `gamePercent` |
| `src/charts/ChartDataTable.tsx` | Practice and game columns for a pair |
| `src/charts/MetricChart.tsx` | `gameLabel` prop forwarded to bars, donut and table |
| `src/charts/MetricBarChart.module.css`, `src/index.css` | game bar, badge, ring and label colors; muted accent token |
| `src/components/dashboard/DashboardChartCard.tsx` | game term, paired descriptions |
| `src/charts/MetricDetail.tsx` | game term, paired descriptions |
| `src/components/dashboard/QuickViewsGrid.tsx` + `.module.css` | paired items, value text, mini rings, summary |
| `src/components/dashboard/Dashboard.tsx` | passes the game term to the grid |
| `src/components/tracking/MetricChartPreview.tsx` | paired sample data and description |
| `src/components/tracking/MetricOverrideForm.tsx` | passes the game term to the preview |

No new source files. One new test file, `src/charts/ChartDataTable.test.tsx`, since the table has none today.

---

### Task 0: Confirm Stage 1 is in place

**Files:** none

- [ ] **Step 1: Check the Stage 1 exports and the removed flag**

Run: `grep -n "export function isRelatedMetric\|export function gameMetricId" src/metrics/metricAccessor.ts`
Expected: two lines.

Run: `grep -rn "nullsCountAsZero" src`
Expected: no output.

If either check fails, stop: Stage 1 has not landed and every task below depends on it.

- [ ] **Step 2: Baseline**

Run: `npx vitest run src/charts src/components/dashboard src/components/tracking`
Expected: PASS. Note any failure before starting so it isn't blamed on this work.

---

### Task 1: Paired series helpers

**Files:**
- Modify: `src/charts/chartSeries.ts`
- Test: `src/charts/chartSeries.test.ts`

- [ ] **Step 1: Write the failing tests** (append to `chartSeries.test.ts`; add `withGameValues, gameSeries, isPaired, describePairedAverages, goalAttainmentLines` to the existing import from `./chartSeries`)

```ts
const slots = (...v: Array<number | null>) =>
  v.map((value, i) => ({ date: `2026-02-0${i + 1}`, value }));

describe("paired practice and game series", () => {
  const practice = slots(7, null, 0);
  const game = slots(6, 8, null);

  it("adds each day's game reading beside the practice one, one-sided days included", () => {
    expect(withGameValues(practice, game)).toEqual([
      { date: "2026-02-01", value: 7, gameValue: 6 },
      { date: "2026-02-02", value: null, gameValue: 8 },
      { date: "2026-02-03", value: 0, gameValue: null },
    ]);
  });
  it("reads a day missing from the game series as not logged", () => {
    expect(withGameValues(practice, game.slice(0, 1))[1].gameValue).toBeNull();
  });
  it("takes the game side out as its own series", () => {
    expect(gameSeries(withGameValues(practice, game))).toEqual(game);
  });
  it("tells a paired series from a plain one", () => {
    expect(isPaired(withGameValues(practice, game))).toBe(true);
    expect(isPaired(practice)).toBe(false);
    expect(isPaired([])).toBe(false);
  });
});

describe("describePairedAverages", () => {
  it("names both series and both averages", () => {
    expect(describePairedAverages("peakVelocity", withGameValues(slots(7, 8), slots(6, null)), "Game")).toBe(
      "Practice and Game bars side by side. Practice average: 7.5 m/s. Game average: 6 m/s.",
    );
  });
  it("leaves out the average of a side with no readings", () => {
    expect(describePairedAverages("peakVelocity", withGameValues(slots(7, 8), slots(null, null)), "Match")).toBe(
      "Practice and Match bars side by side. Practice average: 7.5 m/s.",
    );
  });
});

describe("goalAttainmentLines", () => {
  const pct = { formatValue: (v: number) => `${v}%`, avgDecimals: 0 };
  it("keeps the two-line label for a plain series", () => {
    expect(goalAttainmentLines(pct, slots(100, 0), 80, "Game")).toEqual([
      "Goal of 80% achieved",
      "50% of days this period",
    ]);
  });
  it("words each side of a pair", () => {
    const s = withGameValues(slots(100, 100, 0, 100), slots(0, 100, null, null));
    expect(goalAttainmentLines(pct, s, 80, "Match")).toEqual([
      "Goal of 80% achieved",
      "Practice: 75% of practices",
      "Match: 50% of matches",
    ]);
  });
  it("says No entries for a side with no readings", () => {
    const s = withGameValues(slots(null, null), slots(100, null));
    expect(goalAttainmentLines(pct, s, 80, "Game")).toEqual([
      "Goal of 80% achieved",
      "Practice: No entries",
      "Game: 100% of games",
    ]);
  });
  it("keeps No goal set", () => {
    expect(goalAttainmentLines(pct, withGameValues(slots(1), slots(1)), undefined, "Game")).toEqual(["No goal set"]);
  });
});

describe("describeGoalAttainment for a pair", () => {
  const pct = { formatValue: (v: number) => `${v}%`, avgDecimals: 0 };
  it("reads the label lines as sentences", () => {
    const s = withGameValues(slots(100, 100, 0, 100), slots(0, 100, null, null));
    expect(describeGoalAttainment(pct, s, 80, "Match")).toBe(
      "Goal of 80% achieved. Practice: 75% of practices. Match: 50% of matches.",
    );
  });
  it("keeps No goal set.", () => {
    expect(describeGoalAttainment(pct, withGameValues(slots(1), slots(1)), undefined, "Game")).toBe("No goal set.");
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/charts/chartSeries.test.ts`
Expected: FAIL (`withGameValues` and the other new helpers are not exported).

- [ ] **Step 3: Implement** in `src/charts/chartSeries.ts`

Add the import:

```ts
import { getCompTermPlural } from "../data/competitionTerms";
```

Add the point type and the three series helpers just above `buildAlignedSeries`:

```ts
// One slot of a chart series. A related metric's series also carries the
// game reading, and `value` is then the practice reading.
export interface SeriesPoint {
  date: string;
  value: number | null;
  gameValue?: number | null;
}

// Each slot of the practice series with the game series' reading for the
// same date. Both come from the same builder, so they share dates.
export function withGameValues(
  practice: Array<{ date: string; value: number | null }>,
  game: Array<{ date: string; value: number | null }>,
): SeriesPoint[] {
  const gameByDate = new Map(game.map((d) => [d.date, d.value]));
  return practice.map((d) => ({ ...d, gameValue: gameByDate.get(d.date) ?? null }));
}

export function gameSeries(series: SeriesPoint[]): Array<{ date: string; value: number | null }> {
  return series.map((d) => ({ date: d.date, value: d.gameValue ?? null }));
}

export function isPaired(series: ReadonlyArray<{ gameValue?: number | null }>): boolean {
  return series.some((d) => d.gameValue !== undefined);
}
```

Replace `describeGoalAttainment` with the label-lines helper and a version that reads a pair (the plain branch is unchanged):

```ts
// The donut's label box. A pair gets a line per side in place of the
// single percentage line.
export function goalAttainmentLines(
  config: FormatConfig & Parameters<typeof goalAttainment>[2],
  data: SeriesPoint[],
  goalRaw: number | undefined,
  gameLabel: string,
): string[] {
  const practice = goalAttainment(data, goalRaw, config);
  if (practice.status === "noGoal") return ["No goal set"];
  const goal = `Goal of ${formatConfigValue(config, practice.goalRaw)} achieved`;
  if (!isPaired(data)) {
    return [goal, practice.status === "ok" ? `${practice.percent}% of days this period` : "No entries"];
  }
  const side = (name: string, plural: string, a: GoalAttainment) =>
    `${name}: ${a.status === "ok" ? `${a.percent}% of ${plural}` : "No entries"}`;
  return [
    goal,
    side("Practice", "practices", practice),
    side(gameLabel, getCompTermPlural(gameLabel), goalAttainment(gameSeries(data), goalRaw, config)),
  ];
}

export function describeGoalAttainment(
  config: FormatConfig & Parameters<typeof goalAttainment>[2],
  data: SeriesPoint[],
  goalRaw: number | undefined,
  gameLabel = "Game",
): string {
  if (isPaired(data)) return `${goalAttainmentLines(config, data, goalRaw, gameLabel).join(". ")}.`;
  const a = goalAttainment(data, goalRaw, config);
  if (a.status === "noGoal") return "No goal set.";
  if (a.status === "noEntries") return "No entries.";
  return `Goal of ${formatConfigValue(config, a.goalRaw)} achieved ${a.percent}% of days this period.`;
}
```

Add after `computeAverage` (it uses `computeAverage` and `formatMetricValue`):

```ts
// What a pair's bars and average badges show, for the chart description.
export function describePairedAverages(metricId: string, series: SeriesPoint[], gameLabel: string): string {
  const practice = computeAverage(series);
  const game = computeAverage(gameSeries(series));
  return [
    `Practice and ${gameLabel} bars side by side.`,
    practice !== undefined ? `Practice average: ${formatMetricValue(metricId, practice)}.` : null,
    game !== undefined ? `${gameLabel} average: ${formatMetricValue(metricId, game)}.` : null,
  ]
    .filter(Boolean)
    .join(" ");
}
```

`getCompTermPlural` lowercases its input, so passing the title-case label works: "Match" gives "matches", "Tournament" gives "tournaments", an unknown term gets "+s".

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/charts/chartSeries.test.ts`
Expected: PASS (the existing `describeGoalAttainment` and `goalAttainment` tests still pass).

- [ ] **Step 5: Commit**

```bash
git add src/charts/chartSeries.ts src/charts/chartSeries.test.ts
printf '%s\n' 'feat(charts): paired practice and game series helpers [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 2: Pair related metrics in the chart series hook, demo mode included

**Files:**
- Modify: `src/charts/useChartSeries.ts`
- Test: `src/charts/useChartSeries.test.ts`

- [ ] **Step 1: Write the failing tests**

Add `// @vitest-environment jsdom` as the first line of `useChartSeries.test.ts` (the hook test needs a DOM; the existing tests are pure and unaffected). Change the imports to:

```ts
import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { generateDemoSeries, useChartSeries } from "./useChartSeries";
import { emptyPerformanceEntry, type PerformanceEntry } from "../types/data";
import { isoAtDaysAgo } from "../utils/dates";
```

Append:

```ts
describe("generateDemoSeries seed key", () => {
  it("draws a game series from the metric's generator without repeating the practice values", () => {
    const practice = generateDemoSeries("peakVelocity", 30);
    const game = generateDemoSeries("peakVelocity", 30, "peakVelocityGame");
    expect(game).not.toEqual(practice);
    for (const d of game) {
      if (d.value === null) continue;
      expect(d.value).toBeGreaterThanOrEqual(0);
      expect(d.value).toBeLessThanOrEqual(15);
    }
  });
});

describe("useChartSeries", () => {
  const todayWith = (metrics: PerformanceEntry["metrics"]): PerformanceEntry[] => [
    { ...emptyPerformanceEntry(isoAtDaysAgo(0)), metrics },
  ];
  const base = { type: "performance" as const, healthEntries: [], competitionEntries: [], rangeDays: 7, demoMode: false };

  it("pairs a related metric's practice and game readings by date", () => {
    const { result } = renderHook(() =>
      useChartSeries({ ...base, metricId: "peakVelocity", performanceEntries: todayWith({ peakVelocity: 7, peakVelocityGame: 6 }) }),
    );
    expect(result.current[6]).toEqual({ date: isoAtDaysAgo(0), value: 7, gameValue: 6 });
    expect(result.current[0]).toEqual({ date: isoAtDaysAgo(6), value: null, gameValue: null });
  });

  it("leaves an unrelated metric's series as it was", () => {
    const { result } = renderHook(() =>
      useChartSeries({ ...base, metricId: "verticalJump", performanceEntries: todayWith({ verticalJump: 20 }) }),
    );
    expect(result.current[6]).toEqual({ date: isoAtDaysAgo(0), value: 20 });
  });

  it("gives a related metric a game series in demo mode", () => {
    const { result } = renderHook(() =>
      useChartSeries({ ...base, metricId: "peakVelocity", performanceEntries: [], demoMode: true }),
    );
    expect(result.current).toHaveLength(7);
    expect(result.current.every((d) => d.gameValue !== undefined)).toBe(true);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/charts/useChartSeries.test.ts`
Expected: FAIL (no `gameValue` on the related series; the seed-key test fails because the third argument is ignored and both series match).

- [ ] **Step 3: Implement** in `src/charts/useChartSeries.ts`

Replace the imports and the two functions (the header comment and `DEMO_NULL_RATE` / `SESSION_SEED` stay):

```ts
import { useMemo } from "react";
import {
  buildAlignedSeries,
  withGameValues,
  type BuildSeriesArgs,
  type SeriesPoint,
} from "./chartSeries";
import { getMetricChartConfig, useChartConfigSync } from "./metricChartConfig";
import { hashSeed, seededRng } from "./randomValues";
import { gameMetricId, isRelatedMetric } from "../metrics/metricAccessor";
import { isoAtDaysAgo } from "../utils/dates";
```

```ts
// Pure function so consumers / tests can call it without React. `seedKey`
// lets a related metric's game series use the metric's own generator
// without repeating the practice values.
export function generateDemoSeries(
  metricId: string,
  rangeDays: number,
  seedKey: string = metricId,
): SeriesPoint[] {
  const config = getMetricChartConfig(metricId);
  const out: SeriesPoint[] = [];
  for (let i = rangeDays - 1; i >= 0; i--) {
    const date = isoAtDaysAgo(i);
    const rng = seededRng(hashSeed(`${SESSION_SEED}:${seedKey}:${i}`));
    const value = rng() < DEMO_NULL_RATE ? null : config.random(rng);
    out.push({ date, value });
  }
  return out;
}
```

```ts
export function useChartSeries(args: UseChartSeriesArgs): SeriesPoint[] {
  const {
    type,
    metricId,
    healthEntries,
    competitionEntries,
    performanceEntries,
    rangeDays,
    demoMode,
  } = args;
  // Subscribe to overlay changes AND include the snapshot reference in
  // the memo dep array. In demo mode, generateDemoSeries reads the
  // metric's `random` generator from the overlay; without this dep,
  // the memoized series would stick with DEFAULT_CONFIG random when
  // the custom config arrives after first render.
  const overlayVersion = useChartConfigSync();
  return useMemo(() => {
    const related = isRelatedMetric(metricId);
    if (demoMode) {
      const practice = generateDemoSeries(metricId, rangeDays);
      return related
        ? withGameValues(practice, generateDemoSeries(metricId, rangeDays, gameMetricId(metricId)))
        : practice;
    }
    const build = { type, metricId, healthEntries, competitionEntries, performanceEntries, rangeDays };
    const practice = buildAlignedSeries(build);
    return related
      ? withGameValues(practice, buildAlignedSeries({ ...build, metricId: gameMetricId(metricId) }))
      : practice;
  }, [
    type,
    metricId,
    healthEntries,
    competitionEntries,
    performanceEntries,
    rangeDays,
    demoMode,
    overlayVersion,
  ]);
}
```

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/charts/useChartSeries.test.ts`
Expected: PASS (the existing determinism and range tests still pass: the default seed key is the metric id, so the seed string is unchanged).

- [ ] **Step 5: Commit**

```bash
git add src/charts/useChartSeries.ts src/charts/useChartSeries.test.ts
printf '%s\n' 'feat(charts): pair related metrics in the chart series, demo too [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 3: Half-width practice and game bars

**Files:**
- Modify: `src/charts/Bars.tsx`, `src/charts/TodayGhost.tsx`, `src/charts/MetricSparkline.tsx`, `src/charts/MetricBarChart.module.css`, `src/index.css`
- Test: `src/charts/Bars.test.tsx`, `src/charts/TodayGhost.test.tsx`, `src/charts/MetricSparkline.test.tsx`

- [ ] **Step 1: Write the failing tests**

Append to `Bars.test.tsx` (it already defines `geom`, `yScalePct`, `renderInSvg` and imports `getMetricChartConfig`):

```tsx
describe("Bars, practice and game pair", () => {
  const availability = getMetricChartConfig("availability");
  // Four slots: both sides; game only; practice 0 only; neither.
  const paired = [
    { date: "2026-05-01", value: 100, gameValue: 0 },
    { date: "2026-05-02", value: null, gameValue: 100 },
    { date: "2026-05-03", value: 0, gameValue: null },
    { date: "2026-05-04", value: null, gameValue: null },
  ];
  const drawn = (gameLabel?: string) => {
    const { container } = renderInSvg(
      <Bars data={paired} goalRaw={80} config={availability} yScale={yScalePct} geom={geom} gameLabel={gameLabel} />,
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
    expect(bars[0].tip).toMatch(/^Practice: 100% on /);
    expect(bars[1].tip).toMatch(/^Match: 0% on /);
  });
});
```

Append inside the existing `describe("TodayGhost", ...)` in `TodayGhost.test.tsx`:

```tsx
  it("stays away when today's game side is logged", () => {
    const data = [
      { date: "2026-05-05", value: 80, gameValue: null },
      { date: "2026-05-06", value: null, gameValue: 70 },
    ];
    const { container } = renderInSvg(
      <TodayGhost data={data} goalRaw={75} yScale={yScalePct} geom={geom} />,
    );
    expect(container.querySelector("polyline")).toBeNull();
  });

  it("still ghosts a paired today with neither side logged", () => {
    const data = [{ date: "2026-05-06", value: null, gameValue: null }];
    const { container } = renderInSvg(
      <TodayGhost data={data} goalRaw={75} yScale={yScalePct} geom={geom} />,
    );
    expect(container.querySelector("polyline")).toBeTruthy();
  });
```

Append inside `describe("MetricSparkline", ...)` in `MetricSparkline.test.tsx`:

```tsx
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
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/charts/Bars.test.tsx src/charts/TodayGhost.test.tsx src/charts/MetricSparkline.test.tsx`
Expected: FAIL (full-width bars, no game classes, ghost drawn over a logged game).

- [ ] **Step 3: Implement**

`src/charts/Bars.tsx`, whole file:

```tsx
import { meetsGoal, type MetricChartConfig } from "./metricChartConfig";
import { isPaired, type SeriesPoint } from "./chartSeries";
import type { ChartGeom } from "./chartGeom";
import css from "./MetricBarChart.module.css";

export interface BarsProps {
  data: SeriesPoint[];
  goalRaw?: number;
  config: MetricChartConfig;
  yScale: (value: number) => number;
  geom: ChartGeom;
  // Names the game half of a paired slot in its tooltip.
  gameLabel?: string;
}

const BAR_WIDTH_RATIO = 0.8;
const PAIR_GAP = 1;

const TOOLTIP_DATE_FMT = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});

function formatTooltipDate(iso: string): string {
  // ISO-only string (YYYY-MM-DD) gets parsed as UTC by Date — append
  // T00:00:00 so the day doesn't shift in negative timezones.
  return TOOLTIP_DATE_FMT.format(new Date(`${iso}T00:00:00`));
}

export function Bars({ data, goalRaw, config, yScale, geom, gameLabel = "Game" }: BarsProps) {
  const N = data.length;
  const cellW = N > 0 ? geom.plotWidth / N : 0;
  const barW = cellW * BAR_WIDTH_RATIO;
  const paired = isPaired(data);
  const halfW = (barW - PAIR_GAP) / 2;

  const met = (v: number): boolean => goalRaw === undefined || meetsGoal(v, goalRaw, config);

  const bar = (
    key: string,
    value: number,
    date: string,
    x: number,
    width: number,
    className: string,
    side?: string,
  ) => {
    // Clamp yTop into the plot vertical range so values outside the
    // configured y-axis domain (e.g., a Lean Mass entry of 130 kg
    // when the chart tops out at 100) cap at the top/bottom edge
    // instead of overflowing into the y-axis label area.
    const yTop = Math.max(geom.plotTop, Math.min(yScale(value), geom.plotBottom));
    const h = Math.max(2, geom.plotBottom - yTop);
    // Round to the metric's display decimals before formatting so
    // the tooltip never leaks an unrounded float (e.g. 8.283333…).
    const decimals = config.avgDecimals ?? 1;
    const rounded = config.timeLayout ? value : Number(value.toFixed(decimals));
    const valueLabel = config.unit
      ? `${config.formatValue(rounded)} ${config.unit}`
      : config.formatValue(rounded);
    const tooltip = `${side ? `${side}: ` : ""}${valueLabel} on ${formatTooltipDate(date)}`;
    return (
      <rect
        key={key}
        className={className}
        x={x}
        y={Math.min(yTop, geom.plotBottom - 2)}
        width={Math.max(width, 0.5)}
        height={h}
      >
        <title>{tooltip}</title>
      </rect>
    );
  };

  return (
    <g aria-hidden="true">
      {data.map((d, i) => {
        const x = geom.plotLeft + i * cellW + (cellW - barW) / 2;
        if (!paired) {
          if (d.value === null) return null;
          return bar(d.date, d.value, d.date, x, barW, met(d.value) ? css.barAtOrAboveGoal : css.barBelowGoal);
        }
        return (
          <g key={d.date}>
            {d.value !== null &&
              bar("practice", d.value, d.date, x, halfW,
                met(d.value) ? css.barAtOrAboveGoal : css.barBelowGoal, "Practice")}
            {typeof d.gameValue === "number" &&
              bar("game", d.gameValue, d.date, x + halfW + PAIR_GAP, halfW,
                met(d.gameValue) ? css.barGameMet : css.barGameBelowGoal, gameLabel)}
          </g>
        );
      })}
    </g>
  );
}
```

`src/charts/TodayGhost.tsx`: change the data prop type and the early return.

```ts
import type { SeriesPoint } from "./chartSeries";
...
  data: SeriesPoint[];
...
  const today = data[N - 1];
  // A paired slot is a miss only when neither side is logged.
  if (today.value !== null || typeof today.gameValue === "number") return null;
```

`src/charts/MetricSparkline.tsx`: add `import type { SeriesPoint } from "./chartSeries";` and change the prop to

```ts
  // Aligned per-day series (nulls for missing days), typically the last 7
  // days. A related metric's series carries game values and draws as pairs.
  data: SeriesPoint[];
```

`src/index.css`, after `--below-goal: #4A7A5B;`:

```css
  /* Game bars of a practice/game pair: --accent when met, this when not. */
  --game-below-goal: #2E7378;
```

`src/charts/MetricBarChart.module.css`, after `.barBelowGoal`:

```css
.barGameMet {
  fill: var(--accent);
}

.barGameBelowGoal {
  fill: var(--game-below-goal);
}
```

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/charts/Bars.test.tsx src/charts/TodayGhost.test.tsx src/charts/MetricSparkline.test.tsx src/charts/MetricBarChart.test.tsx`
Expected: PASS, existing tests included (an unpaired series takes the unchanged single-bar branch).

- [ ] **Step 5: Commit**

```bash
git add src/charts/Bars.tsx src/charts/TodayGhost.tsx src/charts/MetricSparkline.tsx src/charts/MetricBarChart.module.css src/index.css src/charts/Bars.test.tsx src/charts/TodayGhost.test.tsx src/charts/MetricSparkline.test.tsx
printf '%s\n' 'feat(charts): paired bars for related metrics [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 4: Stacked practice and game averages

**Files:**
- Modify: `src/charts/AverageBadge.tsx`, `src/charts/MetricBarChart.tsx`, `src/charts/MetricBarChart.module.css`
- Test: `src/charts/AverageBadge.test.tsx`, `src/charts/MetricBarChart.test.tsx`

- [ ] **Step 1: Write the failing tests**

Append to `AverageBadge.test.tsx` (add `averageBadgeBand` to the import from `./AverageBadge`):

```tsx
describe("AverageBadge for one side of a pair", () => {
  it("names the side, sits where the stack puts it and marks the game badge", () => {
    const { container } = renderInSvg(
      <AverageBadge averageRaw={75} formatValue={(v) => `${v}%`} yScale={yScalePct} geom={geom} label="Game" game top={40} />,
    );
    expect(container.querySelector("text")!.textContent).toBe("Game Avg. 75%");
    const rect = container.querySelector("rect")!;
    expect(rect.getAttribute("y")).toBe("40");
    expect(rect.getAttribute("class")).toMatch(/avgBadgeRectGame/);
  });

  it("sizes the band for a stack of two", () => {
    // Two 22px badges with a 2px gap, centred on y = 84.
    expect(averageBadgeBand(84, geom, 2)).toEqual({ top: 61, bottom: 107 });
  });
});
```

Append to `MetricBarChart.test.tsx`:

```tsx
describe("MetricBarChart, practice and game pair", () => {
  const paired = [
    { date: "2026-05-04", value: 100, gameValue: 0 },
    { date: "2026-05-05", value: 100, gameValue: 100 },
    { date: "2026-05-06", value: 50, gameValue: null },
  ];
  const draw = (props: Partial<React.ComponentProps<typeof MetricBarChart>> = {}) =>
    renderInSvg(
      <MetricBarChart
        metricId="availability"
        data={paired}
        goalRaw={80}
        averageRaw={250 / 3}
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
    expect(badgeTexts(container)).toEqual(["Match Avg. 50%", "Practice Avg. 83%"]);
    const [game, practice] = [...container.querySelectorAll('g[class*="avgBadge"] rect')];
    expect(Number(practice.getAttribute("y"))).toBeGreaterThan(Number(game.getAttribute("y")));
  });

  it("leaves out the badge of a side with no readings", () => {
    const { container } = draw({ data: paired.map((d) => ({ ...d, gameValue: null })) });
    expect(badgeTexts(container)).toEqual(["Practice Avg. 83%"]);
  });

  it("draws one goal line for both sides", () => {
    expect(draw().container.querySelectorAll('line[class*="goalLine"]')).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/charts/AverageBadge.test.tsx src/charts/MetricBarChart.test.tsx`
Expected: FAIL (no `label` / `top` / `game` props; `gameLabel` unknown; one "Avg:" badge).

- [ ] **Step 3: Implement**

`src/charts/AverageBadge.tsx`, whole file:

```tsx
import clsx from "clsx";
import type { ChartGeom } from "./chartGeom";
import css from "./MetricBarChart.module.css";

export interface AverageBadgeProps {
  averageRaw: number;
  formatValue: (raw: number) => string;
  yScale: (value: number) => number;
  geom: ChartGeom;
  // Optional separable unit appended to the value ("Avg: 78 kg",
  // "Avg: 1.48 g/kg"). The avg badge always shows the unit when
  // present, regardless of length.
  unit?: string;
  // One side of a practice/game pair: "Practice" or the game term.
  label?: string;
  game?: boolean;
  // Set by a stack of badges; a lone badge centres on its average.
  top?: number;
}

const BADGE_H = 22;
const BADGE_GAP = 2;
export const AVERAGE_BADGE_STEP = BADGE_H + BADGE_GAP;
// Per-character width estimate for 16px Barlow Condensed (narrow face).
// Sizes the badge so longer unit suffixes ("g/kg") aren't clipped while
// keeping it snug around the actual text width.
const CHAR_W = 6;
const PADDING_X = 4;

// The vertical extent of `rows` stacked badges: centred on avgY, clamped
// inside the plot.
export function averageBadgeBand(avgY: number, geom: ChartGeom, rows = 1) {
  const h = rows * BADGE_H + (rows - 1) * BADGE_GAP;
  const top = Math.max(geom.plotTop, Math.min(geom.plotBottom - h, avgY - h / 2));
  return { top, bottom: top + h };
}

export function AverageBadge({
  averageRaw,
  formatValue,
  yScale,
  geom,
  unit,
  label,
  game,
  top,
}: AverageBadgeProps) {
  const avgY = yScale(averageRaw);
  const value = unit ? `${formatValue(averageRaw)} ${unit}` : formatValue(averageRaw);
  const text = label ? `${label} Avg. ${value}` : `Avg: ${value}`;
  const badgeW = Math.ceil(text.length * CHAR_W) + PADDING_X * 2;
  const badgeRight = geom.plotRight - 4;
  const badgeLeft = badgeRight - badgeW;
  const badgeY = top ?? averageBadgeBand(avgY, geom).top;

  return (
    <g className={css.avgBadge} aria-hidden="true">
      <rect
        className={clsx(css.avgBadgeRect, game && css.avgBadgeRectGame)}
        x={badgeLeft}
        y={badgeY}
        width={badgeW}
        height={BADGE_H}
        rx={3}
      />
      <text
        className={css.badgeText}
        x={badgeLeft + badgeW / 2}
        y={badgeY + BADGE_H - 6}
        textAnchor="middle"
      >
        {text}
      </text>
    </g>
  );
}
```

`src/charts/MetricBarChart.module.css`, after `.avgBadgeRect`:

```css
.avgBadgeRectGame {
  stroke: var(--accent);
}
```

`src/charts/MetricBarChart.tsx`:

Imports: replace the `AverageBadge` import and add the series helpers:

```ts
import { AverageBadge, AVERAGE_BADGE_STEP, averageBadgeBand } from "./AverageBadge";
import { computeAverage, gameSeries, isPaired, type SeriesPoint } from "./chartSeries";
```

Props: change `data` and add `gameLabel`:

```ts
  data: SeriesPoint[];
  ...
  // The profile's game term, for a related metric's game average badge
  // and bar tooltips.
  gameLabel?: string;
```

Destructure `gameLabel = "Game"` in the signature. Replace everything from `const avgDecimals = ...` through the `avoid` block with:

```ts
  // The computed average is a raw float; round to the metric's
  // configured precision before formatValue stringifies it, so the
  // AverageBadge doesn't blow out with `8.283333333...`. Time metrics are
  // the exception: pre-rounding in the coarse unit (e.g. hours to 1
  // decimal) can corrupt sub-minute/second precision, so pass the raw
  // value straight through and let formatValue do its own rounding.
  const avgDecimals = config.avgDecimals ?? 1;
  const roundAverage = (raw: number) =>
    config.timeLayout ? raw : Number(raw.toFixed(avgDecimals));
  const roundedAverage = averageRaw === undefined ? undefined : roundAverage(averageRaw);

  // A pair's averages stack at the right, game over practice, as one block
  // centred between the two values. A side with no readings has no badge.
  const paired = isPaired(data);
  const stack: Array<{ label: string; game: boolean; averageRaw: number }> = [];
  if (paired) {
    const gameAverage = computeAverage(gameSeries(data));
    if (gameAverage !== undefined) stack.push({ label: gameLabel, game: true, averageRaw: roundAverage(gameAverage) });
    if (roundedAverage !== undefined) stack.push({ label: "Practice", game: false, averageRaw: roundedAverage });
  }
  const stackBand =
    stack.length > 0
      ? averageBadgeBand(
          stack.reduce((sum, b) => sum + yScale(b.averageRaw), 0) / stack.length,
          geom,
          stack.length,
        )
      : undefined;

  const goalY =
    goalRaw !== undefined && isOnAxis(goalRaw, config)
      ? yScale(goalRaw)
      : undefined;
  const avoid: Band[] = [];
  if (goalY !== undefined) avoid.push({ top: goalY, bottom: goalY });
  if (stackBand) {
    avoid.push(stackBand);
  } else if (!paired && roundedAverage !== undefined) {
    avoid.push(averageBadgeBand(yScale(roundedAverage), geom));
  }
```

Pass `gameLabel={gameLabel}` to `<Bars>`. Replace the closing average-badge block with:

```tsx
      <If condition={roundedAverage !== undefined && !paired}>
        <AverageBadge
          averageRaw={roundedAverage!}
          formatValue={config.formatValue}
          yScale={yScale}
          unit={config.unit}
          geom={geom}
        />
      </If>
      {stackBand &&
        stack.map((b, i) => (
          <AverageBadge
            key={b.game ? "game" : "practice"}
            averageRaw={b.averageRaw}
            formatValue={config.formatValue}
            yScale={yScale}
            unit={config.unit}
            geom={geom}
            label={b.label}
            game={b.game}
            top={stackBand.top + i * AVERAGE_BADGE_STEP}
          />
        ))}
```

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/charts/AverageBadge.test.tsx src/charts/MetricBarChart.test.tsx src/charts/HeroGoalLine.test.tsx`
Expected: PASS (an unpaired chart takes the unchanged single-badge path; `averageBadgeBand` with one row returns the same band as before).

- [ ] **Step 5: Commit**

```bash
git add src/charts/AverageBadge.tsx src/charts/MetricBarChart.tsx src/charts/MetricBarChart.module.css src/charts/AverageBadge.test.tsx src/charts/MetricBarChart.test.tsx
printf '%s\n' 'feat(charts): stacked practice and game averages [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 5: Nested donut rings and the three-line label

**Files:**
- Modify: `src/charts/GoalDonut.tsx`, `src/charts/MetricBarChart.module.css`
- Test: `src/charts/GoalDonut.test.tsx`

- [ ] **Step 1: Write the failing tests** (append to `GoalDonut.test.tsx`; add `import { withGameValues } from "./chartSeries";`)

```tsx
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
    expect(boxLines(draw({ goalRaw: undefined }).container)).toEqual(["No goal set"]);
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
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/charts/GoalDonut.test.tsx`
Expected: FAIL (one ring, two-line label, `gameLabel` / `gamePercent` unknown).

- [ ] **Step 3: Implement**

`src/charts/GoalDonut.tsx`, whole file:

```tsx
import clsx from "clsx";
import {
  gameSeries,
  goalAttainment,
  goalAttainmentLines,
  isPaired,
  type GoalAttainment,
  type SeriesPoint,
} from "./chartSeries";
import type { MetricChartConfig } from "./metricChartConfig";
import css from "./MetricBarChart.module.css";

export interface GoalDonutProps {
  data: SeriesPoint[];
  goalRaw?: number;
  config: MetricChartConfig;
  width: number;
  height: number;
  // The profile's game term, for a related metric's label.
  gameLabel?: string;
}

const RING_R = 52;
const RING_W = 18;
// A pair's two rings fit in about the single ring's footprint, set a little
// lower so the taller three-line label clears them.
const PAIR_OUTER_R = 50;
const PAIR_INNER_R = 37;
const PAIR_W = 10;
const BADGE_LINE_H = 18;
const BADGE_PAD_Y = 4;
const RING_BOTTOM_GAP = 3;
const BADGE_CHAR_W = 7;
const BADGE_PAD_X = 10;

interface RingProps {
  cx: number;
  cy: number;
  r: number;
  width: number;
  percent: number;
  game?: boolean;
}

// The not-met part is left unfilled: only the ring's two edges are drawn,
// and the met arc runs clockwise from 12 o'clock.
function Ring({ cx, cy, r, width, percent, game }: RingProps) {
  const circumference = 2 * Math.PI * r;
  return (
    <>
      <circle className={css.donutTrack} cx={cx} cy={cy} r={r + width / 2} />
      <circle className={css.donutTrack} cx={cx} cy={cy} r={r - width / 2} />
      {percent > 0 && (
        <circle
          className={clsx(css.donutMet, game && css.donutMetGame)}
          cx={cx}
          cy={cy}
          r={r}
          strokeWidth={width}
          strokeDasharray={`${(circumference * percent) / 100} ${circumference}`}
          transform={`rotate(-90 ${cx} ${cy})`}
        />
      )}
    </>
  );
}

const percentOf = (a: GoalAttainment) => (a.status === "ok" ? a.percent : 0);

export function GoalDonut({ data, goalRaw, config, width, height, gameLabel = "Game" }: GoalDonutProps) {
  const a = goalAttainment(data, goalRaw, config);
  const paired = isPaired(data);
  const outerR = paired ? PAIR_OUTER_R : RING_R;
  const ringW = paired ? PAIR_W : RING_W;
  const cx = width / 2;
  // The ring sits at the bottom so the label box fits above it.
  const cy = height - outerR - ringW / 2 - RING_BOTTOM_GAP;
  const lines = goalAttainmentLines(config, data, goalRaw, gameLabel);
  const boxW = Math.max(...lines.map((l) => l.length)) * BADGE_CHAR_W + BADGE_PAD_X * 2;
  const boxH = lines.length * BADGE_LINE_H + BADGE_PAD_Y * 2;
  return (
    <g aria-hidden="true">
      <Ring cx={cx} cy={cy} r={outerR} width={ringW} percent={percentOf(a)} />
      {paired && (
        <Ring
          cx={cx}
          cy={cy}
          r={PAIR_INNER_R}
          width={PAIR_W}
          percent={percentOf(goalAttainment(gameSeries(data), goalRaw, config))}
          game
        />
      )}
      <g className={clsx(css.goalBadge, css.donutLabel)}>
        <rect className={css.goalBadgeRect} x={cx - boxW / 2} y={2} width={boxW} height={boxH} rx={4} />
        {lines.map((line, i) => (
          <text
            key={line}
            className={clsx(css.goalBadgeText, paired && i === 2 && css.donutLabelGame)}
            x={cx}
            y={2 + BADGE_PAD_Y + (i + 1) * BADGE_LINE_H - 4}
            textAnchor="middle"
          >
            {line}
          </text>
        ))}
      </g>
      <text className={css.donutValue} x={cx} y={cy + 11} textAnchor="middle">
        {a.status === "ok" ? `${a.percent}%` : "—"}
      </text>
    </g>
  );
}

const MINI_SIZE = 30;
const MINI_W = 6;
const MINI_R = (MINI_SIZE - MINI_W) / 2 - 1;
const MINI_PAIR_W = 4;
const MINI_OUTER_R = MINI_SIZE / 2 - MINI_PAIR_W / 2 - 1;
const MINI_INNER_R = MINI_OUTER_R - MINI_PAIR_W - 1;

// The quick-view card's donut: the same ring, unlabelled, sized by CSS. A
// related metric passes `gamePercent` for the inner game ring.
export function MiniDonut({
  percent,
  gamePercent,
  className,
}: {
  percent: number;
  gamePercent?: number;
  className?: string;
}) {
  const c = MINI_SIZE / 2;
  const paired = gamePercent !== undefined;
  return (
    <svg viewBox={`0 0 ${MINI_SIZE} ${MINI_SIZE}`} aria-hidden="true" className={className}>
      <Ring
        cx={c}
        cy={c}
        r={paired ? MINI_OUTER_R : MINI_R}
        width={paired ? MINI_PAIR_W : MINI_W}
        percent={percent}
      />
      {gamePercent !== undefined && (
        <Ring cx={c} cy={c} r={MINI_INNER_R} width={MINI_PAIR_W} percent={gamePercent} game />
      )}
    </svg>
  );
}
```

`src/charts/MetricBarChart.module.css`: after `.donutMet` add

```css
.donutMetGame {
  stroke: var(--accent);
}
```

and after `.donutLabel .goalBadgeText` add

```css
.donutLabel .donutLabelGame {
  fill: var(--accent);
}
```

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/charts/GoalDonut.test.tsx`
Expected: PASS, existing donut tests included (an unpaired series gets the same lines, ring and classes as before).

- [ ] **Step 5: Commit**

```bash
git add src/charts/GoalDonut.tsx src/charts/MetricBarChart.module.css src/charts/GoalDonut.test.tsx
printf '%s\n' 'feat(charts): nested practice and game donut rings [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 6: Data table columns and the game term through MetricChart

**Files:**
- Modify: `src/charts/ChartDataTable.tsx`, `src/charts/MetricChart.tsx`
- Create: `src/charts/ChartDataTable.test.tsx`
- Test: `src/charts/MetricChart.test.tsx`

- [ ] **Step 1: Write the failing tests**

`src/charts/ChartDataTable.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ChartDataTable } from "./ChartDataTable";

const headers = () => screen.getAllByRole("columnheader").map((th) => th.textContent);
const cells = () => screen.getAllByRole("cell").map((td) => td.textContent);

describe("ChartDataTable", () => {
  it("keeps Date and Value columns for a plain series", () => {
    render(
      <ChartDataTable
        title="Lean Mass"
        metricId="leanMass"
        data={[{ date: "2026-05-01", value: 65 }, { date: "2026-05-02", value: null }]}
      />,
    );
    expect(headers()).toEqual(["Date", "Value"]);
    expect(cells()).toEqual(["2026-05-01", "65 kg", "2026-05-02", "—"]);
  });

  it("gives a pair Practice and game columns: a dash for not logged, 0% for didn't participate", () => {
    render(
      <ChartDataTable
        title="Availability"
        metricId="availability"
        gameLabel="Match"
        data={[
          { date: "2026-05-01", value: 100, gameValue: 0 },
          { date: "2026-05-02", value: null, gameValue: 100 },
        ]}
      />,
    );
    expect(headers()).toEqual(["Date", "Practice", "Match"]);
    expect(cells()).toEqual(["2026-05-01", "100%", "0%", "2026-05-02", "—", "100%"]);
  });
});
```

Append inside `describe("MetricChart", ...)` in `MetricChart.test.tsx`:

```tsx
  it("passes the game term to a pair's average badge and table", () => {
    render(
      <MetricChart
        type="bar"
        metricId="availability"
        data={[{ date: "2026-05-06", value: 100, gameValue: 0 }]}
        goalLine={80}
        averageLine={100}
        title="Availability"
        description="d"
        gameLabel="Meet"
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Meet" })).toBeInTheDocument();
    expect(screen.getByText("Meet Avg. 0%")).toBeInTheDocument();
    expect(screen.getByText("Practice Avg. 100%")).toBeInTheDocument();
  });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/charts/ChartDataTable.test.tsx src/charts/MetricChart.test.tsx`
Expected: FAIL (single Value column; `gameLabel` not forwarded).

- [ ] **Step 3: Implement**

`src/charts/ChartDataTable.tsx`: import `isPaired` and `SeriesPoint` alongside `formatMetricValue`:

```ts
import { formatMetricValue, isPaired, type SeriesPoint } from "./chartSeries";
```

In the props, change `data` and add the label:

```ts
  data: SeriesPoint[];
  ...
  // Heads the game column of a related metric's table.
  gameLabel?: string;
```

Destructure `gameLabel = "Game"`. After `formatCell`, add:

```ts
  const paired = isPaired(data);
  const cell = (v: number | null | undefined) =>
    v === null || v === undefined ? "—" : formatCell(v);
```

Replace the `<thead>` row and the `<tbody>` map with:

```tsx
        <thead>
          <tr>
            <th scope="col">Date</th>
            {paired ? (
              <>
                <th scope="col">Practice</th>
                <th scope="col">{gameLabel}</th>
              </>
            ) : (
              <th scope="col">Value</th>
            )}
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.date}>
              <td>{row.date}</td>
              {paired ? (
                <>
                  <td>{cell(row.value)}</td>
                  <td>{cell(row.gameValue)}</td>
                </>
              ) : (
                <td>{row.value === null ? "—" : formatCell(row.value)}</td>
              )}
            </tr>
          ))}
        </tbody>
```

`src/charts/MetricChart.tsx`: add `import type { SeriesPoint } from "./chartSeries";`. In `MetricChartProps` change `data` to `data: SeriesPoint[];` and add:

```ts
  // The profile's game term, for a related metric's game side.
  gameLabel?: string;
```

Destructure `gameLabel` and pass `gameLabel={gameLabel}` to `<GoalDonut>`, `<MetricBarChart>` and `<ChartDataTable>`.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/charts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/charts/ChartDataTable.tsx src/charts/ChartDataTable.test.tsx src/charts/MetricChart.tsx src/charts/MetricChart.test.tsx
printf '%s\n' 'feat(charts): practice and game columns in the data table [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 7: Dashboard main graph and detail page

**Files:**
- Modify: `src/components/dashboard/DashboardChartCard.tsx`, `src/charts/MetricDetail.tsx`
- Test: `src/components/dashboard/DashboardChartCard.test.tsx`, `src/charts/MetricDetail.test.tsx`

- [ ] **Step 1: Write the failing tests**

`DashboardChartCard.test.tsx`: add `import { emptyPerformanceEntry, type PerformanceEntry } from "../../types/data";` near the other type imports, then append:

```tsx
describe("related practice and game metric", () => {
  afterEach(() => setMetricOverrides({}));

  const todayWith = (metrics: PerformanceEntry["metrics"]): PerformanceEntry[] => [
    { ...emptyPerformanceEntry(isoAtDaysAgo(0)), metrics },
  ];
  const draw = (metrics: PerformanceEntry["metrics"]) =>
    render(
      <Card
        tracked={trackedOf("performance", ["peakVelocity"])}
        healthEntries={[]}
        performanceEntries={todayWith(metrics)}
        competitionEntries={[]}
      />,
    );

  it("names both series and averages with the profile's game term, and heads the table with it", () => {
    const reset = setProfile({ competitionTerm: "match" });
    try {
      const { container } = draw({ peakVelocity: 7, peakVelocityGame: 6 });
      expect(getSvgDesc(container)).toContain(
        "Practice and Match bars side by side. Practice average: 7 m/s. Match average: 6 m/s.",
      );
      expect(screen.getByRole("columnheader", { name: "Match" })).toBeInTheDocument();
    } finally {
      reset();
    }
  });

  it("describes both donut percentages in the label's words", () => {
    setMetricOverrides({ peakVelocity: { chartType: "donut", goalRaw: 6.5 } });
    const { container } = draw({ peakVelocity: 7, peakVelocityGame: 6 });
    expect(getSvgDesc(container)).toContain(
      "Goal of 6.5 m/s achieved. Practice: 100% of practices. Game: 0% of games.",
    );
  });
});
```

`MetricDetail.test.tsx`: add `emptyPerformanceEntry` and `type PerformanceEntry` to the `../types/data` import (make `emptyPerformanceEntry` a value import) and `import { isoAtDaysAgo } from "../utils/dates";`, then append:

```tsx
describe("MetricDetail - practice and game", () => {
  const perfData = dataMock.performance as { status: string; entries: PerformanceEntry[] };
  afterEach(() => {
    perfData.entries = [];
    setMetricOverrides({});
  });
  beforeEach(() => {
    perfData.entries = [
      { ...emptyPerformanceEntry(isoAtDaysAgo(0)), metrics: { peakVelocity: 7, peakVelocityGame: 6 } },
    ];
  });

  it("names both series and averages", () => {
    renderAt("/performance/peakVelocity", "performance");
    expect(document.querySelector("svg desc")!.textContent).toContain(
      "Practice and Game bars side by side. Practice average: 7 m/s. Game average: 6 m/s.",
    );
  });

  it("describes both donut percentages", () => {
    setMetricOverrides({ peakVelocity: { chartType: "donut", goalRaw: 6.5 } });
    renderAt("/performance/peakVelocity", "performance");
    expect(document.querySelector("svg desc")!.textContent).toContain(
      "Practice: 100% of practices. Game: 0% of games.",
    );
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/components/dashboard/DashboardChartCard.test.tsx src/charts/MetricDetail.test.tsx`
Expected: FAIL (descriptions still say "Recent average"; the donut text is the single-percentage form).

- [ ] **Step 3: Implement**

`src/components/dashboard/DashboardChartCard.tsx`:

- Add `import { getCompTermLabel } from "../../data/competitionTerms";` and add `describePairedAverages, isPaired` to the `../../charts/chartSeries` import.
- After `profileKey`, add `const gameLabel = getCompTermLabel(profile?.competitionTerm ?? "");`.
- Replace the description block with:

```ts
  // Compose the chart description for SR users — includes goal and
  // average context that the visual chart conveys.
  const description = loading
    ? `${metric.name} chart is loading.`
    : chartKind === "donut"
    ? [
        `${metric.name} ${rangeDescriptionPhrase(range)}.`,
        describeGoalAttainment(config, series, goalLine, gameLabel),
        `Trend: ${trend.summary}.`,
      ].join(" ")
    : [
        `${metric.name} ${rangeDescriptionPhrase(range)}.`,
        goalLine !== undefined
          ? `Goal: ${formatMetricValue(metric.id, goalLine)}.`
          : null,
        describeHeroGoal(metric.id),
        isPaired(series)
          ? describePairedAverages(metric.id, series, gameLabel)
          : average !== undefined
            ? `Recent average: ${formatMetricValue(metric.id, average)}.`
            : null,
        `Trend: ${trend.summary}.`,
      ]
        .filter(Boolean)
        .join(" ");
```

- Add `gameLabel={gameLabel}` to the `<MetricChart>` props.

`src/charts/MetricDetail.tsx`:

- Change the competition-terms import to `import { getCompTermLabel, getCompTermPlural } from "../data/competitionTerms";` and add `describePairedAverages, isPaired, type SeriesPoint` to the `./chartSeries` import.
- After `profileKey`, add `const gameLabel = getCompTermLabel(profile?.competitionTerm ?? "");`.
- Replace the description with:

```ts
  const description = dataLoading
    ? `${metric.name} chart is loading.`
    : config.chartType === "donut"
    ? `${metric.name} ${rangeDescriptionPhrase(range)}. ${describeGoalAttainment(config, series, goalLine, gameLabel)}`
    : composeDescription(metric, range, goalLine, average, series, gameLabel);
```

- Add `gameLabel={gameLabel}` to `<MetricChart>`.
- Replace `composeDescription` with:

```ts
function composeDescription(
  metric: MetricDefinition,
  range: TimeRangeKey,
  goalLine: number | undefined,
  average: number | undefined,
  series: SeriesPoint[],
  gameLabel: string,
): string {
  return [
    `${metric.name} ${rangeDescriptionPhrase(range)}.`,
    goalLine !== undefined
      ? `Goal: ${formatMetricValue(metric.id, goalLine)}.`
      : null,
    describeHeroGoal(metric.id),
    isPaired(series)
      ? describePairedAverages(metric.id, series, gameLabel)
      : average !== undefined
        ? `Recent average: ${formatMetricValue(metric.id, average)}.`
        : null,
  ]
    .filter(Boolean)
    .join(" ");
}
```

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/components/dashboard/DashboardChartCard.test.tsx src/charts/MetricDetail.test.tsx`
Expected: PASS, existing tests included.

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard/DashboardChartCard.tsx src/charts/MetricDetail.tsx src/components/dashboard/DashboardChartCard.test.tsx src/charts/MetricDetail.test.tsx
printf '%s\n' 'feat(dashboard): describe practice and game on the main graph and detail [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 8: Quick-view cards

**Files:**
- Modify: `src/components/dashboard/QuickViewsGrid.tsx`, `src/components/dashboard/QuickViewsGrid.module.css`, `src/components/dashboard/Dashboard.tsx`
- Test: `src/components/dashboard/QuickViewsGrid.test.tsx`

- [ ] **Step 1: Write the failing tests** (append to `QuickViewsGrid.test.tsx`; add `import { withGameValues } from "../../charts/chartSeries";`, `import { emptyPerformanceEntry } from "../../types/data";` and `import { isoAtDaysAgo } from "../../utils/dates";`)

```tsx
describe("QuickViewsGrid, practice and game", () => {
  afterEach(() => setMetricOverrides({}));

  // Practice averages 80 over five days; game averages 50 over two.
  const paired = (patch: Partial<QuickViewItem> = {}) =>
    item({
      id: "availability",
      name: "Availability",
      series: withGameValues(
        series(100, 100, 0, 100, null, null, 100),
        series(0, 100, null, null, null, null, null),
      ),
      loggedValues: [],
      gameLoggedValues: [],
      goalRaw: 80,
      ...patch,
    });

  it("shows practice then game values and draws paired bars", () => {
    const { container } = render(<QuickViewsGrid items={[paired()]} />);
    expect(screen.getByText("80% · G 50%")).toBeInTheDocument();
    expect(container.querySelectorAll('rect[class*="barGame"]')).toHaveLength(2);
  });

  it("marks the game value with the game term's initial", () => {
    render(<QuickViewsGrid items={[paired()]} gameLabel="Match" />);
    expect(screen.getByText("80% · M 50%")).toBeInTheDocument();
  });

  it("shows a dash for a side with no readings", () => {
    render(<QuickViewsGrid items={[paired({ series: withGameValues(series(100, 100, 0, 100, null, null, 100), series(null)) })]} />);
    expect(screen.getByText("80% · G —")).toBeInTheDocument();
  });

  it("follows practice for the trend and summarises both sides", () => {
    render(<QuickViewsGrid items={[paired()]} gameLabel="Match" />);
    expect(screen.getByText(/▲ \d+%/)).toBeInTheDocument();
    expect(
      screen.getByText(/^Availability: practice average 80%, Match average 50%, up \d+% over the last 7 days, improving$/),
    ).toBeInTheDocument();
  });

  it("shows both goal percentages and nested rings for a donut metric", () => {
    setMetricOverrides({ availability: { chartType: "donut" } });
    const { container } = render(
      <QuickViewsGrid
        items={[
          paired({
            loggedValues: [{ value: 100 }, { value: 0 }, { value: 100 }, { value: 100 }],
            gameLoggedValues: [{ value: 100 }, { value: 0 }],
          }),
        ]}
      />,
    );
    expect(screen.getByText("75% · G 50%")).toBeInTheDocument();
    expect(container.querySelectorAll('circle[class*="donutMetGame"]')).toHaveLength(1);
    expect(screen.getByText(/^Availability: goal met on 75% of practices, 50% of games, /)).toBeInTheDocument();
  });

  it("builds a related metric's item with both sides and leaves others alone", () => {
    const daily = resolveSchedule({ period: "daily" });
    const tracked = (id: string): TrackedMetric => ({
      id, name: id, type: "performance", section: sectionFor(daily), schedule: daily,
    });
    const items = buildQuickViewItems(
      [tracked("peakVelocity"), tracked("verticalJump")],
      {
        healthEntries: [],
        competitionEntries: [],
        performanceEntries: [
          { ...emptyPerformanceEntry(isoAtDaysAgo(0)), metrics: { peakVelocity: 7, peakVelocityGame: 6, verticalJump: 20 } },
        ],
      },
      DEFAULT_PROFILE_KEY,
    );
    expect(items[0].series[6]).toEqual({ date: isoAtDaysAgo(0), value: 7, gameValue: 6 });
    expect(items[0].gameLoggedValues?.[6].value).toBe(6);
    expect(items[1].series[6]).toEqual({ date: isoAtDaysAgo(0), value: 20 });
    expect(items[1].gameLoggedValues).toBeUndefined();
  });

  it("gives a related metric a game series in demo mode", () => {
    const daily = resolveSchedule({ period: "daily" });
    const [peak] = buildQuickViewItems(
      [{ id: "peakVelocity", name: "Peak", type: "performance", section: sectionFor(daily), schedule: daily }],
      { healthEntries: [], competitionEntries: [], performanceEntries: [] },
      DEFAULT_PROFILE_KEY,
      { demoMode: true },
    );
    expect(peak.series.every((d) => d.gameValue !== undefined)).toBe(true);
    expect(peak.gameLoggedValues).toHaveLength(7);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/components/dashboard/QuickViewsGrid.test.tsx`
Expected: FAIL (`gameLoggedValues` / `gameLabel` unknown; single value text; no game series built).

- [ ] **Step 3: Implement**

`src/components/dashboard/QuickViewsGrid.tsx`, whole file:

```tsx
import { Link } from "react-router-dom";
import clsx from "clsx";
import CustomMetricIcon from "@/icons/custom-metric.svg?react";
import { MiniDonut } from "../../charts/GoalDonut";
import { MetricSparkline } from "../../charts/MetricSparkline";
import {
  buildPeriodSeries,
  computeAverage,
  formatMetricValue,
  gameSeries,
  goalAttainment,
  isPaired,
  lookupGoalLine,
  periodWindowValues,
  withGameValues,
  type BuildSeriesArgs,
  type SeriesPoint,
} from "../../charts/chartSeries";
import { getMetricChartConfig } from "../../charts/metricChartConfig";
import { generateDemoSeries } from "../../charts/useChartSeries";
import { getCompTermPlural } from "../../data/competitionTerms";
import { gameMetricId, isRelatedMetric } from "../../metrics/metricAccessor";
import type { MetricDefinition } from "../../metrics/types";
import type { SchedulePeriod } from "../../types/metricSchedule";
import type { TrackedMetric } from "../logs/useTrackedMetrics";
import { TrendPill, describeTrend } from "./TrendPill";
import common from "../common.module.css";
import css from "./QuickViewsGrid.module.css";

export interface QuickViewItem {
  id: string;
  name: string;
  Icon?: MetricDefinition["Icon"];
  period: SchedulePeriod;
  series: SeriesPoint[];
  // Each value logged in the same window, for the donut's goal count.
  loggedValues: Array<{ value: number | null }>;
  // A related metric's game values in the same window; absent otherwise.
  gameLoggedValues?: Array<{ value: number | null }>;
  goalRaw?: number;
}

// What each bar spans, since a card's scale can differ from its neighbors'
// and the main chart's. An as-needed card spans one year in all.
const SCALE_LABEL: Record<SchedulePeriod, string> = {
  daily: "Days",
  weekly: "Weeks",
  monthly: "Months",
  yearly: "Years",
  irregular: "Year",
};

const SPAN_PHRASE: Record<SchedulePeriod, string> = {
  daily: "over the last 7 days",
  weekly: "over the last 7 weeks",
  monthly: "over the last 7 months",
  yearly: "over the last 7 years",
  irregular: "over the last year",
};

export function buildQuickViewItems(
  metrics: TrackedMetric[],
  entries: Omit<BuildSeriesArgs, "type" | "metricId" | "rangeDays">,
  profileKey: string,
  { demoMode = false }: { demoMode?: boolean } = {},
): QuickViewItem[] {
  return metrics.map((m) => {
    const period = m.schedule?.period ?? "irregular";
    const args = { ...entries, type: m.type, metricId: m.id, period };
    const related = isRelatedMetric(m.id);
    const gameArgs = { ...args, metricId: gameMetricId(m.id) };
    const practice = buildPeriodSeries(args);
    const real = related ? withGameValues(practice, buildPeriodSeries(gameArgs)) : practice;
    const series = demoMode ? demoSeries(m.id, real) : real;
    return {
      id: m.id,
      name: m.name,
      Icon: m.builtInDef?.Icon,
      period,
      series,
      loggedValues: demoMode ? series : periodWindowValues(args),
      gameLoggedValues: related ? (demoMode ? gameSeries(series) : periodWindowValues(gameArgs)) : undefined,
      goalRaw: lookupGoalLine(m.id, profileKey),
    };
  });
}

// Demo values in the real series' period slots.
function demoSeries(metricId: string, real: SeriesPoint[]): SeriesPoint[] {
  const inSlots = (demo: SeriesPoint[]) => real.map((slot, i) => ({ date: slot.date, value: demo[i].value }));
  const practice = inSlots(generateDemoSeries(metricId, real.length));
  if (!isPaired(real)) return practice;
  return withGameValues(practice, inSlots(generateDemoSeries(metricId, real.length, gameMetricId(metricId))));
}

function QuickViewCard({ item, gameLabel }: { item: QuickViewItem; gameLabel: string }) {
  const config = getMetricChartConfig(item.id);
  const paired = item.gameLoggedValues !== undefined;
  const hasData = item.series.some((d) => d.value !== null);
  const average = hasData ? computeAverage(item.series) : undefined;
  const gameAverage = paired ? computeAverage(gameSeries(item.series)) : undefined;
  const isDonut = config.chartType === "donut";
  const percentOf = (values: Array<{ value: number | null }>) => {
    const a = goalAttainment(values, item.goalRaw, config);
    return a.status === "ok" ? a.percent : undefined;
  };
  const percent = isDonut ? percentOf(item.loggedValues) : undefined;
  const gamePercent = isDonut && item.gameLoggedValues ? percentOf(item.gameLoggedValues) : undefined;
  const show = (v: number | undefined) =>
    v === undefined ? "—" : isDonut ? `${v}%` : formatMetricValue(item.id, v);
  const practiceText = show(isDonut ? percent : average);
  // Practice first; the game side is marked by the game term's initial.
  const value = paired
    ? `${practiceText} · ${gameLabel.charAt(0)} ${show(isDonut ? gamePercent : gameAverage)}`
    : practiceText;
  const trend = describeTrend(item.series, config, SPAN_PHRASE[item.period]);
  const pairedParts = isDonut
    ? [
        percent !== undefined && `goal met on ${percent}% of practices`,
        gamePercent !== undefined && `${gamePercent}% of ${getCompTermPlural(gameLabel)}`,
      ]
    : [
        average !== undefined && `practice average ${practiceText}`,
        gameAverage !== undefined && `${gameLabel} average ${show(gameAverage)}`,
      ];
  const summary = paired
    ? `${item.name}: ${[...pairedParts.filter(Boolean), trend.summary].join(", ")}`
    : isDonut
      ? `${item.name}: ${percent === undefined ? "" : `goal met on ${percent}% of days, `}${trend.summary}`
      : `${item.name}: ${average === undefined ? "" : `average ${value}, `}${trend.summary}`;
  const Icon = item.Icon ?? CustomMetricIcon;

  return (
    <Link to={`/log?metric=${encodeURIComponent(item.id)}`} className={css.qvCard}>
      <span className={common.visuallyHidden}>
        {summary}
      </span>
      <span className={common.visuallyHidden}>, log data</span>
      <span className={css.qvTop} aria-hidden="true">
        <span className={css.qvIc}>
          <Icon />
        </span>
        <span className={css.qvName}>{item.name}</span>
      </span>
      {isDonut ? (
        <span className={clsx(css.qvDonutRow, paired && css.qvDonutRowPaired)}>
          <span className={css.qvVal} aria-hidden="true">{value}</span>
          <MiniDonut
            percent={percent ?? 0}
            gamePercent={paired ? (gamePercent ?? 0) : undefined}
            className={css.qvRing}
          />
        </span>
      ) : (
        <>
          <span className={css.qvVal} aria-hidden="true">{value}</span>
          <span className={css.qvSparkWrap}>
            <MetricSparkline metricId={item.id} data={item.series} goalRaw={item.goalRaw} width={150} height={30} stretch />
          </span>
        </>
      )}
      <span className={css.qvFoot} aria-hidden="true">
        <span className={css.qvCad}>{SCALE_LABEL[item.period]}</span>
        <TrendPill trend={trend} />
      </span>
    </Link>
  );
}

// One card per tracked metric (prototype "Quick Views"), each linking to its
// field on the log page. `gameLabel` is the profile's game term.
export function QuickViewsGrid({ items, gameLabel = "Game" }: { items: QuickViewItem[]; gameLabel?: string }) {
  return (
    <div className={css.qvGrid}>
      {items.length === 0 ? (
        <p className={css.qvEmpty}>Track metrics to see their trends here.</p>
      ) : (
        items.map((item) => <QuickViewCard key={item.id} item={item} gameLabel={gameLabel} />)
      )}
    </div>
  );
}
```

Check against the existing tests: an unpaired card's `value`, `summary` and markup are unchanged (`clsx(css.qvDonutRow, false)` is the same class string; `MiniDonut` gets `gamePercent={undefined}`).

`src/components/dashboard/QuickViewsGrid.module.css`, after `.qvDonutRow`:

```css
/* A pair's value text is longer, so it takes the width it needs. */
.qvDonutRowPaired {
  grid-template-columns: auto 1fr;
  column-gap: 8px;
}
```

`src/components/dashboard/Dashboard.tsx`: add `import { getCompTermLabel } from "../../data/competitionTerms";` and change the grid to

```tsx
          <QuickViewsGrid
            items={quickViewItems}
            gameLabel={getCompTermLabel(profile?.competitionTerm ?? "")}
          />
```

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/components/dashboard`
Expected: PASS, existing quick-view and dashboard tests included.

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard/QuickViewsGrid.tsx src/components/dashboard/QuickViewsGrid.module.css src/components/dashboard/Dashboard.tsx src/components/dashboard/QuickViewsGrid.test.tsx
printf '%s\n' 'feat(dashboard): practice and game on quick-view cards [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 9: Edit-sheet preview

**Files:**
- Modify: `src/components/tracking/MetricChartPreview.tsx`, `src/components/tracking/MetricOverrideForm.tsx`
- Test: `src/components/tracking/MetricChartPreview.test.tsx`

- [ ] **Step 1: Write the failing tests** (append inside `describe("MetricChartPreview", ...)`)

```tsx
  it("draws a related metric's sample data as a practice and game pair", () => {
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
      /^Sample data\. Goal 80%, practice average \d+%, Match average \d+%, y-axis from 0% to 100%\.$/,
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
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/components/tracking/MetricChartPreview.test.tsx`
Expected: FAIL (no game bars; `gameLabel` unknown).

- [ ] **Step 3: Implement**

`src/components/tracking/MetricChartPreview.tsx`:

- Change the chart-series import to:

```ts
import {
  computeAverage,
  describeGoalAttainment,
  gameSeries,
  isPaired,
  withGameValues,
  type SeriesPoint,
} from "../../charts/chartSeries";
import { gameMetricId, isRelatedMetric } from "../../metrics/metricAccessor";
```

- Add to the props interface:

```ts
  // The profile's game term, for a related metric's game side.
  gameLabel?: string;
```

and destructure `gameLabel = "Game"`.

- Replace the series and average lines with:

```ts
  const days = TIME_RANGE_DAYS[range];
  const practice = generatePreviewSeries(random, days, metricId);
  const series: SeriesPoint[] = isRelatedMetric(metricId)
    ? withGameValues(practice, generatePreviewSeries(random, days, gameMetricId(metricId)))
    : practice;
  const paired = isPaired(series);
  const average = computeAverage(series);
  const gameAverage = paired ? computeAverage(gameSeries(series)) : undefined;
```

- After `shownAverage`, add the game side rounded the same way:

```ts
  const shownGameAverage =
    gameAverage === undefined || config.timeLayout
      ? gameAverage
      : Number(gameAverage.toFixed(config.avgDecimals ?? 1));
```

- In the donut branch pass the label: `describeGoalAttainment(config, series, goal, gameLabel)`.
- In the bar branch, replace the average part with two parts:

```ts
      shownAverage !== undefined
        ? `${paired ? "practice average" : "average"} ${withUnit(shownAverage)}`
        : null,
      shownGameAverage !== undefined ? `${gameLabel} average ${withUnit(shownGameAverage)}` : null,
```

- Pass `gameLabel={gameLabel}` to `<MetricChart>`.

`src/components/tracking/MetricOverrideForm.tsx`: change the competition-terms import to `import { getCompTermLabel, getCompTermPlural } from "../../data/competitionTerms";` and add to `<MetricChartPreview>`:

```tsx
          gameLabel={getCompTermLabel(profile?.competitionTerm ?? "")}
```

(Custom metrics can't be related, so `CustomMetricForm` needs nothing.)

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/components/tracking`
Expected: PASS, existing preview and form tests included.

- [ ] **Step 5: Commit**

```bash
git add src/components/tracking/MetricChartPreview.tsx src/components/tracking/MetricOverrideForm.tsx src/components/tracking/MetricChartPreview.test.tsx
printf '%s\n' 'feat(tracking): practice and game in the edit-sheet preview [DGT-110]' '' 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' > /tmp/dgt110-commit.txt
git commit -F /tmp/dgt110-commit.txt
```

---

### Task 10: Verify and hand off for a look

- [ ] **Step 1: Full checks**

Run: `npm run build`
Expected: type check and build pass.

Run: `npx vitest run`
Expected: only the 23 known auth failures (`ProtectedRoute`, `VerificationBanner`, `returningUser`), which fail on this machine regardless.

- [ ] **Step 2: Self-review**

Run the `code-self-review` skill over `git diff origin/main...HEAD` and apply its MUST items. Check in particular that no plan document is in the diff and that no comment cites a ticket.

- [ ] **Step 3: Localhost**

The dev server is already running at http://localhost:5173 against staging. Confirm it shows 0 compile errors (restart `npm run dev:staging` if the bundle looks stale). Then hand the user this list. Pixel values in the plan are starting points to tune by eye:

- Track Availability and one GPS metric. Log a few days with both sides, some practice-only, some game-only, and an Availability "didn't participate".
- Dashboard main graph, bars: practice left / game right in each slot; empty halves where a side isn't logged; the 2px stub for didn't participate; game colors (`--accent` met, `--game-below-goal` not met) next to the greens; the 1px gap between halves.
- Average badges: "<Game> Avg." over "Practice Avg." at the right; how much of the last bars they cover; the accent outline on the game badge; a hero goal's label still clear of the stack.
- Switch to the donut: ring widths and the gap between rings; centre % legibility inside the inner ring; the three-line label clearing the outer ring; game line in accent; "No entries" with one side empty.
- Quick-view cards with each related metric as a card (pick another metric for the main graph): paired sparkline bars; "92% · G 75%" fits without wrapping (try a GPS metric, whose unit makes the text longest, and a long game term like Tournament); donut card's nested mini rings; cards stay the same height.
- Change the profile's competition term (e.g. Match): badges, donut label, table header and card initial follow.
- Detail page for each related metric; "Show data" table has Practice and <Game> columns.
- Edit sheet (Tracking setup, edit Availability): the preview shows pairs for bars and donut.
- An unrelated metric (Lean Mass) looks exactly as before everywhere.
- Demo mode (`?demo`): related metrics show a game series. Availability's demo generator always returns 100, so its demo bars are all "met".

Do not push until the user OKs it.

---

## Self-review against the spec

- Paired series aligned by date, period bucketing per side: Tasks 1, 2, 8 (`withGameValues` over two calls to the same builder).
- Unrelated metric unchanged: every component keeps its old branch when `isPaired` is false; existing tests run untouched in each task.
- Bars: half-width pairs, empty slot, 0 stub, practice greens, game accent / muted accent, one goal line (Tasks 3, 4). Hero line stays a single line (no change; it avoids the stack band).
- Averages: stacked, game on top, no badge for an empty side (Task 4).
- Donut: nested thinner rings, practice outer green, game inner accent, three-line label, "No entries" per side, centre practice % or "—", "No goal set" (Task 5).
- Quick-view: paired sparkline or nested mini donut, "92% · G 75%" with "—", trend follows practice, same height (Task 8).
- Screen readers: descriptions name both series, both averages and both donut percentages in the label's words (Tasks 1, 7, 9); table Practice / <Game> columns, "—" and "0%" (Task 6).
- Everywhere else: bars/donut toggle and ranges untouched; detail page (Task 7); edit-sheet preview (Task 9); sparkline, `MetricBarChart`, `AverageBadge`, `GoalDonut`, `MiniDonut` take the game side optionally (Tasks 3 to 5).
- Demo mode: game series for related metrics (Tasks 2, 8).

Decisions the spec left open, made here:
- The badge stack is centred between the two averages, not pinned to either one.
- Today's ghost is drawn only when neither side is logged today.
- The quick-view game marker is the game term's initial ("G" for Game, "M" for Match).
- The log page's per-metric sparkline (`useHealthSummaries` / `MetricInputRow`) stays practice-only; the spec lists only the quick-view sparkline.
