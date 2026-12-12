# Summary Donut Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let athletes switch any metric's graph between daily bars and a goal-attainment donut, saved per metric and followed on every graph of that metric.

**Architecture:** `MetricChartConfig.chartType` gains `"donut"`; the user's choice rides the existing per-metric overlays (MetricOverride for built-ins, CustomMetricDef for customs), so every chart that already reads `getMetricChartConfig` follows it. A shared `goalAttainment` helper feeds a new `GoalDonut` (main graph, detail, preview) and `GoalBar` (quick-view cards). The dashboard gets a bars/donut toggle and a four-range picker; both edit sheets get a Graph radio group.

**Tech Stack:** React 19 + TypeScript, Vite 7, CSS Modules (`clsx` for class lists), Vitest + Testing Library (jsdom, globals off), Firestore.

**Spec:** `docs/superpowers/specs/2026-12-11-dgt-109-summary-donut-design.md`

---

## Conventions

- Branch: `DGT-109-summary-data-visualization` (already checked out).
- Run a single test file: `npx vitest run <path>`. Type-check and build: `npm run build`.
- Commit subjects use Conventional Commits with the key in brackets, e.g. `feat(charts): goal donut [DGT-109]`, and end with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Write multi-line messages to a file and use `git commit -F <file>`; heredocs fail in this environment.
- Comments: only what the code can't say (a why, a constraint). No ticket numbers in comments or test names.
- Use `clsx` for conditional class names. No em dashes in user-facing text.
- 23 auth tests (`ProtectedRoute`, `VerificationBanner`, `returningUser`) fail on this machine on `main` too. Ignore them; everything else must pass.

## File map

| File | Change |
|---|---|
| `src/charts/metricChartConfig.ts` | `ChartKind`, `parseChartKind`, `meetsGoal`; `chartType` adds `"donut"`; `scaleKind`; overlay field; custom conversion |
| `src/charts/Bars.tsx` | use shared `meetsGoal` |
| `src/charts/chartSeries.ts` | `formatConfigValue`, `goalAttainment`, `describeGoalAttainment` |
| `src/charts/GoalDonut.tsx` (new) | `GoalDonut` and `GoalBar` |
| `src/charts/MetricChart.tsx` | draw `GoalDonut` for `"donut"` |
| `src/charts/MetricBarChart.module.css`, `src/index.css` | donut and bar styles, track token |
| `src/types/metricOverrides.ts`, `src/contexts/MetricOverridesContext.tsx` | store built-in choice |
| `src/types/customMetrics.ts`, `src/contexts/CustomMetricsContext.tsx` | store custom choice |
| `src/charts/timeRanges.ts`, `src/components/dashboard/TimeRangePicker.tsx` | four ranges |
| `src/icons/chart-bars.svg`, `src/icons/chart-donut.svg` (new) | toggle icons |
| `src/components/dashboard/ChartTypeToggle.tsx` + `.module.css` (new) | bars/donut toggle |
| `src/components/dashboard/DashboardChartCard.tsx` + `.module.css` | toggle, save, donut description |
| `src/charts/MetricDetail.tsx` | donut description |
| `src/components/dashboard/QuickViewsGrid.tsx` + `.module.css` | percentage and goal bar |
| `src/components/tracking/ChartTypeField.tsx` (new) | Graph radio group |
| `src/components/tracking/MetricOverrideForm.tsx`, `CustomMetricForm.tsx`, `MetricChartPreview.tsx` | Graph field, save, preview |

---

### Task 1: Chart kind, scale kind and the shared goal rule on the config

**Files:**
- Modify: `src/charts/metricChartConfig.ts`
- Modify: `src/charts/Bars.tsx:31-34`
- Test: `src/charts/metricChartConfig.test.ts`

- [ ] **Step 1: Write the failing tests** (append to `metricChartConfig.test.ts`; add `parseChartKind, meetsGoal` to its existing import from `./metricChartConfig`)

```ts
describe("parseChartKind", () => {
  it("accepts bar and donut and rejects anything else", () => {
    expect(parseChartKind("bar")).toBe("bar");
    expect(parseChartKind("donut")).toBe("donut");
    expect(parseChartKind("line")).toBeUndefined();
    expect(parseChartKind(3)).toBeUndefined();
  });
});

describe("meetsGoal", () => {
  it("meets at or above the goal by default", () => {
    expect(meetsGoal(5, 5, {})).toBe(true);
    expect(meetsGoal(4, 5, {})).toBe(false);
  });
  it("meets at or below the goal when lower is better", () => {
    expect(meetsGoal(4.3, 4.5, { lowerIsBetter: true })).toBe(true);
    expect(meetsGoal(4.6, 4.5, { lowerIsBetter: true })).toBe(false);
  });
});

describe("chart kind and scale kind", () => {
  const base = {
    id: "c_1", ownerId: "u", name: "X", metricType: "health" as const,
    referenceUrl: "", createdAt: 0, updatedAt: 0,
  };
  it("carries a custom metric's chart type, defaulting to bar", () => {
    const numeric = { ...base, primitive: "numeric" as const, inputType: "numeric" as const, goalRaw: 5, yTopRaw: 10, yBottomRaw: 0 };
    expect(customDefToChartConfig(numeric).chartType).toBe("bar");
    expect(customDefToChartConfig({ ...numeric, chartType: "donut" }).chartType).toBe("donut");
    expect(customDefToChartConfig(numeric).scaleKind).toBeUndefined();
  });
  it("marks Y/N and other scale customs", () => {
    const yn = { ...base, primitive: "ordinal" as const, inputType: "radio" as const,
      levels: [{ label: "No", value: 0 }, { label: "Yes", value: 1 }] };
    const scale = { ...yn, levels: [{ label: "Low", value: 1 }, { label: "Mid", value: 2 }, { label: "High", value: 3 }] };
    expect(customDefToChartConfig(yn).scaleKind).toBe("yesNo");
    expect(customDefToChartConfig(scale).scaleKind).toBe("scale");
  });
  it("marks the built-in scales", () => {
    expect(getMetricChartConfig("mood").scaleKind).toBe("scale");
    expect(getMetricChartConfig("hydration").scaleKind).toBe("scale");
    expect(getMetricChartConfig("winningPercentage").scaleKind).toBe("yesNo");
    expect(getMetricChartConfig("leanMass").scaleKind).toBeUndefined();
  });
  it("lets an override switch a built-in to donut", () => {
    setMetricOverrides({ leanMass: { chartType: "donut" } });
    expect(getMetricChartConfig("leanMass").chartType).toBe("donut");
    setMetricOverrides({});
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/charts/metricChartConfig.test.ts`
Expected: FAIL (`parseChartKind` / `meetsGoal` not exported; `chartType` not on `CustomMetricDef`, so tsc-in-vitest type errors are fine at this stage).

