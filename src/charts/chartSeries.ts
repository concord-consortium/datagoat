import type {
  CompetitionEntry,
  HealthEntry,
  PerformanceEntry,
} from "../types/data";
import { daysAgoFromISO, isoAtDaysAgo, toISO } from "../utils/dates";
import type { SchedulePeriod } from "../types/metricSchedule";
import { PROFILE_CHART_GOALS } from "../data/profileVariants";
import {
  getMetricChartConfig,
  getMetricOverride,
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
  const config = getMetricChartConfig(metricId);
  if (config.timeLayout) return config.formatValue(raw); // no pre-round, no unit suffix
  const decimals = config.avgDecimals ?? 1;
  const rounded = Number(raw.toFixed(decimals));
  const formatted = config.formatValue(rounded);
  return config.unit ? `${formatted} ${config.unit}` : formatted;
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
      // Availability is a tree, not a scalar. Return 1 if both subtrees
      // are answered, otherwise undefined. The chart placeholder doesn't
      // render this anyway; keeping it numeric avoids breaking the
      // shape contract.
      return typeof e.availability?.practiceHeld === "boolean" &&
        typeof e.availability?.gameHeld === "boolean"
        ? 1
        : undefined;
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
  // Non-daily periods only (tests pin it); daily uses buildAlignedSeries's clock.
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

// Compute the average over a date-aligned series. Default behavior:
// filter nulls and average over the days that have data. When
// `nullsCountAsZero` is true, nulls are treated as 0 and the divisor
// is the full series length — useful for availability-style metrics
// where a missing entry semantically means "not available."
export function computeAverage(
  series: Array<{ value: number | null }>,
  options: { nullsCountAsZero?: boolean } = {},
): number | undefined {
  if (options.nullsCountAsZero) {
    if (series.length === 0) return undefined;
    const sum = series.reduce((s, d) => s + (d.value ?? 0), 0);
    return sum / series.length;
  }
  const filled = series
    .map((d) => d.value)
    .filter((v): v is number => v !== null);
  if (filled.length === 0) return undefined;
  return filled.reduce((s, v) => s + v, 0) / filled.length;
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
