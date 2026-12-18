// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useEffect, useState, type Context, type ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import type { CompetitionEntry, HealthEntry, PerformanceEntry } from "../types/data";
import type { CustomMetricDef } from "../types/customMetrics";
import type { TrackedMetric } from "../components/logs/useTrackedMetrics";
import * as customMetricsContext from "../contexts/CustomMetricsContext";
import { customDefToChartConfig, setCustomChartConfigs } from "../charts/metricChartConfig";
import { clearHeaderMessage, closeSummary, readChoice, saveChoice } from "./headerMessage";

const ctx = vi.hoisted(() => ({
  uid: "athlete-1" as string | null,
  profileLoaded: true,
  healthLoaded: true,
  healthEntries: [] as HealthEntry[],
  performanceEntries: [] as PerformanceEntry[],
  competitionEntries: [] as CompetitionEntry[],
  tracked: [] as TrackedMetric[],
  customMetricsLoading: false,
  overridesLoading: false,
  olderPerformance: [] as PerformanceEntry[],
  olderLoaded: true,
  olderRequests: [] as string[][],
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
    performance: { status: "loaded", entries: ctx.performanceEntries },
    competition: { status: "loaded", entries: ctx.competitionEntries },
  }),
  useOlderEntries: (metrics: Array<{ id: string }>) => {
    ctx.olderRequests.push(metrics.map((m) => m.id));
    return {
      healthEntries: [],
      performanceEntries: ctx.olderPerformance,
      competitionEntries: [],
      loaded: ctx.olderLoaded,
    };
  },
}));
// A test can supply the loading flag through CustomMetricsLoading, so that a
// provider in the wrapper can register configs in its own effect like the real one.
vi.mock("../contexts/CustomMetricsContext", async () => {
  const { createContext, useContext } = await import("react");
  const CustomMetricsLoading = createContext<boolean | null>(null);
  return {
    CustomMetricsLoading,
    useCustomMetrics: () => ({ loading: useContext(CustomMetricsLoading) ?? ctx.customMetricsLoading }),
  };
});
vi.mock("../contexts/MetricOverridesContext", () => ({
  useMetricOverrides: () => ({ loading: ctx.overridesLoading }),
}));
const SLEEP: TrackedMetric = { id: "sleepEfficiency", name: "Sleep Efficiency", type: "health", section: "daily" };
const WINS: TrackedMetric = { id: "winningPercentage", name: "Winning Percentage", type: "competition", section: "daily" };
vi.mock("../components/logs/useTrackedMetrics", () => ({
  useTrackedMetrics: () => ctx.tracked,
  metricRendersRow: () => true,
}));
const { CustomMetricsLoading } = customMetricsContext as unknown as {
  CustomMetricsLoading: Context<boolean | null>;
};

import { useHeaderMessage } from "./useHeaderMessage";

const UID = "athlete-1";
// Wednesday; the summary week is Sun Dec 6 to Sat Dec 12.
const NOW = new Date(2026, 11, 16, 9, 0, 0);
const IN_WEEK: HealthEntry = { version: 1, date: "2026-12-07", availability: {}, sleepEfficiency: 90 } as HealthEntry;

const health = (date: string): HealthEntry =>
  ({ version: 1, date, availability: {}, sleepEfficiency: 80 }) as HealthEntry;

function renderAt(url = "/dashboard", Provider?: (props: { children: ReactNode }) => ReactNode) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[url]}>{Provider ? <Provider>{children}</Provider> : children}</MemoryRouter>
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
  ctx.performanceEntries = [];
  ctx.competitionEntries = [];
  ctx.tracked = [SLEEP];
  ctx.customMetricsLoading = false;
  ctx.overridesLoading = false;
  ctx.olderPerformance = [];
  ctx.olderLoaded = true;
  ctx.olderRequests = [];
});

afterEach(() => {
  vi.useRealTimers();
  clearHeaderMessage(UID);
  setCustomChartConfigs({});
});