- [ ] **Step 3: Implement**

In `src/charts/metricChartConfig.ts`:

```ts
// The graph types a user can pick for a metric.
export type ChartKind = "bar" | "donut";

export function parseChartKind(raw: unknown): ChartKind | undefined {
  return raw === "bar" || raw === "donut" ? raw : undefined;
}

export function meetsGoal(
  value: number,
  goalRaw: number,
  config: Pick<MetricChartConfig, "lowerIsBetter">,
): boolean {
  return config.lowerIsBetter ? value <= goalRaw : value >= goalRaw;
}
```

In `MetricChartConfig`: change `chartType: "bar" | "line";` to `chartType: "bar" | "line" | "donut";` and add after `lowerIsBetter`:

```ts
  // Absent for numeric metrics. The donut colors scales with the goal
  // color, and treats Yes (1) as a Y/N metric's goal when none is stored.
  scaleKind?: "scale" | "yesNo";
```

Add `"chartType"` to the `Pick` in `MetricOverrideFields`, then narrow it so an override can only hold a user choice:

```ts
export type MetricOverrideFields = Partial<
  Pick<MetricChartConfig, "goalRaw" | "yTopRaw" | "yBottomRaw" | "heroName" | "heroGoalRaw">
> & { chartType?: ChartKind };
```

Add `scaleKind: "scale",` to the `HYDRATION`, `MOOD`, `PERCEIVED_EXERTION` and `PERCEIVED_FATIGUE` constants and `scaleKind: "yesNo",` to `WINNING_PERCENTAGE`.

In `customDefToChartConfig` (import `isYesNoLevels` from `../metrics/yesNo`):

```ts
  const scaleKind =
    def.primitive === "numeric"
      ? undefined
      : isYesNoLevels(def.levels)
        ? "yesNo"
        : "scale";
```

and in the returned object replace `chartType: "bar",` with `chartType: def.chartType ?? "bar",` and add `scaleKind,`.

In `src/types/customMetrics.ts`, add to `CustomMetricDef` after `heroGoalRaw`:

```ts
  // The graph the athlete picked; absent means bars.
  chartType?: ChartKind;
```

(import type `ChartKind` from `../charts/metricChartConfig`).

In `src/charts/Bars.tsx` replace the local `meetsGoal` with the shared one (keep "no goal means met"):

```ts
import { meetsGoal, type MetricChartConfig } from "./metricChartConfig";
...
const met = (v: number) => goalRaw === undefined || meetsGoal(v, goalRaw, config);
```

and use `met(d.value)` where `meetsGoal(d.value)` was.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/charts/metricChartConfig.test.ts src/charts/Bars.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```
feat(charts): chart kind, scale kind and a shared goal rule [DGT-109]
```

---

### Task 2: Goal attainment helpers

**Files:**
- Modify: `src/charts/chartSeries.ts`
- Test: `src/charts/chartSeries.test.ts`

- [ ] **Step 1: Write the failing tests** (append; add `goalAttainment, describeGoalAttainment, formatConfigValue` to the import from `./chartSeries`)

```ts
const day = (value: number | null, i: number) => ({ date: `2026-01-0${i + 1}`, value });
const days = (...v: Array<number | null>) => v.map(day);

describe("goalAttainment", () => {
  it("counts logged days only and rounds to a whole percent", () => {
    expect(goalAttainment(days(5, 6, null, 2, 7, null), 5, {})).toEqual({
      status: "ok", goalRaw: 5, met: 3, total: 4, percent: 75,
    });
  });
  it("respects lower-is-better", () => {
    expect(goalAttainment(days(4.3, 4.6, 4.5), 4.5, { lowerIsBetter: true })).toMatchObject({ met: 2, total: 3, percent: 67 });
  });
  it("counts a blank day as 0 when the metric does", () => {
    expect(goalAttainment(days(100, null), 80, { nullsCountAsZero: true })).toMatchObject({ met: 1, total: 2, percent: 50 });
  });
  it("takes Yes as the goal for a Y/N metric with none stored", () => {
    expect(goalAttainment(days(1, 0, 1, 1), undefined, { scaleKind: "yesNo" })).toMatchObject({ goalRaw: 1, percent: 75 });
  });
  it("reports no goal and no entries", () => {
    expect(goalAttainment(days(5), undefined, {})).toEqual({ status: "noGoal" });
    expect(goalAttainment(days(null, null), 5, {})).toEqual({ status: "noEntries", goalRaw: 5 });
  });
});

describe("describeGoalAttainment", () => {
  const config = { formatValue: (v: number) => `${v}`, unit: "kg", avgDecimals: 1 };
  it("states the goal and the percentage", () => {
    expect(describeGoalAttainment(config, days(70, 60), 65)).toBe("Goal 65 kg achieved on 50% of logged days.");
  });
  it("states the empty cases", () => {
    expect(describeGoalAttainment(config, days(70), undefined)).toBe("No goal set.");
    expect(describeGoalAttainment(config, days(null), 65)).toBe("No entries.");
  });
});

describe("formatConfigValue", () => {
  it("rounds, formats and appends the unit", () => {
    expect(formatConfigValue({ formatValue: (v) => `${v}`, unit: "kg", avgDecimals: 1 }, 65.04)).toBe("65 kg");
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/charts/chartSeries.test.ts`
Expected: FAIL (functions not exported)

