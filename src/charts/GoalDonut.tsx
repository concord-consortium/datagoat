import clsx from "clsx";
import { formatConfigValue, goalAttainment } from "./chartSeries";
import type { MetricChartConfig } from "./metricChartConfig";
import css from "./MetricBarChart.module.css";

export interface GoalDonutProps {
  data: Array<{ date: string; value: number | null }>;
  goalRaw?: number;
  config: MetricChartConfig;
  width: number;
  height: number;
}

const RING_R = 52;
const RING_W = 18;
const BADGE_LINE_H = 18;
const BADGE_PAD_Y = 4;
// Gap between the ring and the bottom of the plot.
const RING_BOTTOM_GAP = 3;
const BADGE_CHAR_W = 7;
const BADGE_PAD_X = 10;

export function metClass(config: Pick<MetricChartConfig, "scaleKind">): string {
  return config.scaleKind === "scale" ? css.donutMetScale : css.donutMet;
}

export function GoalDonut({ data, goalRaw, config, width, height }: GoalDonutProps) {
  const a = goalAttainment(data, goalRaw, config);
  const cx = width / 2;
  // The ring sits at the bottom so the two-line label box fits above it.
  const cy = height - RING_R - RING_W / 2 - RING_BOTTOM_GAP;
  const circumference = 2 * Math.PI * RING_R;
  const percent = a.status === "ok" ? a.percent : 0;
  const lines =
    a.status === "noGoal"
      ? ["No goal set"]
      : [
          `Goal ${formatConfigValue(config, a.goalRaw)} Achieved`,
          a.status === "ok" ? `${a.percent}% of days` : "No entries",
        ];
  const boxW = Math.max(...lines.map((l) => l.length)) * BADGE_CHAR_W + BADGE_PAD_X * 2;
  const boxH = lines.length * BADGE_LINE_H + BADGE_PAD_Y * 2;
  return (
    <g aria-hidden="true">
      {/* The not-met part is left unfilled: only the ring's two edges are drawn. */}
      <circle className={css.donutTrack} cx={cx} cy={cy} r={RING_R + RING_W / 2} />
      <circle className={css.donutTrack} cx={cx} cy={cy} r={RING_R - RING_W / 2} />
      {percent > 0 && (
        <circle
          className={metClass(config)}
          cx={cx}
          cy={cy}
          r={RING_R}
          strokeWidth={RING_W}
          strokeDasharray={`${(circumference * percent) / 100} ${circumference}`}
          transform={`rotate(-90 ${cx} ${cy})`}
        />
      )}
      <g className={css.goalBadge}>
        <rect className={css.goalBadgeRect} x={cx - boxW / 2} y={2} width={boxW} height={boxH} rx={4} />
        {lines.map((line, i) => (
          <text
            key={line}
            className={css.goalBadgeText}
            x={cx}
            y={2 + BADGE_PAD_Y + (i + 1) * BADGE_LINE_H - 4}
            textAnchor="middle"
          >
            {line}
          </text>
        ))}
      </g>
      <text className={css.donutValue} x={cx} y={cy + 11} textAnchor="middle">
        {a.status === "ok" ? `${a.percent}%` : "—"}
      </text>
    </g>
  );
}

const BAR_W = 150;
const BAR_H = 30;
const TRACK_H = 8;

// The quick-view card's stand-in for the donut: a flat bar filled to the percentage.
export function GoalBar({ percent, met }: { percent: number; met: string }) {
  const y = (BAR_H - TRACK_H) / 2;
  return (
    <svg viewBox={`0 0 ${BAR_W} ${BAR_H}`} preserveAspectRatio="none" aria-hidden="true" className={css.goalBar}>
      <rect className={css.goalBarTrack} x={0} y={y} width={BAR_W} height={TRACK_H} rx={TRACK_H / 2} />
      <rect className={clsx(css.goalBarFill, met)} x={0} y={y} width={(BAR_W * percent) / 100} height={TRACK_H} rx={TRACK_H / 2} />
    </svg>
  );
}
