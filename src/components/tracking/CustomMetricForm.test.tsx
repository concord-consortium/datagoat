// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("firebase/firestore", () => ({
  collection: () => ({}),
  doc: (_db: unknown, _col: string, id: string) => ({ id }),
  // vi.fn so a single test can override it (mockImplementationOnce) to
  // subscribe without emitting — keeping the provider in loading state.
  // The default fires the listener synchronously so every other test
  // settles to loading=false immediately.
  onSnapshot: vi.fn((_q: unknown, listener: (snap: { forEach: (cb: (d: unknown) => void) => void }) => void) => {
    listener({ forEach: () => {} });
    return () => {};
  }),
  query: () => ({}),
  serverTimestamp: () => ({ toMillis: () => Date.now() }),
  setDoc: vi.fn(async () => {}),
  updateDoc: vi.fn(async () => {}),
  deleteDoc: vi.fn(async () => {}),
  // updateMetric maps an explicit null in the patch to deleteField(), and
  // the edit path always passes `timePrecision: payload.timePrecision ??
  // null`. Without this export any edit-mode save throws before reaching
  // updateDoc, which is why the save assertions below need it.
  deleteField: vi.fn(() => ({ __op: "delete" })),
  where: () => ({}),
}));
vi.mock("../../firebase", () => ({ db: {} }));

const stableAuth = vi.hoisted(() => ({
  user: { uid: "u1" } as { uid: string },
  loading: false,
  isEmailVerifiedOrTrusted: true,
  signOut: async () => {},
}));

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => stableAuth,
}));

// Stable mock for useUser. The form auto-tracks newly created metrics
// via setTrackedMetrics; the test doesn't assert on persistence so a
// noop is fine. vi.hoisted keeps the same object instance across calls
// so any in-effect dep on the result doesn't re-fire on every render.
const userMock = vi.hoisted(() => ({
  loadState: { status: "missing" as const },
  updateProfile: vi.fn<(patch: Record<string, unknown>) => Promise<void>>(
    async () => {},
  ),
  setTrackedMetrics: vi.fn<
    (type: "health" | "performance" | "competition", ids: string[]) => Promise<void>
  >(async () => {}),
}));

vi.mock("../../contexts/UserContext", () => ({
  useUser: () => userMock,
}));

// Spy on logError so a test can check that a failed tracked-list write is
// logged (the real one also sends to Analytics in production builds).
const logErrorMock = vi.hoisted(() => vi.fn());
vi.mock("../../utils/logError", () => ({ logError: logErrorMock }));

vi.mock("../../contexts/DataContext", async () => {
  // Import inside the async factory so we get the real
  // emptyHealthEntry — vi.mock factories are hoisted above static
  // imports, so we cannot reach top-level imports from here.
  const { emptyHealthEntry } = await import("../../types/data");
  return {
    useData: () => ({
      health: {
        status: "loaded",
        entries: [
          {
            ...emptyHealthEntry("2026-05-01"),
            customMetrics: { c_x: 30 },
          },
        ],
      },
      performance: { status: "loaded", entries: [] },
      competition: { status: "loaded", entries: [] },
      setHealthEntry: vi.fn(),
      setPerformanceEntry: vi.fn(),
      setCompetitionEntry: vi.fn(),
    }),
  };
});

import { render, screen, waitFor, within, type RenderOptions } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import {
  onSnapshot as mockedOnSnapshot,
  setDoc as mockedSetDoc,
  updateDoc as mockedUpdateDoc,
} from "firebase/firestore";
import { CustomMetricsProvider } from "../../contexts/CustomMetricsContext";
import { MetricOverridesProvider } from "../../contexts/MetricOverridesContext";
import type { CustomMetricDef } from "../../types/customMetrics";
import { PERFORMANCE_METRICS } from "../../metrics/performanceMetrics";
import { CustomMetricForm } from "./CustomMetricForm";
import { OpenCoachCards } from "../../test/coachCards";
import { tourTargetIds } from "../../test/tourTargets";
import {
  expectFormOrder,
  expectHeroHookWrapsBothFields,
  preview,
  previewChart,
  previewGoalLine,
  type FormOrder,
} from "../../test/editFormHelpers";

// Probe the current route's pathname into the DOM so a redirect can be
// asserted by reading testid="loc" rather than spying on history.
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="loc">{location.pathname}</div>;
}

function renderAt(path: string, options: Pick<RenderOptions, "wrapper"> = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <CustomMetricsProvider>
        <MetricOverridesProvider initialOverrides={[]}>
          <Routes>
            <Route path="/add-metric/new" element={<CustomMetricForm />} />
            <Route path="/add-metric/:type/new" element={<CustomMetricForm />} />
            <Route path="/add-metric/:type/:metricId" element={<CustomMetricForm />} />
            <Route path="/setup/tracking" element={<div>back to tracking setup</div>} />
          </Routes>
        </MetricOverridesProvider>
      </CustomMetricsProvider>
    </MemoryRouter>,
    options,
  );
}

async function chooseCategory(
  user: ReturnType<typeof userEvent.setup>,
  label: "Wellness" | "Performance" | "Competition",
) {
  await user.click(screen.getByRole("radio", { name: label }));
}

describe("CustomMetricForm (create)", () => {
  it("requires a name", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(screen.getByText(/name is required/i)).toBeInTheDocument();
  });

  it("saves a numeric metric on submit and navigates back", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");

    await user.type(screen.getByLabelText(/name/i), "Stretch Minutes");
    await user.type(screen.getByLabelText(/unit/i), "min");
    await user.clear(screen.getByLabelText("Goal"));
    await user.type(screen.getByLabelText("Goal"), "15");
    await user.clear(screen.getByLabelText(/y-axis top/i));
    await user.type(screen.getByLabelText(/y-axis top/i), "60");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(screen.getByText("back to tracking setup")).toBeInTheDocument();
    });
    expect(mockedSetDoc).toHaveBeenCalledTimes(1);
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        name: "Stretch Minutes",
        metricType: "health",
        unit: "min",
        goalRaw: 15,
        referenceUrl: "",
      }),
    );
  });

  it("persists a schedule, defaulting a new health metric to daily", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");

    await user.type(screen.getByLabelText(/name/i), "Weigh-in");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ schedule: { period: "daily" } }),
    );
  });

  it("persists the schedule the user chooses in the editor", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");

    await user.type(screen.getByLabelText(/name/i), "Weigh-in");
    await user.selectOptions(screen.getByLabelText("Schedule"), "weekly");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ schedule: { period: "weekly", count: 1 } }),
    );
  });

  it("persists a valid Reference URL when provided", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");

    await user.type(screen.getByLabelText(/name/i), "Stretch Minutes");
    await user.type(
      screen.getByLabelText(/reference url/i),
      "https://example.com/stretch",
    );
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(screen.getByText("back to tracking setup")).toBeInTheDocument();
    });
    expect(mockedSetDoc).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        referenceUrl: "https://example.com/stretch",
      }),
    );
  });

  it("rejects an invalid Reference URL with a clear error", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");

    await user.type(screen.getByLabelText(/name/i), "Stretch Minutes");
    await user.type(
      screen.getByLabelText(/reference url/i),
      "not a url",
    );
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(
      screen.getByText(/reference url must be a valid/i),
    ).toBeInTheDocument();
    // The form must NOT navigate away when validation fails.
    expect(screen.queryByText("back to tracking setup")).toBeNull();
  });

  it("rejects javascript: and other non-http(s) protocols on the Reference URL", async () => {
    // `new URL("javascript:alert(1)")` parses successfully, but
    // rendering that into <a href> would execute arbitrary code on
    // click. The protocol guard restricts to http(s).
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");

    await user.type(screen.getByLabelText(/name/i), "Stretch Minutes");
    await user.type(
      screen.getByLabelText(/reference url/i),
      "javascript:alert(1)",
    );
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(
      screen.getByText(/http:\/\/ or https:\/\//i),
    ).toBeInTheDocument();
    expect(screen.queryByText("back to tracking setup")).toBeNull();
  });
});

