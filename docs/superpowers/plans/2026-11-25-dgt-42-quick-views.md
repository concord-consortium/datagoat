# DGT-42 Quick Views Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Collapse the dashboard to one main chart plus a 2-up grid of cadence-aware Quick View cards, unify per-day completeness across all categories, and add a computed-style parity tool that checks the grid against the prototype.

**Architecture:** Pure series/trend/range helpers land in existing subject files (`chartSeries.ts`, `TimeRangePicker.tsx`, `healthCompleteness.ts`) with unit tests. `QuickViewsGrid` is a props-only component so it renders outside the app's contexts. The Dashboard switches to `useTrackedMetrics` and feeds one `DashboardChartCard`, the `ActivityCalendar`, the header count, and the grid from that single list. The parity tool is a Node script driving installed Chrome via `playwright-core`, comparing `getComputedStyle` between the pinned prototype and a dev-only `parity.html` page.

**Tech Stack:** React 19, TypeScript, Vite, CSS Modules, Vitest + Testing Library, playwright-core (new dev dependency).

**Spec:** `docs/superpowers/specs/2026-11-25-dgt-42-quick-views-design.md`

**Conventions (from the repo's CLAUDE.md):** no em dashes in prose or comments (use hyphens); conditional classNames via `clsx`; CSS Modules camelCase class names; no CSS nesting; lean, high-value comments only; commit subjects `type(scope): summary [DGT-42]`; multi-line commit messages via `git commit -F <file>` (no heredocs). Test command: `npx vitest run <path>`. Type-check: `npx tsc -b`.

**Known baseline:** 23 tests in 3 files fail on `main` under Node 25 (`localStorage` in the auth / verification-banner tests). "No new failures" means the count stays at those 23.

---

## File structure

| File | Change | Responsibility |
|---|---|---|
| `src/charts/chartSeries.ts` | Modify | `metricValuesByDate` (extracted), `buildPeriodSeries`, `computeTrend` |
| `src/charts/chartSeries.test.ts` | Create or extend | Tests for the above |
| `src/components/dashboard/TimeRangePicker.tsx` | Modify | `rangeForPeriod` |
| `src/components/dashboard/TimeRangePicker.test.tsx` | Extend | `rangeForPeriod` tests |
| `src/utils/healthCompleteness.ts` | Modify | `dayChipState` shared per-day completeness |
| `src/utils/healthCompleteness.test.ts` | Extend | `dayChipState` tests |
| `src/components/logs/MetricsDataEntryLog.tsx` | Modify | Use `dayChipState` |
| `src/components/dashboard/QuickViewsGrid.tsx` | Create | Grid + card (props only) + `buildQuickViewItems` |
| `src/components/dashboard/QuickViewsGrid.module.css` | Create | Ported prototype `.qv-*` rules |
| `src/components/dashboard/QuickViewsGrid.test.tsx` | Create | Component tests |
| `src/types/profile.ts` | Modify | `dashboardCharts.main` |
| `src/components/dashboard/DashboardChartCard.tsx` | Modify | `tracked` prop, `main` persistence, range jump, `onSelectedChange` |
| `src/components/dashboard/DashboardChartCard.test.tsx` | Modify | New props |
| `src/components/customsTrackedFilter.test.tsx` | Modify | Drop the DashboardChartCard block (resolution moved to `useTrackedMetrics`) |
| `src/components/dashboard/ActivityCalendar.tsx` | Modify | All-category cells via `dayChipState` |
| `src/components/dashboard/ActivityCalendar.test.tsx` | Modify | New props |
| `src/components/dashboard/Dashboard.tsx` | Modify | Single card, grid, all-category header |
| `src/components/dashboard/Dashboard.module.css` | Modify | Drop per-section classes |
| `src/components/dashboard/Dashboard.test.tsx` | Extend | Layout, header, calendar, settings |
| `parity.html`, `src/parity/quickViews.tsx` | Create | Dev-only parity page with fixture data |
| `tools/style-parity/run.mjs`, `tools/style-parity/maps/quick-views.mjs` | Create | Parity runner + element map |
| `package.json`, `.gitignore` | Modify | `parity` script, `playwright-core`, ignore cache/out |

---

### Task 1: `buildPeriodSeries`

**Files:**
- Modify: `src/charts/chartSeries.ts` (around `buildAlignedSeries`, lines 203-241)
- Test: `src/charts/chartSeries.test.ts` (check `ls src/charts/chartSeries.test.ts`; create it if absent, otherwise append the `describe` block)

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, it, expect } from "vitest";
import { buildPeriodSeries } from "./chartSeries";
import type { PerformanceEntry } from "../types/data";

// Wednesday 2026-11-25, local time.
const TODAY = new Date(2026, 10, 25);

function perf(date: string, v: number): PerformanceEntry {
  return { version: 1, date, metrics: { fortyYardDash: v } } as PerformanceEntry;
}

function args(entries: PerformanceEntry[], period: "daily" | "weekly" | "monthly" | "yearly" | "irregular") {
  return {
    type: "performance" as const,
    metricId: "fortyYardDash",
    healthEntries: [],
    competitionEntries: [],
    performanceEntries: entries,
    period,
    today: TODAY,
  };
}

