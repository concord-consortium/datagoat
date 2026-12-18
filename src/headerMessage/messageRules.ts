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
const COMEBACK_DAYS = 7;
const STREAK_MIN_DAYS = 3;
const PB_MIN_EARLIER = 2;

function daysBefore(day: Date, n: number): string {
  return toISO(new Date(day.getFullYear(), day.getMonth(), day.getDate() - n));
}

// The rules look at entries logged since the previous choice, and never
// further back than a week.
export function ruleWindowStart(today: Date, lastChosen: string | null): string {
  const limit = daysBefore(today, LOOK_BACK_DAYS);
  return lastChosen && lastChosen > limit ? lastChosen : limit;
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
  const all = metrics.map((metric) => ({ metric, series: readings(metric, entries) }));
  const loggedDays = new Set(all.flatMap((m) => m.series.map((r) => r.date)));
  const inWindow = (r: Reading) => r.date >= from && r.date <= to;

  const before = [...loggedDays].filter((d) => d < from).sort();
  const newestBefore = before[before.length - 1];
  if (newestBefore && newestBefore <= daysBefore(today, COMEBACK_DAYS)) return { kind: "comeback" };

  const personalBest = (time: boolean) =>
    all.some(({ metric, series }) => {
      const config = getMetricChartConfig(metric.id);
      if (config.isYesNo || Boolean(config.timeLayout) !== time) return false;
      if (!time && metric.type !== "performance") return false;
      return hasPersonalBest(series, from, to, Boolean(config.lowerIsBetter));
    });
  if (personalBest(false)) return { kind: "pb" };
  if (personalBest(true)) return { kind: "timePb" };

  const seriesOf = (id: string) => all.find((m) => m.metric.id === id)?.series ?? [];
  if (seriesOf("winningPercentage").some((r) => inWindow(r) && r.value === 1)) return { kind: "bigWin" };
  if ([...seriesOf("scores"), ...seriesOf("goals")].some((r) => inWindow(r) && r.value > 0)) {
    return { kind: "scoreboard" };
  }

  let days = 0;
  while (loggedDays.has(daysBefore(today, days + 1))) days++;
  if (days >= STREAK_MIN_DAYS) return { kind: "streak", days };

  return null;
}
