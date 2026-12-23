// The daily reminder's text. The one real source of it: the test script
// (functions/scripts/send-test-reminder.mjs) imports it from the build, and
// public/push-sw.js keeps a fallback copy that src/notifications/push-sw.test.ts
// checks against it.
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
  // True when the app reported that the athlete has logged everything due
  // on localDate (`allLogged` on that day's reminder log).
  allLogged: boolean;
}

// The reminder for one athlete at one time, or null for "don't send".
//
// Sends the same line to everyone who still has something to log. It is
// async so a later version can read what the athlete has left to log and
// name it, without changing its caller.
export async function buildReminderMessage(
  context: ReminderContext,
): Promise<ReminderMessage | null> {
  if (context.allLogged) return null;
  return { title: REMINDER_TITLE, body: REMINDER_BODY, link: REMINDER_LINK };
}
