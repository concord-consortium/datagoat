// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReminderSettings } from "../types/profile";

const state = vi.hoisted(() => ({
  reminders: undefined as ReminderSettings | undefined,
  registeredHere: false,
  availability: "available" as string,
  calls: [] as string[],
  listeners: new Set<() => void>(),
}));

const updateProfile = vi.hoisted(() =>
  vi.fn(async (_partial: unknown) => {
    state.calls.push("updateProfile");
  }),
);
// Like the real one: saving the local record sends the change notice.
const registerThisDevice = vi.hoisted(() =>
  vi.fn(async (_uid: string, _options?: { force?: boolean; fresh?: boolean }) => {
    state.calls.push("register");
    state.registeredHere = true;
    state.listeners.forEach((listener) => listener());
    return "fid-1";
  }),
);

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "athlete-1" } }),
}));

vi.mock("../contexts/UserContext", () => ({
  useUser: () => ({
    loadState: { status: "loaded", profile: { reminders: state.reminders } },
    updateProfile,
  }),
}));

vi.mock("./pushDevice", () => ({
  registerThisDevice,
  isThisDeviceRegistered: () => state.registeredHere,
  onThisDeviceChange: (listener: () => void) => {
    state.listeners.add(listener);
    return () => state.listeners.delete(listener);
  },
  thisDeviceChanged: () => state.listeners.forEach((listener) => listener()),
}));

vi.mock("./pushSupport", () => ({
  pushAvailability: () => Promise.resolve(state.availability),
}));

vi.mock("../utils/logError", () => ({ logError: vi.fn() }));

import { usePushReminders } from "./usePushReminders";

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

function fakeNotification(permission: NotificationPermission, answer = permission) {
  const fake = {
    permission,
    requestPermission: vi.fn(async () => {
      state.calls.push("requestPermission");
      fake.permission = answer;
      return answer;
    }),
  };
  vi.stubGlobal("Notification", fake);
  return fake;
}