- [ ] **Step 3: Implement** in `src/charts/chartSeries.ts` (import `meetsGoal` and the `MetricChartConfig` type from `./metricChartConfig`)

Refactor `formatMetricValue` onto a config-based formatter so the preview (whose metric id isn't registered) can share it:

```ts
type FormatConfig = Pick<MetricChartConfig, "formatValue" | "unit" | "timeLayout" | "avgDecimals">;

export function formatConfigValue(config: FormatConfig, raw: number): string {
  if (config.timeLayout) return config.formatValue(raw);
  const rounded = Number(raw.toFixed(config.avgDecimals ?? 1));
  const formatted = config.formatValue(rounded);
  return config.unit ? `${formatted} ${config.unit}` : formatted;
}

export function formatMetricValue(metricId: string, raw: number): string {
  return formatConfigValue(getMetricChartConfig(metricId), raw);
}

export type GoalAttainment =
  | { status: "noGoal" }
  | { status: "noEntries"; goalRaw: number }
  | { status: "ok"; goalRaw: number; met: number; total: number; percent: number };

// Share of logged entries that meet the goal. Days with no entry are left
// out, except for metrics that already count a blank day as 0.
export function goalAttainment(
  data: Array<{ value: number | null }>,
  goalRaw: number | undefined,
  config: Pick<MetricChartConfig, "lowerIsBetter" | "nullsCountAsZero" | "scaleKind">,
): GoalAttainment {
  const goal = goalRaw ?? (config.scaleKind === "yesNo" ? 1 : undefined);
  if (goal === undefined) return { status: "noGoal" };
  const values = data
    .map((d) => d.value ?? (config.nullsCountAsZero ? 0 : null))
    .filter((v): v is number => v !== null);
  if (values.length === 0) return { status: "noEntries", goalRaw: goal };
  const met = values.filter((v) => meetsGoal(v, goal, config)).length;
  return {
    status: "ok",
    goalRaw: goal,
    met,
    total: values.length,
    percent: Math.round((met / values.length) * 100),
  };
}

export function describeGoalAttainment(
  config: FormatConfig & Parameters<typeof goalAttainment>[2],
  data: Array<{ value: number | null }>,
  goalRaw: number | undefined,
): string {
  const a = goalAttainment(data, goalRaw, config);
  if (a.status === "noGoal") return "No goal set.";
  if (a.status === "noEntries") return "No entries.";
  return `Goal ${formatConfigValue(config, a.goalRaw)} achieved on ${a.percent}% of logged days.`;
}
```

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/charts/chartSeries.test.ts`
Expected: PASS (existing `formatMetricValue` tests still pass)

- [ ] **Step 5: Commit**

```
feat(charts): goal attainment helpers [DGT-109]
```

---

### Task 3: GoalDonut, GoalBar and MetricChart

**Files:**
- Create: `src/charts/GoalDonut.tsx`, `src/charts/GoalDonut.test.tsx`
- Modify: `src/charts/MetricChart.tsx`, `src/charts/MetricChart.test.tsx`, `src/charts/MetricBarChart.module.css`, `src/index.css`

- [ ] **Step 1: Write the failing tests** — `src/charts/GoalDonut.test.tsx`:

```tsx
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
    expect(container.textContent).toContain("75%");
    expect(container.textContent).toContain("Goal 65 kg");
    expect(container.textContent).toContain("75% of days");
  });
  it("uses the goal color for scales", () => {
    const { container } = donut({ data: days(4, 5), goalRaw: 4, config: getMetricChartConfig("mood") });
    expect(container.querySelector('circle[class*="donutMetScale"]')).toBeTruthy();
  });
  it("shows the empty states", () => {
    expect(donut({ goalRaw: undefined }).container.textContent).toContain("No goal set");
    expect(donut({ data: days(null) }).container.textContent).toContain("No entries");
  });
});

describe("GoalBar", () => {
  it("fills to the percentage", () => {
    const { container } = render(<GoalBar percent={40} met={metClass(getMetricChartConfig("leanMass"))} />);
    const fill = container.querySelector('rect[class*="goalBarFill"]')!;
    expect(fill.getAttribute("width")).toBe("60");
    expect(fill.getAttribute("class")).toMatch(/donutMet/);
  });
});
```

Append to `src/charts/MetricChart.test.tsx`:

```tsx
  it("renders a GoalDonut for type='donut'", () => {
    const { container } = render(
      <MetricChart type="donut" metricId="leanMass" data={[{ date: "2026-05-06", value: 70 }]} goalLine={65} title="Lean Mass" description="d" />,
    );
    expect(container.querySelector('circle[class*="donutTrack"]')).toBeTruthy();
    expect(container.querySelector('rect[class*="barAtOrAboveGoal"]')).toBeNull();
  });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/charts/GoalDonut.test.tsx src/charts/MetricChart.test.tsx`
Expected: FAIL (module not found; donut not drawn)

- [ ] **Step 3: Implement** — `src/charts/GoalDonut.tsx`:

```tsx
import clsx from "clsx";
import { formatConfigValue, goalAttainment } from "./chartSeries";
import type { MetricChartConfig } from "./metricChartConfig";
import css from "./MetricBarChart.module.css";

