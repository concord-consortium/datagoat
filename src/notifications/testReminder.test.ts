import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  user: { getIdToken: vi.fn(async () => "id-token") } as { getIdToken: () => Promise<string> } | null,
}));

vi.mock("../firebase", () => ({
  auth: {
    get currentUser() {
      return m.user;
    },
  },
}));

import { sendTestReminder } from "./testReminder";

const fetchMock = vi.fn();

function reply(status: number, body: unknown) {
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

beforeEach(() => {
  m.user = { getIdToken: vi.fn(async () => "id-token") };
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  reply(200, { result: { sent: 1, failed: 0, removed: 0 } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sendTestReminder", () => {
  it("posts the delay to the function in the callable format, with the sign-in token", async () => {
    expect(await sendTestReminder(15)).toBe("sent");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/sendTestReminder$/);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer id-token",
    });
    expect(JSON.parse(init.body)).toEqual({ data: { delaySeconds: 15 } });
  });

  it("doesn't use Firebase's Functions client, which would unregister this device", async () => {
    const source = (await import("./testReminder.ts?raw")).default;
    expect(source).not.toMatch(/from "firebase\/functions"|import\("firebase\/functions"\)/);
  });

  it.each(["rest-day", "all-logged"] as const)(
    "reports a send the daily reminder's rules skipped (%s)",
    async (skipped) => {
      reply(200, { result: { sent: 0, failed: 0, removed: 0, skipped } });
      expect(await sendTestReminder(0)).toBe(skipped);
    },
  );

  it("reports that no device got it when nothing was sent", async () => {
    reply(200, { result: { sent: 0, failed: 0, removed: 0 } });
    expect(await sendTestReminder(0)).toBe("no-device");
    reply(200, { result: { sent: 0, failed: 1, removed: 1 } });
    expect(await sendTestReminder(0)).toBe("no-device");
  });

  it("reports a failure when nothing was sent and a failed device is still saved", async () => {
    reply(200, { result: { sent: 0, failed: 1, removed: 0 } });
    expect(await sendTestReminder(0)).toBe("failed");
    reply(200, { result: { sent: 0, failed: 2, removed: 1 } });
    expect(await sendTestReminder(0)).toBe("failed");
  });

  it("reports it sent when at least one device got it", async () => {
    reply(200, { result: { sent: 1, failed: 1, removed: 0 } });
    expect(await sendTestReminder(0)).toBe("sent");
  });

  it("reports 'too soon' for the function's rate limit", async () => {
    reply(429, { error: { status: "RESOURCE_EXHAUSTED", message: "Wait" } });
    expect(await sendTestReminder(0)).toBe("too-soon");
  });

  it("reports a failure for other errors", async () => {
    reply(500, { error: { status: "INTERNAL", message: "x" } });
    expect(await sendTestReminder(0)).toBe("failed");
  });

  it("reports a failure when the request fails", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await sendTestReminder(0)).toBe("failed");
  });

  it("reports a failure when signed out, without a request", async () => {
    m.user = null;
    expect(await sendTestReminder(0)).toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
