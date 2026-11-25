import { useMemo, useState } from "react";
import clsx from "clsx";
import { ActivityCalendar } from "./ActivityCalendar";
import { DashLogHeader } from "./DashLogHeader";
import { DashboardChartCard } from "./DashboardChartCard";
import { CodapButton } from "./CodapButton";
import { QuickViewsGrid, buildQuickViewItems } from "./QuickViewsGrid";
import { useUser } from "../../contexts/UserContext";
import { useData } from "../../contexts/DataContext";
import { metricRendersRow, useTrackedMetrics } from "../logs/useTrackedMetrics";
import { metricsDueOn, remainingToLog } from "../../metrics/dueToday";
import { isMetricFilled } from "../../metrics/metricAccessor";
import { capitalizeAthleteType, capitalizeGender } from "../../charts/chartSeries";
import { useChartConfigSync } from "../../charts/metricChartConfig";
import { DEFAULT_PROFILE_KEY } from "../../data/profileVariants";
import { HISTORY, dateAtOffset, toISO } from "../../utils/dates";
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

  const healthEntries =
    health.status === "loaded" ? health.entries : [];
  const performanceEntries =
    performance.status === "loaded" ? performance.entries : [];
  const competitionEntries =
    competition.status === "loaded" ? competition.entries : [];

  // Schedule-aware CTA over every category: the "Log N remaining" count
  // reflects only the metrics whose schedule makes them due today, and drops
  // those already logged enough to keep pace this week (see metrics/dueToday).
  // Because an entry on any day of the week counts toward pace, wasLogged is
  // asked per day across the current week, not just today.
  const today = dateAtOffset(HISTORY);
  const byDate = {
    health: new Map(healthEntries.map((e) => [e.date, e] as const)),
    performance: new Map(performanceEntries.map((e) => [e.date, e] as const)),
    competition: new Map(competitionEntries.map((e) => [e.date, e] as const)),
  };
  const typeById = new Map(tracked.map((m) => [m.id, m]));
  const wasLogged = (id: string, day: Date) => {
    const m = typeById.get(id);
    const entry = m ? byDate[m.type].get(toISO(day)) : undefined;
    return !!m && !!entry && isMetricFilled(m, entry);
  };
  const dueCount = metricsDueOn(tracked, today).length;
  const remainingCount = remainingToLog(tracked, today, wasLogged).length;
  const loggedOfDue = dueCount - remainingCount;

  const quickViewItems = useMemo(
    () =>
      buildQuickViewItems(
        tracked.filter((m) => m.id !== selectedId),
        { healthEntries, performanceEntries, competitionEntries },
        profileKey,
      ),
    [tracked, selectedId, healthEntries, performanceEntries, competitionEntries, profileKey, overlayVersion],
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
        {/* Welcome shown only during onboarding (matches the prototype's
            .profile-welcome.show gate keyed on window.isNewUser - HTML
            around line 5088). Established users see the dashboard
            content directly. */}
        {profile && !profile.trackingSetupComplete && (
          <p className={css.dashboardWelcome}>
            <strong className={css.dashboardWelcomeTitle}>Your Dashboard</strong>
            This is your home base. Here you’ll see a snapshot of your recent
            activity, trends, and overall progress. Check back daily to stay
            on top of your goals.
          </p>
        )}

        <div className={clsx(css.dashLogSection, css.dashHealthSection)}>
          <ActivityCalendar
            metrics={tracked}
            healthEntries={healthEntries}
            performanceEntries={performanceEntries}
            competitionEntries={competitionEntries}
          />
          <hr className={css.sectionRule} aria-hidden="true" />
          <div className={css.dashLogLabelRow}>
            <span className={css.sectionCalToday}>Health Data</span>
          </div>
          <DashLogHeader
            type="health"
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
          <QuickViewsGrid items={quickViewItems} />
        </div>

        <hr className={css.sectionRule} aria-hidden="true" />

        <CodapButton />
      </div>
    </div>
  );
}
