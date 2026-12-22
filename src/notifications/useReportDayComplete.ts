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
// `true` only when every list it needs has loaded, writes `false` when a
// list failed to load, and a failed write only means one reminder the
// athlete didn't need.
import { useEffect, useMemo, useRef, useState } from "react";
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

// How often the open app checks the date. The date changes at most a minute
// after midnight in the reminder time zone, long before the first reminder.
const DATE_CHECK_MS = 60_000;

// The athlete's date in their reminder time zone. It stays current when the
// app stays open across midnight, or comes back from the background the next
// day with no data change that would run the effect again.
function useReminderDate(timeZone: string | undefined): string | null {
  const [date, setDate] = useState(() => reminderLocalDate(new Date(), timeZone));
  useEffect(() => {
    const check = () => setDate(reminderLocalDate(new Date(), timeZone));
    check();
    // Timers are slowed in a background tab, so a return to the page checks too.
    const timer = window.setInterval(check, DATE_CHECK_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [timeZone]);
  return date;
}

export function useReportDayComplete(): void {
  const { user } = useAuth();
  const { loadState } = useUser();
  const { loading: customsLoading, failed: customsFailed } = useCustomMetrics();
  const { loading: overridesLoading, failed: overridesFailed } = useMetricOverrides();
  const { health, performance, competition } = useData();
  const allTracked = useTrackedMetrics();
  const tracked = useMemo(() => allTracked.filter(metricRendersRow), [allTracked]);

  // The value last written for each "uid/date", so each change is written
  // once, not on every render.
  const written = useRef(new Map<string, boolean>());

  const uid = user?.uid ?? null;
  const profile = loadState.status === "loaded" ? loadState.profile : null;
  const timeZone = activeReminderTimeZone(profile);
  const date = useReminderDate(timeZone);
  // After a failed read of the metric definitions or schedules, some due
  // metric may be missing, so "all logged" could be wrong. Save false then,
  // so a true saved earlier today doesn't stop a reminder the athlete needs.
  const schedulesFailed = customsFailed || overridesFailed;
  const loaded =
    !customsLoading &&
    !overridesLoading &&
    health.status === "loaded" &&
    performance.status === "loaded" &&
    competition.status === "loaded";

  useEffect(() => {
    if (uid === null || timeZone === undefined || date === null) return;
    if (!schedulesFailed && !loaded) return;

    const isAllLogged = () => {
      const day = midnightOf(date);
      const wasLogged = buildWasLogged(tracked, {
        healthEntries: health.status === "loaded" ? health.entries : [],
        performanceEntries: performance.status === "loaded" ? performance.entries : [],
        competitionEntries: competition.status === "loaded" ? competition.entries : [],
      });
      // A day with nothing due isn't "all logged". Rest days are skipped
      // through `reminders.dueWeekdays` instead (useReportDueWeekdays).
      return (
        metricsDueOn(tracked, day).length > 0 &&
        remainingToLog(tracked, day, wasLogged).length === 0
      );
    };
    const allLogged = !schedulesFailed && isAllLogged();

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
  }, [uid, timeZone, date, schedulesFailed, loaded, tracked, health, performance, competition]);
}
