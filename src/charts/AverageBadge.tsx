import clsx from "clsx";
import type { ChartGeom } from "./chartGeom";
import css from "./MetricBarChart.module.css";

export interface AverageBadgeProps {
  averageRaw: number;
  formatValue: (raw: number) => string;
  yScale: (value: number) => number;
  geom: ChartGeom;
  // Optional separable unit appended to the value ("Avg: 78 kg",
  // "Avg: 1.48 g/kg"). The avg badge always shows the unit when
  // present, regardless of length.
  unit?: string;
  // One side of a practice/game pair: "Practice" or the game term.
  label?: string;
  game?: boolean;
  // Set by a stack of badges; a lone badge centres on its average.
  top?: number;
}

const BADGE_H = 22;
const BADGE_GAP = 2;
export const AVERAGE_BADGE_STEP = BADGE_H + BADGE_GAP;
// Per-character width estimate for 16px Barlow Condensed (narrow face).
// Sizes the badge so longer unit suffixes ("g/kg") aren't clipped while
// keeping it snug around the actual text width.
const CHAR_W = 6;
const PADDING_X = 4;

// The vertical extent of `rows` stacked badges: centred on avgY, clamped
// inside the plot.
export function averageBadgeBand(avgY: number, geom: ChartGeom, rows = 1) {
  const h = rows * BADGE_H + (rows - 1) * BADGE_GAP;
  const top = Math.max(geom.plotTop, Math.min(geom.plotBottom - h, avgY - h / 2));
  return { top, bottom: top + h };
}

export function AverageBadge({
  averageRaw,
  formatValue,
  yScale,
  geom,
  unit,
  label,
  game,
  top,
}: AverageBadgeProps) {
  const avgY = yScale(averageRaw);
  const value = unit ? `${formatValue(averageRaw)} ${unit}` : formatValue(averageRaw);
  const text = label ? `${label} Avg. ${value}` : `Avg: ${value}`;
  const badgeW = Math.ceil(text.length * CHAR_W) + PADDING_X * 2;
  const badgeRight = geom.plotRight - 4;
  const badgeLeft = badgeRight - badgeW;
  const badgeY = top ?? averageBadgeBand(avgY, geom).top;

  return (
    <g className={css.avgBadge} aria-hidden="true">
      <rect
        className={clsx(css.avgBadgeRect, game && css.avgBadgeRectGame)}
        x={badgeLeft}
        y={badgeY}
        width={badgeW}
        height={BADGE_H}
        rx={3}
      />
      <text
        className={css.badgeText}
        x={badgeLeft + badgeW / 2}
        y={badgeY + BADGE_H - 6}
        textAnchor="middle"
      >
        {text}
      </text>
    </g>
  );
}
