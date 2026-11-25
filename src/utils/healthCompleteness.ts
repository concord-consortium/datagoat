import { isMetricFilled, type MetricRef } from "../metrics/metricAccessor";
import { isScheduleDueOn } from "../metrics/dueToday";
import type { MetricSchedule } from "../types/metricSchedule";
import type { CompetitionEntry, HealthEntry, PerformanceEntry } from "../types/data";

export type ChipState = "all" | "some" | "none";

export interface DayMetric extends MetricRef {
  schedule?: MetricSchedule;
}

export interface DayEntries {
  health: HealthEntry | null;
  performance: PerformanceEntry | null;
  competition: CompetitionEntry | null;
}

// Completeness for one date across every category: "all" when every metric
// scheduled that day is logged, "some" when at least one is, else "none".
// A day with nothing due is complete.
// The log page chip and the dashboard calendar both use this, so they agree.
export function dayChipState(metrics: DayMetric[], date: Date, entries: DayEntries): ChipState {
  const due = metrics.filter((m) => m.schedule !== undefined && isScheduleDueOn(m.schedule, date));
  if (due.length === 0) return "all";
  const filled = due.filter((m) => {
    const entry = entries[m.type];
    return entry !== null && isMetricFilled(m, entry);
  }).length;
  if (filled === 0) return "none";
  return filled === due.length ? "all" : "some";
}
