import { useId, useState } from "react";
import clsx from "clsx";
import { MetricChart } from "../../charts/MetricChart";
import {
  computeAverage,
  describeGoalAttainment,
  describeYesNo,
  gameSeries,
  isPaired,
  withGameValues,
  type SeriesPoint,
} from "../../charts/chartSeries";
import { gameMetricId, isRelatedMetric } from "../../metrics/metricAccessor";
import {
  heroGoalOf,
  isOnAxis,
  stretchToInclude,
  type MetricChartConfig,
} from "../../charts/metricChartConfig";
import { generatePreviewSeries } from "../../charts/previewSeries";
import { TIME_RANGE_DAYS, type TimeRangeKey } from "../../charts/timeRanges";
import { TimeRangePicker } from "../dashboard/TimeRangePicker";
import { ChartHeading } from "../../charts/ChartHeading";
import { If } from "../common/If";
import fields from "../form/fields.module.css";
import css from "./MetricChartPreview.module.css";

interface MetricChartPreviewProps {
  // Seeds the sample data, so it must stay the same while the user types.
  metricId: string;
  name: string;
  // The settings to draw with, including the final y-axis.
  config: MetricChartConfig;
  // Makes one sample value from a seeded random number source.
  random: (rng: () => number) => number;
  goal?: number;
  // The goal values Save accepts, when the metric limits them. A goal
  // outside this range gets the range in the note instead of y-axis advice.
  goalRange?: { min: number; max: number };
  // The profile's game term, for a related metric's game side.
  gameLabel?: string;
}

// The chart as it will look with the goal and y-axis on the form, drawn
// over sample data. The axis is stretched for a hero goal but never for the
// goal; a note says when the goal is outside it.
export function MetricChartPreview({
  metricId,
  name,
  config,
  random,
  goal,
  goalRange,
  gameLabel = "Game",
}: MetricChartPreviewProps) {
  const labelId = useId();
  const [range, setRange] = useState<TimeRangeKey>("7d");

  const days = TIME_RANGE_DAYS[range];
  const practice = generatePreviewSeries(random, days, metricId);
  const series: SeriesPoint[] = isRelatedMetric(metricId)
    ? withGameValues(practice, generatePreviewSeries(random, days, gameMetricId(metricId)))
    : practice;
  const paired = isPaired(series);
  const average = computeAverage(series);
  const gameAverage = paired ? computeAverage(gameSeries(series)) : undefined;

  const hero = heroGoalOf(config);
  // What MetricBarChart will actually draw, so the description matches.
  const shownConfig = hero ? stretchToInclude(config, hero.valueRaw) : config;

  const goalOutside = goal !== undefined && !isOnAxis(goal, shownConfig);
  const goalOutsideRange =
    goal !== undefined &&
    goalRange !== undefined &&
    (goal < goalRange.min || goal > goalRange.max);

  const fmt = config.formatValue;
  // A value as the goal and average badges show it: with the unit
  // ("65 kg") when the metric has one.
  const withUnit = (value: number) =>
    config.unit ? `${fmt(value)} ${config.unit}` : fmt(value);
  // The screen-reader text says what the chart shows, so it includes the
  // average, rounded the same way as the average badge (see roundedAverage
  // in MetricBarChart.tsx).
  const shownAverage =
    average === undefined || config.timeLayout
      ? average
      : Number(average.toFixed(config.avgDecimals ?? 1));
  const shownGameAverage =
    gameAverage === undefined || config.timeLayout
      ? gameAverage
      : Number(gameAverage.toFixed(config.avgDecimals ?? 1));
  const isDonut = config.chartType === "donut";
  let description: string;
  if (isDonut) {
    description = `Sample data. ${describeGoalAttainment(config, series, goal, gameLabel)}`;
  } else if (config.isYesNo) {
    description = `Sample data. ${describeYesNo(config, series, gameLabel)}`;
  } else {
    const parts = [
      goal !== undefined
        ? `goal ${withUnit(goal)}${goalOutside ? " (outside the y-axis, not shown)" : ""}`
        : null,
      hero ? `hero goal ${hero.name} ${withUnit(hero.valueRaw)}` : null,
      shownAverage !== undefined
        ? `${paired ? "practice average" : "average"} ${withUnit(shownAverage)}`
        : null,
      shownGameAverage !== undefined ? `${gameLabel} average ${withUnit(shownGameAverage)}` : null,
      `y-axis from ${fmt(shownConfig.yBottomRaw)} to ${fmt(shownConfig.yTopRaw)}`,
    ].filter((part) => part !== null);
    const summary = parts.join(", ");
    description = `Sample data. ${summary[0].toUpperCase()}${summary.slice(1)}.`;
  }

  return (
    <section className={css.preview} aria-labelledby={labelId} data-tour="form-chart-preview">
      <h2 id={labelId} className={clsx(fields.fieldLabel, css.label)}>
        Chart Preview
      </h2>
      <div className={css.card}>
        <ChartHeading title={name} range={range} />
        <MetricChart
          type={config.chartType}
          metricId={metricId}
          data={series}
          goalLine={goal}
          averageLine={average}
          title={`${name} chart preview`}
          description={description}
          rangeKey={range}
          config={config}
          gameLabel={gameLabel}
          hideDataTable
        />
        {/* Always in the DOM, so a screen reader announces the note when
            it appears as the user types. */}
        <div role="status">
          <If condition={goalOutsideRange}>
            <p className={css.note}>
              Your goal ({goal !== undefined ? withUnit(goal) : ""}) must be
              between {goalRange?.min} and {goalRange?.max}.
            </p>
          </If>
          <If condition={goalOutside && !goalOutsideRange && !isDonut && !config.isYesNo}>
            <p className={css.note}>
              Your goal ({goal !== undefined ? withUnit(goal) : ""}) is outside
              the y-axis range, so it won't show on the chart. Widen the y-axis
              to see it.
            </p>
          </If>
        </div>
        <TimeRangePicker
          value={range}
          onChange={setRange}
          ariaLabel={`${name} preview time range`}
          tourTarget="form-range"
        />
      </div>
    </section>
  );
}
