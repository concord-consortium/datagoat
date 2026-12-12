// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// jsdom has no layout, so isLaidOut is stubbed: every element counts as
// laid out unless its data-tour id is in `hidden`.
const layout = vi.hoisted(() => ({ hidden: new Set<string>() }));
vi.mock("@concord-consortium/coachmarks", () => ({
  isLaidOut: (el: HTMLElement) => !layout.hidden.has(el.dataset.tour ?? ""),
}));

import { findResumeIndex, resolveTourSteps } from "./resolveTourSteps";
import { TOUR_STEPS } from "./tourSteps";

function addTargets(...ids: string[]) {
  for (const id of ids) {
    const el = document.createElement("div");
    el.dataset.tour = id;
    document.body.appendChild(el);
  }
}

const ids = (steps: { id: string }[]) => steps.map((s) => s.id);

beforeEach(() => {
  layout.hidden.clear();
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("resolveTourSteps", () => {
  it("keeps the steps whose targets are on screen, in order", () => {
    addTargets("dash-codap", "dash-calendar", "dash-chart");
    const steps = resolveTourSteps("dashboard", { firstVisit: false });
    expect(ids(steps)).toEqual(["dash-calendar", "dash-chart", "dash-codap"]);
    expect(steps[0].step.element).toBe(document.querySelector('[data-tour="dash-calendar"]'));
    expect(steps[0].step.popover).toEqual({
      title: TOUR_STEPS.dashboard[0].title,
      description: TOUR_STEPS.dashboard[0].body,
    });
  });

  it("drops a target that isn't laid out", () => {
    addTargets("dash-calendar", "dash-chart");
    layout.hidden.add("dash-chart");
    expect(ids(resolveTourSteps("dashboard", { firstVisit: true }))).toEqual(["dash-calendar"]);
  });

  it("drops first-visit-only steps unless this is a first visit", () => {
    addTargets("profile-fullname", "profile-setup-tracking");
    expect(resolveTourSteps("profile", { firstVisit: false })).toEqual([]);
    expect(resolveTourSteps("profile", { firstVisit: undefined })).toEqual([]);
    expect(ids(resolveTourSteps("profile", { firstVisit: true }))).toEqual([
      "profile-fullname",
      "profile-setup-tracking",
    ]);
  });

  it("shows Setup's Go To Dashboard step on a first visit only, and drops Home when it isn't a link", () => {
    // During onboarding the header shows a disabled Home stand-in with no
    // hook, so there is no nav-home element here.
    addTargets("nav-menu", "setup-go-to-dashboard");
    expect(ids(resolveTourSteps("trackedMetricsSetup", { firstVisit: true }))).toEqual([
      "nav-menu",
      "setup-go-to-dashboard",
    ]);
    expect(ids(resolveTourSteps("trackedMetricsSetup", { firstVisit: false }))).toEqual([
      "nav-menu",
    ]);
  });

  it("uses the alternate text while its other target is on screen", () => {
    addTargets("form-actions");
    const save = () => resolveTourSteps("editMetric", { firstVisit: false })[0].step.popover;
    expect(save()?.description).toBe("Save keeps your changes and Cancel drops them.");
    addTargets("form-delete");
    expect(save()?.description).toBe(
      "Save keeps your changes and Cancel drops them. Or Delete it.",
    );
    layout.hidden.add("form-delete");
    expect(save()?.description).toBe("Save keeps your changes and Cancel drops them.");
  });

  it("gives the Add form its own text", () => {
    addTargets("form-name");
    const [step] = resolveTourSteps("addMetric", { firstVisit: false });
    expect(step.step.popover?.title).toBe("Name your metric");
  });

  it("adds a ringRect only to steps that change the highlight", () => {
    addTargets("dash-chart-picker", "dash-range");
    const [picker, range] = resolveTourSteps("dashboard", { firstVisit: false });
    expect(picker.step.ringRect).toBeUndefined();
    expect(range.step.ringRect?.(new DOMRect(0, 0, 100, 30)).radius).toBe(15);
  });
});

describe("findResumeIndex", () => {
  const resolved = (...stepIds: string[]) =>
    stepIds.map((id) => ({ id, step: { element: document.body } }));

  it("resumes at the saved step when it is still on screen", () => {
    expect(
      findResumeIndex("dashboard", resolved("dash-calendar", "dash-chart", "dash-codap"), "dash-chart"),
    ).toBe(1);
  });

  it("resumes at the next step on screen after a saved step that is gone", () => {
    // dash-chart-picker is gone; dash-chart comes after it.
    expect(
      findResumeIndex("dashboard", resolved("dash-calendar", "dash-chart", "dash-codap"), "dash-chart-picker"),
    ).toBe(1);
  });

  it("resumes at the last step on screen when nothing comes after the saved step", () => {
    expect(
      findResumeIndex("dashboard", resolved("dash-calendar", "dash-chart"), "dash-codap"),
    ).toBe(1);
  });

  it("returns -1 when nothing is on screen", () => {
    expect(findResumeIndex("dashboard", [], "dash-chart")).toBe(-1);
  });
});
