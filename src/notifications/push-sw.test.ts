// Tests for public/push-sw.js. The browser loads that file into the service
// worker with importScripts, so it isn't a module. The tests run the real file
// in a fake worker and send it push and notificationclick events.
import { describe, expect, it, vi } from "vitest";
import SOURCE from "../../public/push-sw.js?raw";
// The server's text. The worker's fallbacks must match it.
import {
  REMINDER_BODY,
  REMINDER_LINK,
  REMINDER_TITLE,
} from "../../functions/src/reminders/reminderMessage";

const ORIGIN = "https://app.example";

interface FakeWindow {
  url: string;
  visibilityState?: "visible" | "hidden";
  focus: ReturnType<typeof vi.fn>;
  navigate: ReturnType<typeof vi.fn>;
}

function loadWorker(windows: FakeWindow[] = [], navigator?: Record<string, unknown>) {
  const listeners: Record<string, (event: unknown) => void> = {};
  const showNotification = vi.fn(() => Promise.resolve());
  const openWindow = vi.fn(() => Promise.resolve(null));
  const self = {
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      listeners[type] = fn;
    },
    registration: { showNotification },
    location: { origin: ORIGIN },
    navigator,
  };
  const clients = { matchAll: vi.fn(() => Promise.resolve(windows)), openWindow };
  // The worker's globals become this function's inputs.
  new Function("self", "clients", "URL", SOURCE)(self, clients, URL);

  async function dispatch(type: string, event: Record<string, unknown>) {
    let pending: Promise<unknown> = Promise.resolve();
    listeners[type]({ ...event, waitUntil: (p: Promise<unknown>) => (pending = p) });
    await pending;
  }

  return {
    showNotification,
    openWindow,
    push: (data: { json: () => unknown } | null) => dispatch("push", { data }),
    pushJson: (payload: unknown) => dispatch("push", { data: { json: () => payload } }),
    click: (link: string) => {
      const close = vi.fn();
      return dispatch("notificationclick", { notification: { data: { link }, close } }).then(
        () => close,
      );
    },
  };
}

function fakeWindow(url: string, navigate = vi.fn(() => Promise.resolve())): FakeWindow {
  return { url, focus: vi.fn(() => Promise.resolve()), navigate };
}

describe("push-sw push handler", () => {
  it("shows the title, body and link from the nested data object", async () => {
    const worker = loadWorker();
    await worker.pushJson({
      data: { title: "Hello", body: "Log today", link: "/log?date=2026-12-17" },
      from: "617495028433",
      fcmMessageId: "abc",
      priority: "normal",
    });
    expect(worker.showNotification).toHaveBeenCalledWith("Hello", {
      body: "Log today",
      icon: "/icon-192.png",
      badge: "/icons/notification-badge.png",
      tag: "daily-reminder",
      renotify: true,
      data: { link: "/log?date=2026-12-17" },
    });
  });

  it("uses the fallbacks when the data object is missing", async () => {
    const worker = loadWorker();
    await worker.pushJson({ title: "Top level is not read" });
    expect(worker.showNotification).toHaveBeenCalledWith(
      REMINDER_TITLE,
      expect.objectContaining({ body: REMINDER_BODY, data: { link: REMINDER_LINK } }),
    );
  });

  it("uses a fallback for each field with the wrong type or an empty value", async () => {
    const worker = loadWorker();
    await worker.pushJson({ data: { title: 42, body: "", link: ["/x"] } });
    expect(worker.showNotification).toHaveBeenCalledWith(
      REMINDER_TITLE,
      expect.objectContaining({ body: REMINDER_BODY, data: { link: REMINDER_LINK } }),
    );
  });

  it.each([
    "https://evil.example/log",
    "//evil.example/log",
    "/\\evil.example/log",
    "log",
    "javascript:alert(1)",
  ])("replaces the link %s, which isn't a path on this site, with the fallback", async (link) => {
    const worker = loadWorker();
    await worker.pushJson({ data: { title: "T", body: "B", link } });
    expect(worker.showNotification).toHaveBeenCalledWith(
      "T",
      expect.objectContaining({ data: { link: REMINDER_LINK } }),
    );
  });

  it("still shows a notification when the payload can't be parsed", async () => {
    const worker = loadWorker();
    await worker.push({
      json: () => {
        throw new SyntaxError("not JSON");
      },
    });
    expect(worker.showNotification).toHaveBeenCalledWith(
      REMINDER_TITLE,
      expect.objectContaining({ body: REMINDER_BODY }),
    );
  });

  it("still shows a notification when the push has no data", async () => {
    const worker = loadWorker();
    await worker.push(null);
    expect(worker.showNotification).toHaveBeenCalledTimes(1);
  });
});

