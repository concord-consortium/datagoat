# DGT-109 - Summary Data Visualization

**Jira:** [DGT-109](https://concord-consortium.atlassian.net/browse/DGT-109) (Epic DGT-10 Personalization)
**Status:** Design approved, details to be tuned on localhost
**Date:** 2026-12-11

## Problem

The dashboard shows each metric only as daily bars. An athlete who wants to know "how often am I hitting my goal?" has to count bars by eye. A summary view answers that directly: the share of logged days that met the goal.

## Scope

**In scope**
- A second graph type, the goal donut, available for every metric.
- A bars/donut toggle on the dashboard main graph, and a Graph choice on both metric edit sheets.
- The choice is saved per metric and followed everywhere that metric's graph is drawn: the dashboard main graph, the metric detail page, the edit sheet preview and the quick-view cards.
- Each built-in metric has a default graph type. All default to bars.
- The time picker is reduced to 7d, 2w, 30d and 3mo.

**Out of scope**
- The unimplemented line chart.
- Per-level segments on the donut. The ring is one arc: met versus not met.

## Acceptance criteria

- The dashboard shows a bars/donut toggle to the right of the time picker. Choosing donut redraws the main graph as a donut and saves the choice for that metric.
- The choice persists across reloads and is followed on the detail page, the edit sheet preview and that metric's quick-view card.
- Both edit sheets offer a Graph choice of **Daily values** or **Average Goal Achievement**. The preview switches to match, and Save stores the choice.
- The donut shows the percentage of logged entries in the selected range that meet or beat the goal, with "Goal <value>" above it and "<nn>% of days" below.
- The time picker offers 7d, 2w, 30d and 3mo only. Metrics that used to open at 6mo or 1y open at 3mo.
- The chart's screen-reader description states the goal and the percentage.

## Design

### Data model

`MetricChartConfig.chartType` widens from `"bar" | "line"` to `"bar" | "line" | "donut"`.

- **Built-in defaults:** the existing `chartType: "bar"` on each base config is the default. No metric changes value in this ticket.
- **Built-in choice:** `chartType` is added to `MetricOverride` (`users/{uid}/metricOverrides/{metricId}`) and to `MetricOverrideFields`, so the existing overlay merges it into `getMetricChartConfig`. `MetricOverridePatch` gains `chartType?: "bar" | "donut" | null`. As with the schedule, choosing the metric's default clears the stored value (`null`, so `deleteField`), which keeps the metric following its default if that default changes later.
- **Custom choice:** `chartType?: "bar" | "donut"` on `CustomMetricDef`, copied by `customDefToChartConfig`. Absent means bar.
- Readers accept only the known values; anything else falls back to the base config.
- `MetricChartConfig` also gains `scaleKind?: "scale" | "yesNo"` (absent means numeric), which the donut needs for its color and for the implied Y/N goal. Built-ins set it in their config entries (hydration, mood, perceived exertion and perceived fatigue are scales; winning percentage is Y/N-like, win = 1). Customs derive it from the definition: an ordinal with the canonical Y/N levels is `"yesNo"`, any other ordinal is `"scale"`.
- Firestore rules: no change. The `users/{uid}/**` rule checks ownership only.

Every chart call site already resolves `chartType` through `getMetricChartConfig`, so no new props are threaded through.

### Goal attainment

A shared helper computes the percentage, reusing the meets-goal rule that `Bars` uses today (at or above the goal, or at or below it when `lowerIsBetter`). That rule is moved out of `Bars` so both use one definition.

- Counts only entries with a value in the series. Days with no entry are left out.
- Metrics with `nullsCountAsZero` (Availability) count a blank day as 0, as their average already does, so blank days count as missed.
- Rounds to a whole percent.
- Reports "no goal" when there is no goal, and "no entries" when nothing is counted.
- Y/N metrics have no stored goal (the custom form greys Goal out), so their goal is taken as Yes (1).

### Donut

A new `GoalDonut` chart component, drawn by `MetricChart` when the type is `"donut"`, inside the same SVG, title and description as the bars.

- The ring is centred in the plot area. The met arc starts at 12 o'clock and runs clockwise.
- **Met arc color:** `--above-goal` green for numeric and Y/N metrics, and the goal-badge yellow (`#E8E29A`) for scale metrics.
- **Remainder:** left unfilled: only the ring's inner and outer edges are drawn, in the border color, so the card shows through. The quick-view bar's empty part is an outline the same way.
- **Labels:** the percentage in large display type in the centre, and above the ring one outlined box (the bar chart's goal-badge look) with two lines: "Goal <value> Achieved" and "<nn>% of days".
- **Empty states:** with no counted entries the ring is empty and the box's second line reads "No entries". With no goal the box holds the single line "No goal set".
- The average badge, hero line and today-ghost are not drawn on the donut.

### Dashboard controls

- `TimeRangePicker` offers 7d, 2w, 30d and 3mo. `rangeForPeriod` maps monthly, yearly and irregular metrics to 3mo. Only the picker loses 6mo and 1y: `TIME_RANGE_DAYS` keeps them, because the yearly quick-view series is built from the 1y span.
- A new two-button toggle (bars icon, donut icon) sits to the right of the time picker, styled to match it, with `aria-pressed` and accessible names "Daily values" and "Average Goal Achievement".
- Choosing a type saves it immediately: `saveOverride(metricId, { chartType })` for a built-in, `updateMetric(id, { chartType })` for a custom. Like the metric picker, the write is fire-and-forget; the overlay updates when the snapshot lands.
- The bars icon and donut icon are new SVGs in `src/icons`, drawn to match the mockup.

### Quick-view cards

For a metric whose type is donut:
- The large value shows the goal-met percentage instead of the average.
- A horizontal bar, filled to that percentage in the same met color as the donut, replaces the sparkline in the 150 by 30 slot.
- The percentage is over the card's usual series (the last 7 periods).
- The cadence label and trend pill stay. The hidden summary reads "<name>: goal met on <nn>% of days, <trend>".

### Edit sheets

`MetricOverrideForm` and `CustomMetricForm` gain a **Graph** radio group, placed just above the preview: **Daily values** (bar) and **Average Goal Achievement** (donut). It is preselected from the resolved config. The preview reflects the draft choice live, and Save sends it with the rest of the patch or definition.

### Accessibility

The donut's description: "<name> <range phrase>. Goal <value> achieved on <nn>% of logged days." When empty: "No entries <range phrase>." or "No goal set." The ring and labels are `aria-hidden` within the SVG, as the bars are. The data table toggle stays and still lists the daily values.

## Testing

- **Attainment helper:** higher- and lower-is-better, blank days skipped, `nullsCountAsZero` counting blanks as missed, no entries, no goal, rounding.
- **GoalDonut:** arc length matches the percentage; met color by metric kind; empty states; labels.
- **Config:** the override overlay and `customDefToChartConfig` carry `chartType`; an unknown value falls back.
- **Dashboard:** the toggle switches the graph and saves the choice; the picker shows four ranges; a monthly metric opens at 3mo.
- **Quick views:** a donut metric's card shows the percentage and the bar instead of the sparkline.
- **Forms:** both forms show the Graph choice preselected, update the preview, and save it.
- **By hand on localhost:** the look of the donut, the toggle and the quick-view bar, which the user will tune after seeing them.

