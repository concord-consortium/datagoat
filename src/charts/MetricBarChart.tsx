import {
  getMetricChartConfig,
  heroGoalOf,
  isOnAxis,
  stretchToInclude,
  useChartConfigSync,
  type MetricChartConfig,
} from "./metricChartConfig";
import { linearScale } from "./linearScale";
import type { TimeRangeKey } from "./timeRanges";
import type { ChartGeom } from "./chartGeom";
import { Axes } from "./Axes";
import { Bars } from "./Bars";
import { TodayGhost } from "./TodayGhost";
import { GoalLineAndBadge } from "./GoalLineAndBadge";
import { AverageBadge, AVERAGE_BADGE_STEP, averageBadgeBand } from "./AverageBadge";
import { computeAverage, gameSeries, isPaired, type SeriesPoint } from "./chartSeries";
import { HeroGoalLine, type Band } from "./HeroGoalLine";
import { If } from "../components/common/If";

export interface MetricBarChartProps {
  metricId: string;
  data: SeriesPoint[];
  goalRaw?: number;
  averageRaw?: number;
  rangeKey: TimeRangeKey;
  width: number;
  height: number;
  // Draw with these settings instead of the metric's registered config.
  // Lets a chart show settings that aren't saved yet (the edit forms'
  // preview).
  config?: MetricChartConfig;
  // The profile's game term, for a related metric's game average badge
  // and bar tooltips.
  gameLabel?: string;
}

// Plot region margins inside the outer SVG viewBox. Tight on every
// side: y-axis labels sit alongside the y-axis line (baseline at
// plotTop / plotBottom) rather than above/below, so M_TOP and M_BOTTOM
// only need ascender / x-axis-label room. The long-unit case (protein)
// renders the unit line inside the plot's vertical range but in the
// left gutter — no extra top space needed.
const M_TOP = 0;
const M_BOTTOM = 28;
const M_LEFT = 56;
const M_RIGHT = 8;

export function MetricBarChart({
  metricId,
  data,
  goalRaw,
  averageRaw,
  rangeKey,
  width,
  height,
  config: configProp,
  gameLabel = "Game",
}: MetricBarChartProps) {
  useChartConfigSync();
  const baseConfig = configProp ?? getMetricChartConfig(metricId);
  // A Yes/No chart shows each answer, with nothing to read it against.
  const yesNo = !!baseConfig.isYesNo;
  const hero = yesNo ? undefined : heroGoalOf(baseConfig);
  // The axis grows to include an off-axis hero; a goal stays clipped to
  // the axis instead (see the goal line below).
  const config = hero ? stretchToInclude(baseConfig, hero.valueRaw) : baseConfig;

  const geom: ChartGeom = {
    plotLeft: M_LEFT,
    plotTop: M_TOP,
    plotRight: width - M_RIGHT,
    plotBottom: height - M_BOTTOM,
    plotWidth: width - M_LEFT - M_RIGHT,
    plotHeight: height - M_TOP - M_BOTTOM,
  };

  // Inverted metrics (Hydration): yTopRaw is numerically smaller than
  // yBottomRaw, and we map [yTopRaw, yBottomRaw] → [plotTop, plotBottom]
  // so the "best" value sits at the top of the plot.
  const yScale = config.inverted
    ? linearScale(
        [config.yTopRaw, config.yBottomRaw],
        [geom.plotTop, geom.plotBottom],
      )
    : linearScale(
        [config.yBottomRaw, config.yTopRaw],
        [geom.plotBottom, geom.plotTop],
      );

  // The computed average is a raw float; round to the metric's
  // configured precision before formatValue stringifies it, so the
  // AverageBadge doesn't blow out with `8.283333333...`. Time metrics are
  // the exception: pre-rounding in the coarse unit (e.g. hours to 1
  // decimal) can corrupt sub-minute/second precision, so pass the raw
  // value straight through and let formatValue do its own rounding.
  const avgDecimals = config.avgDecimals ?? 1;
  const roundAverage = (raw: number) =>
    config.timeLayout ? raw : Number(raw.toFixed(avgDecimals));
  const roundedAverage = averageRaw === undefined || yesNo ? undefined : roundAverage(averageRaw);

  // A pair's averages stack at the right, game over practice, as one block
  // centred between the two values. A side with no readings has no badge.
  const paired = isPaired(data);
  const stack: Array<{ label: string; game: boolean; averageRaw: number }> = [];
  if (paired && !yesNo) {
    const gameAverage = computeAverage(gameSeries(data));
    if (gameAverage !== undefined) stack.push({ label: gameLabel, game: true, averageRaw: roundAverage(gameAverage) });
    if (roundedAverage !== undefined) stack.push({ label: "Practice", game: false, averageRaw: roundedAverage });
  }
  const stackBand =
    stack.length > 0
      ? averageBadgeBand(
          stack.reduce((sum, b) => sum + yScale(b.averageRaw), 0) / stack.length,
          geom,
          stack.length,
        )
      : undefined;

  const goalY =
    !yesNo && goalRaw !== undefined && isOnAxis(goalRaw, config)
      ? yScale(goalRaw)
      : undefined;
  const avoid: Band[] = [];
  if (goalY !== undefined) avoid.push({ top: goalY, bottom: goalY });
  if (stackBand) {
    avoid.push(stackBand);
  } else if (!paired && roundedAverage !== undefined) {
    avoid.push(averageBadgeBand(yScale(roundedAverage), geom));
  }

  return (
    <g aria-hidden="true">
      {/* Data layer first — bars and today-ghost are painted before
          the axes so any bar pixel that touches the x-axis line gets
          covered by the line, not the other way around. */}
      <Bars
        data={data}
        goalRaw={goalRaw}
        config={config}
        yScale={yScale}
        geom={geom}
        gameLabel={gameLabel}
      />
      <TodayGhost
        data={data}
        goalRaw={goalRaw}
        yScale={yScale}
        geom={geom}
        yesNo={yesNo}
      />
      <Axes config={config} geom={geom} data={data} rangeKey={rangeKey} />
      {/* Draw the goal line and badge only when the goal is on the y-axis.
          Otherwise they would draw outside the plot: over the date labels
          for a goal below the axis, or off the top of the chart for a goal
          above it. The bars still use the goal for their colors. */}
      <If condition={goalY !== undefined}>
        <GoalLineAndBadge
          goalRaw={goalRaw!}
          formatValue={config.formatValue}
          yScale={yScale}
          geom={geom}
          unit={config.unit}
          isLongUnit={config.isLongUnit}
        />
      </If>
      {hero && (
        <HeroGoalLine
          name={hero.name}
          y={yScale(hero.valueRaw)}
          geom={geom}
          avoid={avoid}
        />
      )}
      <If condition={roundedAverage !== undefined && !paired}>
        <AverageBadge
          averageRaw={roundedAverage!}
          formatValue={config.formatValue}
          yScale={yScale}
          unit={config.unit}
          geom={geom}
        />
      </If>
      {stackBand &&
        stack.map((b, i) => (
          <AverageBadge
            key={b.game ? "game" : "practice"}
            averageRaw={b.averageRaw}
            formatValue={config.formatValue}
            yScale={yScale}
            unit={config.unit}
            geom={geom}
            label={b.label}
            game={b.game}
            top={stackBand.top + i * AVERAGE_BADGE_STEP}
          />
        ))}
    </g>
  );
}
