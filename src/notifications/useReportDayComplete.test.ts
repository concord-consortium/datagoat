// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrackedMetric } from "../components/logs/useTrackedMetrics";
import type { UserProfile } from "../types/profile";

type Loaded = { status: "loading" } | { status: "loaded"; entries: unknown[] };

const m = vi.hoisted(() => ({
  uid: "athlete-1" as string | null,
  loadState: { status: "loading" } as { status: string; profile?: Partial<UserProfile> },
  customsLoading: false,
  overridesLoading: false,
  customsFailed: false,
  overridesFailed: false,
  data: {} as Record<"health" | "performance" | "competition", Loaded>,
  tracked: [] as TrackedMetric[],
  // "metricId/YYYY-MM-DD" for each logged metric and day.
  logged: new Set<string>(),
  setDoc: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ user: m.uid === null ? null : { uid: m.uid } }),
}));
vi.mock("../contexts/UserContext", () => ({ useUser: () => ({ loadState: m.loadState }) }));
vi.mock("../contexts/CustomMetricsContext", () => ({
  useCustomMetrics: () => ({ loading: m.customsLoading, failed: m.customsFailed }),
}));
vi.mock("../contexts/MetricOverridesContext", () => ({
  useMetricOverrides: () => ({ loading: m.overridesLoading, failed: m.overridesFailed }),
}));
vi.mock("../contexts/DataContext", () => ({ useData: () => m.data }));
vi.mock("../components/logs/useTrackedMetrics", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../components/logs/useTrackedMetrics")>()),
  useTrackedMetrics: () => m.tracked,
}));
vi.mock("../utils/healthCompleteness", () => ({
  buildWasLogged: () => (id: string, day: Date) => m.logged.has(`${id}/${iso(day)}`),
}));
vi.mock("../firebase", () => ({ db: "db" }));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => path.join("/"),
  setDoc: m.setDoc,
}));
vi.mock("../utils/logError", () => ({ logError: m.logError }));

import { useReportDayComplete } from "./useReportDayComplete";

