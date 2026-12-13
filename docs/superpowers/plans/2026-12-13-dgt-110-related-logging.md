# DGT-110 Stage 1: Related Metrics Logging and Storage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Athletes log practice and game readings separately for Availability and the three GPS metrics, and the chart readers return a real per-day value for each side.

**Architecture:** A `related` flag on built-in metric definitions, read through one helper, `isRelatedMetric(id)`. A game reading lives under the id `gameMetricId(id)` (`${id}Game`): for GPS that is a sibling key in `PerformanceEntry.metrics`; for Availability, `readHealthMetric(e, "availabilityGame")` reads the game half of the existing tree. Stage 2 (graphs, a separate plan) builds paired series by reading `id` and `gameMetricId(id)` through the existing series builders.

**Tech Stack:** React 19 + TypeScript, Vite 7, CSS Modules with clsx, Vitest + Testing Library (jsdom), Firestore.

**Spec:** `docs/superpowers/specs/2026-12-13-dgt-110-related-metrics-design.md`, sections "Which metrics are related" and "Stage 1".

**Conventions for every commit:** Conventional Commits subject ending in `[DGT-110]`. Write the message to a temp file and run `git commit -F <file>` (heredocs fail in this shell). End the message with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Comments: only a non-obvious why; never a ticket number in a comment or test name. No em dashes in prose.

**Test commands:** one file: `npx vitest run <path>`. Everything: `npm test` (23 auth tests in ProtectedRoute, VerificationBanner and returningUser fail on this machine on main too; ignore those). Build: `npm run build`.

---

## File Structure

| File | Change |
|---|---|
| `src/metrics/types.ts` | `related?: boolean` on `MetricDefinition` |
| `src/metrics/healthMetrics.ts` | `related: true` on availability |
| `src/metrics/addableMetrics.ts` | `related: true` on averageVelocity, distance, peakVelocity |
| `src/metrics/metricAccessor.ts` | `gameMetricId`, `isRelatedMetric`; related-aware `availabilityFilled` and `isMetricFilled` |
| `src/charts/chartSeries.ts` | Availability practice/game readers (100/0); `computeAverage` and `goalAttainment` lose `nullsCountAsZero` |
| `src/charts/metricChartConfig.ts` | Availability config: no `nullsCountAsZero`, demo values 0/100; the field is removed from `MetricChartConfig` |
| `src/charts/MetricDetail.tsx`, `src/components/dashboard/DashboardChartCard.tsx`, `src/components/dashboard/QuickViewsGrid.tsx`, `src/components/tracking/MetricChartPreview.tsx`, `src/components/logs/useHealthSummaries.ts` | drop the `nullsCountAsZero` argument |
| `src/components/logs/AvailabilityTree.tsx` (+ `.module.css`) | two optional participation questions |
| `src/components/logs/MetricInputRow.tsx` (+ `.module.css`) | `pairedNumeric` input type: Practice and <Game> inputs |
| `src/components/logs/LogMetricRow.tsx` | dispatch related numeric metrics to `pairedNumeric`; new `setGameValue` prop |
| `src/components/logs/MetricsDataEntryLog.tsx` | wire `setGameValue` |

---

### Task 1: The related flag and its helpers

**Files:**
- Modify: `src/metrics/types.ts` (inside `MetricDefinition`)
- Modify: `src/metrics/healthMetrics.ts:177` (availability entry)
- Modify: `src/metrics/addableMetrics.ts:299`, `:334`, `:370` (averageVelocity, distance, peakVelocity)
- Modify: `src/metrics/metricAccessor.ts`
- Test: `src/metrics/metricAccessor.test.ts`

- [ ] **Step 1: Write the failing test**

Add to the import list at the top of `src/metrics/metricAccessor.test.ts`: `gameMetricId, isRelatedMetric,`. Append:

```ts
describe("related metrics", () => {
  it("are the built-ins logged separately for practice and game", () => {
    for (const id of ["availability", "peakVelocity", "averageVelocity", "distance"]) {
      expect(isRelatedMetric(id)).toBe(true);
    }
    expect(isRelatedMetric("hydration")).toBe(false);
    expect(isRelatedMetric("forwardAcceleration")).toBe(false);
    expect(isRelatedMetric("some-custom-id")).toBe(false);
  });

  it("store the game reading under a sibling id", () => {
    expect(gameMetricId("peakVelocity")).toBe("peakVelocityGame");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/metrics/metricAccessor.test.ts`
