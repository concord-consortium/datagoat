// Can this device get push reminders? The answer decides what the Daily
// Reminders section shows.
import { isSupported } from "firebase/messaging";
import { VAPID_KEY } from "../firebase";

export type PushAvailability =
  // Push works here: show the reminder settings.
  | "available"
  // iPhone or iPad in a browser tab. Web push works only in a Home Screen
  // web app there, so show how to add one.
  | "needs-home-screen"
  // This browser can't get web push, or the page has no service worker.
  | "unsupported"
  // The build has no VAPID key, so reminders are off for every device.
  | "not-configured";

// iPadOS reports a Mac user agent, so a "Mac" with a touch screen is an iPad.
export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent ?? "";
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  return /Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android/.test(navigator.userAgent ?? "");
}

// An Android browser tab, not the installed app. Push works in the tab, but
// the installed app has its own notification setting in Android, so the
// Daily Reminders section suggests it.
export function isAndroidBrowserTab(): boolean {
  return isAndroidDevice() && !isStandalone();
}

// True when the app runs as an installed (Home Screen) app. Safari on iOS
// reports this through navigator.standalone.
export function isStandalone(): boolean {
  const media = globalThis.matchMedia?.("(display-mode: standalone)");
  if (media?.matches) return true;
  return (
    typeof navigator !== "undefined" &&
    (navigator as { standalone?: boolean }).standalone === true
  );
}

export async function pushAvailability(): Promise<PushAvailability> {
  if (VAPID_KEY === "") return "not-configured";
  // The Vite dev server doesn't run the service worker, and registering
  // waits for it. Without this check the switch would fail after the
  // registration time limit.
  if (import.meta.env.DEV) return "unsupported";
  // Checked before isSupported(): in an iOS browser tab, push isn't
  // supported, but the athlete can still get it from the Home Screen.
  if (isIosDevice() && !isStandalone()) return "needs-home-screen";
  try {
    return (await isSupported()) ? "available" : "unsupported";
  } catch {
    return "unsupported";
  }
}
