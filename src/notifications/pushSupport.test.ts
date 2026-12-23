import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  vapidKey: "test-vapid-key",
  supported: true as boolean | Error,
}));

vi.mock("../firebase", () => ({
  get VAPID_KEY() {
    return state.vapidKey;
  },
}));

vi.mock("firebase/messaging", () => ({
  isSupported: () =>
    state.supported instanceof Error
      ? Promise.reject(state.supported)
      : Promise.resolve(state.supported),
}));

import {
  isAndroidBrowserTab,
  isAndroidDevice,
  isIosDevice,
  isStandalone,
  pushAvailability,
} from "./pushSupport";

const UA = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1",
  // iPadOS asks for desktop sites by default, so it reports a Mac.
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Safari/605.1.15",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  android:
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
};

function fakeDevice({
  userAgent,
  maxTouchPoints = 0,
  displayModeStandalone = false,
  navigatorStandalone,
}: {
  userAgent: string;
  maxTouchPoints?: number;
  displayModeStandalone?: boolean;
  navigatorStandalone?: boolean;
}) {
  vi.stubGlobal("navigator", { userAgent, maxTouchPoints, standalone: navigatorStandalone });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(display-mode: standalone)" && displayModeStandalone,
  }));
}

beforeEach(() => {
  state.vapidKey = "test-vapid-key";
  state.supported = true;
  // Vitest runs as a dev build. These tests are about built apps.
  vi.stubEnv("DEV", false);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("isIosDevice", () => {
  it("is true for an iPhone", () => {
    fakeDevice({ userAgent: UA.iphone, maxTouchPoints: 5 });
    expect(isIosDevice()).toBe(true);
  });

  it("is true for an iPad that reports a Mac, from its touch screen", () => {
    fakeDevice({ userAgent: UA.ipad, maxTouchPoints: 5 });
    expect(isIosDevice()).toBe(true);
  });

  it("is false for a Mac", () => {
    fakeDevice({ userAgent: UA.mac, maxTouchPoints: 0 });
    expect(isIosDevice()).toBe(false);
  });

  it("is false for Android", () => {
    fakeDevice({ userAgent: UA.android, maxTouchPoints: 5 });
    expect(isIosDevice()).toBe(false);
  });
});

describe("isAndroidDevice", () => {
  it("is true for Android", () => {
    fakeDevice({ userAgent: UA.android, maxTouchPoints: 5 });
    expect(isAndroidDevice()).toBe(true);
  });

  it.each([
    ["an iPhone", UA.iphone],
    ["a Mac", UA.mac],
  ])("is false for %s", (_name, userAgent) => {
    fakeDevice({ userAgent });
    expect(isAndroidDevice()).toBe(false);
  });
});

describe("isAndroidBrowserTab", () => {
  it("is true in an Android browser tab", () => {
    fakeDevice({ userAgent: UA.android });
    expect(isAndroidBrowserTab()).toBe(true);
  });

  it("is false in the installed Android app", () => {
    fakeDevice({ userAgent: UA.android, displayModeStandalone: true });
    expect(isAndroidBrowserTab()).toBe(false);
  });

  it("is false on other devices", () => {
    fakeDevice({ userAgent: UA.mac });
    expect(isAndroidBrowserTab()).toBe(false);
  });
});

describe("isStandalone", () => {
  it("is true when the display mode is standalone", () => {
    fakeDevice({ userAgent: UA.android, displayModeStandalone: true });
    expect(isStandalone()).toBe(true);
  });

  it("is true when iOS Safari reports navigator.standalone", () => {
    fakeDevice({ userAgent: UA.iphone, navigatorStandalone: true });
    expect(isStandalone()).toBe(true);
  });

  it("is false in a browser tab", () => {
    fakeDevice({ userAgent: UA.mac });
    expect(isStandalone()).toBe(false);
  });
});

describe("pushAvailability", () => {
  it("is available in a browser that supports push", async () => {
    fakeDevice({ userAgent: UA.mac });
    expect(await pushAvailability()).toBe("available");
  });

  it("is available on an iPhone running the Home Screen app", async () => {
    fakeDevice({ userAgent: UA.iphone, maxTouchPoints: 5, navigatorStandalone: true });
    expect(await pushAvailability()).toBe("available");
  });

  it("needs the Home Screen on an iPhone in a browser tab, even though push isn't supported there", async () => {
    state.supported = false;
    fakeDevice({ userAgent: UA.iphone, maxTouchPoints: 5 });
    expect(await pushAvailability()).toBe("needs-home-screen");
  });

  it("needs the Home Screen on an iPad in a browser tab", async () => {
    fakeDevice({ userAgent: UA.ipad, maxTouchPoints: 5 });
    expect(await pushAvailability()).toBe("needs-home-screen");
  });

  it("is unsupported when the browser can't get push", async () => {
    state.supported = false;
    fakeDevice({ userAgent: UA.mac });
    expect(await pushAvailability()).toBe("unsupported");
  });

  it("is unsupported when the support check fails", async () => {
    state.supported = new Error("IndexedDB is not available");
    fakeDevice({ userAgent: UA.mac });
    expect(await pushAvailability()).toBe("unsupported");
  });

  it("is unsupported on the dev server, which runs no service worker", async () => {
    vi.stubEnv("DEV", true);
    fakeDevice({ userAgent: UA.mac });
    expect(await pushAvailability()).toBe("unsupported");
  });

  it("is not configured without a VAPID key, on any device", async () => {
    state.vapidKey = "";
    fakeDevice({ userAgent: UA.iphone, maxTouchPoints: 5 });
    expect(await pushAvailability()).toBe("not-configured");
  });
});
