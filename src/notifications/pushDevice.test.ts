import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type PushDeviceModule = typeof import("./pushDevice");

const state = vi.hoisted(() => ({
  // Firestore docs by path.
  docs: new Map<string, Record<string, unknown>>(),
  setDocError: null as Error | null,
  getDocError: null as Error | null,
  unregisterError: null as Error | null,
  deleteInstallationError: null as Error | null,
  // The fake SDK keeps one onRegistered callback, like the real one.
  callback: null as ((fid: string) => void) | null,
  fid: "fid-1",
  messaging: {} as object | null,
  // The signed-in athlete's ID.
  signedIn: "athlete-1" as string | null,
  calls: [] as string[],
}));

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...parts: string[]) => parts.join("/"),
  serverTimestamp: () => "SERVER_TIME",
  setDoc: vi.fn(async (path: string, data: Record<string, unknown>) => {
    if (state.setDocError) throw state.setDocError;
    state.docs.set(path, { ...state.docs.get(path), ...data });
  }),
  getDocFromServer: vi.fn(async (path: string) => {
    if (state.getDocError) throw state.getDocError;
    return { exists: () => state.docs.has(path) };
  }),
  deleteDoc: vi.fn(async (path: string) => {
    state.docs.delete(path);
  }),
}));

vi.mock("firebase/messaging", () => ({
  onRegistered: (_messaging: unknown, callback: (fid: string) => void) => {
    state.calls.push("onRegistered");
    state.callback = callback;
    return () => {
      if (state.callback === callback) state.callback = null;
    };
  },
  // Like the real register(): fails without a callback, and calls it with
  // the current FID before it finishes.
  register: vi.fn(async () => {
    state.calls.push("register");
    if (!state.callback) throw new Error("messaging/invalid-on-registered-handler");
    state.callback(state.fid);
  }),
  unregister: vi.fn(async () => {
    state.calls.push("unregister");
    if (state.unregisterError) throw state.unregisterError;
  }),
}));

vi.mock("../firebase", () => ({
  auth: {
    get currentUser() {
      return state.signedIn === null ? null : { uid: state.signedIn };
    },
  },
  db: {},
  VAPID_KEY: "test-vapid-key",
  getMessagingLazy: () => Promise.resolve(state.messaging),
  // Like the real one: the next FID is a new one.
  deleteThisInstallation: vi.fn(async () => {
    state.calls.push("deleteInstallation");
    if (state.deleteInstallationError) throw state.deleteInstallationError;
    state.fid = "fid-new";
  }),
}));

vi.mock("../utils/logError", () => ({ logError: vi.fn() }));

const DAY = 24 * 60 * 60 * 1000;
const UID = "athlete-1";

function fakeStorage({ throws = false } = {}) {
  const items = new Map<string, string>();
  const fail = () => {
    throw new DOMException("The operation is insecure.", "SecurityError");
  };
  return {
    items,
    getItem: (key: string) => (throws ? fail() : (items.get(key) ?? null)),
    setItem: (key: string, value: string) => (throws ? fail() : items.set(key, value)),
    removeItem: (key: string) => (throws ? fail() : items.delete(key)),
  };
}

let mod: PushDeviceModule;
let storage: ReturnType<typeof fakeStorage>;

function setUpGlobals({
  storageThrows = false,
  swReady = Promise.resolve({ scope: "/" }),
  permission = "granted",
}: { storageThrows?: boolean; swReady?: Promise<unknown>; permission?: string } = {}) {
  storage = fakeStorage({ throws: storageThrows });
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("navigator", { userAgent: "test-agent", serviceWorker: { ready: swReady } });
  vi.stubGlobal("Notification", { permission });
}

