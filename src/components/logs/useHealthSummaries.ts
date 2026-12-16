import { useMemo } from "react";
import {
  buildAlignedSeries,
  computeAverage,
  formatMetricValue,
  lookupGoalLine,
} from "../../charts/chartSeries";
import { useChartConfigSync } from "../../charts/metricChartConfig";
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
  const avg = computeAverage(data);
  return {
    sparklineData: data,
    sparklineGoal: lookupGoalLine(metricId, profileKey),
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

// The same 7-day summary for each side of a related performance metric, so
// the Practice and game inputs each get their own.
export function usePairedSummaries(
  relatedIds: string[],
  entries: PerformanceEntry[],
  profileKey: string,
): (id: string) => PairedSummary | undefined {
  const overlayVersion = useChartConfigSync();

  const summaries = useMemo(() => {
    const map = new Map<string, PairedSummary>();
    const side = (seriesId: string, configId: string) =>
      summarize(
        configId,
        buildAlignedSeries({
          type: "performance",
          metricId: seriesId,
          healthEntries: [],
          performanceEntries: entries,
          competitionEntries: [],
          rangeDays: 7,
        }),
        profileKey,
      );
    for (const mid of relatedIds) {
      map.set(mid, { practice: side(mid, mid), game: side(gameMetricId(mid), mid) });
    }
    return map;
  }, [entries, relatedIds, profileKey, overlayVersion]);

  return (id: string) => summaries.get(id);
}
