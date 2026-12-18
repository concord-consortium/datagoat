import type {
  CompetitionEntry,
  HealthEntry,
  PerformanceEntry,
} from "../types/data";
import { daysAgoFromISO, isoAtDaysAgo, toISO, todayMidnight } from "../utils/dates";
import { TIME_RANGE_DAYS } from "./timeRanges";
import type { SchedulePeriod } from "../types/metricSchedule";
import { getCompTermPlural } from "../data/competitionTerms";
import { PROFILE_CHART_GOALS } from "../data/profileVariants";
import {
  getMetricChartConfig,
  getMetricOverride,
  heroGoalOf,
  isYesAnswer,
  meetsGoal,
  yesNoWords,
  type MetricChartConfig,
} from "./metricChartConfig";

// Resolve the chart goal line for a metric in raw units. Precedence:
//   1. a user metric override (getMetricOverride) — beats everything;
//   2. per-profile goals from PROFILE_CHART_GOALS;
//   3. the static goal in metricChartConfig (e.g., Hydration's 3,
//      Availability's 80%).
export function lookupGoalLine(
  metricId: string,
  profileKey: string,
): number | undefined {
  // A user override of the goal wins over every default — including
  // the profile-keyed goals below.
  const override = getMetricOverride(metricId);
  if (override?.goalRaw !== undefined) {
    return override.goalRaw;
  }
  const goals = PROFILE_CHART_GOALS[profileKey];
  if (goals) {
    switch (metricId) {
      case "sleepEfficiency":
        return goals.sleepEffGoal;
      case "protein":
        return goals.proteinGoal;
      case "leanMass":
        return goals.leanMassGoal;
      case "goals":
        return goals.goalsGoal;
      case "assists":
        return goals.assistsGoal;
      case "yards":
        return goals.yardsGoal;
      case "tackles":
        return goals.tacklesGoal;
    }
  }
  return getMetricChartConfig(metricId).goalRaw;
}

// Format a raw metric value for narrative text (chart screen-reader
// descriptions, etc.) using the same per-metric rules as the chart
// badges: avgDecimals for rounding, formatValue for inseparable
// suffixes like "%", and config.unit for separable units like "kg".
//
// Examples:
//   formatMetricValue("sleepEfficiency", 82.5) → "83%"  (avgDecimals: 0)
//   formatMetricValue("leanMass", 65)          → "65 kg"
//   formatMetricValue("protein", 1.42)         → "1.4 g/kg"
//   formatMetricValue("hydration", 3)          → "3"
export function formatMetricValue(metricId: string, raw: number): string {
  return formatConfigValue(getMetricChartConfig(metricId), raw);
}

type FormatConfig = Pick<MetricChartConfig, "formatValue" | "unit" | "timeLayout" | "avgDecimals">;

// Same rules as formatMetricValue, for a config that isn't registered under
// a metric id (the edit sheets' preview).
export function formatConfigValue(config: FormatConfig, raw: number): string {
  if (config.timeLayout) return config.formatValue(raw); // no pre-round, no unit suffix
  const rounded = Number(raw.toFixed(config.avgDecimals ?? 1));
  const formatted = config.formatValue(rounded);
  return config.unit ? `${formatted} ${config.unit}` : formatted;
}

export type GoalAttainment =
  | { status: "noGoal" }
  | { status: "noEntries"; goalRaw: number }
  | { status: "ok"; goalRaw: number; met: number; total: number; percent: number };

// Share of logged entries that meet the goal; days with no entry are left out.
export function goalAttainment(
  data: Array<{ value: number | null }>,
  goalRaw: number | undefined,
  config: Pick<MetricChartConfig, "lowerIsBetter" | "isYesNo">,
): GoalAttainment {
  const goal = goalRaw ?? (config.isYesNo ? 1 : undefined);
  if (goal === undefined) return { status: "noGoal" };
  const values = data.map((d) => d.value).filter((v): v is number => v !== null);
  if (values.length === 0) return { status: "noEntries", goalRaw: goal };
  const met = values.filter((v) => meetsGoal(v, goal, config)).length;
  const total = values.length;
  // A full or empty ring would misstate 199 of 200, or 1 of 201.
  const percent =
    met === total ? 100 : met === 0 ? 0 : Math.min(99, Math.max(1, Math.round((met / total) * 100)));
  return { status: "ok", goalRaw: goal, met, total, percent };
}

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

export function describeHeroGoal(metricId: string): string | null {
  const hero = heroGoalOf(getMetricChartConfig(metricId));
  return hero
    ? `Hero goal: ${hero.name}, ${formatMetricValue(metricId, hero.valueRaw)}.`
    : null;
}

