// Sends a test reminder to the signed-in athlete's own devices, so testers
// on staging don't have to wait for 9am or 6pm. Called from the Daily
// Reminders section in staging builds only.
//
// It sends the same message as the scheduled function, but skips the claim
// and the reminder log, so it can be repeated. It only ever reaches the
// caller's own devices.
import { FieldValue } from "firebase-admin/firestore";
import { defineString } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { localParts, type ReminderProfile, type ReminderTime } from "./dueReminders";
import { buildReminderMessage } from "./reminderMessage";
import { db, sendToAthleteDevices, type SendResult } from "./sendDailyReminders";

// On only where testers need it: true in functions/.env.datagoat-staging,
// false in production's file.
const TEST_REMINDERS_ENABLED = defineString("TEST_REMINDERS_ENABLED", { default: "false" });

// The delays the app offers: now, or in 15 seconds so the tester can close
// the app first.
export const ALLOWED_DELAYS_SECONDS = [0, 15];

// At most one test reminder per athlete in this time.
export const MIN_INTERVAL_MS = 10_000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Claims this athlete's test slot in a transaction. False when the last test
// was less than MIN_INTERVAL_MS ago.
async function claimTestSlot(uid: string, nowMs: number): Promise<boolean> {
  const ref = db().doc(`users/${uid}/reminderTest/last`);
  return db().runTransaction(async (tx) => {
    const last = (await tx.get(ref)).data()?.at;
    if (typeof last?.toMillis === "function" && nowMs - last.toMillis() < MIN_INTERVAL_MS) {
      return false;
    }
    tx.set(ref, { at: FieldValue.serverTimestamp() });
    return true;
  });
}

export async function runTestReminder(
  uid: string | undefined,
  delaySeconds: unknown,
  enabled: string,
  sleep: (ms: number) => Promise<void> = wait,
): Promise<SendResult> {
  if (enabled !== "true") {
    throw new HttpsError("failed-precondition", "Test reminders are off on this project.");
  }
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to send a test reminder.");
  if (typeof delaySeconds !== "number" || !ALLOWED_DELAYS_SECONDS.includes(delaySeconds)) {
    throw new HttpsError("invalid-argument", "delaySeconds must be 0 or 15.");
  }
  if (!(await claimTestSlot(uid, Date.now()))) {
    throw new HttpsError("resource-exhausted", "Wait a few seconds between test reminders.");
  }

  if (delaySeconds > 0) await sleep(delaySeconds * 1000);

  // Give the message builder the same kind of context as a scheduled send.
  const profile = ((await db().doc(`users/${uid}/profile/main`).get()).data() ?? {}) as ReminderProfile;
  const saved = profile.reminders?.push?.times;
  const time: ReminderTime =
    Array.isArray(saved) && saved.includes("09:00") && !saved.includes("18:00") ? "09:00" : "18:00";
  const now = new Date();
  const localDate =
    localParts(now, profile.reminders?.timeZone)?.date ?? now.toISOString().slice(0, 10);

  const message = await buildReminderMessage({ uid, profile, time, localDate });
  const result = message ? await sendToAthleteDevices(uid, message) : { sent: 0, failed: 0, removed: 0 };
  logger.info("Test reminder sent.", { uid, delaySeconds, ...result });
  return result;
}

// The delay runs inside the call, so the timeout leaves room for it.
export const sendTestReminder = onCall({ timeoutSeconds: 60 }, (request) =>
  runTestReminder(
    request.auth?.uid,
    (request.data as { delaySeconds?: unknown } | undefined)?.delaySeconds,
    TEST_REMINDERS_ENABLED.value(),
  ),
);