describe("useHeaderMessage", () => {
  it("chooses nothing until the data has loaded", () => {
    ctx.healthLoaded = false;
    const { result } = renderAt();
    expect(result.current.message).toBeNull();
    expect(readChoice(UID)).toBeNull();
  });

  it("chooses nothing while custom metrics or goal overrides are loading", () => {
    ctx.customMetricsLoading = true;
    expect(renderAt().result.current.message).toBeNull();
    ctx.customMetricsLoading = false;
    ctx.overridesLoading = true;
    expect(renderAt().result.current.message).toBeNull();
    expect(readChoice(UID)).toBeNull();
  });

  it("reads the custom metric configs the provider registers once loaded", () => {
    // Treated as a plain number, 0, 0, 1 would be a personal best; as Yes/No it is not.
    const def = {
      id: "didStretch",
      name: "Stretched",
      metricType: "performance",
      primitive: "ordinal",
      inputType: "radio",
      levels: [{ label: "No", value: 0 }, { label: "Yes", value: 1 }],
    } as CustomMetricDef;
    ctx.tracked = [{ id: "didStretch", name: "Stretched", type: "performance", section: "daily" }];
    ctx.healthEntries = [];
    ctx.performanceEntries = [
      { version: 1, date: "2026-12-13", metrics: { didStretch: 0 } },
      { version: 1, date: "2026-12-14", metrics: { didStretch: 0 } },
      { version: 1, date: "2026-12-16", metrics: { didStretch: 1 } },
    ];
    let finishLoading = () => {};
    function Provider({ children }: { children: ReactNode }) {
      const [loading, setLoading] = useState(true);
      finishLoading = () => setLoading(false);
      useEffect(() => {
        if (!loading) setCustomChartConfigs({ didStretch: customDefToChartConfig(def) });
      }, [loading]);
      return <CustomMetricsLoading.Provider value={loading}>{children}</CustomMetricsLoading.Provider>;
    }
    const { result } = renderAt("/dashboard", Provider);
    expect(result.current.message).toBeNull();
    act(() => finishLoading());
    expect(result.current.message).toEqual({ kind: "welcome" });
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
    ctx.healthEntries = [IN_WEEK, ...["2026-12-13", "2026-12-14", "2026-12-15"].map(health)];
    const { result } = renderAt();
    expect(result.current.message).toEqual({ kind: "streak", days: 3 });
    expect(result.current.cardOpen).toBe(false);
  });

  it("looks for data messages only since the previous choice", () => {
    ctx.tracked = [WINS];
    ctx.healthEntries = [];
    ctx.competitionEntries = [{ version: 1, date: "2026-12-13", metrics: { winningPercentage: 1 } }];
    saveChoice(UID, { date: "2026-12-14", message: { kind: "welcome" } });
    expect(renderAt().result.current.message).toEqual({ kind: "welcome" });

    clearHeaderMessage(UID);
    saveChoice(UID, { date: "2026-12-12", message: { kind: "welcome" } });
    expect(renderAt().result.current.message).toEqual({ kind: "bigWin" });
  });

  it("does not repeat yesterday's data message", () => {
    ctx.healthEntries = [health("2026-12-01"), health("2026-12-15")];
    saveChoice(UID, { date: "2026-12-15", message: { kind: "comeback" } });
    expect(renderAt().result.current.message).toEqual({ kind: "welcome" });

    clearHeaderMessage(UID);
    saveChoice(UID, { date: "2026-12-15", message: { kind: "welcome" } });
    expect(renderAt().result.current.message).toEqual({ kind: "comeback" });
  });

  it("repeats a data message after a day without it", () => {
    ctx.healthEntries = [health("2026-12-01"), health("2026-12-15")];
    saveChoice(UID, { date: "2026-12-14", message: { kind: "comeback" } });
    expect(renderAt().result.current.message).toEqual({ kind: "comeback" });
  });

  describe("personal bests against older entries", () => {
    const JUMP: TrackedMetric = { id: "verticalJump", name: "Vertical Jump", type: "performance", section: "daily" };
    const jump = (date: string, verticalJump: number): PerformanceEntry => ({ version: 1, date, metrics: { verticalJump } });

    beforeEach(() => {
      ctx.tracked = [SLEEP, JUMP];
      ctx.healthEntries = [];
      ctx.performanceEntries = [jump("2026-12-13", 20), jump("2026-12-15", 24)];
      saveChoice(UID, { date: "2026-12-15", message: { kind: "welcome" } });
    });

    it("asks only for metrics that can set a personal best", () => {
      renderAt();
      expect(ctx.olderRequests.at(-1)).toEqual(["verticalJump"]);
    });

    it("waits for them before choosing", () => {
      ctx.olderLoaded = false;
      expect(renderAt().result.current.message).toBeNull();
      expect(readChoice(UID)?.date).toBe("2026-12-15");
    });

    it("counts them as earlier readings", () => {
      ctx.olderPerformance = [jump("2025-01-10", 18)];
      expect(renderAt().result.current.message).toEqual({ kind: "pb" });
    });

    it("finds no personal best when an older reading was higher", () => {
      ctx.olderPerformance = [jump("2025-01-10", 18), jump("2025-01-11", 30)];
      expect(renderAt().result.current.message).toEqual({ kind: "welcome" });
    });
  });

  it("chooses again when the day changes while the dashboard is open", () => {
    const { result } = renderAt();
    expect(readChoice(UID)?.date).toBe("2026-12-16");
    vi.setSystemTime(new Date(2026, 11, 17, 7, 0, 0));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(readChoice(UID)?.date).toBe("2026-12-17");
    expect(result.current.message).not.toBeNull();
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

    it("forces a streak with the real count, or 3 when there is no streak", () => {
      expect(renderAt("/dashboard?headerMessage=streak").result.current.message).toEqual({ kind: "streak", days: 3 });

      ctx.healthEntries = ["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15"].map(health);
      expect(renderAt("/dashboard?headerMessage=streak").result.current.message).toEqual({ kind: "streak", days: 5 });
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
