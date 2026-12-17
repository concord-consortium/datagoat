// Runs once per app start for the signed-in athlete:
// - Clears a push record that another athlete left on this device.
// - Registers this device again when it gets reminders, so the SDK can
//   refresh the registration and the FID is uploaded (at most once a day
//   unless it changed).
// - Saves this device's time zone when reminders are on and it changed, so
//   reminders follow the athlete when they travel.
import { useEffect, useRef } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useUser } from "../contexts/UserContext";
import { logError } from "../utils/logError";
import {
  isThisDeviceRegistered,
  readLocalDevice,
  registerThisDevice,
  unregisterThisDevice,
} from "./pushDevice";
import { pushAvailability } from "./pushSupport";

export function useKeepPushDeviceFresh(): void {
  const { user } = useAuth();
  const { loadState, updateProfile } = useUser();
  const uid = user?.uid ?? null;
  const profile = loadState.status === "loaded" ? loadState.profile : null;
  // The athlete this already ran for. A different athlete signing in later
  // in the same app start gets their own run.
  const doneFor = useRef<string | null>(null);

  useEffect(() => {
    if (uid === null || profile === null || doneFor.current === uid) return;
    doneFor.current = uid;
    const reminders = profile.reminders;

    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (reminders?.push?.enabled && reminders.timeZone !== timeZone) {
      // Not awaited, like the reminder settings' own saves: offline, the
      // promise waits for the server.
      void updateProfile({ reminders: { timeZone } }).catch((err) =>
        logError(err, { stage: "pushDevice.updateTimeZone" }),
      );
    }

    void (async () => {
      const local = readLocalDevice();
      if (local !== null && local.uid !== uid) {
        // Left by an athlete whose sign-out didn't finish its cleanup. Their
        // doc can't be deleted from here (the rules allow only its owner),
        // so it stays until a send reports the FID gone.
        await unregisterThisDevice(uid);
        return;
      }
      if (!reminders?.push?.enabled || !isThisDeviceRegistered(uid)) return;
      if ((await pushAvailability()) !== "available") return;
      await registerThisDevice(uid);
    })().catch((err) => logError(err, { stage: "pushDevice.refresh" }));
  }, [uid, profile, updateProfile]);
}