describe("CustomMetricForm (edit confirmation)", () => {
  it("prompts before saving a unit change when entries exist", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    const seed: CustomMetricDef[] = [
      {
        id: "c_x",
        ownerId: "u1",
        name: "Stretch Minutes",
        metricType: "health",
        primitive: "numeric",
        inputType: "numeric",
        unit: "min",
        goalRaw: 15,
        yTopRaw: 60,
        yBottomRaw: 0,
        avgDecimals: 1,
        referenceUrl: "",
        createdAt: 0,
        updatedAt: 0,
      },
    ];

    render(
      <CustomMetricsProvider initialMetrics={seed}>
        <MemoryRouter initialEntries={["/add-metric/health/c_x"]}>
          <Routes>
            <Route
              path="/add-metric/:type/:metricId"
              element={<CustomMetricForm />}
            />
            <Route
              path="/setup/tracking"
              element={<div>back to tracking setup</div>}
            />
          </Routes>
        </MemoryRouter>
      </CustomMetricsProvider>,
    );

    await user.clear(screen.getByLabelText(/unit/i));
    await user.type(screen.getByLabelText(/unit/i), "minutes");
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy.mock.calls[0][0]).toMatch(/unit/i);
    expect(screen.queryByText("back to tracking setup")).toBeNull();

    confirmSpy.mockRestore();
  });

  it("prompts before saving a level-values change when entries exist", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    // c_x is the id the DataContext mock seeds an entry for, so
    // hasEntriesForMetric("c_x") returns true at submit time.
    const seed: CustomMetricDef[] = [
      {
        id: "c_x",
        ownerId: "u1",
        name: "My Mood",
        metricType: "health",
        primitive: "ordinal",
        inputType: "radio",
        levels: [
          { label: "Low", value: 1 },
          { label: "High", value: 5 },
        ],
        yTopRaw: 5,
        yBottomRaw: 1,
        avgDecimals: 1,
        referenceUrl: "",
        createdAt: 0,
        updatedAt: 0,
      },
    ];

    render(
      <CustomMetricsProvider initialMetrics={seed}>
        <MemoryRouter initialEntries={["/add-metric/health/c_x"]}>
          <Routes>
            <Route
              path="/add-metric/:type/:metricId"
              element={<CustomMetricForm />}
            />
            <Route
              path="/setup/tracking"
              element={<div>back to tracking setup</div>}
            />
          </Routes>
        </MemoryRouter>
      </CustomMetricsProvider>,
    );

    // Remap High from 5 to 3. A stored entry of `5` for this metric
    // would now be out of the new value set, reinterpreting (or
    // dropping) the data - exactly what the prompt protects against.
    const values = screen.getAllByLabelText(/^value/i);
    await user.clear(values[1]);
    await user.type(values[1], "3");
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy.mock.calls[0][0]).toMatch(/level values/i);
    // Confirm returned false, so we should not have navigated.
    expect(screen.queryByText("back to tracking setup")).toBeNull();

    confirmSpy.mockRestore();
  });

  it("does NOT prompt when a level-row reorder leaves the value set unchanged", async () => {
    // Reordering [Low=1, High=5] to [High=5, Low=1] preserves the
    // multiset of stored values; entries keep their meaning. The
    // levels-changed check uses sorted values so position-only edits
    // don't trip the prompt.
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    const seed: CustomMetricDef[] = [
      {
        id: "c_x",
        ownerId: "u1",
        name: "My Mood",
        metricType: "health",
        primitive: "ordinal",
        inputType: "radio",
        levels: [
          { label: "Low", value: 1 },
          { label: "High", value: 5 },
        ],
        yTopRaw: 5,
        yBottomRaw: 1,
        avgDecimals: 1,
        referenceUrl: "",
        createdAt: 0,
        updatedAt: 0,
      },
    ];

    render(
      <CustomMetricsProvider initialMetrics={seed}>
        <MemoryRouter initialEntries={["/add-metric/health/c_x"]}>
          <Routes>
            <Route
              path="/add-metric/:type/:metricId"
              element={<CustomMetricForm />}
            />
            <Route
              path="/setup/tracking"
              element={<div>back to tracking setup</div>}
            />
          </Routes>
        </MemoryRouter>
      </CustomMetricsProvider>,
    );

    // Swap row 0's label "Low"→"High" + value 1→5 and row 1's "High"→"Low" + 5→1.
    // After the swap the multiset of values is still {1, 5}.
    const labels = screen.getAllByLabelText(/^label/i);
    const values = screen.getAllByLabelText(/^value/i);
    await user.clear(labels[0]);
    await user.type(labels[0], "High");
    await user.clear(values[0]);
    await user.type(values[0], "5");
    await user.clear(labels[1]);
    await user.type(labels[1], "Low");
    await user.clear(values[1]);
    await user.type(values[1], "1");
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});

describe("CustomMetricForm (validation)", () => {
  // The Infinity / NaN branch of the !Number.isFinite check isn't
  // tested here because jsdom's type="number" input rejects exotic
  // values like "1e500" / "abc" before they reach the React state, so
  // typing them through the form is not a reliable harness. The
  // runtime fallback (customDefToChartConfig clamping) is unit-tested
  // alongside that helper instead.

  it("rejects decimals above 100 (toFixed RangeError boundary)", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");

    await user.type(screen.getByLabelText(/name/i), "Bad");
    await user.clear(screen.getByLabelText(/decimals/i));
    await user.type(screen.getByLabelText(/decimals/i), "1000");
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(
      screen.getByText(/decimals must be an integer between 0 and 100/i),
    ).toBeInTheDocument();
  });

  it("rejects non-integer decimals", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");

    await user.type(screen.getByLabelText(/name/i), "Bad");
    await user.clear(screen.getByLabelText(/decimals/i));
    await user.type(screen.getByLabelText(/decimals/i), "1.5");
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(
      screen.getByText(/decimals must be an integer between 0 and 100/i),
    ).toBeInTheDocument();
  });
});

describe("CustomMetricForm (canonical-route redirect)", () => {
  it("redirects a mismatched-type edit URL to the canonical type+id", () => {
    const seed: CustomMetricDef[] = [
      {
        id: "c_p",
        ownerId: "u1",
        name: "5K Time",
        metricType: "competition",
        primitive: "numeric",
        inputType: "numeric",
        unit: "min",
        goalRaw: 25,
        yTopRaw: 40,
        yBottomRaw: 15,
        avgDecimals: 1,
        referenceUrl: "",
        createdAt: 0,
        updatedAt: 0,
      },
    ];
    render(
      <CustomMetricsProvider initialMetrics={seed}>
        <MemoryRouter initialEntries={["/add-metric/health/c_p"]}>
          <Routes>
            <Route
              path="/add-metric/:type/:metricId"
              element={<CustomMetricForm />}
            />
          </Routes>
          <LocationProbe />
        </MemoryRouter>
      </CustomMetricsProvider>,
    );
    // Without the redirect, the form would render at the health URL
    // for a competition-typed metric — Cancel/Save/Delete would then
    // push the wrong navigation. The outer gate must rewrite the URL
    // to the metric's actual metricType.
    expect(screen.getByTestId("loc").textContent).toBe(
      "/add-metric/competition/c_p",
    );
  });
});

// Thin wrapper that renders the create form for a given metric type.
// Mirrors renderAt but with a more descriptive name for the new tests.
function renderCreateForm(type: "health" | "competition" | "performance") {
  renderAt(`/add-metric/${type}/new`);
}

describe("CustomMetricForm — top-level type chooser", () => {
  it("renders three top-level buttons: Numeric, Scale, Y/N", () => {
    renderCreateForm("health");
    expect(screen.getByRole("radio", { name: /numeric/i })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /scale/i })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /y\/n/i })).toBeTruthy();
  });

  it("shows the levels editor for Scale but not Numeric or Y/N", async () => {
    const user = userEvent.setup();
    renderCreateForm("health");
    // Numeric (initial): no table.
    expect(screen.queryByRole("table")).toBeNull();
    // Scale: editable table.
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getByRole("button", { name: /add row/i })).toBeTruthy();
    // Y/N is a fixed No/Yes preset - no levels editor.
    await user.click(screen.getByRole("radio", { name: /y\/n/i }));
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("preserves in-progress Scale rows across a Y/N detour", async () => {
    const user = userEvent.setup();
    renderCreateForm("health");
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    // Type into the two seeded rows.
    const labels = screen.getAllByLabelText(/^label/i);
    const values = screen.getAllByLabelText(/^value/i);
    await user.type(labels[0], "Low");
    await user.type(values[0], "1");
    await user.type(labels[1], "High");
    await user.type(values[1], "9");
    // Detour through Y/N (which has no levels editor); the user's Scale
    // edits must survive untouched.
    await user.click(screen.getByRole("radio", { name: /y\/n/i }));
    expect(screen.queryByRole("table")).toBeNull();
    // Back to Scale - the user's rows are restored.
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    expect((screen.getByLabelText(/^Label for row 1$/i) as HTMLInputElement).value).toBe("Low");
    expect((screen.getByLabelText(/^Value for row 1$/i) as HTMLInputElement).value).toBe("1");
    expect((screen.getByLabelText(/^Label for row 2$/i) as HTMLInputElement).value).toBe("High");
    expect((screen.getByLabelText(/^Value for row 2$/i) as HTMLInputElement).value).toBe("9");
  });


  it("greys out goal when Y/N is selected (per spec)", async () => {
    const user = userEvent.setup();
    renderCreateForm("health");
    await user.click(screen.getByRole("radio", { name: /y\/n/i }));
    const goal = screen.getByLabelText(/^goal$/i) as HTMLInputElement;
    expect(goal.disabled).toBe(true);
  });

  it("greys out decimals when Y/N is selected", async () => {
    const user = userEvent.setup();
    renderCreateForm("health");
    await user.click(screen.getByRole("radio", { name: /y\/n/i }));
    const decimals = screen.getByLabelText(/^decimals$/i) as HTMLInputElement;
    expect(decimals.disabled).toBe(true);
  });

  it("displays y-axis range as 0..1 when Y/N is selected", async () => {
    const user = userEvent.setup();
    renderCreateForm("health");
    await user.click(screen.getByRole("radio", { name: /y\/n/i }));
    expect((screen.getByLabelText(/y-axis top/i) as HTMLInputElement).value).toBe("1");
    expect((screen.getByLabelText(/y-axis bottom/i) as HTMLInputElement).value).toBe("0");
  });

  it("displays y-axis range derived from levels as the user fills Scale", async () => {
    const user = userEvent.setup();
    renderCreateForm("health");
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    // With both seeded rows blank, the derivation has nothing to chew
    // on - the disabled fields render empty so the user isn't told a
    // misleading range exists yet.
    expect((screen.getByLabelText(/y-axis top/i) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/y-axis bottom/i) as HTMLInputElement).value).toBe("");
    // Fill in the two seeded rows: values 2 and 7.
    const values = screen.getAllByLabelText(/^value/i);
    await user.type(values[0], "2");
    await user.type(values[1], "7");
    expect((screen.getByLabelText(/y-axis top/i) as HTMLInputElement).value).toBe("7");
    expect((screen.getByLabelText(/y-axis bottom/i) as HTMLInputElement).value).toBe("2");
  });

  it("greys out y-axis range when Scale is selected", async () => {
    const user = userEvent.setup();
    renderCreateForm("health");
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    expect((screen.getByLabelText(/y-axis top/i) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText(/y-axis bottom/i) as HTMLInputElement).disabled).toBe(true);
  });
});

