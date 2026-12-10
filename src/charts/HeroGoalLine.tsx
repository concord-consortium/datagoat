import type { ChartGeom } from "./chartGeom";
import css from "./MetricBarChart.module.css";

export interface HeroGoalLineProps {
  name: string;
  y: number;
  geom: ChartGeom;
  // The y of each other line whose badge or label sits at the right of
  // the plot. One just above the hero line would collide with the
  // label, so the label moves below.
  avoidY?: number[];
}

// Label metrics for 11px Barlow Condensed.
const LABEL_H = 12;
const LABEL_GAP = 3;
const CHAR_W = 5.5;
// Caps the label so a long name doesn't run across the bars.
const MAX_LABEL_FRACTION = 0.5;
// Moves the text baseline down so the text sits below the line.
const BELOW_BASELINE_OFFSET = 2;
// Half the average badge's 22px height: it is centred on its y.
const AVOID_PAD = 11;

export function HeroGoalLine({ name, y, geom, avoidY = [] }: HeroGoalLineProps) {
  const maxChars = Math.max(
    1,
    Math.floor((geom.plotWidth * MAX_LABEL_FRACTION) / CHAR_W),
  );
  const shown = name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;
  const aboveTop = y - LABEL_GAP - LABEL_H;
  const collides = avoidY.some((v) => v >= aboveTop - AVOID_PAD && v < y);
  const roomBelow = y + LABEL_GAP + LABEL_H <= geom.plotBottom;
  const below = (aboveTop < geom.plotTop || collides) && roomBelow;
  const labelY = below
    ? y + LABEL_GAP + LABEL_H - BELOW_BASELINE_OFFSET
    : y - LABEL_GAP;
  return (
    <g aria-hidden="true">
      <line
        className={css.heroLine}
        x1={geom.plotLeft}
        x2={geom.plotRight}
        y1={y}
        y2={y}
      />
      {/* <title> is a sibling of <text>, not a child: inside it, the full
          name would join the truncated one in the text content. */}
      <g>
        <title>{name}</title>
        <text
          className={css.heroLabel}
          x={geom.plotRight}
          y={labelY}
          textAnchor="end"
        >
          {shown}
        </text>
      </g>
    </g>
  );
}
