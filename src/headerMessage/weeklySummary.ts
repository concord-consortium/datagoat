import { formatMetricValue, lookupGoalLine, metricValuesByDate } from "../charts/chartSeries";
import { getMetricChartConfig, isYesAnswer, meetsGoal } from "../charts/metricChartConfig";
import { gameMetricId, isRelatedMetric } from "../metrics/metricAccessor";
import type { CompetitionEntry, HealthEntry, PerformanceEntry } from "../types/data";
import { toISO } from "../utils/dates";

export interface SummaryMetric {
  id: string;
  name: string;
  type: "health" | "performance" | "competition";
}

export interface SummaryEntries {
  healthEntries: HealthEntry[];
  performanceEntries: PerformanceEntry[];
  competitionEntries: CompetitionEntry[];
}

export interface WeeklySummary {
  // ISO date of the Sunday the summarized week starts on.
  weekStart: string;
  lines: [string, string, string];
}

// The Sunday-to-Saturday week that ended most recently, in local time.
export function summaryWeekStart(today: Date): Date {
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() - 7);
}

interface DateRange {
  from: string;
  to: string;
}

function weekRange(start: Date): DateRange {
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return { from: toISO(start), to: toISO(end) };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// A related metric's game readings count as readings of their own.
function readings(metric: SummaryMetric, entries: SummaryEntries, range: DateRange): number[] {
  const ids = isRelatedMetric(metric.id) ? [metric.id, gameMetricId(metric.id)] : [metric.id];
  const values: number[] = [];
  for (const metricId of ids) {
    for (const [date, value] of metricValuesByDate({ type: metric.type, metricId, ...entries })) {
      if (date >= range.from && date <= range.to) values.push(value);
    }
  }
  return values;
}

function formatAverage(metricId: string, values: number[]): string {
  if (getMetricChartConfig(metricId).isYesNo) {
    return `${Math.round((values.filter(isYesAnswer).length / values.length) * 100)}%`;
  }
  return formatMetricValue(metricId, values.reduce((sum, v) => sum + v, 0) / values.length);
}

// Yes/No metrics always count: each Yes meets the goal.
function goalTest(metricId: string, profileKey: string): ((value: number) => boolean) | null {
  const config = getMetricChartConfig(metricId);
  if (config.isYesNo) return isYesAnswer;
  const goal = lookupGoalLine(metricId, profileKey);
  return goal === undefined ? null : (value) => meetsGoal(value, goal, config);
}

export function buildWeeklySummary({
  metrics,
  entries,
  mainMetricId,
  profileKey,
  today,
}: {
  metrics: SummaryMetric[];
  entries: SummaryEntries;
  mainMetricId: string | undefined;
  profileKey: string;
  today: Date;
}): WeeklySummary | null {
  const start = summaryWeekStart(today);
  const week = weekRange(start);
  const weekBefore = weekRange(new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7));

  const weekly = metrics.map((metric) => ({ metric, values: readings(metric, entries, week) }));
  const total = weekly.reduce((n, w) => n + w.values.length, 0);
  if (total === 0) return null;

  const main = weekly.find((w) => w.metric.id === mainMetricId) ?? weekly[0];
  let averageLine: string;
  if (main.values.length === 0) {
    averageLine = `You didn't log ${main.metric.name} over the last week.`;
  } else {
    const average = formatAverage(main.metric.id, main.values);
    const before = readings(main.metric, entries, weekBefore);
    averageLine =
      before.length === 0
        ? `Over the last week, your average ${main.metric.name} was ${average}.`
        : `Over the last week, your average ${main.metric.name} was ${average}, compared to ${formatAverage(main.metric.id, before)} the week before.`;
  }

  const logged = weekly.filter((w) => w.values.length > 0).length;
  const loggedLine = `Over the last week, you logged ${plural(logged, "metric")}, ${plural(total, "time")}.`;

  let goalMetrics = 0;
  let goalTimes = 0;
  for (const w of weekly) {
    const meets = goalTest(w.metric.id, profileKey);
    if (!meets) continue;
    const met = w.values.filter(meets).length;
    goalTimes += met;
    if (met > 0) goalMetrics++;
  }
  const goalLine =
    goalTimes === 0
      ? "Over the last week, you reached your goal 0 times."
      : `Over the last week, you reached your goal for ${plural(goalMetrics, "metric")}, ${plural(goalTimes, "time")}.`;

  return { weekStart: week.from, lines: [averageLine, loggedLine, goalLine] };
}
