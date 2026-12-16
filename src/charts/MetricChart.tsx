import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { ChartDataTable } from "./ChartDataTable";
import { GoalDonut } from "./GoalDonut";
import { MetricBarChart } from "./MetricBarChart";
import type { SeriesPoint } from "./chartSeries";
import { getMetricChartConfig, type MetricChartConfig } from "./metricChartConfig";
import type { TimeRangeKey } from "./timeRanges";
import { If } from "../components/common/If";
import css from "./MetricChart.module.css";

// Final prop API for the chart. The `description` prop is composed by the
// caller (DashboardChartCard / MetricDetail) to include the goal + average
// context so SR users get a complete experience.
export interface MetricChartProps {
  type: "line" | "bar" | "donut";
  metricId: string;
  data: SeriesPoint[];
  goalLine?: number;
  averageLine?: number;
  // Title becomes the <title> in the SVG and is the SR-name. Description
  // becomes the <desc> for SR detail.
  title: string;
  description: string;
  width?: number;
  height?: number;
  rangeKey?: TimeRangeKey;
  // Data table label override (defaults to the title).
  dataTableTitle?: string;
  // Distinguishable skeleton variant during DataContext loading.
  loading?: boolean;
  // Makes the plot a link, e.g. to log data for this metric. The Show data
  // toggle stays outside it.
  href?: string;
  linkLabel?: string;
  // Passed to MetricBarChart.
  config?: MetricChartConfig;
  // Leave out the "Show data" button and the data table (for sample
  // data, which isn't worth reading as a table).
  hideDataTable?: boolean;
  // The plot's data-tour id, for the guided tours (see onboarding/tourSteps).
  tourTarget?: string;
  // The profile's game term, for a related metric's game side.
  gameLabel?: string;
}

const DEFAULT_WIDTH = 320;
const DEFAULT_HEIGHT = 180;

export function MetricChart({
  type,
  metricId,
  data,
  goalLine,
  averageLine,
  title,
  description,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
  rangeKey = "7d",
  dataTableTitle,
  loading = false,
  href,
  linkLabel,
  config,
  hideDataTable = false,
  tourTarget,
  gameLabel,
}: MetricChartProps) {
  const titleId = useId();
  const descId = useId();
  const [showData, setShowData] = useState(false);

  const plot = (
    <svg
      className={css.chartSvg}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      data-tour={tourTarget}
      aria-labelledby={titleId}
      aria-describedby={descId}
    >
      <title id={titleId}>{title}</title>
      <desc id={descId}>{description}</desc>
      {loading ? (
        <g aria-hidden="true">
          <rect
            className={css.skeletonRect}
            x="0"
            y="0"
            width={width}
            height={height}
          />
          <text
            className={css.placeholderLabel}
            x={width / 2}
            y={height / 2}
          >
            Loading chart data...
          </text>
        </g>
      ) : type === "donut" ? (
        <GoalDonut
          data={data}
          goalRaw={goalLine}
          config={config ?? getMetricChartConfig(metricId)}
          width={width}
          height={height}
          gameLabel={gameLabel}
        />
      ) : type === "bar" ? (
        <MetricBarChart
          metricId={metricId}
          data={data}
          goalRaw={goalLine}
          averageRaw={averageLine}
          rangeKey={rangeKey}
          width={width}
          height={height}
          config={config}
          gameLabel={gameLabel}
        />
      ) : (
        <g aria-hidden="true">
          <text
            className={css.placeholderLabel}
            x={width / 2}
            y={height / 2}
          >
            Line chart not yet implemented
          </text>
        </g>
      )}
    </svg>
  );

  return (
    <div className={css.chartWrapper}>
      {href ? (
        <Link to={href} className={css.plotLink} aria-label={linkLabel} aria-describedby={descId}>
          {plot}
        </Link>
      ) : (
        plot
      )}
      <If condition={!hideDataTable}>
        <button
          type="button"
          className={css.showDataToggle}
          onClick={() => setShowData((v) => !v)}
          aria-expanded={showData}
          aria-controls={`${titleId}-data`}
        >
          {showData ? "Hide data" : "Show data"}
        </button>
        <ChartDataTable
          id={`${titleId}-data`}
          title={dataTableTitle ?? title}
          data={data}
          metricId={metricId}
          visuallyHidden={!showData}
          loading={loading}
          gameLabel={gameLabel}
        />
      </If>
    </div>
  );
}
