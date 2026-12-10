# DGT-91 - Hero Goals

**Jira:** [DGT-91](https://concord-consortium.atlassian.net/browse/DGT-91) (Epic DGT-10 Personalization)
**Status:** Implemented, pending localhost check
**Date:** 2026-12-10

## Problem

Athletes measure themselves against people they look up to. A sprinter who wants to see how far they are from Lamar Jackson's 4.34s 40-yard dash has no way to put that number on their chart. Their only option is the regular goal, which they need for their own target.

## Scope

**In scope**
- An optional hero goal, made up of a name and a value, on the edit sheet of any numeric metric, whether built-in or custom.
- A hero line on the dashboard main graph, the metric detail page and the edit sheet's chart preview.
- The axis stretches to include the hero value when needed.
- The hero goal in the chart's screen-reader description.

**Out of scope**
- Quick-view sparkline cards.
- Y/N metrics, and categorical metrics such as urine color or custom ordinal and nominal scales. On these, a hero's number has no meaning.
- More than one hero per metric.
- Coloring bars against the hero value.

## Acceptance criteria

- The edit sheet for every numeric metric has two optional fields, Hero and Hero goal, both blank by default.
- Filling both and saving shows the hero line on the main graph, the detail page and the sheet preview. Clearing both removes it.
- Filling only one blocks the save with an error that names the missing field.
- The hero line is visually distinct from the regular goal line, and its name is shown in small text over the line.
- A hero value outside the chart's normal range stretches the axis so the line and its label are visible.
- The chart's screen-reader description includes the hero's name and value.

## Design

### Data model

There are two new optional fields, stored next to `goalRaw`:

```ts
heroName?: string;     // trimmed, 1-40 chars
heroGoalRaw?: number;  // same raw unit as goalRaw
```

- **Built-in metrics:** the fields are added to `MetricOverride` (`src/types/metricOverrides.ts`), stored at `users/{uid}/metricOverrides/{metricId}`.
  - `MetricOverridePatch` gains `heroName?: string | null` and `heroGoalRaw?: number | null`, following the existing set / `null` = `deleteField` / omit convention.
- **Custom metrics:** the fields are added to `CustomMetricDef` (`src/types/customMetrics.ts`). They are written with the rest of the def on save, and removed with `deleteField` when cleared.
- A hero exists only when both fields are present. Either one missing means no hero, so older docs need no migration.
- Firestore rules: no change is needed. The rules for `users/{uid}/**` check only ownership, not fields.

### Resolution

- `MetricChartConfig` gains `heroName?` and `heroGoalRaw?`.
- **Built-ins:** the `_metricOverrides` overlay already shallow-merges override fields into the base config, so `getMetricChartConfig` exposes the hero fields with no further work. They must be included in whatever the overrides provider passes to `setMetricOverrides`.
- **Customs:** `customDefToChartConfig` copies both fields, finite-checking `heroGoalRaw` the way it checks `goalRaw`.
- `heroGoalOf(config)` in `metricChartConfig.ts` returns `{ name, valueRaw }`, or `undefined` unless both fields are present, the name isn't blank and the value is finite. There are no profile-keyed defaults; a hero is always the student's own.
- `MetricBarChart` reads the hero from its config, so the charts need no new prop. The quick-view sparkline doesn't use `MetricBarChart`, so the cards stay hero-free with no extra code.

### Edit sheet

This covers `MetricOverrideForm` for built-ins and `CustomMetricForm` for customs.

**Placement and inputs**
- The fields go directly after Goal and appear only for numeric metrics.
- **Hero** is a text input with a maximum length of 40 characters.
- **Hero goal** uses the same input component as Goal. It shows the metric's unit, and time metrics get the minutes and seconds input.

**Validation on save**
- Both blank means no hero. On an existing hero, this clears both fields.
- If only one field is filled, the save is blocked with "Add the hero's goal." or "Add the hero's name.", shown in the form's existing error line (both forms report errors there, not per field).
- For built-ins, the hero value must lie within the metric's `min`/`max`, the same range check Goal gets, with the same message style. Customs have no fixed range, so only a finiteness check applies.
- Whitespace is trimmed from the name, and a name that is only whitespace counts as blank.

**Preview**
- The sheet's chart preview reflects the draft hero live, the same way it does for the draft goal.

### Chart rendering

There is a new `HeroGoalLine` component in `src/charts`, rendered by `MetricBarChart` when its config has a hero.

**The line**
- A dashed horizontal line across the plot area, in `--hero-goal: #FF9F43` (a new token in `src/index.css`), 1.5px wide.
- It is drawn after `GoalLineAndBadge`, so it sits on top of the goal line.
- The dash pattern makes it distinguishable from the solid goal line without relying on color.

**The label**
- The hero's name in 11px text, in the same color, right-aligned at the plot's right edge, just above the line.
- A name wider than half the plot is truncated with an ellipsis, and the SVG `<title>` carries the full name.
- The label goes below the hero line when the goal line or the average badge would overlap it above, or when there's no room above (the hero is at the top of the plot). It stays above if there's no room below either.
- The label shows the name only, not the value.

**Bars**
- Bar and today-ghost coloring stays keyed to the regular goal.

**Axis stretch**
- `MetricBarChart` builds its y-domain from `yBottomRaw..yTopRaw`. When a hero value is outside that range, the nearer bound moves out to the hero value exactly. The axis labels show only the two bounds, so padding would print an odd number there; instead the label moves below the line when it would be clipped at the top of the plot.
- Inverted metrics, where lower is better, keep their existing flip. The stretch is applied to the raw domain before the flip.
- When the hero value already lies inside the range, the domain is unchanged.
- Axis ticks follow the widened domain through the existing tick logic.

**Wiring**
- The edit forms put the draft hero on the preview's config; the dashboard and detail page get it from the registered config.
- The quick-view sparkline is not changed.

### Accessibility

- The chart description adds a sentence right after the goal sentence: `Hero goal: <name>, <formatted value>.` For example, "Hero goal: Lamar Jackson, 4.34 seconds." The value uses `formatMetricValue`, as the goal does.
- The line and label are decorative within the SVG. The description is what screen readers get.
- The form fields have visible labels, and errors are tied to them with `aria-describedby`, in the same pattern as Goal.

## Testing

- **Forms** (both): saving a hero writes both fields; clearing both sends `null` (built-in) or removes the fields (custom); one field filled shows the right error and blocks the save; for built-ins, an out-of-range value is rejected; a name that is only whitespace counts as blank; the fields are absent for Y/N and categorical metrics.
- **Resolution:** `heroGoalOf` returns `undefined` when either field is missing or the value isn't finite; both the override overlay and `customDefToChartConfig` carry the fields through.
- **Chart:** the line and label render only when a hero is passed; the label flips below when the goal line is close above; the domain widens only when the hero is out of range, in both the normal and inverted directions.
- **Description:** `DashboardChartCard` includes the hero sentence when a hero is set, and omits it otherwise.
- **Quick views:** checked by hand on localhost. The sparkline never renders `MetricBarChart`, so no unit test covers it.
