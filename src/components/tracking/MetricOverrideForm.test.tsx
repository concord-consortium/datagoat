// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within, type RenderOptions } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { tourTargetIds } from "../../test/tourTargets";

const navigateSpy = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>(
    "react-router-dom",
  );
  return { ...actual, useNavigate: () => navigateSpy };
});

vi.mock("firebase/firestore", () => ({
  collection: () => ({}),
  deleteField: () => ({ __delete: true }),
  // Variadic to handle the production path
  // `doc(db, "users", uid, "metricOverrides", metricId)`. Returning the
  // last segment as `id` matches Firestore's own semantics and keeps
  // any future setDoc assertions from being misled by a 3-arg shim.
  doc: (_db: unknown, ...segments: string[]) => ({
    id: segments[segments.length - 1],
    path: segments.join("/"),
  }),
  onSnapshot: () => () => {},
  query: () => ({}),
  serverTimestamp: () => ({ __ts: true }),
  setDoc: vi.fn(async () => {}),
  where: () => ({}),
}));
vi.mock("../../firebase", () => ({ db: {} }));
vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u1" } }),
}));
const userMock = vi.hoisted(() => ({
  loadState: {
    status: "loaded",
    profile: {
      gender: "male",
      athleteType: "endurance",
      competitionTerm: "match",
    },
  },
}));
vi.mock("../../contexts/UserContext", () => ({
  useUser: () => ({ loadState: userMock.loadState }),
}));

import { setDoc } from "firebase/firestore";
import { MetricOverrideForm } from "./MetricOverrideForm";
import { OpenCoachCards } from "../../test/coachCards";
import { MetricOverridesProvider } from "../../contexts/MetricOverridesContext";
import { HEALTH_METRICS } from "../../metrics/healthMetrics";
import { ADDABLE_PERFORMANCE } from "../../metrics/addableMetrics";
import type { MetricOverride } from "../../types/metricOverrides";
import { getBaseMetricChartConfig } from "../../charts/metricChartConfig";
import {
  expectFormOrder,
  expectHeroHookWrapsBothFields,
  preview,
  previewChart,
  previewGoalLine,
  type FormOrder,
} from "../../test/editFormHelpers";

const mockedSetDoc = vi.mocked(setDoc);

const leanMass = HEALTH_METRICS.find((m) => m.id === "leanMass")!;
const sleepEfficiency = HEALTH_METRICS.find((m) => m.id === "sleepEfficiency")!;
const hydration = HEALTH_METRICS.find((m) => m.id === "hydration")!;
const availability = HEALTH_METRICS.find((m) => m.id === "availability")!;
const fortyYardDash = ADDABLE_PERFORMANCE.find((m) => m.id === "fortyYardDash")!;
const oneRepMaxBench = ADDABLE_PERFORMANCE.find((m) => m.id === "oneRepMaxBench")!;
const sleepTime = HEALTH_METRICS.find((m) => m.id === "sleepTime")!;
const protein = HEALTH_METRICS.find((m) => m.id === "protein")!;

// The form's layout, top to bottom. A reorder only edits this list; no
// other test depends on field order.
const OVERRIDE_FORM_ORDER: FormOrder = [
  ["Name", () => screen.getByLabelText("Name")],
  ["Goal", () => screen.getByLabelText("Goal")],
  ["Hero", () => screen.getByLabelText("Hero (optional)")],
  ["Hero goal", () => screen.getByLabelText("Hero goal (optional)")],
  ["Unit", () => screen.getByLabelText("Unit")],
  ["Schedule", () => screen.getByLabelText("Schedule")],
  ["goal guidance", () => screen.getByText(/^Protein recommendations are typically/)],
  ["Recommended goal", () => screen.getByText(/^Recommended goal:/)],
  ["Y-axis top", () => screen.getByLabelText(/^Y-axis top/)],
  ["Y-axis bottom", () => screen.getByLabelText(/^Y-axis bottom/)],
  ["Graph", () => screen.getByRole("group", { name: "Graph" })],
];

// A time field's boxes, found by the field label that names their group.
function timeGroup(label: string) {
  return screen.getByRole("group", { name: label });
}