beforeEach(async () => {
  state.docs.clear();
  state.setDocError = null;
  state.getDocError = null;
  state.unregisterError = null;
  state.deleteInstallationError = null;
  state.callback = null;
  state.fid = "fid-1";
  state.messaging = {};
  state.signedIn = "athlete-1";
  state.calls = [];
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-17T12:00:00Z"));
  setUpGlobals();
  // A fresh module for each test, so its saved callback state starts empty.
  vi.resetModules();
  mod = await import("./pushDevice");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const docPath = (fid: string, uid = UID) => `users/${uid}/pushDevices/${fid}`;

describe("registerThisDevice", () => {
  it("writes the device doc and saves the local record on first registration", async () => {
    expect(await mod.registerThisDevice(UID)).toBe("fid-1");

    expect(state.docs.get(docPath("fid-1"))).toEqual({
      fid: "fid-1",
      createdAt: "SERVER_TIME",
      lastSeenAt: "SERVER_TIME",
      userAgent: "test-agent",
    });
    expect(mod.readLocalDevice()).toEqual({
      uid: UID,
      fid: "fid-1",
      lastUploadAt: Date.now(),
    });
  });

  it("sets the onRegistered callback before calling register()", async () => {
    await mod.registerThisDevice(UID);
    expect(state.calls).toEqual(["onRegistered", "register"]);
  });

  it("passes the VAPID key and the app's service worker to register()", async () => {
    const { register } = await import("firebase/messaging");
    const swReg = { scope: "/" };
    setUpGlobals({ swReady: Promise.resolve(swReg) });
    await mod.registerThisDevice(UID);
    expect(register).toHaveBeenCalledWith(state.messaging, {
      vapidKey: "test-vapid-key",
      serviceWorkerRegistration: swReg,
    });
  });

  it("skips the upload when the same FID was uploaded less than a day ago", async () => {
    const { setDoc } = await import("firebase/firestore");
    await mod.registerThisDevice(UID);
    vi.setSystemTime(Date.now() + DAY - 1);
    await mod.registerThisDevice(UID);
    expect(setDoc).toHaveBeenCalledTimes(1);
  });

  it("uploads the same FID again after a day, putting back a removed doc", async () => {
    await mod.registerThisDevice(UID);
    state.docs.delete(docPath("fid-1"));
    vi.setSystemTime(Date.now() + DAY);

    await mod.registerThisDevice(UID);

    // No createdAt: this device already uploaded this FID.
    expect(state.docs.get(docPath("fid-1"))).toEqual({
      fid: "fid-1",
      lastSeenAt: "SERVER_TIME",
      userAgent: "test-agent",
    });
    expect(mod.readLocalDevice()?.lastUploadAt).toBe(Date.now());
  });

  it("uploads the same FID within a day when forced", async () => {
    const { setDoc } = await import("firebase/firestore");
    await mod.registerThisDevice(UID);
    await mod.registerThisDevice(UID, { force: true });
    expect(setDoc).toHaveBeenCalledTimes(2);
  });

  it("writes the new doc and deletes the old one when the FID changes", async () => {
    await mod.registerThisDevice(UID);
    state.fid = "fid-2";

    expect(await mod.registerThisDevice(UID)).toBe("fid-2");

    expect(state.docs.has(docPath("fid-1"))).toBe(false);
    expect(state.docs.get(docPath("fid-2"))).toMatchObject({ createdAt: "SERVER_TIME" });
    expect(mod.readLocalDevice()?.fid).toBe("fid-2");
  });

  it("uploads a new FID that the SDK reports by itself, with no caller", async () => {
    await mod.registerThisDevice(UID);
    state.fid = "fid-2";

    state.callback?.("fid-2");
    await vi.waitFor(() => expect(mod.readLocalDevice()?.fid).toBe("fid-2"));

    expect(state.docs.has(docPath("fid-2"))).toBe(true);
    expect(state.docs.has(docPath("fid-1"))).toBe(false);
  });

  it("doesn't delete a doc saved locally for another athlete", async () => {
    mod.writeLocalDevice({ uid: "athlete-2", fid: "old-fid", lastUploadAt: Date.now() });
    state.docs.set(docPath("old-fid", "athlete-2"), { fid: "old-fid" });

    await mod.registerThisDevice(UID);

    expect(state.docs.has(docPath("old-fid", "athlete-2"))).toBe(true);
    // The other athlete's device is unregistered first, so the FID is new.
    expect(mod.readLocalDevice()).toMatchObject({ uid: UID, fid: "fid-new" });
  });

  it("refuses to register when browser storage throws", async () => {
    const { setDoc } = await import("firebase/firestore");
    setUpGlobals({ storageThrows: true });

    await expect(mod.registerThisDevice(UID)).rejects.toThrow("browser storage");
    expect(state.calls).toEqual([]);
    expect(setDoc).not.toHaveBeenCalled();
  });

  it("refuses to register when browser storage doesn't keep what it saves", async () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });

    await expect(mod.registerThisDevice(UID)).rejects.toThrow("browser storage");
    expect(state.calls).toEqual([]);
  });

  it("leaves no storage check value behind", async () => {
    await mod.registerThisDevice(UID);
    expect([...storage.items.keys()]).toEqual(["datagoat:pushDevice"]);
  });

  it("rejects, without saving the local record, when the upload fails", async () => {
    state.setDocError = new Error("permission-denied");
    await expect(mod.registerThisDevice(UID)).rejects.toThrow("permission-denied");
    expect(mod.readLocalDevice()).toBeNull();
  });

  it("makes a fresh registration: unregister() before register(), and uploads", async () => {
    await mod.registerThisDevice(UID);
    state.docs.clear();
    state.calls = [];

    await mod.registerThisDevice(UID, { fresh: true });
    expect(state.calls).toEqual(["onRegistered", "unregister", "register"]);
    expect(state.docs.has(docPath("fid-1"))).toBe(true);
  });

  it("uses a new FID when the fresh unregister() fails, and replaces the doc", async () => {
    await mod.registerThisDevice(UID);
    state.calls = [];
    state.unregisterError = new Error("not found");

    expect(await mod.registerThisDevice(UID, { fresh: true })).toBe("fid-new");
    expect(state.calls).toEqual(["onRegistered", "unregister", "deleteInstallation", "register"]);
    expect(state.docs.has(docPath("fid-new"))).toBe(true);
    expect(state.docs.has(docPath("fid-1"))).toBe(false);
  });

  it("rejects without registering or saving when both ways to start fresh fail", async () => {
    await mod.registerThisDevice(UID);
    state.docs.clear();
    state.calls = [];
    state.unregisterError = new Error("not found");
    state.deleteInstallationError = new Error("offline");

    await expect(mod.registerThisDevice(UID, { fresh: true })).rejects.toThrow("offline");
    expect(state.calls).not.toContain("register");
    expect(state.docs.size).toBe(0);
  });

  it("doesn't unregister() without fresh", async () => {
    await mod.registerThisDevice(UID, { force: true });
    expect(state.calls).not.toContain("unregister");
  });

  it("rejects when push isn't available on this device", async () => {
    state.messaging = null;
    await expect(mod.registerThisDevice(UID)).rejects.toThrow("aren't available");
  });

  it("rejects after a timeout when the service worker never becomes ready", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    setUpGlobals({ swReady: new Promise(() => {}) });

    const result = mod.registerThisDevice(UID);
    const check = expect(result).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(mod.REGISTER_TIMEOUT_MS);
    await check;
  });
});

