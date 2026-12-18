import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useUser } from "../contexts/UserContext";
import { useData } from "../contexts/DataContext";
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

  const raw = import.meta.env.DEV ? searchParams.get("headerMessage") : null;
  const devOverride = raw === "summary" || raw === "welcome" || raw === "reset" ? raw : null;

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

  const summary = useMemo(() => {
    if (!profile || !entries) return null;
    return buildWeeklySummary({
      metrics: allTracked.filter(metricRendersRow),
      entries,
      mainMetricId: (profile.dashboardCharts?.main ?? profile.dashboardCharts?.health)?.metric,
      profileKey: `${capitalizeGender(profile.gender)}/${capitalizeAthleteType(profile.athleteType)}`,
      today: todayMidnight(),
    });
  }, [profile, entries, allTracked, overlayVersion]);

  const [message, setMessage] = useState<HeaderMessage | null>(null);
  const [cardOpen, setCardOpen] = useState(false);

  // Chosen once, after the data loads: choosing earlier would lock in the
  // welcome for the whole day.
  useEffect(() => {
    if (message !== null || !uid || !profile || !entries) return;
    const hasSummary = summary !== null;
    let next: HeaderMessage;
    if (devOverride === "summary" || devOverride === "welcome") {
      next = chooseHeaderMessage({ hasSummary: devOverride === "summary" && hasSummary });
    } else {
      if (devOverride === "reset") clearHeaderMessage(uid);
      const today = toISO(todayMidnight());
      const saved = readChoice(uid);
      next =
        saved?.date === today && (saved.message.kind !== "summary" || hasSummary)
          ? saved.message
          : chooseHeaderMessage({ hasSummary });
      saveChoice(uid, { date: today, message: next });
    }
    setMessage(next);
    setCardOpen(
      next.kind === "summary" &&
        summary !== null &&
        (devOverride === "summary" || !isSummaryClosed(uid, summary.weekStart)),
    );
  }, [message, uid, profile, entries, summary, devOverride]);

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