describe("CustomMetricForm — submit shape per top-level type", () => {
  it("writes primitive='numeric' with the full numeric config when Numeric is chosen", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("health");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText(/^metric name$/i), "Steps");
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    const payload = (mockedSetDoc as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(payload.primitive).toBe("numeric");
    expect(payload.levels).toBeUndefined();
    expect(payload.unit).toBe("");
    expect(payload.goalRaw).toBe(0);
  });

  it("writes primitive='ordinal' and the Y/N levels when Y/N is chosen", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("health");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText(/^metric name$/i), "Slept Well?");
    await user.click(screen.getByRole("radio", { name: /y\/n/i }));
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    const payload = (mockedSetDoc as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(payload.primitive).toBe("ordinal");
    expect(payload.inputType).toBe("radio");
    expect(payload.levels).toEqual([
      { label: "No", value: 0 },
      { label: "Yes", value: 1 },
    ]);
    expect(payload.yTopRaw).toBe(1);
    expect(payload.yBottomRaw).toBe(0);
    // Unit is now a common field across all types (empty when not filled).
    expect(payload.unit).toBe("");
  });

  // Picking Scale seeds two empty rows, so most of these tests
  // start from a 2-row baseline and either fill those rows or click
  // "Add row" to extend.
  it("derives yTop/yBottom from levels' min/max when Scale is chosen", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("health");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText(/^metric name$/i), "My Mood");
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    // Two seeded rows + one Add row click → three rows, matching the
    // Low/Mid/High shape this test exercises.
    await user.click(screen.getByRole("button", { name: /add row/i }));
    const labels = screen.getAllByLabelText(/^label/i);
    const values = screen.getAllByLabelText(/^value/i);
    await user.type(labels[0], "Low");
    await user.type(values[0], "1");
    await user.type(labels[1], "Mid");
    await user.type(values[1], "3");
    await user.type(labels[2], "High");
    await user.type(values[2], "5");
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    const payload = (mockedSetDoc as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(payload.primitive).toBe("ordinal");
    expect(payload.levels).toEqual([
      { label: "Low", value: 1 },
      { label: "Mid", value: 3 },
      { label: "High", value: 5 },
    ]);
    expect(payload.yTopRaw).toBe(5);
    expect(payload.yBottomRaw).toBe(1);
  });

  async function fillTwoLevelScale(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText(/^metric name$/i), "My Mood");
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    const labels = screen.getAllByLabelText(/^label/i);
    const values = screen.getAllByLabelText(/^value/i);
    await user.type(labels[0], "Low");
    await user.type(values[0], "1");
    await user.type(labels[1], "High");
    await user.type(values[1], "5");
  }

  it("defaults a Scale metric's display style to cards", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("health");
    await chooseCategory(user, "Wellness");
    await fillTwoLevelScale(user);
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    const payload = (mockedSetDoc as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(payload.scaleDisplay).toBe("cards");
  });

  it("persists scaleDisplay='dropdown' when the user picks Dropdown", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("health");
    await chooseCategory(user, "Wellness");
    await fillTwoLevelScale(user);
    await user.selectOptions(screen.getByLabelText("Display style"), "dropdown");
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    const payload = (mockedSetDoc as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(payload.scaleDisplay).toBe("dropdown");
  });

  it("rejects Scale submit when any level is missing a value", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("health");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText(/^metric name$/i), "Bad");
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    // Both seeded rows get labels so the label check passes, then
    // leave row 1's value blank so the value check fires.
    const labels = screen.getAllByLabelText(/^label/i);
    const values = screen.getAllByLabelText(/^value/i);
    await user.type(labels[0], "Solo");
    await user.type(values[0], "1");
    await user.type(labels[1], "Duo");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(await screen.findByText(/each level needs a numeric value/i)).toBeTruthy();
    expect(mockedSetDoc).not.toHaveBeenCalled();
  });

  it("rejects Scale submit when fewer than 2 levels are defined", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("health");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText(/^metric name$/i), "Tiny");
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    // Remove both seeded rows so the count check fires on submit.
    // findAllByRole because the buttons appear after a state change.
    const removeButtons = await screen.findAllByRole("button", {
      name: /remove row/i,
    });
    expect(removeButtons).toHaveLength(2);
    await user.click(removeButtons[0]);
    // After the first click, the array re-indexes - find the new
    // remove button rather than reusing the stale reference.
    const remaining = screen.getAllByRole("button", { name: /remove row/i });
    await user.click(remaining[0]);
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(await screen.findByText(/at least two levels/i)).toBeTruthy();
    expect(mockedSetDoc).not.toHaveBeenCalled();
  });

  it("rejects Scale submit when level values are not unique", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("health");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText(/^metric name$/i), "Dup");
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    // Two seeded rows are exactly right for the dup test.
    const labels = screen.getAllByLabelText(/^label/i);
    const values = screen.getAllByLabelText(/^value/i);
    await user.type(labels[0], "A");
    await user.type(values[0], "1");
    await user.type(labels[1], "B");
    await user.type(values[1], "1");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(await screen.findByText(/level values must be unique/i)).toBeTruthy();
    expect(mockedSetDoc).not.toHaveBeenCalled();
  });

  it("rejects a blank Goal on a Numeric metric instead of saving 0", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("health");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText(/^metric name$/i), "Push-ups");
    await user.clear(screen.getByLabelText("Goal"));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(await screen.findByText("Goal is required.")).toBeInTheDocument();
    expect(mockedSetDoc).not.toHaveBeenCalled();
  });

  it("rejects a blank Goal on a Scale metric instead of saving 0", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("health");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText(/^metric name$/i), "Energy");
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    const labels = screen.getAllByLabelText(/^label/i);
    const values = screen.getAllByLabelText(/^value/i);
    await user.type(labels[0], "Low");
    await user.type(values[0], "1");
    await user.type(labels[1], "High");
    await user.type(values[1], "2");
    await user.clear(screen.getByLabelText("Goal"));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(await screen.findByText("Goal is required.")).toBeInTheDocument();
    expect(mockedSetDoc).not.toHaveBeenCalled();
  });

  it("saves a Y/N metric when Goal is blank (Y/N has no goal)", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("health");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText(/^metric name$/i), "Stretched");
    await user.clear(screen.getByLabelText("Goal"));
    await user.click(screen.getByRole("radio", { name: /y\/n/i }));
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    expect(screen.queryByText("Goal is required.")).toBeNull();
  });

  it("rejects a blank Decimals field instead of saving 0", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("health");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText(/^metric name$/i), "Push-ups");
    await user.clear(screen.getByLabelText("Decimals"));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(await screen.findByText("Decimals is required.")).toBeInTheDocument();
    expect(mockedSetDoc).not.toHaveBeenCalled();
  });
});

// Helper: renders the edit form for an existing metric seeded into the
// CustomMetricsContext via initialMetrics. Mirrors the pattern used in
// the "edit confirmation" describe block above.
function renderEditForm(type: "health" | "competition", def: CustomMetricDef) {
  render(
    <CustomMetricsProvider initialMetrics={[def]}>
      <MemoryRouter initialEntries={[`/add-metric/${type}/${def.id}`]}>
        <Routes>
          <Route
            path="/add-metric/:type/:metricId"
            element={<CustomMetricForm />}
          />
          <Route
            path="/setup/tracking"
            element={<div>back to tracking setup</div>}
          />
        </Routes>
      </MemoryRouter>
    </CustomMetricsProvider>,
  );
}

