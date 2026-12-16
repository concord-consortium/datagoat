import { answerWord, isYesAnswer, meetsGoal, type MetricChartConfig } from "./metricChartConfig";
import { isPaired, type SeriesPoint } from "./chartSeries";
import { yesNoBaseline, type ChartGeom } from "./chartGeom";
import css from "./MetricBarChart.module.css";

export interface BarsProps {
  data: SeriesPoint[];
  goalRaw?: number;
  config: MetricChartConfig;
  yScale: (value: number) => number;
  geom: ChartGeom;
  // Names the game half of a paired slot in its tooltip.
  gameLabel?: string;
}

const BAR_WIDTH_RATIO = 0.8;
const PAIR_GAP = 1;

const TOOLTIP_DATE_FMT = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});

function formatTooltipDate(iso: string): string {
  // ISO-only string (YYYY-MM-DD) gets parsed as UTC by Date — append
  // T00:00:00 so the day doesn't shift in negative timezones.
  return TOOLTIP_DATE_FMT.format(new Date(`${iso}T00:00:00`));
}

export function Bars({ data, goalRaw, config, yScale, geom, gameLabel = "Game" }: BarsProps) {
  const N = data.length;
  const cellW = N > 0 ? geom.plotWidth / N : 0;
  const barW = cellW * BAR_WIDTH_RATIO;
  const paired = isPaired(data);
  const halfW = (barW - PAIR_GAP) / 2;

  const barMeetsGoal = (v: number): boolean =>
    config.isYesNo ? isYesAnswer(v) : goalRaw === undefined || meetsGoal(v, goalRaw, config);

  const span = (value: number): { y: number; h: number } => {
    if (config.isYesNo) {
      const baseline = yesNoBaseline(geom);
      return isYesAnswer(value)
        ? { y: geom.plotTop, h: baseline - geom.plotTop }
        : { y: baseline, h: geom.plotBottom - baseline };
    }
    // Clamp yTop into the plot vertical range so values outside the
    // configured y-axis domain (e.g., a Lean Mass entry of 130 kg
    // when the chart tops out at 100) cap at the top/bottom edge
    // instead of overflowing into the y-axis label area.
    const yTop = Math.max(geom.plotTop, Math.min(yScale(value), geom.plotBottom));
    return { y: Math.min(yTop, geom.plotBottom - 2), h: Math.max(2, geom.plotBottom - yTop) };
  };

  const bar = (
    key: string,
    value: number,
    date: string,
    x: number,
    width: number,
    className: string,
    side?: string,
  ) => {
    const { y, h } = span(value);
    // Round to the metric's display decimals before formatting so
    // the tooltip never leaks an unrounded float (e.g. 8.283333…).
    const decimals = config.avgDecimals ?? 1;
    const rounded = config.timeLayout ? value : Number(value.toFixed(decimals));
    const valueLabel = config.isYesNo
      ? answerWord(config, value)
      : config.unit
        ? `${config.formatValue(rounded)} ${config.unit}`
        : config.formatValue(rounded);
    const tooltip = `${side ? `${side}: ` : ""}${valueLabel} on ${formatTooltipDate(date)}`;
    return (
      <rect
        key={key}
        className={className}
        x={x}
        y={y}
        width={Math.max(width, 0.5)}
        height={h}
      >
        <title>{tooltip}</title>
      </rect>
    );
  };

  return (
    <g aria-hidden="true">
      {data.map((d, i) => {
        const x = geom.plotLeft + i * cellW + (cellW - barW) / 2;
        if (!paired) {
          if (d.value === null) return null;
          return bar(d.date, d.value, d.date, x, barW, barMeetsGoal(d.value) ? css.barAtOrAboveGoal : css.barBelowGoal);
        }
        return (
          <g key={d.date}>
            {d.value !== null &&
              bar("practice", d.value, d.date, x, halfW,
                barMeetsGoal(d.value) ? css.barAtOrAboveGoal : css.barBelowGoal, "Practice")}
            {typeof d.gameValue === "number" &&
              bar("game", d.gameValue, d.date, x + halfW + PAIR_GAP, halfW,
                barMeetsGoal(d.gameValue) ? css.barGameMet : css.barGameBelowGoal, gameLabel)}
          </g>
        );
      })}
    </g>
  );
}
