import { metricValuesByDate } from "../charts/chartSeries";
import { getMetricChartConfig } from "../charts/metricChartConfig";
import { gameMetricId, isRelatedMetric } from "../metrics/metricAccessor";
import { addDaysISO, toISO } from "../utils/dates";
import type { SummaryEntries, SummaryMetric } from "./weeklySummary";

// In the order the rules are tried.
export const RULE_KINDS = ["comeback", "pb", "timePb", "bigWin", "scoreboard", "streak"] as const;
type RuleKind = (typeof RULE_KINDS)[number];

export type RuleMessage = { kind: Exclude<RuleKind, "streak"> } | { kind: "streak"; days: number };

const LOOK_BACK_DAYS = 7;
const COMEBACK_GAP_DAYS = 7;
const STREAK_MIN_DAYS = 3;
const PB_MIN_EARLIER = 2;

// The rules look at entries logged since the previous choice, and never
// further back than a week.
function ruleWindowStart(today: string, lastChosen: string | null): string {
  const limit = addDaysISO(today, -LOOK_BACK_DAYS);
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
  skip,
}: {
  metrics: SummaryMetric[];
  entries: SummaryEntries;
  today: Date;
  lastChosen: string | null;
  skip?: RuleMessage["kind"];
}): RuleMessage | null {
  const to = toISO(today);
  const from = ruleWindowStart(to, lastChosen);
  const tracked = metrics.map((metric) => ({ metric, series: readings(metric, entries) }));
  const loggedDays = new Set(tracked.flatMap((m) => m.series.map((r) => r.date)));
  const inWindow = (r: Reading) => r.date >= from && r.date <= to;
  const seriesOf = (id: string) => tracked.find((m) => m.metric.id === id)?.series ?? [];

  const comeback = (): boolean => {
    const sortedDays = [...loggedDays].sort();
    const firstInWindow = sortedDays.find((d) => d >= from && d <= to);
    if (!firstInWindow) return false;
    const previous = sortedDays.filter((d) => d < firstInWindow).pop();
    return previous !== undefined && previous <= addDaysISO(firstInWindow, -COMEBACK_GAP_DAYS);
  };

  const bestKind = (metric: SummaryMetric): "pb" | "timePb" | null => {
    const config = getMetricChartConfig(metric.id);
    if (config.isYesNo) return null;
    // Sleep Time has a time layout too, but a longer sleep is not a record to celebrate.
    if (config.timeLayout) return metric.type === "health" ? null : "timePb";
    return metric.type === "performance" ? "pb" : null;
  };
  const personalBest = (kind: "pb" | "timePb"): boolean =>
    tracked.some(
      ({ metric, series }) =>
        bestKind(metric) === kind &&
        hasPersonalBest(series, from, to, Boolean(getMetricChartConfig(metric.id).lowerIsBetter)),
    );

  const streakDays = (): number => {
    let days = 0;
    while (loggedDays.has(addDaysISO(to, -(days + 1)))) days++;
    return days;
  };

  const rules: Record<RuleKind, () => RuleMessage | null> = {
    comeback: () => (comeback() ? { kind: "comeback" } : null),
    pb: () => (personalBest("pb") ? { kind: "pb" } : null),
    timePb: () => (personalBest("timePb") ? { kind: "timePb" } : null),
    bigWin: () => (seriesOf("winningPercentage").some((r) => inWindow(r) && r.value === 1) ? { kind: "bigWin" } : null),
    scoreboard: () =>
      [...seriesOf("scores"), ...seriesOf("goals")].some((r) => inWindow(r) && r.value > 0)
        ? { kind: "scoreboard" }
        : null,
    streak: () => {
      const days = streakDays();
      return days >= STREAK_MIN_DAYS ? { kind: "streak", days } : null;
    },
  };

  // A streak is never skipped: its count is new every day.
  for (const kind of RULE_KINDS) {
    if (kind === skip && kind !== "streak") continue;
    const message = rules[kind]();
    if (message) return message;
  }
  return null;
}
