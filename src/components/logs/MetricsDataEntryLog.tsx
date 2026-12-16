import { useEffect, useMemo, useRef } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { DateNav } from "../layout/DateNav";
import { LogMetricRow } from "./LogMetricRow";
import { LogSection } from "./LogSection";
import { DayNote } from "./DayNote";
import { competitionTotal, winningPercentageRate } from "./CompetitionTotals";
import { isTimeMetric } from "./timeMetrics";
import { useChartConfigSync } from "../../charts/metricChartConfig";
import { useHealthSummaries, usePairedSummaries } from "./useHealthSummaries";
import { useMetricWriter } from "./useMetricWriter";
import { metricRendersRow, useTrackedMetrics, type TrackedMetric } from "./useTrackedMetrics";
import { capitalizeAthleteType, capitalizeGender, formatMetricValue } from "../../charts/chartSeries";
import { DEFAULT_PROFILE_KEY } from "../../data/profileVariants";
import { SECTIONS } from "../../metrics/logSections";
import { useData } from "../../contexts/DataContext";
import { useUser } from "../../contexts/UserContext";
import {
  emptyCompetitionEntry,
  emptyHealthEntry,
  emptyPerformanceEntry,
  type HealthEntry,
} from "../../types/data";
import { HISTORY, dateAtOffset, historyOffsetFromISO, toISO } from "../../utils/dates";
import { buildWasLogged, dayChipState, type ChipState } from "../../utils/healthCompleteness";
import { CoachCard } from "../../onboarding/CoachCard";
import { gameMetricId, isRelatedMetric } from "../../metrics/metricAccessor";
import css from "./MetricsDataEntryLog.module.css";

