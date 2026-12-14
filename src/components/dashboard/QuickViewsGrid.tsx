import { Link } from "react-router-dom";
import clsx from "clsx";
import CustomMetricIcon from "@/icons/custom-metric.svg?react";
import { MiniDonut } from "../../charts/GoalDonut";
import { MetricSparkline } from "../../charts/MetricSparkline";
import {
  buildPeriodSeries,
  recentAnswerSeries,
  computeAverage,
  formatMetricValue,
  gameSeries,
  goalAttainment,
  isPaired,
  lookupGoalLine,
  periodWindowValues,
  trendSeries,
  withGameValues,
  type BuildSeriesArgs,
  type SeriesPoint,
} from "../../charts/chartSeries";
import { getMetricChartConfig, isYesAnswer, yesNoWords } from "../../charts/metricChartConfig";
import { generateDemoSeries } from "../../charts/useChartSeries";
import { getCompTermPlural } from "../../data/competitionTerms";
import { gameMetricId, isRelatedMetric } from "../../metrics/metricAccessor";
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
  series: SeriesPoint[];
  // Each value logged in the same window, for the donut's goal count.
  loggedValues: Array<{ value: number | null }>;
  // A related metric's game values in the same window; absent otherwise.
  gameLoggedValues?: Array<{ value: number | null }>;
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

// A Yes/No metric on a slower schedule shows its latest answers, since a
// period's average of Yes and No is not an answer.
export function showsLatestAnswers(id: string, period: SchedulePeriod): boolean {
  return !!getMetricChartConfig(id).isYesNo && period !== "daily";
}

export function buildQuickViewItems(
  metrics: TrackedMetric[],
  entries: Omit<BuildSeriesArgs, "type" | "metricId" | "rangeDays">,
  profileKey: string,
  { demoMode = false }: { demoMode?: boolean } = {},
): QuickViewItem[] {
  return metrics.map((m) => {
    const period = m.schedule?.period ?? "irregular";
    const args = { ...entries, type: m.type, metricId: m.id, period };
    const related = isRelatedMetric(m.id);
    const gameArgs = { ...args, metricId: gameMetricId(m.id) };
    const real = showsLatestAnswers(m.id, period)
      ? recentAnswerSeries(args, related ? gameArgs.metricId : undefined)
      : related
        ? withGameValues(buildPeriodSeries(args), buildPeriodSeries(gameArgs))
        : buildPeriodSeries(args);
    const series = demoMode ? demoSeries(m.id, real) : real;
    return {
      id: m.id,
      name: m.name,
      Icon: m.builtInDef?.Icon,
      period,
      series,
      loggedValues: demoMode ? series : periodWindowValues(args),
      gameLoggedValues: related ? (demoMode ? gameSeries(series) : periodWindowValues(gameArgs)) : undefined,
      goalRaw: lookupGoalLine(m.id, profileKey),
    };
  });
}

// Demo values in the real series' period slots.
function demoSeries(metricId: string, real: SeriesPoint[]): SeriesPoint[] {
  const inSlots = (demo: SeriesPoint[]) => real.map((slot, i) => ({ date: slot.date, value: demo[i].value }));
  const practice = inSlots(generateDemoSeries(metricId, real.length));
  if (!isPaired(real)) return practice;
  return withGameValues(practice, inSlots(generateDemoSeries(metricId, real.length, gameMetricId(metricId))));
}