describe("isDeviceDocMissing", () => {
  it("is false while the server has this device's doc", async () => {
    await mod.registerThisDevice(UID);
    expect(await mod.isDeviceDocMissing(UID)).toBe(false);
  });

  it("is true after the server removed the doc", async () => {
    await mod.registerThisDevice(UID);
    state.docs.clear();
    expect(await mod.isDeviceDocMissing(UID)).toBe(true);
  });

  it("is false when the server can't be reached", async () => {
    await mod.registerThisDevice(UID);
    state.docs.clear();
    state.getDocError = new Error("offline");
    expect(await mod.isDeviceDocMissing(UID)).toBe(false);
  });

  it("is false with no local record, or another athlete's", async () => {
    expect(await mod.isDeviceDocMissing(UID)).toBe(false);
    state.signedIn = "athlete-2";
    await mod.registerThisDevice("athlete-2");
    expect(await mod.isDeviceDocMissing(UID)).toBe(false);
  });
});

describe("isThisDeviceRegistered", () => {
  it("is true when the local record is this athlete's and permission is granted", async () => {
    await mod.registerThisDevice(UID);
    expect(mod.isThisDeviceRegistered(UID)).toBe(true);
  });

  it("is false for another athlete", async () => {
    await mod.registerThisDevice(UID);
    expect(mod.isThisDeviceRegistered("athlete-2")).toBe(false);
  });

  it("is false when permission was taken away", async () => {
    await mod.registerThisDevice(UID);
    vi.stubGlobal("Notification", { permission: "denied" });
    expect(mod.isThisDeviceRegistered(UID)).toBe(false);
  });

  it("is false with no local record", () => {
    expect(mod.isThisDeviceRegistered(UID)).toBe(false);
  });
});

