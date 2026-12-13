// @vitest-environment jsdom
//
// Verifies MetricDetail's custom-metric handling — the cross-type
// filter (`m.metricType === type`) and the loading gate that prevents
// a deep-link from bouncing back to the log before the customs
// snapshot resolves. Both paths were added in commits 65028ce and
// f6600b8 and aren't covered by the in-place chart-engine tests.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, type RenderOptions } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { countTourTarget, tourTargetIds } from "../test/tourTargets";
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import type { CustomMetricDef } from "../types/customMetrics";
import type { MetricType } from "../metrics/types";
import type { ProfileLoadState, UserProfile } from "../types/profile";
import {
  emptyHealthEntry,
  emptyPerformanceEntry,
  type DataLoadState,
  type CompetitionEntry,
  type HealthEntry,
  type PerformanceEntry,
} from "../types/data";
import { isoAtDaysAgo } from "../utils/dates";

const customMetricsMock = vi.hoisted(() => ({
  metrics: [] as CustomMetricDef[],
  loading: false,
  addMetric: vi.fn(),
  updateMetric: vi.fn(),
  deleteMetric: vi.fn(),
  getMetric: vi.fn(),
}));
vi.mock("../contexts/CustomMetricsContext", async () => {
  const actual = await vi.importActual<
    typeof import("../contexts/CustomMetricsContext")
  >("../contexts/CustomMetricsContext");
  return {
    ...actual,
    useCustomMetrics: () => customMetricsMock,
  };
});

const userMock = vi.hoisted(() => ({
  loadState: {
    status: "loaded",
    profile: {
      version: 1,
      fullName: "T",
      email: "t@e.com",
      nickname: "",
      age: 18,
      heightFt: 5,
      heightIn: 9,
      weight: 150,
      gender: "male" as const,
      athleteType: "endurance" as const,
      competitionTerm: "game",
      trackedHealthMetrics: [],
      trackedCompetitionMetrics: [],
      profileComplete: true,
      trackingSetupComplete: true,
    } as UserProfile,
  } as ProfileLoadState,
}));
vi.mock("../contexts/UserContext", () => ({
  useUser: () => userMock,
}));
// Only the coach-card provider reads the signed-in user here.
vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u1" } }),
}));

const dataMock = vi.hoisted(() => ({
  health: {
    status: "loaded",
    entries: [] as HealthEntry[],
  } as DataLoadState<HealthEntry>,
  competition: {
    status: "loaded",
    entries: [] as CompetitionEntry[],
  } as DataLoadState<CompetitionEntry>,
  performance: {
    status: "loaded",
    entries: [],
  },
  setHealthEntry: vi.fn(),
  setCompetitionEntry: vi.fn(),
  setPerformanceEntry: vi.fn(),
}));
vi.mock("../contexts/DataContext", () => ({
  useData: () => dataMock,
  useHealthData: () => dataMock.health,
  useCompetitionData: () => dataMock.competition,
  usePerformanceData: () => dataMock.performance,
}));

const demoModeMock = vi.hoisted(() => ({ value: false }));
vi.mock("../contexts/DemoModeContext", () => ({
  useDemoMode: () => demoModeMock.value,
}));

const metricOverridesMock = vi.hoisted(() => ({
  getOverride: vi.fn(() => undefined as unknown),
}));
vi.mock("../contexts/MetricOverridesContext", async () => {
  const actual = await vi.importActual<
    typeof import("../contexts/MetricOverridesContext")
  >("../contexts/MetricOverridesContext");
  return {
    ...actual,
    useMetricOverrides: () => metricOverridesMock,
  };
});

// Lets one test simulate a hideEstimatedRange metric whose id is in neither
// goal map - the case that would leave the Estimated Range section empty.
// No such metric exists in the registry today, and the gate is what keeps it
// from rendering a bare heading if one is ever added.
const goalTextMock = vi.hoisted(() => ({ forceNull: false }));
vi.mock("../data/metricGoals", async () => {
  const actual =
    await vi.importActual<typeof import("../data/metricGoals")>(
      "../data/metricGoals",
    );
  return {
    ...actual,
    resolveGoalText: (...args: Parameters<typeof actual.resolveGoalText>) =>
      goalTextMock.forceNull ? null : actual.resolveGoalText(...args),
  };
});

import { MetricDetail } from "./MetricDetail";
import { setMetricOverrides } from "./metricChartConfig";
import { OpenCoachCards } from "../test/coachCards";
import { CoachMarkProvider } from "../onboarding/CoachMarkContext";
import { CoachLogoButton } from "../onboarding/CoachLogoButton";
import { buildCodapWrappedUrl } from "../codap/codapUrl";

