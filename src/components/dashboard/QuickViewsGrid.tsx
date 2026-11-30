import clsx from "clsx";
import CustomMetricIcon from "@/icons/custom-metric.svg?react";
import { MetricSparkline } from "../../charts/MetricSparkline";
import {
  buildPeriodSeries,
  computeAverage,
  computeTrend,
  formatMetricValue,
  lookupGoalLine,
  type BuildSeriesArgs,
} from "../../charts/chartSeries";
import { getMetricChartConfig } from "../../charts/metricChartConfig";
import { generateDemoSeries } from "../../charts/useChartSeries";
import type { MetricDefinition } from "../../metrics/types";
import type { SchedulePeriod } from "../../types/metricSchedule";
import type { TrackedMetric } from "../logs/useTrackedMetrics";
import common from "../common.module.css";
import css from "./QuickViewsGrid.module.css";

export interface QuickViewItem {
  id: string;
  name: string;
  Icon?: MetricDefinition["Icon"];
  period: SchedulePeriod;
  series: Array<{ date: string; value: number | null }>;
  goalRaw?: number;
}

const CADENCE_LABEL: Partial<Record<SchedulePeriod, string>> = {
  weekly: "Weekly · 7 wks",
  monthly: "Monthly · 7 mo",
  yearly: "Yearly · 7 yrs",
  irregular: "As needed · last 7",
};

const SPAN_PHRASE: Record<SchedulePeriod, string> = {
  daily: "the last 7 days",
  weekly: "the last 7 weeks",
  monthly: "the last 7 months",
  yearly: "the last 7 years",
  irregular: "the last 7 entries",
};

export function buildQuickViewItems(
  metrics: TrackedMetric[],
  entries: Omit<BuildSeriesArgs, "type" | "metricId" | "rangeDays">,
  profileKey: string,
  { demoMode = false }: { demoMode?: boolean } = {},
): QuickViewItem[] {
  return metrics.map((m) => {
    const period = m.schedule?.period ?? "irregular";
    const real = buildPeriodSeries({ ...entries, type: m.type, metricId: m.id, period });
    return {
      id: m.id,
      name: m.name,
      Icon: m.builtInDef?.Icon,
      period,
      series: demoMode ? demoSeries(m.id, period, real) : real,
      goalRaw: lookupGoalLine(m.id, profileKey),
    };
  });
}

// Demo values in the real series' period slots. Irregular slots can be
// "pad-N" placeholders rather than dates, so irregular keeps the demo dates.
function demoSeries(
  metricId: string,
  period: SchedulePeriod,
  real: QuickViewItem["series"],
): QuickViewItem["series"] {
  const demo = generateDemoSeries(metricId, real.length);
  if (period === "daily" || period === "irregular") return demo;
  return real.map((slot, i) => ({ date: slot.date, value: demo[i].value }));
}

function QuickViewCard({ item }: { item: QuickViewItem }) {
  const config = getMetricChartConfig(item.id);
  const points = item.series.filter((d) => d.value !== null).length;
  const average = points >= 2 ? computeAverage(item.series, { nullsCountAsZero: config.nullsCountAsZero }) : undefined;
  const value = average === undefined ? "—" : formatMetricValue(item.id, average);
  const trend = computeTrend(item.series, config);
  const Icon = item.Icon ?? CustomMetricIcon;

  const pct = trend.kind === "better" || trend.kind === "worse" ? trend.pct : undefined;
  const withPct = (word: string) => (pct === undefined ? word : `${word} ${pct}%`);
  const trendText =
    trend.kind === "none" ? "No data yet" : trend.kind === "steady" ? "→ steady" : withPct(trend.arrow);
  const trendSummary =
    trend.kind === "none"
      ? "no data yet"
      : trend.kind === "steady"
        ? `steady over ${SPAN_PHRASE[item.period]}`
        : `${withPct(trend.arrow === "▲" ? "up" : "down")} over ${SPAN_PHRASE[item.period]}, ${trend.kind === "better" ? "improving" : "worsening"}`;
  const cadence = CADENCE_LABEL[item.period];

  return (
    <div className={css.qvCard}>
      <span className={common.visuallyHidden}>
        {average === undefined ? `${item.name}: ${trendSummary}` : `${item.name}: average ${value}, ${trendSummary}`}
      </span>
      <span className={css.qvTop} aria-hidden="true">
        <span className={css.qvIc}>
          <Icon />
        </span>
        <span className={css.qvName}>{item.name}</span>
      </span>
      <span className={css.qvVal} aria-hidden="true">{value}</span>
      <span className={css.qvSparkWrap}>
        <MetricSparkline metricId={item.id} data={item.series} goalRaw={item.goalRaw} width={150} height={30} stretch />
      </span>
      <span className={css.qvFoot} aria-hidden="true">
        {cadence && <span className={css.qvCad}>{cadence}</span>}
        <span
          className={clsx(
            css.qvTrend,
            trend.kind === "better" && css.up,
            trend.kind === "worse" && css.down,
            (trend.kind === "steady" || trend.kind === "none") && css.flat,
          )}
        >
          {trendText}
        </span>
      </span>
    </div>
  );
}

// One display-only card per tracked metric (prototype "Quick Views").
export function QuickViewsGrid({ items }: { items: QuickViewItem[] }) {
  return (
    <div className={css.qvGrid}>
      {items.length === 0 ? (
        <p className={css.qvEmpty}>Track metrics to see their trends here.</p>
      ) : (
        items.map((item) => <QuickViewCard key={item.id} item={item} />)
      )}
    </div>
  );
}
