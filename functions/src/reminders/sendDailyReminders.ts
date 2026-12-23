// Sends the daily push reminders. Runs every 15 minutes; dueReminders.ts
// decides who is due in each run.
//
// Data used, all under users/{uid}:
// - profile/main: the athlete's reminder settings (`reminders`).
// - pushDevices/{fid}: one doc per device that gets reminders.
// - reminderLog/{local date}: which times were claimed and sent that day.
import { getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { defineString } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { dueTimes, type ReminderProfile, type ReminderTime } from "./dueReminders";
import { buildReminderMessage, type ReminderMessage } from "./reminderMessage";

// Kill switch: set REMINDERS_ENABLED=false in functions/.env.datagoat-<project>
// (or the Firebase console) and deploy the functions to stop all reminders
// without a code change. Per project. Read at cold start.
const REMINDERS_ENABLED = defineString("REMINDERS_ENABLED", { default: "true" });

// Athletes handled at the same time in one run.
const PARALLEL_ATHLETES = 10;

// The most devices one athlete's reminder goes to: the ones seen most
// recently. A real athlete has one to three. The limit keeps one account
// from adding unbounded reads and sends to a run, since athletes can write
// any number of device docs under their own user doc.
export const MAX_DEVICES_PER_ATHLETE = 5;

// FCM's limit on FIDs in one multicast send.
const MAX_FIDS_PER_SEND = 500;

// The Admin SDK's error code for a device FCM no longer knows. Only this one
// can remove a device doc: other failures may be temporary.
export const FID_GONE = "messaging/installation-id-not-registered";

// FCM's error text, without any device ID in it, for the logs.
function scrubbed(text: string, fids: string[]): string {
  return fids.reduce((out, fid) => out.split(fid).join("<fid>"), text);
}

// A device that was off doesn't get a stale reminder later. Seconds.
const TTL_SECONDS = 6 * 60 * 60;

// Starts the default Admin app on first use. Checked by name: in a callable
// function, the Functions library has already started its own named app to
// check the caller's sign-in, so "no apps yet" can't be the test.
export function db(): Firestore {
  if (!getApps().some((app) => app.name === "[DEFAULT]")) initializeApp();
  return getFirestore();
}

const logRef = (uid: string, localDate: string) =>
  db().doc(`users/${uid}/reminderLog/${localDate}`);

// Claims one reminder (athlete, local date, time) for this run, in a
// transaction. Returns null when another run already claimed it, so two
// overlapping runs can't both send. Otherwise returns whether the app
// reported the day as fully logged (`allLogged`, saved by the app on the
// same doc).
//
// The claim is written before sending, and never taken back. If anything
// fails after the claim, the athlete misses that one reminder. That is on
// purpose: a missed reminder is better than a double one.
export async function claimReminder(
  uid: string,
  localDate: string,
  time: ReminderTime,
): Promise<{ allLogged: boolean } | null> {
  const ref = logRef(uid, localDate);
  return db().runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data();
    if (data?.claimed?.[time] !== undefined) return null;
    tx.set(ref, { claimed: { [time]: FieldValue.serverTimestamp() } }, { merge: true });
    return { allLogged: data?.allLogged === true };
  });
}

export interface SendResult {
  sent: number;
  failed: number;
  removed: number;
}

// Sends the message to every device. Removes the docs of devices FCM reports
// gone, and sets lastDeliveredAt on the ones that got it.
async function sendToDevices(
  uid: string,
  fids: string[],
  message: ReminderMessage,
): Promise<SendResult> {
  const result: SendResult = { sent: 0, failed: 0, removed: 0 };
  const delivered: string[] = [];
  const gone: string[] = [];

  for (let i = 0; i < fids.length; i += MAX_FIDS_PER_SEND) {
    const batch = fids.slice(i, i + MAX_FIDS_PER_SEND);
    const response = await getMessaging().sendEachForMulticast({
      fids: batch,
      // Data only, no notification block: public/push-sw.js shows it.
      data: { ...message },
      webpush: { headers: { Urgency: "normal", TTL: String(TTL_SECONDS) } },
    });
    response.responses.forEach((r, j) => {
      if (r.success) {
        delivered.push(batch[j]);
        return;
      }
      if (r.error?.code === FID_GONE) gone.push(batch[j]);
      // The SDK keeps FCM's own answer on the error.
      const http = (r.error as { httpResponse?: { status?: number; data?: unknown } } | undefined)
        ?.httpResponse;
      logger.warn("A reminder send to one device failed.", {
        uid,
        code: r.error?.code ?? "unknown",
        fcmMessage: scrubbed(String(r.error?.message ?? ""), batch),
        httpStatus: http?.status ?? null,
        fcmResponse: scrubbed(JSON.stringify(http?.data ?? null), batch),
      });
    });
    result.sent += response.successCount;
    result.failed += response.failureCount;
  }

  const devices = db().collection(`users/${uid}/pushDevices`);
  await Promise.all([
    // Best effort, like the update below: the reminder was already sent, so
    // a failed delete mustn't make the send count as failed. The next send
    // reports the device gone again and tries the delete again.
    ...gone.map((fid) =>
      devices
        .doc(fid)
        .delete()
        .then(
          () => {
            result.removed += 1;
          },
          (err) => logger.warn("Couldn't remove a gone device.", { uid, error: String(err) }),
        ),
    ),
    // update(), not set(): if the device signed out meanwhile and its doc is
    // gone, this fails instead of writing the doc back.
    ...delivered.map((fid) =>
      devices
        .doc(fid)
        .update({ lastDeliveredAt: FieldValue.serverTimestamp() })
        .catch(() => undefined),
    ),
  ]);
  return result;
}

