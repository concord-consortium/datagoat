// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TestReminderResult } from "../../notifications/testReminder";

const send = vi.hoisted(() => vi.fn());

vi.mock("../../notifications/testReminder", () => ({ sendTestReminder: send }));

import { TestReminderButtons } from "./TestReminderButtons";

const now = () => screen.getByRole("button", { name: "Send me a test reminder now" });
const later = () => screen.getByRole("button", { name: "Send me a test reminder in 15 seconds" });

function pendingSend() {
  let finish!: (result: TestReminderResult) => void;
  send.mockReturnValueOnce(new Promise<TestReminderResult>((resolve) => (finish = resolve)));
  return (result: TestReminderResult) => finish(result);
}

const onSubmit = vi.fn((event: Event) => event.preventDefault());

beforeEach(() => {
  vi.clearAllMocks();
  render(
    <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
      <TestReminderButtons />
    </form>,
  );
});

describe("TestReminderButtons", () => {
  it("sends now, says so, and doesn't submit the form", async () => {
    const finish = pendingSend();
    fireEvent.click(now());

    expect(send).toHaveBeenCalledWith(0);
    expect(screen.getByText("Sending a test reminder…")).toBeInTheDocument();
    expect(now()).toBeDisabled();
    expect(later()).toBeDisabled();
    expect(onSubmit).not.toHaveBeenCalled();

    finish("sent");
    expect(await screen.findByText("Test reminder sent.")).toBeInTheDocument();
    expect(now()).toBeEnabled();
  });

  it("sends in 15 seconds and says the app can be closed", async () => {
    const finish = pendingSend();
    fireEvent.click(later());

    expect(send).toHaveBeenCalledWith(15);
    expect(screen.getByText(/arrive in about 15 seconds\. You can close the app now\./)).toBeInTheDocument();

    finish("sent");
    expect(await screen.findByText("Test reminder sent.")).toBeInTheDocument();
  });

  it.each([
    ["rest-day", "No reminder sent: nothing is due today. Daily reminders skip rest days too."],
    [
      "all-logged",
      "No reminder sent: you've logged everything due today. Daily reminders skip that day too.",
    ],
    [
      "no-device",
      "No device got the test reminder. Turn Daily Reminders off and on again on this device, then try again.",
    ],
  ] as const)("says why nothing was sent (%s)", async (result, text) => {
    pendingSend()(result);
    fireEvent.click(now());
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("asks to wait when tests come too fast", async () => {
    pendingSend()("too-soon");
    fireEvent.click(now());
    expect(await screen.findByText("Wait a few seconds, then try again.")).toBeInTheDocument();
  });

  it("says so when the send fails", async () => {
    pendingSend()("failed");
    fireEvent.click(now());
    expect(await screen.findByText(/couldn't be sent/)).toBeInTheDocument();
  });

  it("shows the staging-only line", () => {
    expect(screen.getByText("For testing on staging only.")).toBeInTheDocument();
  });
});
