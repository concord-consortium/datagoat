// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PROFILE_TEXT, SCREEN_TEXT, type CoachScreen } from "./coachCardContent";
import type { CoachMarkContextValue } from "./CoachMarkContext";

const ctx = vi.hoisted(() => ({
  openKey: null as string | null,
  closingKey: null as string | null,
  close: (() => {}) as () => void,
  finishClose: (() => {}) as (cardKey: string) => void,
  register: (() => {}) as (card: unknown) => void,
  startTour: (() => true) as () => boolean,
}));

vi.mock("./CoachMarkContext", () => ({
  useCoachMark: (): Partial<CoachMarkContextValue> => ({
    openKey: ctx.openKey,
    closingKey: ctx.closingKey,
    close: ctx.close,
    finishClose: ctx.finishClose,
    register: ctx.register,
    unregister: () => {},
    firstVisit: false,
    startTour: ctx.startTour,
  }),
}));

// The goat driver; its own tests are in src/goat/coachGoat.test.ts.
const goat = vi.hoisted(() => ({
  enter: vi.fn(),
  exit: vi.fn((): boolean => true),
  abort: vi.fn(),
  drive: vi.fn(),
}));
vi.mock("../goat/coachGoat", () => goat);

// jsdom has no layout; an element in the page counts as laid out.
vi.mock("@concord-consortium/coachmarks", () => ({
  isLaidOut: (el: HTMLElement) => el.isConnected,
}));

import { CoachCard } from "./CoachCard";
import { focusFirstContentControl } from "../components/common/skipLink";