// Unified data-entry log. Renders every tracked metric, from all three
// metric types, grouped into frequency accordions.
//
// This is a presentation merge: the three DataContext slices, their Firestore
// collections, and the three tracked-id arrays are all still separate. Rows
// resolve to the slice that owns them. Collapsing the data model is a
// follow-up with its own story.
export function MetricsDataEntryLog() {
  const [searchParams] = useSearchParams();
  const { loadState } = useUser();
  const { health, performance, competition, setHealthEntry } = useData();
  const tracked = useTrackedMetrics();
  const { setMetricValue } = useMetricWriter();

  // Subscribe the whole page to chart-config overlay changes. Custom time
  // metrics read their time layout from the overlay (isTimeMetric ->
  // getMetricChartConfig), which registers asynchronously; without a
  // subscription a custom time performance/competition row renders as a plain
  // numeric input until some unrelated re-render. useHealthSummaries also
  // subscribes, but relying on that couples this behavior to the presence of
  // health metrics - make the dependency explicit here so it survives a future
  // refactor of that hook.
  useChartConfigSync();

  const dateParam = searchParams.get("date");
  const requestedOffset = useMemo(() => {
    if (!dateParam) return HISTORY;
    return historyOffsetFromISO(dateParam);
  }, [dateParam]);

  // Malformed or out-of-range ?date= triggers a fallback Navigate. Compute the
  // flag here so all hooks below run unconditionally - returning <Navigate />
  // early would change the hook count between renders.
  const shouldRedirect =
    dateParam !== null &&
    (Number.isNaN(requestedOffset) || requestedOffset < 0 || requestedOffset > HISTORY);
  const offset =
    shouldRedirect || Number.isNaN(requestedOffset) ? HISTORY : requestedOffset;
  const displayedDate = dateAtOffset(offset);

  // ?metric= comes from the dashboard's graphs: open that metric's section and
  // put the cursor in its field. An id that isn't tracked is ignored.
  const metricParam = searchParams.get("metric");
  const targetSection = tracked.find((m) => m.id === metricParam)?.section;
  const focusedFor = useRef<string | null>(null);
  useEffect(() => {
    // A schedule override loading late can move the row to another section,
    // remounting its field, so focus again per section.
    const focusKey = `${metricParam}:${targetSection}`;
    if (!metricParam || !targetSection || focusedFor.current === focusKey) return;
    const row = document.querySelector(`[data-metric-row="${CSS.escape(metricParam)}"]`);
    // The name cell's link goes to the metric's detail page; skip it for the field.
    const field = row?.querySelector<HTMLElement>("input, select, textarea, button");
    if (!field) return;
    focusedFor.current = focusKey;
    // AppShell scrolls the focused element into view.
    field.focus();
  }, [metricParam, targetSection]);
  const dateIso = toISO(displayedDate);

  const profile = loadState.status === "loaded" ? loadState.profile : null;
  const competitionTerm = profile?.competitionTerm ?? "game";
  const profileKey = profile
    ? `${capitalizeGender(profile.gender)}/${capitalizeAthleteType(profile.athleteType)}`
    : DEFAULT_PROFILE_KEY;

  const healthEntries = health.status === "loaded" ? health.entries : [];
  const performanceEntries = performance.status === "loaded" ? performance.entries : [];
  const competitionEntries = competition.status === "loaded" ? competition.entries : [];

  // Merge over emptyHealthEntry defaults so partially-saved docs still expose
  // every field the UI reads. Without this, toggling availability on after
  // logging other metrics hands AvailabilityTree an undefined value and
  // crashes.
  const foundHealth = healthEntries.find((e) => e.date === dateIso);
  const healthEntry: HealthEntry = foundHealth
    ? { ...emptyHealthEntry(dateIso), ...foundHealth }
    : emptyHealthEntry(dateIso);
  const performanceEntry =
    performanceEntries.find((e) => e.date === dateIso) ?? emptyPerformanceEntry(dateIso);
  const competitionEntry =
    competitionEntries.find((e) => e.date === dateIso) ?? emptyCompetitionEntry(dateIso);

  const trackedHealthIds = useMemo(
    () => tracked.filter((m) => m.type === "health").map((m) => m.id),
    [tracked],
  );
  const summaryFor = useHealthSummaries(trackedHealthIds, healthEntries, profileKey);
  const relatedTracked = useMemo(
    () =>
      tracked.flatMap((m) =>
        (m.type === "health" || m.type === "performance") && isRelatedMetric(m.id) ? [{ id: m.id, type: m.type }] : [],
      ),
    [tracked],
  );
  const pairedFor = usePairedSummaries(relatedTracked, healthEntries, performanceEntries, profileKey);

  // Same on-pace rule as the dashboard calendar and header.
  const chipMetrics = tracked.filter(metricRendersRow);
  const chipState: ChipState = dayChipState(
    chipMetrics,
    displayedDate,
    buildWasLogged(chipMetrics, { healthEntries, performanceEntries, competitionEntries }),
  );

  if (shouldRedirect) {
    return <Navigate to="/log" replace />;
  }

  // Leftmost cell for a non-health row. Competition keeps its running total
  // (and the derived win rate); Performance keeps the current day's value.
  // Both are preserved as-is: this story reorganizes rows, it does not
  // redefine what they show.
  function summaryCellFor(m: TrackedMetric): string {
    if (m.type === "competition") {
      if (m.id === "winningPercentage") {
        const rate = winningPercentageRate(competitionEntries);
        return rate === undefined ? "" : `${rate}%`;
      }
      const total = competitionTotal(competitionEntries, m.id);
      if (total === undefined) return "";
      return isTimeMetric(m.id) ? formatMetricValue(m.id, total) : String(total);
    }
    const live = performanceEntry.metrics?.[m.id];
    if (typeof live === "number" && Number.isFinite(live)) {
      return isTimeMetric(m.id) ? formatMetricValue(m.id, live) : String(live);
    }
    return typeof live === "string" ? live : "";
  }

  return (
    <>
      <DateNav offset={offset} withChip chipState={chipState} />
      <div className={css.screenContent}>
        <CoachCard screen="log" tightBottom />
        <DayNote
          // A new day starts a new draft; unmounting saves the old one.
          key={dateIso}
          entry={healthEntry}
          save={(partial) => setHealthEntry(dateIso, partial)}
          disabled={health.status !== "loaded"}
        />
        {SECTIONS.map((section) => {
          const rows = tracked.filter((m) => m.section === section);
          return (
            <LogSection
              // Remount when the target resolves (tracked metrics load after
              // first paint) so the section's initial open state applies.
              key={`${section}-${section === targetSection}`}
              section={section}
              count={rows.filter(metricRendersRow).length}
              defaultOpen={section === "daily" || section === targetSection}
            >
              {rows.map((m) => (
                <LogMetricRow
                  key={m.id}
                  tracked={m}
                  healthEntry={healthEntry}
                  performanceEntry={performanceEntry}
                  competitionEntry={competitionEntry}
                  summary={pairedFor(m.id)?.practice ?? summaryFor(m.id)}
                  gameSummary={pairedFor(m.id)?.game}
                  summaryCell={summaryCellFor(m)}
                  competitionTerm={competitionTerm}
                  setValue={(value) => setMetricValue(m, dateIso, value)}
                  setGameValue={(value) => setMetricValue({ ...m, id: gameMetricId(m.id) }, dateIso, value)}
                  setAvailability={(next) => setHealthEntry(dateIso, { availability: next })}
                />
              ))}
            </LogSection>
          );
        })}
      </div>
    </>
  );
}
