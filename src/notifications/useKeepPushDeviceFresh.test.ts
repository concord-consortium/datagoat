// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserProfile } from "../types/profile";

const m = vi.hoisted(() => ({
  uid: "athlete-1" as string | null,
  loadState: { status: "loading" } as {
    status: string;
    profile?: Partial<UserProfile>;
    fromCache?: boolean;
  },
  updateProfile: vi.fn(),
  readLocalDevice: vi.fn(),
  isThisDeviceRegistered: vi.fn(),
  isDeviceDocMissing: vi.fn(),
  registerThisDevice: vi.fn(),
  unregisterThisDevice: vi.fn(),
  pushAvailability: vi.fn(),
  isIosDevice: vi.fn(),
  isStandalone: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ user: m.uid === null ? null : { uid: m.uid } }),
}));
vi.mock("../contexts/UserContext", () => ({
  useUser: () => ({ loadState: m.loadState, updateProfile: m.updateProfile }),
}));
vi.mock("./pushDevice", () => ({
  readLocalDevice: m.readLocalDevice,
  isThisDeviceRegistered: m.isThisDeviceRegistered,
  isDeviceDocMissing: m.isDeviceDocMissing,
  registerThisDevice: m.registerThisDevice,
  unregisterThisDevice: m.unregisterThisDevice,
}));
vi.mock("./pushSupport", () => ({
  pushAvailability: m.pushAvailability,
  isIosDevice: m.isIosDevice,
  isStandalone: m.isStandalone,
}));
vi.mock("../utils/logError", () => ({ logError: m.logError }));

import { useKeepPushDeviceFresh } from "./useKeepPushDeviceFresh";

const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ELSEWHERE = HERE === "Asia/Tokyo" ? "Europe/Paris" : "Asia/Tokyo";

