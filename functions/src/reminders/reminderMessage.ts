// The daily reminder's text. The one real source of it: the test script
// (functions/scripts/send-test-reminder.mjs) imports it from the build, and
// public/push-sw.js keeps a fallback copy that must match REMINDER_BODY.
import type { ReminderProfile, ReminderTime } from "./dueReminders";

export const REMINDER_TITLE = "DataGOAT";
export const REMINDER_BODY =
  "Don't forget to fill out your daily metrics — consistency is the key to improvement!";
// Where a tap on the notification goes.
export const REMINDER_LINK = "/log";

// Sent as the push's data. The service worker shows it.
export interface ReminderMessage {
  title: string;
  body: string;
  link: string;
}

export interface ReminderContext {
  uid: string;
  profile: ReminderProfile;
  time: ReminderTime;
  localDate: string;
}

// The reminder for one athlete at one time, or null for "don't send".
//
// This version sends the same line to everyone and never returns null. It
// takes the athlete and is async so a later version can read what the
// athlete has left to log and skip the reminder when nothing is left,
// without changing its caller.
export async function buildReminderMessage(
  _context: ReminderContext,
): Promise<ReminderMessage | null> {
  return { title: REMINDER_TITLE, body: REMINDER_BODY, link: REMINDER_LINK };
}
