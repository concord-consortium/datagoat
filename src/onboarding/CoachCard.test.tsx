// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PROFILE_TEXT, SCREEN_TEXT, type CoachScreen } from "./coachCardContent";
import type { CoachMarkContextValue } from "./CoachMarkContext";

const ctx = vi.hoisted(() => ({
  openKey: null as string | null,
  close: (() => {}) as () => void,
  register: (() => {}) as (card: unknown) => void,
}));

vi.mock("./CoachMarkContext", () => ({
  useCoachMark: (): Partial<CoachMarkContextValue> => ({
    openKey: ctx.openKey,
    close: ctx.close,
    register: ctx.register,
    unregister: () => {},
  }),
}));

import { CoachCard } from "./CoachCard";
import { focusFirstContentControl } from "../components/common/skipLink";

beforeEach(() => {
  ctx.openKey = null;
  ctx.close = vi.fn();
  ctx.register = vi.fn();
});

describe("CoachCard", () => {
  const screens = Object.keys(SCREEN_TEXT) as Exclude<CoachScreen, "profile">[];

  it.each(screens)("shows the %s text", (key) => {
    ctx.openKey = key;
    render(<CoachCard screen={key} />);
    const { heading, body } = SCREEN_TEXT[key];
    expect(screen.getByRole("heading", { level: 2, name: heading })).toBeTruthy();
    expect(screen.getByText(body)).toBeTruthy();
  });

  it("shows the first-visit Profile text while onboarding", () => {
    ctx.openKey = "profile";
    render(<CoachCard screen="profile" onboarding />);
    expect(screen.getByRole("heading", { name: PROFILE_TEXT.firstVisit.heading })).toBeTruthy();
    expect(screen.getByText(PROFILE_TEXT.firstVisit.body)).toBeTruthy();
  });

  it("shows the returning Profile text after onboarding, even on a first visit", () => {
    ctx.openKey = "profile";
    render(<CoachCard screen="profile" onboarding={false} />);
    expect(screen.getByRole("heading", { name: "Welcome Back!" })).toBeTruthy();
    expect(screen.getByText(PROFILE_TEXT.returning.body)).toBeTruthy();
  });

  it("is a section labeled by its heading", () => {
    ctx.openKey = "dashboard";
    render(<CoachCard screen="dashboard" />);
    const section = screen.getByRole("region", { name: "Your Dashboard" });
    expect(section.tagName).toBe("SECTION");
    expect(section.id).toBe("coach-card-dashboard");
  });

  it("has no More button", () => {
    ctx.openKey = "dashboard";
    render(<CoachCard screen="dashboard" />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /more/i })).toBeNull();
  });

  it("calls close() from ✕, which is a plain button so it never submits a form", async () => {
    ctx.openKey = "dashboard";
    render(<CoachCard screen="dashboard" />);
    const x = screen.getByRole("button", { name: "Dismiss tip" });
    expect(x.getAttribute("type")).toBe("button");
    await userEvent.click(x);
    expect(ctx.close).toHaveBeenCalledOnce();
  });

  it("puts the title before ✕, so screen readers read the title first", () => {
    ctx.openKey = "dashboard";
    render(<CoachCard screen="dashboard" />);
    const heading = screen.getByRole("heading", { name: "Your Dashboard" });
    const x = screen.getByRole("button", { name: "Dismiss tip" });
    expect(heading.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is passed over by the skip link, which lands on the screen's first control", () => {
    ctx.openKey = "dashboard";
    render(
      <main>
        <CoachCard screen="dashboard" />
        <button type="button">First control</button>
      </main>,
    );
    focusFirstContentControl(screen.getByRole("main"));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "First control" }));
  });

  it("renders nothing while closed, but still registers", () => {
    const { container } = render(<CoachCard screen="dashboard" />);
    expect(container.innerHTML).toBe("");
    expect(ctx.register).toHaveBeenCalledWith({
      cardKey: "dashboard",
      screen: "dashboard",
      domId: "coach-card-dashboard",
    });
  });

  it("registers Metric Info per metric", () => {
    render(<CoachCard screen="metricInfo" instance="hydration" />);
    expect(ctx.register).toHaveBeenCalledWith(
      expect.objectContaining({ cardKey: "metricInfo:hydration" }),
    );
  });
});