describe("buildPeriodSeries", () => {
  it("weekly: 7 Sunday-start weeks, oldest first, latest entry per week", () => {
    const out = buildPeriodSeries(
      args([perf("2026-11-23", 5.1), perf("2026-11-24", 5.0), perf("2026-11-10", 5.4)], "weekly"),
    );
    expect(out.map((d) => d.date)).toEqual([
      "2026-10-11", "2026-10-18", "2026-10-25", "2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22",
    ]);
    expect(out.map((d) => d.value)).toEqual([null, null, null, null, 5.4, null, 5.0]);
  });

  it("weekly: a Saturday entry belongs to the week that started the previous Sunday", () => {
    const out = buildPeriodSeries(args([perf("2026-11-21", 4.9)], "weekly"));
    expect(out[5]).toEqual({ date: "2026-11-15", value: 4.9 });
  });

  it("monthly: 7 calendar months ending with the current month", () => {
    const out = buildPeriodSeries(args([perf("2026-06-15", 5.5), perf("2026-11-02", 5.2)], "monthly"));
    expect(out.map((d) => d.date)).toEqual([
      "2026-05-01", "2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01",
    ]);
    expect(out.map((d) => d.value)).toEqual([null, 5.5, null, null, null, null, 5.2]);
  });

  it("yearly: 7 calendar years ending with the current year", () => {
    const out = buildPeriodSeries(args([perf("2025-03-01", 6.0)], "yearly"));
    expect(out[0].date).toBe("2020-01-01");
    expect(out[6].date).toBe("2026-01-01");
    expect(out[5].value).toBe(6.0);
  });

  it("irregular: last 7 entries by date, padded at the front when fewer", () => {
    const out = buildPeriodSeries(
      args([perf("2026-01-05", 5.6), perf("2026-03-09", 5.3), perf("2026-02-01", 5.4)], "irregular"),
    );
    expect(out).toHaveLength(7);
    expect(out.slice(0, 4).every((d) => d.value === null)).toBe(true);
    expect(out.slice(4).map((d) => d.value)).toEqual([5.6, 5.4, 5.3]);
    expect(new Set(out.map((d) => d.date)).size).toBe(7);
  });

  it("irregular: keeps only the 7 most recent of more entries", () => {
    const entries = Array.from({ length: 9 }, (_, i) => perf(`2026-0${i + 1}-01`, i));
    const out = buildPeriodSeries(args(entries, "irregular"));
    expect(out.map((d) => d.value)).toEqual([2, 3, 4, 5, 6, 7, 8]);
  });

  it("daily: delegates to the 7-day aligned series", () => {
    const out = buildPeriodSeries(args([], "daily"));
    expect(out).toHaveLength(7);
    expect(out.every((d) => d.value === null)).toBe(true);
  });

  it("no data: 7 null slots for every period", () => {
    for (const p of ["weekly", "monthly", "yearly", "irregular"] as const) {
      const out = buildPeriodSeries(args([], p));
      expect(out).toHaveLength(7);
      expect(out.every((d) => d.value === null)).toBe(true);
    }
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/charts/chartSeries.test.ts`
Expected: FAIL, `buildPeriodSeries` is not exported.

- [ ] **Step 3: Implement**

In `src/charts/chartSeries.ts`, extract the value-collection loop at the top of `buildAlignedSeries` into `metricValuesByDate`, and add `buildPeriodSeries` after `buildAlignedSeries`. Add `import type { SchedulePeriod } from "../types/metricSchedule";` and make sure `toISO` is imported from `../utils/dates` alongside `isoAtDaysAgo`.

```ts
function metricValuesByDate({
  type,
  metricId,
  healthEntries,
  competitionEntries,
  performanceEntries,
}: Omit<BuildSeriesArgs, "rangeDays">): Map<string, number> {
  const valueByDate = new Map<string, number>();
  if (type === "health") {
    for (const e of healthEntries) {
      const v = readHealthMetric(e, metricId);
      if (v !== undefined) valueByDate.set(e.date, v);
    }
  } else {
    const entries = type === "performance" ? (performanceEntries ?? []) : competitionEntries;
    for (const e of entries) {
      const raw = e.metrics?.[metricId];
      if (typeof raw === "number" && Number.isFinite(raw)) valueByDate.set(e.date, raw);
    }
  }
  return valueByDate;
}
```

Replace the first half of `buildAlignedSeries` (from `const valueByDate = new Map...` through the end of the `if/else` chain) with `const valueByDate = metricValuesByDate({ type, metricId, healthEntries, competitionEntries, performanceEntries });`. The loop that builds `out` is unchanged.

```ts
export const QUICK_VIEW_SLOTS = 7;

export interface PeriodSeriesArgs extends Omit<BuildSeriesArgs, "rangeDays"> {
  period: SchedulePeriod;
  today?: Date;
}

// Start of the period containing `d`: Sunday-start weeks (matching the
// activity calendar), calendar months and years.
function periodStart(period: "weekly" | "monthly" | "yearly", d: Date): Date {
  if (period === "weekly") return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
  if (period === "monthly") return new Date(d.getFullYear(), d.getMonth(), 1);
  return new Date(d.getFullYear(), 0, 1);
}

function shiftPeriod(period: "weekly" | "monthly" | "yearly", start: Date, n: number): Date {
  if (period === "weekly") return new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7 * n);
  if (period === "monthly") return new Date(start.getFullYear(), start.getMonth() + n, 1);
  return new Date(start.getFullYear() + n, 0, 1);
}

// Seven slots for a Quick View card: the last 7 periods of the metric's
// cadence, each holding that period's latest entry. Irregular metrics have
// no calendar, so they get their last 7 entries instead.
export function buildPeriodSeries(
  args: PeriodSeriesArgs,
): Array<{ date: string; value: number | null }> {
  const { period, today = new Date() } = args;
  if (period === "daily") return buildAlignedSeries({ ...args, rangeDays: QUICK_VIEW_SLOTS });

  const valueByDate = metricValuesByDate(args);
  const dates = [...valueByDate.keys()].sort();

  if (period === "irregular") {
    const last = dates.slice(-QUICK_VIEW_SLOTS);
    const padding = Array.from({ length: QUICK_VIEW_SLOTS - last.length }, (_, i) => ({
      date: `pad-${i}`,
      value: null,
    }));
    return [...padding, ...last.map((date) => ({ date, value: valueByDate.get(date)! }))];
  }

  const current = periodStart(period, today);
  const starts = Array.from({ length: QUICK_VIEW_SLOTS }, (_, i) =>
    toISO(shiftPeriod(period, current, i - (QUICK_VIEW_SLOTS - 1))),
  );
  return starts.map((start, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : toISO(shiftPeriod(period, current, 1));
    const inPeriod = dates.filter((d) => d >= start && d < end);
    const latest = inPeriod[inPeriod.length - 1];
    return { date: start, value: latest === undefined ? null : valueByDate.get(latest)! };
  });
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/charts/chartSeries.test.ts src/charts`
Expected: PASS (all chart tests, including existing `buildAlignedSeries` users).

- [ ] **Step 5: Commit**

```bash
git add src/charts/chartSeries.ts src/charts/chartSeries.test.ts
git commit -m "feat(charts): cadence-aware 7-period series for Quick Views [DGT-42]"
```

---

### Task 2: `computeTrend`

**Files:**
- Modify: `src/charts/chartSeries.ts` (after `computeAverage`)
- Test: `src/charts/chartSeries.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
import { computeTrend } from "./chartSeries";

const s = (...vals: Array<number | null>) => vals.map((value, i) => ({ date: `d${i}`, value }));
const UP_AXIS = { yTopRaw: 100, yBottomRaw: 0 };

describe("computeTrend", () => {
  it("none with fewer than 2 data points", () => {
    expect(computeTrend(s(null, 5, null), UP_AXIS)).toEqual({ kind: "none" });
  });

  it("better + up arrow when the second half rises on a higher-is-better metric", () => {
    expect(computeTrend(s(40, 40, 60, 60), UP_AXIS)).toEqual({ kind: "better", arrow: "▲", pct: 50 });
  });

  it("worse + down arrow when it falls", () => {
    expect(computeTrend(s(80, 80, 60, 60), UP_AXIS)).toEqual({ kind: "worse", arrow: "▼", pct: 25 });
  });

  it("lower-is-better: a falling value is better, arrow still shows the raw direction", () => {
    const hydration = { yTopRaw: 1, yBottomRaw: 8, lowerIsBetter: true };
    expect(computeTrend(s(6, 6, 3, 3), hydration)).toEqual({ kind: "better", arrow: "▼", pct: 50 });
  });

  it("steady when the change is under 1% of the axis span", () => {
    expect(computeTrend(s(50, 50.5), UP_AXIS)).toEqual({ kind: "steady" });
  });

  it("odd point counts put the middle point in the first half", () => {
    // halves [10, 20] and [30] -> 15 vs 30
    expect(computeTrend(s(10, 20, 30), UP_AXIS)).toEqual({ kind: "better", arrow: "▲", pct: 100 });
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/charts/chartSeries.test.ts`
Expected: FAIL, `computeTrend` is not exported.

- [ ] **Step 3: Implement** (add `MetricChartConfig` to the existing `./metricChartConfig` type import if not already imported)

```ts
export type Trend =
  | { kind: "none" }
  | { kind: "steady" }
  | { kind: "better" | "worse"; arrow: "▲" | "▼"; pct: number };

// First-half vs second-half average of the data points (prototype
// _qvTrendChip). The arrow follows the raw value; better/worse follows the
// metric's goal direction.
export function computeTrend(
  series: Array<{ value: number | null }>,
  config: Pick<MetricChartConfig, "yTopRaw" | "yBottomRaw" | "lowerIsBetter">,
): Trend {
  const pts = series
    .map((d) => d.value)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  if (pts.length < 2) return { kind: "none" };
  const mean = (a: number[]) => a.reduce((sum, v) => sum + v, 0) / a.length;
  const half = Math.ceil(pts.length / 2);
  const a = mean(pts.slice(0, half));
  const b = mean(pts.slice(half));
  const span = Math.abs(config.yTopRaw - config.yBottomRaw) || 1;
  if (Math.abs(b - a) / span < 0.01) return { kind: "steady" };
  const better = config.lowerIsBetter ? b < a : b > a;
  const pct = a !== 0 ? Math.abs(Math.round(((b - a) / a) * 100)) : Math.abs(Math.round(b - a));
  return { kind: better ? "better" : "worse", arrow: b > a ? "▲" : "▼", pct };
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/charts/chartSeries.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/charts/chartSeries.ts src/charts/chartSeries.test.ts
git commit -m "feat(charts): first-half vs second-half trend for Quick Views [DGT-42]"
```

---

### Task 3: `rangeForPeriod`

**Files:**
- Modify: `src/components/dashboard/TimeRangePicker.tsx` (after `TimeRangeKey`, line 21)
- Test: `src/components/dashboard/TimeRangePicker.test.tsx`

- [ ] **Step 1: Write the failing test** (append; add `rangeForPeriod` to the file's import from `./TimeRangePicker`)

```ts
describe("rangeForPeriod", () => {
  it("maps each cadence to a range that shows several entries", () => {
    expect(rangeForPeriod("daily")).toBeUndefined();
    expect(rangeForPeriod("weekly")).toBe("3mo");
    expect(rangeForPeriod("monthly")).toBe("6mo");
    expect(rangeForPeriod("yearly")).toBe("1y");
    expect(rangeForPeriod("irregular")).toBe("1y");
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/components/dashboard/TimeRangePicker.test.tsx`
Expected: FAIL, `rangeForPeriod` is not exported.

- [ ] **Step 3: Implement** (add `import type { SchedulePeriod } from "../../types/metricSchedule";`)

```ts
// The range the main chart jumps to when a less-than-daily metric is picked;
// undefined leaves the current range alone.
export function rangeForPeriod(period: SchedulePeriod): TimeRangeKey | undefined {
  switch (period) {
    case "weekly":
      return "3mo";
    case "monthly":
      return "6mo";
    case "yearly":
    case "irregular":
      return "1y";
    default:
      return undefined;
  }
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/components/dashboard/TimeRangePicker.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard/TimeRangePicker.tsx src/components/dashboard/TimeRangePicker.test.tsx
git commit -m "feat(dashboard): cadence-to-range mapping for the main chart [DGT-42]"
```

---

### Task 4: `dayChipState` and the log page switch

**Files:**
- Modify: `src/utils/healthCompleteness.ts`
- Modify: `src/components/logs/MetricsDataEntryLog.tsx:97-131` (the `dueMetrics` / `chipState` block)
- Test: `src/utils/healthCompleteness.test.ts`

- [ ] **Step 1: Write the failing tests** (append to `healthCompleteness.test.ts`; add `dayChipState` to its import)

```ts
import type { CompetitionEntry, PerformanceEntry } from "../types/data";

describe("dayChipState", () => {
  const WED = new Date(2026, 10, 25);
  const SUN = new Date(2026, 10, 22);
  const health = (patch: Partial<HealthEntry> = {}): HealthEntry =>
    ({ version: 1, date: "2026-11-25", availability: {}, ...patch }) as HealthEntry;
  const perf = (metrics: Record<string, number>): PerformanceEntry =>
    ({ version: 1, date: "2026-11-25", metrics }) as PerformanceEntry;
  const none = { health: null, performance: null, competition: null as CompetitionEntry | null };

  const hydration = { id: "hydration", type: "health" as const, schedule: { period: "daily" as const } };
  const sprint = { id: "fortyYardDash", type: "performance" as const, schedule: { period: "daily" as const } };
  const weeklyWed = { id: "verticalJump", type: "performance" as const, schedule: { period: "weekly" as const, days: [3 as const] } };
  const monthly = { id: "leanMass", type: "health" as const, schedule: { period: "monthly" as const } };

  it("'all' when nothing is due that day", () => {
    expect(dayChipState([weeklyWed, monthly], SUN, none)).toBe("all");
  });

  it("'none' when due metrics are unfilled", () => {
    expect(dayChipState([hydration, sprint], WED, none)).toBe("none");
  });

  it("'some' across categories", () => {
    expect(dayChipState([hydration, sprint], WED, { ...none, health: health({ hydration: 3 }) })).toBe("some");
  });

  it("'all' when every due metric in every category is filled", () => {
    expect(
      dayChipState([hydration, sprint], WED, {
        ...none,
        health: health({ hydration: 3 }),
        performance: perf({ fortyYardDash: 5.1 }),
      }),
    ).toBe("all");
  });

  it("ignores metrics not due that day", () => {
    expect(dayChipState([hydration, monthly], WED, { ...none, health: health({ hydration: 3 }) })).toBe("all");
  });

  it("counts a weekly metric on its due weekday", () => {
    expect(dayChipState([weeklyWed], WED, none)).toBe("none");
  });

  it("ignores metrics with no schedule", () => {
    expect(dayChipState([{ id: "hydration", type: "health" }], WED, none)).toBe("all");
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/utils/healthCompleteness.test.ts`
Expected: FAIL, `dayChipState` is not exported.

- [ ] **Step 3: Implement** in `src/utils/healthCompleteness.ts` (extend the `metricAccessor` import with `isMetricFilled, type MetricRef`; add `import { isScheduleDueOn } from "../metrics/dueToday";`, `import type { MetricSchedule } from "../types/metricSchedule";`, and widen the `../types/data` import to include `CompetitionEntry, PerformanceEntry`)

```ts
export interface DayMetric extends MetricRef {
  schedule?: MetricSchedule;
}

export interface DayEntries {
  health: HealthEntry | null;
  performance: PerformanceEntry | null;
  competition: CompetitionEntry | null;
}

// Completeness for one date across every category: only the metrics
// scheduled that day count, and a day with nothing due is complete.
// The log page chip and the dashboard calendar both use this, so they agree.
export function dayChipState(metrics: DayMetric[], date: Date, entries: DayEntries): ChipState {
  const due = metrics.filter((m) => m.schedule !== undefined && isScheduleDueOn(m.schedule, date));
  if (due.length === 0) return "all";
  const filled = due.filter((m) => {
    const entry = entries[m.type];
    return entry !== null && isMetricFilled(m, entry);
  }).length;
  if (filled === 0) return "none";
  return filled === due.length ? "all" : "some";
}
```

- [ ] **Step 4: Switch the log page.** In `MetricsDataEntryLog.tsx`, replace everything from the comment above `const dueMetrics = tracked.filter(` through the end of the `const chipState: ChipState = ...;` expression with:

```tsx
  // Same per-day rule as the dashboard calendar: only metrics scheduled on
  // this date count, across every category.
  const chipState: ChipState = dayChipState(tracked.filter(metricRendersRow), displayedDate, {
    health: foundHealth ?? null,
    performance: performanceEntries.find((e) => e.date === dateIso) ?? null,
    competition: competitionEntries.find((e) => e.date === dateIso) ?? null,
  });
```

Update imports: `import { dayChipState, type ChipState } from "../../utils/healthCompleteness";` replacing the `getChipStateBy` import; remove `isScheduleDueOn` and `isMetricFilled` imports if nothing else in the file uses them (check with `grep -n "isScheduleDueOn\|isMetricFilled" src/components/logs/MetricsDataEntryLog.tsx`).

- [ ] **Step 5: Run to verify pass**

Run: `npx vitest run src/utils/healthCompleteness.test.ts src/components/logs`
Expected: PASS, including every existing `MetricsDataEntryLog` chip test (these are the regression check that behavior is unchanged).

- [ ] **Step 6: Commit**

```bash
git add src/utils/healthCompleteness.ts src/utils/healthCompleteness.test.ts src/components/logs/MetricsDataEntryLog.tsx
git commit -m "refactor(log): share per-day completeness as dayChipState [DGT-42]"
```

---

### Task 5: `QuickViewsGrid`

**Files:**
- Create: `src/components/dashboard/QuickViewsGrid.tsx`, `src/components/dashboard/QuickViewsGrid.module.css`, `src/components/dashboard/QuickViewsGrid.test.tsx`

- [ ] **Step 1: Write the failing tests**

```tsx
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { QuickViewsGrid, type QuickViewItem } from "./QuickViewsGrid";

const series = (...vals: Array<number | null>) => vals.map((value, i) => ({ date: `d${i}`, value }));

const item = (patch: Partial<QuickViewItem> = {}): QuickViewItem => ({
  id: "sleepEfficiency",
  name: "Sleep Efficiency",
  period: "daily",
  series: series(80, 82, 81, 85, 88, 90, 91),
  ...patch,
});

describe("QuickViewsGrid", () => {
  it("renders one card per item with name, average, and trend", () => {
    render(<QuickViewsGrid items={[item()]} />);
    expect(screen.getByText("Sleep Efficiency")).toBeTruthy();
    expect(screen.getByText("85%")).toBeTruthy();
    expect(screen.getByText(/▲ \d+%/)).toBeTruthy();
  });

  it("shows 'No data yet' and a dash with fewer than 2 points", () => {
    render(<QuickViewsGrid items={[item({ series: series(null, null, null, null, null, null, 80) })]} />);
    expect(screen.getByText("No data yet")).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
  });

  it("labels cadence only for non-daily metrics", () => {
    const { rerender } = render(<QuickViewsGrid items={[item()]} />);
    expect(screen.queryByText(/·/)).toBeNull();
    rerender(<QuickViewsGrid items={[item({ period: "weekly" })]} />);
    expect(screen.getByText("Weekly · 7 wks")).toBeTruthy();
  });

  it("gives each card a visually-hidden summary", () => {
    render(<QuickViewsGrid items={[item({ period: "monthly" })]} />);
    expect(screen.getByText(/Sleep Efficiency: average 85%, up \d+% over the last 7 months/)).toBeTruthy();
  });

  it("renders the empty message with no items", () => {
    render(<QuickViewsGrid items={[]} />);
    expect(screen.getByText("Track metrics to see their trends here.")).toBeTruthy();
  });

  it("cards are not focusable or clickable", () => {
    const { container } = render(<QuickViewsGrid items={[item()]} />);
    expect(container.querySelector("button, a, [tabindex]")).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/components/dashboard/QuickViewsGrid.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement the component**

```tsx
import clsx from "clsx";
import CustomMetricIcon from "@/icons/custom-metric.svg?react";
import { MetricSparkline } from "../../charts/MetricSparkline";
import { buildPeriodSeries, computeAverage, computeTrend, formatMetricValue, lookupGoalLine, type BuildSeriesArgs } from "../../charts/chartSeries";
import { getMetricChartConfig } from "../../charts/metricChartConfig";
import type { MetricDefinition } from "../../metrics/types";
import type { SchedulePeriod } from "../../types/metricSchedule";
import type { TrackedMetric } from "../logs/useTrackedMetrics";
import common from "../common.module.css";
import css from "./QuickViewsGrid.module.css";

export interface QuickViewItem {
  id: string;
  name: string;
  Icon?: MetricDefinition["Icon"];
  period: SchedulePeriod;
  series: Array<{ date: string; value: number | null }>;
  goalRaw?: number;
}

const CADENCE_LABEL: Partial<Record<SchedulePeriod, string>> = {
  weekly: "Weekly · 7 wks",
  monthly: "Monthly · 7 mo",
  yearly: "Yearly · 7 yrs",
  irregular: "As needed · last 7",
};

const SPAN_PHRASE: Record<SchedulePeriod, string> = {
  daily: "the last 7 days",
  weekly: "the last 7 weeks",
  monthly: "the last 7 months",
  yearly: "the last 7 years",
  irregular: "the last 7 entries",
};

export function buildQuickViewItems(
  metrics: TrackedMetric[],
  entries: Omit<BuildSeriesArgs, "type" | "metricId" | "rangeDays">,
  profileKey: string,
): QuickViewItem[] {
  return metrics.map((m) => {
    const period = m.schedule?.period ?? "irregular";
    return {
      id: m.id,
      name: m.name,
      Icon: m.builtInDef?.Icon,
      period,
      series: buildPeriodSeries({ ...entries, type: m.type, metricId: m.id, period }),
      goalRaw: lookupGoalLine(m.id, profileKey),
    };
  });
}

function QuickViewCard({ item }: { item: QuickViewItem }) {
  const config = getMetricChartConfig(item.id);
  const points = item.series.filter((d) => d.value !== null).length;
  const average = points >= 2 ? computeAverage(item.series, { nullsCountAsZero: config.nullsCountAsZero }) : undefined;
  const value = average === undefined ? "—" : formatMetricValue(item.id, average);
  const trend = computeTrend(item.series, config);
  const Icon = item.Icon ?? CustomMetricIcon;

  const trendText =
    trend.kind === "none" ? "No data yet" : trend.kind === "steady" ? "→ steady" : `${trend.arrow} ${trend.pct}%`;
  const trendSummary =
    trend.kind === "none"
      ? "no data yet"
      : trend.kind === "steady"
        ? `steady over ${SPAN_PHRASE[item.period]}`
        : `${trend.arrow === "▲" ? "up" : "down"} ${trend.pct}% over ${SPAN_PHRASE[item.period]}`;
  const cadence = CADENCE_LABEL[item.period];

  return (
    <div className={css.qvCard}>
      <span className={common.visuallyHidden}>
        {average === undefined ? `${item.name}: ${trendSummary}` : `${item.name}: average ${value}, ${trendSummary}`}
      </span>
      <span className={css.qvTop} aria-hidden="true">
        <span className={css.qvIc}>
          <Icon />
        </span>
        <span className={css.qvName}>{item.name}</span>
      </span>
      <span className={css.qvVal} aria-hidden="true">{value}</span>
      <span className={css.qvSparkWrap}>
        <MetricSparkline metricId={item.id} data={item.series} goalRaw={item.goalRaw} width={150} height={30} />
      </span>
      <span className={css.qvFoot} aria-hidden="true">
        {cadence && <span className={css.qvCad}>{cadence}</span>}
        <span
          className={clsx(
            css.qvTrend,
            trend.kind === "better" && css.up,
            trend.kind === "worse" && css.down,
            (trend.kind === "steady" || trend.kind === "none") && css.flat,
          )}
        >
          {trendText}
        </span>
      </span>
    </div>
  );
}

// One display-only card per tracked metric (prototype "Quick Views").
export function QuickViewsGrid({ items }: { items: QuickViewItem[] }) {
  return (
    <div className={css.qvGrid}>
      {items.length === 0 ? (
        <p className={css.qvEmpty}>Track metrics to see their trends here.</p>
      ) : (
        items.map((item) => <QuickViewCard key={item.id} item={item} />)
      )}
    </div>
  );
}
```

Check `MetricSparkline` reuses `common.visuallyHidden` correctly: confirm the class exists with `grep -n "visuallyHidden" src/components/common.module.css`.

- [ ] **Step 4: Port the CSS.** Copy prototype `index.html` lines 2598-2640 at commit `0976cea` (get it with `git clone -q --depth 1 --branch datagoat https://github.com/concord-consortium/demos.git /tmp/demos && git -C /tmp/demos log -1 --format=%h` and confirm the hash is `0976cea`) into `QuickViewsGrid.module.css`, renaming kebab-case classes to camelCase (`.qv-grid` -> `.qvGrid`, `.qv-empty` -> `.qvEmpty`, `.qv-card` -> `.qvCard`, `.qv-top` -> `.qvTop`, `.qv-ic` -> `.qvIc`, `.qv-name` -> `.qvName`, `.qv-val` -> `.qvVal`, `.qv-spark-wrap` -> `.qvSparkWrap`, `.qv-foot` -> `.qvFoot`, `.qv-cad` -> `.qvCad`, `.qv-trend` -> `.qvTrend`, `.qv-trend.up` -> `.qvTrend.up`, and likewise `.down`, `.flat`). Keep every property value as-is, with these substitutions only:
  - `font-family: 'Barlow', sans-serif` -> `var(--font-body)`; `'Barlow Condensed', sans-serif` -> `var(--font-display)`.
  - `.qv-spark-wrap .track-spark-svg rect` / `rect.met` rules are dropped: the app's `MetricSparkline` colors bars through `Bars` with the `--below-goal` (`#4A7A5B`) and `--above-goal` (`#2ECC52`) tokens, which are the same values.
  - `.qv-spark-wrap svg { width: 100%; height: 30px; ... }` becomes `.qvSparkWrap svg { ... }` (tag selector inside a class scope, no `:global`).
  - Split one-line rules onto one property per line to match the repo's CSS style. No nesting.

- [ ] **Step 5: Run to verify pass**

Run: `npx vitest run src/components/dashboard/QuickViewsGrid.test.tsx`
Expected: PASS. If the `85%` assertion fails, print `formatMetricValue("sleepEfficiency", 85.28)` and adjust the expected string to the configured format; the series average is 85.28.

- [ ] **Step 6: Commit**

```bash
git add src/components/dashboard/QuickViewsGrid.*
git commit -m "feat(dashboard): Quick Views grid of cadence-aware metric cards [DGT-42]"
```

---

### Task 6: `DashboardChartCard` takes tracked metrics, saves `main`, jumps range

**Files:**
- Modify: `src/types/profile.ts:41-45`
- Modify: `src/components/dashboard/DashboardChartCard.tsx`
- Modify: `src/components/dashboard/DashboardChartCard.test.tsx`
- Modify: `src/components/customsTrackedFilter.test.tsx:234-290`

- [ ] **Step 1: Add `main` to the profile type**

```ts
  dashboardCharts?: {
    main?: DashboardChartSettings;
    health?: DashboardChartSettings;
    performance?: DashboardChartSettings;
    competition?: DashboardChartSettings;
  };
```

- [ ] **Step 2: Convert the card tests to the new props (red first).** At the top of `DashboardChartCard.test.tsx`, after the `ctx` mock, add:

```tsx
import { HEALTH_METRICS } from "../../metrics/healthMetrics";
import { PERFORMANCE_METRICS } from "../../metrics/performanceMetrics";
import { COMPETITION_METRICS } from "../../metrics/competitionMetrics";
import { ADDABLE_COMPETITION, ADDABLE_HEALTH, ADDABLE_PERFORMANCE } from "../../metrics/addableMetrics";
import { sectionFor } from "../../metrics/logSections";
import { resolveSchedule } from "../../types/metricSchedule";
import type { MetricType, TrackedMetric } from "../logs/useTrackedMetrics";

const DEFS = {
  health: [...HEALTH_METRICS, ...ADDABLE_HEALTH],
  performance: [...PERFORMANCE_METRICS, ...ADDABLE_PERFORMANCE],
  competition: [...COMPETITION_METRICS, ...ADDABLE_COMPETITION],
};

function trackedOf(type: MetricType, ids: string[]): TrackedMetric[] {
  return ids.map((id) => {
    const def = DEFS[type].find((m) => m.id === id);
    if (!def) throw new Error(`unknown ${type} metric ${id}`);
    const schedule = resolveSchedule(def.schedule);
    return { id, name: def.name, type, section: sectionFor(schedule), schedule, builtInDef: def };
  });
}
```

Then in every `<DashboardChartCard ... />` in the file, replace the pair `type="X"` + `trackedMetricIds={[...ids]}` with `tracked={trackedOf("X", [...ids])}`, and add the missing entry arrays so every render passes all three: `healthEntries={...} performanceEntries={[]} competitionEntries={[]}` (keep any existing entries prop value). Then apply these test changes:
  - Every persisted-settings fixture `dashboardCharts: { health: ... }` stays as-is (it now exercises the fallback).
  - Every `toHaveBeenCalledWith({ dashboardCharts: { health: {...} } })` becomes `{ dashboardCharts: { main: {...} } }` with the same inner object.
  - Delete the two tests about writing only the card's own section / not clobbering sibling sections (around lines 390-450, the ones using `dashboardCharts: { competition: ... }`), and add in their place:

```tsx
  it("reads main before health and writes only main", async () => {
    const user = userEvent.setup();
    const reset = setProfile({
      dashboardCharts: { main: { metric: "sleepTime" }, health: { metric: "hydration" } },
    });
    const { container } = render(
      <DashboardChartCard
        tracked={trackedOf("health", ["hydration", "sleepTime"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    expect(getSelect(container).value).toBe("sleepTime");
    await user.selectOptions(getSelect(container), "hydration");
    expect(ctx.updateProfile).toHaveBeenLastCalledWith({
      dashboardCharts: { main: { metric: "hydration", range: "7d" } },
    });
    reset();
  });

  it("lists metrics from every category in one dropdown", () => {
    const tracked = [...trackedOf("health", ["hydration"]), ...trackedOf("competition", ["goals"])];
    const { container } = render(
      <DashboardChartCard tracked={tracked} healthEntries={[]} performanceEntries={[]} competitionEntries={[]} />,
    );
    const labels = Array.from(getSelect(container).options).map((o) => o.textContent);
    expect(labels).toEqual(["Hydration", expect.stringMatching(/Goals/)]);
  });

  it("jumps the range when a monthly metric is picked, and saves it", async () => {
    const user = userEvent.setup();
    const monthly = { ...trackedOf("health", ["leanMass"])[0], schedule: { period: "monthly" as const } };
    const { container } = render(
      <DashboardChartCard
        tracked={[...trackedOf("health", ["hydration"]), monthly]}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
      />,
    );
    await user.selectOptions(getSelect(container), "leanMass");
    expect(ctx.updateProfile).toHaveBeenLastCalledWith({
      dashboardCharts: { main: { metric: "leanMass", range: "6mo" } },
    });
  });

  it("reports the effective selected metric to the parent", () => {
    const seen: string[] = [];
    render(
      <DashboardChartCard
        tracked={trackedOf("health", ["hydration", "sleepTime"])}
        healthEntries={[]}
        performanceEntries={[]}
        competitionEntries={[]}
        onSelectedChange={(id) => seen.push(id)}
      />,
    );
    expect(seen.at(-1)).toBe("hydration");
  });
```

  - The empty-state test (`"No tracked competition metrics"`) becomes `render(<DashboardChartCard tracked={[]} ... />)` expecting `"No tracked metrics."`.
  - Any assertion on the select's accessible label `"Health metric"` / `"Competition metric"` becomes `"Metric"`.

In `customsTrackedFilter.test.tsx`, delete the whole `describe("DashboardChartCard — customs respect tracked-IDs filter", ...)` block and the `DashboardChartCard` import: tracked-id filtering and ordering now happen in `useTrackedMetrics`, which the same file's `MetricsDataEntryLog` blocks already cover.

- [ ] **Step 3: Run to verify failure**

Run: `npx vitest run src/components/dashboard/DashboardChartCard.test.tsx`
Expected: FAIL (type errors / unknown `tracked` prop behavior).

- [ ] **Step 4: Implement.** In `DashboardChartCard.tsx`:
  - Props become:

```tsx
interface DashboardChartCardProps {
  tracked: TrackedMetric[];
  healthEntries: HealthEntry[];
  performanceEntries: PerformanceEntry[];
  competitionEntries: CompetitionEntry[];
  loading?: boolean;
  // The metric actually shown (after fallback), so the dashboard can leave
  // it out of the Quick Views grid.
  onSelectedChange?: (metricId: string) => void;
}
```

  - Delete the `allMetrics` registry selection, the `useCustomMetrics` call, and the `tracked` `useMemo` that resolved ids; the prop replaces them. Remove now-unused imports (`HEALTH_METRICS`, `COMPETITION_METRICS`, `PERFORMANCE_METRICS`, the `ADDABLE_*` imports, `useCustomMetrics`).
  - `const savedChart = profile?.dashboardCharts?.main ?? profile?.dashboardCharts?.health;`
  - `persistChart` writes `dashboardCharts: { main: { metric: metric?.id, range, ...patch } }`. Rewrite its comment to: "Writes only `main`, built from live local state (the profile snapshot lags a round-trip, so sourcing from it could write back a stale pick). Older per-section keys are left untouched."
  - After `const metric = ...`, add:

```tsx
  useEffect(() => {
    if (metric) onSelectedChange?.(metric.id);
  }, [metric?.id, onSelectedChange]);
```

  (add `useEffect` to the React import).
  - `useChartSeries({ type: metric?.type ?? "health", ... })` passing all three entry arrays.
  - Empty state: `<p className={css.emptyState}>No tracked metrics.</p>`.
  - `SelectField` `label="Metric"`; options use `Icon: m.builtInDef?.Icon ?? CustomMetricIcon`.
  - Select `onChange`:

```tsx
            onChange={(e) => {
              const nextId = e.target.value;
              const next = tracked.find((m) => m.id === nextId);
              const jump = next?.schedule ? rangeForPeriod(next.schedule.period) : undefined;
              setSelectedMetricId(nextId);
              if (jump) setRange(jump);
              persistChart({ metric: nextId, ...(jump ? { range: jump } : {}) });
            }}
```

  (import `rangeForPeriod` from `./TimeRangePicker`, `TrackedMetric` type from `../logs/useTrackedMetrics`).

- [ ] **Step 5: Run to verify pass**

Run: `npx vitest run src/components/dashboard/DashboardChartCard.test.tsx src/components/customsTrackedFilter.test.tsx`
Expected: PASS. `npx tsc -b` will still fail in `Dashboard.tsx` until Task 8; that is expected here.

- [ ] **Step 6: Commit**

```bash
git add src/types/profile.ts src/components/dashboard/DashboardChartCard.tsx src/components/dashboard/DashboardChartCard.test.tsx src/components/customsTrackedFilter.test.tsx
git commit -m "feat(dashboard): one chart card across categories, saved as main [DGT-42]"
```

---

### Task 7: `ActivityCalendar` counts every category

**Files:**
- Modify: `src/components/dashboard/ActivityCalendar.tsx`
- Modify: `src/components/dashboard/ActivityCalendar.test.tsx`

- [ ] **Step 1: Update tests (red).** In `ActivityCalendar.test.tsx`, replace the `TRACKED_HEALTH` constant with:

```tsx
import type { DayMetric } from "../../utils/healthCompleteness";

const TRACKED: DayMetric[] = ["hydration", "sleepTime", "sleepEfficiency", "protein", "leanMass", "availability"].map(
  (id) => ({ id, type: "health" as const, schedule: { period: "daily" as const } }),
);
```

In every `renderCalendar({...})` call, replace `type: "health", trackedMetricIds: TRACKED_HEALTH,` with `metrics: TRACKED, performanceEntries: [], competitionEntries: [],`. Add:

```tsx
  it("today reads 'all' only when due metrics in every category are filled", () => {
    const todayIso = toISO(dateAtOffset(HISTORY));
    const metrics: DayMetric[] = [
      { id: "hydration", type: "health", schedule: { period: "daily" } },
      { id: "fortyYardDash", type: "performance", schedule: { period: "daily" } },
    ];
    const health = [{ version: 1, date: todayIso, hydration: 3, availability: {} } as HealthEntry];
    const { container, rerender } = renderCalendar({
      metrics, healthEntries: health, performanceEntries: [], competitionEntries: [],
    });
    expect(container.textContent).toMatch(/\(today\): some metrics logged/);
    rerender(
      <MemoryRouter>
        <ActivityCalendar
          metrics={metrics}
          healthEntries={health}
          performanceEntries={[{ version: 1, date: todayIso, metrics: { fortyYardDash: 5.1 } } as PerformanceEntry]}
          competitionEntries={[]}
        />
      </MemoryRouter>,
    );
    expect(container.textContent).toMatch(/\(today\): all metrics logged/);
  });
```

(import `PerformanceEntry` alongside `HealthEntry`).

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/components/dashboard/ActivityCalendar.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement.** In `ActivityCalendar.tsx`:
  - Props:

```tsx
export interface ActivityCalendarProps {
  // Tracked metrics that render a row; each day counts the ones due that day.
  metrics: DayMetric[];
  healthEntries: HealthEntry[];
  performanceEntries: PerformanceEntry[];
  competitionEntries: CompetitionEntry[];
}
```

  - Build a `performanceByDate` map the same way as `healthByDate` / `competitionByDate`.
  - `buildWeeks(todayIso, metrics, healthByDate, performanceByDate, competitionByDate)`; inside the day loop replace the `if (type === "health") ... else ...` block with:

```tsx
    const state: CellState = dayChipState(metrics, d, {
      health: healthByDate.get(iso) ?? null,
      performance: performanceByDate.get(iso) ?? null,
      competition: competitionByDate.get(iso) ?? null,
    });
```

  - Delete the `type` prop and its uses: `colorClass` becomes `css.calHealth`; `calLabel` becomes `"Metrics Data Entry Log calendar"` (the prototype's label). Drop `.calCompetition` from `ActivityCalendar.module.css` if nothing else references it (`grep -rn calCompetition src`).
  - Update the `CellState` comment: "some" is no longer health-only.
  - Imports: `dayChipState, type DayMetric` from `../../utils/healthCompleteness`; drop `getChipState` and `scalarFilled` if unused.

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/components/dashboard/ActivityCalendar.test.tsx`
Expected: PASS.

- [ ] **Step 5: Remove `getChipState` if now unused.** Run `grep -rn "getChipState(" src`. If the only remaining hits are in `healthCompleteness.ts` and `healthCompleteness.test.ts` (Dashboard switches in Task 8, so re-run this check after Task 8 if Dashboard still shows), delete `getChipState` and its `describe` block. Before deleting, check the availability edge cases are covered elsewhere: `grep -n "availabilityFilled\|practiceHeld" src/metrics/metricAccessor.test.ts`. If they are not, move the availability cases from the deleted block into the `dayChipState` describe as health metric `{ id: "availability", type: "health", schedule: { period: "daily" } }` cases with the same entries and expected states.

- [ ] **Step 6: Commit**

```bash
git add src/components/dashboard/ActivityCalendar.* src/utils/healthCompleteness.ts src/utils/healthCompleteness.test.ts
git commit -m "feat(dashboard): calendar counts due metrics in every category [DGT-42]"
```

---

### Task 8: Dashboard layout, header count, and grid

**Files:**
- Modify: `src/components/dashboard/Dashboard.tsx`
- Modify: `src/components/dashboard/Dashboard.module.css`
- Modify: `src/components/dashboard/Dashboard.test.tsx`

- [ ] **Step 1: Extend the Dashboard test (red).** The DGT-92 test mocks contexts and stubs `DashboardChartCard`. Change the `DashboardChartCard` mock to record props, and add a `performance` / `competition` slot to `ctx`:

```tsx
const ctx = vi.hoisted(() => ({
  loadState: { status: "loaded" } as ProfileLoadState,
  health: { status: "loaded", entries: [] } as DataLoadState<HealthEntry>,
  performance: { status: "loaded", entries: [] } as DataLoadState<PerformanceEntry>,
  chartCards: [] as Array<{ tracked: Array<{ id: string }> }>,
}));

vi.mock("./DashboardChartCard", async () => {
  const { useEffect } = await vi.importActual<typeof import("react")>("react");
  return {
    DashboardChartCard: (props: { tracked: Array<{ id: string }>; onSelectedChange?: (id: string) => void }) => {
      ctx.chartCards.push(props);
      useEffect(() => props.onSelectedChange?.(props.tracked[0]?.id ?? ""), []);
      return null;
    },
  };
});
```

Update `useData` to return `performance: ctx.performance`, reset `ctx.performance` and `ctx.chartCards = []` in `beforeEach`, set `trackedPerformanceMetrics: ["fortyYardDash"]` where a test needs a performance metric, and add:

```tsx
  it("renders one chart card over every category and no per-category sections", () => {
    ctx.loadState = {
      status: "loaded",
      profile: { ...PROFILE, trackedHealthMetrics: ["hydration"], trackedCompetitionMetrics: ["goals"] },
    } as ProfileLoadState;
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(new Set(ctx.chartCards.map((p) => p.tracked.map((m) => m.id).join()))).toEqual(new Set(["hydration,goals"]));
    expect(screen.queryByText("Performance Data")).toBeNull();
    expect(screen.queryByText("Competition Data")).toBeNull();
  });

  it("leaves the main chart's metric out of the Quick Views grid", () => {
    ctx.loadState = {
      status: "loaded",
      profile: { ...PROFILE, trackedHealthMetrics: ["hydration", "sleepTime"] },
    } as ProfileLoadState;
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.queryByText(/^Hydration:/)).toBeNull();
    expect(screen.getByText(/^Sleep Time:/)).toBeTruthy();
  });

  it("header counts due metrics from every category", () => {
    ctx.loadState = {
      status: "loaded",
      profile: { ...PROFILE, trackedHealthMetrics: ["hydration"], trackedPerformanceMetrics: ["fortyYardDash"] },
    } as ProfileLoadState;
    const overrides = { fortyYardDash: { schedule: { period: "daily" as const } } };
    ctx.getOverride = (id: string) => overrides[id as keyof typeof overrides];
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByText("2 metrics")).toBeTruthy();
  });
```

For the last test, add `getOverride` to `ctx` (`getOverride: (() => undefined) as (id: string) => { schedule?: MetricSchedule } | undefined`), reset it in `beforeEach`, and point the `MetricOverridesContext` mock at `ctx.getOverride`. `useTrackedMetrics` reads `useUser`, `useCustomMetrics`, and `useMetricOverrides`, which the file already mocks. The status text renders the highlight in its own element, which is why the assertion matches `"2 metrics"` exactly; confirm with `grep -n "highlight" src/components/dashboard/DashLogHeader.tsx`.

The existing DGT-92 test stays and must pass unchanged in intent.

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/components/dashboard/Dashboard.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement.** In `Dashboard.tsx`:
  - Replace `storedHealthIds`, the `trackedPerformanceIds` / `trackedCompetitionIds` constants, the `HEALTH_DEFS` constant, and the `trackedHealthMetrics` / `trackedHealthIds` block with:

```tsx
  // Every tracked metric that renders a row, across all categories. Ids that
  // no longer resolve (removed or deleted metrics) are skipped by the hook.
  const tracked = useTrackedMetrics().filter(metricRendersRow);
  const [selectedId, setSelectedId] = useState<string>();
```

  - Header count over all categories:

```tsx
  const byDate = {
    health: new Map(healthEntries.map((e) => [e.date, e] as const)),
    performance: new Map(performanceEntries.map((e) => [e.date, e] as const)),
    competition: new Map(competitionEntries.map((e) => [e.date, e] as const)),
  };
  const typeById = new Map(tracked.map((m) => [m.id, m]));
  const wasLogged = (id: string, day: Date) => {
    const m = typeById.get(id);
    const entry = m ? byDate[m.type].get(toISO(day)) : undefined;
    return !!m && !!entry && isMetricFilled(m, entry);
  };
  const dueCount = metricsDueOn(tracked, today).length;
  const remainingCount = remainingToLog(tracked, today, wasLogged).length;
  const loggedOfDue = dueCount - remainingCount;
```

  Rename the uses of `healthDueCount` / `healthRemainingCount` / `healthLoggedOfDue` in the CTA copy block to the new names. Delete `competitionLoggedAny`, `todayCompetition`, `todayPerformance`, `performanceLoggedAny`, `performanceStatus`, `competitionStatus`.
  - Quick View items:

```tsx
  const quickViewItems = useMemo(
    () =>
      buildQuickViewItems(
        tracked.filter((m) => m.id !== selectedId),
        { healthEntries, performanceEntries, competitionEntries },
        profileKey,
      ),
    [tracked, selectedId, healthEntries, performanceEntries, competitionEntries, profileKey],
  );
```

  `profileKey`: compute it the way `DashboardChartCard` does (`profile ? \`${capitalizeGender(profile.gender)}/${capitalizeAthleteType(profile.athleteType)}\` : DEFAULT_PROFILE_KEY`). `tracked` must be memoized for the `useMemo` deps to work: wrap the filter as `const allTracked = useTrackedMetrics(); const tracked = useMemo(() => allTracked.filter(metricRendersRow), [allTracked]);`.
  - JSX inside `.screenContent`, replacing the three sections:

```tsx
        <div className={clsx(css.dashLogSection, css.dashHealthSection)}>
          <ActivityCalendar
            metrics={tracked}
            healthEntries={healthEntries}
            performanceEntries={performanceEntries}
            competitionEntries={competitionEntries}
          />
          <hr className={css.sectionRule} aria-hidden="true" />
          <div className={css.dashLogLabelRow}>
            <span className={css.sectionCalToday}>Health Data</span>
          </div>
          <DashLogHeader type="health" status={healthStatus} pre={healthPre} highlight={healthHighlight} post={healthPost} />
          <DashboardChartCard
            tracked={tracked}
            healthEntries={healthEntries}
            performanceEntries={performanceEntries}
            competitionEntries={competitionEntries}
            loading={health.status === "loading" || performance.status === "loading" || competition.status === "loading"}
            onSelectedChange={setSelectedId}
          />
        </div>

        <hr className={css.sectionRule} aria-hidden="true" />

        <div className={css.dashLogSection}>
          <QuickViewsGrid items={quickViewItems} />
        </div>

        <hr className={css.sectionRule} aria-hidden="true" />
```

  followed by the existing CODAP button block. Keep the "Health Data" label for now; the parity pass in Task 10 decides whether it matches the prototype (whose header reads from the same section).
  - Imports: add `useMemo, useState` from React, `clsx`, `useTrackedMetrics, metricRendersRow` from `../logs/useTrackedMetrics`, `isMetricFilled` from `../../metrics/metricAccessor`, `QuickViewsGrid, buildQuickViewItems` from `./QuickViewsGrid`, `capitalizeGender, capitalizeAthleteType` from `../../charts/chartSeries`, `DEFAULT_PROFILE_KEY` from `../../data/profileVariants`. Remove now-unused imports (`resolveSchedule`, `HEALTH_METRICS`, `ADDABLE_HEALTH`, `COMPETITION_METRICS`, `PERFORMANCE_METRICS`, `getChipState`, `MetricDefinition`, `ScheduledMetric`, `useCustomMetrics`, `useMetricOverrides`) as `npx tsc -b` reports them.
  - `Dashboard.module.css`: delete `.dashPerformanceSection` and `.dashCompetitionSection`.

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/components/dashboard && npx tsc -b`
Expected: PASS and no type errors. Then do Task 7 Step 5's `getChipState` check again.

- [ ] **Step 5: Full suite**

Run: `npx vitest run 2>&1 | grep -E "Test Files|Tests "`
Expected: only the 23 baseline failures.

- [ ] **Step 6: Commit**

```bash
git add -A src
git commit -m "feat(dashboard): single chart, Quick Views grid, all-category count [DGT-42]"
```

---

### Task 9: Style-parity tool

**Files:**
- Create: `parity.html`, `src/parity/quickViews.tsx`, `tools/style-parity/run.mjs`, `tools/style-parity/maps/quick-views.mjs`
- Modify: `package.json`, `.gitignore`

- [ ] **Step 1: Dependency, script, ignores**

```bash
npm install --save-dev playwright-core
npm pkg set scripts.parity="node tools/style-parity/run.mjs"
printf '%s\n' "tools/style-parity/.cache/" "tools/style-parity/out/" >> .gitignore
```

- [ ] **Step 2: Dev-only parity page.** `parity.html` (repo root):

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>DataGOAT style parity</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/parity/quickViews.tsx"></script>
  </body>
</html>
```

`src/parity/quickViews.tsx` (fixture values are filled in Step 4):

```tsx
import { createRoot } from "react-dom/client";
import "../index.css";
import dash from "../components/dashboard/Dashboard.module.css";
import { QuickViewsGrid, type QuickViewItem } from "../components/dashboard/QuickViewsGrid";
import { HEALTH_METRICS } from "../metrics/healthMetrics";

// Dev-only page for tools/style-parity: the real grid, fixed data, the
// dashboard's own containers. Not part of the production build.
const s = (...vals: Array<number | null>) => vals.map((value, i) => ({ date: `2026-11-${10 + i}`, value }));
const icon = (id: string) => HEALTH_METRICS.find((m) => m.id === id)?.Icon;

const ITEMS: QuickViewItem[] = [
  { id: "sleepTime", name: "Sleep Time", Icon: icon("sleepTime"), period: "daily", series: s(7.5, 8, null, 7, 8.5, 7.8, 8.2) },
];

createRoot(document.getElementById("root")!).render(
  <main>
    <div className={dash.screenContent}>
      <div className={dash.dashLogSection}>
        <QuickViewsGrid items={ITEMS} />
      </div>
    </div>
  </main>,
);
```

Check `vite build` still emits only `index.html`: `npx vite build --mode emulators 2>&1 | grep -i parity` should print nothing.

- [ ] **Step 3: Runner.** `tools/style-parity/run.mjs`:

```js
#!/usr/bin/env node
// Compares computed styles of prototype elements against the app's
// parity page. Usage: npm run parity -- <map> [--list]
// Requires `npm run dev` running (default http://localhost:5173).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const PROTOTYPE_REPO = "https://github.com/concord-consortium/demos.git";
const PROTOTYPE_SHA = "0976cea042266bbfaa7cc8c2169f86d1d88c8789";
const DEV_URL = process.env.PARITY_DEV_URL ?? "http://localhost:5173";
const WIDTHS = [375, 440];
const PROPS = [
  "font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing",
  "text-transform", "text-align", "white-space", "color", "background-color",
  "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
  "border-top-style", "border-top-color", "border-radius",
  "padding-top", "padding-right", "padding-bottom", "padding-left",
  "margin-top", "margin-right", "margin-bottom", "margin-left",
  "gap", "display", "flex-direction", "align-items", "justify-content", "align-self",
  "overflow", "-webkit-line-clamp", "opacity", "box-shadow",
];

const here = dirname(fileURLToPath(import.meta.url));
const [mapName, ...flags] = process.argv.slice(2);
if (!mapName) {
  console.error("usage: npm run parity -- <map> [--list]");
  process.exit(2);
}
const map = (await import(pathToFileURL(join(here, "maps", `${mapName}.mjs`)))).default;

function ensurePrototype() {
  const dir = join(here, ".cache", PROTOTYPE_SHA);
  if (!existsSync(join(dir, "index.html"))) {
    mkdirSync(dir, { recursive: true });
    const git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "inherit" });
    git("init", "-q");
    git("fetch", "-q", "--depth", "1", PROTOTYPE_REPO, PROTOTYPE_SHA);
    git("checkout", "-q", "FETCH_HEAD");
  }
  return pathToFileURL(join(dir, "index.html")).href;
}

async function snapshot(page, selector) {
  return page.$eval(
    selector,
    (el, props) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        text: el.textContent.trim().slice(0, 40),
        width: Math.round(r.width),
        height: Math.round(r.height),
        styles: Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)])),
      };
    },
    PROPS,
  );
}

const browser = await chromium.launch({ channel: "chrome" });
const outDir = join(here, "out", mapName);
mkdirSync(outDir, { recursive: true });
let failures = 0;

for (const width of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width, height: 1000 }, deviceScaleFactor: 2 });
  const proto = await ctx.newPage();
  await proto.goto(ensurePrototype());
  await proto.evaluate(map.prototypeSetup);
  await proto.waitForSelector(map.ready.prototype);
  const app = await ctx.newPage();
  await app.goto(`${DEV_URL}/${map.appPage}`);
  await app.waitForSelector(map.ready.app);
  await Promise.all([proto.evaluate(() => document.fonts.ready), app.evaluate(() => document.fonts.ready)]);

  if (flags.includes("--list")) {
    console.log(await proto.$$eval(map.listSelector, (els) => els.map((e) => e.innerText.replace(/\s+/g, " "))));
    break;
  }

  for (const pair of map.pairs) {
    const [p, a] = await Promise.all([snapshot(proto, pair.prototype), snapshot(app, pair.app)]);
    const allowed = new Set(pair.allow ?? []);
    const diffs = [];
    for (const prop of PROPS) {
      if (!allowed.has(prop) && p.styles[prop] !== a.styles[prop]) diffs.push([prop, p.styles[prop], a.styles[prop]]);
    }
    for (const dim of ["width", "height"]) {
      if (!allowed.has(dim) && Math.abs(p[dim] - a[dim]) > 1) diffs.push([dim, `${p[dim]}px`, `${a[dim]}px`]);
    }
    if (diffs.length) {
      failures += diffs.length;
      console.log(`\n[${width}px] ${pair.name}  (prototype "${p.text}" | app "${a.text}")`);
      console.table(diffs.map(([prop, prototype, app]) => ({ prop, prototype, app })));
    }
    await proto.locator(pair.prototype).first().screenshot({ path: join(outDir, `${width}-${pair.name}-prototype.png`) });
    await app.locator(pair.app).first().screenshot({ path: join(outDir, `${width}-${pair.name}-app.png`) });
  }
  await proto.locator(map.region.prototype).screenshot({ path: join(outDir, `${width}-region-prototype.png`) });
  await app.locator(map.region.app).screenshot({ path: join(outDir, `${width}-region-app.png`) });
  await ctx.close();
}

await browser.close();
console.log(failures ? `\n${failures} style difference(s). Screenshots: ${outDir}` : `\nNo differences. Screenshots: ${outDir}`);
process.exit(failures ? 1 : 0);
```

- [ ] **Step 4: Map and fixture alignment.** `tools/style-parity/maps/quick-views.mjs`:

```js
// Prototype Quick Views (index.html 2598-2640, 12967-13052) vs QuickViewsGrid.
// `allow` lists properties expected to differ, each with a reason.
const card = (n, el) => ({
  prototype: `#quick-views-grid .qv-card:nth-child(${n})${el ? ` .qv-${el}` : ""}`,
  app: `[class*="qvGrid"] > [class*="qvCard"]:nth-child(${n})${el ? ` [class*="qv${el[0].toUpperCase()}${el.slice(1)}"]` : ""}`,
});

export default {
  appPage: "parity.html",
  // The prototype's showScreen() is private to its IIFE, so activate the
  // dashboard screen directly (index.html 1364-1365) and render the grid
  // through the one function it exposes on window.
  prototypeSetup: () => {
    document.querySelectorAll(".screen.active").forEach((el) => el.classList.remove("active"));
    document.getElementById("dashboard-screen").classList.add("active");
    window.renderQuickViews();
  },
  ready: { prototype: "#quick-views-grid .qv-card", app: '[class*="qvCard"]' },
  listSelector: "#quick-views-grid .qv-card",
  region: { prototype: "#quick-views-grid", app: '[class*="qvGrid"]' },
  pairs: [
    { name: "grid", prototype: "#quick-views-grid", app: '[class*="qvGrid"]' },
    { name: "card", ...card(1) },
    { name: "top", ...card(1, "top") },
    { name: "icon", ...card(1, "ic") },
    { name: "name", ...card(1, "name") },
    { name: "value", ...card(1, "val"), allow: ["width"] },
    {
      name: "spark",
      prototype: "#quick-views-grid .qv-card:nth-child(1) .qv-spark-wrap",
      app: '[class*="qvGrid"] > [class*="qvCard"]:nth-child(1) [class*="qvSparkWrap"]',
    },
    { name: "foot", ...card(1, "foot") },
    { name: "trend", ...card(1, "trend"), allow: ["width"] },
  ],
};
```

With `npm run dev` running in another terminal, run `npm run parity -- quick-views --list`. It prints each prototype card's text (name, value, trend). Edit `ITEMS` in `src/parity/quickViews.tsx` so the app renders the same metrics in the same order with series chosen to produce the same value and trend text (for daily metrics, seven values whose mean formats to the printed value and whose halves give the printed trend). Matching text makes widths comparable; `allow: ["width"]` on value and trend covers residual digit-width differences.

- [ ] **Step 5: First run**

Run: `npm run parity -- quick-views`
Expected: the script runs end to end and prints either "No differences" or difference tables, and writes PNGs to `tools/style-parity/out/quick-views/`. Differences are expected at this point; Task 10 resolves them. If the prototype's grid comes back empty, its tracked-metric checkboxes may be unset until setup runs; open the cached `index.html` (`tools/style-parity/.cache/<sha>/index.html`), read `renderQuickViews` (lines 13022-13051), and extend `prototypeSetup` to check the default metrics' `.track-check` boxes before calling it.

- [ ] **Step 6: Commit**

```bash
git add parity.html src/parity tools/style-parity package.json package-lock.json .gitignore
git commit -m "chore(tools): computed-style parity check against the prototype [DGT-42]"
```

---

### Task 10: Parity pass (hand-check gate)

- [ ] **Step 1:** Run `npm run parity -- quick-views`. For each difference, fix `QuickViewsGrid.module.css` (or the component markup when the difference is structural, e.g. a missing wrapper) to match the prototype value. Re-run after each fix.
- [ ] **Step 2:** A difference that should stay (for example, the sparkline's bar recipe differing from the prototype's 1px empty-day baseline because the app reuses `Bars`) goes into that pair's `allow` list with a comment giving the reason.
- [ ] **Step 3:** When the run prints "No differences", commit:

```bash
git add src/components/dashboard/QuickViewsGrid.module.css src/components/dashboard/QuickViewsGrid.tsx tools/style-parity/maps/quick-views.mjs src/parity/quickViews.tsx
git commit -m "style(dashboard): match Quick Views to the prototype [DGT-42]"
```

- [ ] **Step 4: Stop and hand off to Leslie.** Show the final run output, the `allow` list with reasons, and the side-by-side PNGs (`open tools/style-parity/out/quick-views/440-region-*.png`). Do not push until Leslie has checked the dashboard on localhost and approves.

---

### Task 11: Wrap-up

- [ ] **Step 1:** `npx tsc -b && npx vitest run 2>&1 | grep -E "Test Files|Tests "` - no type errors, only the 23 baseline failures.
- [ ] **Step 2:** Run the `code-self-review` skill over the branch diff and fix what it finds.
- [ ] **Step 3:** Update `ARCHITECTURE.md` if it describes the three dashboard sections or the health-only calendar (`grep -n -i "dashboard\|calendar" ARCHITECTURE.md`), and add the parity tool to the Commands section of `CLAUDE.md`: "`npm run parity -- <map>` - compare computed styles against the pinned prototype (needs `npm run dev`; see `tools/style-parity/`)".
- [ ] **Step 4:** Commit docs: `git commit -m "docs: dashboard layout and parity tool [DGT-42]"`.
