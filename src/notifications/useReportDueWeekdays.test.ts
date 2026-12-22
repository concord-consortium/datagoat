// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrackedMetric } from "../components/logs/useTrackedMetrics";
import type { UserProfile } from "../types/profile";

const m = vi.hoisted(() => ({
  uid: "athlete-1" as string | null,
  loadState: { status: "loading" } as { status: string; profile?: Partial<UserProfile> },
  customsLoading: false,
  overridesLoading: false,
  customsFailed: false,
  overridesFailed: false,
  tracked: [] as TrackedMetric[],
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
vi.mock("../components/logs/useTrackedMetrics", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../components/logs/useTrackedMetrics")>()),
  useTrackedMetrics: () => m.tracked,
}));
vi.mock("../firebase", () => ({ db: "db" }));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => path.join("/"),
  setDoc: m.setDoc,
}));
vi.mock("../utils/logError", () => ({ logError: m.logError }));

import { useReportDueWeekdays } from "./useReportDueWeekdays";

const PROFILE = "users/athlete-1/profile/main";

const metric = (id: string, schedule: TrackedMetric["schedule"]): TrackedMetric => ({
  id,
  name: id,
  type: "health",
  section: "daily",
  schedule,
});

// Mon/Wed/Fri.
const THREE_A_WEEK = [metric("lift", { period: "weekly", count: 3 })];

function profile(overrides: Partial<UserProfile> = {}, dueWeekdays?: number[]): Partial<UserProfile> {
  return {
    profileComplete: true,
    trackingSetupComplete: true,
    reminders: {
      timeZone: "America/New_York",
      push: { enabled: true, times: ["18:00"] },
      ...(dueWeekdays ? { dueWeekdays } : {}),
    },
    ...overrides,
  };
}

function render() {
  return renderHook(() => useReportDueWeekdays());
}

beforeEach(() => {
  m.uid = "athlete-1";
  m.loadState = { status: "loaded", profile: profile() };
  m.customsLoading = false;
  m.overridesLoading = false;
  m.customsFailed = false;
  m.overridesFailed = false;
  m.tracked = THREE_A_WEEK;
  m.setDoc.mockReset().mockResolvedValue(undefined);
  m.logError.mockReset();
});

describe("useReportDueWeekdays", () => {
  it("saves the weekdays with something due, as the only field written", async () => {
    render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalled());
    expect(m.setDoc.mock.calls).toEqual([
      [PROFILE, { reminders: { dueWeekdays: [1, 3, 5] } }, { merge: true }],
    ]);
  });

  it("writes nothing when the saved list is already right", async () => {
    m.loadState = { status: "loaded", profile: profile({}, [1, 3, 5]) };
    render();
    await Promise.resolve();
    expect(m.setDoc).not.toHaveBeenCalled();
  });

  it("saves the new list when the tracked metrics change", async () => {
    m.loadState = { status: "loaded", profile: profile({}, [1, 3, 5]) };
    const { rerender } = render();
    m.tracked = [...THREE_A_WEEK, metric("sleep", { period: "daily" })];
    rerender();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(1));
    expect(m.setDoc.mock.calls[0][1]).toEqual({ reminders: { dueWeekdays: [0, 1, 2, 3, 4, 5, 6] } });
  });

  it("saves an empty list when nothing has a daily or weekly schedule", async () => {
    m.tracked = [metric("bodyFat", { period: "monthly" })];
    render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalled());
    expect(m.setDoc.mock.calls[0][1]).toEqual({ reminders: { dueWeekdays: [] } });
  });

  it("leaves out metrics that render no row, like the Dashboard", async () => {
    m.tracked = [
      ...THREE_A_WEEK,
      { ...metric("mood", { period: "daily" }), customDef: { primitive: "nominal" } as never },
    ];
    render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalled());
    expect(m.setDoc.mock.calls[0][1]).toEqual({ reminders: { dueWeekdays: [1, 3, 5] } });
  });

  it("tries a failed list only once, so a rolled-back write doesn't repeat", async () => {
    m.setDoc.mockRejectedValue(new Error("denied"));
    const { rerender } = render();
    await waitFor(() => expect(m.logError).toHaveBeenCalledTimes(1));
    // The profile snapshot shows the write at once, then rolls it back.
    m.loadState = { status: "loaded", profile: profile({}, [1, 3, 5]) };
    rerender();
    m.loadState = { status: "loaded", profile: profile() };
    rerender();
    await Promise.resolve();
    expect(m.setDoc).toHaveBeenCalledTimes(1);
  });

  it("saves a list again after another tab saved a different one", async () => {
    const daily = [...THREE_A_WEEK, metric("sleep", { period: "daily" })];
    // This tab saves [1, 3, 5].
    const { rerender } = render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(1));
    m.loadState = { status: "loaded", profile: profile({}, [1, 3, 5]) };
    rerender();

    // Another tab makes a metric daily and saves all seven days. This tab
    // gets both changes from Firestore, so it has nothing to save.
    m.tracked = daily;
    m.loadState = { status: "loaded", profile: profile({}, [0, 1, 2, 3, 4, 5, 6]) };
    rerender();
    await Promise.resolve();
    expect(m.setDoc).toHaveBeenCalledTimes(1);

    // This tab changes the metric back.
    m.tracked = THREE_A_WEEK;
    rerender();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(2));
    expect(m.setDoc.mock.calls[1][1]).toEqual({ reminders: { dueWeekdays: [1, 3, 5] } });
  });

  it("saves a list again when the schedule changes and then changes back", async () => {
    const daily = [...THREE_A_WEEK, metric("sleep", { period: "daily" })];
    // Writes show in the profile at once, like Firestore's local snapshot.
    m.setDoc.mockImplementation(async (_path, data: { reminders: { dueWeekdays: number[] } }) => {
      m.loadState = { status: "loaded", profile: profile({}, data.reminders.dueWeekdays) };
    });
    const { rerender } = render();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(1));
    rerender();
    m.tracked = daily;
    rerender();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(2));
    rerender();
    m.tracked = THREE_A_WEEK;
    rerender();
    await waitFor(() => expect(m.setDoc).toHaveBeenCalledTimes(3));
    expect(m.setDoc.mock.calls.map((c) => c[1].reminders.dueWeekdays)).toEqual([
      [1, 3, 5],
      [0, 1, 2, 3, 4, 5, 6],
      [1, 3, 5],
    ]);
  });

  describe("writes nothing", () => {
    it.each([
      ["while custom metrics load", () => (m.customsLoading = true)],
      ["while overrides load", () => (m.overridesLoading = true)],
      ["when custom metrics failed to load", () => (m.customsFailed = true)],
      ["when overrides failed to load", () => (m.overridesFailed = true)],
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
    ])("%s", async (_label, setUp) => {
      setUp();
      render();
      await Promise.resolve();
      expect(m.setDoc).not.toHaveBeenCalled();
    });
  });
});
