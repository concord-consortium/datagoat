// Registers this device for push reminders with Firebase Cloud Messaging and
// keeps its record under /users/{uid}/pushDevices/{fid}. A device is known by
// its Firebase Installation ID (FID). The scheduled reminders function sends
// to every FID under the athlete.
//
// This device's state is also saved in the browser, so the app can tell
// "reminders are on for this device" apart from "on for another device".
import { deleteDoc, doc, getDocFromServer, serverTimestamp, setDoc } from "firebase/firestore";
import {
  onRegistered,
  register,
  unregister,
  type Messaging,
  type Unsubscribe,
} from "firebase/messaging";
import { db, deleteThisInstallation, getMessagingLazy, VAPID_KEY } from "../firebase";
import { logError } from "../utils/logError";

const LOCAL_KEY = "datagoat:pushDevice";

// Upload an unchanged FID at most this often. Each upload also tells the
// server the device was seen, and puts back a doc that was removed.
export const UPLOAD_INTERVAL_MS = 24 * 60 * 60 * 1000;

// register() waits for the service worker, which never becomes ready when
// none is registered (for example in `npm run dev`). Give up after this.
export const REGISTER_TIMEOUT_MS = 30_000;

export interface LocalPushDevice {
  uid: string;
  fid: string;
  // When this device last wrote its doc, in ms since the epoch.
  lastUploadAt: number;
}

// Browser storage can be missing or throw (for example in private
// browsing), so every access is wrapped. Without it, the device still
// registers, but uploads its FID on every app start.
export function readLocalDevice(): LocalPushDevice | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw === null) return null;
    const value = JSON.parse(raw) as Partial<LocalPushDevice> | null;
    if (
      typeof value?.uid === "string" &&
      typeof value.fid === "string" &&
      typeof value.lastUploadAt === "number"
    ) {
      return { uid: value.uid, fid: value.fid, lastUploadAt: value.lastUploadAt };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeLocalDevice(record: LocalPushDevice): void {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(record));
  } catch {
    // See readLocalDevice.
  }
}

export function clearLocalDevice(): void {
  try {
    localStorage.removeItem(LOCAL_KEY);
  } catch {
    // See readLocalDevice.
  }
}

function deviceDoc(uid: string, fid: string) {
  return doc(db, "users", uid, "pushDevices", fid);
}

async function uploadFid(uid: string, fid: string, force: boolean): Promise<string> {
  const local = readLocalDevice();
  const known = local?.uid === uid ? local : null;
  const sameFid = known?.fid === fid;
  if (known && sameFid && !force && Date.now() - known.lastUploadAt < UPLOAD_INTERVAL_MS) {
    return fid;
  }
  await setDoc(
    deviceDoc(uid, fid),
    {
      fid,
      // Set when this device first uploads this FID. A doc removed and
      // later written back by the daily upload has no createdAt.
      ...(sameFid ? {} : { createdAt: serverTimestamp() }),
      lastSeenAt: serverTimestamp(),
      userAgent: navigator.userAgent,
    },
    { merge: true },
  );
  if (known && !sameFid) {
    // The FID changed: the old doc points at nothing. If this delete fails,
    // the next send to the old FID reports it gone and the server removes it.
    await deleteDoc(deviceDoc(uid, known.fid)).catch((err) =>
      logError(err, { stage: "pushDevice.deleteOldDevice" }),
    );
  }
  writeLocalDevice({ uid, fid, lastUploadAt: Date.now() });
  return fid;
}

// The SDK keeps one onRegistered callback and calls it on every register(),
// and again by itself when the FID changes. These hold what it needs.
let callbackUid: string | null = null;
let forceNextUpload = false;
let latestUpload: Promise<string> | null = null;
let stopCallback: Unsubscribe | null = null;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Push registration timed out")), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

