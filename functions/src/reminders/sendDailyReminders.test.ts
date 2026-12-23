import { beforeEach, describe, expect, it, vi } from "vitest";

// How the fake FCM answers for each FID: delivered, gone, or another failure.
const fcm = vi.hoisted(() => ({
  outcome: {} as Record<string, "ok" | "gone" | "error">,
  throws: null as Error | null,
  send: vi.fn(),
}));

const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }));

vi.mock("firebase-admin/app", () => ({ getApps: () => [{}], initializeApp: vi.fn() }));
vi.mock("firebase-admin/firestore", async () => {
  const { fake } = await import("./test/fakeFirestore");
  return { getFirestore: () => fake.db, FieldValue: { serverTimestamp: fake.serverTimestamp } };
});
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: fcm.send }),
}));
vi.mock("firebase-functions/logger", () => log);
vi.mock("./reminderMessage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./reminderMessage")>();
  return { ...actual, buildReminderMessage: vi.fn(actual.buildReminderMessage) };
});

import { fake, FakeTimestamp } from "./test/fakeFirestore";
import { buildReminderMessage, REMINDER_BODY } from "./reminderMessage";
import {
  FID_GONE,
  MAX_DEVICES_PER_ATHLETE,
  runDailyReminders,
  runStartTime,
} from "./sendDailyReminders";

// 09:00 in New York (UTC-5 in January).
const NINE_AM = new Date("2027-01-15T14:00:00Z");
const LOG = (uid: string) => `users/${uid}/reminderLog/2027-01-15`;

function addAthlete(
  uid: string,
  { fids = ["fid-a"], times = ["09:00"], timeZone = "America/New_York", enabled = true } = {},
) {
  fake.store.set(`users/${uid}/profile/main`, {
    profileComplete: true,
    trackingSetupComplete: true,
    reminders: { timeZone, push: { enabled, times } },
  });
  for (const fid of fids) {
    fake.store.set(`users/${uid}/pushDevices/${fid}`, {
      fid,
      lastSeenAt: "2027-01-01",
      userAgent: "test",
    });
  }
}

const doc = (path: string) => fake.store.get(path) as Record<string, any> | undefined;

beforeEach(() => {
  fake.reset();
  vi.clearAllMocks();
  fcm.outcome = {};
  fcm.throws = null;
  fcm.send.mockImplementation(async ({ fids }: { fids: string[] }) => {
    if (fcm.throws) throw fcm.throws;
    const responses = fids.map((fid) => {
      const outcome = fcm.outcome[fid] ?? "ok";
      if (outcome === "ok") return { success: true, messageId: `m-${fid}` };
      const code = outcome === "gone" ? FID_GONE : "messaging/internal-error";
      // FCM's text can name the device, like this.
      return {
        success: false,
        error: {
          code,
          message: `Requested entity was not found: ${fid}`,
          httpResponse: {
            status: 404,
            data: { error: { status: "NOT_FOUND", message: `No such device: ${fid}` } },
          },
        },
      };
    });
    return {
      responses,
      successCount: responses.filter((r) => r.success).length,
      failureCount: responses.filter((r) => !r.success).length,
    };
  });
});