beforeEach(() => {
  state.reminders = undefined;
  state.registeredHere = false;
  state.availability = "available";
  state.calls = [];
  state.listeners.clear();
  vi.clearAllMocks();
  fakeNotification("default", "granted");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("usePushReminders state", () => {
  it("is off with 6 PM as the default time when nothing is saved", async () => {
    const { result } = renderHook(() => usePushReminders());
    await waitFor(() => expect(result.current.availability).toBe("available"));
    expect(result.current.state).toBe("off");
    expect(result.current.times).toEqual(["18:00"]);
    expect(result.current.timeZone).toBe(ZONE);
  });

  it("is on-here when reminders are on and this device is registered", () => {
    fakeNotification("granted");
    state.reminders = { timeZone: "America/Chicago", push: { enabled: true, times: ["09:00"] } };
    state.registeredHere = true;
    const { result } = renderHook(() => usePushReminders());
    expect(result.current.state).toBe("on-here");
    expect(result.current.times).toEqual(["09:00"]);
    expect(result.current.timeZone).toBe("America/Chicago");
  });

  it("is on-elsewhere when reminders are on but this device isn't registered", () => {
    state.reminders = { timeZone: ZONE, push: { enabled: true, times: ["18:00"] } };
    const { result } = renderHook(() => usePushReminders());
    expect(result.current.state).toBe("on-elsewhere");
  });

  it("is blocked when notifications are denied, whatever the profile says", () => {
    fakeNotification("denied");
    state.reminders = { timeZone: ZONE, push: { enabled: true, times: ["18:00"] } };
    state.registeredHere = true;
    const { result } = renderHook(() => usePushReminders());
    expect(result.current.state).toBe("blocked");
    expect(result.current.enabled).toBe(true);
  });

  it("reports reminders off for the athlete when blocked and off", () => {
    fakeNotification("denied");
    state.reminders = { timeZone: ZONE, push: { enabled: false, times: ["18:00"] } };
    const { result } = renderHook(() => usePushReminders());
    expect(result.current.state).toBe("blocked");
    expect(result.current.enabled).toBe(false);
  });

  it("can turn reminders off while notifications are blocked", () => {
    fakeNotification("denied");
    state.reminders = { timeZone: ZONE, push: { enabled: true, times: ["09:00"] } };
    const { result } = renderHook(() => usePushReminders());
    act(() => result.current.disable());
    expect(updateProfile).toHaveBeenCalledWith({
      reminders: { timeZone: ZONE, push: { enabled: false, times: ["09:00"] } },
    });
  });

  it("reads the permission again when the app becomes visible", () => {
    const fake = fakeNotification("default");
    const { result } = renderHook(() => usePushReminders());
    expect(result.current.state).toBe("off");
    fake.permission = "denied";
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current.state).toBe("blocked");
  });
});

describe("usePushReminders.enable", () => {
  it("asks for permission at once, then registers, then saves the default time", async () => {
    const { result } = renderHook(() => usePushReminders());
    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.enable();
    });
    // Asked before the first await, while the tap is still being handled.
    expect(Notification.requestPermission).toHaveBeenCalledTimes(1);
    await act(async () => {
      expect(await pending).toBe("enabled");
    });

    expect(state.calls).toEqual(["requestPermission", "register", "updateProfile"]);
    expect(registerThisDevice).toHaveBeenCalledWith("athlete-1", { fresh: true });
    expect(updateProfile).toHaveBeenCalledWith({
      reminders: { timeZone: ZONE, push: { enabled: true, times: ["18:00"] } },
    });
  });

  it("brings back the saved times when turned on again", async () => {
    state.reminders = {
      timeZone: ZONE,
      push: { enabled: false, times: ["09:00", "18:00"] },
    };
    const { result } = renderHook(() => usePushReminders());
    await act(async () => {
      await result.current.enable();
    });
    expect(updateProfile).toHaveBeenCalledWith({
      reminders: { timeZone: ZONE, push: { enabled: true, times: ["09:00", "18:00"] } },
    });
  });

  it("saves nothing and reports it when permission is denied", async () => {
    fakeNotification("default", "denied");
    const { result } = renderHook(() => usePushReminders());
    await act(async () => {
      expect(await result.current.enable()).toBe("denied");
    });
    expect(registerThisDevice).not.toHaveBeenCalled();
    expect(updateProfile).not.toHaveBeenCalled();
    expect(result.current.state).toBe("blocked");
  });

  it("saves nothing when the prompt is dismissed", async () => {
    fakeNotification("default", "default");
    const { result } = renderHook(() => usePushReminders());
    await act(async () => {
      expect(await result.current.enable()).toBe("dismissed");
    });
    expect(updateProfile).not.toHaveBeenCalled();
    expect(result.current.state).toBe("off");
  });

  it("doesn't turn reminders on when registration fails", async () => {
    registerThisDevice.mockRejectedValueOnce(new Error("timed out"));
    const { result } = renderHook(() => usePushReminders());
    await act(async () => {
      expect(await result.current.enable()).toBe("failed");
    });
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("ignores a second tap while the first is running", async () => {
    const { result } = renderHook(() => usePushReminders());
    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => {
      first = result.current.enable();
      second = result.current.enable();
    });
    await act(async () => {
      expect(await first).toBe("enabled");
      expect(await second).toBe("failed");
    });
    expect(Notification.requestPermission).toHaveBeenCalledTimes(1);
    expect(registerThisDevice).toHaveBeenCalledTimes(1);
  });
});

describe("usePushReminders.addThisDevice", () => {
  it("registers this device without changing the saved settings", async () => {
    state.reminders = { timeZone: ZONE, push: { enabled: true, times: ["09:00"] } };
    const { result } = renderHook(() => usePushReminders());
    await act(async () => {
      expect(await result.current.addThisDevice()).toBe("enabled");
    });
    expect(registerThisDevice).toHaveBeenCalledWith("athlete-1", { fresh: true });
    expect(updateProfile).not.toHaveBeenCalled();
  });
});