function iso(day: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

const LOG = "users/athlete-1/reminderLog/2027-01-15";

function profile(overrides: Partial<UserProfile> = {}): Partial<UserProfile> {
  return {
    profileComplete: true,
    trackingSetupComplete: true,
    reminders: { timeZone: "America/New_York", push: { enabled: true, times: ["18:00"] } },
    ...overrides,
  };
}

const daily = (id: string): TrackedMetric => ({
  id,
  name: id,
  type: "health",
  section: "daily",
  schedule: { period: "daily" },
});

function render() {
  return renderHook(() => useReportDayComplete());
}

const written = () => m.setDoc.mock.calls.map(([path, data]) => [path, data]);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // 12:00 on Jan 15 in New York.
  vi.setSystemTime(new Date("2027-01-15T17:00:00Z"));
  m.uid = "athlete-1";
  m.loadState = { status: "loaded", profile: profile() };
  m.customsLoading = false;
  m.overridesLoading = false;
  m.customsFailed = false;
  m.overridesFailed = false;
  m.data = {
    health: { status: "loaded", entries: [] },
    performance: { status: "loaded", entries: [] },
    competition: { status: "loaded", entries: [] },
  };
  m.tracked = [daily("hydration"), daily("sleepTime")];
  m.logged = new Set();
  m.setDoc.mockReset().mockResolvedValue(undefined);
  m.logError.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useReportDayComplete", () => {
  it("saves allLogged: true when everything due today is logged", async () => {
    m.logged = new Set(["hydration/2027-01-15", "sleepTime/2027-01-15"]);
    render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalled());
    expect(written()).toEqual([[LOG, { allLogged: true }]]);
    expect(m.setDoc.mock.calls[0][2]).toEqual({ merge: true });
  });

  it("saves allLogged: false when something is left, and true once it's logged", async () => {
    m.logged = new Set(["hydration/2027-01-15"]);
    const { rerender } = render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(1));
    expect(written()[0]).toEqual([LOG, { allLogged: false }]);

    m.logged = new Set(["hydration/2027-01-15", "sleepTime/2027-01-15"]);
    m.data = { ...m.data, health: { status: "loaded", entries: [{}] } };
    rerender();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(2));
    expect(written()[1]).toEqual([LOG, { allLogged: true }]);
  });

  it("saves allLogged: false again after an entry is removed", async () => {
    m.logged = new Set(["hydration/2027-01-15", "sleepTime/2027-01-15"]);
    const { rerender } = render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(1));

    m.logged = new Set(["hydration/2027-01-15"]);
    m.data = { ...m.data, health: { status: "loaded", entries: [] } };
    rerender();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(2));
    expect(written()[1]).toEqual([LOG, { allLogged: false }]);
  });

  it("writes once per change, not on every render", async () => {
    m.logged = new Set(["hydration/2027-01-15", "sleepTime/2027-01-15"]);
    const { rerender } = render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(1));
    m.data = { ...m.data, competition: { status: "loaded", entries: [] } };
    rerender();
    rerender();
    expect(m.setDoc).toHaveBeenCalledTimes(1);
  });

  it("counts a day with nothing due as not all logged", async () => {
    m.tracked = [{ ...daily("bodyFat"), schedule: { period: "monthly" } }];
    render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalled());
    expect(written()).toEqual([[LOG, { allLogged: false }]]);
  });

  it("uses the date in the reminder time zone", async () => {
    // 19:00 on Jan 15 in New York is already Jan 16 in Tokyo.
    vi.setSystemTime(new Date("2027-01-16T00:00:00Z"));
    m.loadState = {
      status: "loaded",
      profile: profile({
        reminders: { timeZone: "Asia/Tokyo", push: { enabled: true, times: ["18:00"] } },
      }),
    };
    m.logged = new Set(["hydration/2027-01-16", "sleepTime/2027-01-16"]);
    render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalled());
    expect(written()).toEqual([["users/athlete-1/reminderLog/2027-01-16", { allLogged: true }]]);
  });

  describe("writes nothing", () => {
    beforeEach(() => {
      m.logged = new Set(["hydration/2027-01-15", "sleepTime/2027-01-15"]);
    });

    it.each([
      ["while the entries load", () => (m.data = { ...m.data, performance: { status: "loading" } })],
      ["while custom metrics load", () => (m.customsLoading = true)],
      ["while overrides load", () => (m.overridesLoading = true)],
      ["while the profile loads", () => (m.loadState = { status: "loading" })],
      ["when signed out", () => (m.uid = null)],
      [
        "when reminders are off",
        () =>
          (m.loadState = {
            status: "loaded",
            profile: profile({
              reminders: { timeZone: "America/New_York", push: { enabled: false, times: ["18:00"] } },
            }),
          }),
      ],
      [
        "before setup is done",
        () => (m.loadState = { status: "loaded", profile: profile({ trackingSetupComplete: false }) }),
      ],
      [
        "with a bad time zone",
        () =>
          (m.loadState = {
            status: "loaded",
            profile: profile({ reminders: { timeZone: "Not/A_Zone", push: { enabled: true, times: ["18:00"] } } }),
          }),
      ],
    ])("%s", async (_label, setUp) => {
      setUp();
      render();
      // Give any effect a chance to run.
      await Promise.resolve();
      expect(m.setDoc).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["custom metrics", () => (m.customsFailed = true)],
    ["overrides", () => (m.overridesFailed = true)],
  ])("saves allLogged: false when %s failed to load", async (_label, setUp) => {
    m.logged = new Set(["hydration/2027-01-15", "sleepTime/2027-01-15"]);
    setUp();
    render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalled());
    expect(written()).toEqual([[LOG, { allLogged: false }]]);
  });

  it("replaces a saved true with false after a failed read, and saves true once it works", async () => {
    m.logged = new Set(["hydration/2027-01-15", "sleepTime/2027-01-15"]);
    const { rerender } = render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(1));
    expect(written()[0]).toEqual([LOG, { allLogged: true }]);

    m.overridesFailed = true;
    rerender();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(2));
    expect(written()[1]).toEqual([LOG, { allLogged: false }]);

    m.overridesFailed = false;
    rerender();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(3));
    expect(written()[2]).toEqual([LOG, { allLogged: true }]);
  });

  it("logs a failed write and tries again on the next change", async () => {
    m.setDoc.mockRejectedValueOnce(new Error("offline"));
    m.logged = new Set(["hydration/2027-01-15", "sleepTime/2027-01-15"]);
    const { rerender } = render();
    await waitFor(() => expect(m.logError).toHaveBeenCalledTimes(1));

    m.data = { ...m.data, health: { status: "loaded", entries: [{}] } };
    rerender();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(2));
    expect(written()[1]).toEqual([LOG, { allLogged: true }]);
  });

  describe("when the date changes with no data change", () => {
    const NEXT_LOG = "users/athlete-1/reminderLog/2027-01-16";

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
      vi.setSystemTime(new Date("2027-01-15T17:00:00Z"));
      // Both days are logged, so the new day's doc gets allLogged: true.
      m.logged = new Set([
        "hydration/2027-01-15",
        "sleepTime/2027-01-15",
        "hydration/2027-01-16",
        "sleepTime/2027-01-16",
      ]);
    });

    it("writes the new day's doc soon after midnight while the app is open", () => {
      render();
      expect(written()).toEqual([[LOG, { allLogged: true }]]);

      // 00:00 on Jan 16 in New York is 05:00 UTC.
      vi.setSystemTime(new Date("2027-01-16T05:00:00Z"));
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(written()).toEqual([
        [LOG, { allLogged: true }],
        [NEXT_LOG, { allLogged: true }],
      ]);
    });

    it("writes the new day's doc when the app comes back the next day", () => {
      render();
      expect(written()).toEqual([[LOG, { allLogged: true }]]);

      // 07:00 on Jan 16 in New York. The interval hasn't run yet.
      vi.setSystemTime(new Date("2027-01-16T12:00:00Z"));
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(written()).toEqual([
        [LOG, { allLogged: true }],
        [NEXT_LOG, { allLogged: true }],
      ]);
    });

    it("writes nothing more while the date stays the same", () => {
      render();
      act(() => {
        vi.advanceTimersByTime(5 * 60_000);
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(written()).toEqual([[LOG, { allLogged: true }]]);
    });
  });
});
