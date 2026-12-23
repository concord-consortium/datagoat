import { describe, expect, it } from "vitest";
import { dueTimes, localParts, type ReminderProfile, type ReminderTime } from "./dueReminders";

function profile(overrides: {
  timeZone?: unknown;
  enabled?: unknown;
  times?: unknown;
  profileComplete?: unknown;
  trackingSetupComplete?: unknown;
  dueWeekdays?: unknown;
} = {}): ReminderProfile {
  return {
    profileComplete: "profileComplete" in overrides ? overrides.profileComplete : true,
    trackingSetupComplete:
      "trackingSetupComplete" in overrides ? overrides.trackingSetupComplete : true,
    reminders: {
      timeZone: "timeZone" in overrides ? overrides.timeZone : "America/New_York",
      push: {
        enabled: "enabled" in overrides ? overrides.enabled : true,
        times: "times" in overrides ? overrides.times : ["09:00", "18:00"],
      },
      ...("dueWeekdays" in overrides ? { dueWeekdays: overrides.dueWeekdays } : {}),
    },
  };
}

const at = (iso: string) => new Date(iso);

describe("localParts", () => {
  it("gives the local date and minutes since midnight", () => {
    // 14:05 UTC is 09:05 in New York in January (UTC-5).
    expect(localParts(at("2027-01-15T14:05:00Z"), "America/New_York")).toEqual({
      date: "2027-01-15",
      minutes: 9 * 60 + 5,
      // Jan 15, 2027 is a Friday.
      weekday: 5,
    });
  });

  it("uses 00 for midnight, not 24", () => {
    expect(localParts(at("2027-01-15T05:00:00Z"), "America/New_York")).toEqual({
      date: "2027-01-15",
      minutes: 0,
      weekday: 5,
    });
  });

  it("gives the local date when it differs from the UTC date", () => {
    // 20:00 UTC on Jan 14 is 09:00 on Jan 15 in Auckland (UTC+13 in summer).
    expect(localParts(at("2027-01-14T20:00:00Z"), "Pacific/Auckland")).toEqual({
      date: "2027-01-15",
      minutes: 9 * 60,
      // Still Thursday in UTC.
      weekday: 5,
    });
  });

  it("gives Sunday as 0 and Saturday as 6", () => {
    expect(localParts(at("2027-01-17T14:00:00Z"), "America/New_York")?.weekday).toBe(0);
    expect(localParts(at("2027-01-16T14:00:00Z"), "America/New_York")?.weekday).toBe(6);
  });

  it.each([["Not/A_Zone"], [""], [undefined], [42]])("is null for the time zone %j", (zone) => {
    expect(localParts(at("2027-01-15T14:00:00Z"), zone)).toBeNull();
  });
});

describe("dueTimes in New York", () => {
  it.each([
    ["08:59", "2027-01-15T13:59:00Z", []],
    ["09:00", "2027-01-15T14:00:00Z", ["09:00"]],
    ["09:14", "2027-01-15T14:14:59Z", ["09:00"]],
    ["09:15", "2027-01-15T14:15:00Z", []],
    ["17:59", "2027-01-15T22:59:00Z", []],
    ["18:00", "2027-01-15T23:00:00Z", ["18:00"]],
    ["18:15", "2027-01-15T23:15:00Z", []],
  ] as const)("at local %s", (_label, iso, expected) => {
    expect(dueTimes(profile(), at(iso))).toEqual({
      localDate: "2027-01-15",
      times: expected,
      restDay: false,
    });
  });

  it("gives a run that starts a few seconds late the same answer", () => {
    expect(dueTimes(profile(), at("2027-01-15T14:00:07Z"))?.times).toEqual(["09:00"]);
  });
});

describe("dueTimes in half-hour and 45-minute time zones", () => {
  it("Kolkata (UTC+5:30): 9:00 is 03:30 UTC", () => {
    const p = profile({ timeZone: "Asia/Kolkata" });
    expect(dueTimes(p, at("2027-01-15T03:15:00Z"))?.times).toEqual([]);
    expect(dueTimes(p, at("2027-01-15T03:30:00Z"))?.times).toEqual(["09:00"]);
    expect(dueTimes(p, at("2027-01-15T03:45:00Z"))?.times).toEqual([]);
  });

  it("Kathmandu (UTC+5:45): 9:00 is 03:15 UTC", () => {
    const p = profile({ timeZone: "Asia/Kathmandu" });
    expect(dueTimes(p, at("2027-01-15T03:00:00Z"))?.times).toEqual([]);
    expect(dueTimes(p, at("2027-01-15T03:15:00Z"))?.times).toEqual(["09:00"]);
    expect(dueTimes(p, at("2027-01-15T03:30:00Z"))?.times).toEqual([]);
  });
});