export interface GoalDonutProps {
  data: Array<{ date: string; value: number | null }>;
  goalRaw?: number;
  config: MetricChartConfig;
  width: number;
  height: number;
}

const RING_R = 52;
const BADGE_H = 22;
const BADGE_CHAR_W = 8;
const BADGE_PAD_X = 10;

// The met color: green, or the goal color for a scale.
export function metClass(config: Pick<MetricChartConfig, "scaleKind">): string {
  return config.scaleKind === "scale" ? css.donutMetScale : css.donutMet;
}

export function GoalDonut({ data, goalRaw, config, width, height }: GoalDonutProps) {
  const a = goalAttainment(data, goalRaw, config);
  const cx = width / 2;
  const cy = height / 2 + 8;
  const circumference = 2 * Math.PI * RING_R;
  const percent = a.status === "ok" ? a.percent : 0;
  const caption =
    a.status === "noGoal" ? "No goal set" : a.status === "noEntries" ? "No entries" : `${a.percent}% of days`;
  const badge = a.status === "noGoal" ? null : `Goal ${formatConfigValue(config, a.goalRaw)}`;
  const badgeW = badge ? badge.length * BADGE_CHAR_W + BADGE_PAD_X * 2 : 0;
  return (
    <g aria-hidden="true">
      <circle className={css.donutTrack} cx={cx} cy={cy} r={RING_R} />
      {percent > 0 && (
        <circle
          className={metClass(config)}
          cx={cx}
          cy={cy}
          r={RING_R}
          strokeDasharray={`${(circumference * percent) / 100} ${circumference}`}
          transform={`rotate(-90 ${cx} ${cy})`}
        />
      )}
      {badge && (
        <g>
          <rect className={css.goalBadgeRect} x={cx - badgeW / 2} y={2} width={badgeW} height={BADGE_H} rx={4} />
          <text className={css.goalBadgeText} x={cx} y={2 + BADGE_H - 6} textAnchor="middle">{badge}</text>
        </g>
      )}
      <text className={css.donutValue} x={cx} y={cy + 11} textAnchor="middle">
        {a.status === "ok" ? `${a.percent}%` : "—"}
      </text>
      <text className={css.donutCaption} x={cx} y={height - 4} textAnchor="middle">{caption}</text>
    </g>
  );
}

const BAR_W = 150;
const BAR_H = 30;
const TRACK_H = 8;

// The quick-view card's stand-in for the donut: a flat bar filled to the percentage.
export function GoalBar({ percent, met }: { percent: number; met: string }) {
  const y = (BAR_H - TRACK_H) / 2;
  return (
    <svg viewBox={`0 0 ${BAR_W} ${BAR_H}`} preserveAspectRatio="none" aria-hidden="true" className={css.goalBar}>
      <rect className={css.goalBarTrack} x={0} y={y} width={BAR_W} height={TRACK_H} rx={TRACK_H / 2} />
      <rect className={clsx(css.goalBarFill, met)} x={0} y={y} width={(BAR_W * percent) / 100} height={TRACK_H} rx={TRACK_H / 2} />
    </svg>
  );
}
```

Append to `src/charts/MetricBarChart.module.css`:

```css
.donutTrack {
  fill: none;
  stroke: var(--donut-track);
  stroke-width: 14;
  filter: drop-shadow(0 0 0.5px var(--border));
}

.donutMet,
.donutMetScale {
  fill: none;
  stroke-width: 14;
}

.donutMet {
  stroke: var(--above-goal);
}

.donutMetScale {
  stroke: #E8E29A;
}

.donutValue {
  fill: var(--text);
  font-family: var(--font-display);
  font-size: 32px;
  font-weight: 800;
}

.donutCaption {
  fill: var(--subtext);
  font-family: var(--font-display);
  font-size: 13px;
}

.goalBar {
  display: block;
  width: 100%;
  height: 100%;
}

.goalBarTrack {
  fill: var(--donut-track);
}

.goalBarFill.donutMet {
  fill: var(--above-goal);
}

.goalBarFill.donutMetScale {
  fill: #E8E29A;
}
```

In `src/index.css`, next to `--above-goal`, add:

```css
  /* The donut's "not met" ring: near-black, outlined so it shows on the dark card. */
  --donut-track: #05070A;
