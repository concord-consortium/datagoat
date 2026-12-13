# DGT-110: Graphs for Related Practice/Game Metrics

## Goal

Athletes can compare a metric's practice readings with its game readings on one graph. This applies only to built-in metrics that come in a practice/game pair: Availability, GPS Peak Velocity, GPS Average Velocity and GPS Distance.

Built in two stages, one plan each: logging and storage first, then graphs.

## Which metrics are related

- Each built-in metric definition can carry `related: true`. It is set on `availability`, `peakVelocity`, `averageVelocity` and `distance`.
- Personal metrics can't be related.

## Stage 1: logging and storage

### Availability

- **Log questions.** The two "Did you have a practice / a <game> today?" questions are removed. What's left is two optional Y/N questions:
  - "If there was a practice, did you participate?"
  - "If there was a <game>, did you participate?" (the game term comes from `getCompTermLabel` / `getCompTermLowerLabel`)
- A blank answer means there was no practice (or no game) that day.
- **Storage.** The four existing fields on `HealthEntry.availability` stay. Answering a participation question also writes the matching `practiceHeld` / `gameHeld` as true. Clearing an answer clears both fields. Older docs need no migration.
- **Reading old docs.** `held: false` means no event that day, whatever the participation field says.

### GPS metrics

- Each GPS metric gets two numeric inputs on the log page: **Practice** and **<Game>**.
- Practice keeps the existing key, `PerformanceEntry.metrics[id]`, so every value already logged counts as practice. The game value is stored beside it as `metrics[`${id}Game`]`, e.g. `peakVelocityGame`. No migration is needed.
- Either input can be left blank.

### Chart values

- **Availability:** participated = 100 and didn't participate = 0, on its percent scale. No event that day = not logged. This replaces the placeholder that returned 1 whenever both "held" questions were answered, and so fixes the 0% donut.
- **GPS:** the logged number for each side, or not logged if blank.
- Averages, goal attainment and trends are taken over measurements actually made. Availability drops `nullsCountAsZero`.
- Practice and game share one goal (Availability keeps 80%).

## Stage 2: graphs

### Data

- `chartSeries` gains a paired series for related metrics: `{ date, value, gameValue }` aligned by date, with `value` as the practice reading. The same period bucketing as today applies to each side separately.
- An unrelated metric produces the series it does today.

### Bars

- Each time marker gets two half-width bars side by side: practice on the left, game on the right.
- A side that is not logged leaves an empty slot. For Availability, "didn't participate" draws the existing 2px stub used for a zero, so it reads as a miss rather than no event.
- **Colors:**
  - Practice bars keep the bar chart's met and not-met greens.
  - Game bars use `--accent` (#00B3C0) when met, and a muted version of it when not met.
- One goal line, shared by both. A hero goal line stays a single line.
- **Averages:** two badges stacked at the right, "<Game> Avg. ##" on top and "Practice Avg. ##" below. A side with no readings has no badge.

### Donut

- Nested rings, each a little thinner than the single ring: practice on the outer ring in green, game on the inner ring in `--accent`.
- The label box has three lines:
  - "Goal of <value> achieved"
  - "Practice: nn% of practices"
  - "<Game>: pp% of <game>s"
  - A side with no readings reads "Practice: No entries" (or "<Game>: No entries").
- The centre shows the practice %, or "—" when practice has no readings.
- "No goal set" behaves as it does today.

### Quick-view cards

- Mirror the main graph: paired half-width bars in the sparkline, or a small nested donut.
- The value reads practice first with the game value beside it, e.g. "92% · G 75%". A side with no readings shows "—".
- The trend pill follows practice.

### Screen readers

- The chart description names both series, both averages, and for the donut both percentages, using the same wording as the label box.
- The data table gets Practice and <Game> columns. A slot that is not logged shows "—", and Availability's "didn't participate" shows "0%".

### Everywhere else

- The bars/donut choice, time ranges, the detail page and the edit-sheet preview work as they do now, drawn in the paired form for related metrics.
- `MetricBarChart`, `AverageBadge`, `GoalDonut`, `MiniDonut` and the sparkline each take the game side as optional input. Without it they draw exactly as today.

## Yes/No bar charts

Added after seeing the paired bars: a No drawn as a zero stub reads as a missing day.

- **Which metrics:** every metric whose chart config has `isYesNo`: Winning Percentage, personal Yes/No metrics, and Availability (both sides; Availability gains `isYesNo`, with 100 as its Yes).
- **Drawing:** the baseline sits in the middle of the plot. Yes is a bar from the baseline to the top, No a bar from the baseline to the bottom, no answer leaves a gap. Yes uses the met colour (green, or blue for a game side), No the muted colour.
- **Axis:** labels read Y and N (W and L for Winning Percentage) instead of numbers.
- **No goal line and no average badge** on these bar charts. The donut and the card's pill keep the share of Yes.
- **Never averaged:** every bar is one logged answer.
  - Main graph: one bar per logged answer by date, whatever the metric's schedule.
  - Quick-view cards: a weekly, monthly, yearly or as-needed Yes/No metric shows its most recent answers, one bar each, up to the card's 7 slots, oldest on the left.
- Quick-view sparklines and the edit-sheet preview follow the same rules.

## Out of scope

- Separate goals for practice and game.
- Related personal metrics.
- Demo mode beyond giving related metrics a generated game series alongside the practice one.

## Testing

- **Stage 1:** the Availability log tree writes and clears the held and participation fields together; old docs with `held: false` read as no event; the 100/0 chart values; GPS game inputs save to `<id>Game`; existing GPS values read as practice.
- **Stage 2:** the paired series, including one-sided days; half-width bars and empty slots; the stub for didn't participate; the stacked averages; nested rings and the three-line label, including one side with no entries; quick-view value text; the screen-reader description and table; unrelated metrics unchanged.

## Branching

The branch starts from DGT-109, which adds the donut. Once DGT-109 merges, it rebases onto main.
