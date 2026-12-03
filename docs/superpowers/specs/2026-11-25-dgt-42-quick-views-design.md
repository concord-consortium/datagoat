# DGT-42 - Big Sparks (Quick Views) on Dashboard

**Jira:** [DGT-42](https://concord-consortium.atlassian.net/browse/DGT-42) (Epic DGT-10 Personalization)
**Status:** Design approved, pending spec review
**Date:** 2026-11-25
**Prototype:** `concord-consortium/demos`, branch `datagoat`, pinned at commit `0976cea` ("DataGOAT v1.12"), `index.html`. Quick Views CSS at lines 2598-2640, markup at 5385-5388, JS (`_sparklineSVG`, `_qvTrendChip`, `_qvCard`, `renderQuickViews`) at 12873-13052.

## Problem

Athletes want to see all their tracked metrics at a glance. The prototype's dashboard has one main chart followed by a 2-up grid of "Quick View" cards, one per tracked metric, each with a 7-period bar sparkline, average, and trend. The app's dashboard instead has three sections (Health, Performance, Competition), each with its own chart card, and its completeness calendar and "Log N metrics" header count only health metrics.

Past attempts to match the prototype's styling, working from its URL or from screenshots, drifted. This story also introduces a computed-style comparison tool so styling can be checked mechanically against the prototype.

## Scope

**In scope**
- Collapse the dashboard to the prototype layout: one main chart card covering all tracked metrics, then the Quick Views grid.
- Quick View cards with cadence-aware sparklines, average, trend, and cadence label.
- Main chart's time range jumps to fit the selected metric's cadence.
- One per-day completeness model shared by the log page chip, the dashboard calendar, and the dashboard header, spanning all categories.
- A reusable style-parity tool, first applied to the Quick Views grid and the merged chart card.
- The main chart shows the same trend pill as the cards (added by Leslie after review).

**Out of scope**
- Changes to the main chart's rendering beyond the card merge and range jump.
- Styling for DGT-94, DGT-96, DGT-23 (they reuse the tool later).
- Clickable or focusable Quick View cards.

## Acceptance criteria

The Jira criteria, plus the decisions below:
- Below the main chart, one card per tracked chartable metric, excluding the metric the main chart shows.
- Each card shows icon, name, average, sparkline, and a trend colored by direction of improvement; "No data yet" with no data, and the value with "No trend" when only one bar has data.
- Each card covers the last 7 periods of its metric's cadence, ending today, and is labeled with what its bars span (Days, Weeks, Months, Years, or Year for as-needed). The story and prototype say "last 7 days" for every card; that leaves a weekly metric one bar and a yearly metric usually none, so cards follow the metric's cadence instead (decided with Leslie).
- The dashboard calendar, the "Log N metrics" message, and the log page's "Data entered" chip all count every tracked metric due that day, in any category, so they always agree.
- The main chart shows a trend pill beside the metric picker, measured over the range shown and updated when the range changes.
- Styling matches the prototype per the parity tool (clean run, or every remaining difference listed with a reason and approved).

## Design

### 1. Dashboard layout and saved settings

Top to bottom: coach card, activity calendar, log header (now all-category, see section 2; the "Health Data" label above it is removed), **one main chart card**, time-range picker, **Quick Views grid**, CODAP button. The Performance and Competition sections and their "logged today" headers are removed.

- The main chart's dropdown lists every tracked chartable metric across health, performance, and competition, built-in and custom: the union of what the three cards offer today. `DashboardChartCard` drops its `type` prop; it receives the tracked metrics (each carrying its type) and all three entry arrays.
- **Saved metric.** The dashboard reads `profile.dashboardCharts.main.metric`, falling back to `dashboardCharts.health.metric`, and writes only `main.metric`. The old per-section keys are left untouched; no migration. `UserProfile.dashboardCharts` gains `main?: DashboardChartSettings`.
- **Range follows the metric.** The range is exploratory and never saved. Whenever a metric is shown (on load, on a pick, or when the dashboard falls back to another metric) the range is set from its effective schedule (built-in or custom schedule, with user override applied): daily -> `7d`; weekly -> `3mo`; monthly -> `6mo`; yearly or irregular ("as needed") -> `1y`. A manual range pick lasts until the metric changes. There is no quarterly period in `SchedulePeriod`.

### 2. One completeness model

The calendar, the "Log N metrics" header, and the log page chip all use the header's on-pace rule (`src/metrics/dueToday.ts`), so they always agree. A due day is done by an entry on it or on any day since the previous due day, so logging on a due day always counts and a missed day never carries forward. A weekly metric is also done once the 7 days ending on the due day hold a full week's entries, so logging ahead counts (decided with Leslie after review).

- `buildWasLogged` in `src/utils/healthCompleteness.ts` is the one definition of "logged": given the tracked metrics and the three entry arrays, `wasLogged(id, day)` checks that day's entry of the metric's own type with `isMetricFilled`. The Dashboard header, `ActivityCalendar`, and the log page all build it this way.
- `dayChipState(metrics, date, wasLogged)`: the metrics due on `date` are `metricsDueOn(metrics, date)`; a due metric is satisfied when it is not in `remainingToLog(metrics, date, wasLogged)`. Nothing due: "all"; none satisfied: "none"; all satisfied: "all"; otherwise "some".
- Consequence: a weekly metric logged in the 7 days before a due day satisfies that day, on the calendar and the log page chip as well as in the header.
- A day with nothing due reads "all" (green), by Leslie's decision.
- `ActivityCalendar` computes each day cell with `dayChipState`, receiving all three entry arrays. Its health-only `getChipState(entry, trackedMetricIds)` path and its competition-only branch go away if nothing else uses them.
- The Dashboard gets its tracked metrics from `useTrackedMetrics` (the log page's hook; spans all three categories and skips ids that no longer resolve), replacing its own `HEALTH_DEFS` resolution.

### 3. Quick View card

**Data.** New `buildPeriodSeries` in `src/charts/chartSeries.ts`: given a metric's type, id, entries, and schedule period, returns 7 slots `{ date, value | null }`, oldest first, where `date` is the period's last day and `value` is the average of every entry in that period. Like the main chart, the last slot ends today, whatever the day, so cards and the main chart are comparable.
- daily: the existing 7-day aligned series.
- weekly: 7-day periods ending today.
- monthly, yearly: month- and year-long periods ending on today's date (clamped to a shorter month's last day).
- irregular: the main chart's one-year range (`1y`), ending today, split into 7 equal periods.

**Older entries for yearly cards.** `DataContext`'s live listeners hold the last 365 days, so a yearly card's six older bars would always be empty. `useOlderEntries` (in `DataContext.tsx`) reads, once per set of tracked yearly metrics, the docs from before that window that hold a value for one of them (`where(<metric field>, "!=", null)`, with the date checked in the client). Built-in health metrics are top-level fields; custom health metrics are under `customMetrics`, performance and competition under `metrics`. A single-field inequality uses Firestore's automatic index, so no index is added. The dashboard merges these entries into the Quick View inputs only; the main chart keeps the 365-day window.

**Demo mode.** When demo mode is on (`useDemoMode()`), cards show generated sample data like the main chart. Daily: `generateDemoSeries(id, 7)`. Other cadences: the 7 period dates from `buildPeriodSeries`, with values from `generateDemoSeries(id, 7)` in order.

**Card contents** (prototype `_qvCard`):
- Icon (metric `Icon`, or `custom-metric.svg` fallback, as `DashboardChartCard` does) and name, clamped to 2 lines with the 2-line height always reserved.
- Value pill: `computeAverage` over the 7 slots, formatted with `formatMetricValue`; "—" when no slot has data. With one slot, the card shows that value and a "No trend" pill.
- Sparkline: `MetricSparkline` at 150x30 (reuses `Bars`, so met-goal / below-goal coloring matches the charts).
- Trend pill: average of the first half of the data points vs the second half (prototype `_qvTrendChip`). Arrow = raw direction (▲/▼). Color class = improving (`up`) or worsening (`down`), where improving accounts for `config.lowerIsBetter` (Hydration: lower is better). `→ steady` when the change is under 1% of the axis span (`yTopRaw - yBottomRaw`). Magnitude = percent change in raw units, rounded. When the first-half average is 0 there is no meaningful percent change, so the pill shows only the arrow (▲ or ▼) and the summary omits the percent ("up over the last 7 days, improving"). No points: "No data yet" and a dash for the value. One point: that point's value and "No trend", on every cadence.
- Scale label (`.qv-cad` style) on every card, naming what each bar spans, since a card's scale can differ from its neighbors' and the main chart's: "Days", "Weeks", "Months", "Years", and "Year" for as-needed (the whole card spans one year). Left of the trend pill in the footer.

**Grid.** `QuickViewsGrid` renders tracked metrics that render a row (`metricRendersRow`, which excludes nominal customs) minus the main chart's selected metric, in tracked order. Empty: "Track metrics to see their trends here." (`.qv-empty`).

**Accessibility.** Cards are non-interactive `div`s. The sparkline stays `aria-hidden`; each card carries a visually-hidden summary, e.g. "Sleep Time: average 7.5 hr, up 8% over the last 7 days" (period wording follows the cadence).

**Files.** `src/components/dashboard/QuickViewsGrid.tsx` (grid and card) with `QuickViewsGrid.module.css`, ported from the prototype's `.qv-*` rules with camelCase class names (`qvCard`, `qvName`, ...) so the parity map can pair them by name.

### 4. Style-parity tool

Lives in `tools/style-parity/`; run with `npm run parity -- <map>` (first map: `quick-views`) while `npm run dev` is up.

- **Prototype.** The script fetches `concord-consortium/demos` at commit `0976cea` (including `icons/`) into a git-ignored cache, opens `index.html` from disk, and calls `showScreen('dashboard-screen')`. Upgrading the prototype is a deliberate change to that one SHA.
- **App.** A dev-only page, `parity.html` (a second Vite entry served by `npm run dev`, not part of the production build, which only bundles `index.html`), renders the real `QuickViewsGrid` with fixture data shaped like the prototype's demo values (so text lengths and widths are comparable), inside a `<main>` column with the app's global CSS. It loads no Firebase, auth, or contexts. The main chart card is not included: it requires a signed-in profile context, and its styles were ported in the original conversion; this story's parity scope is the Quick Views grid.
- **Browser.** `playwright-core` (dev dependency) with `channel: "chrome"`, using the installed Chrome; no browser download.
- **Maps.** `tools/style-parity/maps/<name>.mjs` lists element pairs: prototype selector, app selector (matching CSS-module class names, e.g. `[class*="qvName"]`, so no test-only attributes in shipped components), and an optional list of intentional differences, each with a reason.
- **Checks.** For each pair, `getComputedStyle` on: font-family, font-size, font-weight, font-style, line-height, letter-spacing, text-transform, text-align, white-space, color, background-color, border widths/styles/colors, border-radius, padding, margin, gap, display, flex-direction, align-items, justify-content, align-self, overflow, -webkit-line-clamp, opacity, box-shadow; width and height within ±1px. Run at viewport widths 360 (the prototype's phone width, where widths are also checked), 375 and 440.
- **Output.** A mismatch table in the terminal; side-by-side PNGs of each pair and of the whole grid in git-ignored `tools/style-parity/out/<name>/`. Non-zero exit on any mismatch not listed as intentional.
- **Gate.** No styling task is done until the run is clean or every remaining difference is listed as intentional and approved by Leslie. Results and screenshots accompany the PR. The tool is run by hand, not in CI.

## Testing

**Unit**
- `buildPeriodSeries`: each cadence, periods ending today, period boundaries, shorter-month clamping, averaging within a period, no data.
- `useOlderEntries`: per-metric field paths, keeps only entries before the listeners' window, no reads without yearly metrics.
- Trend: up, down, steady, lower-is-better metric, zero first-half average (arrow, no percent), fewer than 2 points.
- Cadence-to-range mapping, including daily -> `7d`.
- On-pace rule: an entry since the previous due day (including the day before), a user's first week, a missed day not carrying forward, and a full week logged ahead.
- Shared completeness function: the log page's existing chip cases move with it and pass; new cases with performance and competition metrics due; a weekly metric logged earlier in its week reads "all" on its later due day.

**Component**
- `QuickViewsGrid`: excludes the selected metric, "No data yet", "No trend" with one point, scale label on every card, visually-hidden summary, empty state, demo-mode series for each cadence.
- Dashboard: one chart card, no Performance/Competition sections; header counts due metrics from all categories; a day with health and performance due and filled reads "all" on the calendar; saved metric falls back `main` -> `health` and writes only `main.metric`; the range follows the shown metric (a saved range is ignored, a manual pick is dropped on a metric change); a yearly card uses entries from before the one-year window.
- Existing tests updated where their subject changes: `ActivityCalendar` (new inputs), `DashboardChartCard` (no `type`), and the DGT-92 `Dashboard.test.tsx` case, which must keep passing after the switch to `useTrackedMetrics`.

**Style parity:** manual, results posted on the PR.