beforeEach(() => {
  ctx.openKey = null;
  ctx.closingKey = null;
  ctx.close = vi.fn();
  ctx.finishClose = vi.fn();
  goat.enter.mockClear();
  goat.exit.mockReset().mockReturnValue(true);
  goat.abort.mockClear();
  goat.drive.mockClear();
  ctx.register = vi.fn();
  ctx.startTour = vi.fn(() => true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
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
      instance: expect.any(Object),
    });
  });

  describe("goat", () => {
    it("plays the screen's opening move when the card opens", () => {
      ctx.openKey = "dashboard";
      render(<CoachCard screen="dashboard" />);
      expect(goat.enter).toHaveBeenCalledOnce();
      const [subject, opts] = goat.enter.mock.calls[0] as unknown as [
        { svg: () => SVGSVGElement | null; live: () => boolean },
        { opening: string },
      ];
      expect(opts).toEqual({ opening: "yes2" });
      // the rig's own SVG, inside the card
      const svg = subject.svg();
      expect(svg?.classList.contains("goat-svg")).toBe(true);
      expect(screen.getByRole("region", { name: "Your Dashboard" }).contains(svg)).toBe(true);
      expect(subject.live()).toBe(true);
    });

    it("stops the goat when the card closes or unmounts", () => {
      ctx.openKey = "dashboard";
      const { rerender, unmount } = render(<CoachCard screen="dashboard" />);
      expect(goat.abort).not.toHaveBeenCalled();
      ctx.openKey = null;
      rerender(<CoachCard screen="dashboard" />);
      expect(goat.abort).toHaveBeenCalledOnce();
      ctx.openKey = "dashboard";
      rerender(<CoachCard screen="dashboard" />);
      unmount();
      expect(goat.abort).toHaveBeenCalledTimes(2);
    });

    it("plays the closing move while closing, knocking the title, and then finishes the close", () => {
      ctx.openKey = "log";
      ctx.closingKey = "log";
      render(<CoachCard screen="log" />);
      expect(goat.exit).toHaveBeenCalledOnce();
      const [, opts, done] = goat.exit.mock.calls[0] as unknown as [
        unknown,
        { closing: string; knock: { target: HTMLElement; knocked: string; soft: string } },
        () => void,
      ];
      expect(opts.closing).toBe("random");
      expect(opts.knock.target).toBe(screen.getByRole("heading", { level: 2 }));
      expect(opts.knock.knocked).toBeTruthy();
      expect(opts.knock.soft).toBeTruthy();
      expect(ctx.finishClose).not.toHaveBeenCalled();
      done();
      expect(ctx.finishClose).toHaveBeenCalledWith("log");
    });

    it("finishes the close at once when there's no closing move to play", () => {
      goat.exit.mockReturnValue(false);
      ctx.openKey = "log";
      ctx.closingKey = "log";
      render(<CoachCard screen="log" />);
      expect(ctx.finishClose).toHaveBeenCalledWith("log");
    });

    it("plays no closing move for a card that isn't closing", () => {
      ctx.openKey = "log";
      ctx.closingKey = "dashboard";
      render(<CoachCard screen="log" />);
      expect(goat.exit).not.toHaveBeenCalled();
    });
  });

  describe("More", () => {
    // The card inside <main>, with some of the Dashboard's tour targets.
    function renderInMain(...targets: string[]) {
      ctx.openKey = "dashboard";
      return render(
        <main id="main-content">
          <CoachCard screen="dashboard" />
          {targets.map((t) => (
            <div key={t} data-tour={t} />
          ))}
        </main>,
      );
    }
    const more = () => screen.queryByRole("button", { name: /^More/ });
    const section = () => screen.getByRole("region", { name: "Your Dashboard" });
    function setReducedMotion(reduce: boolean) {
      vi.spyOn(window, "matchMedia").mockImplementation(
        (query: string) => ({ matches: reduce, media: query }) as MediaQueryList,
      );
    }

    it("is hidden when no tour step is on screen", () => {
      renderInMain();
      expect(more()).toBeNull();
    });

    it("shows when a tour step is on screen, and is a plain button", () => {
      renderInMain("dash-calendar");
      expect(more()?.getAttribute("type")).toBe("button");
    });

    it("tells screen readers that it starts a guided tour", () => {
      renderInMain("dash-calendar");
      expect(more()).toHaveAccessibleName("More: take a guided tour of this screen");
      expect(more()).toHaveTextContent(/^More/);
    });

    it("shows once a target appears after the card opened", async () => {
      renderInMain();
      expect(more()).toBeNull();
      const target = document.createElement("div");
      target.dataset.tour = "dash-chart";
      act(() => {
        screen.getByRole("main").appendChild(target);
      });
      await waitFor(() => expect(more()).not.toBeNull());
    });

    it("stops watching <main> when the card closes", () => {
      const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
      const { rerender } = renderInMain("dash-calendar");
      expect(disconnect).not.toHaveBeenCalled();
      ctx.openKey = null;
      rerender(
        <main id="main-content">
          <CoachCard screen="dashboard" />
        </main>,
      );
      expect(disconnect).toHaveBeenCalled();
    });

    it("starts the tour at once under reduced motion", () => {
      setReducedMotion(true);
      renderInMain("dash-calendar");
      fireEvent.click(more()!);
      expect(ctx.startTour).toHaveBeenCalledOnce();
    });

    it("stops the goat before the card collapses", () => {
      setReducedMotion(true);
      renderInMain("dash-calendar");
      goat.abort.mockClear();
      fireEvent.click(more()!);
      expect(goat.abort).toHaveBeenCalled();
      expect(goat.abort.mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(ctx.startTour).mock.invocationCallOrder[0],
      );
    });

    it("still starts the tour while the closing move plays, stopping it first", () => {
      setReducedMotion(true);
      ctx.closingKey = "dashboard";
      renderInMain("dash-calendar");
      goat.abort.mockClear();
      fireEvent.click(more()!);
      expect(goat.abort).toHaveBeenCalled();
      expect(ctx.startTour).toHaveBeenCalledOnce();
    });

    it("collapses the card first, then starts the tour", () => {
      vi.useFakeTimers();
      setReducedMotion(false);
      renderInMain("dash-calendar");
      fireEvent.click(more()!);
      expect(section().style.maxHeight).toBe("0px");
      expect(ctx.startTour).not.toHaveBeenCalled();
      // A second click while collapsing does nothing.
      fireEvent.click(more()!);
      act(() => vi.advanceTimersByTime(480));
      expect(ctx.startTour).toHaveBeenCalledOnce();
    });

    it("ignores ✕ while the card collapses, and still starts the tour", () => {
      setReducedMotion(false);
      renderInMain("dash-calendar");
      fireEvent.click(more()!);
      fireEvent.click(screen.getByRole("button", { name: "Dismiss tip" }));
      expect(ctx.close).not.toHaveBeenCalled();
      fireEvent.transitionEnd(section(), { propertyName: "max-height" });
      expect(ctx.startTour).toHaveBeenCalledOnce();
    });

    it("starts the tour when the collapse transition ends", () => {
      setReducedMotion(false);
      renderInMain("dash-calendar");
      fireEvent.click(more()!);
      fireEvent.transitionEnd(section(), { propertyName: "opacity" });
      expect(ctx.startTour).not.toHaveBeenCalled();
      fireEvent.transitionEnd(section(), { propertyName: "max-height" });
      expect(ctx.startTour).toHaveBeenCalledOnce();
    });

    it("doesn't start the tour if the card is hidden while it collapses", () => {
      vi.useFakeTimers();
      setReducedMotion(false);
      const { rerender } = renderInMain("dash-calendar");
      fireEvent.click(more()!);
      // The logo hides the card.
      ctx.openKey = null;
      rerender(
        <main id="main-content">
          <CoachCard screen="dashboard" />
          <div data-tour="dash-calendar" />
        </main>,
      );
      act(() => vi.advanceTimersByTime(480));
      expect(ctx.startTour).not.toHaveBeenCalled();
    });

    it("doesn't start the tour if the screen changes while the card collapses", () => {
      vi.useFakeTimers();
      setReducedMotion(false);
      const { unmount } = renderInMain("dash-calendar");
      fireEvent.click(more()!);
      unmount();
      act(() => vi.advanceTimersByTime(480));
      expect(ctx.startTour).not.toHaveBeenCalled();
    });

    it("restores the card if the tour can't start", () => {
      setReducedMotion(false);
      ctx.startTour = vi.fn(() => false);
      renderInMain("dash-calendar");
      fireEvent.click(more()!);
      fireEvent.transitionEnd(section(), { propertyName: "max-height" });
      expect(section().style.maxHeight).toBe("");
      fireEvent.click(more()!);
      expect(section().style.maxHeight).toBe("0px");
      expect(ctx.finishClose).not.toHaveBeenCalled();
    });

    it("starts the goat's idle again if the tour can't start", () => {
      setReducedMotion(false);
      ctx.startTour = vi.fn(() => false);
      renderInMain("dash-calendar");
      fireEvent.click(more()!);
      expect(goat.drive).not.toHaveBeenCalled();
      fireEvent.transitionEnd(section(), { propertyName: "max-height" });
      expect(goat.drive).toHaveBeenCalledOnce();
      expect(goat.drive.mock.lastCall![0]).toMatchObject({ key: "coach-card:dashboard" });
      expect(goat.drive.mock.lastCall![0]).not.toHaveProperty("seq");
    });

    it("finishes closing the card if ✕ came before More and the tour can't start", () => {
      setReducedMotion(false);
      ctx.closingKey = "dashboard";
      ctx.startTour = vi.fn(() => false);
      renderInMain("dash-calendar");
      fireEvent.click(more()!);
      expect(ctx.finishClose).not.toHaveBeenCalled();
      fireEvent.transitionEnd(section(), { propertyName: "max-height" });
      expect(ctx.finishClose).toHaveBeenCalledWith("dashboard");
      expect(section().style.maxHeight).toBe("0px");
      expect(goat.drive).not.toHaveBeenCalled();
    });

    it("works again under reduced motion after a tour that couldn't start", () => {
      setReducedMotion(true);
      ctx.startTour = vi.fn(() => false);
      renderInMain("dash-calendar");
      fireEvent.click(more()!);
      fireEvent.click(more()!);
      expect(ctx.startTour).toHaveBeenCalledTimes(2);
    });

    it("is passed over by the skip link", () => {
      ctx.openKey = "dashboard";
      render(
        <main id="main-content">
          <CoachCard screen="dashboard" />
          <button type="button" data-tour="dash-calendar">
            First control
          </button>
        </main>,
      );
      expect(more()).not.toBeNull();
      focusFirstContentControl(screen.getByRole("main"));
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "First control" }));
    });
  });
});
