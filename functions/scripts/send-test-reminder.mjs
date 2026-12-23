// Sends one daily reminder now to every device of one athlete, for device
// testing without waiting for 9am or 6pm. It does not use or write the
// reminderLog claim, so it can be run again and again.
//
// It authenticates with Application Default Credentials, like
// metrics-export.mjs:
//   gcloud auth application-default login
//
// The message comes from the built functions code, so build them first:
//   npm --prefix functions run build
//
// Usage (from repo root):
//   node functions/scripts/send-test-reminder.mjs <uid> -P staging
//   node functions/scripts/send-test-reminder.mjs <uid> -P production
//
// -P is required, so a test never goes to production by accident. It takes an
// alias from .firebaserc or a project id.
//
// The script prints one line per device. It doesn't delete device docs that
// FCM reports as gone; it only marks them.

import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";

const PROJECT_ALIASES = {
  staging: "datagoat-staging",
  production: "datagoat-b07dd",
};

// The same message and "device gone" code as the scheduled function, from
// its build output.
let reminderMessage;
let sendDailyReminders;
try {
  reminderMessage = await import("../lib/reminders/reminderMessage.js");
  sendDailyReminders = await import("../lib/reminders/sendDailyReminders.js");
} catch (err) {
  if (err?.code !== "ERR_MODULE_NOT_FOUND") throw err;
  console.error("The functions aren't built. Run: npm --prefix functions run build");
  process.exit(2);
}
const MESSAGE = {
  title: reminderMessage.REMINDER_TITLE,
  body: reminderMessage.REMINDER_BODY,
  link: reminderMessage.REMINDER_LINK,
};
const { FID_GONE } = sendDailyReminders;

function parseArgs(argv) {
  let uid;
  let project;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "-P" || argv[i] === "--project") {
      project = argv[++i];
    } else if (!uid) {
      uid = argv[i];
    }
  }
  if (!uid || !project) {
    console.error("Usage: node functions/scripts/send-test-reminder.mjs <uid> -P <staging|production>");
    process.exit(2);
  }
  return { uid, projectId: PROJECT_ALIASES[project] ?? project };
}

// Enough of the FID to tell devices apart, without printing it in full.
const shortFid = (fid) => `${fid.slice(0, 6)}...`;

const { uid, projectId } = parseArgs(process.argv.slice(2));
initializeApp({ credential: applicationDefault(), projectId });

const snap = await getFirestore().collection(`users/${uid}/pushDevices`).get();
const devices = snap.docs.map((d) => ({ fid: d.id, userAgent: d.get("userAgent") ?? "" }));
console.log(`Project ${projectId}, athlete ${uid}: ${devices.length} device(s).`);
if (devices.length === 0) process.exit(0);

const response = await getMessaging().sendEachForMulticast({
  fids: devices.map((d) => d.fid),
  // Data only, no notification block: public/push-sw.js decides how it looks.
  data: MESSAGE,
  webpush: {
    headers: {
      Urgency: "normal",
      // Seconds. A device that was off doesn't get a stale reminder later.
      TTL: String(6 * 60 * 60),
    },
  },
});

response.responses.forEach((result, i) => {
  const { fid, userAgent } = devices[i];
  const label = `${shortFid(fid)} ${userAgent.slice(0, 60)}`;
  if (result.success) {
    console.log(`  sent    ${label}`);
  } else {
    const code = result.error?.code ?? "unknown";
    const gone = code === FID_GONE ? " (device is gone; the scheduled function would remove it)" : "";
    console.log(`  failed  ${label}: ${code}${gone}`);
  }
});
console.log(`Sent ${response.successCount}, failed ${response.failureCount}.`);
