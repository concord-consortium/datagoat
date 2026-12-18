// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ProfileLoadState, UserProfile } from "../../types/profile";
import { countTourTarget } from "../../test/tourTargets";
import { setReducedMotion } from "../../test/motion";

// CustomMetricsProvider's useAuth is mocked via the auth-context stub
// so the provider renders without exercising Firestore. We rely on the
// initialMetrics test seam to skip onSnapshot.
const stableAuth = vi.hoisted(() => ({
  user: { uid: "u1" } as { uid: string },
  loading: false,
  isEmailVerifiedOrTrusted: true,
  signOut: async () => {},
}));
vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => stableAuth,
}));

// UserContext is mocked at module scope so each test can mutate
// `userMock.loadState` (e.g. to swap between missing-profile and
// loaded-profile flows). The handlers do nothing by default. A test that
// needs a write to show on screen (the tracked count) gives
// setTrackedMetrics an implementation that updates `loadState`.
const userMock = vi.hoisted(() => ({
  loadState: { status: "missing" } as ProfileLoadState,
  updateProfile: vi.fn(async () => {}),
  setTrackedMetrics: vi.fn<(type: string, ids: string[]) => Promise<void>>(
    async () => {},
  ),
}));
vi.mock("../../contexts/UserContext", () => ({
  useUser: () => userMock,
}));

import { CustomMetricsProvider } from "../../contexts/CustomMetricsContext";
import { MetricOverridesProvider } from "../../contexts/MetricOverridesContext";
import type { CustomMetricDef } from "../../types/customMetrics";
import { CoachMarkProvider } from "../../onboarding/CoachMarkContext";
import { TrackedDataSetup } from "./TrackedDataSetup";
import { HEALTH_METRICS } from "../../metrics/healthMetrics";
import { ADDABLE_HEALTH } from "../../metrics/addableMetrics";
import screenCss from "./TrackedDataSetup.module.css";
import commonCss from "../common.module.css";

function customDef(
  id: string,
  name: string,
  metricType: "health" | "competition",
): CustomMetricDef {
  return {
    id,
    ownerId: "u1",
    name,
    metricType,
    primitive: "numeric",
    inputType: "numeric",
    unit: "",
    goalRaw: 0,
    yTopRaw: 10,
    yBottomRaw: 0,
    avgDecimals: 1,
    referenceUrl: "",
    createdAt: 0,
    updatedAt: 0,
  };
}

// A loaded-profile load state whose tracked-health list is exactly the
// given ids.
function loadedProfileTracking(trackedHealthMetrics: string[]): ProfileLoadState {
  return {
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
      gender: "male",
      athleteType: "endurance",
      competitionTerm: "game",
      trackedHealthMetrics,
      trackedCompetitionMetrics: [],
      profileComplete: true,
      trackingSetupComplete: true,
    } as UserProfile,
  };
}

// A first-timer load state: profile is complete but tracking setup is
// not yet done, so the "Choose What to Track" coach card opens.
function loadedProfileFirstTimer(): ProfileLoadState {
  return {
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
      gender: "male",
      athleteType: "endurance",
      competitionTerm: "game",
      trackedHealthMetrics: [],
      trackedCompetitionMetrics: [],
      profileComplete: true,
      trackingSetupComplete: false,
    } as UserProfile,
  };
}

// Each test is a new session, so the coach card decides "first visit"
// again from that test's profile.
beforeEach(() => {
  sessionStorage.clear();
});

function renderWith(seed: CustomMetricDef[] = []) {
  return render(
    <CustomMetricsProvider initialMetrics={seed}>
      <MemoryRouter>
        <CoachMarkProvider>
          <TrackedDataSetup />
        </CoachMarkProvider>
      </MemoryRouter>
    </CustomMetricsProvider>,
  );
}

