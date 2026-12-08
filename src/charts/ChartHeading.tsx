import { rangeLabel } from "../components/dashboard/TimeRangePicker";
import type { TimeRangeKey } from "./timeRanges";
import css from "./ChartHeading.module.css";

interface ChartHeadingProps {
  title: string;
  range: TimeRangeKey;
}

// The title and date-range line above a metric's full-size chart. Shared
// by the metric detail screen and the edit forms' chart preview, so the
// preview keeps looking like the real chart.
export function ChartHeading({ title, range }: ChartHeadingProps) {
  return (
    <>
      <div className={css.chartTitle}>{title}</div>
      <div className={css.chartDate}>{rangeLabel(range)}</div>
    </>
  );
}
