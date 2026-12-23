// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PushReminders } from "../../notifications/usePushReminders";

const hook = vi.hoisted(() => ({ value: null as unknown as PushReminders }));

vi.mock("../../notifications/usePushReminders", () => ({
  usePushReminders: () => hook.value,
}));

const build = vi.hoisted(() => ({ staging: false }));

vi.mock("../../notifications/testReminder", () => ({
  get TEST_REMINDERS_IN_THIS_BUILD() {
    return build.staging;
  },
  sendTestReminder: vi.fn(),
}));

const device = vi.hoisted(() => ({ androidTab: false }));

vi.mock("../../notifications/pushSupport", () => ({
  isAndroidBrowserTab: () => device.androidTab,
}));

import { ReminderSettings } from "./ReminderSettings";

function setHook(overrides: Partial<PushReminders> = {}) {
  const state = overrides.state ?? "off";
  hook.value = {
    availability: "available",
    state,
    // On for the athlete when this device gets them or another one does.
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

const onSubmit = vi.fn((event: Event) => event.preventDefault());

function renderSection({ onboarding = false } = {}) {
  // Inside a form, like on the Profile screen, to check nothing submits it.
  return render(
    <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
      <ReminderSettings onboarding={onboarding} />
    </form>,
  );
}

const reminderSwitch = () => screen.getByRole("switch", { name: "Send me reminders" });
const timeBox = (name: string) => screen.getByRole("checkbox", { name });

beforeEach(() => {
  vi.clearAllMocks();
  build.staging = false;
  device.androidTab = false;
  setHook();
});

describe("ReminderSettings by availability", () => {
  it("shows the switch and times when push is available", () => {
    renderSection();
    expect(screen.getByRole("group", { name: "Daily Reminders" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Get a reminder to log your metrics. (Skips days when nothing is due or everything has been logged.)",
      ),
    ).toBeInTheDocument();
    expect(reminderSwitch()).toBeInTheDocument();
    expect(timeBox("9:00 AM")).toBeInTheDocument();
    expect(timeBox("6:00 PM")).toBeInTheDocument();
  });

  it("shows the switch and times with the Home Screen note on an iPhone or iPad browser tab", () => {
    setHook({ availability: "needs-home-screen" });
    renderSection();
    expect(
      screen.getByText(
        /On iPhone and iPad, reminders work only in the Home Screen app\. Tap Share, then Add to Home Screen, and open DataGOAT from there\./,
      ),
    ).toBeInTheDocument();
    expect(reminderSwitch()).toBeInTheDocument();
    expect(timeBox("9:00 AM")).toBeInTheDocument();
  });

  it("on an iPhone or iPad browser tab with reminders on, offers no 'this device' button", () => {
    // The tab can't get push, so reminders being on always reads as
    // "on, but not on this device" there.
    setHook({ availability: "needs-home-screen", state: "on-elsewhere" });
    renderSection();
    expect(reminderSwitch()).toBeChecked();
    expect(screen.queryByRole("button", { name: "Get them on this device" })).toBeNull();
    expect(screen.queryByText(/isn't getting them yet/)).toBeNull();
    expect(screen.getByText(/Times are in/)).toBeInTheDocument();
  });

  it("turning on from an iPhone or iPad browser tab calls enable", () => {
    setHook({ availability: "needs-home-screen" });
    renderSection();
    fireEvent.click(reminderSwitch());
    expect(hook.value.enable).toHaveBeenCalledTimes(1);
  });

  it("suggests the Home screen app in an Android browser tab, with the switch working", () => {
    device.androidTab = true;
    renderSection();
    expect(
      screen.getByText(
        /On Android, reminders work best in the Home screen app\. In your browser's menu, choose the option to install DataGOAT or add it to your Home screen, then open DataGOAT from there\./,
      ),
    ).toBeInTheDocument();
    fireEvent.click(reminderSwitch());
    expect(hook.value.enable).toHaveBeenCalledTimes(1);
  });

  it("shows no Android note elsewhere", () => {
    renderSection();
    expect(screen.queryByText(/On Android/)).toBeNull();
  });

  it("shows no Android note when reminders aren't available", () => {
    device.androidTab = true;
    setHook({ availability: "unsupported" });
    renderSection();
    expect(screen.queryByText(/On Android/)).toBeNull();
  });

  it.each(["unsupported", "not-configured"] as const)(
    "says reminders aren't available when %s",
    (availability) => {
      setHook({ availability });
      renderSection();
      expect(screen.getByText("Reminders aren't available in this browser.")).toBeInTheDocument();
      expect(screen.queryByRole("switch")).toBeNull();
    },
  );

  it("shows only the heading while the check runs", () => {
    setHook({ availability: null });
    renderSection();
    expect(screen.getByRole("group", { name: "Daily Reminders" })).toBeInTheDocument();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText(/aren't available/)).toBeNull();
  });
});

describe("ReminderSettings onboarding lines", () => {
  it("says reminders start after setup, during onboarding only", () => {
    const { unmount } = renderSection({ onboarding: true });
    expect(screen.getByText("Reminders start once you finish setting up.")).toBeInTheDocument();
    unmount();
    renderSection({ onboarding: false });
    expect(screen.queryByText("Reminders start once you finish setting up.")).toBeNull();
  });

  it("adds 'after you finish setting up' to the iPhone how-to during onboarding", () => {
    setHook({ availability: "needs-home-screen" });
    renderSection({ onboarding: true });
    expect(screen.getByText(/You can do this after you finish setting up\./)).toBeInTheDocument();
  });

  it("adds 'after you finish setting up' to the Android note during onboarding", () => {
    device.androidTab = true;
    renderSection({ onboarding: true });
    expect(
      screen.getByText(/your Home screen, then open DataGOAT from there\. You can do this after you finish setting up\./),
    ).toBeInTheDocument();
  });
});

describe("ReminderSettings states", () => {
  it("off: the switch is off and the times are disabled", () => {
    renderSection();
    expect(reminderSwitch()).not.toBeChecked();
    expect(timeBox("9:00 AM")).toBeDisabled();
    expect(timeBox("6:00 PM")).toBeDisabled();
    expect(screen.queryByText(/Times are in/)).toBeNull();
  });

  it("on-here: the switch is on, the saved times are checked, and the time zone shows", () => {
    setHook({ state: "on-here", times: ["09:00"] });
    renderSection();
    expect(reminderSwitch()).toBeChecked();
    expect(timeBox("9:00 AM")).toBeChecked();
    expect(timeBox("6:00 PM")).not.toBeChecked();
    expect(timeBox("6:00 PM")).toBeEnabled();
    expect(screen.getByText("Times are in America/New York.")).toBeInTheDocument();
  });

  it("on-elsewhere: the switch is on, and a button adds this device", () => {
    const addThisDevice = vi.fn(async () => "enabled" as const);
    setHook({ state: "on-elsewhere", addThisDevice });
    renderSection();
    expect(reminderSwitch()).toBeChecked();
    expect(
      screen.getByText("Reminders are on, but this device isn't getting them yet."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Get them on this device" }));

    expect(addThisDevice).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("blocked and off: explains how to unblock, with the switch off and disabled", () => {
    setHook({ state: "blocked" });
    renderSection();
    expect(screen.getByText(/^Notifications are blocked for DataGOAT/)).toBeInTheDocument();
    expect(screen.queryByText(/^Reminders are on, but notifications are blocked/)).toBeNull();
    expect(reminderSwitch()).not.toBeChecked();
    expect(reminderSwitch()).toHaveAttribute("aria-disabled", "true");
    expect(timeBox("6:00 PM")).toBeDisabled();
  });

  it("blocked but on for the athlete: shows on, and says this device can't show them", () => {
    setHook({ state: "blocked", enabled: true });
    renderSection();
    expect(
      screen.getByText(/^Reminders are on, but notifications are blocked for DataGOAT/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Notifications are blocked for DataGOAT/)).toBeNull();
    expect(reminderSwitch()).toBeChecked();
    expect(reminderSwitch()).toHaveAttribute("aria-disabled", "false");
    expect(timeBox("6:00 PM")).toBeChecked();
    expect(timeBox("6:00 PM")).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Get them on this device" })).toBeNull();
  });

  it("disables the switch while an action runs, and ignores changes then", () => {
    const enable = vi.fn(async () => "enabled" as const);
    setHook({ busy: true, enable });
    renderSection();
    expect(reminderSwitch()).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(reminderSwitch());

    expect(enable).not.toHaveBeenCalled();
    expect(reminderSwitch()).not.toBeChecked();
  });

  it("ignores the switch when notifications are blocked and reminders are off", () => {
    const enable = vi.fn(async () => "enabled" as const);
    setHook({ state: "blocked", enable });
    renderSection();

    fireEvent.click(reminderSwitch());

    expect(enable).not.toHaveBeenCalled();
    expect(reminderSwitch()).not.toBeChecked();
  });

  it("keeps focus on the switch while turning on, and after the prompt is blocked", async () => {
    let finish!: (result: "denied") => void;
    const enable = vi.fn(() => new Promise<"denied">((resolve) => (finish = resolve)));
    setHook({ enable });
    const { rerender } = renderSection();
    reminderSwitch().focus();

    fireEvent.click(reminderSwitch());
    expect(reminderSwitch()).toHaveAttribute("aria-disabled", "true");
    expect(reminderSwitch()).toHaveFocus();

    // Blocking at the prompt makes the state "blocked", so the switch can't turn on.
    setHook({ state: "blocked", enable });
    finish("denied");
    rerender(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <ReminderSettings onboarding={false} />
      </form>,
    );
    await waitFor(() => expect(screen.queryByText("Turning on reminders…")).toBeNull());
    expect(reminderSwitch()).toHaveAttribute("aria-disabled", "true");
    expect(reminderSwitch()).toHaveFocus();
  });
});

describe("ReminderSettings actions", () => {
  it("blocked but on for the athlete: turning the switch off calls disable", () => {
    setHook({ state: "blocked", enabled: true });
    renderSection();
    fireEvent.click(reminderSwitch());
    expect(hook.value.disable).toHaveBeenCalledTimes(1);
    expect(hook.value.enable).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("blocked but on for the athlete: the times can still change", () => {
    setHook({ state: "blocked", enabled: true, times: ["18:00"] });
    renderSection();
    fireEvent.click(timeBox("9:00 AM"));
    expect(hook.value.setTimes).toHaveBeenCalledWith(["18:00", "09:00"]);
  });

  it("turning the switch on calls enable, without submitting the form", async () => {
    renderSection();
    fireEvent.click(reminderSwitch());
    expect(hook.value.enable).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText(/couldn't be turned on/)).toBeNull());
  });

  it("shows the switch on and says it's working until enable finishes", async () => {
    let finish!: (result: "enabled") => void;
    const enable = vi.fn(() => new Promise<"enabled">((resolve) => (finish = resolve)));
    setHook({ enable });
    const { rerender } = renderSection();

    fireEvent.click(reminderSwitch());
    setHook({ enable, busy: true });
    rerender(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <ReminderSettings onboarding={false} />
      </form>,
    );

    expect(reminderSwitch()).toBeChecked();
    expect(screen.getByText("Turning on reminders…")).toBeInTheDocument();
    expect(screen.queryByText(/Times are in/)).toBeNull();

    finish("enabled");
    await waitFor(() => expect(screen.queryByText("Turning on reminders…")).toBeNull());
  });

  it("says it's working while adding this device, and keeps the button for focus", async () => {
    let finish!: (result: "enabled") => void;
    const addThisDevice = vi.fn(() => new Promise<"enabled">((resolve) => (finish = resolve)));
    setHook({ state: "on-elsewhere", addThisDevice });
    renderSection();
    const button = screen.getByRole("button", { name: "Get them on this device" });
    button.focus();

    fireEvent.click(button);

    expect(screen.getByText("Turning on reminders…")).toBeInTheDocument();
    expect(button).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveFocus();

    finish("enabled");
    await waitFor(() => expect(screen.queryByText("Turning on reminders…")).toBeNull());
  });

  it("ignores another tap while adding this device", () => {
    const addThisDevice = vi.fn(() => new Promise<"enabled">(() => {}));
    setHook({ state: "on-elsewhere", addThisDevice });
    renderSection();
    const button = screen.getByRole("button", { name: "Get them on this device" });

    fireEvent.click(button);
    fireEvent.click(button);

    expect(addThisDevice).toHaveBeenCalledTimes(1);
  });

  it("moves focus to the heading once this device is added", async () => {
    setHook({ state: "on-elsewhere" });
    renderSection();
    const button = screen.getByRole("button", { name: "Get them on this device" });
    button.focus();

    fireEvent.click(button);

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Daily Reminders" })).toHaveFocus(),
    );
  });

  it("keeps focus on the button when adding this device fails", async () => {
    setHook({ state: "on-elsewhere", addThisDevice: vi.fn(async () => "failed" as const) });
    renderSection();
    const button = screen.getByRole("button", { name: "Get them on this device" });
    button.focus();

    fireEvent.click(button);

    expect(await screen.findByText(/couldn't be turned on/)).toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("goes back to off with the failure message when turning on fails", async () => {
    setHook({ enable: vi.fn(async () => "failed" as const) });
    renderSection();
    fireEvent.click(reminderSwitch());
    expect(await screen.findByText(/couldn't be turned on/)).toBeInTheDocument();
    expect(reminderSwitch()).not.toBeChecked();
    expect(screen.queryByText("Turning on reminders…")).toBeNull();
  });

  it("shows no failure message when permission is denied", async () => {
    const enable = vi.fn(async () => "denied" as const);
    setHook({ enable });
    renderSection();
    fireEvent.click(reminderSwitch());
    await waitFor(() => expect(enable).toHaveBeenCalled());
    expect(screen.queryByText(/couldn't be turned on/)).toBeNull();
    expect(screen.queryByText(/weren't turned on/)).toBeNull();
  });

  it("explains a dismissed prompt, with the switch back off", async () => {
    setHook({ enable: vi.fn(async () => "dismissed" as const) });
    renderSection();
    fireEvent.click(reminderSwitch());
    expect(await screen.findByText(/Notifications weren't turned on/)).toBeInTheDocument();
    expect(reminderSwitch()).not.toBeChecked();
    expect(screen.queryByText(/couldn't be turned on/)).toBeNull();
  });

  it("explains a dismissed prompt when adding this device", async () => {
    setHook({ state: "on-elsewhere", addThisDevice: vi.fn(async () => "dismissed" as const) });
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "Get them on this device" }));
    expect(await screen.findByText(/Notifications weren't turned on/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Get them on this device" })).toBeInTheDocument();
  });

  it("clears the dismissed message on the next try", async () => {
    let finish!: (result: "enabled") => void;
    const enable = vi
      .fn<() => Promise<"dismissed" | "enabled">>()
      .mockResolvedValueOnce("dismissed")
      .mockImplementationOnce(() => new Promise<"enabled">((resolve) => (finish = resolve)));
    setHook({ enable });
    renderSection();
    fireEvent.click(reminderSwitch());
    expect(await screen.findByText(/Notifications weren't turned on/)).toBeInTheDocument();

    fireEvent.click(reminderSwitch());
    expect(screen.queryByText(/Notifications weren't turned on/)).toBeNull();
    finish("enabled");
    await waitFor(() => expect(screen.queryByText("Turning on reminders…")).toBeNull());
  });

  it("turning the switch off calls disable", () => {
    setHook({ state: "on-here" });
    renderSection();
    fireEvent.click(reminderSwitch());
    expect(hook.value.disable).toHaveBeenCalledTimes(1);
  });

  it("checking a time adds it", () => {
    setHook({ state: "on-here", times: ["18:00"] });
    renderSection();
    fireEvent.click(timeBox("9:00 AM"));
    expect(hook.value.setTimes).toHaveBeenCalledWith(["18:00", "09:00"]);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("unchecking the last time sends an empty list, which turns reminders off", () => {
    setHook({ state: "on-here", times: ["18:00"] });
    renderSection();
    fireEvent.click(timeBox("6:00 PM"));
    expect(hook.value.setTimes).toHaveBeenCalledWith([]);
  });
});

describe("ReminderSettings test reminder buttons", () => {
  const testButton = () => screen.queryByRole("button", { name: "Send me a test reminder now" });

  it("show in a staging build when this device gets reminders", () => {
    build.staging = true;
    setHook({ state: "on-here" });
    renderSection();
    expect(testButton()).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Send me a test reminder in 15 seconds" }),
    ).toBeInTheDocument();
    expect(screen.getByText("For testing on staging only.")).toBeInTheDocument();
  });

  it("never show in other builds", () => {
    setHook({ state: "on-here" });
    renderSection();
    expect(testButton()).toBeNull();
  });

  it.each([
    ["reminders off", { state: "off" as const }],
    ["another device only", { state: "on-elsewhere" as const }],
    ["an iPhone browser tab", { availability: "needs-home-screen" as const, state: "on-elsewhere" as const }],
  ])("don't show with %s", (_label, overrides) => {
    build.staging = true;
    setHook(overrides);
    renderSection();
    expect(testButton()).toBeNull();
  });
});
