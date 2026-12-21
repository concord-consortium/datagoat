// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, type RenderOptions } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  customDefToChartConfig,
  setCustomChartConfigs,
} from "../../charts/metricChartConfig";
import type { ProfileLoadState, UserProfile } from "../../types/profile";
import { tourTargetIds } from "../../test/tourTargets";
import type {
  CompetitionEntry,
  DataLoadState,
  HealthEntry,
  PerformanceEntry,
} from "../../types/data";
import type { CustomMetricDef } from "../../types/customMetrics";
import type { MetricSchedule } from "../../types/metricSchedule";
import { HISTORY, dateAtOffset, toISO } from "../../utils/dates";

const PROFILE: UserProfile = {
  version: 1,
  fullName: "T",
  email: "t@e.com",
  nickname: "",
  age: 18,
  heightFt: 5,
  heightIn: 9,
  weight: 150,
  gender: "male",
  athleteType: "endurance",
  competitionTerm: "game",
  trackedHealthMetrics: ["hydration"],
  trackedPerformanceMetrics: ["fortyYardDash"],
  trackedCompetitionMetrics: ["scores"],
  profileComplete: true,
  trackingSetupComplete: true,
};

const ctx = vi.hoisted(() => ({
  loadState: { status: "loaded" } as ProfileLoadState,
  health: { status: "loaded", entries: [] } as DataLoadState<HealthEntry>,
  performance: { status: "loaded", entries: [] } as DataLoadState<PerformanceEntry>,
  competition: { status: "loaded", entries: [] } as DataLoadState<CompetitionEntry>,
  setHealthEntry: vi.fn() as (...args: unknown[]) => void,
  setPerformanceEntry: vi.fn() as (...args: unknown[]) => void,
  setCompetitionEntry: vi.fn() as (...args: unknown[]) => void,
  customMetrics: [] as CustomMetricDef[],
  getOverride: (() => undefined) as (
    id: string,
  ) => { schedule?: MetricSchedule } | undefined,
}));

vi.mock("../../contexts/AuthContext", () => ({ useAuth: () => ({ user: { uid: "u1" } }) }));
vi.mock("../../contexts/UserContext", () => ({ useUser: () => ({ loadState: ctx.loadState }) }));
vi.mock("../../contexts/DataContext", () => ({
  useData: () => ({
    health: ctx.health,
    performance: ctx.performance,
    competition: ctx.competition,
    setHealthEntry: ctx.setHealthEntry,
    setPerformanceEntry: ctx.setPerformanceEntry,
    setCompetitionEntry: ctx.setCompetitionEntry,
  }),
}));
vi.mock("../../contexts/CustomMetricsContext", () => ({
  useCustomMetrics: () => ({ metrics: ctx.customMetrics }),
}));
vi.mock("../../contexts/MetricOverridesContext", () => ({
  useMetricOverrides: () => ({ getOverride: ctx.getOverride }),
}));
vi.mock("../../firebase", () => ({ db: {} }));

import { MetricsDataEntryLog } from "./MetricsDataEntryLog";
import { OpenCoachCards } from "../../test/coachCards";

function renderPage(initialPath = "/log", options: Pick<RenderOptions, "wrapper"> = {}) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <MetricsDataEntryLog />
    </MemoryRouter>,
    options,
  );
}

beforeEach(() => {
  ctx.loadState = { status: "loaded", profile: PROFILE } as ProfileLoadState;
  ctx.health = { status: "loaded", entries: [] } as DataLoadState<HealthEntry>;
  ctx.performance = { status: "loaded", entries: [] } as DataLoadState<PerformanceEntry>;
  ctx.competition = { status: "loaded", entries: [] } as DataLoadState<CompetitionEntry>;
  ctx.customMetrics = [];
  ctx.getOverride = () => undefined;
  vi.clearAllMocks();
});

// The default fixture tracks a quarterly performance metric (fortyYardDash) and
// an as-needed competition metric (scores); neither is due on any given day,
// so the completeness chip - which counts only the metrics scheduled today -
// would rightly ignore them. The chip tests below exist to prove the chip
// spans all three metric types, so they override both to a daily schedule,
// making them due today and part of the denominator alongside the daily
// health metric.
const dueDailyOverride = (id: string) =>
  id === "fortyYardDash" || id === "scores"
    ? { schedule: { period: "daily" } as MetricSchedule }
    : undefined;

