import { useMemo } from "react";
import {
  buildAlignedSeries,
  computeAverage,
  formatMetricValue,
  goalAttainment,
  lookupGoalLine,
} from "../../charts/chartSeries";
import { getMetricChartConfig, useChartConfigSync } from "../../charts/metricChartConfig";
import { gameMetricId } from "../../metrics/metricAccessor";
import type { HealthEntry, PerformanceEntry } from "../../types/data";

export interface HealthSummary {
  sparklineData?: Array<{ date: string; value: number | null }>;
  sparklineGoal?: number;
  avgLabel?: string;
}

function summarize(
  metricId: string,
  data: Array<{ date: string; value: number | null }>,
  profileKey: string,
): HealthSummary {
  const goal = lookupGoalLine(metricId, profileKey);
  const config = getMetricChartConfig(metricId);
  // A Yes/No metric's average is neither answer; show the donut's goal-met share.
  if (config.isYesNo) {
    const attained = goalAttainment(data, goal, config);
    return {
      sparklineData: data,
      sparklineGoal: goal,
      avgLabel: attained.status === "ok" ? `${attained.percent}%` : undefined,
    };
  }
  const avg = computeAverage(data);
  return {
    sparklineData: data,
    sparklineGoal: goal,
    avgLabel: avg !== undefined ? formatMetricValue(metricId, avg) : undefined,
  };
}

// Per-metric 7-day summary (sparkline series + goal + formatted average) for
// the leftmost column of health rows, computed from the 365-day health window.
//
// Subscribes to config-overlay changes AND threads the snapshot into the memo
// deps, so a custom-metric config or goal override that registers after first
// render invalidates the memoized goal/average (matching useChartSeries).
export function useHealthSummaries(
  trackedHealthIds: string[],
  entries: HealthEntry[],
  profileKey: string,
): (id: string) => HealthSummary {
  const overlayVersion = useChartConfigSync();

  const summaries = useMemo(() => {
    const map = new Map<string, HealthSummary>();
    for (const mid of trackedHealthIds) {
      const data = buildAlignedSeries({
        type: "health",
        metricId: mid,
        healthEntries: entries,
        competitionEntries: [],
        rangeDays: 7,
      });
      map.set(mid, summarize(mid, data, profileKey));
    }
    return map;
  }, [entries, trackedHealthIds, profileKey, overlayVersion]);

  // The stored value is already a HealthSummary; return it directly rather
  // than copying its three fields into a fresh object on every row per render.
  return (id: string) => summaries.get(id) ?? {};
}

export interface PairedSummary {
  practice: HealthSummary;
  game: HealthSummary;
}

// The same 7-day summary for each side of a related metric, so the practice
// and game inputs each get their own.
export function usePairedSummaries(
  related: Array<{ id: string; type: "health" | "performance" }>,
  healthEntries: HealthEntry[],
  performanceEntries: PerformanceEntry[],
  profileKey: string,
): (id: string) => PairedSummary | undefined {
  const overlayVersion = useChartConfigSync();

  const summaries = useMemo(() => {
    const map = new Map<string, PairedSummary>();
    for (const { id, type } of related) {
      const side = (seriesId: string) =>
        summarize(
          id,
          buildAlignedSeries({
            type,
            metricId: seriesId,
            healthEntries,
            performanceEntries,
            competitionEntries: [],
            rangeDays: 7,
          }),
          profileKey,
        );
      map.set(id, { practice: side(id), game: side(gameMetricId(id)) });
    }
    return map;
  }, [healthEntries, performanceEntries, related, profileKey, overlayVersion]);

  return (id: string) => summaries.get(id);
}