describe("CustomMetricForm — edit-mode inference", () => {
  it("opens with Numeric selected for an existing numeric metric", () => {
    renderEditForm("health", {
      id: "c_x",
      ownerId: "u1",
      name: "Steps",
      metricType: "health",
      primitive: "numeric",
      unit: "steps",
      goalRaw: 10000,
      yTopRaw: 20000,
      yBottomRaw: 0,
      avgDecimals: 0,
      inputType: "numeric",
      referenceUrl: "",
      createdAt: 0,
      updatedAt: 0,
    });
    expect((screen.getByRole("radio", { name: /numeric/i }) as HTMLInputElement).checked).toBe(true);
  });

  it("seeds a canonical time unit when a time metric's stored unit is non-canonical", () => {
    renderEditForm("health", {
      id: "c_t",
      ownerId: "u1",
      name: "Sleep",
      metricType: "health",
      primitive: "numeric",
      unit: "hr/night",
      timePrecision: "m",
      goalRaw: 8,
      yTopRaw: 12,
      yBottomRaw: 0,
      avgDecimals: 0,
      inputType: "numeric",
      referenceUrl: "",
      createdAt: 0,
      updatedAt: 0,
    });
    // Format opens on Time (timePrecision present); the Unit select must
    // hold a valid canonical value mapped from "hr/night", not the raw
    // stored string (which would blank the control and warn).
    const unitSelect = screen
      .getByRole("option", { name: "hr" })
      .closest("select") as HTMLSelectElement;
    expect(unitSelect.value).toBe("hr");
  });

  it("defaults the time unit to min when a non-time metric is switched to Time", async () => {
    const user = userEvent.setup();
    renderEditForm("health", {
      id: "c_k",
      ownerId: "u1",
      name: "Body Weight",
      metricType: "health",
      primitive: "numeric",
      unit: "kg",
      goalRaw: 70,
      yTopRaw: 100,
      yBottomRaw: 0,
      avgDecimals: 1,
      inputType: "numeric",
      referenceUrl: "",
      createdAt: 0,
      updatedAt: 0,
    });
    await user.click(screen.getByRole("radio", { name: /time/i }));
    const unitSelect = screen
      .getByRole("option", { name: "hr" })
      .closest("select") as HTMLSelectElement;
    // "kg" is not a canonical time unit, so the select falls back to min
    // rather than receiving an invalid value.
    expect(unitSelect.value).toBe("min");
  });

  it("opens with Y/N selected for an ordinal metric with the canonical No/Yes levels", () => {
    renderEditForm("health", {
      id: "c_x",
      ownerId: "u1",
      name: "Slept Well?",
      metricType: "health",
      primitive: "ordinal",
      levels: [
        { label: "No", value: 0 },
        { label: "Yes", value: 1 },
      ],
      yTopRaw: 1,
      yBottomRaw: 0,
      avgDecimals: 1,
      inputType: "radio",
      referenceUrl: "",
      createdAt: 0,
      updatedAt: 0,
    });
    expect((screen.getByRole("radio", { name: /y\/n/i }) as HTMLInputElement).checked).toBe(true);
  });

  // A saved display style has to survive a round trip through the form.
  // The create path is covered above; these pin the edit path, where the
  // draft is seeded from the stored metric rather than from EMPTY_DRAFT -
  // a re-seed regression would silently reset a user's dropdown to cards
  // the next time they touched anything else on the metric.
  const DROPDOWN_SCALE: CustomMetricDef = {
    id: "c_d",
    ownerId: "u1",
    name: "Effort",
    metricType: "health",
    primitive: "ordinal",
    levels: [
      { label: "Low", value: 1 },
      { label: "High", value: 5 },
    ],
    yTopRaw: 5,
    yBottomRaw: 1,
    avgDecimals: 1,
    inputType: "radio",
    scaleDisplay: "dropdown",
    referenceUrl: "",
    createdAt: 0,
    updatedAt: 0,
  };

  it("opens with Display style on Dropdown for a metric saved that way", () => {
    renderEditForm("health", DROPDOWN_SCALE);
    expect(
      (screen.getByLabelText("Display style") as HTMLSelectElement).value,
    ).toBe("dropdown");
  });

  it("keeps a saved dropdown when the metric is edited and saved", async () => {
    (mockedUpdateDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderEditForm("health", DROPDOWN_SCALE);

    // Touch an unrelated field, so this asserts the display style survives
    // an ordinary edit rather than a no-op save.
    await user.clear(screen.getByLabelText(/^metric name$/i));
    await user.type(screen.getByLabelText(/^metric name$/i), "Effort Level");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(mockedUpdateDoc).toHaveBeenCalled());
    const patch = (mockedUpdateDoc as ReturnType<typeof vi.fn>).mock.calls.at(
      -1,
    )![1];
    expect(patch.scaleDisplay).toBe("dropdown");
  });

  it("persists a switch back to cards", async () => {
    (mockedUpdateDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderEditForm("health", DROPDOWN_SCALE);

    await user.selectOptions(screen.getByLabelText("Display style"), "cards");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(mockedUpdateDoc).toHaveBeenCalled());
    const patch = (mockedUpdateDoc as ReturnType<typeof vi.fn>).mock.calls.at(
      -1,
    )![1];
    expect(patch.scaleDisplay).toBe("cards");
  });

  it("opens with Scale selected for an ordinal metric with other levels", () => {
    renderEditForm("health", {
      id: "c_x",
      ownerId: "u1",
      name: "Mood",
      metricType: "health",
      primitive: "ordinal",
      levels: [
        { label: "Low", value: 1 },
        { label: "Mid", value: 3 },
        { label: "High", value: 5 },
      ],
      yTopRaw: 5,
      yBottomRaw: 1,
      avgDecimals: 1,
      inputType: "radio",
      referenceUrl: "",
      createdAt: 0,
      updatedAt: 0,
    });
    expect((screen.getByRole("radio", { name: /scale/i }) as HTMLInputElement).checked).toBe(true);
  });
});

describe("CustomMetricForm (built-in metric gateway)", () => {
  it("renders the override form for a built-in metric id", async () => {
    // leanMass is a built-in health metric — the gateway should route to
    // MetricOverrideForm, which shows a locked (read-only) Name field.
    renderAt("/add-metric/health/leanMass");
    const name = await screen.findByLabelText("Name");
    expect(name).toHaveAttribute("readonly");
    expect((name as HTMLInputElement).value).toBe("Lean Mass");
  });
});

describe("CustomMetricForm (auto-track on create)", () => {
  it("adds the new metric id to trackedHealthMetrics on the first profile create", async () => {
    // userMock starts with loadState.status === "missing" (no profile
    // doc yet), so the auto-track flows through updateProfile rather
    // than setTrackedMetrics. Reset the mock so we see only this test's
    // call (other tests in this file also exercise the auto-track path).
    userMock.updateProfile.mockClear();

    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");

    await user.type(screen.getByLabelText(/name/i), "Stretch Time");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(userMock.updateProfile).toHaveBeenCalled();
    });
    const call = userMock.updateProfile.mock.calls.at(-1)?.[0] as
      | { trackedHealthMetrics?: string[] }
      | undefined;
    // The freshly minted custom-metric id first, then the built-in defaults.
    expect(call?.trackedHealthMetrics?.[0]).toMatch(/^c_/);
    expect(call?.trackedHealthMetrics?.length).toBeGreaterThan(1);
  });
});

