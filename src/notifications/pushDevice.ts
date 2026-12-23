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
import { auth, db, deleteThisInstallation, getMessagingLazy, VAPID_KEY } from "../firebase";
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

// Hooks that show this device's state listen here, since React can't watch
// browser storage. Each copy of a hook (for example the reminder banner and
// the Profile section) then reads the state again.
const changeListeners = new Set<() => void>();

export function onThisDeviceChange(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

// Tells every listener that this device's record or permission may have
// changed.
export function thisDeviceChanged(): void {
  changeListeners.forEach((listener) => listener());
}

// Browser storage can be missing or throw (for example when the browser
// blocks site data), so every access is wrapped. registerThisDevice()
// refuses to register without it (see canSaveLocally).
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
  thisDeviceChanged();
}

export function clearLocalDevice(): void {
  try {
    localStorage.removeItem(LOCAL_KEY);
  } catch {
    // See readLocalDevice.
  }
  thisDeviceChanged();
}

// True when the local record can be saved and read back. Without it, the
// app can't tell later that this athlete registered the device. Another
// athlete who signs in would then skip the cleanup and could register the
// same FID, so the device would get both athletes' reminders.
function canSaveLocally(): boolean {
  const key = `${LOCAL_KEY}:check`;
  try {
    localStorage.setItem(key, "1");
    const saved = localStorage.getItem(key) === "1";
    localStorage.removeItem(key);
    return saved;
  } catch {
    return false;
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
// The unregisterThisDevice() run in progress, so a second call shares it.
let pendingUnregister: Promise<void> | null = null;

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
  if (!canSaveLocally()) {
    throw new Error("Push reminders need browser storage, which isn't available");
  }
  const messaging = await getMessagingLazy();
  if (!messaging) throw new Error("Push reminders aren't available on this device");

  // A caller that waited (for example, on the network) may call for an
  // athlete who has since signed out. Going on would unregister the device
  // of the athlete signed in now, below.
  if (auth.currentUser?.uid !== uid) {
    throw new Error("The athlete to register is no longer signed in");
  }
  // Another athlete's record means the device may still get their
  // reminders, and still has their FID. Registering now would reuse it.
  if (otherAthletesRecord(uid)) await unregisterThisDevice();
  if (otherAthletesRecord(uid)) {
    throw new Error("Couldn't unregister another athlete's device");
  }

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

function otherAthletesRecord(uid: string): boolean {
  const local = readLocalDevice();
  return local !== null && local.uid !== uid;
}

// Stops this device getting the reminders of the athlete in the local
// record. Unregisters it from FCM, then deletes its FID, so the device gets a
// new one. The athlete's doc keeps the old FID: only its owner can delete
// it, and their next send reports the FID gone, so the server removes it.
//
// Clears the local record only when the FID is deleted. If that fails (for
// example, offline), the record stays, and the next app start or
// registration tries again. A failed unregister() alone is only logged:
// deleting the FID also ends its FCM registration. Never throws.
export function unregisterThisDevice(): Promise<void> {
  pendingUnregister ??= (async () => {
    stopCallback?.();
    stopCallback = null;
    callbackUid = null;
    forceNextUpload = false;
    const local = readLocalDevice();
    try {
      const messaging = await getMessagingLazy();
      if (messaging) await unregister(messaging);
    } catch (err) {
      logError(err, { stage: "pushDevice.unregister" });
    }
    try {
      await deleteThisInstallation();
    } catch (err) {
      logError(err, { stage: "pushDevice.deleteInstallation" });
      return;
    }
    const now = readLocalDevice();
    if (now?.uid === local?.uid && now?.fid === local?.fid) clearLocalDevice();
  })().finally(() => {
    pendingUnregister = null;
  });
  return pendingUnregister;
}
