import { Link } from "react-router-dom";
import CustomMetricIcon from "@/icons/custom-metric.svg?react";
import { MiniDonut } from "../../charts/GoalDonut";
import { MetricSparkline } from "../../charts/MetricSparkline";
import {
  buildPeriodSeries,
  computeAverage,
  formatMetricValue,
  goalAttainment,
  lookupGoalLine,
  periodWindowValues,
  type BuildSeriesArgs,
} from "../../charts/chartSeries";
import { getMetricChartConfig } from "../../charts/metricChartConfig";
import { generateDemoSeries } from "../../charts/useChartSeries";
import type { MetricDefinition } from "../../metrics/types";
import type { SchedulePeriod } from "../../types/metricSchedule";
import type { TrackedMetric } from "../logs/useTrackedMetrics";
import { TrendPill, describeTrend } from "./TrendPill";
import common from "../common.module.css";
import css from "./QuickViewsGrid.module.css";

export interface QuickViewItem {
  id: string;
  name: string;
  Icon?: MetricDefinition["Icon"];
  period: SchedulePeriod;
  series: Array<{ date: string; value: number | null }>;
  // Each value logged in the same window, for the donut's goal count.
  loggedValues: Array<{ value: number | null }>;
  goalRaw?: number;
}

// What each bar spans, since a card's scale can differ from its neighbors'
// and the main chart's. An as-needed card spans one year in all.
const SCALE_LABEL: Record<SchedulePeriod, string> = {
  daily: "Days",
  weekly: "Weeks",
  monthly: "Months",
  yearly: "Years",
  irregular: "Year",
};

const SPAN_PHRASE: Record<SchedulePeriod, string> = {
  daily: "over the last 7 days",
  weekly: "over the last 7 weeks",
  monthly: "over the last 7 months",
  yearly: "over the last 7 years",
  irregular: "over the last year",
};

export function buildQuickViewItems(
  metrics: TrackedMetric[],
  entries: Omit<BuildSeriesArgs, "type" | "metricId" | "rangeDays">,
  profileKey: string,
  { demoMode = false }: { demoMode?: boolean } = {},
): QuickViewItem[] {
  return metrics.map((m) => {
    const period = m.schedule?.period ?? "irregular";
    const args = { ...entries, type: m.type, metricId: m.id, period };
    const real = buildPeriodSeries(args);
    const series = demoMode ? demoSeries(m.id, real) : real;
    return {
      id: m.id,
      name: m.name,
      Icon: m.builtInDef?.Icon,
      period,
      series,
      loggedValues: demoMode ? series : periodWindowValues(args),
      goalRaw: lookupGoalLine(m.id, profileKey),
    };
  });
}

// Demo values in the real series' period slots.
function demoSeries(metricId: string, real: QuickViewItem["series"]): QuickViewItem["series"] {
  const demo = generateDemoSeries(metricId, real.length);
  return real.map((slot, i) => ({ date: slot.date, value: demo[i].value }));
}

// `tourTarget` marks the first card for the Dashboard's guided tour.
function QuickViewCard({ item, tourTarget }: { item: QuickViewItem; tourTarget?: string }) {
  const config = getMetricChartConfig(item.id);
  const hasData = item.series.some((d) => d.value !== null);
  const average = hasData ? computeAverage(item.series, { nullsCountAsZero: config.nullsCountAsZero }) : undefined;
  const isDonut = config.chartType === "donut";
  const attainment = isDonut ? goalAttainment(item.loggedValues, item.goalRaw, config) : undefined;
  const percent = attainment?.status === "ok" ? attainment.percent : undefined;
  const value = isDonut
    ? percent === undefined ? "—" : `${percent}%`
    : average === undefined ? "—" : formatMetricValue(item.id, average);
  const trend = describeTrend(item.series, config, SPAN_PHRASE[item.period]);
  const summary = isDonut
    ? `${item.name}: ${percent === undefined ? "" : `goal met on ${percent}% of days, `}${trend.summary}`
    : `${item.name}: ${average === undefined ? "" : `average ${value}, `}${trend.summary}`;
  const Icon = item.Icon ?? CustomMetricIcon;

  return (
    <Link
      to={`/log?metric=${encodeURIComponent(item.id)}`}
      className={css.qvCard}
      data-tour={tourTarget}
    >
      <span className={common.visuallyHidden}>
        {summary}
      </span>
      <span className={common.visuallyHidden}>, log data</span>
      <span className={css.qvTop} aria-hidden="true">
        <span className={css.qvIc}>
          <Icon />
        </span>
        <span className={css.qvName}>{item.name}</span>
      </span>
      {isDonut ? (
        <span className={css.qvDonutRow}>
          <span className={css.qvVal} aria-hidden="true">{value}</span>
          <MiniDonut percent={percent ?? 0} className={css.qvRing} />
        </span>
      ) : (
        <>
          <span className={css.qvVal} aria-hidden="true">{value}</span>
          <span className={css.qvSparkWrap}>
            <MetricSparkline metricId={item.id} data={item.series} goalRaw={item.goalRaw} width={150} height={30} stretch />
          </span>
        </>
      )}
      <span className={css.qvFoot} aria-hidden="true">
        <span className={css.qvCad}>{SCALE_LABEL[item.period]}</span>
        <TrendPill trend={trend} />
      </span>
    </Link>
  );
}

// One card per tracked metric (prototype "Quick Views"), each linking to its
// field on the log page.
export function QuickViewsGrid({ items }: { items: QuickViewItem[] }) {
  return (
    <div className={css.qvGrid}>
      {items.length === 0 ? (
        <p className={css.qvEmpty}>Track metrics to see their trends here.</p>
      ) : (
        items.map((item, i) => (
          <QuickViewCard
            key={item.id}
            item={item}
            tourTarget={i === 0 ? "dash-quick-view" : undefined}
          />
        ))
      )}
    </div>
  );
}
