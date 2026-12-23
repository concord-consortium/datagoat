// Runs once per app start for the signed-in athlete:
// - As soon as the athlete is known, unregisters a device that another
//   athlete registered, so it stops getting their reminders. This doesn't
//   wait for the profile: a new athlete has none until onboarding saves it.
// Then, once the server's copy of the profile loads:
// - Registers this device again when it gets reminders, so the SDK can
//   refresh the registration and the FID is uploaded (at most once a day
//   unless it changed). If the server removed this device's doc (FCM
//   reported the device gone), makes a fresh registration and saves the doc
//   again.
// - In the iPhone or iPad Home Screen app, registers a device that isn't
//   registered yet when reminders are on and permission is already granted.
// - Saves this device's time zone when reminders are on and it changed, so
//   reminders follow the athlete when they travel. This also runs each time
//   the app comes back into view, since an installed app is often resumed
//   without a reload.
import { useEffect, useRef } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useUser } from "../contexts/UserContext";
import type { UserProfile } from "../types/profile";
import { logError } from "../utils/logError";
import {
  isDeviceDocMissing,
  isThisDeviceRegistered,
  readLocalDevice,
  registerThisDevice,
  unregisterThisDevice,
} from "./pushDevice";
import { isIosDevice, isStandalone, pushAvailability } from "./pushSupport";

function permissionGranted(): boolean {
  return typeof Notification !== "undefined" && Notification.permission === "granted";
}

function saveTimeZoneIfChanged(
  profile: UserProfile,
  updateProfile: (partial: Partial<UserProfile>) => Promise<void>,
): void {
  const reminders = profile.reminders;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!reminders?.push?.enabled || reminders.timeZone === timeZone) return;
  // Not awaited, like the reminder settings' own saves: offline, the
  // promise waits for the server.
  void updateProfile({ reminders: { timeZone } }).catch((err) =>
    logError(err, { stage: "pushDevice.updateTimeZone" }),
  );
}

export function useKeepPushDeviceFresh(): void {
  const { user } = useAuth();
  const { loadState, updateProfile } = useUser();
  const uid = user?.uid ?? null;
  // Wait for the server's copy. The local copy can be out of date (for
  // example, reminders turned on from another device), and this runs only
  // once per app start.
  const profile =
    loadState.status === "loaded" && loadState.fromCache !== true ? loadState.profile : null;
  // The athletes these already ran for. A different athlete signing in later
  // in the same app start gets their own run.
  const checkedFor = useRef<string | null>(null);
  const doneFor = useRef<string | null>(null);

  useEffect(() => {
    if (uid === null || checkedFor.current === uid) return;
    checkedFor.current = uid;
    const local = readLocalDevice();
    if (local !== null && local.uid !== uid) {
      // Another athlete registered this device and has signed out. Sign-out
      // keeps the device registered, so an owner who signs out still gets
      // reminders. When someone else signs in, the device stops getting the
      // first athlete's reminders. Never throws.
      void unregisterThisDevice();
    }
  }, [uid]);

  useEffect(() => {
    if (uid === null || profile === null || doneFor.current === uid) return;
    doneFor.current = uid;
    const reminders = profile.reminders;
    saveTimeZoneIfChanged(profile, updateProfile);

    void (async () => {
      if (!reminders?.push?.enabled) return;
      const registered = isThisDeviceRegistered(uid);
      // An iPhone or iPad Home Screen app that already has permission (for
      // example after opting in from Safari) joins without a tap. Elsewhere,
      // a device joins only from a tap in the Profile section.
      const joinQuietly = !registered && isIosDevice() && isStandalone() && permissionGranted();
      if (!registered && !joinQuietly) return;
      if ((await pushAvailability()) !== "available") return;
      const fresh = registered && (await isDeviceDocMissing(uid));
      await registerThisDevice(uid, { force: joinQuietly, fresh });
    })().catch((err) => logError(err, { stage: "pushDevice.refresh" }));
  }, [uid, profile, updateProfile]);

  // The latest values, for the listener below.
  const latest = useRef({ profile, updateProfile });
  useEffect(() => {
    latest.current = { profile, updateProfile };
  });

  // True when the app came back into view before the server's copy of the
  // profile was there, for example while still offline after a flight.
  const zoneCheckWaiting = useRef(false);

  // Checks the time zone again when the app comes back into view. Not on
  // each profile change: two open devices in different time zones would then
  // keep saving over each other's zone.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const { profile: current, updateProfile: update } = latest.current;
      zoneCheckWaiting.current = current === null;
      if (current !== null) saveTimeZoneIfChanged(current, update);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // Does a waiting check once the server's copy arrives.
  useEffect(() => {
    if (!zoneCheckWaiting.current || profile === null) return;
    zoneCheckWaiting.current = false;
    saveTimeZoneIfChanged(profile, updateProfile);
  }, [profile, updateProfile]);
}
