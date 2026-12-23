// Calendar-anchored "due today" engine. Pure logic, no UI, no data layer:
// given a metric's schedule (and, for the reminder, an injected view of what's
// been logged), it decides which tracked metrics still need logging on a given
// day - the set behind the "Log <n> remaining metrics." message.
//
// Two ideas, kept separate:
//   1. Calendar-due (isScheduleDueOn / metricsDueOn): is `date` a scheduled day
//      for this cadence? Daily → every day; weekly → the anchor weekdays
//      (1×→Wed, 2×→Tue/Thu, 3×→Mon/Wed/Fri, ...). This ignores history and is
//      what the UI uses to indicate which fields are scheduled.
//   2. Remaining (remainingToLog): of the metrics scheduled today, which are
//      still unlogged. A scheduled day is done by an entry on it or on any day
//      since the previous scheduled day, so a Mon/Wed/Fri metric is done on
//      Wednesday with a Tuesday or Wednesday entry and a missed day never
//      carries forward. A weekly metric is also done once the 7 days ending
//      today hold a full week's entries, so logging ahead counts.
//
// Only `daily` and `weekly` drive the reminder. `monthly` / `yearly` /
// `irregular` are never counted as due today: infrequent metrics (e.g. a
// twice-a-year body measurement) shouldn't nag daily on calendar dates we'd
// have to invent for them.

import {
  normalizedCount,
  normalizedDays,
  resolveSchedule,
  type MetricSchedule,
} from "../types/metricSchedule";
import { DAY_NAMES } from "../utils/dates";

// The minimal metric shape the engine reads: an id and an optional schedule.
// Built-in MetricDefinitions and the user's custom-metric defs both satisfy it,
// so the engine works over built-in, addable, and custom metrics alike.
export interface ScheduledMetric {
  id: string;
  schedule?: MetricSchedule;
}

// Weekday numbers match Date.getDay(): 0 = Sunday … 6 = Saturday.
const MON = 1;
const TUE = 2;
const WED = 3;
const THU = 4;
const FRI = 5;
const SAT = 6;
const EVERY_DAY: ReadonlySet<number> = new Set([0, 1, 2, 3, 4, 5, 6]);

// Weekdays are listed Monday-first in schedule summaries.
const WEEK_STARTS_ON = MON;

// Which weekdays a `weekly` schedule of `count` entries defaults to, when the
// schedule doesn't name explicit days. Spread across the workweek: 1×→Wed
// (centered), 2×→Tue/Thu, 3×→Mon/Wed/Fri; 4-6 fill outward and 7+ collapses to
// every day. A count below 1 is treated as 1. Only recommends days - the user
// can override with an explicit `days` set on the schedule.
const WEEKLY_DUE_DAYS: Record<number, number[]> = {
  1: [WED],
  2: [TUE, THU],
  3: [MON, WED, FRI],
  4: [MON, TUE, THU, FRI],
  5: [MON, TUE, WED, THU, FRI],
  6: [MON, TUE, WED, THU, FRI, SAT],
};

export function weeklyDueDays(count: number): Set<number> {
  const c = Number.isFinite(count) ? Math.trunc(count) : 1;
  if (c >= 7) return new Set(EVERY_DAY);
  return new Set(WEEKLY_DUE_DAYS[c >= 1 ? c : 1]);
}

// The weekdays a weekly schedule is due on: its explicit `days` when set,
// otherwise the count-derived default.
function dueWeekdays(schedule: MetricSchedule): Set<number> {
  const days = normalizedDays(schedule.period, schedule.days);
  if (days) return new Set(days);
  return weeklyDueDays(normalizedCount("weekly", schedule.count) ?? 1);
}

// Is a metric with this (already-resolved) schedule scheduled on `date`?
// Calendar-only - does not consider what has been logged.
export function isScheduleDueOn(schedule: MetricSchedule, date: Date): boolean {
  switch (schedule.period) {
    case "daily":
      return true;
    case "weekly":
      return dueWeekdays(schedule).has(date.getDay());
    // monthly / yearly / irregular never drive the daily reminder.
    default:
      return false;
  }
}

// The tracked metrics scheduled on `date`, in input order. Each metric's
// effective schedule is resolved (its own schedule, else irregular) before the
// due check; callers with user overrides should pass metrics whose `schedule`
// already reflects the override.
export function metricsDueOn<T extends ScheduledMetric>(
  metrics: T[],
  date: Date,
): T[] {
  return metrics.filter((m) =>
    isScheduleDueOn(resolveSchedule(m.schedule), date),
  );
}

// The weekdays (0 = Sunday … 6 = Saturday, like Date.getDay()) on which at
// least one of the metrics is scheduled. The other weekdays are rest days.
// Due-ness depends only on the weekday, so one sample week covers every week.
export function weekdaysWithDue(metrics: ScheduledMetric[]): number[] {
  // January 3, 2027 is a Sunday.
  return [0, 1, 2, 3, 4, 5, 6].filter(
    (weekday) => metricsDueOn(metrics, new Date(2027, 0, 3 + weekday)).length > 0,
  );
}

// The metrics scheduled on `date` that are still unlogged (see above) - the
// set behind the "Log <n> remaining metrics." message (its length is n).
// `wasLogged(id, day)` keeps the engine pure; the caller supplies the real
// per-day logged state.
export function remainingToLog<T extends ScheduledMetric>(
  metrics: T[],
  date: Date,
  wasLogged: (metricId: string, day: Date) => boolean,
): T[] {
  return metricsDueOn(metrics, date).filter((m) => {
    const schedule = resolveSchedule(m.schedule);
    const loggedSince = (start: Date) => {
      let count = 0;
      for (let day = start; day <= date; day = addDays(day, 1)) {
        if (wasLogged(m.id, day)) count += 1;
      }
      return count;
    };
    if (loggedSince(slotStart(schedule, date)) > 0) return false;
    return !(
      schedule.period === "weekly" &&
      loggedSince(addDays(date, -6)) >= dueWeekdays(schedule).size
    );
  });
}

// The day after the previous scheduled day: `date` itself for daily, 6 days
// back for a once-a-week metric.
function slotStart(schedule: MetricSchedule, date: Date): Date {
  for (let k = 1; k < 7; k++) {
    if (isScheduleDueOn(schedule, addDays(date, -k))) return addDays(date, 1 - k);
  }
  return addDays(date, -6);
}

// Position of a weekday in the Monday-first display order.
function weekPos(weekday: number): number {
  return (weekday - WEEK_STARTS_ON + 7) % 7;
}

// Add whole days via the y/m/d constructor so results land on local midnight
// and are DST-safe (no 23/25-hour arithmetic drift).
function addDays(date: Date, n: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

// Human-readable read-only summary of which days a schedule is due, for display
// next to the schedule editor. "Every day" for daily (or a 7-day weekly), the
// weekday abbreviations Monday-first for weekly (e.g. "Mon, Wed, Fri"), and ""
// for periods without weekday anchoring (monthly / yearly / irregular).
export function formatDueDays(schedule: MetricSchedule): string {
  if (schedule.period === "daily") return "Every day";
  if (schedule.period !== "weekly") return "";
  const days = dueWeekdays(schedule);
  if (days.size >= 7) return "Every day";
  return [...days]
    .sort((a, b) => weekPos(a) - weekPos(b))
    .map((d) => DAY_NAMES[d])
    .join(", ");
}
