# DGT-91 Hero Goals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an athlete add an optional hero goal (a name and a value) to any numeric metric, and draw it on the main graph, the detail page and the edit-sheet preview.

**Architecture:** The hero fields live next to `goalRaw`: on the per-user `MetricOverride` for built-ins, and on `CustomMetricDef` for customs. Both already flow into `MetricChartConfig` (through the override overlay and through `customDefToChartConfig`), so `MetricBarChart` reads the hero straight from its config. It widens the y-domain when the hero is off-axis and draws a `HeroGoalLine`. Because the quick-view sparkline doesn't use `MetricBarChart`, the cards are excluded with no extra code. The two chart pages add one screen-reader sentence each.

**Tech Stack:** React 19 + TypeScript, Vite, CSS Modules, Vitest + Testing Library (jsdom), Firestore.

**Spec:** `docs/superpowers/specs/2026-12-10-dgt-91-hero-goals-design.md`

**Conventions for every task**
- Run single test files with `npx vitest run <path>`.
- Comments: only where they state a why or constraint. No ticket numbers in comments or test names.
- `clsx` for any conditional className.
- Commit subjects use Conventional Commits with the key in brackets, e.g. `feat(charts): ... [DGT-91]`, and end with the `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` trailer. The per-task commit commands below predate this and show the old form.
- `src/test/setup.ts` runs `cleanup()` after each test; `globals` is false, so import `describe`/`it`/`expect`/`vi` from `vitest`.

---

## File map

| File | Change |
|---|---|
| `src/charts/metricChartConfig.ts` | `heroName`/`heroGoalRaw` on `MetricChartConfig` and `MetricOverrideFields`; `heroGoalOf()`; `stretchToInclude()`; `customDefToChartConfig` carries hero |
| `src/charts/HeroGoalLine.tsx` (new) | Dashed line plus name label |
| `src/charts/MetricBarChart.tsx` / `.module.css` | Stretch domain, render `HeroGoalLine` |
| `src/index.css` | `--hero-goal` token |
| `src/charts/chartSeries.ts` | `describeHeroGoal(metricId)` for screen-reader text |
| `src/components/dashboard/DashboardChartCard.tsx`, `src/charts/MetricDetail.tsx` | Add the hero sentence to the description |
| `src/types/metricOverrides.ts`, `src/contexts/MetricOverridesContext.tsx` | Fields, `fromDoc`, overlay, `saveOverride` |
| `src/types/customMetrics.ts`, `src/contexts/CustomMetricsContext.tsx` | Fields, `fromDoc`, `addMetric`, `updateMetric` patch type |
| `src/charts/previewSeries.ts` | `parseHeroGoal()`, shared by both forms |
| `src/components/tracking/MetricOverrideForm.tsx` | Hero fields, validation, preview |
| `src/components/tracking/CustomMetricForm.tsx` | Hero fields, validation, preview |
| `src/components/tracking/MetricChartPreview.tsx` | Describe the hero; describe the stretched axis |

---

### Task 1: Config fields, `heroGoalOf`, `stretchToInclude`

**Files:**
- Modify: `src/charts/metricChartConfig.ts`
- Modify: `src/types/customMetrics.ts`
- Test: `src/charts/metricChartConfig.test.ts`

- [ ] **Step 1: Add the fields to `CustomMetricDef`** (needed for the `customDefToChartConfig` test to type-check). In `src/types/customMetrics.ts`, after `avgDecimals?: number;`:

```ts
  // Optional hero goal: someone the athlete measures against. Shown only
  // when both are present. Numeric metrics only.
  heroName?: string;
  heroGoalRaw?: number;
```

