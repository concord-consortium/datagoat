import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useUser } from "../contexts/UserContext";
import { useData } from "../contexts/DataContext";
import { useCustomMetrics } from "../contexts/CustomMetricsContext";
import { useMetricOverrides } from "../contexts/MetricOverridesContext";
import { metricRendersRow, useTrackedMetrics } from "../components/logs/useTrackedMetrics";
import { capitalizeAthleteType, capitalizeGender } from "../charts/chartSeries";
import { useChartConfigSync } from "../charts/metricChartConfig";
import { toISO, todayMidnight } from "../utils/dates";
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
import { findRuleMessage, RULE_KINDS } from "./messageRules";

const DEV_KINDS = ["summary", "welcome", ...RULE_KINDS, "reset"] as const;
type DevOverride = (typeof DEV_KINDS)[number];

export interface HeaderMessageState {
  message: HeaderMessage | null;
  summary: WeeklySummary | null;
  cardOpen: boolean;
  openCard: () => void;
  closeCard: () => void;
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

  const summary = useMemo(() => {
    if (!profile || !entries) return null;
    return buildWeeklySummary({
      metrics,
      entries,
      mainMetricId: (profile.dashboardCharts?.main ?? profile.dashboardCharts?.health)?.metric,
      profileKey: `${capitalizeGender(profile.gender)}/${capitalizeAthleteType(profile.athleteType)}`,
      today: todayMidnight(),
    });
  }, [profile, entries, metrics, overlayVersion]);

  const [message, setMessage] = useState<HeaderMessage | null>(null);
  const [cardOpen, setCardOpen] = useState(false);

  // Chosen once, after the data loads: choosing earlier would lock in the
  // welcome for the whole day.
  useEffect(() => {
    if (message !== null || !uid || !profile || !entries || !settingsReady) return;
    const today = toISO(todayMidnight());
    if (devOverride === "reset") clearHeaderMessage(uid);
    const saved = readChoice(uid);
    const previous = saved && saved.date !== today ? saved : null;
    const lastChosen = previous?.date ?? null;
    const previousKind = previous?.message.kind;
    const skip = previousKind === "summary" || previousKind === "welcome" ? undefined : previousKind;
    const rule = findRuleMessage({ metrics, entries, today: todayMidnight(), lastChosen, skip });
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
    setCardOpen(
      next.kind === "summary" &&
        summary !== null &&
        (devOverride === "summary" || !isSummaryClosed(uid, summary.weekStart)),
    );
  }, [message, uid, profile, entries, summary, metrics, devOverride, settingsReady]);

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
