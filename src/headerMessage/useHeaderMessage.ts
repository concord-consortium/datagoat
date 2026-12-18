import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useUser } from "../contexts/UserContext";
import { useData, useOlderEntries } from "../contexts/DataContext";
import { useCustomMetrics } from "../contexts/CustomMetricsContext";
import { useMetricOverrides } from "../contexts/MetricOverridesContext";
import { metricRendersRow, useTrackedMetrics } from "../components/logs/useTrackedMetrics";
import { gameMetricId, isRelatedMetric } from "../metrics/metricAccessor";
import { capitalizeAthleteType, capitalizeGender } from "../charts/chartSeries";
import { useChartConfigSync } from "../charts/metricChartConfig";
import { addDaysISO, toISO, todayMidnight } from "../utils/dates";
import { buildWeeklySummary, type WeeklySummary } from "./weeklySummary";
import {
  chooseHeaderMessage,
  clearHeaderMessage,
  closeSummary,
  isSummaryClosed,
  readChoice,
  saveChoice,
  type HeaderMessage,
} from "./headerMessage";
import { findRuleMessage, personalBestKind, RULE_KINDS } from "./messageRules";

const DEV_KINDS = ["summary", "welcome", ...RULE_KINDS, "reset"] as const;
type DevOverride = (typeof DEV_KINDS)[number];

export interface HeaderMessageState {
  message: HeaderMessage | null;
  summary: WeeklySummary | null;
  cardOpen: boolean;
  openCard: () => void;
  closeCard: () => void;
}

// The local calendar day, kept current across midnight and an overnight resume.
function useToday(): string {
  const [today, setToday] = useState(() => toISO(todayMidnight()));
  useEffect(() => {
    const check = () => setToday(toISO(todayMidnight()));
    const midnight = todayMidnight();
    midnight.setDate(midnight.getDate() + 1);
    // Timers are throttled in a background tab, so a return to the page checks too.
    const timer = window.setTimeout(check, midnight.getTime() - Date.now() + 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [today]);
  return today;
}

export function useHeaderMessage(): HeaderMessageState {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const { loadState } = useUser();
  const { health, performance, competition } = useData();
  const allTracked = useTrackedMetrics();
  const [searchParams] = useSearchParams();
  // Goals can come from overrides that register after the first render.
  const overlayVersion = useChartConfigSync();
  const { loading: customMetricsLoading } = useCustomMetrics();
  const { loading: overridesLoading } = useMetricOverrides();
  // The providers register chart configs in their own effects, which run
  // after this hook's effects in the commit where loading ends, so the
  // choice waits one more render for them.
  const settingsLoaded = !customMetricsLoading && !overridesLoading;
  const [settingsReady, setSettingsReady] = useState(false);
  useEffect(() => {
    if (settingsLoaded) setSettingsReady(true);
  }, [settingsLoaded]);

  const raw = import.meta.env.DEV ? searchParams.get("headerMessage") : null;
  const devOverride = (DEV_KINDS as readonly string[]).includes(raw ?? "") ? (raw as DevOverride) : null;

  const profile = loadState.status === "loaded" ? loadState.profile : null;
  const entries = useMemo(
    () =>
      health.status === "loaded" && performance.status === "loaded" && competition.status === "loaded"
        ? {
            healthEntries: health.entries,
            performanceEntries: performance.entries,
            competitionEntries: competition.entries,
          }
        : null,
    [health, performance, competition],
  );

  const metrics = useMemo(() => allTracked.filter(metricRendersRow), [allTracked]);
  const today = useToday();

  // A personal best has to beat every reading, not only the live listeners' last year.
  const older = useOlderEntries(
    metrics.flatMap((m) => {
      if (!personalBestKind(m)) return [];
      return isRelatedMetric(m.id) ? [m, { id: gameMetricId(m.id), type: m.type }] : [m];
    }),
  );
  const ruleEntries = useMemo(
    () =>
      entries && {
        healthEntries: entries.healthEntries,
        performanceEntries: [...older.performanceEntries, ...entries.performanceEntries],
        competitionEntries: [...older.competitionEntries, ...entries.competitionEntries],
      },
    [entries, older],
  );

  const summary = useMemo(() => {
    if (!profile || !entries) return null;
    return buildWeeklySummary({
      metrics,
      entries,
      mainMetricId: (profile.dashboardCharts?.main ?? profile.dashboardCharts?.health)?.metric,
      profileKey: `${capitalizeGender(profile.gender)}/${capitalizeAthleteType(profile.athleteType)}`,
      today: todayMidnight(),
    });
  }, [profile, entries, metrics, overlayVersion, today]);

  const [message, setMessage] = useState<HeaderMessage | null>(null);
  const [chosenFor, setChosenFor] = useState<string | null>(null);
  const [cardOpen, setCardOpen] = useState(false);

  // Chosen once a day, after the data loads: choosing earlier would lock in
  // the welcome for the whole day. The old message stays up until the new
  // day's is chosen.
  useEffect(() => {
    if (chosenFor === today || !uid || !profile || !ruleEntries || !older.loaded || !settingsReady) return;
    if (devOverride === "reset" && chosenFor === null) clearHeaderMessage(uid);
    const saved = readChoice(uid);
    const previous = saved && saved.date !== today ? saved : null;
    const lastChosen = previous?.date ?? null;
    // Only yesterday's data message is held back, so the same one doesn't show two days running.
    const yesterdayKind = previous?.date === addDaysISO(today, -1) ? previous.message.kind : undefined;
    const skip = yesterdayKind === "summary" || yesterdayKind === "welcome" ? undefined : yesterdayKind;
    const rule = findRuleMessage({ metrics, entries: ruleEntries, today: todayMidnight(), lastChosen, skip });
    const summaryWeekStart = summary?.weekStart ?? null;

    let next: HeaderMessage;
    if (devOverride && devOverride !== "reset") {
      if (devOverride === "summary") {
        next = summaryWeekStart
          ? chooseHeaderMessage({ summaryWeekStart, lastChosen: null, rule: null })
          : { kind: "welcome" };
      } else if (devOverride === "streak") {
        next = { kind: "streak", days: rule?.kind === "streak" ? rule.days : 3 };
      } else {
        next = { kind: devOverride };
      }
    } else {
      next =
        saved?.date === today && (saved.message.kind !== "summary" || summary !== null)
          ? saved.message
          : chooseHeaderMessage({ summaryWeekStart, lastChosen, rule });
      saveChoice(uid, { date: today, message: next });
    }
    setMessage(next);
    setChosenFor(today);
    setCardOpen(
      next.kind === "summary" &&
        summary !== null &&
        (devOverride === "summary" || !isSummaryClosed(uid, summary.weekStart)),
    );
  }, [chosenFor, today, uid, profile, ruleEntries, older.loaded, summary, metrics, devOverride, settingsReady]);

  const openCard = useCallback(() => setCardOpen(true), []);
  const closeCard = useCallback(() => {
    if (uid && summary) closeSummary(uid, summary.weekStart);
    setCardOpen(false);
  }, [uid, summary]);

  // The choice is frozen for the day, but the summary behind it can vanish
  // when entries reload or that week's entries are deleted.
  const summaryGone = message?.kind === "summary" && summary === null;
  return {
    message: summaryGone ? { kind: "welcome" } : message,
    summary,
    cardOpen: cardOpen && !summaryGone,
    openCard,
    closeCard,
  };
}
