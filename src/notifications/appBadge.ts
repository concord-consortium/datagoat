// Clears the app icon badge that a daily reminder sets (public/push-sw.js).
// Only some browsers support app badges, so every call is checked first and
// any error is ignored.

export function clearAppBadge(): void {
  try {
    if (typeof navigator.clearAppBadge !== "function") return;
    void navigator.clearAppBadge().catch(() => undefined);
  } catch {
    // Not supported here.
  }
}

// Clears the badge now and each time the app comes back to the front, so
// opening the app counts as seeing the reminder.
export function clearAppBadgeWhenOpened(): void {
  clearAppBadge();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") clearAppBadge();
  });
}