describe("runDailyReminders", () => {
  it("sends the reminder to all of a due athlete's devices, as data", async () => {
    addAthlete("u1", { fids: ["fid-a", "fid-b"] });

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(fcm.send).toHaveBeenCalledTimes(1);
    expect(fcm.send).toHaveBeenCalledWith({
      fids: ["fid-a", "fid-b"],
      data: { title: "DataGOAT", body: REMINDER_BODY, link: "/log" },
      webpush: { headers: { Urgency: "normal", TTL: String(6 * 60 * 60) } },
    });
    expect(doc(LOG("u1"))?.result).toEqual({ "09:00": { sent: 2, failed: 0 } });
    expect(doc(LOG("u1"))?.claimed["09:00"]).toBeInstanceOf(FakeTimestamp);
    expect(summary).toMatchObject({ checked: 1, due: 1, claimed: 1, sent: 2, failed: 0, removed: 0 });
  });

  it("still records a sent reminder when removing a gone device fails", async () => {
    addAthlete("u1", { fids: ["fid-ok", "fid-gone"] });
    fcm.outcome = { "fid-gone": "gone" };
    fake.deleteError = new Error("14 UNAVAILABLE");

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(doc(LOG("u1"))?.result["09:00"]).toEqual({ sent: 1, failed: 1 });
    expect(summary).toMatchObject({ sent: 1, failed: 1, removed: 0, errors: 0 });
    expect(log.warn).toHaveBeenCalledWith("Couldn't remove a gone device.", {
      uid: "u1",
      error: "Error: 14 UNAVAILABLE",
    });
  });

  it("removes only the devices FCM reports gone, and logs FCM's error", async () => {
    addAthlete("u1", { fids: ["fid-ok", "fid-gone", "fid-flaky"] });
    fcm.outcome = { "fid-gone": "gone", "fid-flaky": "error" };

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(doc("users/u1/pushDevices/fid-gone")).toBeUndefined();
    expect(doc("users/u1/pushDevices/fid-flaky")).toBeDefined();
    expect(doc(LOG("u1"))?.result["09:00"]).toEqual({ sent: 1, failed: 2 });
    expect(summary).toMatchObject({ sent: 1, failed: 2, removed: 1 });
    expect(log.warn).toHaveBeenCalledWith("A reminder send to one device failed.", {
      uid: "u1",
      code: FID_GONE,
      fcmMessage: "Requested entity was not found: <fid>",
      httpStatus: 404,
      fcmResponse: JSON.stringify({ error: { status: "NOT_FOUND", message: "No such device: <fid>" } }),
    });
    expect(log.warn).toHaveBeenCalledWith(
      "A reminder send to one device failed.",
      expect.objectContaining({ code: "messaging/internal-error" }),
    );
  });

  it("keeps a device not opened in months when its sends succeed, and marks it delivered", async () => {
    addAthlete("u1", { fids: ["fid-old"] });
    fake.store.set("users/u1/pushDevices/fid-old", { fid: "fid-old", lastSeenAt: "2026-03-01" });

    await runDailyReminders(NINE_AM, "true");

    expect(doc("users/u1/pushDevices/fid-old")).toEqual({
      fid: "fid-old",
      lastSeenAt: "2026-03-01",
      lastDeliveredAt: expect.any(FakeTimestamp),
    });
  });

  it("doesn't write back a device doc removed while the send ran", async () => {
    addAthlete("u1", { fids: ["fid-a"] });
    fcm.send.mockImplementationOnce(async () => {
      // The athlete signs out on that device mid-send.
      fake.store.delete("users/u1/pushDevices/fid-a");
      return { responses: [{ success: true }], successCount: 1, failureCount: 0 };
    });

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(doc("users/u1/pushDevices/fid-a")).toBeUndefined();
    expect(summary).toMatchObject({ sent: 1, errors: 0 });
  });

  it("does nothing when the kill switch is off", async () => {
    addAthlete("u1");

    expect(await runDailyReminders(NINE_AM, "false")).toBeNull();

    expect(fake.queries).toBe(0);
    expect(fcm.send).not.toHaveBeenCalled();
    expect(doc(LOG("u1"))).toBeUndefined();
  });

  it("sends once when two runs overlap for the same athlete and time", async () => {
    addAthlete("u1");

    const [first, second] = await Promise.all([
      runDailyReminders(NINE_AM, "true"),
      runDailyReminders(NINE_AM, "true"),
    ]);

    expect(fcm.send).toHaveBeenCalledTimes(1);
    expect(first!.claimed + second!.claimed).toBe(1);
    expect(first!.due + second!.due).toBe(2);
  });

  it("keeps the claim when the send fails, and doesn't try again", async () => {
    addAthlete("u1");
    fcm.throws = new Error("FCM is down");

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(summary).toMatchObject({ claimed: 0, errors: 1 });
    expect(doc(LOG("u1"))?.claimed["09:00"]).toBeInstanceOf(FakeTimestamp);
    expect(log.error).toHaveBeenCalledTimes(1);

    // A later run in the same window finds the claim and doesn't send.
    fcm.throws = null;
    await runDailyReminders(new Date("2027-01-15T14:05:00Z"), "true");
    expect(fcm.send).toHaveBeenCalledTimes(1);
  });

  it("sends nothing but keeps the claim when the message is 'don't send'", async () => {
    addAthlete("u1");
    vi.mocked(buildReminderMessage).mockResolvedValueOnce(null);

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(fcm.send).not.toHaveBeenCalled();
    expect(doc(LOG("u1"))?.claimed["09:00"]).toBeInstanceOf(FakeTimestamp);
    expect(doc(LOG("u1"))?.result).toEqual({ "09:00": { skipped: true } });
    expect(summary).toMatchObject({ claimed: 1, sent: 0 });
  });

  it("claims but doesn't send when the app reported the day fully logged", async () => {
    addAthlete("u1");
    fake.store.set(LOG("u1"), { allLogged: true });

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(fcm.send).not.toHaveBeenCalled();
    expect(doc(LOG("u1"))).toMatchObject({
      allLogged: true,
      claimed: { "09:00": expect.any(FakeTimestamp) },
      result: { "09:00": { skipped: true } },
    });
    expect(summary).toMatchObject({ claimed: 1, skipped: 1, sent: 0 });
  });

  it("sends when the day is marked not fully logged", async () => {
    addAthlete("u1");
    fake.store.set(LOG("u1"), { allLogged: false });

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(fcm.send).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({ claimed: 1, skipped: 0, sent: 1 });
  });

  it("reads the marker for the athlete's own local date only", async () => {
    addAthlete("u1");
    // Yesterday was fully logged; today has no marker.
    fake.store.set("users/u1/reminderLog/2027-01-14", { allLogged: true });

    await runDailyReminders(NINE_AM, "true");

    expect(fcm.send).toHaveBeenCalledTimes(1);
  });

  it("skips a rest day with no claim and no log, and counts it", async () => {
    addAthlete("rest");
    addAthlete("friday");
    // NINE_AM is a Friday (5).
    fake.store.set("users/rest/profile/main", {
      ...doc("users/rest/profile/main"),
      reminders: { ...doc("users/rest/profile/main")!.reminders, dueWeekdays: [1, 3] },
    });
    fake.store.set("users/friday/profile/main", {
      ...doc("users/friday/profile/main"),
      reminders: { ...doc("users/friday/profile/main")!.reminders, dueWeekdays: [1, 3, 5] },
    });

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(doc(LOG("rest"))).toBeUndefined();
    expect(fcm.send).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({ checked: 2, restDay: 1, due: 1, claimed: 1, sent: 1 });
  });

  it("gives the message builder the athlete, time and local date", async () => {
    addAthlete("u1");
    await runDailyReminders(NINE_AM, "true");
    expect(buildReminderMessage).toHaveBeenCalledWith(
      expect.objectContaining({ uid: "u1", time: "09:00", localDate: "2027-01-15" }),
    );
  });

  it("claims and records a result for an athlete with no devices", async () => {
    addAthlete("u1", { fids: [] });

    await runDailyReminders(NINE_AM, "true");

    expect(fcm.send).not.toHaveBeenCalled();
    expect(doc(LOG("u1"))?.claimed["09:00"]).toBeInstanceOf(FakeTimestamp);
    expect(doc(LOG("u1"))?.result).toEqual({ "09:00": { sent: 0, failed: 0 } });
  });

  it("leaves athletes alone who aren't due, or have reminders off", async () => {
    addAthlete("evening", { times: ["18:00"] });
    addAthlete("off", { enabled: false });

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(fcm.send).not.toHaveBeenCalled();
    expect(doc(LOG("evening"))).toBeUndefined();
    // The query only finds athletes with reminders on.
    expect(summary).toMatchObject({ checked: 1, due: 0 });
  });

  it("logs and skips an athlete with a bad time zone, and still serves the others", async () => {
    addAthlete("bad", { timeZone: "Not/A_Zone" });
    addAthlete("good");

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(summary).toMatchObject({ checked: 2, badTimeZone: 1, claimed: 1 });
    expect(log.warn).toHaveBeenCalledWith(expect.any(String), { uid: "bad" });
    expect(fcm.send).toHaveBeenCalledTimes(1);
  });

  it("sends to at most MAX_DEVICES_PER_ATHLETE devices, the ones seen most recently", async () => {
    addAthlete("u1", { fids: [] });
    for (let day = 1; day <= MAX_DEVICES_PER_ATHLETE + 3; day += 1) {
      const date = `2027-01-${String(day).padStart(2, "0")}`;
      fake.store.set(`users/u1/pushDevices/fid-${day}`, { fid: `fid-${day}`, lastSeenAt: date });
    }

    await runDailyReminders(NINE_AM, "true");

    expect(fcm.send).toHaveBeenCalledTimes(1);
    const sentTo: string[] = fcm.send.mock.calls[0][0].fids;
    expect(sentTo).toHaveLength(MAX_DEVICES_PER_ATHLETE);
    expect(sentTo).toEqual(["fid-8", "fid-7", "fid-6", "fid-5", "fid-4"]);
  });

  it("only reads users/{uid}/profile/main", async () => {
    addAthlete("u1");
    // A doc with the same shape somewhere else isn't an athlete.
    fake.store.set("users/u1/profile/draft", doc("users/u1/profile/main")!);
    fake.store.set("teams/t1/profile/main", doc("users/u1/profile/main")!);
    // Written by u1 under their own user doc, naming another athlete.
    fake.store.set("users/u1/users/u2/profile/main", doc("users/u1/profile/main")!);

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(summary).toMatchObject({ checked: 1, claimed: 1 });
  });

  it("goes on with other athletes when one fails", async () => {
    addAthlete("u1", { fids: ["fid-1"] });
    addAthlete("u2", { fids: ["fid-2"] });
    fcm.send.mockRejectedValueOnce(new Error("one-off failure"));

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(summary).toMatchObject({ claimed: 1, sent: 1, errors: 1 });
  });

  it("handles many athletes in one run", async () => {
    for (let i = 0; i < 25; i += 1) addAthlete(`u${i}`, { fids: [`fid-${i}`] });

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(summary).toMatchObject({ checked: 25, claimed: 25, sent: 25 });
  });

  it("never logs a device ID", async () => {
    addAthlete("u1", { fids: ["fid-secret-1", "fid-secret-2"] });
    fcm.outcome = { "fid-secret-2": "gone" };
    addAthlete("bad", { timeZone: "Not/A_Zone", fids: ["fid-secret-3"] });

    await runDailyReminders(NINE_AM, "true");

    const logged = JSON.stringify([log.info.mock.calls, log.warn.mock.calls, log.error.mock.calls]);
    expect(logged).not.toContain("fid-secret");
    expect(log.info).toHaveBeenLastCalledWith(
      "Daily reminders run.",
      expect.objectContaining({ checked: 2, sent: 1, failed: 1, removed: 1 }),
    );
  });
});

describe("runStartTime", () => {
  const NOW = new Date("2027-01-15T14:07:00Z");

  it("uses the time the run was meant to start, so a late run keeps its own window", () => {
    expect(runStartTime("2027-01-15T14:00:00Z", NOW)).toEqual(new Date("2027-01-15T14:00:00Z"));
  });

  it("uses now when the schedule gives no time", () => {
    expect(runStartTime(undefined, NOW)).toBe(NOW);
  });
});
