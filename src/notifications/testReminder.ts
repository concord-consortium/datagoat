// The staging-only "send me a test reminder" action. It calls the
// sendTestReminder Cloud Function, which sends the real reminder to the
// signed-in athlete's own devices. Production builds never show it, and
// production's function refuses it.
//
// It calls the function with a plain request, not Firebase's Functions
// client. That client calls Messaging's getToken() on every call when
// notifications are allowed, and getToken() replaces the browser's push
// subscription, which unregisters this device's reminders.
import { auth } from "../firebase";

export const TEST_REMINDERS_IN_THIS_BUILD = import.meta.env.MODE === "staging";

export type TestReminderDelay = 0 | 15;

export type TestReminderResult = "sent" | "too-soon" | "failed";

const PROJECT_ID = import.meta.env.VITE_FIREBASE_PROJECT_ID;

// The function's address. Functions deploy to us-central1 by default.
function functionUrl(): string {
  return import.meta.env.VITE_USE_EMULATORS === "true"
    ? `http://127.0.0.1:5001/${PROJECT_ID}/us-central1/sendTestReminder`
    : `https://us-central1-${PROJECT_ID}.cloudfunctions.net/sendTestReminder`;
}

// Longer than the 15-second delay plus the send.
const TIMEOUT_MS = 70_000;

// Resolves once the reminder is sent (after the delay). Uses Firebase's
// callable request format: { data } in, { result } or { error } out.
export async function sendTestReminder(delaySeconds: TestReminderDelay): Promise<TestReminderResult> {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return "failed";
    const response = await fetch(functionUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ data: { delaySeconds } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return "sent";
    const body = (await response.json().catch(() => null)) as { error?: { status?: string } } | null;
    return body?.error?.status === "RESOURCE_EXHAUSTED" ? "too-soon" : "failed";
  } catch {
    return "failed";
  }
}