- [ ] **Step 2: Write the failing tests.** Append to `src/charts/metricChartConfig.test.ts` (add `heroGoalOf`, `stretchToInclude` and `customDefToChartConfig` to the existing import from `./metricChartConfig` if they're not already imported):

```ts
describe("heroGoalOf", () => {
  it("returns the hero when both fields are set", () => {
    expect(heroGoalOf({ heroName: " Lamar Jackson ", heroGoalRaw: 4.34 })).toEqual({
      name: "Lamar Jackson",
      valueRaw: 4.34,
    });
  });

  it("returns undefined when either field is missing, blank, or non-finite", () => {
    expect(heroGoalOf({ heroName: "Lamar" })).toBeUndefined();
    expect(heroGoalOf({ heroGoalRaw: 4.34 })).toBeUndefined();
    expect(heroGoalOf({ heroName: "   ", heroGoalRaw: 4.34 })).toBeUndefined();
    expect(heroGoalOf({ heroName: "Lamar", heroGoalRaw: NaN })).toBeUndefined();
  });
});

describe("stretchToInclude", () => {
  const ascending = { yTopRaw: 10, yBottomRaw: 5 };
  const inverted = { yTopRaw: 1, yBottomRaw: 8 };

  it("leaves the axis alone when the value is on it", () => {
    expect(stretchToInclude(ascending, 7)).toBe(ascending);
    expect(stretchToInclude(ascending, 5)).toBe(ascending);
  });

  it("moves the nearer bound out to the value on an ascending axis", () => {
    expect(stretchToInclude(ascending, 4.34)).toEqual({ yTopRaw: 10, yBottomRaw: 4.34 });
    expect(stretchToInclude(ascending, 12)).toEqual({ yTopRaw: 12, yBottomRaw: 5 });
  });

  it("moves the nearer bound out to the value on an inverted axis", () => {
    expect(stretchToInclude(inverted, 0.5)).toEqual({ yTopRaw: 0.5, yBottomRaw: 8 });
    expect(stretchToInclude(inverted, 9)).toEqual({ yTopRaw: 1, yBottomRaw: 9 });
  });
});

describe("customDefToChartConfig — hero", () => {
  const def = {
    id: "c_dash",
    ownerId: "u1",
    name: "Dash",
    metricType: "performance" as const,
    primitive: "numeric" as const,
    inputType: "numeric" as const,
    unit: "s",
    goalRaw: 5,
    yTopRaw: 8,
    yBottomRaw: 4.5,
    referenceUrl: "",
    createdAt: 0,
    updatedAt: 0,
  };

  it("carries the hero fields", () => {
    const config = customDefToChartConfig({ ...def, heroName: "Lamar", heroGoalRaw: 4.34 });
    expect(config.heroName).toBe("Lamar");
    expect(config.heroGoalRaw).toBe(4.34);
  });

  it("drops a non-finite hero value", () => {
    const config = customDefToChartConfig({ ...def, heroName: "Lamar", heroGoalRaw: NaN });
    expect(config.heroGoalRaw).toBeUndefined();
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/charts/metricChartConfig.test.ts`
Expected: FAIL — `heroGoalOf` / `stretchToInclude` are not exported.

- [ ] **Step 4: Implement.** In `src/charts/metricChartConfig.ts`:

Add to `MetricChartConfig`, after `goalRaw?: number;`:

```ts
  // Optional hero goal, drawn as a separate reference line. Only the
  // student sets these (override or custom def); no built-in default.
  heroName?: string;
  heroGoalRaw?: number;
```

Widen `MetricOverrideFields`:

```ts
// Partial chart-config override for a built-in metric: the fields the
// student can edit. Everything else (formatValue, inverted, random,
// unit, ...) is inherited from the metric's base config.
export type MetricOverrideFields = Partial<
  Pick<
    MetricChartConfig,
    "goalRaw" | "yTopRaw" | "yBottomRaw" | "heroName" | "heroGoalRaw"
  >
>;
```

After `isOnAxis`, add:

```ts
export interface HeroGoal {
  name: string;
  valueRaw: number;
}

export function heroGoalOf(
  config: Pick<MetricChartConfig, "heroName" | "heroGoalRaw">,
): HeroGoal | undefined {
  const name = config.heroName?.trim();
  const valueRaw = config.heroGoalRaw;
  if (!name || valueRaw === undefined || !Number.isFinite(valueRaw)) return undefined;
  return { name, valueRaw };
}

// The axis widened just enough to include `value`, keeping its
// orientation. Returns the same object when `value` is already on it.
export function stretchToInclude<
  T extends Pick<MetricChartConfig, "yTopRaw" | "yBottomRaw">,
>(config: T, value: number): T {
  if (isOnAxis(value, config)) return config;
  const low = Math.min(config.yTopRaw, config.yBottomRaw);
  const bound = value < low ? low : Math.max(config.yTopRaw, config.yBottomRaw);
  return config.yTopRaw === bound
    ? { ...config, yTopRaw: value }
    : { ...config, yBottomRaw: value };
}
```

In `customDefToChartConfig`, after the `const goalRaw = ...` line:

```ts
  const heroGoalRaw = Number.isFinite(def.heroGoalRaw) ? def.heroGoalRaw : undefined;
```

and in the returned object, after `goalRaw,`:

```ts
    heroName: def.heroName,
    heroGoalRaw,
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/charts/metricChartConfig.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/charts/metricChartConfig.ts src/charts/metricChartConfig.test.ts src/types/customMetrics.ts
git commit -m "DGT-91: Hero goal fields on chart config with axis stretch helper"
```

---

### Task 2: `HeroGoalLine` component

**Files:**
- Create: `src/charts/HeroGoalLine.tsx`
- Modify: `src/charts/MetricBarChart.module.css`
- Modify: `src/index.css`
- Test: `src/charts/HeroGoalLine.test.tsx`

- [ ] **Step 1: Write the failing test** — `src/charts/HeroGoalLine.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { HeroGoalLine } from "./HeroGoalLine";
import type { ChartGeom } from "./chartGeom";

const geom: ChartGeom = {
  plotLeft: 56,
  plotTop: 0,
  plotRight: 312,
  plotBottom: 152,
  plotWidth: 256,
  plotHeight: 152,
};

function renderLine(props: Partial<React.ComponentProps<typeof HeroGoalLine>> = {}) {
  return render(
    <svg>
      <HeroGoalLine name="Lamar Jackson" y={80} geom={geom} {...props} />
    </svg>,
  );
}

describe("HeroGoalLine", () => {
  it("draws a dashed line across the plot with the name above it at the right", () => {
    const { container } = renderLine();
    const line = container.querySelector('line[class*="heroLine"]')!;
    expect(line.getAttribute("x1")).toBe("56");
    expect(line.getAttribute("x2")).toBe("312");
    expect(line.getAttribute("y1")).toBe("80");
    const label = container.querySelector('text[class*="heroLabel"]')!;
    expect(label.textContent).toBe("Lamar Jackson");
    expect(label.getAttribute("text-anchor")).toBe("end");
    expect(Number(label.getAttribute("y"))).toBeLessThan(80);
  });

  it("puts the label below the line when there is no room above the plot top", () => {
    const { container } = renderLine({ y: 4 });
    const label = container.querySelector('text[class*="heroLabel"]')!;
    expect(Number(label.getAttribute("y"))).toBeGreaterThan(4);
  });

  it("puts the label below the line when the goal line sits just above it", () => {
    const { container } = renderLine({ y: 80, goalY: 74 });
    const label = container.querySelector('text[class*="heroLabel"]')!;
    expect(Number(label.getAttribute("y"))).toBeGreaterThan(80);
  });

  it("truncates a long name with an ellipsis and keeps the full name in a title", () => {
    const long = "A".repeat(40);
    const { container } = renderLine({ name: long });
    const label = container.querySelector('text[class*="heroLabel"]')!;
    expect(label.textContent!.endsWith("…")).toBe(true);
    expect(label.textContent!.length).toBeLessThan(long.length);
    expect(container.querySelector("title")!.textContent).toBe(long);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/charts/HeroGoalLine.test.tsx`
Expected: FAIL — cannot resolve `./HeroGoalLine`.

- [ ] **Step 3: Implement.** `src/charts/HeroGoalLine.tsx`:

```tsx
import type { ChartGeom } from "./chartGeom";
import css from "./MetricBarChart.module.css";

export interface HeroGoalLineProps {
  name: string;
  y: number;
  geom: ChartGeom;
  // The regular goal line's y, when drawn. A goal line just above the
  // hero line would run through the label, so the label moves below.
  goalY?: number;
}

// Label metrics for 11px Barlow Condensed.
const LABEL_H = 12;
const LABEL_GAP = 3;
const CHAR_W = 5.5;
// The goal badge sits at the left, so the label keeps to the right half.
const MAX_LABEL_FRACTION = 0.5;

export function HeroGoalLine({ name, y, geom, goalY }: HeroGoalLineProps) {
  const maxChars = Math.max(
    1,
    Math.floor((geom.plotWidth * MAX_LABEL_FRACTION) / CHAR_W),
  );
  const shown = name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;
  const aboveTop = y - LABEL_GAP - LABEL_H;
  const goalInTheWay = goalY !== undefined && goalY < y && goalY >= aboveTop;
  const below = aboveTop < geom.plotTop || goalInTheWay;
  const labelY = below ? y + LABEL_GAP + LABEL_H - 2 : y - LABEL_GAP;
  return (
    <g>
      <line
        className={css.heroLine}
        x1={geom.plotLeft}
        x2={geom.plotRight}
        y1={y}
        y2={y}
      />
      {/* <title> is a sibling, not a child, of <text>: inside it, the
          full name would join the truncated one in the text content. */}
      <g>
        <title>{name}</title>
        <text
          className={css.heroLabel}
          x={geom.plotRight}
          y={labelY}
          textAnchor="end"
        >
          {shown}
        </text>
      </g>
    </g>
  );
}
```

Append to `src/charts/MetricBarChart.module.css`:

```css
/* Dashed so it reads as distinct from the solid goal line without color. */
.heroLine {
  stroke: var(--hero-goal);
  stroke-width: 1.5;
  stroke-dasharray: 6 4;
}

.heroLabel {
  fill: var(--hero-goal);
  font-size: 11px;
}
```

In `src/index.css`, in the `:root` block right after `--below-goal`:

```css
  --hero-goal: #FF9F43;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/charts/HeroGoalLine.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/charts/HeroGoalLine.tsx src/charts/HeroGoalLine.test.tsx src/charts/MetricBarChart.module.css src/index.css
git commit -m "DGT-91: HeroGoalLine component"
```

---

### Task 3: Draw the hero in `MetricBarChart`

**Files:**
- Modify: `src/charts/MetricBarChart.tsx`
- Test: `src/charts/MetricBarChart.test.tsx`

- [ ] **Step 1: Write the failing tests.** Append to `src/charts/MetricBarChart.test.tsx`:

```tsx
describe("MetricBarChart — hero goal", () => {
  const base = getBaseMetricChartConfig("sleepEfficiency");

  it("draws no hero line without a hero", () => {
    const { container } = renderInSvg(
      <MetricBarChart metricId="sleepEfficiency" data={sampleData} rangeKey="7d"
        width={320} height={180} config={base} />,
    );
    expect(container.querySelector('line[class*="heroLine"]')).toBeNull();
  });

  it("draws the hero line and name on top of the goal line", () => {
    const { container } = renderInSvg(
      <MetricBarChart metricId="sleepEfficiency" data={sampleData} goalRaw={75}
        rangeKey="7d" width={320} height={180}
        config={{ ...base, heroName: "Coach", heroGoalRaw: 90 }} />,
    );
    const lines = Array.from(container.querySelectorAll("line"));
    const goalIdx = lines.findIndex((l) => l.getAttribute("class")?.includes("goalLine"));
    const heroIdx = lines.findIndex((l) => l.getAttribute("class")?.includes("heroLine"));
    expect(heroIdx).toBeGreaterThan(goalIdx);
    expect(container.querySelector('text[class*="heroLabel"]')!.textContent).toBe("Coach");
  });

  it("stretches the axis to an off-axis hero and labels the new bound", () => {
    const { container } = renderInSvg(
      <MetricBarChart metricId="sleepEfficiency" data={sampleData} rangeKey="7d"
        width={320} height={180}
        config={{ ...base, heroName: "Coach", heroGoalRaw: 120 }} />,
    );
    const txts = Array.from(container.querySelectorAll("text")).map((t) => t.textContent);
    expect(txts).toContain("120%");
    expect(txts).not.toContain("100%");
    // The hero sits at the new top of the plot.
    expect(container.querySelector('line[class*="heroLine"]')!.getAttribute("y1")).toBe("0");
  });

  it("does not stretch the axis when the hero is on it", () => {
    const { container } = renderInSvg(
      <MetricBarChart metricId="sleepEfficiency" data={sampleData} rangeKey="7d"
        width={320} height={180}
        config={{ ...base, heroName: "Coach", heroGoalRaw: 90 }} />,
    );
    const txts = Array.from(container.querySelectorAll("text")).map((t) => t.textContent);
    expect(txts).toContain("100%");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/charts/MetricBarChart.test.tsx`
Expected: the three hero tests that expect a line or a stretch FAIL; "draws no hero line" passes.

- [ ] **Step 3: Implement.** In `src/charts/MetricBarChart.tsx`:

Extend the import from `./metricChartConfig` with `heroGoalOf` and `stretchToInclude`, and add `import { HeroGoalLine } from "./HeroGoalLine";`.

Replace

```ts
  const config = configProp ?? getMetricChartConfig(metricId);
```

with

```ts
  const baseConfig = configProp ?? getMetricChartConfig(metricId);
  const hero = heroGoalOf(baseConfig);
  // The axis grows to include an off-axis hero; a goal stays clipped to
  // the axis instead (see the goal line below).
  const config = hero ? stretchToInclude(baseConfig, hero.valueRaw) : baseConfig;
```

Right after the goal `<If>` block, and before the average badge's `<If>`, add:

```tsx
      <If condition={hero !== undefined}>
        <HeroGoalLine
          name={hero!.name}
          y={yScale(hero!.valueRaw)}
          geom={geom}
          goalY={
            goalRaw !== undefined && isOnAxis(goalRaw, config)
              ? yScale(goalRaw)
              : undefined
          }
        />
      </If>
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/charts`
Expected: PASS. This includes the existing `MetricSparkline` tests, which confirm the cards are unaffected.

- [ ] **Step 5: Commit**

```bash
git add src/charts/MetricBarChart.tsx src/charts/MetricBarChart.test.tsx
git commit -m "DGT-91: Draw the hero goal on the bar chart and stretch its axis"
```

---

### Task 4: Persist hero fields for built-ins

**Files:**
- Modify: `src/types/metricOverrides.ts`
- Modify: `src/contexts/MetricOverridesContext.tsx`
- Test: `src/contexts/MetricOverridesContext.test.tsx`

- [ ] **Step 1: Write the failing tests.** Append inside `describe("MetricOverridesProvider", ...)` (it reuses the file's `captureSave()` and `setDocSpy`):

```tsx
  it("saveOverride writes a hero name and value", async () => {
    setDocSpy.mockClear();
    const save = captureSave();
    await save()("fortyYardDash", { heroName: "Lamar Jackson", heroGoalRaw: 4.34 });
    const payload = setDocSpy.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.heroName).toBe("Lamar Jackson");
    expect(payload.heroGoalRaw).toBe(4.34);
  });

  it("saveOverride writes deleteField() for a null hero (clearing)", async () => {
    setDocSpy.mockClear();
    const save = captureSave();
    await save()("fortyYardDash", { heroName: null, heroGoalRaw: null });
    const payload = setDocSpy.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.heroName).toBe(DELETE_SENTINEL);
    expect(payload.heroGoalRaw).toBe(DELETE_SENTINEL);
  });
```

Append inside `describe("MetricOverridesContext.fromDoc", ...)`:

```tsx
  it("reads a hero, dropping a blank name or non-numeric value", () => {
    expect(fromDoc("fortyYardDash", { heroName: "Lamar", heroGoalRaw: 4.34 }))
      .toMatchObject({ heroName: "Lamar", heroGoalRaw: 4.34 });
    const bad = fromDoc("fortyYardDash", { heroName: "  ", heroGoalRaw: "4" });
    expect(bad.heroName).toBeUndefined();
    expect(bad.heroGoalRaw).toBeUndefined();
  });
```

`DELETE_SENTINEL` is the object the file's `deleteField` mock already returns.

Also add a test that the overlay carries the hero, next to "registers the chart-config overlay for seeded overrides" and copying its render shape:

```tsx
  it("registers the hero in the chart-config overlay", () => {
    render(
      <MetricOverridesProvider
        initialOverrides={[{
          id: "fortyYardDash", ownerId: "u1", metricId: "fortyYardDash",
          heroName: "Lamar", heroGoalRaw: 4.34, createdAt: 0, updatedAt: 0,
        }]}
      >
        <div />
      </MetricOverridesProvider>,
    );
    expect(getMetricOverride("fortyYardDash")).toMatchObject({
      heroName: "Lamar",
      heroGoalRaw: 4.34,
    });
  });
```

(Import `getMetricOverride` from `../charts/metricChartConfig` if the file doesn't already.)

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/contexts/MetricOverridesContext.test.tsx`
Expected: FAIL. There are also TS errors on `heroName` in the patch, which vitest doesn't block on; the runtime assertions fail.

- [ ] **Step 3: Implement.**

`src/types/metricOverrides.ts`: after `yBottomRaw?: number;`:

```ts
  heroName?: string;
  heroGoalRaw?: number;
```

`src/contexts/MetricOverridesContext.tsx`:

In `MetricOverridePatch`, after `yBottomRaw`:

```ts
  // Same set / null = clear / omit = untouched convention as the axis.
  heroName?: string | null;
  heroGoalRaw?: number | null;
```

In `fromDoc`, after `yBottomRaw`:

```ts
    heroName:
      typeof data.heroName === "string" && data.heroName.trim() !== ""
        ? data.heroName
        : undefined,
    heroGoalRaw: finiteOrUndefined(data.heroGoalRaw),
```

In `buildOverlay`, after the `yBottomRaw` line:

```ts
    if (o.heroName !== undefined) fields.heroName = o.heroName;
    if (o.heroGoalRaw !== undefined) fields.heroGoalRaw = o.heroGoalRaw;
```

Update its comment to "carrying only the fields that are set". It no longer only carries finite numbers.

In `saveOverride`, after the `yBottomRaw` block:

```ts
      if (patch.heroName === null) {
        payload.heroName = deleteField();
      } else if (patch.heroName !== undefined) {
        payload.heroName = patch.heroName;
      }
      if (patch.heroGoalRaw === null) {
        payload.heroGoalRaw = deleteField();
      } else if (Number.isFinite(patch.heroGoalRaw)) {
        payload.heroGoalRaw = patch.heroGoalRaw;
      }
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/contexts/MetricOverridesContext.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/types/metricOverrides.ts src/contexts/MetricOverridesContext.tsx src/contexts/MetricOverridesContext.test.tsx
git commit -m "DGT-91: Store hero goals on metric overrides"
```

---

### Task 5: Persist hero fields for customs

**Files:**
- Modify: `src/contexts/CustomMetricsContext.tsx`
- Test: `src/contexts/CustomMetricsContext.test.tsx`

- [ ] **Step 1: Write the failing test.** Append inside `describe("CustomMetricsContext.fromDoc", ...)`:

```tsx
  it("reads a hero, dropping a blank name or null value", () => {
    const def = fromDoc("c_x", { name: "Dash", heroName: "Lamar", heroGoalRaw: 4.34 });
    expect(def.heroName).toBe("Lamar");
    expect(def.heroGoalRaw).toBe(4.34);
    const bad = fromDoc("c_x", { name: "Dash", heroName: " ", heroGoalRaw: null });
    expect(bad.heroName).toBeUndefined();
    expect(bad.heroGoalRaw).toBeUndefined();
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/contexts/CustomMetricsContext.test.tsx`
Expected: FAIL — `heroName` is undefined.

- [ ] **Step 3: Implement.** In `src/contexts/CustomMetricsContext.tsx`:

In `fromDoc`, after `goalRaw`:

```ts
    heroName:
      typeof data.heroName === "string" && data.heroName.trim() !== ""
        ? data.heroName
        : undefined,
    heroGoalRaw: data.heroGoalRaw == null ? undefined : Number(data.heroGoalRaw),
```

In `addMetric`'s write payload, after the `goalRaw` line:

```ts
      if (def.heroName !== undefined) writePayload.heroName = def.heroName;
      if (def.heroGoalRaw !== undefined) writePayload.heroGoalRaw = def.heroGoalRaw;
```

Widen the `updateMetric` patch type so a hero can be cleared with `null`. The loop already turns `null` into `deleteField()`:

```ts
  updateMetric: (
    id: string,
    patch: Partial<
      Omit<
        CustomMetricDef,
        | "id" | "ownerId" | "createdAt" | "updatedAt"
        | "timePrecision" | "heroName" | "heroGoalRaw"
      >
    > & {
      timePrecision?: CustomMetricDef["timePrecision"] | null;
      heroName?: string | null;
      heroGoalRaw?: number | null;
    },
  ) => Promise<void>;
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/contexts/CustomMetricsContext.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/contexts/CustomMetricsContext.tsx src/contexts/CustomMetricsContext.test.tsx
git commit -m "DGT-91: Store hero goals on custom metric definitions"
```

---

### Task 6: Screen-reader sentence on the chart pages

**Files:**
- Modify: `src/charts/chartSeries.ts`
- Modify: `src/components/dashboard/DashboardChartCard.tsx`
- Modify: `src/charts/MetricDetail.tsx`
- Test: `src/charts/chartSeries.test.ts`, `src/components/dashboard/DashboardChartCard.test.tsx`

- [ ] **Step 1: Write the failing tests.**

In `src/charts/chartSeries.test.ts` (it already imports `setMetricOverrides`; add `describeHeroGoal` to the `./chartSeries` import):

```ts
describe("describeHeroGoal", () => {
  afterEach(() => setMetricOverrides({}));

  it("names the hero and formats the value with the metric's unit", () => {
    setMetricOverrides({ leanMass: { heroName: "Coach", heroGoalRaw: 70 } });
    expect(describeHeroGoal("leanMass")).toBe("Hero goal: Coach, 70 kg.");
  });

  it("returns null without a hero", () => {
    setMetricOverrides({});
    expect(describeHeroGoal("leanMass")).toBeNull();
  });
});
```

(Add `afterEach` to the vitest import if it's missing.)

In `src/components/dashboard/DashboardChartCard.test.tsx`, add `import { setMetricOverrides } from "../../charts/metricChartConfig";` and:

```tsx
  it("adds the hero goal to the chart description", () => {
    setMetricOverrides({ leanMass: { heroName: "Coach", heroGoalRaw: 70 } });
    try {
      const { container } = render(
        <Card
          tracked={trackedOf("health", ["leanMass"])}
          healthEntries={[]}
          performanceEntries={[]}
          competitionEntries={[]}
        />,
      );
      expect(getSvgDesc(container)).toContain("Hero goal: Coach, 70 kg.");
    } finally {
      setMetricOverrides({});
    }
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/charts/chartSeries.test.ts src/components/dashboard/DashboardChartCard.test.tsx`
Expected: FAIL — `describeHeroGoal` is not exported.

- [ ] **Step 3: Implement.** In `src/charts/chartSeries.ts`, add `heroGoalOf` to the `./metricChartConfig` import, and after `formatMetricValue`:

```ts
// The hero goal as the chart's screen-reader text says it, or null.
export function describeHeroGoal(metricId: string): string | null {
  const hero = heroGoalOf(getMetricChartConfig(metricId));
  return hero
    ? `Hero goal: ${hero.name}, ${formatMetricValue(metricId, hero.valueRaw)}.`
    : null;
}
```

In `src/components/dashboard/DashboardChartCard.tsx`, import `describeHeroGoal` from the same module as `lookupGoalLine`, and insert into the description array right after the goal entry:

```ts
        describeHeroGoal(metric.id),
```

In `src/charts/MetricDetail.tsx`, import `describeHeroGoal` alongside `lookupGoalLine`, and in `composeDescription` insert after the goal entry:

```ts
    describeHeroGoal(metric.id),
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/charts src/components/dashboard`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/charts/chartSeries.ts src/charts/chartSeries.test.ts src/components/dashboard/DashboardChartCard.tsx src/components/dashboard/DashboardChartCard.test.tsx src/charts/MetricDetail.tsx
git commit -m "DGT-91: Describe the hero goal to screen readers"
```

---

### Task 7: `parseHeroGoal` and the preview description

**Files:**
- Modify: `src/charts/previewSeries.ts`
- Modify: `src/components/tracking/MetricChartPreview.tsx`
- Test: `src/charts/previewSeries.test.ts`, `src/components/tracking/MetricChartPreview.test.tsx`

- [ ] **Step 1: Write the failing tests.**

`src/charts/previewSeries.test.ts` (add `parseHeroGoal` to the import):

```ts
describe("parseHeroGoal", () => {
  it("returns undefined when both are blank", () => {
    expect(parseHeroGoal("  ", "")).toBeUndefined();
  });

  it("returns the trimmed name and the value", () => {
    expect(parseHeroGoal(" Lamar ", "4.34")).toEqual({ heroName: "Lamar", heroGoalRaw: 4.34 });
  });

  it("names the missing half", () => {
    expect(() => parseHeroGoal("Lamar", "")).toThrow("Add the hero's goal.");
    expect(() => parseHeroGoal("", "4.34")).toThrow("Add the hero's name.");
  });

  it("rejects a value that isn't a number", () => {
    expect(() => parseHeroGoal("Lamar", "abc")).toThrow("Hero goal must be a number.");
  });
});
```

`src/components/tracking/MetricChartPreview.test.tsx`, inside `describe("MetricChartPreview", ...)` (it uses the file's `renderPreview`, `sleepEff` and `sleepEffAverage`):

```tsx
  it("describes the hero and the axis stretched to reach it", () => {
    const region = renderPreview(85, { ...sleepEff, heroName: "Coach", heroGoalRaw: 120 });
    expect(
      within(region).getByRole("img", { name: "Sleep Efficiency chart preview" }),
    ).toHaveAccessibleDescription(
      `Sample data. Goal 85%, hero goal Coach 120%, average ${sleepEffAverage()}, y-axis from 0% to 120%.`,
    );
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/charts/previewSeries.test.ts src/components/tracking/MetricChartPreview.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement.**

Append to `src/charts/previewSeries.ts`:

```ts
export const HERO_NAME_MAX = 40;

// The hero typed on an edit form: undefined when both fields are blank,
// otherwise both are required. Throws the message to show the user.
export function parseHeroGoal(
  nameText: string,
  valueText: string,
): { heroName: string; heroGoalRaw: number } | undefined {
  const heroName = nameText.trim();
  const valueBlank = valueText.trim() === "";
  if (!heroName && valueBlank) return undefined;
  if (!heroName) throw new Error("Add the hero's name.");
  if (valueBlank) throw new Error("Add the hero's goal.");
  const heroGoalRaw = parseOptionalNumber(valueText);
  if (heroGoalRaw === undefined) throw new Error("Hero goal must be a number.");
  return { heroName, heroGoalRaw };
}
```

In `src/components/tracking/MetricChartPreview.tsx`:
- Import `heroGoalOf` and `stretchToInclude` from `../../charts/metricChartConfig`.
- Change the component comment's last sentence from "The axis is never stretched to fit the goal; a note says when the goal is outside it." to "The axis is stretched for a hero goal but never for the goal; a note says when the goal is outside it."
- After `const labelId = ...`/`range` state, add:

```ts
  const hero = heroGoalOf(config);
  // What MetricBarChart will actually draw, so the description matches.
  const shownConfig = hero ? stretchToInclude(config, hero.valueRaw) : config;
```

- Use `shownConfig` in place of `config` in `isOnAxis(goal, config)` and in the y-axis part (`fmt(shownConfig.yBottomRaw)` / `fmt(shownConfig.yTopRaw)`).
- Insert into `parts`, after the goal entry:

```ts
    hero ? `hero goal ${hero.name} ${withUnit(hero.valueRaw)}` : null,
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/charts/previewSeries.test.ts src/components/tracking/MetricChartPreview.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/charts/previewSeries.ts src/charts/previewSeries.test.ts src/components/tracking/MetricChartPreview.tsx src/components/tracking/MetricChartPreview.test.tsx
git commit -m "DGT-91: Parse the hero on edit forms and describe it in the preview"
```

---

### Task 8: Hero fields on the built-in edit sheet

**Files:**
- Modify: `src/components/tracking/MetricOverrideForm.tsx`
- Test: `src/components/tracking/MetricOverrideForm.test.tsx`

- [ ] **Step 1: Write the failing tests.**

In `OVERRIDE_FORM_ORDER`, after the `"Goal"` entry, add:

```ts
  ["Hero", () => screen.getByLabelText("Hero (optional)")],
  ["Hero goal", () => screen.getByLabelText("Hero goal (optional)")],
```

Append in `describe("MetricOverrideForm", ...)`:

```tsx
  it("saves a hero name and value", async () => {
    mockedSetDoc.mockClear();
    renderForm(leanMass);
    fireEvent.change(screen.getByLabelText("Hero (optional)"), { target: { value: " Coach " } });
    fireEvent.change(screen.getByLabelText("Hero goal (optional)"), { target: { value: "70" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith("/setup/tracking"));
    const payload = mockedSetDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.heroName).toBe("Coach");
    expect(payload.heroGoalRaw).toBe(70);
  });

  it("clears a saved hero when both fields are emptied", async () => {
    mockedSetDoc.mockClear();
    renderForm(leanMass, [{
      id: "leanMass", ownerId: "u1", metricId: "leanMass",
      goalRaw: 70, heroName: "Coach", heroGoalRaw: 72, createdAt: 1, updatedAt: 1,
    }]);
    expect(screen.getByLabelText("Hero (optional)")).toHaveValue("Coach");
    fireEvent.change(screen.getByLabelText("Hero (optional)"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Hero goal (optional)"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalled());
    const payload = mockedSetDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.heroName).toEqual({ __delete: true });
    expect(payload.heroGoalRaw).toEqual({ __delete: true });
  });

  it("asks for the missing half of a hero", () => {
    renderForm(leanMass);
    fireEvent.change(screen.getByLabelText("Hero (optional)"), { target: { value: "Coach" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Add the hero's goal.")).toBeInTheDocument();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it("rejects a hero value outside the metric's range", () => {
    const sleepEfficiency = HEALTH_METRICS.find((m) => m.id === "sleepEfficiency")!;
    renderForm(sleepEfficiency);
    fireEvent.change(screen.getByLabelText("Hero (optional)"), { target: { value: "Coach" } });
    fireEvent.change(screen.getByLabelText("Hero goal (optional)"), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Hero goal must be between 0 and 100.")).toBeInTheDocument();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it("renders the hero goal as a time input for a time metric", () => {
    renderForm(fortyYardDash);
    expect(timeGroup("Hero goal (optional)")).toBeInTheDocument();
  });

  it("shows the typed hero in the preview", () => {
    renderForm(leanMass);
    fireEvent.change(screen.getByLabelText("Hero (optional)"), { target: { value: "Coach" } });
    fireEvent.change(screen.getByLabelText("Hero goal (optional)"), { target: { value: "70" } });
    expect(preview().querySelector('line[class*="heroLine"]')).toBeTruthy();
  });

  it("has no hero fields for a non-numeric metric", () => {
    renderForm(hydration);
    // hydration is a color-scale metric
    expect(screen.queryByLabelText("Hero (optional)")).toBeNull();
  });
```

The `__delete` sentinel matches this file's `deleteField` mock. `fortyYardDash` is a numeric metric in seconds, so it renders the time input.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/tracking/MetricOverrideForm.test.tsx`
Expected: FAIL — no "Hero (optional)" field.

- [ ] **Step 3: Implement.** In `src/components/tracking/MetricOverrideForm.tsx`:

Add `parseHeroGoal` to the `../../charts/previewSeries` import.

After the `yBottomRaw` state:

```ts
  // Hero goals mean nothing on a scale or Y/N metric.
  const allowsHero = metric.inputType === "numeric";
  const [heroName, setHeroName] = useState<string>(existing?.heroName ?? "");
  const [heroGoalRaw, setHeroGoalRaw] = useState<string>(
    existing?.heroGoalRaw !== undefined ? String(existing.heroGoalRaw) : "",
  );
```

Extend `previewConfig`:

```ts
  const previewConfig = {
    ...base,
    yTopRaw: previewAxis.top,
    yBottomRaw: previewAxis.bottom,
    heroName,
    heroGoalRaw: timeFieldErrors["mo-hero-goal"]
      ? undefined
      : parseOptionalNumber(heroGoalRaw),
  };
```

In `handleSubmit`, after the y-axis block (before the schedule block):

```ts
    if (allowsHero) {
      let hero: ReturnType<typeof parseHeroGoal>;
      try {
        hero = parseHeroGoal(heroName, heroGoalRaw);
      } catch (err) {
        setError((err as Error).message);
        return;
      }
      if (
        hero &&
        metric.min !== undefined &&
        metric.max !== undefined &&
        (hero.heroGoalRaw < metric.min || hero.heroGoalRaw > metric.max)
      ) {
        setError(`Hero goal must be between ${metric.min} and ${metric.max}.`);
        return;
      }
      if (hero) {
        patch.heroName = hero.heroName;
        patch.heroGoalRaw = hero.heroGoalRaw;
      } else {
        if (existing?.heroName !== undefined) patch.heroName = null;
        if (existing?.heroGoalRaw !== undefined) patch.heroGoalRaw = null;
      }
    }
```

In the JSX, right after the Goal `OverrideField`:

```tsx
      <If condition={allowsHero}>
        <TextField
          id="mo-hero"
          label="Hero (optional)"
          value={heroName}
          maxLength={HERO_NAME_MAX}
          onChange={(e) => setHeroName(e.target.value)}
        />
        <OverrideField
          metric={metric}
          isTime={isTime}
          id="mo-hero-goal"
          label="Hero goal (optional)"
          value={heroGoalRaw}
          onChange={setHeroGoalRaw}
          secondsDecimals={base.avgDecimals ?? 2}
          onErrorChange={(hasError) => setTimeFieldError("mo-hero-goal", hasError)}
        />
      </If>
```

Import `HERO_NAME_MAX` (from Task 7) alongside `parseHeroGoal`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/tracking/MetricOverrideForm.test.tsx`
Expected: PASS. This includes the existing tests: `getByLabelText("Goal")` is an exact match, so it doesn't collide with "Hero goal (optional)".

- [ ] **Step 5: Commit**

```bash
git add src/components/tracking/MetricOverrideForm.tsx src/components/tracking/MetricOverrideForm.test.tsx
git commit -m "DGT-91: Hero goal fields on the built-in metric sheet"
```

---

### Task 9: Hero fields on the custom metric sheet

**Files:**
- Modify: `src/components/tracking/CustomMetricForm.tsx`
- Test: `src/components/tracking/CustomMetricForm.test.tsx`

- [ ] **Step 1: Tighten the existing Goal queries.** `/goal/i` would also match "Hero goal (optional)". In `src/components/tracking/CustomMetricForm.test.tsx`, replace every `getByLabelText(/goal/i)` (and `queryByLabelText(/goal/i)`, if any) with the exact `getByLabelText("Goal")`:

```bash
sed -i '' 's/LabelText(\/goal\/i)/LabelText("Goal")/g' src/components/tracking/CustomMetricForm.test.tsx
```

Run: `npx vitest run src/components/tracking/CustomMetricForm.test.tsx`
Expected: PASS (no behavior change yet).

- [ ] **Step 2: Write the failing tests.** If the file has a form-order list like `OVERRIDE_FORM_ORDER`, add the Hero and Hero goal entries after Goal. Then append to `describe("CustomMetricForm (create)", ...)`:

```tsx
  it("saves a hero with a new numeric metric", async () => {
    const user = userEvent.setup();
    vi.mocked(mockedSetDoc).mockClear();
    renderAt("/add-metric/performance/new");
    await chooseCategory(user, "Performance");
    await user.type(screen.getByLabelText(/name/i), "Dash");
    await user.type(screen.getByLabelText("Hero (optional)"), "Lamar Jackson");
    await user.type(screen.getByLabelText("Hero goal (optional)"), "4.34");
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() =>
      expect(screen.getByText("back to tracking setup")).toBeInTheDocument(),
    );
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ heroName: "Lamar Jackson", heroGoalRaw: 4.34 }),
    );
  });

  it("asks for the hero's name when only the value is filled", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText(/name/i), "Dash");
    await user.type(screen.getByLabelText("Hero goal (optional)"), "4.34");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(screen.getByText("Add the hero's name.")).toBeInTheDocument();
  });

  it("hides the hero fields for Y/N", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await user.click(screen.getByRole("button", { name: "Y/N" }));
    expect(screen.queryByLabelText("Hero (optional)")).toBeNull();
  });

  it("shows the typed hero in the preview", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await user.type(screen.getByLabelText("Hero (optional)"), "Coach");
    await user.type(screen.getByLabelText("Hero goal (optional)"), "5");
    expect(preview().querySelector('line[class*="heroLine"]')).toBeTruthy();
  });
```

Add one edit-path test, reusing the `seed` + `render` shape from "prompts before saving a unit change when entries exist" with `heroName: "Coach", heroGoalRaw: 50` on the seed and `window.confirm` mocked to `true`. Clear both hero fields, save, and assert:

```tsx
    expect(mockedUpdateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ heroName: { __op: "delete" }, heroGoalRaw: { __op: "delete" } }),
    );
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/components/tracking/CustomMetricForm.test.tsx`
Expected: the new tests FAIL.

- [ ] **Step 4: Implement.** In `src/components/tracking/CustomMetricForm.tsx`:

Import `parseHeroGoal` and `HERO_NAME_MAX` from `../../charts/previewSeries` (merge into the existing import).

`DraftState`, after `goalRaw: string;`:

```ts
  heroName: string;
  heroGoalRaw: string;
```

`EMPTY_DRAFT`, after `goalRaw: "0",`:

```ts
  heroName: "",
  heroGoalRaw: "",
```

Edit seed, after `goalRaw: String(editing.goalRaw ?? 0),`:

```ts
      heroName: editing.heroName ?? "",
      heroGoalRaw: editing.heroGoalRaw !== undefined ? String(editing.heroGoalRaw) : "",
```

`buildPayload`, numeric branch: right after the y-axis order check, add `const hero = parseHeroGoal(draft.heroName, draft.heroGoalRaw);` (it throws the user-facing message, which `handleSubmit` already shows). Then in the returned object, after `goalRaw,`:

```ts
      ...(hero ?? {}),
```

`handleSubmit`, edit path: in the `updateMetric` call, add the two clears next to `timePrecision`:

```ts
        await updateMetric(editing.id, {
          ...payload,
          timePrecision: payload.timePrecision ?? null,
          heroName: payload.heroName ?? null,
          heroGoalRaw: payload.heroGoalRaw ?? null,
        });
```

Extend the comment above that call to cover them: "...`null` clears it (Format toggled Time -> Number, or the hero was removed)."

`buildCustomPreview`: in the `customDefToChartConfig({...})` argument, after `yBottomRaw: axis.bottom,`:

```ts
    heroName: isNumeric ? draft.heroName : undefined,
    heroGoalRaw: isNumeric ? parseOptionalNumber(draft.heroGoalRaw) : undefined,
```

JSX, right after the Goal `TextField`:

```tsx
      <If condition={draft.topLevel === "numeric"}>
        <TextField
          id="cm-hero"
          label="Hero (optional)"
          value={draft.heroName}
          maxLength={HERO_NAME_MAX}
          onChange={(e) => update("heroName", e.target.value)}
        />
        <TextField
          id="cm-hero-goal"
          label="Hero goal (optional)"
          type="number"
          inputMode="decimal"
          value={draft.heroGoalRaw}
          onChange={(e) => update("heroGoalRaw", e.target.value)}
        />
      </If>
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/tracking`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/components/tracking/CustomMetricForm.tsx src/components/tracking/CustomMetricForm.test.tsx
git commit -m "DGT-91: Hero goal fields on the custom metric sheet"
```

---

### Task 10: Verify and hand off

- [ ] **Step 1: Type-check and lint**

Run: `npx tsc -b && npx eslint src`
Expected: no errors.

- [ ] **Step 2: Full suite**

Run: `npx vitest run`
Expected: everything passes except the 23 auth-test failures that also fail on `main` on this machine. Confirm the failing set is the same as on main: no new failures.

- [ ] **Step 3: Self-review.** Run the `code-self-review` skill over `git diff main...HEAD`. The spec and this plan sit under `docs/superpowers`, which this repo tracks, so they stay.

- [ ] **Step 4: Localhost check.** Start the dev server (`npm run dev`, with the emulators running). Then stop and ask Leslie to look at:
  - a built-in time metric (40-yard dash) with hero "Lamar Jackson" / 4.34, in the sheet preview, on the dashboard and on the detail page. The axis should stretch below the normal bottom.
  - a hero close to the goal, to check that the label moves below the line.
  - the quick-view card for that metric, which should have no hero line.

Do not push or open a PR until Leslie OKs it.