describe("push-sw notificationclick handler", () => {
  it("closes the notification, then focuses an open app window and navigates it", async () => {
    const appWindow = fakeWindow(`${ORIGIN}/dashboard`);
    const worker = loadWorker([appWindow]);
    const close = await worker.click("/log");
    expect(close).toHaveBeenCalled();
    expect(appWindow.focus).toHaveBeenCalled();
    expect(appWindow.navigate).toHaveBeenCalledWith("/log");
    expect(worker.openWindow).not.toHaveBeenCalled();
  });

  it("opens a new window when no app window is open", async () => {
    const worker = loadWorker([fakeWindow("https://other.example/")]);
    await worker.click("/log");
    expect(worker.openWindow).toHaveBeenCalledWith("/log");
  });

  it("opens a new window when the open window can't be navigated", async () => {
    const appWindow = fakeWindow(
      `${ORIGIN}/dashboard`,
      vi.fn(() => Promise.reject(new TypeError("not controlled"))),
    );
    const worker = loadWorker([appWindow]);
    await worker.click("/log");
    expect(worker.openWindow).toHaveBeenCalledWith("/log");
  });
});

describe("push-sw app badge", () => {
  const payload = { data: { title: "DataGOAT", body: "Log today", link: "/log" } };

  it("sets a badge of 1 when a reminder arrives", async () => {
    const setAppBadge = vi.fn(() => Promise.resolve());
    const worker = loadWorker([], { setAppBadge });
    await worker.pushJson(payload);
    expect(setAppBadge).toHaveBeenCalledWith(1);
    expect(worker.showNotification).toHaveBeenCalledTimes(1);
  });

  it("doesn't set a badge while a window of the app is in view", async () => {
    const setAppBadge = vi.fn(() => Promise.resolve());
    const inView = { ...fakeWindow(`${ORIGIN}/dashboard`), visibilityState: "visible" as const };
    const worker = loadWorker([inView], { setAppBadge });
    await worker.pushJson(payload);
    expect(setAppBadge).not.toHaveBeenCalled();
    expect(worker.showNotification).toHaveBeenCalledTimes(1);
  });

  it("sets a badge when the app's windows are hidden, or only another site is in view", async () => {
    const setAppBadge = vi.fn(() => Promise.resolve());
    const hidden = { ...fakeWindow(`${ORIGIN}/dashboard`), visibilityState: "hidden" as const };
    const other = {
      ...fakeWindow("https://other.example/"),
      visibilityState: "visible" as const,
    };
    const worker = loadWorker([hidden, other], { setAppBadge });
    await worker.pushJson(payload);
    expect(setAppBadge).toHaveBeenCalledWith(1);
  });

  it("still shows the notification where badges aren't supported", async () => {
    const worker = loadWorker([], {});
    await worker.pushJson(payload);
    expect(worker.showNotification).toHaveBeenCalledTimes(1);
  });

  it("still shows the notification when the worker has no navigator", async () => {
    const worker = loadWorker();
    await worker.pushJson(payload);
    expect(worker.showNotification).toHaveBeenCalledTimes(1);
  });

  it("ignores a badge that fails, without failing the push", async () => {
    const rejects = loadWorker([], { setAppBadge: vi.fn(() => Promise.reject(new Error("denied"))) });
    await expect(rejects.pushJson(payload)).resolves.toBeUndefined();
    expect(rejects.showNotification).toHaveBeenCalledTimes(1);

    const throws = loadWorker([], {
      setAppBadge: vi.fn(() => {
        throw new Error("not allowed");
      }),
    });
    await expect(throws.pushJson(payload)).resolves.toBeUndefined();
    expect(throws.showNotification).toHaveBeenCalledTimes(1);
  });
});
