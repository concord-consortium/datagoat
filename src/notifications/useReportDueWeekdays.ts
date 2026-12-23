// Saves the weekdays with something due (`reminders.dueWeekdays` on the
// profile), so the daily reminder function skips the athlete's rest days.
// It uses the same due-today rule as the Dashboard. The list depends only on
// the tracked metrics and their schedules, which change only in the app, so
// it stays up to date while the app isn't open.
import { useEffect, useMemo, useRef } from "react";
import { doc, setDoc } from "firebase/firestore";
import { metricRendersRow, useTrackedMetrics } from "../components/logs/useTrackedMetrics";
import { useAuth } from "../contexts/AuthContext";
import { useCustomMetrics } from "../contexts/CustomMetricsContext";
import { useMetricOverrides } from "../contexts/MetricOverridesContext";
import { useUser } from "../contexts/UserContext";
import { db } from "../firebase";
import { weekdaysWithDue } from "../metrics/dueToday";
import { logError } from "../utils/logError";
import { activeReminderTimeZone } from "./reminderDate";

function sameList(a: number[] | undefined, b: number[]): boolean {
  return a !== undefined && a.length === b.length && a.every((day, i) => day === b[i]);
}

export function useReportDueWeekdays(): void {
  const { user } = useAuth();
  const { loadState } = useUser();
  const { loading: customsLoading, failed: customsFailed } = useCustomMetrics();
  const { loading: overridesLoading, failed: overridesFailed } = useMetricOverrides();
  const allTracked = useTrackedMetrics();
  const dueWeekdays = useMemo(
    () => weekdaysWithDue(allTracked.filter(metricRendersRow)),
    [allTracked],
  );

  // The last "uid:list" tried. A failed write rolls the profile back, which
  // would run this again with the same list; skipping a repeat of the last
  // try stops that loop. Only the last one: a schedule that changes and then
  // changes back must be saved again.
  const lastTried = useRef<string | null>(null);

  const uid = user?.uid ?? null;
  const profile = loadState.status === "loaded" ? loadState.profile : null;
  const active = activeReminderTimeZone(profile) !== undefined;
  const saved = profile?.reminders?.dueWeekdays;
  // After a failed read the schedules may be missing some metrics, so the
  // list could be wrong. Save nothing then: the saved list stays.
  const loaded = !customsLoading && !overridesLoading && !customsFailed && !overridesFailed;

  useEffect(() => {
    if (uid === null || !active || !loaded) return;
    const key = `${uid}:${dueWeekdays.join(",")}`;
    if (sameList(saved, dueWeekdays)) {
      // Saved by another tab or device: forget the last try, so a change
      // back to it is saved again. Not when it's this hook's own write,
      // which shows in the profile at once and can still be rolled back.
      if (lastTried.current !== key) lastTried.current = null;
      return;
    }
    if (lastTried.current === key) return;
    lastTried.current = key;
    // Only this field, merged. updateProfile would also need the time zone,
    // and could overwrite a time zone update made at the same app start.
    // Not awaited: offline, the promise waits for the server.
    setDoc(
      doc(db, "users", uid, "profile", "main"),
      { reminders: { dueWeekdays } },
      { merge: true },
    ).catch((err) => logError(err, { stage: "reminders.reportDueWeekdays" }));
  }, [uid, active, loaded, saved, dueWeekdays]);
}