describe("MetricsDataEntryLog", () => {
  it("renders all six frequency sections", () => {
    renderPage();
    for (const label of [
      "Daily Metrics",
      "Weekly Metrics",
      "Monthly Metrics",
      "Quarterly Metrics",
      "Yearly Metrics",
      "As Needed Metrics",
    ]) {
      expect(screen.getByRole("button", { name: new RegExp(label) })).toBeTruthy();
    }
  });

  it("opens Daily by default and leaves the rest closed", () => {
    renderPage();
    const daily = screen.getByRole("button", { name: /Daily Metrics/ });
    const weekly = screen.getByRole("button", { name: /Weekly Metrics/ });
    expect(daily.getAttribute("aria-expanded")).toBe("true");
    expect(weekly.getAttribute("aria-expanded")).toBe("false");
    // The daily health metric is visible without any interaction.
    expect(screen.getByRole("link", { name: /Urine Color/ })).toBeTruthy();
  });

  it("puts the day note between the date bar and Daily Metrics", () => {
    renderPage();
    const note = screen.getByRole("textbox", { name: "Notes" });
    const daily = screen.getByRole("button", { name: /Daily Metrics/ });
    expect(note.compareDocumentPosition(daily) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next date" }).compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the displayed day's note and saves edits to that day", () => {
    ctx.health = {
      status: "loaded",
      entries: [{ version: 1, date: todayIso(), availability: {}, note: "Felt strong" }],
    } as DataLoadState<HealthEntry>;
    renderPage();
    const note = screen.getByRole("textbox", { name: "Notes" }) as HTMLTextAreaElement;
    expect(note.value).toBe("Felt strong");
    act(() => note.focus());
    fireEvent.change(note, { target: { value: "Felt great" } });
    act(() => note.blur());
    expect(ctx.setHealthEntry).toHaveBeenCalledWith(todayIso(), { note: "Felt great" });
  });

  it("saves an unsaved note to its own day when the date changes", () => {
    const yesterday = toISO(dateAtOffset(HISTORY - 1));
    ctx.health = {
      status: "loaded",
      entries: [{ version: 1, date: yesterday, availability: {}, note: "Yesterday's note" }],
    } as DataLoadState<HealthEntry>;
    renderPage();
    const note = screen.getByRole("textbox", { name: "Notes" }) as HTMLTextAreaElement;
    act(() => note.focus());
    fireEvent.change(note, { target: { value: "Today's draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Previous date" }));
    expect(ctx.setHealthEntry).toHaveBeenCalledTimes(1);
    expect(ctx.setHealthEntry).toHaveBeenCalledWith(todayIso(), { note: "Today's draft" });
    expect((screen.getByRole("textbox", { name: "Notes" }) as HTMLTextAreaElement).value).toBe(
      "Yesterday's note",
    );
  });

  it("keeps the note closed until the day's data loads, so it can't overwrite a saved note", () => {
    ctx.health = { status: "loading" } as DataLoadState<HealthEntry>;
    const { rerender } = renderPage();
    expect(screen.getByRole("textbox", { name: "Notes" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Day emoji" })).toBeDisabled();
    ctx.health = {
      status: "loaded",
      entries: [{ version: 1, date: todayIso(), availability: {}, note: "Old text" }],
    } as DataLoadState<HealthEntry>;
    rerender(
      <MemoryRouter initialEntries={["/log"]}>
        <MetricsDataEntryLog />
      </MemoryRouter>,
    );
    const note = screen.getByRole("textbox", { name: "Notes" }) as HTMLTextAreaElement;
    expect(note).toBeEnabled();
    expect(note.value).toBe("Old text");
  });

  it("doesn't count a note as an entered metric", () => {
    ctx.health = {
      status: "loaded",
      entries: [{ version: 1, date: todayIso(), availability: {}, note: "Rest day", dayEmoji: "😴" }],
    } as DataLoadState<HealthEntry>;
    renderPage();
    expect(screen.getByRole("status").textContent).toMatch(/No metrics entered/);
  });

  it("groups a quarterly performance metric under Quarterly", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Quarterly Metrics/ }));
    expect(screen.getByRole("link", { name: /40-Yard Dash/ })).toBeTruthy();
  });

  it("groups a schedule-less competition metric under As Needed", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /As Needed Metrics/ }));
    expect(screen.getByRole("link", { name: /Scores/ })).toBeTruthy();
  });

  it("shows an empty state for a section with no metrics", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Weekly Metrics/ }));
    expect(screen.getByText("No weekly metrics to track")).toBeTruthy();
  });

  it("reports 'some' when only health is filled (necessary but not sufficient proof of type coverage)", () => {
    // Health filled, performance and competition empty => "some", not "all".
    // Note: a health-only resolver produces the same "some" result for this
    // fixture (1 of 3 due metrics filled either way), so this case alone
    // does not prove the chip spans all three types. See the two tests below.
    ctx.getOverride = dueDailyOverride;
    ctx.health = {
      status: "loaded",
      entries: [{ version: 1, date: todayIso(), hydration: 3, availability: {} }],
    } as DataLoadState<HealthEntry>;
    renderPage();
    expect(screen.getByRole("status").textContent).toMatch(/Some metrics entered/);
  });

  it("reports 'some' when health is empty but performance and competition are filled", () => {
    // Health entirely empty, non-health metrics filled. A health-only
    // resolver would see nothing filled here and report "none" - so this
    // discriminates between a correct resolver and a health-only one.
    ctx.getOverride = dueDailyOverride;
    ctx.performance = {
      status: "loaded",
      entries: [{ version: 1, date: todayIso(), metrics: { fortyYardDash: 420 } }],
    } as DataLoadState<PerformanceEntry>;
    ctx.competition = {
      status: "loaded",
      entries: [{ version: 1, date: todayIso(), metrics: { scores: 10 } }],
    } as DataLoadState<CompetitionEntry>;
    renderPage();
    expect(screen.getByRole("status").textContent).toMatch(/Some metrics entered/);
  });

  it("reports 'all' when health, performance, and competition are all filled", () => {
    // A health-only resolver would count just 1 of 3 due metrics as
    // filled here and report "some", not "all" - another discriminator.
    ctx.getOverride = dueDailyOverride;
    ctx.health = {
      status: "loaded",
      entries: [{ version: 1, date: todayIso(), hydration: 3, availability: {} }],
    } as DataLoadState<HealthEntry>;
    ctx.performance = {
      status: "loaded",
      entries: [{ version: 1, date: todayIso(), metrics: { fortyYardDash: 420 } }],
    } as DataLoadState<PerformanceEntry>;
    ctx.competition = {
      status: "loaded",
      entries: [{ version: 1, date: todayIso(), metrics: { scores: 10 } }],
    } as DataLoadState<CompetitionEntry>;
    renderPage();
    expect(screen.getByRole("status").textContent).toMatch(/All metrics entered/);
  });

  it("reaches 'all' with only the due metric filled, ignoring not-due cadences", () => {
    // The default fixture also tracks fortyYardDash (quarterly) and scores
    // (as-needed) - neither due today. They must not drag the chip below
    // "all": filling the day's only due metric (daily hydration) completes
    // the day. Counting not-due cadences is what made "all" unreachable.
    ctx.health = {
      status: "loaded",
      entries: [{ version: 1, date: todayIso(), hydration: 3, availability: {} }],
    } as DataLoadState<HealthEntry>;
    renderPage();
    expect(screen.getByRole("status").textContent).toMatch(/All metrics entered/);
  });

  it("reports 'all' when metrics are tracked but none are due today", () => {
    // No daily metric, only a quarterly + an as-needed metric - neither is ever
    // due on a given day, so nothing is scheduled to enter. The day is complete
    // by definition; the chip must read "all", not "none" ("No metrics entered"
    // would be misleading when there is nothing to enter).
    ctx.loadState = {
      status: "loaded",
      profile: {
        ...PROFILE,
        trackedHealthMetrics: [],
        trackedPerformanceMetrics: ["fortyYardDash"],
        trackedCompetitionMetrics: ["scores"],
      },
    } as ProfileLoadState;
    renderPage();
    expect(screen.getByRole("status").textContent).toMatch(/All metrics entered/);
  });

  it("ignores a stored tracked id for a removed metric in completeness", () => {
    // relativeProteinIntake was removed as a metric but older profiles still
    // list it. It must not pin the chip below "all".
    ctx.loadState = {
      status: "loaded",
      profile: {
        ...PROFILE,
        trackedHealthMetrics: ["hydration", "relativeProteinIntake"],
      },
    } as ProfileLoadState;
    ctx.health = {
      status: "loaded",
      entries: [{ version: 1, date: todayIso(), hydration: 3, availability: {} }],
    } as DataLoadState<HealthEntry>;
    renderPage();
    expect(screen.getByRole("status").textContent).toMatch(/All metrics entered/);
  });

  it("reads 'all' on a weekly metric's due day when it was logged earlier that week", () => {
    // A Wednesday 7-13 days back, so its Monday is in the window too.
    const wed = Array.from({ length: 7 }, (_, i) => dateAtOffset(HISTORY - 7 - i)).find((d) => d.getDay() === 3)!;
    const mon = new Date(wed.getFullYear(), wed.getMonth(), wed.getDate() - 2);
    ctx.loadState = {
      status: "loaded",
      profile: { ...PROFILE, trackedHealthMetrics: [], trackedCompetitionMetrics: [] },
    } as ProfileLoadState;
    ctx.getOverride = (id) =>
      id === "fortyYardDash" ? { schedule: { period: "weekly", days: [3] } as MetricSchedule } : undefined;
    ctx.performance = {
      status: "loaded",
      entries: [{ version: 1, date: toISO(mon), metrics: { fortyYardDash: 4.5 } }],
    } as DataLoadState<PerformanceEntry>;
    renderPage(`/log?date=${toISO(wed)}`);
    expect(screen.getByRole("status").textContent).toMatch(/All metrics entered/);
  });

  it("redirects an out-of-range date to /log", () => {
    renderPage("/log?date=1999-01-01");
    // The guard renders <Navigate to="/log" replace />, so the sections
    // still render after the redirect resolves.
    expect(screen.getByRole("button", { name: /Daily Metrics/ })).toBeTruthy();
  });

  describe("?metric= from the dashboard", () => {
    const rowOf = (id: string) => document.querySelector(`[data-metric-row="${id}"]`)!;

    it("opens the metric's collapsed section and focuses its field", () => {
      renderPage("/log?metric=scores");
      const asNeeded = screen.getByRole("button", { name: /As Needed Metrics/ });
      expect(asNeeded.getAttribute("aria-expanded")).toBe("true");
      expect(document.activeElement?.tagName).toBe("INPUT");
      expect(rowOf("scores").contains(document.activeElement)).toBe(true);
    });

    it("focuses the field, not the name link, for a scale-card metric", () => {
      renderPage("/log?metric=hydration");
      expect(rowOf("hydration").contains(document.activeElement)).toBe(true);
      expect(document.activeElement?.tagName).toBe("BUTTON");
    });

    it("refocuses the field when a late schedule override moves it to another section", () => {
      const { rerender } = renderPage("/log?metric=scores");
      ctx.getOverride = dueDailyOverride;
      rerender(
        <MemoryRouter initialEntries={["/log?metric=scores"]}>
          <MetricsDataEntryLog />
        </MemoryRouter>,
      );
      expect(rowOf("scores").closest("section")).toBe(
        screen.getByRole("button", { name: /Daily Metrics/ }).closest("section"),
      );
      expect(rowOf("scores").contains(document.activeElement)).toBe(true);
    });

    it("leaves the page as usual for an untracked id", () => {
      renderPage("/log?metric=notAMetric");
      expect(screen.getByRole("button", { name: /As Needed Metrics/ }).getAttribute("aria-expanded")).toBe("false");
      expect(screen.getByRole("button", { name: /Daily Metrics/ }).getAttribute("aria-expanded")).toBe("true");
      expect(document.activeElement).toBe(document.body);
    });

    it("keeps a ?date= alongside it", () => {
      renderPage(`/log?date=${toISO(dateAtOffset(HISTORY - 1))}&metric=scores`);
      // Next is disabled only on today, so an enabled Next means the date held.
      expect((screen.getByRole("button", { name: "Next date" }) as HTMLButtonElement).disabled).toBe(false);
      expect(rowOf("scores").contains(document.activeElement)).toBe(true);
    });
  });

  describe("time-formatted summary cells", () => {
    it("formats a time performance metric's Latest cell instead of the raw decimal", () => {
      // Regression: the Latest cell used to render String(live) even for time
      // metrics, so a stored 4.5 sec showed "4.5" instead of the formatted "4.50".
      ctx.performance = {
        status: "loaded",
        entries: [{ version: 1, date: todayIso(), metrics: { fortyYardDash: 4.5 } }],
      } as DataLoadState<PerformanceEntry>;
      renderPage();
      // fortyYardDash is quarterly, not daily - expand its section first or the
      // query below finds nothing and the assertion passes vacuously.
      fireEvent.click(screen.getByRole("button", { name: /Quarterly Metrics/ }));
      const row = screen.getByRole("link", { name: /40-Yard Dash/ }).closest("tr")!;
      const summaryCell = row.querySelector("td")!;
      expect(summaryCell.textContent).toBe("4.50");
    });

    it("formats a time competition metric's Total cell instead of the raw decimal", () => {
      // Regression: the Total cell used to render String(total) even for
      // time metrics, so a stored 5.5 (5m30s) showed "5.5" instead of "5:30".
      ctx.loadState = {
        status: "loaded",
        profile: { ...PROFILE, trackedCompetitionMetrics: ["times"] },
      } as ProfileLoadState;
      ctx.competition = {
        status: "loaded",
        entries: [{ version: 1, date: todayIso(), metrics: { times: 5.5 } }],
      } as DataLoadState<CompetitionEntry>;
      renderPage();
      // "times" (like "scores") has no explicit schedule, so it lands in
      // As Needed, not Daily - expand it first.
      fireEvent.click(screen.getByRole("button", { name: /As Needed Metrics/ }));
      const row = screen.getByRole("link", { name: /Times/ }).closest("tr")!;
      const summaryCell = row.querySelector("td")!;
      expect(summaryCell.textContent).toBe("5:30");
    });
  });

  describe("custom time metric overlay reactivity", () => {
    const CUSTOM_TIME: CustomMetricDef = {
      id: "c_time",
      ownerId: "u1",
      name: "Plank Hold",
      metricType: "performance",
      primitive: "numeric",
      inputType: "numeric",
      unit: "min",
      timePrecision: "s",
      goalRaw: 1,
      yTopRaw: 5,
      yBottomRaw: 0,
      avgDecimals: 2,
      referenceUrl: "",
      createdAt: 0,
      updatedAt: 0,
    };

    it("renders a custom time metric as a time input from first paint, before the overlay syncs", () => {
      // The unified row reads the metric's own timePrecision (resolveTimeLayout),
      // not the async chart-config overlay, so a custom time metric mounts as a
      // multi-field time input immediately - no numeric-then-time flash. The
      // page keeps its useChartConfigSync subscription because the overlay still
      // refines seconds precision and the summary column.
      setCustomChartConfigs({});
      ctx.customMetrics = [CUSTOM_TIME];
      ctx.loadState = {
        status: "loaded",
        profile: { ...PROFILE, trackedPerformanceMetrics: ["c_time"] },
      } as ProfileLoadState;
      renderPage();
      // A schedule-less custom metric lands under As Needed, collapsed by
      // default - expand it so the row mounts.
      fireEvent.click(screen.getByRole("button", { name: /As Needed Metrics/ }));

      const findRow = () =>
        Array.from(document.querySelectorAll("tr")).find((r) =>
          r.textContent?.includes("Plank Hold"),
        )!;
      // Time input (min + sec sub-fields) on first paint, overlay still stale.
      expect(findRow().querySelectorAll("input").length).toBeGreaterThanOrEqual(2);

      act(() => {
        setCustomChartConfigs({ [CUSTOM_TIME.id]: customDefToChartConfig(CUSTOM_TIME) });
      });
      // Still a time input after the overlay syncs.
      expect(findRow().querySelectorAll("input").length).toBeGreaterThanOrEqual(2);

      setCustomChartConfigs({}); // reset module overlay for other tests
    });
  });
});

