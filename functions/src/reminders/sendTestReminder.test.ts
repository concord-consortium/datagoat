import { beforeEach, describe, expect, it, vi } from "vitest";

const fcm = vi.hoisted(() => ({ send: vi.fn() }));
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }));

// The Admin apps that exist. A callable function already has the Functions
// library's own named app before our code runs.
const admin = vi.hoisted(() => ({ apps: [] as { name: string }[] }));
const initializeApp = vi.hoisted(() =>
  vi.fn(() => {
    admin.apps.push({ name: "[DEFAULT]" });
  }),
);

vi.mock("firebase-admin/app", () => ({ getApps: () => admin.apps, initializeApp }));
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

import { FakeTimestamp, fake } from "./test/fakeFirestore";
import { buildReminderMessage, REMINDER_BODY } from "./reminderMessage";
import { localParts } from "./dueReminders";
import { MIN_INTERVAL_MS, runTestReminder } from "./sendTestReminder";

const noWait = vi.fn(async (_ms: number) => undefined);

function addAthlete(uid: string, fids: string[], times = ["18:00"]) {
  fake.store.set(`users/${uid}/profile/main`, {
    profileComplete: true,
    trackingSetupComplete: true,
    reminders: { timeZone: "America/New_York", push: { enabled: true, times } },
  });
  for (const fid of fids) {
    fake.store.set(`users/${uid}/pushDevices/${fid}`, { fid, lastSeenAt: "2027-01-01" });
  }
}

beforeEach(() => {
  fake.reset();
  vi.clearAllMocks();
  admin.apps = [{ name: "[DEFAULT]" }];
  vi.useRealTimers();
  fcm.send.mockImplementation(async ({ fids }: { fids: string[] }) => ({
    responses: fids.map((fid) => ({ success: true, messageId: `m-${fid}` })),
    successCount: fids.length,
    failureCount: 0,
  }));
});

