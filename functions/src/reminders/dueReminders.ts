// Decides which daily reminders are due for an athlete right now. Pure logic,
// apart from the scheduled trigger, so it can be tested with fixed clocks.
//
// The trigger runs every 15 minutes. A reminder time is due when the
// athlete's local time is in [time, time + 15 min), so each time is due in
// exactly one run per day, also in half-hour and 45-minute time zones.

export type ReminderTime = "09:00" | "18:00";

const REMINDER_TIMES: readonly ReminderTime[] = ["09:00", "18:00"];

export const WINDOW_MINUTES = 15;

// The profile fields this logic reads. Firestore data isn't checked by
// TypeScript, so every field is treated as unknown until checked here.
export interface ReminderProfile {
  profileComplete?: unknown;
  trackingSetupComplete?: unknown;
  reminders?: {
    timeZone?: unknown;
    push?: { enabled?: unknown; times?: unknown };
    // Weekdays with something due (0 = Sunday). The app saves it.
    dueWeekdays?: unknown;
  };
}

export interface LocalParts {
  // The local calendar date, "YYYY-MM-DD".
  date: string;
  // Minutes since local midnight, 0 to 1439.
  minutes: number;
  // The local weekday, 0 = Sunday … 6 = Saturday, like Date.getDay().
  weekday: number;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// One formatter per time zone, reused across athletes and runs.
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

// The local date and time of day at `now` in `timeZone`. Null when the time
// zone isn't one the runtime knows.
export function localParts(now: Date, timeZone: unknown): LocalParts | null {
  if (typeof timeZone !== "string" || timeZone === "") return null;
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = formatterFor(timeZone).formatToParts(now);
  } catch {
    // Intl throws a RangeError for an unknown time zone.
    return null;
  }
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
    weekday: WEEKDAYS.indexOf(get("weekday")),
  };
}

function minutesOf(time: ReminderTime): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

export interface DueResult {
  // The athlete's local date, which names the day's reminder log.
  localDate: string;
  // The reminder times due in this run. Often empty.
  times: ReminderTime[];
  // True when a time would be due, but nothing is due on this weekday.
  restDay: boolean;
}

// True when the app's `dueWeekdays` list leaves out this weekday, so nothing
// is due. With no list saved, no day is a rest day.
export function isRestDay(profile: ReminderProfile, weekday: number): boolean {
  const dueWeekdays = profile.reminders?.dueWeekdays;
  return Array.isArray(dueWeekdays) && !dueWeekdays.includes(weekday);
}

// The athlete's reminder times that are due at `now`. Null when the saved
// time zone is bad, so the caller can log it. Nothing is due until the
// athlete has finished setup: before that there is nothing to log, and the
// reminder's link would be redirected. Nothing is due on a rest day: a
// weekday missing from the app's `dueWeekdays`. With no list saved, every
// day counts.
//
// This doesn't look at what was already sent. The trigger claims each send
// in a transaction, which also stops two overlapping runs from both sending.
export function dueTimes(profile: ReminderProfile, now: Date): DueResult | null {
  const local = localParts(now, profile.reminders?.timeZone);
  if (local === null) return null;

  const push = profile.reminders?.push;
  const ready =
    profile.profileComplete === true &&
    profile.trackingSetupComplete === true &&
    push?.enabled === true &&
    Array.isArray(push.times);
  if (!ready) return { localDate: local.date, times: [], restDay: false };

  const saved = push.times as unknown[];
  const times = REMINDER_TIMES.filter((time) => {
    if (!saved.includes(time)) return false;
    const start = minutesOf(time);
    return local.minutes >= start && local.minutes < start + WINDOW_MINUTES;
  });
  if (times.length > 0 && isRestDay(profile, local.weekday)) {
    return { localDate: local.date, times: [], restDay: true };
  }
  return { localDate: local.date, times, restDay: false };
}
