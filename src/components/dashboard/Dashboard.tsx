import { useMemo, useState } from "react";
import { ActivityCalendar } from "./ActivityCalendar";
import { DashLogHeader } from "./DashLogHeader";
import { DashboardChartCard } from "./DashboardChartCard";
import { CodapButton } from "./CodapButton";
import { QuickViewsGrid, buildQuickViewItems, showsLatestAnswers } from "./QuickViewsGrid";
import { useUser } from "../../contexts/UserContext";
import { useData, useOlderEntries } from "../../contexts/DataContext";
import { useDemoMode } from "../../contexts/DemoModeContext";
import { metricRendersRow, useTrackedMetrics } from "../logs/useTrackedMetrics";
import { metricsDueOn, remainingToLog } from "../../metrics/dueToday";
import { buildWasLogged } from "../../utils/healthCompleteness";
import { capitalizeAthleteType, capitalizeGender } from "../../charts/chartSeries";
import { useChartConfigSync } from "../../charts/metricChartConfig";
import { DEFAULT_PROFILE_KEY } from "../../data/profileVariants";
import { getCompTermLabel } from "../../data/competitionTerms";
import { todayMidnight } from "../../utils/dates";
import { gameMetricId, isRelatedMetric } from "../../metrics/metricAccessor";
import { CoachCard } from "../../onboarding/CoachCard";
import css from "./Dashboard.module.css";

// Dashboard: activity calendar, today's log CTA, one main chart over every
// tracked metric, then a Quick View card per remaining metric.
export function Dashboard() {
  const { loadState } = useUser();
  const { health, performance, competition } = useData();

  const profile = loadState.status === "loaded" ? loadState.profile : null;
  const profileKey = profile
    ? `${capitalizeGender(profile.gender)}/${capitalizeAthleteType(profile.athleteType)}`
    : DEFAULT_PROFILE_KEY;

  // Every tracked metric that renders a row, across all categories. Ids that
  // no longer resolve (removed or deleted metrics) are skipped by the hook.
  const allTracked = useTrackedMetrics();
  const tracked = useMemo(() => allTracked.filter(metricRendersRow), [allTracked]);

  // The main chart's metric, resolved here rather than in the card so the
  // grid leaves it out from the first render. A pick or saved id that is no
  // longer tracked falls back to the first tracked metric.
  const [pickedId, setPickedId] = useState<string>();
  const wantedId =
    pickedId ?? (profile?.dashboardCharts?.main ?? profile?.dashboardCharts?.health)?.metric;
  const selectedId = tracked.find((m) => m.id === wantedId)?.id ?? tracked[0]?.id ?? "";

  // Quick View goals and configs read the chart-config overlay, which custom
  // metrics and overrides register after commit.
  const overlayVersion = useChartConfigSync();
  const demoMode = useDemoMode();

  const healthEntries =
    health.status === "loaded" ? health.entries : [];
  const performanceEntries =
    performance.status === "loaded" ? performance.entries : [];
  const competitionEntries =
    competition.status === "loaded" ? competition.entries : [];

  // Schedule-aware CTA over every category: the "Log N remaining" count
  // reflects only the metrics whose schedule makes them due today, and drops
  // those already logged (see metrics/dueToday).
  const today = todayMidnight();
  const wasLogged = buildWasLogged(tracked, { healthEntries, performanceEntries, competitionEntries });
  const dueCount = metricsDueOn(tracked, today).length;
  const remainingCount = remainingToLog(tracked, today, wasLogged).length;
  const loggedOfDue = dueCount - remainingCount;

  // Yearly cards, and Yes/No cards showing their latest answers, reach back
  // past the listeners' one-year window. Older entries fall outside every
  // other card's periods, so all cards can share the combined arrays.
  const older = useOlderEntries(
    tracked.flatMap((m) => {
      const period = m.schedule?.period ?? "irregular";
      if (period !== "yearly" && !showsLatestAnswers(m.id, period)) return [];
      // A game-only entry holds just the game key, so query that too.
      return isRelatedMetric(m.id) && m.type !== "health"
        ? [m, { id: gameMetricId(m.id), type: m.type }]
        : [m];
    }),
  );
  const quickViewItems = useMemo(
    () =>
      buildQuickViewItems(
        tracked.filter((m) => m.id !== selectedId),
        {
          healthEntries: [...older.healthEntries, ...healthEntries],
          performanceEntries: [...older.performanceEntries, ...performanceEntries],
          competitionEntries: [...older.competitionEntries, ...competitionEntries],
        },
        profileKey,
        { demoMode },
      ),
    [tracked, selectedId, older, healthEntries, performanceEntries, competitionEntries, profileKey, demoMode, overlayVersion],
  );

  // CTA copy, driven by the schedule-aware counts. Three states (matches
  // prototype _updateDashStatus around HTML line 7662): caught-up success copy;
  // partial "log N remaining metric(s)"; fresh "log your N metrics for today".
  // The &nbsp; on either side of the highlight prevents the bolded pill from
  // wrapping onto its own line on narrow widths (prototype HTML line 4196).
  let healthPre: string | undefined;
  let healthHighlight: string | undefined;
  let healthPost: string | undefined;
  let healthStatus: string;
  if (remainingCount === 0) {
    healthStatus =
      dueCount === 0
        ? "Nothing due today."
        : "Great! You've logged everything due today!";
  } else if (loggedOfDue > 0) {
    healthPre = "Log ";
    healthHighlight = `${remainingCount} remaining metric${remainingCount === 1 ? "" : "s"}`;
    healthPost = ".";
    healthStatus = `${healthPre}${healthHighlight}${healthPost}`;
  } else {
    healthPre = "Log your ";
    healthHighlight = `${dueCount} metric${dueCount === 1 ? "" : "s"}`;
    healthPost = " for today.";
    healthStatus = `${healthPre}${healthHighlight}${healthPost}`;
  }

  return (
    <div className={css.dashboardScreen}>
      {/* DashboardHeaderSlide AND SectionHeading are rendered by
          AppShell's <header> on /dashboard so the entire header stack
          stays pinned outside the scroll container. */}
      <div className={css.screenContent}>
        <CoachCard screen="dashboard" />

        <div className={css.dashLogSection}>
          <ActivityCalendar
            metrics={tracked}
            healthEntries={healthEntries}
            performanceEntries={performanceEntries}
            competitionEntries={competitionEntries}
          />
          <hr className={css.sectionRule} aria-hidden="true" />
          <DashLogHeader
            status={healthStatus}
            pre={healthPre}
            highlight={healthHighlight}
            post={healthPost}
          />
          <DashboardChartCard
            tracked={tracked}
            healthEntries={healthEntries}
            performanceEntries={performanceEntries}
            competitionEntries={competitionEntries}
            loading={
              health.status === "loading" ||
              performance.status === "loading" ||
              competition.status === "loading"
            }
            selectedMetricId={selectedId}
            onSelect={setPickedId}
          />
        </div>

        <hr className={css.sectionRule} aria-hidden="true" />

        <div className={css.dashLogSection}>
          <QuickViewsGrid
            items={quickViewItems}
            gameLabel={getCompTermLabel(profile?.competitionTerm ?? "")}
          />
        </div>

        <hr className={css.sectionRule} aria-hidden="true" />

        <CodapButton />
      </div>
    </div>
  );
}