// Sends the message to all of an athlete's devices. Also used by the test
// reminder (sendTestReminder.ts).
export async function sendToAthleteDevices(
  uid: string,
  message: ReminderMessage,
): Promise<SendResult> {
  const snap = await db()
    .collection(`users/${uid}/pushDevices`)
    .orderBy("lastSeenAt", "desc")
    .limit(MAX_DEVICES_PER_ATHLETE)
    .get();
  const fids = snap.docs.map((d) => d.id);
  return fids.length > 0 ? sendToDevices(uid, fids, message) : { sent: 0, failed: 0, removed: 0 };
}

export type RemindOutcome =
  | { status: "already-claimed" }
  | { status: "skipped" }
  | ({ status: "sent" } & SendResult);

// One athlete, one reminder time. The only step that changes per message is
// buildReminderMessage; the rest stays as it is.
export async function remindAthlete(
  uid: string,
  profile: ReminderProfile,
  time: ReminderTime,
  localDate: string,
): Promise<RemindOutcome> {
  // 1. Claim it. Another run already has it when this is null.
  const claim = await claimReminder(uid, localDate, time);
  if (claim === null) return { status: "already-claimed" };

  // 2. Build the message. The claim stays when the answer is "don't send",
  //    so that day isn't checked again for the rest of the window.
  const message = await buildReminderMessage({
    uid,
    profile,
    time,
    localDate,
    allLogged: claim.allLogged,
  });
  if (message === null) {
    await logRef(uid, localDate).set({ result: { [time]: { skipped: true } } }, { merge: true });
    return { status: "skipped" };
  }

  // 3. Send to every device. An athlete with no devices still gets a claim
  //    and a result.
  const result = await sendToAthleteDevices(uid, message);
  await logRef(uid, localDate).set(
    { result: { [time]: { sent: result.sent, failed: result.failed } } },
    { merge: true },
  );
  return { status: "sent", ...result };
}

export interface RunSummary {
  checked: number;
  badTimeZone: number;
  // Athletes with a time due but nothing to log on this weekday.
  restDay: number;
  due: number;
  claimed: number;
  // Claimed but not sent, because the athlete had nothing left to log.
  skipped: number;
  sent: number;
  failed: number;
  removed: number;
  errors: number;
}

// Runs `work` on each item, with at most `limit` running at once.
async function forEachLimited<T>(items: T[], limit: number, work: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await work(item);
    }
  });
  await Promise.all(workers);
}

// One run: finds every athlete with reminders on and sends what is due.
export async function runDailyReminders(now: Date, enabled: string): Promise<RunSummary | null> {
  if (enabled !== "true") {
    logger.info("Daily reminders are off (REMINDERS_ENABLED isn't true).");
    return null;
  }

  const summary: RunSummary = {
    checked: 0,
    badTimeZone: 0,
    restDay: 0,
    due: 0,
    claimed: 0,
    skipped: 0,
    sent: 0,
    failed: 0,
    removed: 0,
    errors: 0,
  };

  const snap = await db()
    .collectionGroup("profile")
    .where("reminders.push.enabled", "==", true)
    .get();
  // Only users/{uid}/profile/main is an athlete's profile. Check the whole
  // path: the rules let athletes write any doc under their own user doc, so
  // a doc at users/{own}/users/{other}/profile/main must not count as
  // {other}'s profile.
  const athletes = snap.docs.flatMap((d) => {
    const [root, uid, collection, id, ...rest] = d.ref.path.split("/");
    if (root !== "users" || collection !== "profile" || id !== "main" || rest.length > 0) return [];
    return [{ uid, profile: d.data() as ReminderProfile }];
  });

  await forEachLimited(athletes, PARALLEL_ATHLETES, async ({ uid, profile }) => {
    summary.checked += 1;
    const due = dueTimes(profile, now);
    if (due === null) {
      summary.badTimeZone += 1;
      logger.warn("Skipped an athlete with a bad reminder time zone.", { uid });
      return;
    }
    if (due.restDay) summary.restDay += 1;
    for (const time of due.times) {
      summary.due += 1;
      try {
        const outcome = await remindAthlete(uid, profile, time, due.localDate);
        if (outcome.status === "already-claimed") continue;
        summary.claimed += 1;
        if (outcome.status === "skipped") summary.skipped += 1;
        if (outcome.status === "sent") {
          summary.sent += outcome.sent;
          summary.failed += outcome.failed;
          summary.removed += outcome.removed;
        }
      } catch (err) {
        // Not retried: the claim (if made) stays, so this is one missed
        // reminder. Other athletes still get theirs.
        summary.errors += 1;
        logger.error("A daily reminder failed.", { uid, time, error: String(err) });
      }
    }
  });

  logger.info("Daily reminders run.", summary);
  return summary;
}

// At :00, :15, :30 and :45 of every hour, in UTC. No retries: a run that fails is not run again,
// because a missed reminder is better than a double one. A new run can still
// start while the last one is going, which the claim handles.
//
// One run handles every athlete in a time zone who picked the same time,
// so a run can be large. A run that times out isn't run again, and the
// next run covers a different 15 minutes, so the athletes it didn't reach
// get no reminder. So the time limit is 9 minutes, not the default 1.
export const sendDailyReminders = onSchedule(
  { schedule: "*/15 * * * *", timeZone: "UTC", retryCount: 0, timeoutSeconds: 540 },
  async (event) => {
    // The time the run was meant to start, so a run that starts late still
    // handles its own 15 minutes.
    const now = event.scheduleTime ? new Date(event.scheduleTime) : new Date();
    await runDailyReminders(now, REMINDERS_ENABLED.value());
  },
);
