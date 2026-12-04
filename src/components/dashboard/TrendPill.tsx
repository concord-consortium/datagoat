import clsx from "clsx";
import { computeTrend, type Trend } from "../../charts/chartSeries";
import type { MetricChartConfig } from "../../charts/metricChartConfig";
import css from "./TrendPill.module.css";

export interface TrendDescription {
  kind: Trend["kind"];
  // Pill text: "▲ 6%", "→ steady", "No trend" (one data point), "No data yet".
  text: string;
  // Screen-reader phrase, e.g. "up 6% over the last 7 days, improving".
  summary: string;
}

// `span` completes the summary, e.g. "over the last 7 days".
export function describeTrend(
  series: Array<{ value: number | null }>,
  config: Pick<MetricChartConfig, "yTopRaw" | "yBottomRaw" | "lowerIsBetter">,
  span: string,
): TrendDescription {
  const trend = computeTrend(series, config);
  if (trend.kind === "none") {
    const hasData = series.some((d) => d.value !== null);
    return hasData
      ? { kind: "none", text: "No trend", summary: "no trend" }
      : { kind: "none", text: "No data yet", summary: "no data yet" };
  }
  if (trend.kind === "steady") return { kind: "steady", text: "→ steady", summary: `steady ${span}` };
  const withPct = (word: string) => (trend.pct === undefined ? word : `${word} ${trend.pct}%`);
  return {
    kind: trend.kind,
    text: withPct(trend.arrow),
    summary: `${withPct(trend.arrow === "▲" ? "up" : "down")} ${span}, ${trend.kind === "better" ? "improving" : "worsening"}`,
  };
}

// Arrow shows which way the value moved; color shows whether that is better.
export function TrendPill({ trend, className }: { trend: TrendDescription; className?: string }) {
  return (
    <span
      className={clsx(
        css.trendPill,
        className,
        trend.kind === "better" && css.up,
        trend.kind === "worse" && css.down,
        (trend.kind === "steady" || trend.kind === "none") && css.flat,
      )}
      aria-hidden="true"
    >
      {trend.text}
    </span>
  );
}