describe("CustomMetricForm (duplicate-name validation)", () => {
  it("warns and disables Save when the name matches a built-in metric", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");

    await user.type(screen.getByLabelText(/^metric name$/i), "Urine Color");

    expect(screen.getByText(/already exists/i)).toBeInTheDocument();
    expect(
      (screen.getByRole("button", { name: /^save$/i }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("matches built-in names case-insensitively", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");

    await user.type(screen.getByLabelText(/^metric name$/i), "uRiNe cOlOr");

    expect(screen.getByText(/already exists/i)).toBeInTheDocument();
  });

  it("fills the field with the (2) suffix and re-enables Save when the user insists", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");

    await user.type(screen.getByLabelText(/^metric name$/i), "Urine Color");
    await user.click(
      screen.getByRole("button", { name: /use .*urine color \(2\).* instead/i }),
    );

    expect((screen.getByLabelText(/^metric name$/i) as HTMLInputElement).value).toBe(
      "Urine Color (2)",
    );
    expect(screen.queryByText(/already exists/i)).toBeNull();

    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => {
      expect(screen.getByText("back to tracking setup")).toBeInTheDocument();
    });
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: "Urine Color (2)" }),
    );
  });

  it("does not warn for a name that collides with nothing", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");

    await user.type(screen.getByLabelText(/^metric name$/i), "Stretch Minutes");

    expect(screen.queryByText(/already exists/i)).toBeNull();
    expect(
      (screen.getByRole("button", { name: /^save$/i }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("does not warn in edit mode when the metric keeps its own name", () => {
    renderEditForm("health", {
      id: "c_x",
      ownerId: "u1",
      name: "My Recovery Score",
      metricType: "health",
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
    });

    expect((screen.getByLabelText(/^metric name$/i) as HTMLInputElement).value).toBe(
      "My Recovery Score",
    );
    expect(screen.queryByText(/already exists/i)).toBeNull();
    expect(
      (screen.getByRole("button", { name: /^save$/i }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("gates create mode behind loading so the duplicate check can't run against a partial name set", () => {
    // Make onSnapshot subscribe but never emit, so the provider stays in
    // loading state (mirrors a deep-link/hard-refresh before the first
    // Firestore snapshot lands). Without the create-path loading gate the
    // body would mount with `existingNames` built only from the
    // synchronous built-ins — missing the user's own metrics — and let a
    // self-duplicate save through (addMetric checks id, not name).
    (mockedOnSnapshot as ReturnType<typeof vi.fn>).mockImplementationOnce(
      () => () => {},
    );
    renderAt("/add-metric/health/new");

    // The form must not be mounted while loading; a Loading placeholder
    // shows instead, so there's no Save path to bypass the dup check.
    expect(screen.queryByLabelText(/^name$/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /^save$/i })).toBeNull();
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it("warns in edit mode when renamed onto another existing name", async () => {
    const user = userEvent.setup();
    renderEditForm("health", {
      id: "c_x",
      ownerId: "u1",
      name: "My Recovery Score",
      metricType: "health",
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
    });

    await user.clear(screen.getByLabelText(/^metric name$/i));
    await user.type(screen.getByLabelText(/^metric name$/i), "Urine Color");

    expect(screen.getByText(/already exists/i)).toBeInTheDocument();
  });
});

describe("CustomMetricForm (performance)", () => {
  it("renders the form at /add-metric/performance/new instead of redirecting", () => {
    renderAt("/add-metric/performance/new");
    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.queryByText(/back to tracking setup/i)).toBeNull();
  });

  it("saves a numeric perf metric and persists with metricType performance", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/performance/new");
    await chooseCategory(user, "Performance");

    await user.type(screen.getByLabelText(/name/i), "Sprint Drill");
    await user.type(screen.getByLabelText(/unit/i), "sec");
    await user.clear(screen.getByLabelText("Goal"));
    await user.type(screen.getByLabelText("Goal"), "4.5");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(screen.getByText("back to tracking setup")).toBeInTheDocument();
    });
    expect(mockedSetDoc).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        name: "Sprint Drill",
        metricType: "performance",
        unit: "sec",
        goalRaw: 4.5,
      }),
    );
  });

  it("auto-tracks the new perf metric id into trackedPerformanceMetrics on first profile create", async () => {
    userMock.updateProfile.mockClear();

    const user = userEvent.setup();
    renderAt("/add-metric/performance/new");
    await chooseCategory(user, "Performance");

    await user.type(screen.getByLabelText(/name/i), "Sprint Drill");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(userMock.updateProfile).toHaveBeenCalled();
    });
    const call = userMock.updateProfile.mock.calls.at(-1)?.[0] as
      | { trackedPerformanceMetrics?: string[] }
      | undefined;
    expect(call?.trackedPerformanceMetrics).toEqual(
      expect.arrayContaining([expect.stringMatching(/^c_/)]),
    );
  });

  it("saves a time custom metric with timePrecision and a canonical unit", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("performance");
    await chooseCategory(user, "Performance");

    await user.type(screen.getByLabelText(/^metric name$/i), "400m Time");
    // Numeric is selected by default; switch the Format sub-choice to Time.
    await user.click(screen.getByRole("radio", { name: /^time$/i }));
    await user.selectOptions(screen.getByLabelText(/^unit$/i), "min");
    await user.selectOptions(screen.getByLabelText(/^precision$/i), "s");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    const payload = (mockedSetDoc as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(payload.timePrecision).toBe("s");
    expect(payload.unit).toBe("min");
    expect(payload.primitive).toBe("numeric");
  });

  it("omits timePrecision for a plain Number metric (proves the field is conditional)", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("performance");
    await chooseCategory(user, "Performance");

    await user.type(screen.getByLabelText(/^metric name$/i), "Plain Sprint Count");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    const payload = (mockedSetDoc as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(payload).not.toHaveProperty("timePrecision");
    expect(payload.primitive).toBe("numeric");
  });

  it("clamps precision to seconds when switching Unit from hr to min (DGT-19 finding 1)", async () => {
    // Regression: the Unit onChange only clamped precision when switching
    // TO "sec" (`u === "sec" ? "s" : draft.timePrecision`). Going from
    // Unit=hr/Precision=minutes to Unit=min left precision="m", an invalid
    // min+m combo (min's only valid precision is seconds) that would
    // desync the Precision <select> and persist a bad payload.
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderCreateForm("performance");
    await chooseCategory(user, "Performance");

    await user.type(screen.getByLabelText(/^metric name$/i), "Marathon Time");
    await user.click(screen.getByRole("radio", { name: /^time$/i }));
    await user.selectOptions(screen.getByLabelText(/^unit$/i), "hr");
    await user.selectOptions(screen.getByLabelText(/^precision$/i), "m");
    await user.selectOptions(screen.getByLabelText(/^unit$/i), "min");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    const payload = (mockedSetDoc as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(payload.timePrecision).toBe("s");
    expect(payload.unit).toBe("min");
  });

  it("routes a built-in perf metric id (oneRepMaxBench) to MetricOverrideForm", () => {
    renderAt("/add-metric/performance/oneRepMaxBench");
    // MetricOverrideForm shows Name and Unit locked (read-only). Unit
    // reads the MetricDefinition (`displayUnit ?? unit`, here "kg or lbs"),
    // not the chart CONFIG unit.
    expect(screen.getByLabelText("Name")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Unit")).toHaveAttribute("readonly");
    expect(
      (screen.getByLabelText("Unit") as HTMLInputElement).value,
    ).toBe("kg or lbs");
    // y-axis placeholders pull from the base CONFIG; expect the perf
    // bounds (0 and 250) rather than DEFAULT_CONFIG's 0/100.
    expect(
      (screen.getByLabelText(/^Y-axis top/) as HTMLInputElement).placeholder,
    ).toBe("250");
  });
});

describe("CustomMetricForm (category)", () => {
  function categoryRadio(label: string): HTMLInputElement {
    return screen.getByRole("radio", { name: label }) as HTMLInputElement;
  }
  function scheduleSelect(): HTMLSelectElement {
    return screen.getByLabelText("Schedule") as HTMLSelectElement;
  }

  it.each(["/add-metric/new", "/add-metric/competition/new"])(
    "starts with no category picked on %s",
    (path) => {
      renderAt(path);
      expect(
        screen.getByRole("group", { name: "Category" }),
      ).toBeInTheDocument();
      for (const label of ["Wellness", "Performance", "Competition"]) {
        expect(categoryRadio(label).checked).toBe(false);
      }
    },
  );

  it("doesn't save without a category, and says to choose one", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    userMock.setTrackedMetrics.mockClear();
    userMock.updateProfile.mockClear();
    const user = userEvent.setup();
    renderAt("/add-metric/new");

    await user.type(screen.getByLabelText(/name/i), "Rebound Drill");
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(
      screen.getByText("Choose a category before saving."),
    ).toBeInTheDocument();
    expect(mockedSetDoc).not.toHaveBeenCalled();
    expect(userMock.setTrackedMetrics).not.toHaveBeenCalled();
    expect(userMock.updateProfile).not.toHaveBeenCalled();
    expect(screen.queryByText("back to tracking setup")).toBeNull();
  });

  it("saves once a category is chosen after the error", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderAt("/add-metric/new");

    await user.type(screen.getByLabelText(/name/i), "Rebound Drill");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(
      screen.getByText("Choose a category before saving."),
    ).toBeInTheDocument();

    await chooseCategory(user, "Competition");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(screen.getByText("back to tracking setup")).toBeInTheDocument();
    });
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        name: "Rebound Drill",
        metricType: "competition",
      }),
    );
  });

  it("saves the picked category and tracks the metric under it", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    userMock.setTrackedMetrics.mockClear();
    const existingCompetitionIds = ["winningPercentage", "scores"];
    const savedLoadState = userMock.loadState;
    // A loaded profile sends the auto-track through setTrackedMetrics.
    (userMock as { loadState: unknown }).loadState = {
      status: "loaded",
      profile: {
        trackedHealthMetrics: ["sleepTime"],
        trackedPerformanceMetrics: [],
        trackedCompetitionMetrics: existingCompetitionIds,
      },
    };
    try {
      const user = userEvent.setup();
      renderAt("/add-metric/health/new");

      await user.type(screen.getByLabelText(/name/i), "Rebound Drill");
      await user.click(categoryRadio("Competition"));
      await user.click(screen.getByRole("button", { name: /save/i }));

      await waitFor(() => {
        expect(screen.getByText("back to tracking setup")).toBeInTheDocument();
      });
      expect(mockedSetDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          name: "Rebound Drill",
          metricType: "competition",
        }),
      );
      expect(userMock.setTrackedMetrics).toHaveBeenCalledTimes(1);
      const [type, ids] = userMock.setTrackedMetrics.mock.calls[0];
      expect(type).toBe("competition");
      expect(ids[0]).toMatch(/^c_/);
      expect(ids.slice(1)).toEqual(existingCompetitionIds);
    } finally {
      userMock.loadState = savedLoadState;
    }
  });

  it("starts a missing tracked list from the picked category's built-ins", async () => {
    userMock.setTrackedMetrics.mockClear();
    const savedLoadState = userMock.loadState;
    // trackedPerformanceMetrics is optional on a profile. Without it, the
    // new metric's list starts from the built-in Performance ids.
    (userMock as { loadState: unknown }).loadState = {
      status: "loaded",
      profile: {
        trackedHealthMetrics: ["sleepTime"],
        trackedCompetitionMetrics: [],
      },
    };
    try {
      const user = userEvent.setup();
      renderAt("/add-metric/health/new");

      await user.type(screen.getByLabelText(/name/i), "Ladder Drill");
      await user.click(categoryRadio("Performance"));
      await user.click(screen.getByRole("button", { name: /save/i }));

      await waitFor(() => {
        expect(screen.getByText("back to tracking setup")).toBeInTheDocument();
      });
      expect(userMock.setTrackedMetrics).toHaveBeenCalledTimes(1);
      const [type, ids] = userMock.setTrackedMetrics.mock.calls[0];
      expect(type).toBe("performance");
      expect(ids[0]).toMatch(/^c_/);
      expect(ids.slice(1)).toEqual(PERFORMANCE_METRICS.map((m) => m.id));
    } finally {
      userMock.loadState = savedLoadState;
    }
  });

  it("moves the schedule default with the category until the user changes it", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    expect(scheduleSelect().value).toBe("daily");

    await user.click(categoryRadio("Competition"));
    expect(scheduleSelect().value).toBe("irregular");

    await user.click(categoryRadio("Wellness"));
    expect(scheduleSelect().value).toBe("daily");
  });

  it("keeps the count box mounted and focused on the first schedule edit", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    const count = screen.getByLabelText("Times per day") as HTMLInputElement;

    await user.clear(count);
    // The same element, still focused, still empty: a remount would put a
    // new input in its place showing "1".
    expect(screen.getByLabelText("Times per day")).toBe(count);
    expect(count).toHaveFocus();
    expect(count.value).toBe("");

    await user.type(count, "3");
    expect(count.value).toBe("3");
  });

  it("keeps the user's schedule when the category changes after that", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");

    await user.selectOptions(scheduleSelect(), "weekly");
    await user.click(categoryRadio("Competition"));
    expect(scheduleSelect().value).toBe("weekly");

    await user.type(screen.getByLabelText(/name/i), "Film Review");
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        metricType: "competition",
        schedule: { period: "weekly", count: 1 },
      }),
    );
  });

  const COMPETITION_METRIC: CustomMetricDef = {
    id: "c_c",
    ownerId: "u1",
    name: "Rebound Drill",
    metricType: "competition",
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

  it("shows the category locked, with a hint, on edit", () => {
    renderEditForm("competition", COMPETITION_METRIC);
    for (const label of ["Wellness", "Performance", "Competition"]) {
      expect(categoryRadio(label).disabled).toBe(true);
    }
    expect(categoryRadio("Competition").checked).toBe(true);
    const hint = screen.getByText("Can't be changed once metric is saved.");
    expect(screen.getByRole("group", { name: "Category" })).toHaveAttribute(
      "aria-describedby",
      hint.id,
    );
  });

  it("marks only the unpicked options as locked on edit", () => {
    renderEditForm("competition", COMPETITION_METRIC);
    const label = (name: string) => categoryRadio(name).closest("label")!;
    expect(label("Wellness").className).toMatch(/typeOptionLocked/);
    expect(label("Performance").className).toMatch(/typeOptionLocked/);
    expect(label("Competition").className).not.toMatch(/typeOptionLocked/);
  });

  it("shows the category hint on create", () => {
    renderAt("/add-metric/new");
    const hint = screen.getByText("Can't be changed once metric is saved.");
    expect(screen.getByRole("group", { name: "Category" })).toHaveAttribute(
      "aria-describedby",
      hint.id,
    );
  });

  it("does not mark any option as locked on create", () => {
    renderAt("/add-metric/health/new");
    for (const name of ["Wellness", "Performance", "Competition"]) {
      expect(categoryRadio(name).closest("label")!.className).not.toMatch(
        /typeOptionLocked/,
      );
    }
  });

  it("keeps the category unchanged when an edit is saved", async () => {
    (mockedUpdateDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderEditForm("competition", COMPETITION_METRIC);

    await user.clear(screen.getByLabelText(/^metric name$/i));
    await user.type(screen.getByLabelText(/^metric name$/i), "Rebound Drills");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(mockedUpdateDoc).toHaveBeenCalled());
    const patch = (mockedUpdateDoc as ReturnType<typeof vi.fn>).mock.calls.at(
      -1,
    )![1];
    expect(patch.metricType).toBe("competition");
  });
});