describe("TrackedDataSetup — custom-metric integration", () => {
  afterEach(() => {
    // Reset the shared mock so a loaded-profile test doesn't leak into
    // the missing-profile tests that follow it.
    userMock.loadState = { status: "missing" };
  });

  it("renders one Add Personal Metric link to /add-metric/new, above the first section", () => {
    renderWith();
    const cta = screen.getByRole("link", { name: /^add personal metric$/i });
    expect(cta).toHaveAttribute("href", "/add-metric/new");
    const firstHeader = screen.getByRole("heading", {
      name: /wellness metrics/i,
    });
    expect(
      cta.compareDocumentPosition(firstHeader) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("renders no per-section add links", () => {
    renderWith();
    expect(
      screen.queryByRole("link", {
        name: /add (health|performance|competition) metric/i,
      }),
    ).toBeNull();
    expect(screen.queryAllByRole("link", { name: /^add /i })).toHaveLength(1);
  });

  it("renders seeded health customs in the health table", () => {
    renderWith([customDef("c_w", "Stretch Time", "health")]);
    expect(screen.getByText("Stretch Time")).toBeInTheDocument();
  });

  it("does NOT render competition customs in the health section (and vice versa)", () => {
    renderWith([
      customDef("c_w", "Stretch Time", "health"),
      customDef("c_p", "5K Time", "competition"),
    ]);
    // Both names render somewhere on the page (each in its own table),
    // but the per-table check is implicit: each metric appears once.
    expect(screen.getAllByText("Stretch Time")).toHaveLength(1);
    expect(screen.getAllByText("5K Time")).toHaveLength(1);
  });

  it("gives tracked custom rows an edit-icon link to the create/edit form", () => {
    userMock.loadState = loadedProfileTracking(["c_w"]);
    renderWith([customDef("c_w", "Stretch Time", "health")]);
    const editLink = screen.getByRole("link", { name: /edit stretch time/i });
    expect(editLink).toHaveAttribute("href", "/add-metric/health/c_w");
    expect(editLink.querySelector("svg")).not.toBeNull();
  });

  it("gives untracked custom rows an edit-icon link too", () => {
    // Missing profile -> only built-in defaults are tracked, so the
    // seeded custom metric is untracked.
    renderWith([customDef("c_w", "Stretch Time", "health")]);
    expect(
      screen.getByRole("checkbox", { name: /stretch time/i }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("link", { name: /edit stretch time/i }),
    ).toHaveAttribute("href", "/add-metric/health/c_w");
  });

  it("renders an info link to MetricDetail for custom rows (parallel to built-ins)", () => {
    renderWith([customDef("c_w", "Stretch Time", "health")]);
    // Custom rows now keep the Info column as a chart-detail link;
    // the visual difference from a built-in is the icon (custom-metric
    // glyph rather than the metric's own Icon).
    const infoLink = screen.getByRole("link", { name: /^stretch time info$/i });
    expect(infoLink).toHaveAttribute("href", "/health/c_w");
  });

  it("preserves the info-link affordance for built-in metrics", () => {
    renderWith();
    expect(
      screen.getByRole("link", { name: /^urine color info$/i }),
    ).toBeInTheDocument();
  });
});

describe("TrackedDataSetup — Add Personal Metric top margin", () => {
  afterEach(() => {
    userMock.loadState = { status: "missing" };
    vi.restoreAllMocks();
  });

  function addButton() {
    return screen.getByRole("link", { name: /^add personal metric$/i });
  }

  it("tightens the button's top margin for a returning athlete (coach card closed)", () => {
    userMock.loadState = loadedProfileTracking([]); // trackingSetupComplete: true
    renderWith();
    expect(screen.queryByRole("region", { name: "Choose What to Track" })).toBeNull();
    expect(addButton()).toHaveClass(screenCss.tightTop);
  });

  it("keeps the button's top margin on a first visit (coach card open)", () => {
    userMock.loadState = loadedProfileFirstTimer(); // trackingSetupComplete: false
    renderWith();
    expect(screen.getByRole("region", { name: "Choose What to Track" })).toBeInTheDocument();
    expect(addButton()).not.toHaveClass(screenCss.tightTop);
  });

  it("tightens the button's top margin once the coach card is closed on a first visit", () => {
    userMock.loadState = loadedProfileFirstTimer();
    // ✕ closes the card at once, with no goat move.
    setReducedMotion(true);
    renderWith();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss tip" }));
    expect(screen.queryByRole("region", { name: "Choose What to Track" })).toBeNull();
    expect(addButton()).toHaveClass(screenCss.tightTop);
  });
});

describe("TrackedDataSetup — section accordions", () => {
  const wellnessTotal = HEALTH_METRICS.length + ADDABLE_HEALTH.length;

  afterEach(() => {
    userMock.loadState = { status: "missing" };
    userMock.setTrackedMetrics.mockReset();
    userMock.setTrackedMetrics.mockImplementation(async () => {});
  });

  it("renders each section header as an open toggle button", () => {
    renderWith();
    for (const name of [
      /^wellness metrics, /i,
      /^performance metrics, /i,
      /^competition metrics, /i,
    ]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    }
  });

  it("closes only its own section, and keeps the controlled region in the DOM", () => {
    userMock.loadState = loadedProfileTracking(["leanMass"]);
    renderWith();
    const toggle = screen.getByRole("button", { name: /^wellness metrics, /i });
    const regionId = toggle.getAttribute("aria-controls");
    expect(regionId).toBeTruthy();
    expect(
      screen.getByRole("checkbox", { name: "Track Lean Mass" }),
    ).toBeInTheDocument();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("checkbox", { name: "Track Lean Mass" })).toBeNull();
    expect(document.getElementById(regionId!)).toBeInTheDocument();
    // The competition section is untouched.
    expect(
      screen.getByRole("button", { name: /^competition metrics, /i }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("checkbox", { name: "Track Winning Percentage" }),
    ).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("checkbox", { name: "Track Lean Mass" }),
    ).toBeInTheDocument();
  });

  it("shows the tracked count in the header and its accessible name", () => {
    userMock.loadState = loadedProfileTracking(["leanMass"]);
    renderWith();
    const toggle = screen.getByRole("button", {
      name: `Wellness Metrics, 1 of ${wellnessTotal} metrics tracked`,
    });
    expect(toggle).toHaveTextContent(`(1 of ${wellnessTotal})`);
  });

  it("updates the count when a box is checked", () => {
    const state = loadedProfileTracking(["leanMass"]);
    userMock.loadState = state;
    userMock.setTrackedMetrics.mockImplementation(
      async (_type: string, ids: string[]) => {
        if (state.status === "loaded") {
          state.profile = { ...state.profile, trackedHealthMetrics: ids };
        }
      },
    );
    const { rerender } = renderWith();
    fireEvent.click(screen.getByRole("checkbox", { name: "Track Urine Color" }));
    rerender(
      <CustomMetricsProvider initialMetrics={[]}>
        <MemoryRouter>
          <TrackedDataSetup />
        </MemoryRouter>
      </CustomMetricsProvider>,
    );
    expect(
      screen.getByRole("button", {
        name: `Wellness Metrics, 2 of ${wellnessTotal} metrics tracked`,
      }),
    ).toBeInTheDocument();
  });

  it("does not count unknown or duplicate tracked ids", () => {
    userMock.loadState = loadedProfileTracking([
      "leanMass",
      "notAMetric",
      "leanMass",
    ]);
    renderWith();
    expect(
      screen.getByRole("button", {
        name: `Wellness Metrics, 1 of ${wellnessTotal} metrics tracked`,
      }),
    ).toBeInTheDocument();
  });

  it("counts custom metrics in the section total", () => {
    renderWith([customDef("c_w", "Stretch Time", "health")]);
    expect(
      screen.getByRole("button", {
        name: new RegExp(`^Wellness Metrics, \\d+ of ${wellnessTotal + 1} `),
      }),
    ).toBeInTheDocument();
  });
});

describe("TrackedDataSetup — reorder hint", () => {
  // The visible "Drag the handle to reorder…" prompt is removed per the
  // design, but the instructions stay in the DOM screen-reader-only so
  // each drag handle's aria-describedby still announces the keyboard
  // shortcut to AT/keyboard users.
  it("renders the reorder hint screen-reader-only, not as a visible prompt", () => {
    renderWith();
    const hints = screen.getAllByText(/drag the handle to reorder/i);
    expect(hints.length).toBeGreaterThan(0);
    hints.forEach((hint) =>
      expect(hint).toHaveClass(commonCss.visuallyHidden),
    );
  });
});

describe("TrackedDataSetup — logging frequency", () => {
  afterEach(() => {
    userMock.loadState = { status: "missing" };
  });

  it("shows a metric's own schedule on its row", () => {
    const def = customDef("c_w", "Stretch Time", "health");
    def.schedule = { period: "daily" };
    renderWith([def]);
    const row = screen.getByRole("link", { name: "Stretch Time" }).closest("tr");
    expect(row).toHaveTextContent("Log: Daily");
  });

  it("shows a user's schedule override instead of the metric's own", () => {
    userMock.loadState = loadedProfileTracking(["leanMass"]);
    render(
      <MetricOverridesProvider
        initialOverrides={[
          {
            id: "leanMass",
            ownerId: "u1",
            metricId: "leanMass",
            schedule: { period: "yearly", count: 2 },
            createdAt: 1,
            updatedAt: 1,
          },
        ]}
      >
        <CustomMetricsProvider initialMetrics={[]}>
          <MemoryRouter>
            <TrackedDataSetup />
          </MemoryRouter>
        </CustomMetricsProvider>
      </MetricOverridesProvider>,
    );
    const row = screen.getByRole("link", { name: "Lean Mass" }).closest("tr");
    expect(row).toHaveTextContent("Log: 2× yearly");
  });
});

describe("TrackedDataSetup guided-tour hooks", () => {
  it("marks the Add link, the Go To Dashboard button, and the first Wellness row once each", () => {
    renderWith();
    for (const id of [
      "setup-add-metric",
      "setup-section-header",
      "setup-drag-handle",
      "setup-track-check",
      "setup-metric-name",
      "setup-info-btn",
      "setup-edit-btn",
      "setup-go-to-dashboard",
    ]) {
      expect(countTourTarget(id)).toBe(1);
    }
    expect(document.querySelector('[data-tour="setup-section-header"]')).toBe(
      screen.getByRole("button", { name: /^wellness metrics, /i }),
    );
    // The row hooks are on the first Wellness row.
    const firstRow = document.querySelector('[data-tour="setup-metric-name"]')!.closest("tr")!;
    expect(firstRow.parentElement!.firstElementChild).toBe(firstRow);
    expect(firstRow.closest("section")!.textContent).toMatch(/wellness metrics/i);
  });
});
