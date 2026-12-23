// Asks an athlete in the iPhone or iPad Home Screen app to allow
// notifications, when their reminders are on but this device doesn't get
// them yet. That happens after opting in from Safari, where web push doesn't
// exist. iOS shows the permission prompt only after a tap, so the app can't
// ask by itself; this banner gives the athlete one tap to do it.
//
// When permission is already granted, the app registers the device on start
// instead (useKeepPushDeviceFresh), so the banner stays hidden.
import { useState } from "react";
import { useAuth } from "../../contexts/AuthContext";
import { usePushReminders } from "../../notifications/usePushReminders";
import { isIosDevice, isStandalone } from "../../notifications/pushSupport";
import css from "./ReminderDeviceBanner.module.css";

function dismissedKey(uid: string): string {
  return `reminderBannerDismissed:${uid}`;
}

// iPadOS reports a Mac user agent, so anything that isn't an iPhone or iPod
// here is an iPad.
function deviceName(): string {
  return /iPhone|iPod/.test(navigator.userAgent) ? "iPhone" : "iPad";
}

function permissionGranted(): boolean {
  return typeof Notification !== "undefined" && Notification.permission === "granted";
}

export function ReminderDeviceBanner() {
  const { user } = useAuth();
  const reminders = usePushReminders();
  const [failed, setFailed] = useState(false);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (!user) return false;
    // Browser storage can throw (for example in private browsing). Treat
    // that as "not dismissed".
    try {
      return localStorage.getItem(dismissedKey(user.uid)) === "1";
    } catch {
      return false;
    }
  });

  if (!user || dismissed) return null;
  if (!isIosDevice() || !isStandalone()) return null;
  if (reminders.availability !== "available") return null;
  if (reminders.state !== "on-elsewhere" || permissionGranted()) return null;

  function handleTurnOn() {
    setFailed(false);
    void reminders.addThisDevice().then((result) => setFailed(result === "failed"));
  }

  function handleDismiss() {
    if (!user) return;
    try {
      localStorage.setItem(dismissedKey(user.uid), "1");
    } catch {
      // Still hide it for the rest of this session.
    }
    setDismissed(true);
  }

  return (
    <div className={css.banner} role="status">
      <p className={css.body}>
        <span className={css.bodyEmphasis}>Your reminders are on.</span> Allow
        notifications on this {deviceName()} to start getting them.{" "}
        <button
          type="button"
          className={css.action}
          disabled={reminders.busy}
          onClick={handleTurnOn}
        >
          Turn on
        </button>
        .
        {failed && (
          <span className={css.error}>
            {" "}
            That didn't work. Check your connection, then try again.
          </span>
        )}
      </p>
      <button
        type="button"
        className={css.dismiss}
        aria-label="Not now"
        onClick={handleDismiss}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  );
}
