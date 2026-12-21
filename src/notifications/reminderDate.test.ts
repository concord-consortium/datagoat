import { describe, expect, it } from "vitest";
import { localParts } from "../../functions/src/reminders/dueReminders";
import { midnightOf, reminderLocalDate } from "./reminderDate";

describe("reminderLocalDate", () => {
  const cases: [string, string][] = [
    ["2027-01-15T14:00:00Z", "America/New_York"],
    // Just before and after midnight in New York.
    ["2027-01-16T04:59:00Z", "America/New_York"],
    ["2027-01-16T05:00:00Z", "America/New_York"],
    // Half-hour zone: midnight in India is 18:30 UTC.
    ["2027-01-15T18:29:00Z", "Asia/Kolkata"],
    ["2027-01-15T18:30:00Z", "Asia/Kolkata"],
    // 45-minute zone, ahead of UTC across the date line.
    ["2027-01-15T11:00:00Z", "Pacific/Chatham"],
    ["2027-06-30T23:59:00Z", "UTC"],
  ];

  it.each(cases)("matches the server at %s in %s", (instant, timeZone) => {
    const now = new Date(instant);
    expect(reminderLocalDate(now, timeZone)).toBe(localParts(now, timeZone)?.date);
  });

  it("gives the date in the reminder time zone, not the device's", () => {
    const now = new Date("2027-01-15T18:30:00Z");
    expect(reminderLocalDate(now, "Asia/Kolkata")).toBe("2027-01-16");
    expect(reminderLocalDate(now, "America/Los_Angeles")).toBe("2027-01-15");
  });

  it("is null for a missing or unknown time zone", () => {
    const now = new Date("2027-01-15T14:00:00Z");
    expect(reminderLocalDate(now, undefined)).toBeNull();
    expect(reminderLocalDate(now, "")).toBeNull();
    expect(reminderLocalDate(now, "Not/A_Zone")).toBeNull();
  });
});

describe("midnightOf", () => {
  it("is local midnight on that date", () => {
    const d = midnightOf("2027-01-05");
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2027, 0, 5, 0]);
  });
});
