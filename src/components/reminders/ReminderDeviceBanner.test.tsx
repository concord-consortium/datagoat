// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PushReminders } from "../../notifications/usePushReminders";

const m = vi.hoisted(() => ({
  uid: "athlete-1" as string | null,
  ios: true,
  standalone: true,
  hook: null as unknown as PushReminders,
}));

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: m.uid === null ? null : { uid: m.uid } }),
}));
vi.mock("../../notifications/usePushReminders", () => ({
  usePushReminders: () => m.hook,
}));
vi.mock("../../notifications/pushSupport", () => ({
  isIosDevice: () => m.ios,
  isStandalone: () => m.standalone,
}));

import { ReminderDeviceBanner } from "./ReminderDeviceBanner";

const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1";

function setHook(overrides: Partial<PushReminders> = {}) {
  const state = overrides.state ?? "on-elsewhere";
  m.hook = {
    availability: "available",
    state,
    enabled: state === "on-here" || state === "on-elsewhere",
    times: ["18:00"],
    timeZone: "America/New_York",
    busy: false,
    enable: vi.fn(async () => "enabled" as const),
    addThisDevice: vi.fn(async () => "enabled" as const),
    disable: vi.fn(),
    setTimes: vi.fn(),
    ...overrides,
  };
}

const banner = () => screen.queryByText(/Your reminders are on\./);
const turnOn = () => screen.getByRole("button", { name: "Turn on" });

beforeEach(() => {
  m.uid = "athlete-1";
  m.ios = true;
  m.standalone = true;
  setHook();
  vi.stubGlobal("Notification", { permission: "default" });
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE_UA);
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ReminderDeviceBanner", () => {
  it("asks to allow notifications in the Home Screen app when reminders are on but this device isn't registered", () => {
    render(<ReminderDeviceBanner />);
    expect(banner()).toBeInTheDocument();
    expect(
      screen.getByText(/Allow notifications on this iPhone to start getting them\./),
    ).toBeInTheDocument();
  });

  it("says iPad on an iPad", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Safari/605.1.15",
    );
    render(<ReminderDeviceBanner />);
    expect(screen.getByText(/on this iPad/)).toBeInTheDocument();
  });

  it("Turn on adds this device", async () => {
    render(<ReminderDeviceBanner />);
    fireEvent.click(turnOn());
    expect(m.hook.addThisDevice).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText(/didn't work/)).toBeNull());
  });

  it("says so when Turn on fails", async () => {
    setHook({ addThisDevice: vi.fn(async () => "failed" as const) });
    render(<ReminderDeviceBanner />);
    fireEvent.click(turnOn());
    expect(await screen.findByText(/That didn't work/)).toBeInTheDocument();
  });

  it("disables Turn on while an action runs", () => {
    setHook({ busy: true });
    render(<ReminderDeviceBanner />);
    expect(turnOn()).toBeDisabled();
  });

  it("Not now hides it, and it stays hidden for that athlete on this device", () => {
    const { unmount } = render(<ReminderDeviceBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(banner()).toBeNull();
    unmount();

    render(<ReminderDeviceBanner />);
    expect(banner()).toBeNull();
  });

  it("still shows for another athlete after one dismissed it", () => {
    localStorage.setItem("reminderBannerDismissed:athlete-1", "1");
    m.uid = "athlete-2";
    render(<ReminderDeviceBanner />);
    expect(banner()).toBeInTheDocument();
  });

  it.each([
    ["a browser tab", () => (m.standalone = false)],
    ["a device that isn't an iPhone or iPad", () => (m.ios = false)],
    ["signed out", () => (m.uid = null)],
    ["reminders off", () => setHook({ state: "off" })],
    ["this device already getting them", () => setHook({ state: "on-here" })],
    ["notifications blocked", () => setHook({ state: "blocked" })],
    ["push not available", () => setHook({ availability: "unsupported" })],
    ["the check still running", () => setHook({ availability: null })],
    ["permission already granted (the app joins without a tap)", () =>
      vi.stubGlobal("Notification", { permission: "granted" })],
  ])("doesn't show with %s", (_label, arrange) => {
    arrange();
    render(<ReminderDeviceBanner />);
    expect(banner()).toBeNull();
  });
});