// Profile keys in PROFILE_CHART_GOALS use prototype-style capitalized
// strings ('Male/Strength and Power', 'Female/Endurance', ...). The
// UserProfile type stores them as lowercase enum values, so map back.
export function capitalizeGender(g: string): string {
  switch (g) {
    case "male":
      return "Male";
    case "female":
      return "Female";
    case "non-binary":
      return "Non-binary";
    default:
      return "Unspecified";
  }
}

export function capitalizeAthleteType(t: string): string {
  return t === "endurance" ? "Endurance" : "Strength and Power";
}

export interface BuildSeriesArgs {
  type: "health" | "performance" | "competition";
  metricId: string;
  healthEntries: HealthEntry[];
  competitionEntries: CompetitionEntry[];
  // Optional during the transition: only the new Performance section
  // and dashboard card pass this. Older call sites that pre-date the
  // Performance section leave it undefined; the "performance" branch
  // below treats undefined as an empty list.
  performanceEntries?: PerformanceEntry[];
  rangeDays: number;
}

// Build a date/value series for the selected metric over the given window.
// Skips entries outside [today - rangeDays + 1, today]. Health reads
// the metric off the flat HealthEntry shape; competition reads off the
// metrics map. Non-numeric values are skipped entirely.
export function buildSeries({
  type,
  metricId,
  healthEntries,
  competitionEntries,
  performanceEntries,
  rangeDays,
}: BuildSeriesArgs): Array<{ date: string; value: number }> {
  const out: Array<{ date: string; value: number }> = [];

  if (type === "health") {
    for (const e of healthEntries) {
      const days = daysAgoFromISO(e.date);
      if (Number.isNaN(days) || days >= rangeDays) continue;
      const value = readHealthMetric(e, metricId);
      if (value === undefined) continue;
      out.push({ date: e.date, value });
    }
  } else if (type === "performance") {
    for (const e of performanceEntries ?? []) {
      const days = daysAgoFromISO(e.date);
      if (Number.isNaN(days) || days >= rangeDays) continue;
      const raw = e.metrics?.[metricId];
      if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
      out.push({ date: e.date, value: raw });
    }
  } else {
    for (const e of competitionEntries) {
      const days = daysAgoFromISO(e.date);
      if (Number.isNaN(days) || days >= rangeDays) continue;
      const raw = e.metrics?.[metricId];
      if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
      out.push({ date: e.date, value: raw });
    }
  }

  // The data table is keyed on date; sort ascending so it reads
  // chronologically for SR users. Also produces a stable shape for the
  // future real chart's path generation.
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out;
}

// Older entries can say an event was not held; that day has no reading.
function participationValue(held?: boolean, participated?: boolean): number | undefined {
  if (held !== true || typeof participated !== "boolean") return undefined;
  return participated ? 100 : 0;
}

export function readHealthMetric(
  e: HealthEntry,
  metricId: string,
): number | undefined {
  switch (metricId) {
    case "hydration":
      return typeof e.hydration === "number" && Number.isFinite(e.hydration)
        ? e.hydration
        : undefined;
    case "sleepTime":
      return typeof e.sleepTime === "number" && Number.isFinite(e.sleepTime)
        ? e.sleepTime
        : undefined;
    case "sleepEfficiency":
      return typeof e.sleepEfficiency === "number" &&
        Number.isFinite(e.sleepEfficiency)
        ? e.sleepEfficiency
        : undefined;
    case "protein":
      return typeof e.protein === "number" && Number.isFinite(e.protein)
        ? e.protein
        : undefined;
    case "leanMass":
      return typeof e.leanMass === "number" && Number.isFinite(e.leanMass)
        ? e.leanMass
        : undefined;
    case "availability":
      return participationValue(e.availability?.practiceHeld, e.availability?.practiceParticipation);
    case "availabilityGame":
      return participationValue(e.availability?.gameHeld, e.availability?.gameParticipation);
    default: {
      // Custom health metric ids: values live in entry.customMetrics
      // rather than as typed fields. A stored 0 is valid data and flows
      // through unchanged; only non-numeric / non-finite / absent values
      // become undefined (the "not logged" state).
      const raw = e.customMetrics?.[metricId];
      if (typeof raw === "number" && Number.isFinite(raw)) {
        return raw;
      }
      return undefined;
    }
  }
}

