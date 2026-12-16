import clsx from "clsx";
import {
  gameSeries,
  goalAttainment,
  goalAttainmentLines,
  isPaired,
  type GoalAttainment,
  type SeriesPoint,
} from "./chartSeries";
import type { MetricChartConfig } from "./metricChartConfig";
import css from "./MetricBarChart.module.css";

export interface GoalDonutProps {
  data: SeriesPoint[];
  goalRaw?: number;
  config: MetricChartConfig;
  width: number;
  height: number;
  // The profile's game term, for a related metric's label.
  gameLabel?: string;
}

const RING_R = 52;
const RING_W = 18;
// A pair's two rings fit in about the single ring's footprint, set a little
// lower so the taller three-line label clears them.
const PAIR_OUTER_R = 50;
const PAIR_INNER_R = 37;
const PAIR_W = 10;
const BADGE_LINE_H = 18;
const BADGE_PAD_Y = 4;
const RING_BOTTOM_GAP = 3;
const BADGE_CHAR_W = 7;
const BADGE_PAD_X = 10;

interface RingProps {
  cx: number;
  cy: number;
  r: number;
  width: number;
  percent: number;
  game?: boolean;
}

// The not-met part is left unfilled: only the ring's two edges are drawn,
// and the met arc runs clockwise from 12 o'clock.
function Ring({ cx, cy, r, width, percent, game }: RingProps) {
  const circumference = 2 * Math.PI * r;
  return (
    <>
      <circle className={css.donutTrack} cx={cx} cy={cy} r={r + width / 2} />
      <circle className={css.donutTrack} cx={cx} cy={cy} r={r - width / 2} />
      {percent > 0 && (
        <circle
          className={clsx(css.donutMet, game && css.donutMetGame)}
          cx={cx}
          cy={cy}
          r={r}
          strokeWidth={width}
          strokeDasharray={`${(circumference * percent) / 100} ${circumference}`}
          transform={`rotate(-90 ${cx} ${cy})`}
        />
      )}
    </>
  );
}

const percentOf = (a: GoalAttainment) => (a.status === "ok" ? a.percent : 0);

export function GoalDonut({ data, goalRaw, config, width, height, gameLabel = "Game" }: GoalDonutProps) {
  const a = goalAttainment(data, goalRaw, config);
  const paired = isPaired(data);
  const outerR = paired ? PAIR_OUTER_R : RING_R;
  const ringW = paired ? PAIR_W : RING_W;
  const cx = width / 2;
  // The ring sits at the bottom so the label box fits above it.
  const cy = height - outerR - ringW / 2 - RING_BOTTOM_GAP;
  const lines = goalAttainmentLines(config, data, goalRaw, gameLabel);
  const boxW = Math.max(...lines.map((l) => l.length)) * BADGE_CHAR_W + BADGE_PAD_X * 2;
  const boxH = lines.length * BADGE_LINE_H + BADGE_PAD_Y * 2;
  return (
    <g aria-hidden="true">
      <Ring cx={cx} cy={cy} r={outerR} width={ringW} percent={percentOf(a)} />
      {paired && (
        <Ring
          cx={cx}
          cy={cy}
          r={PAIR_INNER_R}
          width={PAIR_W}
          percent={percentOf(goalAttainment(gameSeries(data), goalRaw, config))}
          game
        />
      )}
      <g className={clsx(css.goalBadge, css.donutLabel)}>
        <rect className={css.goalBadgeRect} x={cx - boxW / 2} y={2} width={boxW} height={boxH} rx={4} />
        {lines.map((line, i) => (
          <text
            key={line}
            className={clsx(css.goalBadgeText, paired && i === 2 && css.donutLabelGame)}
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
const MINI_PAIR_W = 4;
const MINI_OUTER_R = MINI_SIZE / 2 - MINI_PAIR_W / 2 - 1;
const MINI_INNER_R = MINI_OUTER_R - MINI_PAIR_W - 1;

// The quick-view card's donut: the same ring, unlabelled, sized by CSS. A
// related metric passes `gamePercent` for the inner game ring.
export function MiniDonut({
  percent,
  gamePercent,
  className,
}: {
  percent: number;
  gamePercent?: number;
  className?: string;
}) {
  const c = MINI_SIZE / 2;
  const paired = gamePercent !== undefined;
  return (
    <svg viewBox={`0 0 ${MINI_SIZE} ${MINI_SIZE}`} aria-hidden="true" className={className}>
      <Ring
        cx={c}
        cy={c}
        r={paired ? MINI_OUTER_R : MINI_R}
        width={paired ? MINI_PAIR_W : MINI_W}
        percent={percent}
      />
      {gamePercent !== undefined && (
        <Ring cx={c} cy={c} r={MINI_INNER_R} width={MINI_PAIR_W} percent={gamePercent} game />
      )}
    </svg>
  );
}
