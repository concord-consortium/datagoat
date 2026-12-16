import { getMetricChartConfig, useChartConfigSync } from "./metricChartConfig";
import { linearScale } from "./linearScale";
import type { SeriesPoint } from "./chartSeries";
import { yesNoBaseline, type ChartGeom } from "./chartGeom";
import { Bars } from "./Bars";
import css from "./MetricSparkline.module.css";

export interface MetricSparklineProps {
  metricId: string;
  // Aligned per-day series (nulls for missing days), typically the last 7 days.
  // A related metric's series carries game values and draws as pairs.
  data: SeriesPoint[];
  // Goal in raw units (profile-keyed) so the reused Bars renderer colors bars
  // meets-vs-below exactly like the dashboard/detail charts.
  goalRaw?: number;
  width?: number;
  height?: number;
  // Stretch horizontally to fill the CSS width instead of keeping the aspect ratio.
  stretch?: boolean;
}

// Tiny bar sparkline for the Health entry-page summary column. Reuses the
// dashboard's `Bars` renderer at a small size so bar coloring / goal logic
// stays consistent app-wide; adds only minimal axis lines (no labels) and drops
// the goal line, average badge, and today-ghost.
export function MetricSparkline({
  metricId,
  data,
  goalRaw,
  width = 30,
  height = 16,
  stretch = false,
}: MetricSparklineProps) {
  // Self-subscribe to config-overlay changes so a custom-metric config or
  // axis override updates the sparkline's scale even without a parent
  // re-render, matching MetricBarChart.
  useChartConfigSync();
  const config = getMetricChartConfig(metricId);

  // No y-axis; leave a couple px at the bottom for the x-axis baseline.
  const M_LEFT = 0;
  const M_RIGHT = 0;
  const M_TOP = 1;
  const M_BOTTOM = 2;
  const geom: ChartGeom = {
    plotLeft: M_LEFT,
    plotTop: M_TOP,
    plotRight: width - M_RIGHT,
    plotBottom: height - M_BOTTOM,
    plotWidth: width - M_LEFT - M_RIGHT,
    plotHeight: height - M_TOP - M_BOTTOM,
  };

  // Inverted metrics (Hydration) map [yTopRaw, yBottomRaw] -> [plotTop,
  // plotBottom] so the "best" value sits at the top (same as MetricBarChart).
  const yScale = config.inverted
    ? linearScale(
        [config.yTopRaw, config.yBottomRaw],
        [geom.plotTop, geom.plotBottom],
      )
    : linearScale(
        [config.yBottomRaw, config.yTopRaw],
        [geom.plotBottom, geom.plotTop],
      );

  const axisY = config.isYesNo ? yesNoBaseline(geom) : geom.plotBottom;

  return (
    <svg
      className={css.sparkline}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      preserveAspectRatio={stretch ? "none" : undefined}
      aria-hidden="true"
    >
      <line
        className={css.axis}
        x1={geom.plotLeft}
        y1={axisY}
        x2={geom.plotRight}
        y2={axisY}
        vectorEffect="non-scaling-stroke"
      />
      <Bars
        data={data}
        goalRaw={goalRaw}
        config={config}
        yScale={yScale}
        geom={geom}
      />
    </svg>
  );
}
