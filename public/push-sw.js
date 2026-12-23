/* global self, clients */
// Push handlers for the app's service worker. Workbox's generated sw.js loads
// this file with importScripts (see vite.config.ts), so the app has one
// service worker. It does not load the Firebase SDK: Firebase Cloud Messaging
// delivers a standard Web Push message, and this file shows it.
//
// The server sends a data-only message. FCM puts our fields (title, body,
// link, all strings) in a nested "data" object inside the push payload:
//   { data: { title, body, link }, from, fcmMessageId, priority }

// Fallbacks, used only when a push can't be read. The server sends the real
// text. These must match the title, body and link in
// functions/src/reminders/reminderMessage.ts, which push-sw.test.ts checks.
// This file can't import them, since the browser loads it outside the app's
// build.
const DEFAULT_TITLE = "DataGOAT";
const DEFAULT_BODY =
  "Don't forget to fill out your daily metrics — consistency is the key to improvement!";
const DEFAULT_LINK = "/log";

// Returns the link as a path on this site, or null. Checking the origin
// after parsing also rejects forms like "//host" and "/\host", which
// browsers treat as another site.
function sameSitePath(link) {
  if (!link.startsWith("/")) return null;
  try {
    const url = new URL(link, self.location.origin);
    return url.origin === self.location.origin ? url.pathname + url.search + url.hash : null;
  } catch {
    return null;
  }
}

function readReminderPayload(raw) {
  const data = raw && typeof raw === "object" ? raw.data : undefined;
  const field = (name) =>
    data && typeof data[name] === "string" && data[name] !== "" ? data[name] : undefined;
  const link = field("link");
  return {
    title: field("title") || DEFAULT_TITLE,
    body: field("body") || DEFAULT_BODY,
    link: (link && sameSitePath(link)) || DEFAULT_LINK,
  };
}

// True when a window of the app is in view. If the check fails, says no,
// so the badge is set.
async function appIsInView() {
  try {
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    return windows.some(
      (w) => w.visibilityState === "visible" && new URL(w.url).origin === self.location.origin,
    );
  } catch {
    return false;
  }
}

// Puts a 1 on the app icon where the browser supports app badges (Home
// Screen apps on iPhone and iPad, installed apps in desktop Chrome and
// Edge). The app clears it when it opens or comes into view
// (src/notifications/appBadge.ts). So it isn't set while the app is in view:
// the app wouldn't clear it until the athlete next opened it.
// A badge error must never stop the notification, so it's caught here.
async function setReminderBadge() {
  try {
    if (!self.navigator || typeof self.navigator.setAppBadge !== "function") return;
    if (await appIsInView()) return;
    await self.navigator.setAppBadge(1);
  } catch {
    // See above.
  }
}

self.addEventListener("push", (event) => {
  let raw;
  try {
    raw = event.data ? event.data.json() : undefined;
  } catch {
    raw = undefined;
  }
  const { title, body, link } = readReminderPayload(raw);
  // Always show a notification, even when the payload can't be read. Safari
  // can cancel a site's push subscription when a push shows nothing.
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        icon: "/icon-192.png",
        // Android draws the status bar icon from the image's shape only, so
        // this is a white goat on a transparent background.
        badge: "/icons/notification-badge.png",
        // A new reminder replaces an unread one instead of stacking.
        tag: "daily-reminder",
        // Without this, Chrome replaces a notification with the same tag
        // silently (no banner), so an athlete who left the 9am reminder unread
        // wouldn't notice the 6pm one. Browsers that don't support it ignore it.
        renotify: true,
        data: { link },
      }),
      setReminderBadge(),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || DEFAULT_LINK;
  event.waitUntil(
    (async () => {
      const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
      const appWindow = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (appWindow) {
        try {
          await appWindow.focus();
          // navigate() fails on a window this worker doesn't control. Then
          // the code below opens a new window instead.
          await appWindow.navigate(link);
          return;
        } catch {
          // Fall through.
        }
      }
      await clients.openWindow(link);
    })(),
  );
});