function renderForm(
  metric = leanMass,
  overrides: MetricOverride[] = [],
  options: Pick<RenderOptions, "wrapper"> = {},
) {
  return render(
    <MemoryRouter>
      <MetricOverridesProvider initialOverrides={overrides}>
        <MetricOverrideForm metric={metric} />
      </MetricOverridesProvider>
    </MemoryRouter>,
    options,
  );
}

describe("MetricOverrideForm", () => {
  beforeEach(() => {
    // navigateSpy is module-scope; clear between tests so a successful
    // save in an earlier case doesn't leak into a "rejects ..." case
    // that asserts on .not.toHaveBeenCalled.
    navigateSpy.mockClear();
  });

  it("lays out the fields in OVERRIDE_FORM_ORDER", () => {
    renderForm(protein);
    expectFormOrder(OVERRIDE_FORM_ORDER);
  });

  it("renders Name and Unit locked (read-only, not disabled)", () => {
    renderForm();
    for (const label of ["Name", "Unit"]) {
      const input = screen.getByLabelText(label) as HTMLInputElement;
      expect(input.readOnly).toBe(true);
      expect(input).toHaveAttribute("aria-readonly", "true");
      expect(input).not.toBeDisabled();
    }
  });

  it("describes the Goal field with the recommended goal", () => {
    renderForm(protein);
    const recommended = screen.getByText(/^Recommended goal:/);
    const goal = screen.getByLabelText("Goal");
    expect(goal).toHaveAttribute("aria-describedby", recommended.id);
    expect(goal).toHaveAccessibleDescription(recommended.textContent!);
  });

  it("gives the Goal field no description when there is no recommended goal", () => {
    // A perf metric has goal-setting text (the profile is loaded) but no
    // recommended goal.
    renderForm(oneRepMaxBench);
    expect(screen.queryByText(/^Recommended goal:/)).toBeNull();
    expect(screen.getByLabelText("Goal")).not.toHaveAttribute("aria-describedby");
  });

  it("leaves Goal and the y-axis fields editable", () => {
    renderForm();
    expect(screen.getByLabelText("Goal")).not.toBeDisabled();
    expect(screen.getByLabelText(/^Y-axis top/)).not.toBeDisabled();
    expect(screen.getByLabelText(/^Y-axis bottom/)).not.toBeDisabled();
  });

  it("leaves out the y-axis fields for a Yes/No metric, whose bars ignore them", () => {
    renderForm(availability);
    expect(screen.getByLabelText("Goal")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Y-axis top/)).toBeNull();
    expect(screen.queryByLabelText(/^Y-axis bottom/)).toBeNull();
  });

  it("shows a 'customized' note only when an override exists", () => {
    renderForm();
    expect(screen.queryByText(/has been customized/i)).toBeNull();
    renderForm(leanMass, [
      {
        // Doc id is just the metric id under the new
        // /users/{uid}/metricOverrides/{metricId} layout.
        id: "leanMass",
        ownerId: "u1",
        metricId: "leanMass",
        goalRaw: 70,
        yTopRaw: 90,
        yBottomRaw: 40,
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    expect(
      screen.getAllByText(/has been customized/i).length,
    ).toBeGreaterThan(0);
  });

  it("renders the goal-determination guidance with the athlete type and metric name filled in", () => {
    renderForm(leanMass);
    expect(
      screen.getByText(
        /^As an Endurance athlete, your Lean Mass target should be tailored/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Recommended goal:/)).toBeNull();
  });

  it("shows Sleep Efficiency's own guidance and no recommended goal", () => {
    renderForm(sleepEfficiency);
    expect(
      screen.getByText(/^Your Sleep Efficiency target should be tailored/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Recommended goal:/)).toBeNull();
  });

  it("passes the profile's competition term into the Availability recommended-goal copy", () => {
    renderForm(availability);
    expect(
      screen.getByText(/Recommended goal: .*practices and matches/i),
    ).toBeInTheDocument();
  });

  it("rejects a goal outside the metric's [min, max] range", () => {
    renderForm(hydration);
    fireEvent.change(screen.getByLabelText("Goal"), {
      target: { value: "99" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Goal must be between 1 and 8.")).toBeInTheDocument();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it("gives the goal range in the preview note for a goal Save rejects", () => {
    renderForm(hydration);
    fireEvent.change(screen.getByLabelText("Goal"), {
      target: { value: "9" },
    });
    expect(
      screen.getByText("Your goal (9) must be between 1 and 8."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Widen the y-axis/)).toBeNull();
  });

  it("keeps the y-axis advice for a metric with no goal range", () => {
    renderForm(leanMass);
    fireEvent.change(screen.getByLabelText("Goal"), {
      target: { value: "5000" },
    });
    expect(screen.getByText(/Widen the y-axis/)).toBeInTheDocument();
    expect(screen.queryByText(/must be between/)).toBeNull();
  });

  it("rejects y-axis top <= bottom for an ascending metric", () => {
    renderForm(leanMass);
    fireEvent.change(screen.getByLabelText("Goal"), {
      target: { value: "70" },
    });
    fireEvent.change(screen.getByLabelText(/^Y-axis top/), {
      target: { value: "50" },
    });
    fireEvent.change(screen.getByLabelText(/^Y-axis bottom/), {
      target: { value: "50" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/top must be greater/i)).toBeInTheDocument();
  });

  it("rejects y-axis top >= bottom for an inverted metric (hydration)", () => {
    renderForm(hydration);
    fireEvent.change(screen.getByLabelText("Goal"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText(/^Y-axis top/), {
      target: { value: "5" },
    });
    fireEvent.change(screen.getByLabelText(/^Y-axis bottom/), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/top must be less/i)).toBeInTheDocument();
  });

  it("saves a valid override and navigates back", async () => {
    renderForm(leanMass);
    fireEvent.change(screen.getByLabelText("Goal"), {
      target: { value: "75" },
    });
    fireEvent.change(screen.getByLabelText(/^Y-axis top/), {
      target: { value: "100" },
    });
    fireEvent.change(screen.getByLabelText(/^Y-axis bottom/), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith("/setup/tracking"),
    );
  });

  it("seeds the schedule editor from the built-in default", () => {
    // leanMass ships as yearly (count 2); the editor should reflect it.
    renderForm(leanMass);
    expect((screen.getByLabelText("Schedule") as HTMLSelectElement).value).toBe(
      "yearly",
    );
  });

  it("writes a schedule override when the user changes it", async () => {
    mockedSetDoc.mockClear();
    renderForm(leanMass);
    fireEvent.change(screen.getByLabelText("Goal"), {
      target: { value: "75" },
    });
    fireEvent.change(screen.getByLabelText("Schedule"), {
      target: { value: "weekly" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith("/setup/tracking"),
    );
    // count (2) is preserved from the built-in default when only the
    // period changes.
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ schedule: { period: "weekly", count: 2 } }),
      expect.anything(),
    );
  });

  it("does not write a schedule override when it matches the default", async () => {
    mockedSetDoc.mockClear();
    renderForm(leanMass);
    fireEvent.change(screen.getByLabelText("Goal"), {
      target: { value: "75" },
    });
    // Schedule untouched (still yearly x2 = the built-in default).
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith("/setup/tracking"),
    );
    const payload = mockedSetDoc.mock.calls[0][1] as Record<string, unknown>;
    expect("schedule" in payload).toBe(false);
  });

  it("starts with blank y-axis fields when no override exists", () => {
    renderForm(leanMass);
    expect(
      (screen.getByLabelText(/^Y-axis top/) as HTMLInputElement).value,
    ).toBe("");
    expect(
      (screen.getByLabelText(/^Y-axis bottom/) as HTMLInputElement).value,
    ).toBe("");
  });

  it("rejects one-of-two y-axis fields blank as ambiguous", () => {
    renderForm(leanMass);
    fireEvent.change(screen.getByLabelText("Goal"), {
      target: { value: "70" },
    });
    fireEvent.change(screen.getByLabelText(/^Y-axis top/), {
      target: { value: "120" },
    });
    // bottom left blank
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      screen.getByText(/both y-axis fields or leave both blank/i),
    ).toBeInTheDocument();
    expect(navigateSpy).not.toHaveBeenCalled();
  });
});

describe("MetricOverrideForm — time metric", () => {
  beforeEach(() => {
    navigateSpy.mockClear();
    mockedSetDoc.mockClear();
  });

  it("renders the goal as a time input (multiple fields) for a time metric", () => {
    renderForm(sleepTime);
    const goal = timeGroup("Goal");
    expect(goal.querySelectorAll("input").length).toBeGreaterThanOrEqual(2);
  });

  it("describes each time sub-field of Goal with the recommended goal", () => {
    renderForm(sleepTime);
    const recommended = screen.getByText(/^Recommended goal:/);
    const inputs = within(timeGroup("Goal")).getAllByRole("textbox");
    expect(inputs.length).toBeGreaterThanOrEqual(2);
    for (const input of inputs) {
      expect(input).toHaveAccessibleDescription(recommended.textContent!);
    }
  });

  it("renders the goal as a single number input for a non-time metric", () => {
    renderForm(leanMass);
    expect(screen.getByLabelText("Goal")).toHaveAttribute("type", "number");
  });

  it("renders the y-axis bounds as time inputs for a time metric", () => {
    renderForm(sleepTime);
    const top = timeGroup("Y-axis top (optional)");
    const bottom = timeGroup("Y-axis bottom (optional)");
    expect(top.querySelectorAll("input").length).toBeGreaterThanOrEqual(2);
    expect(bottom.querySelectorAll("input").length).toBeGreaterThanOrEqual(2);
  });

  it("blocks Save while a time field holds an invalid entry", async () => {
    renderForm(sleepTime);
    const goal = within(timeGroup("Goal"));
    // An ambiguous 8.5hr + 40min entry never propagates to goalRaw; the
    // form must refuse to save the stale last-committed value.
    fireEvent.change(goal.getByLabelText("Goal Total Sleep Time min"), {
      target: { value: "40" },
    });
    fireEvent.change(goal.getByLabelText("Goal Total Sleep Time hr"), {
      target: { value: "8.5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/fix the highlighted time fields/i)).toBeInTheDocument();
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(mockedSetDoc).not.toHaveBeenCalled();
  });

  it("shows the base y-axis bound as a placeholder on time fields", () => {
    renderForm(sleepTime);
    const top = within(timeGroup("Y-axis top (optional)"));
    // The coarsest sub-field's placeholder is the base bound's value, not
    // the unit-label fallback - restoring the default hint time metrics
    // lost.
    expect(
      (top.getByLabelText("Y-axis top (optional) Total Sleep Time hr") as HTMLInputElement)
        .placeholder,
    ).toMatch(/^\d/);
  });

  it("gives each time field a distinct accessible name across Goal / Y-axis fields", () => {
    renderForm(sleepTime);
    // The three TimeInputs share one metric; the field-label prefix keeps
    // their per-unit inputs distinguishable for screen readers.
    expect(
      within(timeGroup("Goal")).getByLabelText(
        "Goal Total Sleep Time hr",
      ),
    ).toBeInTheDocument();
    expect(
      within(timeGroup("Y-axis top (optional)")).getByLabelText(
        "Y-axis top (optional) Total Sleep Time hr",
      ),
    ).toBeInTheDocument();
    expect(
      within(timeGroup("Y-axis bottom (optional)")).getByLabelText(
        "Y-axis bottom (optional) Total Sleep Time hr",
      ),
    ).toBeInTheDocument();
  });

  it("round-trips a 7h30m goal entry to decimal 7.5 on save", async () => {
    renderForm(sleepTime);
    const goal = within(timeGroup("Goal"));
    fireEvent.change(goal.getByLabelText("Goal Total Sleep Time hr"), {
      target: { value: "7" },
    });
    fireEvent.change(goal.getByLabelText("Goal Total Sleep Time min"), {
      target: { value: "30" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith("/setup/tracking"),
    );
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ goalRaw: 7.5 }),
      expect.anything(),
    );
  });
});

describe("MetricOverrideForm — performance metric", () => {
  beforeEach(() => {
    navigateSpy.mockClear();
  });

  it("renders the universal goal-determination guidance for perf metrics", () => {
    renderForm(fortyYardDash);
    expect(
      screen.getByText(
        /^As an Endurance athlete, your .+ target should be tailored/,
      ),
    ).toBeInTheDocument();
    // The perf-specific stopgap hint has been replaced by the
    // goal-determination text, which now covers every metric type.
    expect(
      screen.queryByText(/performance goals are personal/i),
    ).toBeNull();
  });

  it("uses the perf CONFIG bounds as y-axis placeholders", () => {
    // oneRepMaxBench has no timePrecision, so it still renders the
    // plain number TextField y-axis fields with base-config
    // placeholders (fortyYardDash is a time metric - see the DGT-19
    // "performance metric — time" describe block below).
    renderForm(oneRepMaxBench);
    expect(
      (screen.getByLabelText(/^Y-axis top/) as HTMLInputElement).placeholder,
    ).toBe("250");
    expect(
      (screen.getByLabelText(/^Y-axis bottom/) as HTMLInputElement).placeholder,
    ).toBe("0");
  });

  it("saves a valid perf override and navigates back", async () => {
    renderForm(oneRepMaxBench);
    fireEvent.change(screen.getByLabelText("Goal"), {
      target: { value: "4.5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith("/setup/tracking"),
    );
  });
});

describe("MetricOverrideForm — performance metric with seconds-only timePrecision", () => {
  beforeEach(() => {
    navigateSpy.mockClear();
  });

  it("renders fortyYardDash's Goal as a (single-field) time input, not a plain number field", () => {
    renderForm(fortyYardDash);
    const goal = timeGroup("Goal");
    expect(goal.querySelector("input")).not.toBeNull();
    expect(goal.querySelector('input[type="number"]')).toBeNull();
  });

  it("saves a valid fortyYardDash override via its time input and navigates back", async () => {
    renderForm(fortyYardDash);
    const goal = within(timeGroup("Goal"));
    fireEvent.change(goal.getByLabelText("Goal 40-Yard Dash sec"), {
      target: { value: "4.5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith("/setup/tracking"),
    );
  });
});

// Each bar's height and tooltip (value and date).
function bars() {
  return Array.from(preview().querySelectorAll("rect")).flatMap((r) => {
    const title = r.querySelector("title");
    return title ? [`${r.getAttribute("height")} ${title.textContent}`] : [];
  });
}
function setField(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("MetricOverrideForm — chart preview", () => {
  it("shows the metric's name", () => {
    renderForm(leanMass);
    expect(within(preview()).getByText("Lean Mass")).toBeInTheDocument();
  });

  it("moves the goal line as the goal changes, without changing the bars", () => {
    renderForm(leanMass);
    setField("Goal", "40");
    const y40 = previewGoalLine()!.getAttribute("y1");
    const barsAt40 = bars();
    setField("Goal", "60");
    expect(previewGoalLine()!.getAttribute("y1")).not.toBe(y40);
    expect(previewChart("Lean Mass")).toHaveAccessibleDescription(/Goal 60 kg,/);
    // Same heights and values; only the bar colors may change.
    expect(bars()).toEqual(barsAt40);
    expect(barsAt40.length).toBe(7);
  });

  it("removes the goal line when the Goal field is cleared", () => {
    renderForm(leanMass);
    expect(previewGoalLine()).not.toBeNull();
    setField("Goal", "");
    expect(previewGoalLine()).toBeNull();
    expect(previewChart("Lean Mass")).not.toHaveAccessibleDescription(/Goal/);
  });

  it("draws a complete, valid y-axis pair", () => {
    renderForm(leanMass);
    setField(/^Y-axis top/, "90");
    setField(/^Y-axis bottom/, "40");
    expect(previewChart("Lean Mass")).toHaveAccessibleDescription(
      /y-axis from 40 to 90\.$/,
    );
  });

  it.each([
    ["half-blank", "90", ""],
    // A number input drops whitespace-only text, so this reads as blank
    // here; parseAxisPair's own tests cover the text itself.
    ["whitespace-only", "90", "  "],
    ["reversed", "10", "50"],
  ])("keeps the current y-axis for a %s pair", (_kind, top, bottom) => {
    renderForm(leanMass);
    setField(/^Y-axis top/, top);
    setField(/^Y-axis bottom/, bottom);
    expect(previewChart("Lean Mass")).toHaveAccessibleDescription(
      /y-axis from 0 to 100\.$/,
    );
  });

  it("hides the goal line while the time Goal holds an invalid entry", () => {
    renderForm(sleepTime);
    const goal = within(timeGroup("Goal"));
    fireEvent.change(goal.getByLabelText("Goal Total Sleep Time hr"), {
      target: { value: "7" },
    });
    fireEvent.change(goal.getByLabelText("Goal Total Sleep Time min"), {
      target: { value: "30" },
    });
    expect(previewGoalLine()).not.toBeNull();
    // 70 minutes is out of range: the field shows an error and keeps the
    // last valid goal (7h30m) in the form.
    fireEvent.change(goal.getByLabelText("Goal Total Sleep Time min"), {
      target: { value: "70" },
    });
    expect(previewGoalLine()).toBeNull();
    expect(previewChart(sleepTime.name)).not.toHaveAccessibleDescription(/Goal/);
  });

  it("keeps the current y-axis while a time y-axis field holds an invalid entry", () => {
    renderForm(sleepTime);
    const baseDescription = previewChart(sleepTime.name).getAttribute("aria-describedby");
    const before = document.getElementById(baseDescription!)!.textContent;
    const top = within(timeGroup("Y-axis top (optional)"));
    const bottom = within(timeGroup("Y-axis bottom (optional)"));
    fireEvent.change(top.getByLabelText("Y-axis top (optional) Total Sleep Time hr"), {
      target: { value: "10" },
    });
    fireEvent.change(bottom.getByLabelText("Y-axis bottom (optional) Total Sleep Time hr"), {
      target: { value: "4" },
    });
    expect(previewChart(sleepTime.name)).not.toHaveAccessibleDescription(before!);
    fireEvent.change(top.getByLabelText("Y-axis top (optional) Total Sleep Time min"), {
      target: { value: "70" },
    });
    expect(previewChart(sleepTime.name)).toHaveAccessibleDescription(before!);
  });

  // With a saved override, the preview keeps the metric's current axis
  // while an edit is incomplete, and shows the built-in axis only when
  // both fields are cleared (Save then removes the override).
  describe("with a saved y-axis override", () => {
    const builtIn = getBaseMetricChartConfig("leanMass");
    const saved = { top: 90, bottom: 40 };
    const override: MetricOverride = {
      id: "leanMass",
      ownerId: "u1",
      metricId: "leanMass",
      yTopRaw: saved.top,
      yBottomRaw: saved.bottom,
      createdAt: 0,
      updatedAt: 0,
    };
    const builtInAxis = { top: builtIn.yTopRaw, bottom: builtIn.yBottomRaw };

    it.each([
      ["no edit", "90", "40", saved],
      ["one bound cleared", "90", "", saved],
      ["the pair reversed", "40", "90", saved],
      ["both bounds cleared", "", "", builtInAxis],
      ["a new valid pair", "80", "20", { top: 80, bottom: 20 }],
    ])("draws the right axis after %s", (_case, top, bottom, expected) => {
      renderForm(leanMass, [override]);
      setField(/^Y-axis top/, top);
      setField(/^Y-axis bottom/, bottom);
      const fmt = builtIn.formatValue;
      const description = document.getElementById(
        previewChart("Lean Mass").getAttribute("aria-describedby")!,
      )!.textContent;
      expect(description).toMatch(
        new RegExp(`y-axis from ${fmt(expected.bottom)} to ${fmt(expected.top)}\\.$`),
      );
    });
  });

  it("keeps an upside-down axis (Urine Color) the right way around", () => {
    renderForm(hydration);
    setField(/^Y-axis top/, "2");
    setField(/^Y-axis bottom/, "6");
    expect(previewChart(hydration.name)).toHaveAccessibleDescription(
      /y-axis from 6 to 2\.$/,
    );
  });
});

describe("MetricOverrideForm hero goal", () => {
  beforeEach(() => {
    navigateSpy.mockClear();
  });

  it("saves a hero name and value", async () => {
    mockedSetDoc.mockClear();
    renderForm(leanMass);
    setField("Hero (optional)", " Coach ");
    setField("Hero goal (optional)", "70");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith("/setup/tracking"),
    );
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ heroName: "Coach", heroGoalRaw: 70 }),
      expect.anything(),
    );
  });

  it("clears a saved hero when both fields are emptied", async () => {
    mockedSetDoc.mockClear();
    renderForm(leanMass, [
      {
        id: "leanMass",
        ownerId: "u1",
        metricId: "leanMass",
        goalRaw: 70,
        heroName: "Coach",
        heroGoalRaw: 72,
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    expect(screen.getByLabelText("Hero (optional)")).toHaveValue("Coach");
    setField("Hero (optional)", "");
    setField("Hero goal (optional)", "");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalled());
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        heroName: { __delete: true },
        heroGoalRaw: { __delete: true },
      }),
      expect.anything(),
    );
  });

  it("asks for the missing half of a hero", () => {
    renderForm(leanMass);
    setField("Hero (optional)", "Coach");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Add the hero's goal.")).toBeInTheDocument();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it("treats a whitespace-only hero name as missing", () => {
    mockedSetDoc.mockClear();
    renderForm(leanMass);
    setField("Hero (optional)", "   ");
    setField("Hero goal (optional)", "70");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Add the hero's name.")).toBeInTheDocument();
    expect(mockedSetDoc).not.toHaveBeenCalled();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it("rejects a hero value outside the metric's range", () => {
    renderForm(sleepEfficiency);
    setField("Hero (optional)", "Coach");
    setField("Hero goal (optional)", "150");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      screen.getByText("Hero goal must be between 0 and 100."),
    ).toBeInTheDocument();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it("renders the hero goal as a time input for a time metric", () => {
    renderForm(fortyYardDash);
    expect(timeGroup("Hero goal (optional)")).toBeInTheDocument();
  });

  it("shows the typed hero in the preview", () => {
    renderForm(leanMass);
    setField("Hero (optional)", "Coach");
    setField("Hero goal (optional)", "70");
    expect(preview().querySelector('line[class*="heroLine"]')).toBeTruthy();
  });

  it("has no hero fields for a non-numeric metric", () => {
    renderForm(hydration);
    expect(screen.queryByLabelText("Hero (optional)")).toBeNull();
  });
});

describe("MetricOverrideForm coach card", () => {
  it("renders the Edit Metric card outside the form", () => {
    renderForm(leanMass, [], { wrapper: OpenCoachCards });
    const card = screen.getByRole("region", { name: "Make It Yours" });
    expect(card.closest("form")).toBeNull();
  });
});

describe("MetricOverrideForm graph type", () => {
  beforeEach(() => navigateSpy.mockClear());

  it("preselects the metric's current type and previews the donut", () => {
    renderForm(leanMass);
    expect(screen.getByRole("radio", { name: "Daily values" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Average Goal Achievement" }));
    expect(preview().querySelector('circle[class*="donutTrack"]')).toBeTruthy();
  });

  it("saves donut", async () => {
    mockedSetDoc.mockClear();
    renderForm(leanMass);
    fireEvent.click(screen.getByRole("radio", { name: "Average Goal Achievement" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalled());
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ chartType: "donut" }),
      expect.anything(),
    );
  });

  it("clears a stored donut when Daily values is saved", async () => {
    mockedSetDoc.mockClear();
    renderForm(leanMass, [
      { id: "leanMass", ownerId: "u1", metricId: "leanMass", goalRaw: 70, chartType: "donut", createdAt: 1, updatedAt: 1 },
    ]);
    expect(screen.getByRole("radio", { name: "Average Goal Achievement" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Daily values" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(navigateSpy).toHaveBeenCalled());
    expect(mockedSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ chartType: { __delete: true } }),
      expect.anything(),
    );
  });
});

describe("MetricOverrideForm guided-tour hooks", () => {
  it("marks the fields a built-in metric has, and not the custom-only ones", () => {
    renderForm();
    const ids = tourTargetIds();
    expect(ids).toEqual(
      expect.arrayContaining([
        "form-name",
        "form-goal",
        "form-hero",
        "form-unit",
        "form-schedule",
        "form-yaxis",
        "form-chart-preview",
        "form-range",
        "form-actions",
      ]),
    );
    for (const absent of ["form-category", "form-type", "form-format", "form-decimals", "form-delete"]) {
      expect(ids).not.toContain(absent);
    }
    expectHeroHookWrapsBothFields();
  });

  it("leaves out the hero hook on a metric that has no hero goal", () => {
    renderForm(hydration);
    expect(tourTargetIds()).not.toContain("form-hero");
  });
});