// Every 15-minute run from `fromIso` for `hours`, as the trigger would.
function runsDue(p: ReminderProfile, fromIso: string, hours: number, time: ReminderTime) {
  const due: string[] = [];
  const start = at(fromIso).getTime();
  for (let i = 0; i < hours * 4; i += 1) {
    const now = new Date(start + i * 15 * 60 * 1000);
    if (dueTimes(p, now)?.times.includes(time)) due.push(now.toISOString());
  }
  return due;
}

describe("dueTimes on daylight saving days", () => {
  // New York springs forward at 2:00 on 2027-03-14 and falls back at 2:00
  // on 2027-11-07. Each reminder is still due in exactly one run that day.
  it.each([
    ["spring forward", "2027-03-14T00:00:00Z", "2027-03-14T13:00:00.000Z", "2027-03-14T22:00:00.000Z"],
    ["fall back", "2027-11-07T00:00:00Z", "2027-11-07T14:00:00.000Z", "2027-11-07T23:00:00.000Z"],
  ])("%s: each time is due in exactly one run", (_label, fromIso, nineAm, sixPm) => {
    const p = profile();
    expect(runsDue(p, fromIso, 30, "09:00")).toEqual([nineAm]);
    expect(runsDue(p, fromIso, 30, "18:00")).toEqual([sixPm]);
  });
});

describe("dueTimes on rest days", () => {
  // Friday, Jan 15, 2027, 09:00 in New York.
  const fridayNineAm = at("2027-01-15T14:00:00Z");

  it("sends on a weekday in the list", () => {
    expect(dueTimes(profile({ dueWeekdays: [1, 3, 5] }), fridayNineAm)).toEqual({
      localDate: "2027-01-15",
      times: ["09:00"],
      restDay: false,
    });
  });

  it("sends nothing on a weekday missing from the list", () => {
    expect(dueTimes(profile({ dueWeekdays: [1, 3] }), fridayNineAm)).toEqual({
      localDate: "2027-01-15",
      times: [],
      restDay: true,
    });
  });

  it("sends nothing on any day when the list is empty", () => {
    expect(dueTimes(profile({ dueWeekdays: [] }), fridayNineAm)?.restDay).toBe(true);
  });

  it("sends every day when no list is saved, or it isn't a list", () => {
    expect(dueTimes(profile(), fridayNineAm)?.times).toEqual(["09:00"]);
    expect(dueTimes(profile({ dueWeekdays: "1,3" }), fridayNineAm)?.times).toEqual(["09:00"]);
  });

  it("uses the athlete's weekday, not the UTC one", () => {
    // 09:00 Saturday in Auckland is still Friday in UTC.
    const p = profile({ timeZone: "Pacific/Auckland", dueWeekdays: [5] });
    expect(dueTimes(p, at("2027-01-15T20:00:00Z"))).toMatchObject({ times: [], restDay: true });
  });

  it("isn't a rest day when no time is due anyway", () => {
    // 08:00 Friday: nothing due, so there is nothing to skip.
    expect(dueTimes(profile({ dueWeekdays: [] }), at("2027-01-15T13:00:00Z"))?.restDay).toBe(false);
  });
});

describe("dueTimes returns nothing due", () => {
  const nineAm = at("2027-01-15T14:00:00Z");

  it("when reminders are off", () => {
    expect(dueTimes(profile({ enabled: false }), nineAm)?.times).toEqual([]);
  });

  it("when no times are saved", () => {
    expect(dueTimes(profile({ times: [] }), nineAm)?.times).toEqual([]);
  });

  it("for a time that isn't saved", () => {
    expect(dueTimes(profile({ times: ["18:00"] }), nineAm)?.times).toEqual([]);
  });

  it("when the saved times aren't a list", () => {
    expect(dueTimes(profile({ times: "09:00" }), nineAm)?.times).toEqual([]);
  });

  it.each([
    ["profileComplete", false],
    ["profileComplete", undefined],
    ["trackingSetupComplete", false],
    ["trackingSetupComplete", undefined],
  ])("when %s is %j (setup not finished)", (flag, value) => {
    expect(dueTimes(profile({ [flag]: value }), nineAm)?.times).toEqual([]);
  });

  it("when there is no reminders field at all", () => {
    expect(dueTimes({ profileComplete: true, trackingSetupComplete: true }, nineAm)).toBeNull();
  });
});

describe("dueTimes with a bad time zone", () => {
  it.each([["Not/A_Zone"], [""], [undefined]])("is null for %j, so the caller can log it", (zone) => {
    expect(dueTimes(profile({ timeZone: zone }), at("2027-01-15T14:00:00Z"))).toBeNull();
  });
});
