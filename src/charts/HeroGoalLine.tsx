import type { ChartGeom } from "./chartGeom";
import css from "./MetricBarChart.module.css";

export interface HeroGoalLineProps {
  name: string;
  y: number;
  geom: ChartGeom;
  // The regular goal line's y, when drawn. A goal line just above the
  // hero line would run through the label, so the label moves below.
  goalY?: number;
}

// Label metrics for 11px Barlow Condensed.
const LABEL_H = 12;
const LABEL_GAP = 3;
const CHAR_W = 5.5;
// The goal badge sits at the left, so the label keeps to the right half.
const MAX_LABEL_FRACTION = 0.5;

export function HeroGoalLine({ name, y, geom, goalY }: HeroGoalLineProps) {
  const maxChars = Math.max(
    1,
    Math.floor((geom.plotWidth * MAX_LABEL_FRACTION) / CHAR_W),
  );
  const shown = name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;
  const aboveTop = y - LABEL_GAP - LABEL_H;
  const goalInTheWay = goalY !== undefined && goalY < y && goalY >= aboveTop;
  const below = aboveTop < geom.plotTop || goalInTheWay;
  const labelY = below ? y + LABEL_GAP + LABEL_H - 2 : y - LABEL_GAP;
  return (
    <g>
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