export function metricValuesByDate({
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

// The side a trend follows: practice, or the game side when only it has readings.
export function trendSeries(series: SeriesPoint[]): Array<{ date: string; value: number | null }> {
  const practiceLogged = series.some((d) => d.value !== null);
  return practiceLogged || !isPaired(series) ? series : gameSeries(series);
}

export function isPaired(series: ReadonlyArray<SeriesPoint>): boolean {
  return series.some((d) => d.gameValue !== undefined);
}

// Same args as buildSeries, but emits one entry per day in the range
// (oldest first, today last) with null for days with no entry. The
// bar chart consumes this so it can render today-ghost when today is
// null and leave empty slots for missing past days.
//
// 0 is preserved as valid data for both health and competition metrics.
// "Not logged" is encoded as undefined / missing key, propagating to
// null in the aligned output for the chart's empty-slot rendering.
export function buildAlignedSeries({
  type,
  metricId,
  healthEntries,
  competitionEntries,
  performanceEntries,
  rangeDays,
}: BuildSeriesArgs): Array<{ date: string; value: number | null }> {
  const valueByDate = metricValuesByDate({
    type,
    metricId,
    healthEntries,
    competitionEntries,
    performanceEntries,
  });

  const out: Array<{ date: string; value: number | null }> = [];
  for (let i = rangeDays - 1; i >= 0; i--) {
    const date = isoAtDaysAgo(i);
    const v = valueByDate.get(date);
    out.push({ date, value: v === undefined ? null : v });
  }
  return out;
}

const QUICK_VIEW_SLOTS = 7;

interface PeriodSeriesArgs extends Omit<BuildSeriesArgs, "rangeDays"> {
  period: SchedulePeriod;
}

// Last day of the period `k` periods back from the one ending today. A month
// or year back clamps to a shorter month's last day. As-needed metrics split
// the main chart's one-year range into equal periods.
function periodEnd(period: Exclude<SchedulePeriod, "daily">, today: Date, k: number): Date {
  const [y, m, d] = [today.getFullYear(), today.getMonth(), today.getDate()];
  const clamped = (year: number, month: number) =>
    new Date(year, month, Math.min(d, new Date(year, month + 1, 0).getDate()));
  if (period === "weekly") return new Date(y, m, d - 7 * k);
  if (period === "monthly") return clamped(y, m - k);
  if (period === "yearly") return clamped(y - k, m);
  return new Date(y, m, d - Math.round((k * TIME_RANGE_DAYS["1y"]) / QUICK_VIEW_SLOTS));
}

// Seven slots for a Quick View card, oldest first, ending today like the
// main chart: one period of the metric's cadence each, holding the average
// of that period's entries and keyed by the period's last day.
export function buildPeriodSeries(
  args: PeriodSeriesArgs,
): Array<{ date: string; value: number | null }> {
  const { period } = args;
  if (period === "daily") return buildAlignedSeries({ ...args, rangeDays: QUICK_VIEW_SLOTS });

  const valueByDate = metricValuesByDate(args);
  const dates = [...valueByDate.keys()].sort();
  const today = todayMidnight();
  return Array.from({ length: QUICK_VIEW_SLOTS }, (_, i) => {
    const k = QUICK_VIEW_SLOTS - 1 - i;
    const end = toISO(periodEnd(period, today, k));
    const after = toISO(periodEnd(period, today, k + 1));
    const values = dates.filter((d) => d > after && d <= end).map((d) => valueByDate.get(d)!);
    return { date: end, value: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null };
  });
}

// The values logged inside the quick-view window (the last 7 periods), one
// per entry, for counts that the per-period averages would distort. Daily
// metrics keep their aligned series, blank days included.
export function periodWindowValues(args: PeriodSeriesArgs): Array<{ value: number | null }> {
  const { period } = args;
  if (period === "daily") return buildAlignedSeries({ ...args, rangeDays: QUICK_VIEW_SLOTS });
  const today = todayMidnight();
  const end = toISO(periodEnd(period, today, 0));
  const after = toISO(periodEnd(period, today, QUICK_VIEW_SLOTS));
  return [...metricValuesByDate(args)]
    .filter(([d]) => d > after && d <= end)
    .map(([, value]) => ({ value }));
}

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

// Average over the days that have data.
export function computeAverage(series: Array<{ value: number | null }>): number | undefined {
  const filled = series
    .map((d) => d.value)
    .filter((v): v is number => v !== null);
  if (filled.length === 0) return undefined;
  return filled.reduce((s, v) => s + v, 0) / filled.length;
}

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

export type Trend =
  | { kind: "none" }
  | { kind: "steady" }
  | { kind: "better" | "worse"; arrow: "▲" | "▼"; pct?: number };

// First-half vs second-half average of the data points (prototype
// _qvTrendChip). The arrow follows the raw value; better/worse follows the
// metric's goal direction. A zero first-half average has no meaningful
// percent change, so `pct` is left out.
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
  const kind = better ? "better" : "worse";
  const arrow = b > a ? "▲" : "▼";
  if (a === 0) return { kind, arrow };
  const pct = Math.abs(Math.round(((b - a) / a) * 100));
  if (pct === 0) return { kind: "steady" };
  return { kind, arrow, pct };
}
