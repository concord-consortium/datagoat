// The Daily Reminders section of the Profile form. It sits inside the form
// for its place on the screen, but isn't part of it: none of its controls are
// registered with the form, so autosave and the onboarding submit never see
// them. It saves through usePushReminders, and every button is type="button".
import { useId, useRef, useState, type ChangeEvent } from "react";
import clsx from "clsx";
import type { ReminderTime } from "../../types/profile";
import { usePushReminders, type EnableResult } from "../../notifications/usePushReminders";
import { isAndroidBrowserTab } from "../../notifications/pushSupport";
import { TEST_REMINDERS_IN_THIS_BUILD } from "../../notifications/testReminder";
import common from "../common.module.css";
import buttons from "../form/buttons.module.css";
import fields from "../form/fields.module.css";
import css from "./ReminderSettings.module.css";
import { TestReminderButtons } from "./TestReminderButtons";

const TIME_OPTIONS: { value: ReminderTime; label: string }[] = [
  { value: "09:00", label: "9:00 AM" },
  { value: "18:00", label: "6:00 PM" },
];

// "America/New_York" reads better as "America/New York".
function readableTimeZone(timeZone: string): string {
  return timeZone.replace(/_/g, " ");
}

export function ReminderSettings({ onboarding }: { onboarding: boolean }) {
  const reminders = usePushReminders();
  const { availability, state, times, timeZone, busy } = reminders;
  // Why the last try to turn on didn't work, when the section should say so.
  const [problem, setProblem] = useState<"failed" | "dismissed" | null>(null);
  // True from the tap until enable or addThisDevice finishes. Registering
  // can take a while on a slow connection, so the section shows it's working.
  const [turningOn, setTurningOn] = useState(false);
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Checked once: a tab doesn't become the installed app.
  const [androidTab] = useState(isAndroidBrowserTab);

  // While turning on, the switch already shows on.
  const on = reminders.enabled || turningOn;
  // With notifications blocked here, the athlete can't turn reminders on from
  // this device, but can still turn them off and change the times.
  const cantTurnOn = state === "blocked" && !on;

  // "denied" needs no message here: it shows the blocked message through
  // `state`. A dismissed prompt gets one, since otherwise the switch just goes
  // back to off. Some browsers show only a small icon instead of a prompt, or
  // stop asking after a few dismissals, so the athlete may not have seen one.
  //
  // `focusOnSuccess` moves focus to the heading when it works, for a control
  // that the change removes, so keyboard and screen reader focus isn't lost.
  function turnOn(action: () => Promise<EnableResult>, { focusOnSuccess = false } = {}) {
    setProblem(null);
    setTurningOn(true);
    void action().then((result) => {
      setTurningOn(false);
      setProblem(result === "failed" || result === "dismissed" ? result : null);
      if (result === "enabled" && focusOnSuccess) headingRef.current?.focus();
    });
  }

  // aria-disabled, not disabled, while it works: a disabled button loses
  // focus. So a tap then must be ignored here.
  function onAddThisDevice() {
    if (busy || turningOn) return;
    turnOn(reminders.addThisDevice, { focusOnSuccess: true });
  }

  // The switch uses aria-disabled, not disabled, for the same reason as the
  // button below: a disabled control loses focus, for example while turning
  // on, or when the athlete blocks notifications at the prompt. So changes
  // then are ignored here, and the switch keeps its shown state.
  function onToggle(event: ChangeEvent<HTMLInputElement>) {
    if (busy || turningOn || cantTurnOn) return;
    if (event.target.checked) {
      turnOn(reminders.enable);
    } else {
      setProblem(null);
      reminders.disable();
    }
  }

  function onTimeChange(time: ReminderTime, checked: boolean) {
    reminders.setTimes(checked ? [...times, time] : times.filter((t) => t !== time));
  }

  return (
    <div
      role="group"
      className={clsx(fields.fieldWrap, css.section)}
      aria-labelledby={headingId}
    >
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className={clsx(fields.fieldLabel, css.heading)}
      >
        Daily Reminders
      </h2>
      <p className={css.text}>
        Get a reminder to log your metrics. (Skips days when nothing is due or
        everything has been logged.)
      </p>

      {(availability === "unsupported" || availability === "not-configured") && (
        <p className={css.text}>Reminders aren't available in this browser.</p>
      )}

      {(availability === "available" || availability === "needs-home-screen") && (
        <>
          {/* An iPhone or iPad browser tab has no push. The switch saves the
              athlete's choice, and the Home Screen app adds the device. */}
          {availability === "needs-home-screen" && (
            <p className={css.text}>
              On iPhone and iPad, reminders work only in the Home Screen app. Tap
              Share, then Add to Home Screen, and open DataGOAT from there.
              {onboarding && " You can do this after you finish setting up."}
            </p>
          )}

          {/* Push works in an Android tab too, so the switch works here. The
              installed app has its own notification setting in Android, so
              reminders there are less likely to be blocked without a sign. */}
          {availability === "available" && androidTab && (
            <p className={css.text}>
              On Android, reminders work best in the Home screen app. In your
              browser's menu, choose the option to install DataGOAT or add it to
              your Home screen, then open DataGOAT from there.
              {onboarding && " You can do this after you finish setting up."}
            </p>
          )}

          {onboarding && (
            <p className={css.text}>Reminders start once you finish setting up.</p>
          )}

          <label className={css.switchRow}>
            <input
              type="checkbox"
              role="switch"
              className={css.switch}
              checked={on}
              aria-disabled={busy || turningOn || cantTurnOn}
              onChange={onToggle}
            />
            <span>Send me reminders</span>
          </label>

          {turningOn && (
            <p className={css.text} role="status">
              Turning on reminders…
            </p>
          )}

          {cantTurnOn && (
            <p className={css.text} role="status">
              Notifications are blocked for DataGOAT. Turn them on in your device or
              browser settings, then try again.
            </p>
          )}

          {state === "blocked" && on && (
            <p className={css.text} role="status">
              Reminders are on, but notifications are blocked for DataGOAT on this
              device. To get them here, turn notifications on in your device or
              browser settings.
            </p>
          )}

          {problem === "failed" && state !== "blocked" && (
            <p className={css.text} role="status">
              Reminders couldn't be turned on. Check your connection, then try again.
            </p>
          )}

          {problem === "dismissed" && state !== "blocked" && (
            <p className={css.text} role="status">
              Notifications weren't turned on. Try again and choose Allow. If no
              prompt shows, check that notifications are on for this browser in your
              device settings.
            </p>
          )}

          <fieldset className={css.times} disabled={!on || busy}>
            <legend className={common.visuallyHidden}>Reminder times</legend>
            <div className={css.timesRow}>
              {TIME_OPTIONS.map((option) => (
                <label key={option.value} className={css.checkRow}>
                  <input
                    type="checkbox"
                    className={css.check}
                    checked={on && times.includes(option.value)}
                    onChange={(event) => onTimeChange(option.value, event.target.checked)}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {on && !turningOn && (
            <p className={css.note}>Times are in {readableTimeZone(timeZone)}.</p>
          )}

          {/* Staging builds only, and only when this device gets reminders. */}
          {TEST_REMINDERS_IN_THIS_BUILD &&
            availability === "available" &&
            state === "on-here" &&
            !turningOn && <TestReminderButtons />}

          {/* Stays while adding this device, so the button keeps focus. */}
          {availability === "available" && state === "on-elsewhere" && (
            <div className={css.elsewhere}>
              <p className={css.text}>
                Reminders are on, but this device isn't getting them yet.
              </p>
              <button
                type="button"
                className={clsx(buttons.ctaBtn, buttons.ctaBtnSecondary)}
                aria-disabled={busy || turningOn}
                onClick={onAddThisDevice}
              >
                Get them on this device
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