Expected: FAIL, `gameMetricId` / `isRelatedMetric` are not exported.

- [ ] **Step 3: Implement**

In `src/metrics/types.ts`, add inside `MetricDefinition` after `schedule?`:

```ts
  // Logged as two readings, practice and game, and graphed side by side.
  // Built-ins only.
  related?: boolean;
```

In `src/metrics/healthMetrics.ts`, in the `id: "availability"` entry, add `related: true,` after `inputType: "tree",`.

In `src/metrics/addableMetrics.ts`, in each of the `averageVelocity`, `distance` and `peakVelocity` entries, add `related: true,` after `inputType: "numeric",`.

In `src/metrics/metricAccessor.ts`, add imports at the top:

```ts
import { ADDABLE_PERFORMANCE } from "./addableMetrics";
import { HEALTH_METRICS } from "./healthMetrics";
```

and after the `MetricRef` interface:

```ts
const RELATED_IDS = new Set(
  [...HEALTH_METRICS, ...ADDABLE_PERFORMANCE].filter((m) => m.related).map((m) => m.id),
);

export function isRelatedMetric(id: string): boolean {
  return RELATED_IDS.has(id);
}

// The id a related metric's game reading is stored and read under.
export function gameMetricId(id: string): string {
  return `${id}Game`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/metrics/metricAccessor.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/metrics/types.ts src/metrics/healthMetrics.ts src/metrics/addableMetrics.ts src/metrics/metricAccessor.ts src/metrics/metricAccessor.test.ts
git commit -F <msgfile>   # feat(metrics): mark related practice/game metrics [DGT-110]
```

---

### Task 2: Availability chart values, practice and game

Participated = 100, didn't participate = 0, no event (held false or unanswered) = not logged.

**Files:**
- Modify: `src/charts/chartSeries.ts:232-239` (`readHealthMetric`, availability case)
- Test: `src/charts/chartSeries.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/charts/chartSeries.test.ts` (add `readHealthMetric` to the import from `./chartSeries` and `import type { HealthEntry } from "../types/data";` if not already imported):

```ts
describe("readHealthMetric for availability", () => {
  const entry = (availability: HealthEntry["availability"]): HealthEntry => ({
    version: 1,
    date: "2026-12-01",
    availability,
  });

  it("reads participation as 100 or 0 for each side", () => {
    const e = entry({ practiceHeld: true, practiceParticipation: true, gameHeld: true, gameParticipation: false });
    expect(readHealthMetric(e, "availability")).toBe(100);
    expect(readHealthMetric(e, "availabilityGame")).toBe(0);
  });

  it("is not logged when there was no event or no answer", () => {
    const e = entry({ practiceHeld: false, practiceParticipation: true, gameHeld: true });
    expect(readHealthMetric(e, "availability")).toBeUndefined();
    expect(readHealthMetric(e, "availabilityGame")).toBeUndefined();
    expect(readHealthMetric(entry({}), "availability")).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/charts/chartSeries.test.ts -t "readHealthMetric for availability"`
Expected: FAIL (practice returns undefined or 1; game id falls through to customMetrics).

- [ ] **Step 3: Implement**

Replace the `case "availability":` block in `readHealthMetric` with:

```ts
    case "availability":
      return participationValue(e.availability?.practiceHeld, e.availability?.practiceParticipation);
    case "availabilityGame":
      return participationValue(e.availability?.gameHeld, e.availability?.gameParticipation);
```

and add above `readHealthMetric`:

```ts
// Older entries can say an event was not held; that day has no reading.
function participationValue(held?: boolean, participated?: boolean): number | undefined {
  if (held !== true || typeof participated !== "boolean") return undefined;
  return participated ? 100 : 0;
}
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/charts/chartSeries.test.ts`
Expected: PASS. If an older test asserted the `1` sentinel for availability, delete that test: the new describe block replaces it.

- [ ] **Step 5: Commit**

