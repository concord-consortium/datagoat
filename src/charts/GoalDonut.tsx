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
          `Goal of ${formatConfigValue(config, a.goalRaw)} achieved`,
          a.status === "ok" ? `${a.percent}% of days this period` : "No entries",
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
          className={css.donutMet}
          cx={cx}
          cy={cy}
          r={RING_R}
          strokeWidth={RING_W}
          strokeDasharray={`${(circumference * percent) / 100} ${circumference}`}
          transform={`rotate(-90 ${cx} ${cy})`}
        />
      )}
      <g className={clsx(css.goalBadge, css.donutLabel)}>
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

const MINI_SIZE = 30;
const MINI_W = 6;
const MINI_R = (MINI_SIZE - MINI_W) / 2 - 1;

// The quick-view card's donut: the same ring at sparkline height, unlabelled.
export function MiniDonut({ percent, className }: { percent: number; className?: string }) {
  const c = MINI_SIZE / 2;
  const circumference = 2 * Math.PI * MINI_R;
  return (
    <svg viewBox={`0 0 ${MINI_SIZE} ${MINI_SIZE}`} aria-hidden="true" className={className}>
      <circle className={css.donutTrack} cx={c} cy={c} r={MINI_R + MINI_W / 2} />
      <circle className={css.donutTrack} cx={c} cy={c} r={MINI_R - MINI_W / 2} />
      {percent > 0 && (
        <circle
          className={css.donutMet}
          cx={c}
          cy={c}
          r={MINI_R}
          strokeWidth={MINI_W}
          strokeDasharray={`${(circumference * percent) / 100} ${circumference}`}
          transform={`rotate(-90 ${c} ${c})`}
        />
      )}
    </svg>
  );
}