// Registers this device and saves its FID under the athlete. Resolves with
// the FID. Call it after notification permission is granted. `force` uploads
// the FID even if it was uploaded less than a day ago.
//
// `fresh` also makes a new registration with FCM, and implies `force`.
// register() alone sends the registration to FCM only the first time, when
// the FID changes, or once a week. So after FCM drops this device (the
// server then removes its doc), register() alone leaves it dropped for up to
// a week. See clearSavedRegistration.
export async function registerThisDevice(
  uid: string,
  { force = false, fresh = false }: { force?: boolean; fresh?: boolean } = {},
): Promise<string> {
  const messaging = await getMessagingLazy();
  if (!messaging) throw new Error("Push reminders aren't available on this device");

  callbackUid = uid;
  forceNextUpload = forceNextUpload || force || fresh;
  latestUpload = null;
  // The callback must be set before register(), which fails without one.
  stopCallback?.();
  stopCallback = onRegistered(messaging, (fid) => {
    if (callbackUid === null) return;
    const forceThis = forceNextUpload;
    forceNextUpload = false;
    latestUpload = uploadFid(callbackUid, fid, forceThis);
    // Uploads the SDK starts by itself have no caller to report to.
    latestUpload.catch((err) => logError(err, { stage: "pushDevice.upload" }));
  });

  return withTimeout(
    (async () => {
      const serviceWorkerRegistration = await navigator.serviceWorker.ready;
      if (fresh) await clearSavedRegistration(messaging);
      await register(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration });
      // register() calls the callback before it finishes.
      if (latestUpload === null) throw new Error("register() finished without an FID");
      return latestUpload;
    })(),
    REGISTER_TIMEOUT_MS,
  );
}

// True when the server removed this device's doc, which it does when FCM
// reports the device gone. Asks the server, not the local cache, which may
// still hold the doc. False when the answer is unknown (for example,
// offline) or when this device has no record for the athlete.
export async function isDeviceDocMissing(uid: string): Promise<boolean> {
  const local = readLocalDevice();
  if (local?.uid !== uid) return false;
  try {
    return !(await getDocFromServer(deviceDoc(uid, local.fid))).exists();
  } catch {
    return false;
  }
}

// Makes the next register() send a new registration to FCM. unregister()
// deletes the registration at FCM, then clears the SDK's saved one; if the
// delete fails (for example, FCM has already dropped it), it throws and
// keeps the saved one. Then a new FID does it instead: register() always
// sends the registration for a changed FID. Throws if both fail, so the
// caller reports the failure and the next app start tries again.
async function clearSavedRegistration(messaging: Messaging): Promise<void> {
  try {
    await unregister(messaging);
    return;
  } catch (err) {
    logError(err, { stage: "pushDevice.freshUnregister" });
  }
  await deleteThisInstallation();
}

export function isThisDeviceRegistered(uid: string): boolean {
  return (
    readLocalDevice()?.uid === uid &&
    typeof Notification !== "undefined" &&
    Notification.permission === "granted"
  );
}

// Removes this device: clears the saved record, deletes its doc under the
// athlete (when the saved record is theirs), and unregisters it from FCM.
// Never throws, so it can't make a sign-out fail.
//
// The doc delete and unregister() run side by side. Offline, the delete
// waits for the server, and sign-out stops waiting after a few seconds;
// unregister() must not wait behind it. The record is cleared first, so
// nothing that finishes late can clear a later athlete's record.
export async function unregisterThisDevice(uid: string): Promise<void> {
  const local = readLocalDevice();
  stopCallback?.();
  stopCallback = null;
  callbackUid = null;
  forceNextUpload = false;
  clearLocalDevice();

  const deleteTheDoc =
    local?.uid === uid
      ? deleteDoc(deviceDoc(uid, local.fid)).catch((err) =>
          logError(err, { stage: "pushDevice.deleteDevice" }),
        )
      : Promise.resolve();
  const unregisterHere = (async () => {
    const messaging = await getMessagingLazy();
    if (messaging) await unregister(messaging);
  })().catch((err) => logError(err, { stage: "pushDevice.unregister" }));
  await Promise.all([deleteTheDoc, unregisterHere]);
}