describe("CustomMetricForm (Add Personal Metric)", () => {
  function categoryRadio(label: string): HTMLInputElement {
    return screen.getByRole("radio", { name: label }) as HTMLInputElement;
  }
  function scheduleSelect(): HTMLSelectElement {
    return screen.getByLabelText("Schedule") as HTMLSelectElement;
  }
  const LOADED_PROFILE = {
    status: "loaded",
    profile: {
      trackedHealthMetrics: ["sleepTime"],
      trackedPerformanceMetrics: ["fortyYardDash", "beepTest"],
      trackedCompetitionMetrics: [],
    },
  };

  it("opens the create form at /add-metric/new with no category picked", () => {
    renderAt("/add-metric/new");
    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.queryByText(/back to tracking setup/i)).toBeNull();
    expect(categoryRadio("Wellness").checked).toBe(false);
    expect(categoryRadio("Performance").checked).toBe(false);
    expect(categoryRadio("Competition").checked).toBe(false);
    // With no category, the schedule starts at Wellness's default.
    expect(scheduleSelect().value).toBe("daily");
  });

  it("saves the picked category and puts the new id first in its tracked list", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    userMock.setTrackedMetrics.mockClear();
    const savedLoadState = userMock.loadState;
    (userMock as { loadState: unknown }).loadState = LOADED_PROFILE;
    try {
      const user = userEvent.setup();
      renderAt("/add-metric/new");

      await user.type(screen.getByLabelText(/name/i), "Agility Drill");
      await user.click(categoryRadio("Performance"));
      await user.click(screen.getByRole("button", { name: /save/i }));

      await waitFor(() => {
        expect(screen.getByText("back to tracking setup")).toBeInTheDocument();
      });
      expect(mockedSetDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          name: "Agility Drill",
          metricType: "performance",
        }),
      );
      expect(userMock.setTrackedMetrics).toHaveBeenCalledTimes(1);
      const [type, ids] = userMock.setTrackedMetrics.mock.calls[0];
      expect(type).toBe("performance");
      expect(ids[0]).toMatch(/^c_/);
      expect(ids.slice(1)).toEqual(["fortyYardDash", "beepTest"]);
    } finally {
      userMock.loadState = savedLoadState;
    }
  });

  it("logs a failed tracked-list write and still returns to the setup page", async () => {
    logErrorMock.mockClear();
    userMock.setTrackedMetrics.mockClear();
    const failure = new Error("permission-denied");
    userMock.setTrackedMetrics.mockImplementationOnce(async () => {
      throw failure;
    });
    const savedLoadState = userMock.loadState;
    (userMock as { loadState: unknown }).loadState = LOADED_PROFILE;
    try {
      const user = userEvent.setup();
      renderAt("/add-metric/new");
      await chooseCategory(user, "Wellness");

      await user.type(screen.getByLabelText(/name/i), "Recovery Walk");
      await user.click(screen.getByRole("button", { name: /save/i }));

      await waitFor(() => {
        expect(screen.getByText("back to tracking setup")).toBeInTheDocument();
      });
      // An unhandled rejection would fail the run, so this also shows the
      // rejection was caught.
      await waitFor(() => {
        expect(logErrorMock).toHaveBeenCalledWith(
          failure,
          expect.objectContaining({
            stage: "customMetricForm.trackNewMetric",
            category: "health",
          }),
        );
      });
    } finally {
      userMock.loadState = savedLoadState;
    }
  });

  it.each([
    ["Wellness", "daily", undefined],
    ["Performance", "yearly", "4"],
    ["Competition", "irregular", undefined],
  ] as const)(
    "defaults a new %s metric's schedule to %s",
    async (label, period, count) => {
      const user = userEvent.setup();
      renderAt("/add-metric/new");
      await chooseCategory(user, label);
      expect(scheduleSelect().value).toBe(period);
      if (count) {
        expect(
          (screen.getByLabelText("Times per year") as HTMLInputElement).value,
        ).toBe(count);
      }
    },
  );

  it("shows a count of 4 when an untouched schedule moves from Wellness to Performance", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/new");
    expect(scheduleSelect().value).toBe("daily");

    await user.click(categoryRadio("Performance"));

    expect(scheduleSelect().value).toBe("yearly");
    expect(
      (screen.getByLabelText("Times per year") as HTMLInputElement).value,
    ).toBe("4");
  });

  it.each([
    ["Wellness", "health", { period: "daily" }],
    ["Performance", "performance", { period: "yearly", count: 4 }],
    ["Competition", "competition", { period: "irregular" }],
  ])(
    "saves the default schedule for a new %s metric",
    async (label, metricType, schedule) => {
      (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
      const user = userEvent.setup();
      renderAt("/add-metric/new");

      await user.type(screen.getByLabelText(/name/i), "Shuttle Run");
      await user.click(categoryRadio(label));
      await user.click(screen.getByRole("button", { name: /save/i }));

      await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
      expect(mockedSetDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ metricType, schedule }),
      );
    },
  );

  it("moves an untouched schedule from Performance back to Wellness", async () => {
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    const user = userEvent.setup();
    renderAt("/add-metric/new");

    await user.type(screen.getByLabelText(/name/i), "Shuttle Run");
    await user.click(categoryRadio("Performance"));
    expect(
      (screen.getByLabelText("Times per year") as HTMLInputElement).value,
    ).toBe("4");

    await user.click(categoryRadio("Wellness"));
    expect(scheduleSelect().value).toBe("daily");
    expect(screen.queryByLabelText("Times per year")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(mockedSetDoc).toHaveBeenCalled());
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        metricType: "health",
        schedule: { period: "daily" },
      }),
    );
  });
});