```bash
git add src/charts/chartSeries.ts src/charts/chartSeries.test.ts
git commit -F <msgfile>   # fix(charts): availability reads participation per side [DGT-110]
```

---

### Task 3: Remove `nullsCountAsZero`

Availability was its only user. Averages and goal attainment now count only measurements actually made.

**Files:**
- Modify: `src/charts/metricChartConfig.ts:94-97` (field), `:175-190` (AVAILABILITY)
- Modify: `src/charts/chartSeries.ts:84-100` (`goalAttainment`), `:364-385` (`computeAverage`)
- Modify: `src/charts/MetricDetail.tsx:161-163`, `src/components/dashboard/DashboardChartCard.tsx:113-115`, `src/components/dashboard/QuickViewsGrid.tsx:84`, `src/components/tracking/MetricChartPreview.tsx:48-50`, `src/components/logs/useHealthSummaries.ts:41`
- Test: `src/charts/chartSeries.test.ts`

- [ ] **Step 1: Update the tests**

In `src/charts/chartSeries.test.ts`, delete the three `computeAverage` tests that pass `{ nullsCountAsZero: true }` (around lines 221-238) and the goalAttainment test "counts a blank day as 0 when the metric does" (around line 437). Add to the goalAttainment describe:

```ts
  it("leaves blank days out", () => {
    expect(goalAttainment(days(100, null, 0), 80, {})).toMatchObject({ met: 1, total: 2, percent: 50 });
  });
```

- [ ] **Step 2: Implement**

In `src/charts/metricChartConfig.ts`, delete the `nullsCountAsZero?: boolean;` field and the comment above it. Replace the AVAILABILITY comment and config with:

```ts
// Each side's daily reading is participation: 100 or 0.
const AVAILABILITY: MetricChartConfig = {
  chartType: "bar",
  yTopRaw: 100,
  yBottomRaw: 0,
  goalRaw: 80,
  formatValue: fmtPct,
  avgDecimals: 0,
  random: (rng) => (rng() < 0.85 ? 100 : 0),
};
```

In `src/charts/chartSeries.ts`, `goalAttainment`:

```ts
// Share of logged entries that meet the goal; days with no entry are left out.
export function goalAttainment(
  data: Array<{ value: number | null }>,
  goalRaw: number | undefined,
  config: Pick<MetricChartConfig, "lowerIsBetter" | "isYesNo">,
): GoalAttainment {
  const goal = goalRaw ?? (config.isYesNo ? 1 : undefined);
  if (goal === undefined) return { status: "noGoal" };
  const values = data.map((d) => d.value).filter((v): v is number => v !== null);
```

(the rest of the function is unchanged). `computeAverage`:

```ts
// Average over the days that have data.
export function computeAverage(series: Array<{ value: number | null }>): number | undefined {
  const filled = series
    .map((d) => d.value)
    .filter((v): v is number => v !== null);
  if (filled.length === 0) return undefined;
  return filled.reduce((s, v) => s + v, 0) / filled.length;
}
```

At each call site, drop the second argument, e.g. in `MetricDetail.tsx`:

```ts
  const average = computeAverage(series);
```

Same for `DashboardChartCard.tsx`, `QuickViewsGrid.tsx` (`computeAverage(item.series)`), `MetricChartPreview.tsx` and `useHealthSummaries.ts` (`computeAverage(data)`). If a site's `config` local is now unused (check `useHealthSummaries.ts`), delete it and its `getMetricChartConfig` import if that becomes unused too.

- [ ] **Step 3: Verify nothing references it**

Run: `grep -rn nullsCountAsZero src`
Expected: no output.

- [ ] **Step 4: Run tests and build**

