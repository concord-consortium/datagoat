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
  const { loading: customsLoading } = useCustomMetrics();
  const { loading: overridesLoading } = useMetricOverrides();
  const allTracked = useTrackedMetrics();
  const dueWeekdays = useMemo(
    () => weekdaysWithDue(allTracked.filter(metricRendersRow)),
    [allTracked],
  );

  // Each "uid:list" tried in this app start. A failed write rolls the
  // profile back, which would run this again; trying each list once stops
  // that from repeating.
  const tried = useRef(new Set<string>());

  const uid = user?.uid ?? null;
  const profile = loadState.status === "loaded" ? loadState.profile : null;
  const active = activeReminderTimeZone(profile) !== undefined;
  const saved = profile?.reminders?.dueWeekdays;
  const loaded = !customsLoading && !overridesLoading;

  useEffect(() => {
    if (uid === null || !active || !loaded || sameList(saved, dueWeekdays)) return;
    const key = `${uid}:${dueWeekdays.join(",")}`;
    if (tried.current.has(key)) return;
    tried.current.add(key);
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