// The form's layout, top to bottom, for the fields every type shows. A
// reorder only edits this list; no other test depends on field order.
const CUSTOM_FORM_ORDER: FormOrder = [
  ["Metric Name", () => screen.getByLabelText("Metric Name")],
  ["Goal", () => screen.getByLabelText("Goal")],
  ["Hero", () => screen.getByLabelText("Hero (optional)")],
  ["Hero goal", () => screen.getByLabelText("Hero goal (optional)")],
  ["Unit", () => screen.getByLabelText("Unit (optional)")],
  ["Schedule", () => screen.getByLabelText("Schedule")],
  ["Category", () => screen.getByRole("group", { name: "Category" })],
  ["Type", () => screen.getByRole("group", { name: "Type" })],
  ["Y-axis top", () => screen.getByLabelText("Y-axis top")],
  ["Y-axis bottom", () => screen.getByLabelText("Y-axis bottom")],
  ["Decimals", () => screen.getByLabelText("Decimals")],
  ["Reference URL", () => screen.getByLabelText("Reference URL (optional)")],
  ["Graph", () => screen.getByRole("group", { name: "Graph" })],
];


describe("CustomMetricForm (layout and locks)", () => {
  const EDITED_METRIC: CustomMetricDef = {
    id: "c_l",
    ownerId: "u1",
    name: "Stretch Minutes",
    metricType: "health",
    primitive: "numeric",
    inputType: "numeric",
    unit: "min",
    goalRaw: 15,
    yTopRaw: 30,
    yBottomRaw: 0,
    avgDecimals: 0,
    referenceUrl: "",
    createdAt: 0,
    updatedAt: 0,
  };

  function categoryLegendLock() {
    return screen
      .getByRole("group", { name: "Category" })
      .querySelector("legend svg");
  }

  it("lays out the fields in CUSTOM_FORM_ORDER on create", () => {
    renderAt("/add-metric/health/new");
    expectFormOrder(CUSTOM_FORM_ORDER);
  });

  it("lays out the fields in CUSTOM_FORM_ORDER on edit", () => {
    renderEditForm("health", EDITED_METRIC);
    expectFormOrder(CUSTOM_FORM_ORDER);
  });

  it("shows a lock icon by the Category legend on edit", () => {
    renderEditForm("health", EDITED_METRIC);
    const lock = categoryLegendLock();
    expect(lock).not.toBeNull();
    expect(lock).toHaveAttribute("aria-hidden", "true");
    // The icon is hidden from screen readers, so the group's name is
    // still just "Category".
    expect(screen.getByRole("group", { name: "Category" })).toBeInTheDocument();
  });

  it("shows no lock icon by the Category legend on create", () => {
    renderAt("/add-metric/health/new");
    expect(categoryLegendLock()).toBeNull();
  });
});

// The preview's sample values, read from each bar's tooltip ("123.4 on May 5").
function previewValues() {
  return Array.from(preview().querySelectorAll("rect > title")).map((t) =>
    parseFloat(t.textContent ?? ""),
  );
}

describe("CustomMetricForm (chart preview)", () => {
  it("titles a new metric 'New Metric' until a name is typed", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    expect(within(preview()).getByText("New Metric")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Metric Name"), "Stretch Minutes");
    expect(within(preview()).getByText("Stretch Minutes")).toBeInTheDocument();
    expect(within(preview()).queryByText("New Metric")).toBeNull();
  });

  it("keeps Numeric sample values from 40% to 90% of a 0-200 axis", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await user.clear(screen.getByLabelText("Y-axis top"));
    await user.type(screen.getByLabelText("Y-axis top"), "200");
    expect(previewChart()).toHaveAccessibleDescription(/y-axis from 0 to 200\.$/);
    const values = previewValues();
    expect(values).toHaveLength(7);
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(80);
      expect(v).toBeLessThanOrEqual(180);
    }
  });

  it("keeps the fallback axis when the bottom is blank", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await user.clear(screen.getByLabelText("Y-axis bottom"));
    await user.clear(screen.getByLabelText("Y-axis top"));
    await user.type(screen.getByLabelText("Y-axis top"), "200");
    // Not 0 to 200: a blank bottom isn't read as 0.
    expect(previewChart()).toHaveAccessibleDescription(/y-axis from 0 to 10\.$/);
  });

  it("keeps the saved axis on edit when the pair is incomplete", async () => {
    const user = userEvent.setup();
    renderEditForm("health", {
      id: "c_p",
      ownerId: "u1",
      name: "Push-ups",
      metricType: "health",
      primitive: "numeric",
      inputType: "numeric",
      unit: "",
      goalRaw: 40,
      yTopRaw: 60,
      yBottomRaw: 20,
      avgDecimals: 0,
      referenceUrl: "",
      createdAt: 0,
      updatedAt: 0,
    });
    await user.clear(screen.getByLabelText("Y-axis bottom"));
    expect(previewChart()).toHaveAccessibleDescription(/y-axis from 20 to 60\.$/);
  });

  it("uses the level range for the axis of a Scale metric", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    await user.type(screen.getByLabelText(/^Value for row 1$/i), "1");
    await user.type(screen.getByLabelText(/^Value for row 2$/i), "9");
    expect(previewChart()).toHaveAccessibleDescription(/y-axis from 1 to 9\.$/);
    for (const v of previewValues()) {
      expect([1, 9]).toContain(v);
    }
  });

  it("draws no goal line for a Y/N metric", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    expect(previewGoalLine()).not.toBeNull();
    await user.click(screen.getByRole("radio", { name: /y\/n/i }));
    expect(previewGoalLine()).toBeNull();
    expect(previewChart()).not.toHaveAccessibleDescription(/Goal/);
  });

  it("draws a Time metric in its time unit, with unrounded samples", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await user.click(screen.getByRole("radio", { name: /^time$/i }));
    expect((screen.getByLabelText("Unit") as HTMLSelectElement).value).toBe("min");
    await user.clear(screen.getByLabelText("Goal"));
    await user.type(screen.getByLabelText("Goal"), "90");
    await user.clear(screen.getByLabelText("Y-axis top"));
    await user.type(screen.getByLabelText("Y-axis top"), "120");

    // Minutes, shown as m:ss.
    expect(previewChart()).toHaveAccessibleDescription(
      /^Sample data\. Goal 90:00, average [\d:.]+, y-axis from 0:00 to 120:00\.$/,
    );
    // Rounded to Decimals (1 by default), every sample would be a whole
    // number of tenths of a minute: a multiple of 6 seconds.
    const seconds = Array.from(preview().querySelectorAll("rect > title")).map(
      (t) => {
        const [min, sec] = (t.textContent ?? "").split(" ")[0].split(":");
        return Number(min) * 60 + Number(sec);
      },
    );
    expect(seconds).toHaveLength(7);
    expect(seconds.some((s) => Math.abs(s / 6 - Math.round(s / 6)) > 1e-6)).toBe(
      true,
    );
  });

  it("removes the goal line when the Goal field is cleared", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await user.clear(screen.getByLabelText("Goal"));
    await user.type(screen.getByLabelText("Goal"), "5");
    expect(previewChart()).toHaveAccessibleDescription(/Goal 5,/);
    await user.clear(screen.getByLabelText("Goal"));
    expect(previewGoalLine()).toBeNull();
    expect(previewChart()).not.toHaveAccessibleDescription(/Goal/);
  });
});

