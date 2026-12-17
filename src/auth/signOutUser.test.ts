import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  auth: { currentUser: null as { uid: string } | null },
  calls: [] as string[],
  signOut: vi.fn(),
  readLocalDevice: vi.fn(),
  unregisterThisDevice: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("firebase/auth", () => ({ signOut: m.signOut }));
vi.mock("../firebase", () => ({ auth: m.auth }));
vi.mock("../utils/logError", () => ({ logError: m.logError }));
vi.mock("../notifications/pushDevice", () => ({
  readLocalDevice: m.readLocalDevice,
  unregisterThisDevice: m.unregisterThisDevice,
}));

import { PUSH_CLEANUP_TIMEOUT_MS, signOutUser } from "./signOutUser";

beforeEach(() => {
  m.calls.length = 0;
  m.logError.mockReset();
  m.auth.currentUser = { uid: "athlete-1" };
  m.signOut.mockReset().mockImplementation(async () => {
    m.calls.push("signOut");
  });
  m.readLocalDevice.mockReset().mockReturnValue({ uid: "athlete-1", fid: "fid-1", lastUploadAt: 0 });
  m.unregisterThisDevice.mockReset().mockImplementation(async () => {
    m.calls.push("unregister");
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("signOutUser", () => {
  it("removes this device, then signs out", async () => {
    await signOutUser();
    expect(m.unregisterThisDevice).toHaveBeenCalledWith("athlete-1");
    expect(m.signOut).toHaveBeenCalledWith(m.auth);
    expect(m.calls).toEqual(["unregister", "signOut"]);
  });

  it("skips the push step when there is no local record", async () => {
    m.readLocalDevice.mockReturnValue(null);
    await signOutUser();
    expect(m.unregisterThisDevice).not.toHaveBeenCalled();
    expect(m.calls).toEqual(["signOut"]);
  });

  it("skips the push step when no one is signed in", async () => {
    m.auth.currentUser = null;
    await signOutUser();
    expect(m.unregisterThisDevice).not.toHaveBeenCalled();
    expect(m.signOut).toHaveBeenCalledTimes(1);
  });

  it("still signs out, and logs the error, if the push cleanup fails", async () => {
    const error = new Error("network");
    m.unregisterThisDevice.mockRejectedValue(error);
    await signOutUser();
    expect(m.signOut).toHaveBeenCalledTimes(1);
    expect(m.logError).toHaveBeenCalledWith(error, { stage: "signOutUser.pushCleanup" });
  });

  it("signs out after the time limit when the push cleanup hangs", async () => {
    vi.useFakeTimers();
    m.unregisterThisDevice.mockReturnValue(new Promise(() => {}));
    const done = signOutUser();
    await vi.advanceTimersByTimeAsync(PUSH_CLEANUP_TIMEOUT_MS - 1);
    expect(m.signOut).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(m.signOut).toHaveBeenCalledTimes(1);
  });

  it("passes on a sign-out failure to the caller", async () => {
    m.signOut.mockRejectedValue(new Error("auth/network-request-failed"));
    await expect(signOutUser()).rejects.toThrow("auth/network-request-failed");
  });
});
