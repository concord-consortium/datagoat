// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import type { HealthEntry } from "../types/data";
import type { TrackedMetric } from "../components/logs/useTrackedMetrics";
import { clearHeaderMessage, closeSummary, readChoice, saveChoice } from "./headerMessage";

const ctx = vi.hoisted(() => ({
  uid: "athlete-1" as string | null,
  profileLoaded: true,
  healthLoaded: true,
  healthEntries: [] as HealthEntry[],
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ user: ctx.uid ? { uid: ctx.uid } : null }),
}));
vi.mock("../contexts/UserContext", () => ({
  useUser: () => ({
    loadState: ctx.profileLoaded
      ? {
          status: "loaded",
          profile: {
            gender: "male",
            athleteType: "strength and power",
            dashboardCharts: { main: { metric: "sleepEfficiency" } },
          },
        }
      : { status: "loading" },
  }),
}));
vi.mock("../contexts/DataContext", () => ({
  useData: () => ({
    health: ctx.healthLoaded ? { status: "loaded", entries: ctx.healthEntries } : { status: "loading" },
    performance: { status: "loaded", entries: [] },
    competition: { status: "loaded", entries: [] },
  }),
}));
const SLEEP: TrackedMetric = { id: "sleepEfficiency", name: "Sleep Efficiency", type: "health", section: "daily" };
vi.mock("../components/logs/useTrackedMetrics", () => ({
  useTrackedMetrics: () => [SLEEP],
  metricRendersRow: () => true,
}));

import { useHeaderMessage } from "./useHeaderMessage";

const UID = "athlete-1";
// Wednesday; the summary week is Sun Dec 6 to Sat Dec 12.
const NOW = new Date(2026, 11, 16, 9, 0, 0);
const IN_WEEK: HealthEntry = { version: 1, date: "2026-12-07", availability: {}, sleepEfficiency: 90 } as HealthEntry;

function renderAt(url = "/dashboard") {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
  );
  return renderHook(() => useHeaderMessage(), { wrapper });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  ctx.uid = UID;
  ctx.profileLoaded = true;
  ctx.healthLoaded = true;
  ctx.healthEntries = [IN_WEEK];
});

afterEach(() => {
  vi.useRealTimers();
  clearHeaderMessage(UID);
});

describe("useHeaderMessage", () => {
  it("chooses nothing until the data has loaded", () => {
    ctx.healthLoaded = false;
    const { result } = renderAt();
    expect(result.current.message).toBeNull();
    expect(readChoice(UID)).toBeNull();
  });

  it("chooses the summary, saves it for today and opens the card", () => {
    const { result } = renderAt();
    expect(result.current.message?.kind).toBe("summary");
    expect(result.current.summary?.weekStart).toBe("2026-12-06");
    expect(result.current.cardOpen).toBe(true);
    expect(readChoice(UID)).toEqual({ date: "2026-12-16", message: result.current.message });
  });

  it("chooses the welcome when the week had no entries", () => {
    ctx.healthEntries = [];
    const { result } = renderAt();
    expect(result.current.message).toEqual({ kind: "welcome" });
    expect(result.current.cardOpen).toBe(false);
  });

  it("reuses today's saved choice", () => {
    saveChoice(UID, { date: "2026-12-16", message: { kind: "summary", ball: "tennis" } });
    const { result } = renderAt();
    expect(result.current.message).toEqual({ kind: "summary", ball: "tennis" });
  });

  it("chooses a data message once the summary has had its first day", () => {
    // Saved yesterday, after the summary week ended, so the summary is not new.
    saveChoice(UID, { date: "2026-12-15", message: { kind: "summary", ball: "tennis" } });
    ctx.healthEntries = [
      IN_WEEK,
      ...["2026-12-13", "2026-12-14", "2026-12-15"].map(
        (date) => ({ version: 1, date, availability: {}, sleepEfficiency: 80 }) as HealthEntry,
      ),
    ];
    const { result } = renderAt();
    expect(result.current.message).toEqual({ kind: "streak", days: 3 });
    expect(result.current.cardOpen).toBe(false);
  });

  it("chooses again when the saved choice is from an earlier day", () => {
    saveChoice(UID, { date: "2026-12-15", message: { kind: "welcome" } });
    const { result } = renderAt();
    expect(result.current.message?.kind).toBe("summary");
    expect(readChoice(UID)?.date).toBe("2026-12-16");
  });

  it("replaces a saved summary for today when there is no summary now", () => {
    saveChoice(UID, { date: "2026-12-16", message: { kind: "summary", ball: "tennis" } });
    ctx.healthEntries = [];
    const { result } = renderAt();
    expect(result.current.message).toEqual({ kind: "welcome" });
    expect(result.current.cardOpen).toBe(false);
  });

  it("falls back to the welcome when the summary disappears after the choice", () => {
    const { result, rerender } = renderAt();
    expect(result.current.message?.kind).toBe("summary");
    ctx.healthEntries = [];
    rerender();
    expect(result.current.message).toEqual({ kind: "welcome" });
    expect(result.current.summary).toBeNull();
    expect(result.current.cardOpen).toBe(false);
  });

  it("keeps the card closed once its week was closed, and opens it on request", () => {
    closeSummary(UID, "2026-12-06");
    const { result } = renderAt();
    expect(result.current.cardOpen).toBe(false);
    act(() => result.current.openCard());
    expect(result.current.cardOpen).toBe(true);
  });

  it("remembers closing the card for the week", () => {
    const first = renderAt();
    act(() => first.result.current.closeCard());
    expect(first.result.current.cardOpen).toBe(false);
    first.unmount();
    expect(renderAt().result.current.cardOpen).toBe(false);
  });

  describe("dev override", () => {
    it("forces the welcome without saving it", () => {
      const { result } = renderAt("/dashboard?headerMessage=welcome");
      expect(result.current.message).toEqual({ kind: "welcome" });
      expect(readChoice(UID)).toBeNull();
    });

    it("forces the summary with the card open, even after the week was closed", () => {
      saveChoice(UID, { date: "2026-12-16", message: { kind: "welcome" } });
      closeSummary(UID, "2026-12-06");
      const { result } = renderAt("/dashboard?headerMessage=summary");
      expect(result.current.message?.kind).toBe("summary");
      expect(result.current.cardOpen).toBe(true);
    });

    it("gives the welcome when forcing the summary with no summary data", () => {
      ctx.healthEntries = [];
      const { result } = renderAt("/dashboard?headerMessage=summary");
      expect(result.current.message).toEqual({ kind: "welcome" });
      expect(result.current.cardOpen).toBe(false);
    });

    it("forces a data message without saving it", () => {
      const { result } = renderAt("/dashboard?headerMessage=bigWin");
      expect(result.current.message).toEqual({ kind: "bigWin" });
      expect(readChoice(UID)).toBeNull();
    });

    it("forces a streak with a count", () => {
      const { result } = renderAt("/dashboard?headerMessage=streak");
      expect(result.current.message).toEqual({ kind: "streak", days: 3 });
    });

    it("resets the saved choice and closed week, then chooses as usual", () => {
      saveChoice(UID, { date: "2026-12-16", message: { kind: "welcome" } });
      closeSummary(UID, "2026-12-06");
      const { result } = renderAt("/dashboard?headerMessage=reset");
      expect(result.current.message?.kind).toBe("summary");
      expect(result.current.cardOpen).toBe(true);
    });
  });
});