describe("unregisterThisDevice", () => {
  it("unregisters from FCM, gets a new FID, and clears the record, but keeps the doc", async () => {
    await mod.registerThisDevice(UID);
    state.calls = [];

    await mod.unregisterThisDevice();

    expect(state.calls).toEqual(["unregister", "deleteInstallation"]);
    expect(state.fid).toBe("fid-new");
    expect(mod.readLocalDevice()).toBeNull();
    // Only its owner can delete it; the server removes it once a send
    // reports the FID gone.
    expect(state.docs.has(docPath("fid-1"))).toBe(true);
  });

  it("still gets a new FID and clears the record when unregister() fails", async () => {
    await mod.registerThisDevice(UID);
    state.calls = [];
    state.unregisterError = new Error("network");

    await expect(mod.unregisterThisDevice()).resolves.toBeUndefined();
    expect(state.calls).toEqual(["unregister", "deleteInstallation"]);
    expect(mod.readLocalDevice()).toBeNull();
  });

  it("keeps the record to try again when the FID can't be deleted", async () => {
    await mod.registerThisDevice(UID);
    state.deleteInstallationError = new Error("offline");

    await expect(mod.unregisterThisDevice()).resolves.toBeUndefined();
    expect(mod.readLocalDevice()).toMatchObject({ uid: UID, fid: "fid-1" });

    state.deleteInstallationError = null;
    await mod.unregisterThisDevice();
    expect(mod.readLocalDevice()).toBeNull();
  });

  it("runs once when called again before it finishes", async () => {
    await mod.registerThisDevice(UID);
    state.calls = [];

    await Promise.all([mod.unregisterThisDevice(), mod.unregisterThisDevice()]);
    expect(state.calls).toEqual(["unregister", "deleteInstallation"]);
  });

  it("stops uploading FIDs the SDK reports after it", async () => {
    await mod.registerThisDevice(UID);
    await mod.unregisterThisDevice();
    expect(state.callback).toBeNull();
  });
});

describe("registerThisDevice after another athlete", () => {
  const OTHER = "athlete-2";

  // The other athlete registers, signs out, and this athlete signs in.
  async function registerOther() {
    state.signedIn = OTHER;
    await mod.registerThisDevice(OTHER);
    state.signedIn = UID;
    state.calls = [];
  }

  it("unregisters the other athlete's device first, then registers with a new FID", async () => {
    await registerOther();

    expect(await mod.registerThisDevice(UID)).toBe("fid-new");
    expect(state.calls).toEqual(["unregister", "deleteInstallation", "onRegistered", "register"]);
    expect(mod.readLocalDevice()).toMatchObject({ uid: UID, fid: "fid-new" });
    expect(state.docs.has(docPath("fid-new"))).toBe(true);
    // The other athlete's doc keeps the old FID, which no longer exists.
    expect(state.docs.has(docPath("fid-1", OTHER))).toBe(true);
  });

  it("rejects without registering when the other athlete's device can't be unregistered", async () => {
    await registerOther();
    state.deleteInstallationError = new Error("offline");

    await expect(mod.registerThisDevice(UID)).rejects.toThrow("another athlete");
    expect(state.calls).not.toContain("register");
    expect(mod.readLocalDevice()).toMatchObject({ uid: OTHER, fid: "fid-1" });
    expect(state.docs.has(docPath("fid-1"))).toBe(false);
  });

  it("does nothing for an athlete who has signed out since the call was made", async () => {
    // This athlete's refresh resumes after they sign out and OTHER signs in
    // and registers.
    state.signedIn = OTHER;
    await mod.registerThisDevice(OTHER);
    state.calls = [];

    await expect(mod.registerThisDevice(UID)).rejects.toThrow("no longer signed in");
    expect(state.calls).toEqual([]);
    expect(state.fid).toBe("fid-1");
    expect(mod.readLocalDevice()).toMatchObject({ uid: OTHER, fid: "fid-1" });
  });

  it("does nothing when no one is signed in", async () => {
    state.signedIn = null;
    await expect(mod.registerThisDevice(UID)).rejects.toThrow("no longer signed in");
    expect(state.calls).toEqual([]);
  });
});

describe("onThisDeviceChange", () => {
  it("is told when the local record is saved or cleared", async () => {
    const listener = vi.fn();
    mod.onThisDeviceChange(listener);

    await mod.registerThisDevice(UID);
    expect(listener).toHaveBeenCalled();

    listener.mockClear();
    mod.clearLocalDevice();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("isn't told after it stops listening", () => {
    const listener = vi.fn();
    const stop = mod.onThisDeviceChange(listener);
    stop();
    mod.thisDeviceChanged();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("readLocalDevice", () => {
  it("ignores a saved value with the wrong shape", () => {
    storage.items.set("datagoat:pushDevice", JSON.stringify({ uid: UID }));
    expect(mod.readLocalDevice()).toBeNull();
  });

  it("ignores a saved value that isn't JSON", () => {
    storage.items.set("datagoat:pushDevice", "{not json");
    expect(mod.readLocalDevice()).toBeNull();
  });
});
