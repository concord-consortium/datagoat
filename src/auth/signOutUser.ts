// The one way to sign out. It removes this device's push registration first,
// while still signed in, because the Firestore rules only let the athlete
// delete their own device doc. A shared device then stops getting the
// signed-out athlete's reminders.
//
// The guard test noDirectSignOut.test.ts fails if any other file calls
// Firebase's signOut.
import { signOut } from "firebase/auth";
import { auth } from "../firebase";
import { readLocalDevice, unregisterThisDevice } from "../notifications/pushDevice";
import { logError } from "../utils/logError";

// Offline, the device doc delete waits for the server. The push cleanup gets
// this long, then the sign-out goes ahead without it. A device left behind
// is removed when a send reports it gone.
export const PUSH_CLEANUP_TIMEOUT_MS = 5_000;

function waitAtMost(work: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

export async function signOutUser(): Promise<void> {
  const uid = auth.currentUser?.uid;
  // No local record means this device never registered for push (always the
  // case on /codap), so there is nothing to remove.
  if (uid && readLocalDevice() !== null) {
    // unregisterThisDevice is written never to throw. The catch makes sure a
    // cleanup failure can never stop the sign-out.
    const cleanup = unregisterThisDevice(uid).catch((err) =>
      logError(err, { stage: "signOutUser.pushCleanup" }),
    );
    await waitAtMost(cleanup, PUSH_CLEANUP_TIMEOUT_MS);
  }
  await signOut(auth);
}