describe("CustomMetricForm (hero goal)", () => {
  it("saves a hero with a new numeric metric", async () => {
    const user = userEvent.setup();
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    renderAt("/add-metric/performance/new");
    await chooseCategory(user, "Performance");
    await user.type(screen.getByLabelText("Metric Name"), "Dash");
    await user.type(screen.getByLabelText("Hero (optional)"), "Lamar Jackson");
    await user.type(screen.getByLabelText("Hero goal (optional)"), "4.34");
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() =>
      expect(screen.getByText("back to tracking setup")).toBeInTheDocument(),
    );
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ heroName: "Lamar Jackson", heroGoalRaw: 4.34 }),
    );
  });

  it("asks for the hero's name when only the value is filled", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText("Metric Name"), "Dash");
    await user.type(screen.getByLabelText("Hero goal (optional)"), "4.34");
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(screen.getByText("Add the hero's name.")).toBeInTheDocument();
    expect(mockedSetDoc).not.toHaveBeenCalled();
  });

  it("hides the hero fields for a Scale metric", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await user.click(screen.getByRole("radio", { name: /scale/i }));
    expect(screen.queryByLabelText("Hero (optional)")).toBeNull();
    expect(screen.queryByLabelText("Hero goal (optional)")).toBeNull();
  });

  it("saves with no hero when the name is whitespace and the value is blank", async () => {
    const user = userEvent.setup();
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText("Metric Name"), "Dash");
    await user.type(screen.getByLabelText("Hero (optional)"), "   ");
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() =>
      expect(screen.getByText("back to tracking setup")).toBeInTheDocument(),
    );
    const payload = (mockedSetDoc as ReturnType<typeof vi.fn>).mock.calls.at(
      -1,
    )![1];
    expect(payload.heroName).toBeUndefined();
    expect(payload.heroGoalRaw).toBeUndefined();
  });

  it("clears a saved hero when the metric is switched to Y/N", async () => {
    const user = userEvent.setup();
    (mockedUpdateDoc as ReturnType<typeof vi.fn>).mockClear();
    renderEditForm("health", {
      id: "c_h2",
      ownerId: "u1",
      name: "Stretch Minutes",
      metricType: "health",
      primitive: "numeric",
      inputType: "numeric",
      unit: "min",
      goalRaw: 15,
      yTopRaw: 60,
      yBottomRaw: 0,
      avgDecimals: 0,
      heroName: "Coach",
      heroGoalRaw: 50,
      referenceUrl: "",
      createdAt: 0,
      updatedAt: 0,
    });
    await user.click(screen.getByRole("radio", { name: /y\/n/i }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(mockedUpdateDoc).toHaveBeenCalled());
    expect(mockedUpdateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        heroName: { __op: "delete" },
        heroGoalRaw: { __op: "delete" },
      }),
    );
  });

  it("hides the hero fields for Y/N", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await user.click(screen.getByRole("radio", { name: /y\/n/i }));
    expect(screen.queryByLabelText("Hero (optional)")).toBeNull();
  });

  it("shows the typed hero in the preview", async () => {
    const user = userEvent.setup();
    renderAt("/add-metric/health/new");
    await user.type(screen.getByLabelText("Hero (optional)"), "Coach");
    await user.type(screen.getByLabelText("Hero goal (optional)"), "5");
    expect(preview().querySelector('line[class*="heroLine"]')).toBeTruthy();
  });

  it("clears a saved hero when both fields are emptied", async () => {
    const user = userEvent.setup();
    (mockedUpdateDoc as ReturnType<typeof vi.fn>).mockClear();
    renderEditForm("health", {
      id: "c_h",
      ownerId: "u1",
      name: "Stretch Minutes",
      metricType: "health",
      primitive: "numeric",
      inputType: "numeric",
      unit: "min",
      goalRaw: 15,
      yTopRaw: 60,
      yBottomRaw: 0,
      avgDecimals: 0,
      heroName: "Coach",
      heroGoalRaw: 50,
      referenceUrl: "",
      createdAt: 0,
      updatedAt: 0,
    });
    await user.clear(screen.getByLabelText("Hero (optional)"));
    await user.clear(screen.getByLabelText("Hero goal (optional)"));
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(mockedUpdateDoc).toHaveBeenCalled());
    expect(mockedUpdateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        heroName: { __op: "delete" },
        heroGoalRaw: { __op: "delete" },
      }),
    );
  });
});

describe("CustomMetricForm coach card", () => {
  it("renders the Edit Metric card when editing a custom metric", async () => {
    const seed: CustomMetricDef[] = [
      {
        id: "c_x",
        ownerId: "u1",
        name: "Stretch Minutes",
        metricType: "health",
        primitive: "numeric",
        inputType: "numeric",
        unit: "min",
        goalRaw: 15,
        yTopRaw: 60,
        yBottomRaw: 0,
        avgDecimals: 1,
        referenceUrl: "",
        createdAt: 0,
        updatedAt: 0,
      },
    ];
    render(
      <CustomMetricsProvider initialMetrics={seed}>
        <MemoryRouter initialEntries={["/add-metric/health/c_x"]}>
          <Routes>
            <Route path="/add-metric/:type/:metricId" element={<CustomMetricForm />} />
          </Routes>
        </MemoryRouter>
      </CustomMetricsProvider>,
      { wrapper: OpenCoachCards },
    );
    expect(await screen.findByRole("region", { name: "Make It Yours" })).toBeTruthy();
  });

  it("renders the Add Personal Metric card outside the form", async () => {
    renderAt("/add-metric/health/new", { wrapper: OpenCoachCards });
    const card = await screen.findByRole("region", { name: "Build Your Own" });
    expect(card.closest("form")).toBeNull();
  });
});

describe("CustomMetricForm graph type", () => {
  it("saves a new metric as a donut", async () => {
    const user = userEvent.setup();
    (mockedSetDoc as ReturnType<typeof vi.fn>).mockClear();
    renderAt("/add-metric/health/new");
    await chooseCategory(user, "Wellness");
    await user.type(screen.getByLabelText("Metric Name"), "Dash");
    await user.click(screen.getByRole("radio", { name: "Average Goal Achievement" }));
    expect(preview().querySelector('circle[class*="donutTrack"]')).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(screen.getByText("back to tracking setup")).toBeInTheDocument());
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ chartType: "donut" }),
    );
  });

  it("keeps a stored donut selected and sends the change when editing", async () => {
    const user = userEvent.setup();
    (mockedUpdateDoc as ReturnType<typeof vi.fn>).mockClear();
    renderEditForm("health", {
      id: "c_d",
      ownerId: "u1",
      name: "Stretch Minutes",
      metricType: "health",
      primitive: "numeric",
      inputType: "numeric",
      unit: "min",
      goalRaw: 15,
      yTopRaw: 30,
      yBottomRaw: 0,
      avgDecimals: 0,
      referenceUrl: "",
      chartType: "donut",
      createdAt: 0,
      updatedAt: 0,
    });
    expect(screen.getByRole("radio", { name: "Average Goal Achievement" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Daily values" }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(mockedUpdateDoc).toHaveBeenCalled());
    const patch = (mockedUpdateDoc as ReturnType<typeof vi.fn>).mock.calls.at(-1)![1];
    expect(patch.chartType).toBe("bar");
  });
});

describe("CustomMetricForm guided-tour hooks", () => {
  const ALWAYS = [
    "form-name",
    "form-goal",
    "form-unit",
    "form-schedule",
    "form-category",
    "form-type",
    "form-yaxis",
    "form-decimals",
    "form-reference",
    "form-chart-preview",
    "form-range",
    "form-actions",
  ];

  it("marks the fields of a new Numeric metric, and only those", () => {
    renderCreateForm("health");
    const ids = tourTargetIds();
    expect(ids).toEqual(expect.arrayContaining([...ALWAYS, "form-format", "form-hero"]));
    for (const absent of ["form-time-row", "form-levels", "form-display-style", "form-delete"]) {
      expect(ids).not.toContain(absent);
    }
    expectHeroHookWrapsBothFields();
  });

  it("marks the time row for a Time format", async () => {
    renderCreateForm("health");
    await userEvent.click(screen.getByRole("radio", { name: /^time$/i }));
    expect(tourTargetIds()).toContain("form-time-row");
  });

  it("marks the scale levels and display style for a Scale type", async () => {
    renderCreateForm("health");
    await userEvent.click(screen.getByRole("radio", { name: /^scale$/i }));
    const ids = tourTargetIds();
    expect(ids).toEqual(expect.arrayContaining(["form-levels", "form-display-style"]));
    expect(ids).not.toContain("form-format");
    expect(ids).not.toContain("form-hero");
  });

  it("marks the Delete button when editing", () => {
    renderEditForm("health", {
      id: "c_x",
      ownerId: "u1",
      name: "Steps",
      metricType: "health",
      primitive: "numeric",
      unit: "steps",
      goalRaw: 10000,
      yTopRaw: 20000,
      yBottomRaw: 0,
      avgDecimals: 0,
      inputType: "numeric",
      referenceUrl: "",
      createdAt: 0,
      updatedAt: 0,
    });
    expect(document.querySelector('[data-tour="form-delete"]')).toBe(
      screen.getByRole("button", { name: /^delete$/i }),
    );
  });
});