// `tourTarget` marks the first card for the Dashboard's guided tour.
function QuickViewCard({
  item,
  gameLabel,
  tourTarget,
}: {
  item: QuickViewItem;
  gameLabel: string;
  tourTarget?: string;
}) {
  const config = getMetricChartConfig(item.id);
  const paired = item.gameLoggedValues !== undefined;
  const hasData = item.series.some((d) => d.value !== null);
  const average = hasData ? computeAverage(item.series) : undefined;
  const gameAverage = paired ? computeAverage(gameSeries(item.series)) : undefined;
  const isDonut = config.chartType === "donut";
  const latestAnswers = showsLatestAnswers(item.id, item.period);
  const percentOf = (values: Array<{ value: number | null }>) => {
    const a = goalAttainment(values, item.goalRaw, config);
    return a.status === "ok" ? a.percent : undefined;
  };
  const percent = isDonut ? percentOf(item.loggedValues) : undefined;
  const gamePercent = isDonut && item.gameLoggedValues ? percentOf(item.gameLoggedValues) : undefined;
  // Yes/No bars show the share of Yes: an average of answers is neither answer.
  const yesNoBars = !!config.isYesNo && !isDonut;
  const yesShare = (values: Array<{ value: number | null }>) => {
    const answers = values.map((d) => d.value).filter((v): v is number => v !== null);
    return answers.length === 0 ? undefined : Math.round((answers.filter(isYesAnswer).length / answers.length) * 100);
  };
  const practiceValue = isDonut ? percent : yesNoBars ? yesShare(item.series) : average;
  const gameValue = !paired
    ? undefined
    : isDonut ? gamePercent : yesNoBars ? yesShare(gameSeries(item.series)) : gameAverage;
  const show = (v: number | undefined) =>
    v === undefined ? "—" : isDonut || yesNoBars ? `${v}%` : formatMetricValue(item.id, v);
  const practiceText = show(practiceValue);
  // A pair shows a pill per side; the game pill is marked by the game term's initial.
  const valuePills = paired ? (
    <span className={css.qvPills} aria-hidden="true">
      <span className={css.qvVal}>P {practiceText}</span>
      <span className={clsx(css.qvVal, css.qvValGame)}>
        {gameLabel.charAt(0)} {show(gameValue)}
      </span>
    </span>
  ) : (
    <span className={css.qvVal} aria-hidden="true">{practiceText}</span>
  );
  const trend = describeTrend(
    trendSeries(item.series),
    config,
    latestAnswers ? "over the latest answers" : SPAN_PHRASE[item.period],
  );
  const lead = isDonut ? "goal met on" : yesNoBars ? `${yesNoWords(config)[0]} on` : undefined;
  const pairedParts = lead
    ? [
        practiceValue !== undefined && `${lead} ${practiceValue}% of practices`,
        gameValue !== undefined && `${gameValue}% of ${getCompTermPlural(gameLabel)}`,
      ]
    : [
        average !== undefined && `practice average ${practiceText}`,
        gameAverage !== undefined && `${gameLabel} average ${show(gameAverage)}`,
      ];
  const single = isDonut
    ? percent !== undefined && `goal met on ${percent}% of days`
    : yesNoBars
      ? practiceValue !== undefined && `${lead} ${practiceValue}% of answers`
      : average !== undefined && `average ${practiceText}`;
  const summary = `${item.name}: ${[...(paired ? pairedParts : [single]).filter(Boolean), trend.summary].join(", ")}`;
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
        <span className={clsx(css.qvDonutRow, paired && css.qvDonutRowPaired)}>
          {valuePills}
          <MiniDonut
            percent={percent ?? 0}
            gamePercent={paired ? (gamePercent ?? 0) : undefined}
            className={css.qvRing}
          />
        </span>
      ) : (
        <>
          {valuePills}
          <span className={css.qvSparkWrap}>
            <MetricSparkline metricId={item.id} data={item.series} goalRaw={item.goalRaw} width={150} height={30} stretch />
          </span>
        </>
      )}
      <span className={css.qvFoot} aria-hidden="true">
        <span className={css.qvCad}>{latestAnswers && !isDonut ? "Answers" : SCALE_LABEL[item.period]}</span>
        <TrendPill trend={trend} />
      </span>
    </Link>
  );
}

// One card per tracked metric (prototype "Quick Views"), each linking to its
// field on the log page. `gameLabel` is the profile's game term.
export function QuickViewsGrid({ items, gameLabel = "Game" }: { items: QuickViewItem[]; gameLabel?: string }) {
  return (
    <div className={css.qvGrid}>
      {items.length === 0 ? (
        <p className={css.qvEmpty}>Track metrics to see their trends here.</p>
      ) : (
        items.map((item, i) => (
          <QuickViewCard
            key={item.id}
            item={item}
            gameLabel={gameLabel}
            tourTarget={i === 0 ? "dash-quick-view" : undefined}
          />
        ))
      )}
    </div>
  );
}
