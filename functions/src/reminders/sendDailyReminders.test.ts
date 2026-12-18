import { beforeEach, describe, expect, it, vi } from "vitest";

// An in-memory stand-in for the parts of Firestore the function uses. Docs
// are kept by path. Transactions run one at a time, like Firestore's retry
// on conflict ends up doing for two runs that claim the same doc.
const fake = vi.hoisted(() => {
  const SERVER_TS = { serverTimestamp: true };
  const store = new Map<string, Record<string, unknown>>();

  const isPlain = (v: unknown): v is Record<string, unknown> =>
    typeof v === "object" && v !== null && !Array.isArray(v) && v !== SERVER_TS;
  function merge(a: Record<string, unknown>, b: Record<string, unknown>) {
    const out: Record<string, unknown> = { ...a };
    for (const [k, v] of Object.entries(b)) {
      out[k] = isPlain(v) && isPlain(out[k]) ? merge(out[k] as Record<string, unknown>, v) : v;
    }
    return out;
  }
  function write(path: string, data: Record<string, unknown>, opts?: { merge?: boolean }) {
    store.set(path, opts?.merge ? merge(store.get(path) ?? {}, data) : data);
  }
  function snap(path: string) {
    const data = store.get(path);
    return {
      id: path.split("/").at(-1)!,
      ref: docRef(path),
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : structuredClone(data)),
    };
  }
  function docRef(path: string): any {
    const segs = path.split("/");
    return {
      id: segs.at(-1),
      path,
      get parent() {
        return collRef(segs.slice(0, -1).join("/"));
      },
      get: async () => snap(path),
      set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => write(path, data, opts),
      update: async (data: Record<string, unknown>) => {
        if (!store.has(path)) throw new Error("5 NOT_FOUND: no document to update");
        write(path, data, { merge: true });
      },
      delete: async () => {
        store.delete(path);
      },
    };
  }
  function collRef(path: string): any {
    const segs = path.split("/");
    return {
      id: segs.at(-1),
      path,
      get parent() {
        return segs.length > 1 ? docRef(segs.slice(0, -1).join("/")) : null;
      },
      doc: (id: string) => docRef(`${path}/${id}`),
      get: async () => ({
        docs: [...store.keys()]
          .filter((p) => p.startsWith(`${path}/`) && p.split("/").length === segs.length + 1)
          .map(snap),
      }),
    };
  }
  const field = (data: unknown, dotted: string) =>
    dotted.split(".").reduce<unknown>((v, k) => (isPlain(v) ? v[k] : undefined), data);

  let txChain: Promise<unknown> = Promise.resolve();
  const db = {
    doc: docRef,
    collection: collRef,
    collectionGroup: (name: string) => ({
      where: (path: string, _op: "==", value: unknown) => ({
        get: async () => {
          db.queries += 1;
          return {
            docs: [...store.keys()]
              .filter((p) => {
                const segs = p.split("/");
                return segs.length % 2 === 0 && segs.at(-2) === name && field(store.get(p), path) === value;
              })
              .map(snap),
          };
        },
      }),
    }),
    runTransaction: <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
      const run = txChain.then(async () => {
        const writes: (() => void)[] = [];
        const tx = {
          get: async (ref: any) => snap(ref.path),
          set: (ref: any, data: Record<string, unknown>, opts?: { merge?: boolean }) =>
            writes.push(() => write(ref.path, data, opts)),
        };
        const result = await fn(tx);
        writes.forEach((w) => w());
        return result;
      });
      txChain = run.catch(() => undefined);
      return run;
    },
    queries: 0,
  };
  return { SERVER_TS, store, db };
});

// How the fake FCM answers for each FID: delivered, gone, or another failure.
const fcm = vi.hoisted(() => ({
  outcome: {} as Record<string, "ok" | "gone" | "error">,
  throws: null as Error | null,
  send: vi.fn(),
}));

const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }));

vi.mock("firebase-admin/app", () => ({ getApps: () => [{}], initializeApp: vi.fn() }));
vi.mock("firebase-admin/firestore", () => ({
  getFirestore: () => fake.db,
  FieldValue: { serverTimestamp: () => fake.SERVER_TS },
}));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: fcm.send }),
}));
vi.mock("firebase-functions/logger", () => log);
vi.mock("./reminderMessage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./reminderMessage")>();
  return { ...actual, buildReminderMessage: vi.fn(actual.buildReminderMessage) };
});

import { buildReminderMessage, REMINDER_BODY } from "./reminderMessage";
import { FID_GONE, runDailyReminders } from "./sendDailyReminders";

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
  fake.store.clear();
  fake.db.queries = 0;
  vi.clearAllMocks();
  fcm.outcome = {};
  fcm.throws = null;
  fcm.send.mockImplementation(async ({ fids }: { fids: string[] }) => {
    if (fcm.throws) throw fcm.throws;
    const responses = fids.map((fid) => {
      const outcome = fcm.outcome[fid] ?? "ok";
      if (outcome === "ok") return { success: true, messageId: `m-${fid}` };
      const code = outcome === "gone" ? FID_GONE : "messaging/internal-error";
      return { success: false, error: { code } };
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
    expect(doc(LOG("u1"))?.claimed["09:00"]).toBe(fake.SERVER_TS);
    expect(summary).toMatchObject({ checked: 1, due: 1, claimed: 1, sent: 2, failed: 0, removed: 0 });
  });

  it("removes only the devices FCM reports gone", async () => {
    addAthlete("u1", { fids: ["fid-ok", "fid-gone", "fid-flaky"] });
    fcm.outcome = { "fid-gone": "gone", "fid-flaky": "error" };

    const summary = await runDailyReminders(NINE_AM, "true");

    expect(doc("users/u1/pushDevices/fid-gone")).toBeUndefined();
    expect(doc("users/u1/pushDevices/fid-flaky")).toBeDefined();
    expect(doc("users/u1/pushDevices/fid-ok")).toBeDefined();
    expect(doc(LOG("u1"))?.result["09:00"]).toEqual({ sent: 1, failed: 2 });
    expect(summary).toMatchObject({ sent: 1, failed: 2, removed: 1 });
  });

  it("keeps a device not opened in months when its sends succeed, and marks it delivered", async () => {
    addAthlete("u1", { fids: ["fid-old"] });
    fake.store.set("users/u1/pushDevices/fid-old", { fid: "fid-old", lastSeenAt: "2026-03-01" });

    await runDailyReminders(NINE_AM, "true");

    expect(doc("users/u1/pushDevices/fid-old")).toEqual({
      fid: "fid-old",
      lastSeenAt: "2026-03-01",
      lastDeliveredAt: fake.SERVER_TS,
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

    expect(fake.db.queries).toBe(0);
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
    expect(doc(LOG("u1"))?.claimed["09:00"]).toBe(fake.SERVER_TS);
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
    expect(doc(LOG("u1"))?.claimed["09:00"]).toBe(fake.SERVER_TS);
    expect(doc(LOG("u1"))?.result).toEqual({ "09:00": { skipped: true } });
    expect(summary).toMatchObject({ claimed: 1, sent: 0 });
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
    expect(doc(LOG("u1"))?.claimed["09:00"]).toBe(fake.SERVER_TS);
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

  it("only reads users/{uid}/profile/main", async () => {
    addAthlete("u1");
    // A doc with the same shape somewhere else isn't an athlete.
    fake.store.set("users/u1/profile/draft", doc("users/u1/profile/main")!);
    fake.store.set("teams/t1/profile/main", doc("users/u1/profile/main")!);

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
