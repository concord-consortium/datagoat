import { metricValuesByDate } from "../charts/chartSeries";
import { getMetricChartConfig } from "../charts/metricChartConfig";
import { gameMetricId, isRelatedMetric } from "../metrics/metricAccessor";
import { toISO } from "../utils/dates";
import type { SummaryEntries, SummaryMetric } from "./weeklySummary";

export type RuleMessage =
  | { kind: "comeback" }
  | { kind: "pb" }
  | { kind: "timePb" }
  | { kind: "bigWin" }
  | { kind: "scoreboard" }
  | { kind: "streak"; days: number };

const LOOK_BACK_DAYS = 7;
const COMEBACK_GAP_DAYS = 7;
const STREAK_MIN_DAYS = 3;
const PB_MIN_EARLIER = 2;

function daysBefore(day: Date, n: number): string {
  return toISO(new Date(day.getFullYear(), day.getMonth(), day.getDate() - n));
}

// The rules look at entries logged since the previous choice, and never
// further back than a week.
function ruleWindowStart(today: Date, lastChosen: string | null): string {
  const limit = daysBefore(today, LOOK_BACK_DAYS);
  return lastChosen && lastChosen > limit ? lastChosen : limit;
}

function parseISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

interface Reading {
  date: string;
  value: number;
}

// A related metric's practice and game readings form one series.
function readings(metric: SummaryMetric, entries: SummaryEntries): Reading[] {
  const ids = isRelatedMetric(metric.id) ? [metric.id, gameMetricId(metric.id)] : [metric.id];
  return ids.flatMap((metricId) =>
    [...metricValuesByDate({ type: metric.type, metricId, ...entries })].map(([date, value]) => ({ date, value })),
  );
}

function hasPersonalBest(series: Reading[], from: string, to: string, lowerIsBetter: boolean): boolean {
  const beats = (a: number, b: number) => (lowerIsBetter ? a < b : a > b);
  return series.some((r) => {
    if (r.date < from || r.date > to) return false;
    const earlier = series.filter((e) => e.date < r.date);
    return earlier.length >= PB_MIN_EARLIER && earlier.every((e) => beats(r.value, e.value));
  });
}

export function findRuleMessage({
  metrics,
  entries,
  today,
  lastChosen,
}: {
  metrics: SummaryMetric[];
  entries: SummaryEntries;
  today: Date;
  lastChosen: string | null;
}): RuleMessage | null {
  const from = ruleWindowStart(today, lastChosen);
  const to = toISO(today);
  const tracked = metrics.map((metric) => ({ metric, series: readings(metric, entries) }));
  const loggedDays = new Set(tracked.flatMap((m) => m.series.map((r) => r.date)));
  const inWindow = (r: Reading) => r.date >= from && r.date <= to;

  const sortedDays = [...loggedDays].sort();
  const firstInWindow = sortedDays.find((d) => d >= from && d <= to);
  if (firstInWindow) {
    const previous = sortedDays.filter((d) => d < firstInWindow).pop();
    if (previous && previous <= daysBefore(parseISO(firstInWindow), COMEBACK_GAP_DAYS)) return { kind: "comeback" };
  }

  const bestKind = (metric: SummaryMetric): "pb" | "timePb" | null => {
    const config = getMetricChartConfig(metric.id);
    if (config.isYesNo) return null;
    // Sleep Time has a time layout too, but a longer sleep is not a record to celebrate.
    if (config.timeLayout) return metric.type === "health" ? null : "timePb";
    return metric.type === "performance" ? "pb" : null;
  };
  for (const kind of ["pb", "timePb"] as const) {
    const hit = tracked.some(
      ({ metric, series }) =>
        bestKind(metric) === kind &&
        hasPersonalBest(series, from, to, Boolean(getMetricChartConfig(metric.id).lowerIsBetter)),
    );
    if (hit) return { kind };
  }

  const seriesOf = (id: string) => tracked.find((m) => m.metric.id === id)?.series ?? [];
  if (seriesOf("winningPercentage").some((r) => inWindow(r) && r.value === 1)) return { kind: "bigWin" };
  if ([...seriesOf("scores"), ...seriesOf("goals")].some((r) => inWindow(r) && r.value > 0)) {
    return { kind: "scoreboard" };
  }

  let days = 0;
  while (loggedDays.has(daysBefore(today, days + 1))) days++;
  if (days >= STREAK_MIN_DAYS) return { kind: "streak", days };

  return null;
}