function todayIso(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

describe("MetricsDataEntryLog coach card", () => {
  it("renders the Log card", () => {
    renderPage("/log", { wrapper: OpenCoachCards });
    expect(screen.getByRole("region", { name: "Your Metrics Data Entry Log" })).toBeTruthy();
  });
});

describe("MetricsDataEntryLog guided-tour hooks", () => {
  it("marks the date bar, and the first header and row of the open sections", () => {
    renderPage();
    expect(tourTargetIds()).toEqual(
      expect.arrayContaining([
        "log-date-nav",
        "log-day-note",
        "log-section-header",
        "log-avg",
        "log-metric-name",
        "log-record",
      ]),
    );
    // The tour uses the first of each: the Daily section's header, and the
    // first row of the first open section (Daily, open by default).
    const header = document.querySelector('[data-tour="log-section-header"]')!;
    expect(header.textContent).toMatch(/daily/i);
    const firstName = document.querySelector('[data-tour="log-metric-name"]')!;
    expect(firstName.closest("section")).toBe(header.closest("section"));
  });

  it("marks only the Avg cells that show an average", () => {
    renderPage();
    // Open every section, so the performance and competition rows show.
    for (const header of document.querySelectorAll<HTMLElement>(
      '[data-tour="log-section-header"][aria-expanded="false"]',
    )) {
      fireEvent.click(header);
    }
    const rows = [...document.querySelectorAll<HTMLTableRowElement>("tr[data-metric-row]")];
    const avgHook = (id: string) => {
      const row = rows.find((r) => r.dataset.metricRow === id);
      expect(row).toBeDefined();
      return row!.cells[0].dataset.tour;
    };
    expect(avgHook("hydration")).toBe("log-avg");
    expect(avgHook("scores")).toBeUndefined();
    expect(avgHook("fortyYardDash")).toBeUndefined();
  });
});
