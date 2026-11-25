import { useEffect, useState } from "react";
import CustomMetricIcon from "@/icons/custom-metric.svg?react";
import { MetricChart } from "../../charts/MetricChart";
import { SelectField } from "../form/SelectField";
import {
  TimeRangePicker,
  TIME_RANGE_DAYS,
  rangeDescriptionPhrase,
  rangeForPeriod,
  type TimeRangeKey,
} from "./TimeRangePicker";
import type { DashboardChartSettings } from "../../types/profile";
import type {
  CompetitionEntry,
  HealthEntry,
  PerformanceEntry,
} from "../../types/data";
import { useUser } from "../../contexts/UserContext";
import { DEFAULT_PROFILE_KEY } from "../../data/profileVariants";
import {
  capitalizeAthleteType,
  capitalizeGender,
  computeAverage,
  formatMetricValue,
  lookupGoalLine,
} from "../../charts/chartSeries";
import {
  getMetricChartConfig,
  useChartConfigSync,
} from "../../charts/metricChartConfig";
import { useChartSeries } from "../../charts/useChartSeries";
import { useDemoMode } from "../../contexts/DemoModeContext";
import type { TrackedMetric } from "../logs/useTrackedMetrics";
import css from "./DashboardChartCard.module.css";

// Narrow a persisted range string (stored loosely as `string` on the
// profile doc) back to a TimeRangeKey, ignoring stale/unknown values
// from an older build so the card falls back to the default.
function isTimeRangeKey(value: string | undefined): value is TimeRangeKey {
  // Own-property check, not `in`: `in` would accept inherited keys like
  // "toString"/"constructor", and TIME_RANGE_DAYS["toString"] is a
  // function, not a day count - which would break chart slicing.
  return value !== undefined && Object.hasOwn(TIME_RANGE_DAYS, value);
}

interface DashboardChartCardProps {
  tracked: TrackedMetric[];
  healthEntries: HealthEntry[];
  performanceEntries: PerformanceEntry[];
  competitionEntries: CompetitionEntry[];
  // When true, the parent's DataContext is still loading. Render a
  // distinguishable skeleton variant of the placeholder per spec
  // "Empty data handling" - never flash zero-value axes during load.
  loading?: boolean;
  // The metric actually shown (after fallback), so the dashboard can leave
  // it out of the Quick Views grid.
  onSelectedChange?: (metricId: string) => void;
}

// Wraps MetricChart placeholder + metric picker (SelectField) +
// TimeRangePicker. Reads the active metric from local state, slices the
// data array to the selected time range, and forwards through to the
// chart placeholder. The follow-up "real chart" PR swaps the placeholder
// without touching this wrapper.
export function DashboardChartCard({
  tracked,
  healthEntries,
  performanceEntries,
  competitionEntries,
  loading = false,
  onSelectedChange,
}: DashboardChartCardProps) {
  useChartConfigSync();
  const { loadState, updateProfile } = useUser();
  const profile = loadState.status === "loaded" ? loadState.profile : null;
  const profileKey = profile
    ? `${capitalizeGender(profile.gender)}/${capitalizeAthleteType(profile.athleteType)}`
    : DEFAULT_PROFILE_KEY;

  // Seed both picks from the persisted profile doc (DGT-64) so they
  // survive reload. ProtectedRoute guarantees the profile is loaded
  // before the dashboard mounts, so this initializer reliably sees the
  // saved values on first render. A stale persisted metric id (no
  // longer tracked) falls through to `tracked[0]` at the `metric`
  // lookup below; an unknown range string falls back to "7d".
  const savedChart = profile?.dashboardCharts?.main ?? profile?.dashboardCharts?.health;
  const [selectedMetricId, setSelectedMetricId] = useState<string>(
    savedChart?.metric ?? tracked[0]?.id ?? "",
  );
  const [range, setRange] = useState<TimeRangeKey>(
    isTimeRangeKey(savedChart?.range) ? savedChart.range : "7d",
  );
  const demoMode = useDemoMode();

  // metric is undefined when no metrics are tracked - handled by the
  // empty-state return below.
  const metric = tracked.find((m) => m.id === selectedMetricId) ?? tracked[0];

  useEffect(() => {
    if (metric) onSelectedChange?.(metric.id);
  }, [metric?.id, onSelectedChange]);

  // Persist this card's pick to the profile doc. Fire-and-forget,
  // matching the metric-toggle writes on /setup/tracking: the pick is
  // already applied locally via setState, so a failed write only costs
  // persistence across reloads, not the current interaction.
  //
  // Writes only `main`, built from live local state (the profile snapshot
  // lags a round-trip, so sourcing from it could write back a stale pick).
  // Older per-section keys are left untouched.
  const persistChart = (patch: DashboardChartSettings) => {
    void updateProfile({
      dashboardCharts: {
        main: { metric: metric?.id, range, ...patch },
      },
    });
  };

  const series = useChartSeries({
    type: metric?.type ?? "health",
    metricId: metric?.id ?? "",
    healthEntries,
    competitionEntries,
    performanceEntries,
    rangeDays: TIME_RANGE_DAYS[range],
    demoMode,
  });

  if (!metric) {
    return (
      <div className={css.chartCard}>
        <p className={css.emptyState}>No tracked metrics.</p>
      </div>
    );
  }

  const config = getMetricChartConfig(metric.id);
  const average = computeAverage(series, {
    nullsCountAsZero: config.nullsCountAsZero,
  });
  const goalLine = lookupGoalLine(metric.id, profileKey);

  // Compose the chart description for SR users — includes goal and
  // average context that the visual chart conveys.
  const description = loading
    ? `${metric.name} chart is loading.`
    : [
        `${metric.name} ${rangeDescriptionPhrase(range)}.`,
        goalLine !== undefined
          ? `Goal: ${formatMetricValue(metric.id, goalLine)}.`
          : null,
        average !== undefined
          ? `Recent average: ${formatMetricValue(metric.id, average)}.`
          : null,
      ]
        .filter(Boolean)
        .join(" ");

  // Addable built-ins and user custom metrics ship without a
  // designer-final glyph; fall back to the generic custom-metric icon
  // so every picker row (and the closed-state trigger) stays aligned.
  const selectOptions = tracked.map((m) => ({
    value: m.id,
    label: m.name,
    Icon: m.builtInDef?.Icon ?? CustomMetricIcon,
  }));

  return (
    <div className={css.chartCard}>
      <div className={css.chartCardControls}>
        <div className={css.metricSelectWrap}>
          <SelectField
            label="Metric"
            labelVisuallyHidden
            options={selectOptions}
            value={metric.id}
            onChange={(e) => {
              const nextId = e.target.value;
              const next = tracked.find((m) => m.id === nextId);
              const jump = next?.schedule ? rangeForPeriod(next.schedule.period) : undefined;
              setSelectedMetricId(nextId);
              if (jump) setRange(jump);
              persistChart({ metric: nextId, ...(jump ? { range: jump } : {}) });
            }}
          />
        </div>
      </div>
      <MetricChart
        type={config.chartType}
        metricId={metric.id}
        data={loading ? [] : series}
        goalLine={goalLine}
        averageLine={average}
        title={metric.name}
        description={description}
        rangeKey={range}
        loading={loading}
      />
      <TimeRangePicker
        value={range}
        onChange={(next) => {
          setRange(next);
          persistChart({ range: next });
        }}
        ariaLabel={`${metric.name} time range`}
      />
    </div>
  );
}