function customDef(
  id: string,
  name: string,
  metricType: MetricType,
): CustomMetricDef {
  return {
    id,
    ownerId: "u1",
    name,
    metricType,
    primitive: "numeric",
    inputType: "numeric",
    unit: "",
    goalRaw: 5,
    yTopRaw: 10,
    yBottomRaw: 0,
    avgDecimals: 1,
    referenceUrl: "",
    createdAt: 0,
    updatedAt: 0,
  };
}

// Probes the current pathname into the DOM so a Navigate-based
// redirect can be asserted by reading `data-testid="loc"`.
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="loc">{location.pathname}</div>;
}

function renderAt(
  path: string,
  type: MetricType,
  options: Pick<RenderOptions, "wrapper"> = {},
): ReturnType<typeof render> {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/log" element={<div data-testid="log-fallback" />} />
        <Route
          path={`/${type}/:metricId`}
          element={<MetricDetail type={type} />}
        />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
    options,
  );
}

describe("MetricDetail — custom-metric handling", () => {
  it("renders a health custom metric's name as the chart title", () => {
    customMetricsMock.metrics = [customDef("c_w", "Stretch Time", "health")];
    customMetricsMock.loading = false;
    renderAt("/health/c_w", "health");
    // "Your <name>" is the chart-section title; rendered twice (visible
    // and SR <title>), so getAllByText.
    expect(
      screen.getAllByText(/your stretch time/i).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("redirects when a health URL targets a competition-typed custom", () => {
    customMetricsMock.metrics = [customDef("c_p", "5K Time", "competition")];
    customMetricsMock.loading = false;
    renderAt("/health/c_p", "health");
    // Cross-type access falls through to the not-found Navigate that
    // bounces to /log. Without the metricType filter, MetricDetail
    // would render but read from the wrong entry map.
    expect(screen.getByTestId("loc").textContent).toBe("/log");
    expect(screen.getByTestId("log-fallback")).toBeInTheDocument();
  });

  it("waits for the customs snapshot before deciding 'not found'", () => {
    // customs are still loading and the id isn't a built-in → render
    // a Loading… placeholder rather than Navigate'ing away. Without
    // this gate, a deep-link/refresh on /health/c_xyz would bounce
    // before the metric resolves.
    customMetricsMock.metrics = [];
    customMetricsMock.loading = true;
    renderAt("/health/c_xyz", "health");
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
    // Critical: did NOT navigate away.
    expect(screen.getByTestId("loc").textContent).toBe("/health/c_xyz");
  });

  it("renders the user's referenceUrl as a 'Learn more' link", () => {
    const def = customDef("c_w", "Stretch Time", "health");
    def.referenceUrl = "https://example.com/stretch";
    customMetricsMock.metrics = [def];
    customMetricsMock.loading = false;
    renderAt("/health/c_w", "health");

    const link = screen.getByRole("link", { name: /learn more about stretch time/i });
    expect(link).toHaveAttribute("href", "https://example.com/stretch");
    // Per the existing built-in pattern, learn-more links open in a
    // new tab with safe rel attributes.
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toMatch(/noopener/);
  });

  it("omits the 'Learn more' link when referenceUrl is empty", () => {
    customMetricsMock.metrics = [customDef("c_w", "Stretch Time", "health")];
    customMetricsMock.loading = false;
    renderAt("/health/c_w", "health");

    expect(
      screen.queryByRole("link", { name: /learn more about stretch time/i }),
    ).toBeNull();
  });
});

describe("MetricDetail - schedule display", () => {
  afterEach(() => setMetricOverrides({}));

  beforeEach(() => {
    metricOverridesMock.getOverride.mockReturnValue(undefined);
  });

  it("shows the structured schedule for a custom metric (no whenCollected prose)", () => {
    customMetricsMock.metrics = [
      {
        ...customDef("c_s", "Body Fat", "health"),
        schedule: { period: "weekly", count: 2 },
      },
    ];
    customMetricsMock.loading = false;
    renderAt("/health/c_s", "health");
    expect(screen.getByText("Schedule")).toBeInTheDocument();
    expect(screen.getByText("2× Weekly")).toBeInTheDocument();
  });

  it("draws and describes the donut when the metric's type is donut", () => {
    setMetricOverrides({ leanMass: { chartType: "donut" } });
    renderAt("/health/leanMass", "health");
    const desc = document.querySelector("svg desc")!.textContent!;
    expect(desc).toMatch(/No entries\.|achieved \d+% of days this period\./);
    expect(document.querySelector('circle[class*="donutTrack"]')).toBeTruthy();
  });

  it("omits the redundant Schedule line for a built-in already described by When Collected", () => {
    // leanMass ships whenCollected prose and has no override, so the
    // structured Schedule line would just duplicate it - it is suppressed.
    renderAt("/health/leanMass", "health");
    expect(screen.queryByText("Schedule")).toBeNull();
    expect(
      screen.getByText("When / How Many Times Collected"),
    ).toBeInTheDocument();
  });

  it("omits the Schedule line for a metric with no cadence (irregular)", () => {
    customMetricsMock.metrics = [customDef("c_w", "Stretch Time", "health")];
    customMetricsMock.loading = false;
    renderAt("/health/c_w", "health");
    expect(screen.queryByText("Schedule")).toBeNull();
  });

  it("surfaces an Irregular override of a built-in (else the stale prose is the only cadence shown)", () => {
    // leanMass ships "Daily"-ish whenCollected prose; a user override to
    // Irregular must still appear as a Schedule line, otherwise the page
    // shows only the now-wrong prose with no sign of the override.
    metricOverridesMock.getOverride.mockReturnValue({
      schedule: { period: "irregular" },
    });
    renderAt("/health/leanMass", "health");
    expect(screen.getByText("Schedule")).toBeInTheDocument();
    expect(screen.getByText("Irregular")).toBeInTheDocument();
  });
});

describe("MetricDetail - Questions to Explore", () => {
  beforeEach(() => {
    demoModeMock.value = false;
    customMetricsMock.metrics = [];
    customMetricsMock.loading = false;
  });

  it("renders the section and a CODAP link for a metric that defines questionsToExplore", () => {
    // leanMass carries a questionsToExplore string in the registry.
    renderAt("/health/leanMass", "health");
    expect(screen.getByText("Questions to Explore")).toBeInTheDocument();
    // Body prose is rendered (a distinctive fragment of leanMass's text).
    expect(
      screen.getByText(/comparing measurements across multiple assessments/i),
    ).toBeInTheDocument();

    const link = screen.getByRole("link", { name: /codap/i });
    // Opens the same wrapped CODAP URL the dashboard button uses; demo off.
    expect(link.getAttribute("href")).toBe(buildCodapWrappedUrl(false));
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toMatch(/noopener/);
  });

  it("threads demo mode into the CODAP link URL", () => {
    demoModeMock.value = true;
    renderAt("/health/leanMass", "health");
    const link = screen.getByRole("link", { name: /codap/i });
    expect(link.getAttribute("href")).toBe(buildCodapWrappedUrl(true));
  });

  it("omits the section for a metric with no questionsToExplore", () => {
    // A custom metric has no questionsToExplore, so neither the heading
    // nor the CODAP link should render.
    customMetricsMock.metrics = [customDef("c_w", "Stretch Time", "health")];
    renderAt("/health/c_w", "health");
    expect(screen.queryByText("Questions to Explore")).toBeNull();
    expect(screen.queryByRole("link", { name: /codap/i })).toBeNull();
  });
});

describe("MetricDetail - How Collected link", () => {
  beforeEach(() => {
    demoModeMock.value = false;
    customMetricsMock.metrics = [];
    customMetricsMock.loading = false;
  });

  it("renders a protocol link for a metric that defines howCollectedUrl", () => {
    // perceivedExertion lives in ADDABLE_HEALTH and carries a howCollectedUrl.
    renderAt("/health/perceivedExertion", "health");
    const link = screen.getByRole("link", {
      name: /how perceived exertion is collected/i,
    });
    expect(link.getAttribute("href")).toBe(
      "https://hr.umich.edu/sites/default/files/perceived-exertion-v2_0.pdf",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toMatch(/noopener/);
  });

  it("omits the link for a metric with no howCollectedUrl", () => {
    // leanMass has howCollected prose but no protocol URL.
    renderAt("/health/leanMass", "health");
    expect(screen.getByText("How Collected")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /is collected/i })).toBeNull();
  });
});

describe("MetricDetail - Estimated Range", () => {
  beforeEach(() => {
    demoModeMock.value = false;
    customMetricsMock.metrics = [];
    customMetricsMock.loading = false;
    goalTextMock.forceNull = false;
  });

  // The section body is the div immediately after the heading; reading it
  // directly is what distinguishes "range omitted" from "range rendered",
  // since the goal line lives in the same div either way.
  function estimatedRangeBody(): HTMLElement {
    const heading = screen.getByRole("heading", { name: "Estimated Range" });
    return heading.nextElementSibling as HTMLElement;
  }

  it("omits the range value but keeps the heading and goal line when hideEstimatedRange is set", () => {
    // leanMass sets hideEstimatedRange, so neither an estimatedRange string
    // nor the unit fallback ("kg") should precede the goal line.
    renderAt("/health/leanMass", "health");
    const body = estimatedRangeBody();
    expect(body.textContent?.trim().startsWith("As a")).toBe(true);
    expect(
      screen.getByText(/to keep your lean mass between 55-69 kg/i),
    ).toBeInTheDocument();
  });

  it("renders the range value for a metric without hideEstimatedRange", () => {
    // hydration keeps its estimatedRange string - the positive control for
    // the assertion above.
    renderAt("/health/hydration", "health");
    expect(
      estimatedRangeBody().textContent?.trim().startsWith("8 levels"),
    ).toBe(true);
  });

  it("omits the whole section when the range is hidden and there is no goal text", () => {
    // Every metric that hides its range has goal text today, so this stands
    // in for the metric that doesn't - a performance metric, say, since those
    // resolve no goal by design. The heading must not outlive its content.
    goalTextMock.forceNull = true;
    renderAt("/health/leanMass", "health");
    expect(screen.queryByRole("heading", { name: "Estimated Range" })).toBeNull();
    // Neighbouring sections still render, so this is a section-level omission
    // rather than the page failing to render.
    expect(screen.getByText("How Collected")).toBeInTheDocument();
  });

  it("keeps the section for a metric that shows its range even with no goal text", () => {
    goalTextMock.forceNull = true;
    renderAt("/health/hydration", "health");
    expect(
      estimatedRangeBody().textContent?.trim().startsWith("8 levels"),
    ).toBe(true);
  });
});

describe("MetricDetail - Category", () => {
  beforeEach(() => {
    customMetricsMock.metrics = [];
    customMetricsMock.loading = false;
  });

  function categoryBody(): HTMLElement {
    const heading = screen.getByRole("heading", { name: "Category" });
    return heading.nextElementSibling as HTMLElement;
  }

  it("shows Wellness for a built-in health metric", () => {
    renderAt("/health/sleepTime", "health");
    expect(categoryBody().textContent).toBe("Wellness");
  });

  it("shows Competition for a built-in competition metric", () => {
    renderAt("/competition/winningPercentage", "competition");
    expect(categoryBody().textContent).toBe("Competition");
  });

  it("shows Performance for a performance custom metric", () => {
    customMetricsMock.metrics = [
      customDef("c_v", "Vertical Jump", "performance"),
    ];
    renderAt("/performance/c_v", "performance");
    expect(categoryBody().textContent).toBe("Performance");
  });
});

describe("MetricDetail coach card", () => {
  it("opens the card on its own on the first metric only, on a first visit", async () => {
    sessionStorage.clear();
    const savedLoadState = userMock.loadState;
    // Tracking setup unfinished, so this session is a first visit.
    userMock.loadState = {
      status: "loaded",
      profile: {
        ...(savedLoadState as Extract<ProfileLoadState, { status: "loaded" }>).profile,
        trackingSetupComplete: false,
      },
    };
    try {
      render(
        <MemoryRouter initialEntries={["/health/leanMass"]}>
          <CoachMarkProvider>
            <Routes>
              <Route
                path="/health/:metricId"
                element={
                  <>
                    <MetricDetail type="health" />
                    <Link to="/health/hydration">next metric</Link>
                  </>
                }
              />
            </Routes>
          </CoachMarkProvider>
        </MemoryRouter>,
      );
      const card = () => screen.queryByRole("region", { name: "About This Metric" });
      expect(card()).not.toBeNull();
      // Not closed, but it still doesn't open on its own on the next metric.
      await userEvent.click(screen.getByRole("link", { name: "next metric" }));
      expect(card()).toBeNull();
    } finally {
      userMock.loadState = savedLoadState;
      sessionStorage.clear();
    }
  });

  it("closes a card a returning athlete opened when they move to another metric", async () => {
    sessionStorage.clear();
    try {
      render(
        <MemoryRouter initialEntries={["/health/leanMass"]}>
          <CoachMarkProvider>
            <CoachLogoButton imgClassName="" />
            <Routes>
              <Route
                path="/health/:metricId"
                element={
                  <>
                    <MetricDetail type="health" />
                    <Link to="/health/hydration">next metric</Link>
                  </>
                }
              />
            </Routes>
          </CoachMarkProvider>
        </MemoryRouter>,
      );
      const card = () => screen.queryByRole("region", { name: "About This Metric" });
      expect(card()).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Tips for this screen" }));
      expect(card()).not.toBeNull();
      await userEvent.click(screen.getByRole("link", { name: "next metric" }));
      expect(card()).toBeNull();
      // The new card registered, so the logo is still a button.
      expect(
        screen.getByRole("button", { name: "Tips for this screen" }).getAttribute("aria-expanded"),
      ).toBe("false");
    } finally {
      sessionStorage.clear();
    }
  });

  it("renders the Metric Info card", () => {
    renderAt("/health/leanMass", "health", { wrapper: OpenCoachCards });
    expect(screen.getByRole("region", { name: "About This Metric" })).toBeTruthy();
  });
});

describe("MetricDetail guided-tour hooks", () => {
  it("marks the chart, the range picker and each section shown", () => {
    // leanMass has When Collected prose and Questions to Explore.
    renderAt("/health/leanMass", "health");
    expect(tourTargetIds()).toEqual(
      expect.arrayContaining([
        "info-chart",
        "info-range",
        "info-definition",
        "info-category",
        "info-who",
        "info-how",
        "info-schedule",
        "info-questions",
      ]),
    );
    // A section's hook covers its heading and its content.
    const questions = document.querySelector('[data-tour="info-questions"]')!;
    expect(questions).toContainElement(screen.getByText("Questions to Explore"));
    expect(questions).toContainElement(screen.getByRole("link", { name: /codap/i }));
  });

  it("puts the How Often hook on the athlete's Schedule when it shows", () => {
    // leanMass has When Collected prose. With a schedule override, the
    // Schedule section shows too, and the hook moves to it.
    metricOverridesMock.getOverride.mockReturnValue({
      schedule: { period: "irregular" },
    });
    renderAt("/health/leanMass", "health");
    expect(countTourTarget("info-schedule")).toBe(1);
    expect(document.querySelector('[data-tour="info-schedule"]')).toContainElement(
      screen.getByText("Schedule"),
    );
  });

  it("puts the How Often hook on When Collected when there is no Schedule", () => {
    metricOverridesMock.getOverride.mockReturnValue(undefined);
    renderAt("/health/leanMass", "health");
    expect(countTourTarget("info-schedule")).toBe(1);
    expect(document.querySelector('[data-tour="info-schedule"]')).toContainElement(
      screen.getByText("When / How Many Times Collected"),
    );
  });

  it("has no hooks for sections a metric doesn't show", () => {
    customMetricsMock.metrics = [customDef("c_w", "Stretch Time", "health")];
    customMetricsMock.loading = false;
    renderAt("/health/c_w", "health");
    expect(tourTargetIds()).not.toContain("info-questions");
  });
});

describe("MetricDetail - practice and game", () => {
  const perfData = dataMock.performance as { status: string; entries: PerformanceEntry[] };
  afterEach(() => {
    perfData.entries = [];
    setMetricOverrides({});
  });
  beforeEach(() => {
    perfData.entries = [
      { ...emptyPerformanceEntry(isoAtDaysAgo(0)), metrics: { peakVelocity: 7, peakVelocityGame: 6 } },
    ];
  });

  it("names both series and averages", () => {
    renderAt("/performance/peakVelocity", "performance");
    expect(document.querySelector("svg desc")!.textContent).toContain(
      "Practice and Game bars side by side. Practice average: 7 m/s. Game average: 6 m/s.",
    );
  });

  it("describes both donut percentages", () => {
    setMetricOverrides({ peakVelocity: { chartType: "donut", goalRaw: 6.5 } });
    renderAt("/performance/peakVelocity", "performance");
    expect(document.querySelector("svg desc")!.textContent).toContain(
      "Practice: 100% of practices. Game: 0% of games.",
    );
  });
});

describe("MetricDetail - Yes/No", () => {
  const healthData = dataMock.health as { status: string; entries: HealthEntry[] };
  afterEach(() => {
    healthData.entries = [];
  });

  it("counts each side's Yes and No instead of a goal and averages", () => {
    healthData.entries = [
      {
        ...emptyHealthEntry(isoAtDaysAgo(0)),
        availability: { practiceHeld: true, practiceParticipation: true, gameHeld: true, gameParticipation: false },
      },
    ];
    renderAt("/health/availability", "health");
    const desc = document.querySelector("svg desc")!.textContent!;
    expect(desc).toContain("Practice: Yes 1, No 0. Game: Yes 0, No 1.");
    expect(desc).not.toMatch(/Goal|average/);
  });
});
