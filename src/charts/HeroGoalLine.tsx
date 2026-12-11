import type { ChartGeom } from "./chartGeom";
import css from "./MetricBarChart.module.css";

export interface Band {
  top: number;
  bottom: number;
}

export interface HeroGoalLineProps {
  name: string;
  y: number;
  geom: ChartGeom;
  // What else is drawn at the right of the plot (the goal line, the
  // average badge). The label is placed clear of all of them.
  avoid?: Band[];
}

// Label metrics for 11px Barlow Condensed.
const LABEL_H = 12;
const LABEL_GAP = 3;
const CHAR_W = 5.5;
// Caps the label so a long name doesn't run across the bars.
const MAX_LABEL_FRACTION = 0.5;
// Moves the text baseline down so the text sits below the line.
const BELOW_BASELINE_OFFSET = 2;

interface Slot {
  top: number;
  baseline: number;
}

const slotAbove = (y: number): Slot => ({
  top: y - LABEL_GAP - LABEL_H,
  baseline: y - LABEL_GAP,
});
const slotBelow = (y: number): Slot => ({
  top: y + LABEL_GAP,
  baseline: y + LABEL_GAP + LABEL_H - BELOW_BASELINE_OFFSET,
});

// Just above or below the hero line when that is clear; otherwise just
// outside whatever is in the way, so an average badge centred on the
// hero line can't cover the name.
function placeLabel(y: number, geom: ChartGeom, avoid: Band[]): number {
  const obstacles = [...avoid, { top: y, bottom: y }];
  const inPlot = (s: Slot) =>
    s.top >= geom.plotTop && s.top + LABEL_H <= geom.plotBottom;
  const clear = (s: Slot) =>
    obstacles.every((b) => s.top >= b.bottom || s.top + LABEL_H <= b.top);
  const near = [slotAbove(y), slotBelow(y)];
  const candidates = [
    ...near,
    ...avoid.flatMap((b) => [slotAbove(b.top), slotBelow(b.bottom)]),
  ];
  const best =
    candidates.find((s) => inPlot(s) && clear(s)) ??
    near.find(inPlot) ??
    near[0];
  return best.baseline;
}

export function HeroGoalLine({ name, y, geom, avoid = [] }: HeroGoalLineProps) {
  const maxChars = Math.max(
    1,
    Math.floor((geom.plotWidth * MAX_LABEL_FRACTION) / CHAR_W),
  );
  const shown = name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;
  const labelY = placeLabel(y, geom, avoid);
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