```

In `src/charts/MetricChart.tsx`: widen the `type` prop to `"line" | "bar" | "donut"`, import `GoalDonut` and `getMetricChartConfig`, and add a branch before the `type === "bar"` one:

```tsx
      ) : type === "donut" ? (
        <GoalDonut
          data={data}
          goalRaw={goalLine}
          config={config ?? getMetricChartConfig(metricId)}
          width={width}
          height={height}
        />
      ) : type === "bar" ? (
```

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/charts`
Expected: PASS

- [ ] **Step 5: Commit**

```
feat(charts): goal donut and quick-view goal bar [DGT-109]
```

---

### Task 4: Store the choice

**Files:**
- Modify: `src/types/metricOverrides.ts`, `src/contexts/MetricOverridesContext.tsx`, `src/contexts/CustomMetricsContext.tsx`
- Test: `src/contexts/MetricOverridesContext.test.tsx`, `src/contexts/CustomMetricsContext.test.tsx`

- [ ] **Step 1: Write the failing tests**

In `MetricOverridesContext.test.tsx`, inside the main `describe` (next to the hero tests, which use the same `setDocSpy`, `captureSave`, `seed` and `DELETE_SENTINEL` helpers):

```tsx
  it("saveOverride writes a chart type and clears it with null", async () => {
    setDocSpy.mockClear();
    const save = captureSave();
    await save()("leanMass", { chartType: "donut" });
    expect((setDocSpy.mock.calls[0][1] as Record<string, unknown>).chartType).toBe("donut");
    await save()("leanMass", { chartType: null });
    expect((setDocSpy.mock.calls[1][1] as Record<string, unknown>).chartType).toBe(DELETE_SENTINEL);
  });

  it("registers the chart type in the chart-config overlay", () => {
    render(
      <MetricOverridesProvider
        initialOverrides={[seed({ id: "leanMass", metricId: "leanMass", chartType: "donut" })]}
      >
        <div />
      </MetricOverridesProvider>,
    );
    expect(getMetricOverride("leanMass")).toMatchObject({ chartType: "donut" });
  });
```

and inside `describe("MetricOverridesContext.fromDoc")`:

```tsx
  it("reads a stored chart type and drops an unknown one", () => {
    expect(fromDoc("leanMass", { chartType: "donut" }).chartType).toBe("donut");
    expect(fromDoc("leanMass", { chartType: "pie" }).chartType).toBeUndefined();
  });
```

In `CustomMetricsContext.test.tsx`:

```tsx
  it("reads a stored chart type and drops an unknown one", () => {
    const base = { name: "X", primitive: "numeric", inputType: "numeric" };
    expect(fromDoc("c_1", { ...base, chartType: "donut" }).chartType).toBe("donut");
    expect(fromDoc("c_1", { ...base, chartType: 7 }).chartType).toBeUndefined();
  });
```

plus an `addMetric` case: copy that file's existing hero `addMetric` test verbatim, replace the hero fields in its input with `chartType: "donut"`, and assert `expect.objectContaining({ chartType: "donut" })` on the `setDoc` payload.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/contexts/MetricOverridesContext.test.tsx src/contexts/CustomMetricsContext.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement**

`src/types/metricOverrides.ts`: add `chartType?: ChartKind;` to `MetricOverride` (import type from `../charts/metricChartConfig`).

`src/contexts/MetricOverridesContext.tsx`:
- `MetricOverridePatch`: add `chartType?: ChartKind | null;` with the set / null = clear / omit convention (the block comment above already explains it; don't repeat it).
- `fromDoc`: `chartType: parseChartKind(data.chartType),`
- `buildOverlay`: `if (o.chartType !== undefined) fields.chartType = o.chartType;`
- `saveOverride`:

```ts
      if (patch.chartType === null) {
        payload.chartType = deleteField();
      } else if (patch.chartType !== undefined) {
        payload.chartType = patch.chartType;
      }
```

`src/contexts/CustomMetricsContext.tsx`:
- `fromDoc`: `chartType: parseChartKind(data.chartType),`
- `addMetric`: `if (def.chartType !== undefined) writePayload.chartType = def.chartType;`
- `updateMetric` needs no change: its patch type is `Partial<CustomMetricDef>` and its loop writes any defined value.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/contexts`
Expected: PASS

- [ ] **Step 5: Commit**

```
feat(tracking): store each metric's chart type [DGT-109]
```

---

### Task 5: Four time ranges

**Files:**
- Modify: `src/charts/timeRanges.ts`, `src/components/dashboard/TimeRangePicker.tsx`
- Test: `src/charts/timeRanges.test.ts`, `src/components/dashboard/TimeRangePicker.test.tsx`, `src/components/dashboard/DashboardChartCard.test.tsx`

- [ ] **Step 1: Update the tests first**

`timeRanges.test.ts`: monthly, yearly and irregular now expect `"3mo"`.

`TimeRangePicker.test.tsx`: the picker renders 4 buttons, `labels[3]` contains `"3mo"`, and the last-button click test clicks `buttons[3]` and expects `"3mo"`. Remove assertions on `"6mo"`/`"1y"` buttons.

`DashboardChartCard.test.tsx` lines ~362 and ~429: expect `"3mo"` instead of `"6mo"`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/charts/timeRanges.test.ts src/components/dashboard/TimeRangePicker.test.tsx src/components/dashboard/DashboardChartCard.test.tsx`
Expected: FAIL on the changed expectations

- [ ] **Step 3: Implement**

`timeRanges.ts` `rangeForPeriod`:

```ts
    case "weekly":
    case "monthly":
    case "yearly":
    case "irregular":
      return "3mo";
    case "daily":
      return "7d";
```

Update the function's comment to say the picker tops out at 3mo. Leave `TIME_RANGE_DAYS` as is (the yearly quick-view series uses `"1y"`).

`TimeRangePicker.tsx`: `const RANGES: TimeRangeKey[] = ["7d", "2w", "30d", "3mo"];`. Keep `RANGE_LABELS`, `rangeLabel` and `rangeDescriptionPhrase` complete; they are keyed by `TimeRangeKey`.

- [ ] **Step 4: Run to verify they pass**

Run: the same command as Step 2. Expected: PASS

- [ ] **Step 5: Commit**

```
feat(dashboard): cut the time picker to four ranges [DGT-109]
```

---

### Task 6: Dashboard bars/donut toggle

**Files:**
- Create: `src/icons/chart-bars.svg`, `src/icons/chart-donut.svg`, `src/components/dashboard/ChartTypeToggle.tsx`, `src/components/dashboard/ChartTypeToggle.module.css`, `src/components/dashboard/ChartTypeToggle.test.tsx`
- Modify: `src/components/dashboard/DashboardChartCard.tsx`, `DashboardChartCard.module.css`, `DashboardChartCard.test.tsx`

- [ ] **Step 1: Write the failing tests**

`ChartTypeToggle.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChartTypeToggle } from "./ChartTypeToggle";

describe("ChartTypeToggle", () => {
  it("marks the current type and reports a new pick", async () => {
    const onChange = vi.fn();
    render(<ChartTypeToggle value="bar" onChange={onChange} ariaLabel="Lean Mass graph type" />);
    expect(screen.getByRole("button", { name: "Daily values" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Average Goal Achievement" }));
    expect(onChange).toHaveBeenCalledWith("donut");
  });
});
```

`DashboardChartCard.test.tsx`: add to the hoisted `ctx` `saveOverride: vi.fn(() => Promise.resolve())` and `updateMetric: vi.fn(() => Promise.resolve())`, then mock the two contexts next to the `UserContext` mock:

```tsx
vi.mock("../../contexts/MetricOverridesContext", () => ({
  useMetricOverrides: () => ({ saveOverride: ctx.saveOverride }),
}));
vi.mock("../../contexts/CustomMetricsContext", () => ({
  useCustomMetrics: () => ({ updateMetric: ctx.updateMetric }),
}));
```

and the tests (import `setMetricOverrides` from `../../charts/metricChartConfig`):

```tsx
describe("graph type", () => {
  afterEach(() => setMetricOverrides({}));

  it("draws a donut when the metric's type is donut", () => {
    setMetricOverrides({ leanMass: { chartType: "donut" } });
    const { container } = render(
      <Card tracked={trackedOf("health", ["leanMass"])} healthEntries={[]} performanceEntries={[]} competitionEntries={[]} />,
    );
    expect(container.querySelector('circle[class*="donutTrack"]')).toBeTruthy();
    expect(screen.getByRole("button", { name: "Average Goal Achievement" })).toHaveAttribute("aria-pressed", "true");
  });

  it("saves a built-in's pick, clearing it when it matches the default", async () => {
    render(<Card tracked={trackedOf("health", ["leanMass"])} healthEntries={[]} performanceEntries={[]} competitionEntries={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Average Goal Achievement" }));
    expect(ctx.saveOverride).toHaveBeenLastCalledWith("leanMass", { chartType: "donut" });
    await userEvent.click(screen.getByRole("button", { name: "Daily values" }));
    expect(ctx.saveOverride).toHaveBeenLastCalledWith("leanMass", { chartType: null });
  });

  it("describes the donut to screen readers", () => {
    setMetricOverrides({ leanMass: { chartType: "donut" } });
    const { container } = render(
      <Card tracked={trackedOf("health", ["leanMass"])} healthEntries={[]} performanceEntries={[]} competitionEntries={[]} />,
    );
    expect(container.querySelector("desc")!.textContent).toMatch(/No entries\.|achieved on/);
  });
});
```

(`screen` must be imported from `@testing-library/react` if the file doesn't already.)

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/components/dashboard/ChartTypeToggle.test.tsx src/components/dashboard/DashboardChartCard.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement**

`src/icons/chart-bars.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 20v-6M12 20V6M18 20v-9"/></svg>
```

`src/icons/chart-donut.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M14.5 14.5 18 18"/></svg>
```

`ChartTypeToggle.tsx` (reuses the time picker's pill styles so the two controls match):

```tsx
import clsx from "clsx";
import BarsIcon from "@/icons/chart-bars.svg?react";
import DonutIcon from "@/icons/chart-donut.svg?react";
import type { ChartKind } from "../../charts/metricChartConfig";
import picker from "./TimeRangePicker.module.css";
import css from "./ChartTypeToggle.module.css";

const OPTIONS = [
  { value: "bar", label: "Daily values", Icon: BarsIcon },
  { value: "donut", label: "Average Goal Achievement", Icon: DonutIcon },
] as const;

export interface ChartTypeToggleProps {
  value: ChartKind;
  onChange: (next: ChartKind) => void;
  ariaLabel: string;
}

export function ChartTypeToggle({ value, onChange, ariaLabel }: ChartTypeToggleProps) {
  return (
    <div className={clsx(picker.timeRangePicker, css.toggle)} role="group" aria-label={ariaLabel}>
      {OPTIONS.map(({ value: v, label, Icon }) => (
        <button
          key={v}
          type="button"
          className={clsx(picker.timeRangeBtn, css.btn, value === v && picker.active)}
          aria-pressed={value === v}
          aria-label={label}
          onClick={() => onChange(v)}
        >
          <Icon className={css.icon} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
```

`ChartTypeToggle.module.css`:

```css
.toggle {
  flex: 0 0 auto;
}

.btn {
  flex: 0 0 48px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon {
  width: 22px;
  height: 22px;
}
```

`DashboardChartCard.module.css`:

```css
.rangeRow {
  display: flex;
  gap: 8px;
}

.rangeRow > :first-child {
  flex: 1;
}
```

`DashboardChartCard.tsx`:
- imports: `ChartTypeToggle`; `getBaseMetricChartConfig`, `type ChartKind` from `metricChartConfig`; `describeGoalAttainment` from `chartSeries`; `useMetricOverrides`, `useCustomMetrics`.
- in the component body (before the `!metric` early return, with the other hooks): `const { saveOverride } = useMetricOverrides(); const { updateMetric } = useCustomMetrics();`
- after `config` is resolved:

```ts
  const chartKind: ChartKind = config.chartType === "donut" ? "donut" : "bar";
  function chooseChartKind(next: ChartKind) {
    if (!metric) return;
    // Fire-and-forget like the metric picker; the overlay updates when the
    // write lands. A built-in's default is stored as "no override".
    const save = metric.customDef
      ? updateMetric(metric.id, { chartType: next })
      : saveOverride(metric.id, {
          chartType: next === getBaseMetricChartConfig(metric.id).chartType ? null : next,
        });
    save.catch((err) => console.error("Failed to save the graph type", err));
  }
```

(match the file's eslint-disable convention for `console.error` if the linter config requires it; `MetricOverridesContext.tsx` uses `// eslint-disable-next-line no-console`.)

- description: when `chartKind === "donut"` and not loading:

```ts
        : chartKind === "donut"
          ? [
              `${metric.name} ${rangeDescriptionPhrase(range)}.`,
              describeGoalAttainment(config, series, goalLine),
              `Trend: ${trend.summary}.`,
            ].join(" ")
          : [ ...existing bar description... ]
```

- replace the lone `<TimeRangePicker ... />` with:

```tsx
      <div className={css.rangeRow}>
        <TimeRangePicker ... unchanged props ... />
        <ChartTypeToggle
          value={chartKind}
          onChange={chooseChartKind}
          ariaLabel={`${metric.name} graph type`}
        />
      </div>
```

`MetricChart` already receives `type={config.chartType}`, so the donut draws with no further change.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/components/dashboard`
Expected: PASS

- [ ] **Step 5: Commit**

```
feat(dashboard): bars and donut toggle on the main graph [DGT-109]
```

---

### Task 7: Detail page description

**Files:**
- Modify: `src/charts/MetricDetail.tsx`
- Test: `src/charts/MetricDetail.test.tsx`

- [ ] **Step 1: Write the failing test** (uses the file's `renderAt(path, type)` helper; import `setMetricOverrides` from `./metricChartConfig`)

```tsx
  it("draws and describes the donut when the metric's type is donut", () => {
    setMetricOverrides({ leanMass: { chartType: "donut" } });
    renderAt("/health/leanMass", "health");
    const desc = document.querySelector("svg desc")!.textContent!;
    expect(desc).toMatch(/No entries\.|achieved on \d+% of logged days\./);
    expect(document.querySelector('circle[class*="donutTrack"]')).toBeTruthy();
    setMetricOverrides({});
  });
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/charts/MetricDetail.test.tsx`
Expected: FAIL (bar description)

- [ ] **Step 3: Implement** — in `MetricDetail.tsx`, where `description` is built:

```ts
  const config = getMetricChartConfig(metric.id);
  const description = dataLoading
    ? `${metric.name} chart is loading.`
    : config.chartType === "donut"
      ? `${metric.name} ${rangeDescriptionPhrase(range)}. ${describeGoalAttainment(config, series, goalLine)}`
      : composeDescription(metric, range, goalLine, average);
```

Reuse `config` for the `nullsCountAsZero` and `type={...}` reads in the same function instead of calling `getMetricChartConfig` three times.

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/charts/MetricDetail.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```
feat(charts): describe the donut on the detail page [DGT-109]
```

---

### Task 8: Quick-view cards

**Files:**
- Modify: `src/components/dashboard/QuickViewsGrid.tsx`, `QuickViewsGrid.module.css` (only if the bar needs sizing)
- Test: `src/components/dashboard/QuickViewsGrid.test.tsx`

- [ ] **Step 1: Write the failing test** (import `setMetricOverrides`)

```tsx
  it("shows the goal-met percentage and a goal bar for a donut metric", () => {
    setMetricOverrides({ sleepEfficiency: { chartType: "donut" } });
    const { container } = render(
      <QuickViewsGrid items={[item({ series: series(80, 90, 70, null), goalRaw: 80 })]} />,
    );
    expect(screen.getByText("67%")).toBeInTheDocument();
    expect(container.querySelector('rect[class*="goalBarFill"]')).toBeTruthy();
    expect(container.querySelector('rect[class*="barAtOrAboveGoal"]')).toBeNull();
    expect(screen.getByText(/goal met on 67% of days/)).toBeInTheDocument();
    setMetricOverrides({});
  });
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/components/dashboard/QuickViewsGrid.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement** — in `QuickViewCard` (import `goalAttainment` from `chartSeries`, `GoalBar, metClass` from `../../charts/GoalDonut`):

```tsx
  const isDonut = config.chartType === "donut";
  const attainment = isDonut ? goalAttainment(item.series, item.goalRaw, config) : undefined;
  const percent = attainment?.status === "ok" ? attainment.percent : undefined;
  const value = isDonut
    ? percent === undefined ? "—" : `${percent}%`
    : average === undefined ? "—" : formatMetricValue(item.id, average);
  const summary = isDonut
    ? `${item.name}: ${percent === undefined ? "" : `goal met on ${percent}% of days, `}${trend.summary}`
    : `${item.name}: ${average === undefined ? "" : `average ${value}, `}${trend.summary}`;
```

Use `summary` in the first visually-hidden span, and in the spark slot:

```tsx
      <span className={css.qvSparkWrap}>
        {isDonut ? (
          <GoalBar percent={percent ?? 0} met={metClass(config)} />
        ) : (
          <MetricSparkline ... unchanged ... />
        )}
      </span>
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/components/dashboard/QuickViewsGrid.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```
feat(dashboard): goal bar on quick-view cards for donut metrics [DGT-109]
```

---

### Task 9: Graph choice on both edit sheets

**Files:**
- Create: `src/components/tracking/ChartTypeField.tsx`
- Modify: `src/components/tracking/MetricOverrideForm.tsx`, `CustomMetricForm.tsx`, `MetricChartPreview.tsx`
- Test: `src/components/tracking/MetricOverrideForm.test.tsx`, `CustomMetricForm.test.tsx`, `MetricChartPreview.test.tsx`

- [ ] **Step 1: Write the failing tests**

`MetricOverrideForm.test.tsx`: add `["Graph", () => screen.getByRole("group", { name: "Graph" })]` after the Y-axis bottom entry in `OVERRIDE_FORM_ORDER`, and a new block:

```tsx
describe("MetricOverrideForm graph type", () => {
  beforeEach(() => navigateSpy.mockClear());

  it("preselects the metric's current type and previews the donut", () => {
    renderForm(leanMass);
    expect(screen.getByRole("radio", { name: "Daily values" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Average Goal Achievement" }));
    expect(preview().querySelector('circle[class*="donutTrack"]')).toBeTruthy();
  });

  it("saves donut and clears back to the default", async () => {
    mockedSetDoc.mockClear();
    renderForm(leanMass);
    fireEvent.click(screen.getByRole("radio", { name: "Average Goal Achievement" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalled());
    expect(mockedSetDoc).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ chartType: "donut" }), expect.anything());
  });

  it("clears a stored donut when Daily values is saved", async () => {
    mockedSetDoc.mockClear();
    renderForm(leanMass, [{ id: "leanMass", ownerId: "u1", metricId: "leanMass", goalRaw: 70, chartType: "donut", createdAt: 1, updatedAt: 1 }]);
    expect(screen.getByRole("radio", { name: "Average Goal Achievement" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Daily values" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalled());
    expect(mockedSetDoc).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ chartType: { __delete: true } }), expect.anything());
  });
});
```

`CustomMetricForm.test.tsx` (use the file's `renderAt`, `chooseCategory`, `preview` helpers and the hero tests as the model; if the file has a field-order list, add Graph above the preview):

```tsx
describe("CustomMetricForm graph type", () => {
  it("saves a new metric as a donut", async () => {
    const user = userEvent.setup();
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText("Metric Name"), "Dash");
    await user.click(screen.getByRole("radio", { name: "Average Goal Achievement" }));
    expect(preview().querySelector('circle[class*="donutTrack"]')).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(screen.getByText("back to tracking setup")).toBeInTheDocument());
    expect(mockedSetDoc).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ chartType: "donut" }));
  });
});
```

`MetricChartPreview.test.tsx` (the file already defines `leanMass` from `getBaseMetricChartConfig`):

```tsx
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
    expect(desc).toMatch(/^Sample data\. Goal 65 kg achieved on \d+% of logged days\.$/);
  });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/components/tracking`
Expected: FAIL

- [ ] **Step 3: Implement**

`src/components/tracking/ChartTypeField.tsx`:

```tsx
import clsx from "clsx";
import type { ChartKind } from "../../charts/metricChartConfig";
import fields from "../form/fields.module.css";
import radioCss from "../form/RadioGroup.module.css";
import css from "./CustomMetricForm.module.css";

