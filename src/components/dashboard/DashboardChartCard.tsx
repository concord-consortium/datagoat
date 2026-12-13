import { useState } from "react";
import CustomMetricIcon from "@/icons/custom-metric.svg?react";
import { MetricChart } from "../../charts/MetricChart";
import { SelectField } from "../form/SelectField";
import { ChartTypeToggle } from "./ChartTypeToggle";
import { TimeRangePicker, rangeDescriptionPhrase } from "./TimeRangePicker";
import { TrendPill, describeTrend } from "./TrendPill";
import { TIME_RANGE_DAYS, rangeForPeriod, type TimeRangeKey } from "../../charts/timeRanges";
import type {
  CompetitionEntry,
  HealthEntry,
  PerformanceEntry,
} from "../../types/data";
import { useUser } from "../../contexts/UserContext";
import { DEFAULT_PROFILE_KEY } from "../../data/profileVariants";
import { getCompTermLabel } from "../../data/competitionTerms";
import {
  capitalizeAthleteType,
  capitalizeGender,
  computeAverage,
  describeGoalAttainment,
  describeHeroGoal,
  describePairedAverages,
  describeYesNo,
  formatMetricValue,
  isPaired,
  lookupGoalLine,
} from "../../charts/chartSeries";
import {
  chartKindOf,
  getBaseMetricChartConfig,
  getMetricChartConfig,
  useChartConfigSync,
  type ChartKind,
} from "../../charts/metricChartConfig";
import { useChartSeries } from "../../charts/useChartSeries";
import { useCustomMetrics } from "../../contexts/CustomMetricsContext";
import { useMetricOverrides } from "../../contexts/MetricOverridesContext";
import { useDemoMode } from "../../contexts/DemoModeContext";
import type { TrackedMetric } from "../logs/useTrackedMetrics";
import css from "./DashboardChartCard.module.css";

const NO_TREND_SIZER = { kind: "none", text: "No trend", summary: "" } as const;

interface DashboardChartCardProps {
  tracked: TrackedMetric[];
  healthEntries: HealthEntry[];
  performanceEntries: PerformanceEntry[];
  competitionEntries: CompetitionEntry[];
  // When true, the parent's DataContext is still loading. Render a
  // distinguishable skeleton variant of the placeholder per spec
  // "Empty data handling" - never flash zero-value axes during load.
  loading?: boolean;
  // Controlled by the dashboard, which also keeps this metric out of the
  // Quick Views grid. An id not in `tracked` renders the empty state.
  selectedMetricId: string;
  onSelect: (metricId: string) => void;
}

// Wraps MetricChart placeholder + metric picker (SelectField) +
// TimeRangePicker. Shows the metric the parent selects, slices the data array to the selected time range, and forwards through to the
// chart placeholder. The follow-up "real chart" PR swaps the placeholder
// without touching this wrapper.
export function DashboardChartCard({
  tracked,
  healthEntries,
  performanceEntries,
  competitionEntries,
  loading = false,
  selectedMetricId,
  onSelect,
}: DashboardChartCardProps) {
  useChartConfigSync();
  const { loadState, updateProfile } = useUser();
  const profile = loadState.status === "loaded" ? loadState.profile : null;
  const profileKey = profile
    ? `${capitalizeGender(profile.gender)}/${capitalizeAthleteType(profile.athleteType)}`
    : DEFAULT_PROFILE_KEY;
  const gameLabel = getCompTermLabel(profile?.competitionTerm ?? "");

  const demoMode = useDemoMode();
  const { saveOverride } = useMetricOverrides();
  const { updateMetric } = useCustomMetrics();

  // metric is undefined when nothing is tracked - handled by the
  // empty-state return below.
  const metric = tracked.find((m) => m.id === selectedMetricId);

  // The range is exploratory and never saved: each metric opens at the
  // range that fits its cadence, and a manual pick lasts until the metric
  // changes.
  const [picked, setPicked] = useState<{ metricId: string; range: TimeRangeKey } | null>(null);
  const range: TimeRangeKey =
    picked && picked.metricId === metric?.id
      ? picked.range
      : rangeForPeriod(metric?.schedule?.period ?? "daily");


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
  const average = computeAverage(series);
  const goalLine = lookupGoalLine(metric.id, profileKey);
  const trend = describeTrend(series, config, rangeDescriptionPhrase(range));

  const chartKind = chartKindOf(config);
  const chooseChartKind = (next: ChartKind) => {
    if (next === chartKind) return;
    // Fire-and-forget like the metric picker; the overlay updates when the
    // write lands. A built-in's default is stored as "no override".
    const save = metric.customDef
      ? updateMetric(metric.id, { chartType: next })
      : saveOverride(metric.id, {
          chartType: next === chartKindOf(getBaseMetricChartConfig(metric.id)) ? null : next,
        });
    save.catch((err) => {
      // eslint-disable-next-line no-console
      console.error("Failed to save the graph type", err);
    });
  };

  // Compose the chart description for SR users — includes goal and
  // average context that the visual chart conveys.
  const description = loading
    ? `${metric.name} chart is loading.`
    : chartKind === "donut"
    ? [
        `${metric.name} ${rangeDescriptionPhrase(range)}.`,
        describeGoalAttainment(config, series, goalLine, gameLabel),
        `Trend: ${trend.summary}.`,
      ].join(" ")
    : config.isYesNo
    ? [
        `${metric.name} ${rangeDescriptionPhrase(range)}.`,
        describeYesNo(config, series, gameLabel),
        `Trend: ${trend.summary}.`,
      ].join(" ")
    : [
        `${metric.name} ${rangeDescriptionPhrase(range)}.`,
        goalLine !== undefined
          ? `Goal: ${formatMetricValue(metric.id, goalLine)}.`
          : null,
        describeHeroGoal(metric.id),
        isPaired(series)
          ? describePairedAverages(metric.id, series, gameLabel)
          : average !== undefined
            ? `Recent average: ${formatMetricValue(metric.id, average)}.`
            : null,
        `Trend: ${trend.summary}.`,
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
            tourTarget="dash-chart-picker"
            options={selectOptions}
            value={metric.id}
            onChange={(e) => {
              const nextId = e.target.value;
              onSelect(nextId);
              // Fire-and-forget like the /setup/tracking toggles: a failed
              // write only loses the pick across reloads. Older keys stay.
              void updateProfile({ dashboardCharts: { main: { metric: nextId } } });
            }}
          />
        </div>
        <span className={css.trendSlot}>
          <span className={css.trendSizer} aria-hidden="true">
            <TrendPill trend={NO_TREND_SIZER} className={css.trend} />
          </span>
          {!loading && <TrendPill trend={trend} className={css.trend} />}
        </span>
      </div>
      <MetricChart
        type={config.chartType}
        metricId={metric.id}
        data={loading ? [] : series}
        goalLine={goalLine}
        averageLine={average}
        title={metric.name}
        description={description}
        gameLabel={gameLabel}
        rangeKey={range}
        loading={loading}
        href={`/log?metric=${encodeURIComponent(metric.id)}`}
        linkLabel={`Log ${metric.name} data`}
        tourTarget="dash-chart"
      />
      <div className={css.rangeRow}>
        <TimeRangePicker
          value={range}
          onChange={(next) => setPicked({ metricId: metric.id, range: next })}
          ariaLabel={`${metric.name} time range`}
          tourTarget="dash-range"
        />
        <ChartTypeToggle
          value={chartKind}
          onChange={chooseChartKind}
          ariaLabel={`${metric.name} graph type`}
        />
      </div>
    </div>
  );
}

