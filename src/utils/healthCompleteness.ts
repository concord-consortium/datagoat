import { isMetricFilled, type MetricRef } from "../metrics/metricAccessor";
import { metricsDueOn, remainingToLog } from "../metrics/dueToday";
import type { MetricSchedule } from "../types/metricSchedule";
import type { CompetitionEntry, HealthEntry, PerformanceEntry } from "../types/data";
import { toISO } from "./dates";

export type ChipState = "all" | "some" | "none";

export interface DayMetric extends MetricRef {
  schedule?: MetricSchedule;
}

export interface LoggedEntries {
  healthEntries: HealthEntry[];
  performanceEntries: PerformanceEntry[];
  competitionEntries: CompetitionEntry[];
}

export type WasLogged = (metricId: string, day: Date) => boolean;

// Whether a tracked metric has a filled entry on a given day.
export function buildWasLogged(metrics: DayMetric[], entries: LoggedEntries): WasLogged {
  const byDate = {
    health: new Map(entries.healthEntries.map((e) => [e.date, e] as const)),
    performance: new Map(entries.performanceEntries.map((e) => [e.date, e] as const)),
    competition: new Map(entries.competitionEntries.map((e) => [e.date, e] as const)),
  };
  const byId = new Map(metrics.map((m) => [m.id, m]));
  return (id, day) => {
    const m = byId.get(id);
    const entry = m && byDate[m.type].get(toISO(day));
    return !!m && !!entry && isMetricFilled(m, entry);
  };
}

// Completeness for one date across every category, by the same on-pace rule
// as the dashboard's "Log N metrics" header: a due metric is satisfied when
// it is not still remaining that day, so a weekly metric logged earlier in
// its week satisfies a later due day. "all" when every due metric is
// satisfied (or nothing is due), "some" when at least one is, else "none".
export function dayChipState(metrics: DayMetric[], date: Date, wasLogged: WasLogged): ChipState {
  const due = metricsDueOn(metrics, date).length;
  if (due === 0) return "all";
  const satisfied = due - remainingToLog(metrics, date, wasLogged).length;
  if (satisfied === 0) return "none";
  return satisfied === due ? "all" : "some";
}
