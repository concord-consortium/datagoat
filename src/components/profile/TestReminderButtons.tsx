// Staging only: lets testers send themselves a reminder at will, now or in
// 15 seconds (time to close the app and check the badge).
import { useState } from "react";
import clsx from "clsx";
import {
  sendTestReminder,
  type TestReminderDelay,
  type TestReminderResult,
} from "../../notifications/testReminder";
import buttons from "../form/buttons.module.css";
import css from "./ReminderSettings.module.css";

type Status = "idle" | "sending-now" | "waiting" | TestReminderResult;

const MESSAGES: Record<Exclude<Status, "idle">, string> = {
  "sending-now": "Sending a test reminder…",
  waiting: "A test reminder will arrive in about 15 seconds. You can close the app now.",
  sent: "Test reminder sent.",
  "no-device":
    "No device got the test reminder. Turn Daily Reminders off and on again on this device, then try again.",
  "rest-day": "No reminder sent: nothing is due today. Daily reminders skip rest days too.",
  "all-logged":
    "No reminder sent: you've logged everything due today. Daily reminders skip that day too.",
  "too-soon": "Wait a few seconds, then try again.",
  failed: "The test reminder couldn't be sent. Check your connection, then try again.",
};

export function TestReminderButtons() {
  const [status, setStatus] = useState<Status>("idle");
  const pending = status === "sending-now" || status === "waiting";

  function send(delaySeconds: TestReminderDelay) {
    setStatus(delaySeconds === 0 ? "sending-now" : "waiting");
    void sendTestReminder(delaySeconds).then(setStatus);
  }

  return (
    <div className={css.testTools}>
      <button
        type="button"
        className={clsx(buttons.ctaBtn, buttons.ctaBtnSecondary)}
        disabled={pending}
        onClick={() => send(0)}
      >
        Send me a test reminder now
      </button>
      <button
        type="button"
        className={clsx(buttons.ctaBtn, buttons.ctaBtnSecondary)}
        disabled={pending}
        onClick={() => send(15)}
      >
        Send me a test reminder in 15 seconds
      </button>
      <p className={css.note}>For testing on staging only.</p>
      {status !== "idle" && (
        <p className={css.text} role="status">
          {MESSAGES[status]}
        </p>
      )}
    </div>
  );
}
