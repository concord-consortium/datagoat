// State and actions for the Daily Reminders section of the Profile screen.
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useUser } from "../contexts/UserContext";
import type { ReminderSettings, ReminderTime } from "../types/profile";
import { logError } from "../utils/logError";
import {
  isThisDeviceRegistered,
  onThisDeviceChange,
  registerThisDevice,
  thisDeviceChanged,
} from "./pushDevice";
import { pushAvailability, type PushAvailability } from "./pushSupport";

export type ReminderState =
  // Reminders are off for the athlete.
  | "off"
  // On, and this device gets them.
  | "on-here"
  // On, but this device doesn't get them (another device turned them on,
  // or permission was taken away here and given back).
  | "on-elsewhere"
  // Notifications are blocked for the app on this device. This wins over the
  // others: whatever the profile says, this device can't show reminders.
  // `enabled` tells whether reminders are on for the athlete.
  | "blocked";

export type EnableResult = "enabled" | "denied" | "dismissed" | "failed";

// Times checked the first time an athlete turns reminders on.
export const DEFAULT_REMINDER_TIMES: ReminderTime[] = ["18:00"];

const TIME_ORDER: ReminderTime[] = ["09:00", "18:00"];

function currentTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function notificationPermission(): NotificationPermission | "unsupported" {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

// Null when another action is running (so a double tap can't start a second
// prompt) or the browser has no Notification API.
function requestPermissionUnlessBusy(busy: boolean): Promise<NotificationPermission> | null {
  if (busy || typeof Notification === "undefined") return null;
  return Notification.requestPermission();
}

export interface PushReminders {
  // Null until the check finishes.
  availability: PushAvailability | null;
  state: ReminderState;
  // Whether reminders are on for the athlete, whatever this device can do.
  enabled: boolean;
  // The saved times. When reminders are off, the times they come back with.
  times: ReminderTime[];
  timeZone: string;
  // True while an action runs. The UI disables its controls, so a double tap
  // can't start two permission prompts.
  busy: boolean;
  // Each action must be called from a tap handler: browsers only show the
  // permission prompt in response to a tap.
  enable: () => Promise<EnableResult>;
  addThisDevice: () => Promise<EnableResult>;
  // These two save without waiting for the server (see savePush).
  disable: () => void;
  // An empty list turns reminders off.
  setTimes: (times: ReminderTime[]) => void;
}

export function usePushReminders(): PushReminders {
  const { user } = useAuth();
  const { loadState, updateProfile } = useUser();
  const uid = user?.uid ?? null;
  const saved = loadState.status === "loaded" ? loadState.profile.reminders : undefined;
  const push = saved?.push;

  const [availability, setAvailability] = useState<PushAvailability | null>(null);
  const [permission, setPermission] = useState(notificationPermission);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  // isThisDeviceRegistered reads browser storage, which React can't watch.
  // Bumped on each change notice, so the state is read again.
  const [, setDeviceVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void pushAvailability().then((result) => {
      if (!cancelled) setAvailability(result);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Another copy of this hook (for example the banner, beside the Profile
  // section) or the app-start refresh can register this device or get a
  // permission answer. Read both again when it says so.
  useEffect(
    () =>
      onThisDeviceChange(() => {
        setPermission(notificationPermission());
        setDeviceVersion((v) => v + 1);
      }),
    [],
  );

  // The athlete can change the permission in their settings while the app is
  // in the background.
  useEffect(() => {
    const refresh = () => setPermission(notificationPermission());
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);

  const registeredHere = uid !== null && isThisDeviceRegistered(uid);
  const enabled = push?.enabled === true;
  const state: ReminderState =
    permission === "denied"
      ? "blocked"
      : !enabled
        ? "off"
        : registeredHere
          ? "on-here"
          : "on-elsewhere";
  const times = push?.times.length ? push.times : DEFAULT_REMINDER_TIMES;
  const timeZone = saved?.timeZone ?? currentTimeZone();

  // Writes the given fields of the push part. updateProfile's setDoc merge
  // goes into nested objects, so the fields left out, and the other parts of
  // `reminders`, stay as they are. Arrays are replaced whole. The cast is
  // only for the type: ReminderSettings describes the whole saved doc, but a
  // write can leave fields out.
  //
  // Not awaited: the profile snapshot shows the change at once, but the
  // promise waits for the server, which can take minutes offline. Like the
  // form's autosave, a failed write is only logged.
  const savePush = useCallback(
    (next: Partial<NonNullable<ReminderSettings["push"]>>, zone: string, stage: string) => {
      const push = next as ReminderSettings["push"];
      void updateProfile({ reminders: { timeZone: zone, push } }).catch((err) =>
        logError(err, { stage }),
      );
    },
    [updateProfile],
  );

  const runExclusive = useCallback(async <T>(fallback: T, action: () => Promise<T>) => {
    if (busyRef.current) return fallback;
    busyRef.current = true;
    setBusy(true);
    try {
      return await action();
    } finally {
      busyRef.current = false;
      setBusy(false);
      // Also reaches the other copies of this hook, for a permission answer
      // with no registration.
      thisDeviceChanged();
    }
  }, []);

  // Asks for permission, then registers this device. The permission request
  // comes first, before any await: Safari only shows the prompt while the
  // tap that started it is still being handled.
  const askAndRegister = useCallback(
    async (requestPermission: Promise<NotificationPermission>): Promise<EnableResult> => {
      if (uid === null) return "failed";
      const result = await requestPermission;
      setPermission(result);
      if (result === "denied") return "denied";
      if (result !== "granted") return "dismissed";
      // A fresh registration, so turning reminders off and on repairs a
      // device that FCM dropped.
      await registerThisDevice(uid, { fresh: true });
      return "enabled";
    },
    [uid],
  );

  const enable = useCallback(async (): Promise<EnableResult> => {
    // In an iPhone or iPad browser tab there is no push, so turning on only
    // saves the choice. The device joins later from the Home Screen app.
    if (availability === "needs-home-screen") {
      if (busyRef.current) return "failed";
      savePush({ enabled: true, times }, currentTimeZone(), "pushReminders.enable");
      return "enabled";
    }
    const request = requestPermissionUnlessBusy(busyRef.current);
    if (request === null) return "failed";
    return runExclusive<EnableResult>("failed", async () => {
      try {
        const result = await askAndRegister(request);
        if (result !== "enabled") return result;
        savePush({ enabled: true, times }, currentTimeZone(), "pushReminders.enable");
        return "enabled";
      } catch (err) {
        logError(err, { stage: "pushReminders.enable" });
        return "failed";
      }
    });
  }, [askAndRegister, availability, runExclusive, savePush, times]);

  const addThisDevice = useCallback(async (): Promise<EnableResult> => {
    const request = requestPermissionUnlessBusy(busyRef.current);
    if (request === null) return "failed";
    return runExclusive<EnableResult>("failed", async () => {
      try {
        return await askAndRegister(request);
      } catch (err) {
        logError(err, { stage: "pushReminders.addThisDevice" });
        return "failed";
      }
    });
  }, [askAndRegister, runExclusive]);

  // Keeps the times, so turning reminders back on brings them back.
  const disable = useCallback(() => {
    if (busyRef.current) return;
    savePush({ enabled: false, times }, timeZone, "pushReminders.disable");
  }, [savePush, times, timeZone]);

  const setTimes = useCallback(
    (next: ReminderTime[]) => {
      if (next.length === 0) return disable();
      if (busyRef.current) return;
      const ordered = TIME_ORDER.filter((t) => next.includes(t));
      // Only the times. The time checkboxes work only while reminders are on,
      // so this never needs to turn them on. Saving `enabled` here could undo
      // a turn-off made on another device, when this device's write reaches
      // the server later (for example, after being offline).
      savePush({ times: ordered }, timeZone, "pushReminders.setTimes");
    },
    [disable, savePush, timeZone],
  );

  return {
    availability,
    state,
    enabled,
    times,
    timeZone,
    busy,
    enable,
    addThisDevice,
    disable,
    setTimes,
  };
}