const OPTIONS: Array<{ value: ChartKind; label: string }> = [
  { value: "bar", label: "Daily values" },
  { value: "donut", label: "Average Goal Achievement" },
];

export interface ChartTypeFieldProps {
  name: string;
  value: ChartKind;
  onChange: (next: ChartKind) => void;
}

export function ChartTypeField({ name, value, onChange }: ChartTypeFieldProps) {
  return (
    <fieldset className={css.typeChooser}>
      <legend className={clsx(fields.fieldLabel, css.typeChooserLegend)}>Graph</legend>
      {OPTIONS.map((o) => (
        <label key={o.value} className={css.typeOption}>
          <input
            type="radio"
            className={radioCss.radio}
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
```

`MetricOverrideForm.tsx`:

```ts
  const defaultKind: ChartKind = base.chartType === "donut" ? "donut" : "bar";
  const [chartKind, setChartKind] = useState<ChartKind>(existing?.chartType ?? defaultKind);
```

- `previewConfig`: add `chartType: chartKind,`.
- In `handleSubmit`, next to the schedule block:

```ts
    // Like the schedule: the default is stored as no override.
    if (chartKind === defaultKind) {
      if (existing?.chartType !== undefined) patch.chartType = null;
    } else {
      patch.chartType = chartKind;
    }
```

- Render `<ChartTypeField name="mo-chart-type" value={chartKind} onChange={setChartKind} />` just above `<MetricChartPreview`.

`CustomMetricForm.tsx`:
- `DraftState`: `chartType: ChartKind;` — `EMPTY_DRAFT`: `chartType: "bar",` — edit init: `chartType: editing.chartType ?? "bar",`.
- `buildPayload`: add `chartType: draft.chartType,` to both returned objects.
- `buildCustomPreview`: pass `chartType: draft.chartType,` in the def handed to `customDefToChartConfig`.
- Render `<ChartTypeField name="cm-chart-type" value={draft.chartType} onChange={(v) => update("chartType", v)} />` just above `<MetricChartPreview`.

`MetricChartPreview.tsx`: import `describeGoalAttainment`; when `config.chartType === "donut"`:

```ts
  const isDonut = config.chartType === "donut";
  const description = isDonut
    ? `Sample data. ${describeGoalAttainment(config, series, goal)}`
    : `Sample data. ${summary[0].toUpperCase()}${summary.slice(1)}.`;
```

and show the "outside the y-axis" note only for bars: `<If condition={goalOutside && !goalOutsideRange && !isDonut}>`. The out-of-range note stays, since Save still rejects that goal.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/components/tracking`
Expected: PASS

- [ ] **Step 5: Commit**

```
feat(tracking): graph choice on the metric edit sheets [DGT-109]
```

---

### Task 10: Verify and hand off for a look

- [ ] **Step 1: Full checks**

Run: `npm run build` → passes (type check + build).
Run: `npm test` → only the 23 known auth failures.

- [ ] **Step 2: Self-review**

Run the `code-self-review` skill over `git diff origin/main...HEAD` and apply its MUST items.

- [ ] **Step 3: Localhost**

Restart the staging dev server (`npm run dev:staging`; the Firebase CLI isn't installed, so emulators don't run here) and check that it compiles with 0 errors. Then hand the user this checklist:
- Dashboard: the picker shows 7d/2w/30d/3mo; the toggle switches Lean Mass to a donut and back; reload keeps the choice.
- The donut's look: ring, colors (green numeric, yellow on Mood), "Goal" badge, percentage, caption; empty states on a metric with no entries.
- Swap the donut metric out of the main graph: its quick-view card shows the percentage and the goal bar.
- The metric's detail page shows the donut.
- Both edit sheets: the Graph choice, the preview switching, Save keeping it.

Do not push until the user OKs it.