Run: `npx vitest run src/charts src/components/dashboard src/components/tracking src/components/logs && npm run build`
Expected: PASS; build succeeds with no TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add -A src/charts src/components
git commit -F <msgfile>   # refactor(charts): average logged days only [DGT-110]
```

---

### Task 4: Availability completeness

A day is filled when either side has a participation answer. Older entries that said neither event was held still count as filled, as they did before.

**Files:**
- Modify: `src/metrics/metricAccessor.ts` (`availabilityFilled`)
- Test: `src/metrics/metricAccessor.test.ts`, `src/utils/healthCompleteness.test.ts`

- [ ] **Step 1: Write the failing test**

In `src/metrics/metricAccessor.test.ts`, inside `describe("isMetricFilled")`, add:

```ts
  it("counts availability as filled once either side has a participation answer", () => {
    const t = tracked("availability", "health");
    expect(isMetricFilled(t, health({ availability: { gameHeld: true, gameParticipation: false } }))).toBe(true);
    expect(isMetricFilled(t, health({ availability: { practiceHeld: true } }))).toBe(false);
    expect(isMetricFilled(t, health({ availability: { practiceHeld: false } }))).toBe(false);
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/metrics/metricAccessor.test.ts -t "either side"`
Expected: FAIL on the first expectation (old rule needs both sides).

- [ ] **Step 3: Implement**

Replace `availabilityFilled` and its comment:

```ts
// Filled once either side has a participation answer. Older entries could
// record that neither event was held; those days stay filled.
export function availabilityFilled(entry: HealthEntry): boolean {
  const a = entry.availability;
  if (!a) return false;
  const answered = (held?: boolean, participated?: boolean) =>
    held === true && typeof participated === "boolean";
  return (
    answered(a.practiceHeld, a.practiceParticipation) ||
    answered(a.gameHeld, a.gameParticipation) ||
    (a.practiceHeld === false && a.gameHeld === false)
  );
}
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/metrics/metricAccessor.test.ts src/utils/healthCompleteness.test.ts src/components/dashboard/ActivityCalendar.test.tsx`
Expected: PASS. The existing healthCompleteness availability cases all still hold under the new rule; if one fails, read it before changing it and report it rather than editing the expectation blindly.

- [ ] **Step 5: Commit**

```bash
git add src/metrics/metricAccessor.ts src/metrics/metricAccessor.test.ts
git commit -F <msgfile>   # feat(metrics): availability filled by either side [DGT-110]
```

---

### Task 5: Availability log questions

Two optional Y/N questions. Choosing an answer writes `xHeld: true` plus the participation; clicking the chosen answer again clears both.

**Files:**
- Modify: `src/components/logs/AvailabilityTree.tsx` (rewrite body)
- Modify: `src/components/logs/AvailabilityTree.module.css`
- Test: `src/components/logs/AvailabilityTree.test.tsx` (rewrite)

- [ ] **Step 1: Write the failing tests**

Replace the `describe` block in `src/components/logs/AvailabilityTree.test.tsx` (keep the imports, `EMPTY` and `renderTree`; update the radio-order comment) with:

```tsx
describe("AvailabilityTree", () => {
  // Radio order: 0 practice Y, 1 practice N, 2 game Y, 3 game N.
  it("asks whether you participated, if there was a practice or a game", () => {
    const { getByText } = renderTree(EMPTY);
    expect(getByText("If there was a practice, did you participate?")).toBeTruthy();
    expect(getByText("If there was a game, did you participate?")).toBeTruthy();
  });

  it("records the event as held along with the answer", () => {
    const { radios, onChange } = renderTree(EMPTY);
    fireEvent.click(radios[3]);
    expect(onChange).toHaveBeenCalledWith({ gameHeld: true, gameParticipation: false });
  });

  it("keeps the other side's answer", () => {
    const { radios, onChange } = renderTree({ gameHeld: true, gameParticipation: true });
    fireEvent.click(radios[0]);
    expect(onChange).toHaveBeenCalledWith({
      gameHeld: true,
      gameParticipation: true,
      practiceHeld: true,
      practiceParticipation: true,
    });
  });

  it("clears both fields when the chosen answer is clicked again", () => {
    const { radios, onChange } = renderTree({ practiceHeld: true, practiceParticipation: false });
    expect(radios[1].checked).toBe(true);
    fireEvent.click(radios[1]);
    expect(onChange).toHaveBeenCalledWith({ practiceHeld: undefined, practiceParticipation: undefined });
  });

  it("shows no answer for an older entry that says the event was not held", () => {
    const { radios } = renderTree({ practiceHeld: false, gameHeld: true });
    expect(radios.some((r) => r.checked)).toBe(false);
  });

  it("uses the athlete's term for a game", () => {
    const { getByText } = render(
      <AvailabilityTree competitionTerm="match" value={EMPTY} onChange={vi.fn()} labelledBy="lbl" />,
    );
    expect(getByText("If there was a match, did you participate?")).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/logs/AvailabilityTree.test.tsx`
Expected: FAIL (old question text; six radios).

- [ ] **Step 3: Implement**

Replace everything below the imports in `src/components/logs/AvailabilityTree.tsx` (the `getCompTermLabel` import is no longer needed; keep `getCompTermLowerLabel`):

```tsx
type AvailabilityValue = HealthEntry["availability"];

export interface AvailabilityTreeProps {
  competitionTerm: string;
  value: AvailabilityValue;
  onChange: (next: AvailabilityValue) => void;
  labelledBy: string;
}

type Side = "practice" | "game";

// Two optional questions; a blank one means there was no such event that day.
// Answering also records the event as held, so older readers of the
// four-field tree still see a consistent entry.
export function AvailabilityTree({ competitionTerm, value, onChange, labelledBy }: AvailabilityTreeProps) {
  const reactId = useId();
  const gameLower = getCompTermLowerLabel(competitionTerm);

  function answer(side: Side, participated: boolean) {
    const held = side === "practice" ? value.practiceHeld : value.gameHeld;
    const current = side === "practice" ? value.practiceParticipation : value.gameParticipation;
    // Radios can't be unchecked, so clicking the chosen answer again clears it.
    const clear = held === true && current === participated;
    onChange({
      ...value,
      [`${side}Held`]: clear ? undefined : true,
      [`${side}Participation`]: clear ? undefined : participated,
    });
  }

  const questions: Array<{ side: Side; text: string }> = [
    { side: "practice", text: "If there was a practice, did you participate?" },
    { side: "game", text: `If there was a ${gameLower}, did you participate?` },
  ];

  return (
    <div className={css.availGroup} role="group" aria-labelledby={labelledBy}>
      {questions.map(({ side, text }) => {
        const promptId = `${reactId}-${side}`;
        const held = side === "practice" ? value.practiceHeld : value.gameHeld;
        const participated = side === "practice" ? value.practiceParticipation : value.gameParticipation;
        return (
          <div key={side} className={css.availOption} role="radiogroup" aria-labelledby={promptId}>
            <span id={promptId} className={css.availSubPrompt}>
              {text}
            </span>
            <div className={css.availRow}>
              {[true, false].map((p) => (
                <label key={String(p)} className={css.availYnLabel}>
                  <input
                    type="radio"
                    className={css.availRadio}
                    name={promptId}
                    value={p ? "yes" : "no"}
                    checked={held === true && participated === p}
                    onClick={() => answer(side, p)}
                    readOnly
                  />{" "}
                  {p ? "Y" : "N"}
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
```

`onClick` with `readOnly` (rather than `onChange`) is what lets a click on the already-checked radio clear it; React's `onChange` does not fire for that click.

In `src/components/logs/AvailabilityTree.module.css`, delete the rules no longer used: `.availHelper`, `.availDivider`, `.availRowLabel`, `.availSubs`, `.availSubs .availSubLabel`, `.availSubs .availSubLabel ~ .availSubLabel`, and any `.availSubLabel` rule. Keep `.availGroup`, `.availOption`, `.availRow`, `.availYnLabel`, `.availSubPrompt`, `.availRadio`. Change `.availGroup` `gap: 2px` to `gap: 8px` so the two questions read as separate.

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/components/logs`
Expected: PASS. If `LogMetricRow.test.tsx` or `MetricsDataEntryLog.test.tsx` asserted the old question text or radio count, update those assertions to the new questions.

- [ ] **Step 5: Commit**

```bash
git add src/components/logs
git commit -F <msgfile>   # feat(log): availability asks participation only [DGT-110]
```

---

### Task 6: Practice and game inputs for GPS metrics

**Files:**
- Modify: `src/components/logs/MetricInputRow.tsx` (new `pairedNumeric` variant)
- Modify: `src/components/logs/MetricInputRow.module.css`
- Modify: `src/components/logs/LogMetricRow.tsx` (dispatch + `setGameValue` prop)
- Modify: `src/components/logs/MetricsDataEntryLog.tsx:175-186` (wire `setGameValue`)
- Modify: `src/metrics/metricAccessor.ts` (`isMetricFilled`)
- Test: `src/components/logs/LogMetricRow.test.tsx`, `src/metrics/metricAccessor.test.ts`

- [ ] **Step 1: Write the failing tests**

In `src/components/logs/LogMetricRow.test.tsx`, extend `Overrides` with `setGameValue?: LogMetricRowProps["setGameValue"];`, and in `renderRow` add `const setGameValue = o.setGameValue ?? vi.fn();`, pass `setGameValue={setGameValue}` to `LogMetricRow`, and return it. Append:

```tsx
describe("related performance metrics", () => {
  const peak = ADDABLE_PERFORMANCE.find((m) => m.id === "peakVelocity")!;
  const tracked: TrackedMetric = { id: peak.id, name: peak.name, type: "performance", section: "daily", builtInDef: peak };

  it("show a Practice and a Game input, with an existing value as practice", () => {
    const performanceEntry = { ...emptyPerformanceEntry(DATE), metrics: { peakVelocity: 7, peakVelocityGame: 8 } };
    renderRow(tracked, { performanceEntry });
    expect(screen.getByRole("textbox", { name: /Practice/ })).toHaveValue("7");
    expect(screen.getByRole("textbox", { name: /Game/ })).toHaveValue("8");
  });

  it("save each input to its own side", () => {
    const { setValue, setGameValue } = renderRow(tracked);
    fireEvent.change(recordInput("peakVelocity"), { target: { value: "6" } });
    fireEvent.change(recordInput("peakVelocityGame"), { target: { value: "9" } });
    expect(setValue).toHaveBeenCalledWith(6);
    expect(setGameValue).toHaveBeenCalledWith(9);
  });
});
```

In `src/metrics/metricAccessor.test.ts`, inside `describe("isMetricFilled")`:

```ts
  it("counts a related metric as filled when either side is", () => {
    expect(isMetricFilled(tracked("peakVelocity", "performance"), perf({ peakVelocityGame: 8 }))).toBe(true);
    expect(isMetricFilled(tracked("peakVelocity", "performance"), perf({}))).toBe(false);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/logs/LogMetricRow.test.tsx src/metrics/metricAccessor.test.ts`
Expected: FAIL (one input; no `setGameValue`; game-only entry not filled).

- [ ] **Step 3: Implement `isMetricFilled`**

In `src/metrics/metricAccessor.ts`:

```ts
export function isMetricFilled(tracked: MetricRef, entry: MetricEntry): boolean {
  if (tracked.type === "health" && tracked.id === "availability") {
    return availabilityFilled(entry as HealthEntry);
  }
  if (isRelatedMetric(tracked.id)) {
    const game = getMetricValue({ ...tracked, id: gameMetricId(tracked.id) }, entry);
    if (scalarFilled(game)) return true;
  }
  return scalarFilled(getMetricValue(tracked, entry));
}
```

- [ ] **Step 4: Implement the paired input**

In `src/components/logs/MetricInputRow.tsx`, add the variant and add it to the `MetricInputRowProps` union:

```ts
export interface PairedNumericMetricInputRowProps extends BaseProps {
  inputType: "pairedNumeric";
  gameLabel: string;
  value: string;
  gameValue: string;
  onChange: (next: string) => void;
  onGameChange: (next: string) => void;
}
```

Import `gameMetricId` from `../../metrics/metricAccessor`. In the input `<td>`, after the `numeric` branch:

```tsx
        {props.inputType === "pairedNumeric" && (
          <div className={css.pairedInputs}>
            {[
              { key: "practice", label: "Practice", id: metric.id, value: props.value, onChange: props.onChange },
              { key: "game", label: props.gameLabel, id: gameMetricId(metric.id), value: props.gameValue, onChange: props.onGameChange },
            ].map((side) => (
              <div key={side.key} className={css.pairedSide}>
                <span id={`${nameId}-${side.key}`} className={css.pairedLabel}>
                  {side.label}
                </span>
                <NumericInput
                  metric={{ ...metric, id: side.id, hint: undefined }}
                  value={side.value}
                  onChange={side.onChange}
                  labelledBy={`${nameId} ${nameId}-${side.key}`}
                />
              </div>
            ))}
          </div>
        )}
```

The game input gets the game id so it is addressable on its own; `hint` is dropped from both so it is not printed twice (none of the GPS metrics has one today).

In `src/components/logs/MetricInputRow.module.css`, append:

```css
.pairedInputs {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pairedSide {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pairedLabel {
  min-width: 68px;
  font-size: 16px;
  color: var(--subtext);
}
```

- [ ] **Step 5: Dispatch from `LogMetricRow`**

In `src/components/logs/LogMetricRow.tsx`, add to `LogMetricRowProps`:

```ts
  // A related metric's game reading, date-bound like setValue.
  setGameValue: (value: number | string | undefined) => void;
```

Import `gameMetricId, isRelatedMetric` from `../../metrics/metricAccessor` and `getCompTermLabel` from `../../data/competitionTerms`. Destructure `setGameValue` with the other props. Move the `stringValue` computation into a small local function so both sides use it, and add the related branch before the final numeric return:

```tsx
  const asInputText = (v: number | string | undefined) =>
    typeof v === "number" && Number.isFinite(v) ? String(v) : typeof v === "string" ? v : "";
  const parsedThen = (save: (v: number | undefined) => void) => (raw: string) => {
    const next = parseNumericInput(raw);
    if (next === null) return;
    save(next);
  };

  if (isRelatedMetric(tracked.id) && metric.inputType === "numeric") {
    return (
      <MetricInputRow
        {...firstCell}
        metric={metric}
        inputType="pairedNumeric"
        gameLabel={getCompTermLabel(competitionTerm)}
        value={asInputText(value)}
        gameValue={asInputText(getMetricValue({ ...tracked, id: gameMetricId(tracked.id) }, entry))}
        onChange={parsedThen(setValue)}
        onGameChange={parsedThen(setGameValue)}
        detailHref={detailHref}
      />
    );
  }

  return (
    <MetricInputRow
      {...firstCell}
      metric={metric}
      inputType="numeric"
      value={asInputText(value)}
      onChange={parsedThen(setValue)}
      detailHref={detailHref}
      allowNegative={(tracked.customDef?.yBottomRaw ?? 0) < 0}
    />
  );
```

Delete the old `stringValue` block. Check the return type of `parseNumericInput` in `src/utils/numericInput.ts` and type `parsedThen`'s `save` parameter to match (it is whatever non-null value it returns).

- [ ] **Step 6: Wire it on the log page**

In `src/components/logs/MetricsDataEntryLog.tsx`, import `gameMetricId` from `../../metrics/metricAccessor` and add to the `<LogMetricRow>` props:

```tsx
                  setGameValue={(value) => setMetricValue({ ...m, id: gameMetricId(m.id) }, dateIso, value)}
```

- [ ] **Step 7: Run tests and build**

Run: `npx vitest run src/components/logs src/metrics && npm run build`
Expected: PASS; build clean. Any other test that renders `LogMetricRow` directly now needs a `setGameValue={vi.fn()}` prop; add it.

- [ ] **Step 8: Commit**

```bash
git add src/components/logs src/metrics
git commit -F <msgfile>   # feat(log): practice and game inputs for GPS metrics [DGT-110]
```

---

### Task 7: Full verification and hand check

- [ ] **Step 1: Full suite and build**

Run: `npm test && npm run build`
Expected: only the 23 known auth failures; build succeeds.

- [ ] **Step 2: Hand check on localhost**

The dev server is already running at http://localhost:5173 against staging (do not start another). Check, with Availability and GPS Peak Velocity tracked:
- Log page, Availability: the two questions read correctly with the profile's game term; answering, switching and clicking the chosen answer again behave; the day chip turns complete after one answer.
- Log page, GPS Peak Velocity: Practice and <Game> inputs; a value logged before this change shows as Practice.
- Dashboard: Availability's bars are now 100 or 0 per day (practice only until Stage 2), and its average and donut percentage are no longer 0.

Report what was seen; the user tunes layout by eye.
