import type { UserProfile } from "../types/profile";

// The athlete's local date in their reminder time zone, as "YYYY-MM-DD".
// It names the day's reminder log doc (users/{uid}/reminderLog/{date}), so it
// must give the same answer as the server's localParts in
// functions/src/reminders/dueReminders.ts. The test checks that.

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

// Null when the time zone isn't one the browser knows.
export function reminderLocalDate(now: Date, timeZone: string | undefined): string | null {
  if (!timeZone) return null;
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = formatterFor(timeZone).formatToParts(now);
  } catch {
    // Intl throws a RangeError for an unknown time zone.
    return null;
  }
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// Local midnight on that calendar date, the form the due-today logic takes.
export function midnightOf(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// The reminder time zone when reminders go to this athlete: turned on, and
// setup finished. Otherwise undefined, and the app saves nothing for them.
export function activeReminderTimeZone(profile: UserProfile | null): string | undefined {
  return profile?.profileComplete === true &&
    profile.trackingSetupComplete === true &&
    profile.reminders?.push?.enabled === true
    ? profile.reminders.timeZone
    : undefined;
}