describe("runTestReminder", () => {
  it("sends the real reminder to the caller's own devices only", async () => {
    addAthlete("me", ["fid-1", "fid-2"]);
    addAthlete("someone-else", ["fid-other"]);

    const result = await runTestReminder("me", 0, "true", noWait);

    expect(result).toEqual({ sent: 2, failed: 0, removed: 0 });
    expect(fcm.send).toHaveBeenCalledTimes(1);
    expect(fcm.send.mock.calls[0][0]).toMatchObject({
      fids: ["fid-1", "fid-2"],
      data: { title: "DataGOAT", body: REMINDER_BODY, link: "/log" },
    });
    expect(noWait).not.toHaveBeenCalled();
  });

  it("waits 15 seconds first when asked", async () => {
    addAthlete("me", ["fid-1"]);
    await runTestReminder("me", 15, "true", noWait);
    expect(noWait).toHaveBeenCalledWith(15_000);
    expect(fcm.send).toHaveBeenCalledTimes(1);
  });

  it("doesn't write a claim or the reminder log, so it can be repeated", async () => {
    addAthlete("me", ["fid-1"]);
    await runTestReminder("me", 0, "true", noWait);
    expect([...fake.store.keys()].some((p) => p.includes("reminderLog"))).toBe(false);
  });

  it("gives the message builder the athlete's context", async () => {
    addAthlete("me", ["fid-1"], ["09:00"]);
    await runTestReminder("me", 0, "true", noWait);
    expect(buildReminderMessage).toHaveBeenCalledWith(
      expect.objectContaining({ uid: "me", time: "09:00", localDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }),
    );
  });

  describe("follows the scheduled reminder's rules", () => {
    const today = () => localParts(new Date(), "America/New_York")!;
    const setDueWeekdays = (dueWeekdays: number[]) => {
      const p = fake.store.get("users/me/profile/main") as Record<string, any>;
      fake.store.set("users/me/profile/main", { ...p, reminders: { ...p.reminders, dueWeekdays } });
    };

    it("sends nothing and says so when today is fully logged", async () => {
      addAthlete("me", ["fid-1"]);
      fake.store.set(`users/me/reminderLog/${today().date}`, { allLogged: true });

      const result = await runTestReminder("me", 0, "true", noWait);

      expect(result).toEqual({ sent: 0, failed: 0, removed: 0, skipped: "all-logged" });
      expect(fcm.send).not.toHaveBeenCalled();
    });

    it("sends when today's marker says something is left", async () => {
      addAthlete("me", ["fid-1"]);
      fake.store.set(`users/me/reminderLog/${today().date}`, { allLogged: false });

      const result = await runTestReminder("me", 0, "true", noWait);

      expect(result).toEqual({ sent: 1, failed: 0, removed: 0 });
    });

    it("sends nothing and says so on a rest day", async () => {
      addAthlete("me", ["fid-1"]);
      setDueWeekdays([0, 1, 2, 3, 4, 5, 6].filter((d) => d !== today().weekday));

      const result = await runTestReminder("me", 0, "true", noWait);

      expect(result).toEqual({ sent: 0, failed: 0, removed: 0, skipped: "rest-day" });
      expect(fcm.send).not.toHaveBeenCalled();
    });

    it("sends on a weekday in the list", async () => {
      addAthlete("me", ["fid-1"]);
      setDueWeekdays([today().weekday]);

      expect((await runTestReminder("me", 0, "true", noWait)).sent).toBe(1);
    });

    it("checks the rules after the 15-second wait, like a real send", async () => {
      addAthlete("me", ["fid-1"]);
      const sleep = vi.fn(async () => {
        fake.store.set(`users/me/reminderLog/${today().date}`, { allLogged: true });
      });

      const result = await runTestReminder("me", 15, "true", sleep);

      expect(result.skipped).toBe("all-logged");
    });
  });

  it("removes a device FCM reports gone, like the scheduled send", async () => {
    addAthlete("me", ["fid-gone"]);
    fcm.send.mockResolvedValueOnce({
      responses: [{ success: false, error: { code: "messaging/installation-id-not-registered", message: "x" } }],
      successCount: 0,
      failureCount: 1,
    });
    const result = await runTestReminder("me", 0, "true", noWait);
    expect(result).toEqual({ sent: 0, failed: 1, removed: 1 });
    expect(fake.store.has("users/me/pushDevices/fid-gone")).toBe(false);
  });

  it("sends nothing to an athlete with no devices", async () => {
    addAthlete("me", []);
    expect(await runTestReminder("me", 0, "true", noWait)).toEqual({ sent: 0, failed: 0, removed: 0 });
    expect(fcm.send).not.toHaveBeenCalled();
  });

  it("is refused when the project switch is off, as in production", async () => {
    addAthlete("me", ["fid-1"]);
    await expect(runTestReminder("me", 0, "false", noWait)).rejects.toMatchObject({
      code: "failed-precondition",
    });
    expect(fcm.send).not.toHaveBeenCalled();
  });

  it("is refused when signed out", async () => {
    await expect(runTestReminder(undefined, 0, "true", noWait)).rejects.toMatchObject({
      code: "unauthenticated",
    });
  });

  it.each([[5], [60], ["15"], [undefined], [-1]])("refuses the delay %j", async (delay) => {
    addAthlete("me", ["fid-1"]);
    await expect(runTestReminder("me", delay, "true", noWait)).rejects.toMatchObject({
      code: "invalid-argument",
    });
    expect(fcm.send).not.toHaveBeenCalled();
  });

  it("allows one test per 10 seconds per athlete", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-15T12:00:00Z"));
    addAthlete("me", ["fid-1"]);
    addAthlete("other", ["fid-2"]);

    await runTestReminder("me", 0, "true", noWait);
    await expect(runTestReminder("me", 0, "true", noWait)).rejects.toMatchObject({
      code: "resource-exhausted",
    });
    // Another athlete has their own limit.
    await runTestReminder("other", 0, "true", noWait);

    vi.setSystemTime(new Date(Date.now() + MIN_INTERVAL_MS));
    await runTestReminder("me", 0, "true", noWait);
    expect(fcm.send).toHaveBeenCalledTimes(3);
  });

  it("keeps the time of the last test outside the athlete's own data", async () => {
    addAthlete("me", ["fid-1"]);
    await runTestReminder("me", 0, "true", noWait);
    expect(fake.store.get("reminderTests/me")?.at).toBeInstanceOf(FakeTimestamp);
    expect([...fake.store.keys()].some((p) => p.startsWith("users/me/reminderTest"))).toBe(false);
  });

  it("logs a summary without device IDs", async () => {
    addAthlete("me", ["fid-secret"]);
    await runTestReminder("me", 0, "true", noWait);
    expect(JSON.stringify(log.info.mock.calls)).not.toContain("fid-secret");
    expect(log.info).toHaveBeenCalledWith(
      "Test reminder done.",
      expect.objectContaining({ uid: "me", sent: 1 }),
    );
  });
});

describe("starting the Admin SDK", () => {
  it("starts the default app even when the Functions library's named app exists", async () => {
    admin.apps = [{ name: "__FIREBASE_FUNCTIONS_SDK__" }];
    addAthlete("me", ["fid-1"]);

    await runTestReminder("me", 0, "true", noWait);

    expect(initializeApp).toHaveBeenCalledTimes(1);
    expect(fcm.send).toHaveBeenCalledTimes(1);
  });

  it("doesn't start a second default app", async () => {
    addAthlete("me", ["fid-1"]);
    await runTestReminder("me", 0, "true", noWait);
    expect(initializeApp).not.toHaveBeenCalled();
  });
});
