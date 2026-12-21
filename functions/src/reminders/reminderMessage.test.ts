import { describe, expect, it } from "vitest";
import { buildReminderMessage, REMINDER_BODY, type ReminderContext } from "./reminderMessage";

const context: ReminderContext = {
  uid: "u1",
  profile: {},
  time: "18:00",
  localDate: "2027-01-15",
  allLogged: false,
};

describe("buildReminderMessage", () => {
  it("sends the daily line, linking to the Log page", async () => {
    expect(await buildReminderMessage(context)).toEqual({
      title: "DataGOAT",
      body: REMINDER_BODY,
      link: "/log",
    });
  });

  it("sends nothing when the day is fully logged", async () => {
    expect(await buildReminderMessage({ ...context, allLogged: true })).toBeNull();
  });
});