function loaded(reminders?: UserProfile["reminders"]) {
  m.loadState = { status: "loaded", profile: { reminders } };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.clearAllMocks();
  m.uid = "athlete-1";
  loaded({ timeZone: HERE, push: { enabled: true, times: ["18:00"] } });
  m.updateProfile.mockResolvedValue(undefined);
  m.readLocalDevice.mockReturnValue({ uid: "athlete-1", fid: "fid-1", lastUploadAt: 0 });
  m.isThisDeviceRegistered.mockReturnValue(true);
  m.isDeviceDocMissing.mockResolvedValue(false);
  m.registerThisDevice.mockResolvedValue("fid-1");
  m.unregisterThisDevice.mockResolvedValue(undefined);
  m.pushAvailability.mockResolvedValue("available");
  m.isIosDevice.mockReturnValue(false);
  m.isStandalone.mockReturnValue(false);
  vi.stubGlobal("Notification", { permission: "granted" });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useKeepPushDeviceFresh", () => {
  it("registers an enrolled device again, without forcing the upload", async () => {
    renderHook(() => useKeepPushDeviceFresh());
    await waitFor(() =>
      expect(m.registerThisDevice).toHaveBeenCalledWith("athlete-1", {
        force: false,
        fresh: false,
      }),
    );
    expect(m.unregisterThisDevice).not.toHaveBeenCalled();
  });

  it("makes a fresh registration when the server removed this device's doc", async () => {
    m.isDeviceDocMissing.mockResolvedValue(true);
    renderHook(() => useKeepPushDeviceFresh());
    await waitFor(() =>
      expect(m.registerThisDevice).toHaveBeenCalledWith("athlete-1", {
        force: false,
        fresh: true,
      }),
    );
  });

  it("waits for the server's copy of the profile, not the local one", async () => {
    // The local copy says reminders are off; the server's says on.
    m.loadState = {
      status: "loaded",
      profile: { reminders: { timeZone: HERE, push: { enabled: false, times: ["18:00"] } } },
      fromCache: true,
    };
    const { rerender } = renderHook(() => useKeepPushDeviceFresh());
    await flush();
    expect(m.registerThisDevice).not.toHaveBeenCalled();

    loaded({ timeZone: HERE, push: { enabled: true, times: ["18:00"] } });
    rerender();
    await waitFor(() => expect(m.registerThisDevice).toHaveBeenCalledTimes(1));
  });

  it("runs once per app start, not on every render or profile change", async () => {
    const { rerender } = renderHook(() => useKeepPushDeviceFresh());
    await waitFor(() => expect(m.registerThisDevice).toHaveBeenCalledTimes(1));
    loaded({ timeZone: HERE, push: { enabled: true, times: ["09:00"] } });
    rerender();
    await flush();
    expect(m.registerThisDevice).toHaveBeenCalledTimes(1);
  });

  it("waits for the profile to load", async () => {
    m.loadState = { status: "loading" };
    const { rerender } = renderHook(() => useKeepPushDeviceFresh());
    await flush();
    expect(m.registerThisDevice).not.toHaveBeenCalled();
    loaded({ timeZone: HERE, push: { enabled: true, times: ["18:00"] } });
    rerender();
    await waitFor(() => expect(m.registerThisDevice).toHaveBeenCalledTimes(1));
  });

  it("does nothing when signed out", async () => {
    m.uid = null;
    renderHook(() => useKeepPushDeviceFresh());
    await flush();
    expect(m.registerThisDevice).not.toHaveBeenCalled();
    expect(m.unregisterThisDevice).not.toHaveBeenCalled();
    expect(m.updateProfile).not.toHaveBeenCalled();
  });

  it("doesn't register when reminders are off", async () => {
    loaded({ timeZone: HERE, push: { enabled: false, times: ["18:00"] } });
    renderHook(() => useKeepPushDeviceFresh());
    await flush();
    expect(m.registerThisDevice).not.toHaveBeenCalled();
  });

  it("doesn't register a device that isn't enrolled", async () => {
    m.isThisDeviceRegistered.mockReturnValue(false);
    renderHook(() => useKeepPushDeviceFresh());
    await flush();
    expect(m.registerThisDevice).not.toHaveBeenCalled();
  });

  it("doesn't register where push isn't available", async () => {
    m.pushAvailability.mockResolvedValue("unsupported");
    renderHook(() => useKeepPushDeviceFresh());
    await flush();
    expect(m.registerThisDevice).not.toHaveBeenCalled();
  });

  it("unregisters a device another athlete registered, and doesn't register it", async () => {
    m.readLocalDevice.mockReturnValue({ uid: "athlete-2", fid: "fid-2", lastUploadAt: 0 });
    m.isThisDeviceRegistered.mockReturnValue(false);
    renderHook(() => useKeepPushDeviceFresh());
    await waitFor(() => expect(m.unregisterThisDevice).toHaveBeenCalledTimes(1));
    await flush();
    expect(m.registerThisDevice).not.toHaveBeenCalled();
  });

  it.each([
    ["has no profile yet", { status: "missing" }],
    ["is still loading the profile", { status: "loading" }],
    ["has only the local copy of the profile", { status: "loaded", profile: {}, fromCache: true }],
  ])(
    "unregisters another athlete's device when the new athlete %s",
    async (_name, loadState) => {
      m.loadState = loadState;
      m.readLocalDevice.mockReturnValue({ uid: "athlete-2", fid: "fid-2", lastUploadAt: 0 });
      renderHook(() => useKeepPushDeviceFresh());
      await waitFor(() => expect(m.unregisterThisDevice).toHaveBeenCalledTimes(1));
    },
  );

  it("checks for another athlete's device once per athlete, not on every render", async () => {
    m.readLocalDevice.mockReturnValue({ uid: "athlete-2", fid: "fid-2", lastUploadAt: 0 });
    m.isThisDeviceRegistered.mockReturnValue(false);
    const { rerender } = renderHook(() => useKeepPushDeviceFresh());
    await waitFor(() => expect(m.unregisterThisDevice).toHaveBeenCalledTimes(1));
    rerender();
    await flush();
    expect(m.unregisterThisDevice).toHaveBeenCalledTimes(1);
  });

  it("logs a failed registration", async () => {
    const error = new Error("Push registration timed out");
    m.registerThisDevice.mockRejectedValue(error);
    renderHook(() => useKeepPushDeviceFresh());
    await waitFor(() =>
      expect(m.logError).toHaveBeenCalledWith(error, { stage: "pushDevice.refresh" }),
    );
  });

  it("saves the new time zone when reminders are on and it changed", async () => {
    loaded({ timeZone: ELSEWHERE, push: { enabled: true, times: ["18:00"] } });
    renderHook(() => useKeepPushDeviceFresh());
    await waitFor(() =>
      expect(m.updateProfile).toHaveBeenCalledWith({ reminders: { timeZone: HERE } }),
    );
  });

  it("leaves the time zone alone when it hasn't changed", async () => {
    renderHook(() => useKeepPushDeviceFresh());
    await waitFor(() => expect(m.registerThisDevice).toHaveBeenCalled());
    expect(m.updateProfile).not.toHaveBeenCalled();
  });

  it("leaves the time zone alone when reminders are off", async () => {
    loaded({ timeZone: ELSEWHERE, push: { enabled: false, times: ["18:00"] } });
    renderHook(() => useKeepPushDeviceFresh());
    await flush();
    expect(m.updateProfile).not.toHaveBeenCalled();
  });

  describe("when the app comes back into view", () => {
    function setVisibility(value: "visible" | "hidden") {
      Object.defineProperty(document, "visibilityState", { value, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }

    afterEach(() => {
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    });

    it("saves the time zone if it changed since the app started", async () => {
      const { rerender } = renderHook(() => useKeepPushDeviceFresh());
      await waitFor(() => expect(m.registerThisDevice).toHaveBeenCalled());
      // The saved zone no longer matches this device's zone.
      loaded({ timeZone: ELSEWHERE, push: { enabled: true, times: ["18:00"] } });
      rerender();
      setVisibility("hidden");
      expect(m.updateProfile).not.toHaveBeenCalled();

      setVisibility("visible");
      expect(m.updateProfile).toHaveBeenCalledWith({ reminders: { timeZone: HERE } });
    });

    it("doesn't save on a profile change alone, so two devices don't save over each other", async () => {
      const { rerender } = renderHook(() => useKeepPushDeviceFresh());
      await waitFor(() => expect(m.registerThisDevice).toHaveBeenCalled());
      loaded({ timeZone: ELSEWHERE, push: { enabled: true, times: ["18:00"] } });
      rerender();
      await flush();
      expect(m.updateProfile).not.toHaveBeenCalled();
    });

    it("leaves the time zone alone when it hasn't changed", async () => {
      renderHook(() => useKeepPushDeviceFresh());
      await waitFor(() => expect(m.registerThisDevice).toHaveBeenCalled());
      setVisibility("visible");
      expect(m.updateProfile).not.toHaveBeenCalled();
    });

    it("checks once the server's profile is back, when it came back into view without it", async () => {
      const { rerender } = renderHook(() => useKeepPushDeviceFresh());
      await waitFor(() => expect(m.registerThisDevice).toHaveBeenCalled());
      // Offline on return: only the cached copy, with the old zone.
      m.loadState = {
        status: "loaded",
        profile: { reminders: { timeZone: ELSEWHERE, push: { enabled: true, times: ["18:00"] } } },
        fromCache: true,
      };
      rerender();
      setVisibility("visible");
      expect(m.updateProfile).not.toHaveBeenCalled();

      // Back online.
      loaded({ timeZone: ELSEWHERE, push: { enabled: true, times: ["18:00"] } });
      rerender();
      await waitFor(() =>
        expect(m.updateProfile).toHaveBeenCalledWith({ reminders: { timeZone: HERE } }),
      );

      // Only once: a later profile change alone saves nothing.
      loaded({ timeZone: ELSEWHERE, push: { enabled: true, times: ["09:00"] } });
      rerender();
      await flush();
      expect(m.updateProfile).toHaveBeenCalledTimes(1);
    });

    it("does nothing before the server's profile loads", () => {
      m.loadState = { status: "loading" };
      renderHook(() => useKeepPushDeviceFresh());
      setVisibility("visible");
      expect(m.updateProfile).not.toHaveBeenCalled();
    });
  });

  it("runs again for a different athlete who signs in later", async () => {
    const { rerender } = renderHook(() => useKeepPushDeviceFresh());
    await waitFor(() => expect(m.registerThisDevice).toHaveBeenCalledTimes(1));
    m.uid = "athlete-3";
    m.readLocalDevice.mockReturnValue({ uid: "athlete-3", fid: "fid-3", lastUploadAt: 0 });
    rerender();
    await waitFor(() =>
      expect(m.registerThisDevice).toHaveBeenCalledWith("athlete-3", {
        force: false,
        fresh: false,
      }),
    );
  });
});

describe("useKeepPushDeviceFresh in the iPhone or iPad Home Screen app", () => {
  beforeEach(() => {
    m.isIosDevice.mockReturnValue(true);
    m.isStandalone.mockReturnValue(true);
    // Opted in from Safari: reminders on, but no device record here yet.
    m.readLocalDevice.mockReturnValue(null);
    m.isThisDeviceRegistered.mockReturnValue(false);
  });

  it("joins a device that already has permission, with no tap", async () => {
    renderHook(() => useKeepPushDeviceFresh());
    await waitFor(() =>
      expect(m.registerThisDevice).toHaveBeenCalledWith("athlete-1", {
        force: true,
        fresh: false,
      }),
    );
  });

  it("waits for a tap when permission isn't granted yet", async () => {
    vi.stubGlobal("Notification", { permission: "default" });
    renderHook(() => useKeepPushDeviceFresh());
    await flush();
    expect(m.registerThisDevice).not.toHaveBeenCalled();
  });

  it("doesn't join quietly when reminders are off", async () => {
    loaded({ timeZone: HERE, push: { enabled: false, times: ["18:00"] } });
    renderHook(() => useKeepPushDeviceFresh());
    await flush();
    expect(m.registerThisDevice).not.toHaveBeenCalled();
  });

  it("doesn't join quietly in a browser tab, or on other devices", async () => {
    m.isStandalone.mockReturnValue(false);
    const tab = renderHook(() => useKeepPushDeviceFresh());
    await flush();
    tab.unmount();

    m.isStandalone.mockReturnValue(true);
    m.isIosDevice.mockReturnValue(false);
    renderHook(() => useKeepPushDeviceFresh());
    await flush();

    expect(m.registerThisDevice).not.toHaveBeenCalled();
  });
});