describe("usePushReminders.disable and setTimes", () => {
  beforeEach(() => {
    fakeNotification("granted");
    state.reminders = {
      timeZone: "America/Chicago",
      push: { enabled: true, times: ["09:00", "18:00"] },
    };
    state.registeredHere = true;
  });

  it("disable turns reminders off and keeps the times", async () => {
    const { result } = renderHook(() => usePushReminders());
    act(() => result.current.disable());
    expect(updateProfile).toHaveBeenCalledWith({
      reminders: {
        timeZone: "America/Chicago",
        push: { enabled: false, times: ["09:00", "18:00"] },
      },
    });
  });

  it("setTimes saves the times in order", async () => {
    const { result } = renderHook(() => usePushReminders());
    act(() => result.current.setTimes(["18:00", "09:00"]));
    expect(updateProfile).toHaveBeenCalledWith({
      reminders: {
        timeZone: "America/Chicago",
        push: { times: ["09:00", "18:00"] },
      },
    });
  });

  it("setTimes doesn't save enabled, so it can't undo a turn-off made on another device", () => {
    const { result } = renderHook(() => usePushReminders());
    act(() => result.current.setTimes(["09:00"]));
    const saved = updateProfile.mock.calls[0][0] as { reminders: { push: object } };
    expect(saved.reminders.push).not.toHaveProperty("enabled");
  });

  it("setTimes with no times turns reminders off", async () => {
    const { result } = renderHook(() => usePushReminders());
    act(() => result.current.setTimes([]));
    expect(updateProfile).toHaveBeenCalledWith({
      reminders: {
        timeZone: "America/Chicago",
        push: { enabled: false, times: ["09:00", "18:00"] },
      },
    });
  });

  it("logs a failed save", async () => {
    const { logError } = await import("../utils/logError");
    const error = new Error("permission-denied");
    updateProfile.mockRejectedValueOnce(error);
    const { result } = renderHook(() => usePushReminders());
    act(() => result.current.disable());
    await waitFor(() =>
      expect(logError).toHaveBeenCalledWith(error, { stage: "pushReminders.disable" }),
    );
  });

  it("doesn't wait for the server, so a slow save doesn't keep the controls busy", () => {
    updateProfile.mockReturnValueOnce(new Promise(() => {}));
    const { result } = renderHook(() => usePushReminders());
    act(() => result.current.setTimes(["09:00"]));
    expect(result.current.busy).toBe(false);
  });
});

describe("usePushReminders on an iPhone or iPad browser tab", () => {
  it("turning on saves the choice, with no permission prompt and no registration", async () => {
    state.availability = "needs-home-screen";
    // Safari tabs on iOS have no Notification API at all.
    vi.stubGlobal("Notification", undefined);
    const { result } = renderHook(() => usePushReminders());
    await waitFor(() => expect(result.current.availability).toBe("needs-home-screen"));

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.enable();
    });

    expect(outcome).toBe("enabled");
    expect(registerThisDevice).not.toHaveBeenCalled();
    expect(updateProfile).toHaveBeenCalledWith({
      reminders: { timeZone: ZONE, push: { enabled: true, times: ["18:00"] } },
    });
  });
});

describe("usePushReminders with two copies, like the banner and the Profile section", () => {
  beforeEach(() => {
    state.reminders = { timeZone: ZONE, push: { enabled: true, times: ["18:00"] } };
  });

  it("shows this device as registered in both after one registers it", async () => {
    const banner = renderHook(() => usePushReminders());
    const settings = renderHook(() => usePushReminders());
    // Let both finish their own checks, so only the notice can redraw them.
    await waitFor(() => expect(settings.result.current.availability).toBe("available"));
    await waitFor(() => expect(banner.result.current.availability).toBe("available"));
    expect(settings.result.current.state).toBe("on-elsewhere");

    await act(async () => {
      expect(await banner.result.current.addThisDevice()).toBe("enabled");
    });

    expect(banner.result.current.state).toBe("on-here");
    expect(settings.result.current.state).toBe("on-here");
  });

  it("shows blocked in both after one gets a Don't Allow", async () => {
    fakeNotification("default", "denied");
    const banner = renderHook(() => usePushReminders());
    const settings = renderHook(() => usePushReminders());
    await waitFor(() => expect(settings.result.current.availability).toBe("available"));
    await waitFor(() => expect(banner.result.current.availability).toBe("available"));

    await act(async () => {
      expect(await banner.result.current.addThisDevice()).toBe("denied");
    });

    expect(banner.result.current.state).toBe("blocked");
    expect(settings.result.current.state).toBe("blocked");
  });
});
