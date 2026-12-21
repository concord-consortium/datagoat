// Tells the daily reminder function when the athlete has logged everything
// due today, so it doesn't remind them. Saves `allLogged` on today's reminder
// log doc (users/{uid}/reminderLog/{date}), the doc the function already
// reads when it claims a reminder.
//
// "Everything due today" uses the Dashboard's own logic, so the reminder and
// the Dashboard's "Log N remaining metrics" always agree. The day is the
// athlete's date in their reminder time zone, so the app and the function
// name the same doc.
//
// A missing or false marker means the reminder goes out. So this writes
// `true` only when every list it needs has loaded, and a failed write only
// means one reminder the athlete didn't need.
import { useEffect, useMemo, useRef } from "react";
import { doc, setDoc } from "firebase/firestore";
import { metricRendersRow, useTrackedMetrics } from "../components/logs/useTrackedMetrics";
import { useAuth } from "../contexts/AuthContext";
import { useCustomMetrics } from "../contexts/CustomMetricsContext";
import { useData } from "../contexts/DataContext";
import { useMetricOverrides } from "../contexts/MetricOverridesContext";
import { useUser } from "../contexts/UserContext";
import { db } from "../firebase";
import { metricsDueOn, remainingToLog } from "../metrics/dueToday";
import { buildWasLogged } from "../utils/healthCompleteness";
import { logError } from "../utils/logError";
import { activeReminderTimeZone, midnightOf, reminderLocalDate } from "./reminderDate";

export function useReportDayComplete(): void {
  const { user } = useAuth();
  const { loadState } = useUser();
  const { loading: customsLoading } = useCustomMetrics();
  const { loading: overridesLoading } = useMetricOverrides();
  const { health, performance, competition } = useData();
  const allTracked = useTrackedMetrics();
  const tracked = useMemo(() => allTracked.filter(metricRendersRow), [allTracked]);

  // The value last written for each "uid/date", so each change is written
  // once, not on every render.
  const written = useRef(new Map<string, boolean>());

  const uid = user?.uid ?? null;
  const profile = loadState.status === "loaded" ? loadState.profile : null;
  const timeZone = activeReminderTimeZone(profile);
  const loaded =
    !customsLoading &&
    !overridesLoading &&
    health.status === "loaded" &&
    performance.status === "loaded" &&
    competition.status === "loaded";

  useEffect(() => {
    if (uid === null || timeZone === undefined || !loaded) return;
    const date = reminderLocalDate(new Date(), timeZone);
    if (date === null) return;

    const day = midnightOf(date);
    const wasLogged = buildWasLogged(tracked, {
      healthEntries: health.status === "loaded" ? health.entries : [],
      performanceEntries: performance.status === "loaded" ? performance.entries : [],
      competitionEntries: competition.status === "loaded" ? competition.entries : [],
    });
    // A day with nothing due isn't "all logged". Rest days are skipped
    // through `reminders.dueWeekdays` instead (useReportDueWeekdays).
    const allLogged =
      metricsDueOn(tracked, day).length > 0 && remainingToLog(tracked, day, wasLogged).length === 0;

    const key = `${uid}/${date}`;
    if (written.current.get(key) === allLogged) return;
    written.current.set(key, allLogged);
    // Merge, so the function's claims and results on the same doc stay.
    // Not awaited: offline, the promise waits for the server.
    setDoc(doc(db, "users", uid, "reminderLog", date), { allLogged }, { merge: true }).catch(
      (err) => {
        // Let the next change try again.
        if (written.current.get(key) === allLogged) written.current.delete(key);
        logError(err, { stage: "reminders.reportDayComplete" });
      },
    );
  }, [uid, timeZone, loaded, tracked, health, performance, competition]);
}
