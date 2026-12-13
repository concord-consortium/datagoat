import type { SeriesPoint } from "./chartSeries";
import { yesNoBaseline, type ChartGeom } from "./chartGeom";
import css from "./MetricBarChart.module.css";

export interface TodayGhostProps {
  data: SeriesPoint[];
  goalRaw?: number;
  yScale: (value: number) => number;
  geom: ChartGeom;
  // Ghost the Yes an unanswered Yes/No day waits for: baseline to top.
  yesNo?: boolean;
}

const BAR_WIDTH_RATIO = 0.8;

export function TodayGhost({ data, goalRaw, yScale, geom, yesNo = false }: TodayGhostProps) {
  const N = data.length;
  if (N === 0) return null;
  const today = data[N - 1];
  // A paired slot is a miss only when neither side is logged.
  if (today.value !== null || typeof today.gameValue === "number") return null;

  const cellW = geom.plotWidth / N;
  const barW = cellW * BAR_WIDTH_RATIO;
  const x = geom.plotLeft + (N - 1) * cellW + (cellW - barW) / 2;
  const w = Math.max(barW, 1);
  const ghostBottom = yesNo ? yesNoBaseline(geom) : geom.plotBottom;
  // Clamp ghostTop into [plotTop, ghostBottom - 4] so there's always at
  // least 4px of visible height (matters for goals near yMin).
  const rawGhostTop =
    !yesNo && goalRaw !== undefined ? yScale(goalRaw) : geom.plotTop;
  const ghostTop = Math.max(
    geom.plotTop,
    Math.min(rawGhostTop, ghostBottom - 4),
  );

  // Polyline: bottom-left → top-left → top-right → bottom-right.
  // Three sides only — the bottom edge is intentionally absent so the
  // x-axis line carries that visual weight instead of a heavier dashed
  // stroke right on top of it.
  const points = `${x},${ghostBottom} ${x},${ghostTop} ${x + w},${ghostTop} ${x + w},${ghostBottom}`;

  return (
    <polyline
      className={css.todayGhost}
      points={points}
      fill="none"
      aria-hidden="true"
    />
  );
}
