// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { isValidElement, useState } from "react";
import { Link, MemoryRouter, Outlet, Route, Routes, useParams } from "react-router-dom";
import type { ProfileLoadState } from "../types/profile";

// A thin stand-in for the coachmarks engine. It records what the tour asks
// for, and lets a test fire the engine's callbacks.
interface FakeEngine {
  args: Record<string, (...a: unknown[]) => void> & { fullWidth?: unknown };
  steps: { element: HTMLElement; popover?: { title?: string } }[];
  index: number;
  destroyed: boolean;
  shown: boolean;
  flushHighlight: () => void;
  drive: (steps: FakeEngine["steps"]) => void;
  moveTo: (i: number) => void;
  destroy: () => void;
  // Test helpers.
  show: (i: number) => void;
  done: () => void;
  cancel: () => void;
  backFromFirst: () => void;
}
const fake = vi.hoisted(() => ({
  engines: [] as FakeEngine[],
  // The engine's smooth flag for scrollToTarget (false: reduced motion).
  smooth: false,
  // Hold onHighlightStarted until flushHighlight(), as the engine does
  // during a jump's crouch.
  deferHighlight: false,
}));

vi.mock("@concord-consortium/coachmarks", () => ({
  // jsdom has no layout; an element in the page counts as laid out.
  isLaidOut: (el: HTMLElement) => el.isConnected,
  createCoachmarksEngine: (args: FakeEngine["args"]) => {
    const e: FakeEngine = {
      args,
      steps: [],
      index: 0,
      destroyed: false,
      shown: false,
      flushHighlight: () => {},
      drive(steps) {
        e.steps = steps;
        e.show(0);
      },
      moveTo(i) {
        e.show(i);
      },
      destroy() {
        if (e.destroyed) return;
        e.destroyed = true;
        args.onDestroyed?.();
      },
      show(i) {
        // Like the engine: the step left is deselected, and a step with a
        // target is scrolled to first. A delay is honored once a step has
        // been shown.
        const canDelay = e.shown;
        if (e.shown) args.onDeselected?.();
        e.shown = true;
        e.index = i;
        if (e.steps[i].element) {
          args.scrollToTarget?.(e.steps[i].element, { smooth: fake.smooth, getPopover: () => null, canDelay });
        }
        e.flushHighlight = () =>
          args.onHighlightStarted?.(e.steps[i].element, e.steps[i], {
            state: { activeIndex: i },
          });
        if (!fake.deferHighlight) e.flushHighlight();
      },
      // Done: the engine destroys itself.
      done: () => e.destroy(),
      // Close, Escape or a lost target.
      cancel: () => args.onCancelRequested?.(),
      backFromFirst: () => args.onPreviousFromFirstStep?.(),
    };
    fake.engines.push(e);
    return e;
  },
}));

const tourScroll = vi.hoisted(() => ({ onCancel: () => {} }));
vi.mock("./tourScroll", async () => {
  const actual = await vi.importActual<typeof import("./tourScroll")>("./tourScroll");
  return {
    ...actual,
    cancelTourScroll: () => {
      tourScroll.onCancel();
      actual.cancelTourScroll();
    },
  };
});

// The tour goat. Its own tests are in src/goat/tourGoatDriver.test.ts.
const goat = vi.hoisted(() => ({
  crouchTourGoat: vi.fn((): { takeoff: number; fly: number } | null => ({ takeoff: 280, fly: 450 })),
  flyTourGoat: vi.fn(),
  stopTourGoat: vi.fn(),
  armTourGoat: vi.fn(),
  setTourGoatFacing: vi.fn(),
  attachTourGoat: vi.fn(() => () => {}),
}));
vi.mock("../goat/tourGoatDriver", () => goat);

const ctx = vi.hoisted(() => ({ loadState: { status: "missing" } as ProfileLoadState }));
vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u1" } }),
}));
vi.mock("../contexts/UserContext", () => ({
  useUser: () => ({ loadState: ctx.loadState }),
}));

import { AppHeader } from "../components/layout/AppHeader";
import { OverlayProvider, useIsAnyOverlayOpen } from "../contexts/OverlayContext";
import { CoachCard } from "./CoachCard";
import { CoachMarkProvider } from "./CoachMarkContext";
import { getPausedTour, isClosed, markTourPaused } from "./coachSession";
import { CARD_GAP } from "./tourScroll";

function OverlayProbe() {
  return <p data-testid="overlay">{useIsAnyOverlayOpen() ? "open" : "closed"}</p>;
}

function Shell() {
  return (
    <OverlayProvider>
      <CoachMarkProvider>
        <header>
          <AppHeader />
        </header>
        <main id="main-content">
          <Outlet />
        </main>
        <OverlayProbe />
      </CoachMarkProvider>
    </OverlayProvider>
  );
}

// A Dashboard stand-in with three of its tour targets. The chart can be
// hidden, to test resuming when a step's target has gone.
function FakeDashboard() {
  const [showChart, setShowChart] = useState(true);
  const [showAll, setShowAll] = useState(true);
  return (
    <>
      <CoachCard screen="dashboard" />
      {showAll && <div data-tour="dash-calendar">calendar</div>}
      {showAll && showChart && <div data-tour="dash-chart">chart</div>}
      {showAll && <div data-tour="dash-codap">codap</div>}
      <button type="button" onClick={() => setShowChart(false)}>hide chart</button>
      <button type="button" onClick={() => setShowAll(false)}>hide all</button>
      <Link to="/about">to about</Link>
    </>
  );
}

// A Metric Info stand-in. As on the real screen, the key gives each metric
// a new card.
function FakeMetricInfo() {
  const { id } = useParams();
  return (
    <>
      <CoachCard key={id} screen="metricInfo" />
      <div data-tour="info-chart">chart</div>
      <div data-tour="info-range">range</div>
      <div data-tour="info-definition">definition</div>
      <Link to="/metric/sleep">to sleep</Link>
      <Link to="/about">to about</Link>
    </>
  );
}

function tree(start = "/dashboard") {
  return (
    <MemoryRouter initialEntries={[start]}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="/dashboard" element={<FakeDashboard />} />
          <Route path="/metric/:id" element={<FakeMetricInfo />} />
          <Route
            path="/about"
            element={
              <>
                <Link to="/dashboard">to dashboard</Link>
                <Link to="/metric/sleep">to sleep</Link>
              </>
            }
          />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

const logo = () => screen.getByRole("button", { name: "Tips for this screen" });
const card = () => screen.queryByRole("region", { name: "Your Dashboard" });
const more = () => screen.getByRole("button", { name: /^More/ });
const main = () => document.getElementById("main-content")!;
const engine = () => fake.engines[fake.engines.length - 1];
const titles = () => engine().steps.map((s) => s.popover?.title);

async function startFromMore() {
  render(tree());
  await userEvent.click(more());
  return engine();
}

beforeEach(() => {
  sessionStorage.clear();
  fake.engines = [];
  fake.smooth = false;
  fake.deferHighlight = false;
  for (const f of Object.values(goat)) f.mockClear();
  tourScroll.onCancel = () => {};
  ctx.loadState = { status: "missing" };
  // Reduced motion: "More" starts the tour without the collapse animation.
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) => ({ matches: true, media: query }) as MediaQueryList,
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("guided tours", () => {
  it("'More' hides the card without recording it closed, and starts the tour", async () => {
    const e = await startFromMore();
    expect(card()).toBeNull();
    expect(isClosed("u1", "dashboard")).toBe(false);
    expect(titles()).toEqual([
      "Your Activity Calendar",
      "See Your Trends",
      "Dig Deeper in CODAP",
    ]);
    expect(e.index).toBe(0);
  });

  it("locks <main>'s scrolling, registers an overlay and shows the logo expanded while open", async () => {
    await startFromMore();
    expect(main().style.overflow).toBe("hidden");
    expect(screen.getByTestId("overlay").textContent).toBe("open");
    expect(logo().getAttribute("aria-expanded")).toBe("true");
  });

  it("passes the DataGOAT options to the engine", async () => {
    const e = await startFromMore();
    expect(e.args).toMatchObject({
      progressStyle: "dots",
      showPreviousOnFirstStep: true,
      layout: "full-width",
      blockPage: true,
      closeBtnAriaLabel: "Close tour",
      prevBtnText: "Back",
      fullWidth: expect.objectContaining({ gap: CARD_GAP }),
    });
  });

  it.each([
    ["Done", (e: FakeEngine) => e.done()],
    ["Close", (e: FakeEngine) => e.cancel()],
    ["Back on step 1", (e: FakeEngine) => e.backFromFirst()],
  ])("releases the scroll lock and overlay after %s", async (_name, end) => {
    const e = await startFromMore();
    act(() => end(e));
    expect(e.destroyed).toBe(true);
    expect(main().style.overflow).toBe("");
    expect(screen.getByTestId("overlay").textContent).toBe("closed");
    expect(logo().getAttribute("aria-expanded")).toBe(
      _name === "Back on step 1" ? "true" : "false",
    );
  });

  it("fades the tour in when it starts from 'More', but not when it resumes", async () => {
    const e = await startFromMore();
    expect(e.args.entrance).toBe(true);
    act(() => e.show(1));
    act(() => e.cancel());
    await userEvent.click(logo());
    expect(engine().args.entrance).toBe(false);
  });

  it("cancels the tour's scroll before <main> can scroll again", async () => {
    const e = await startFromMore();
    const overflowAtCancel: string[] = [];
    tourScroll.onCancel = () => overflowAtCancel.push(main().style.overflow);
    act(() => e.cancel());
    expect(overflowAtCancel).toEqual(["hidden"]);
  });

  it("Close mid-tour saves the step's id, and the logo resumes there", async () => {
    const e = await startFromMore();
    act(() => e.show(1));
    act(() => e.cancel());
    expect(getPausedTour("u1", "dashboard")).toBe("dash-chart");
    expect(document.activeElement).toBe(logo());

    await userEvent.click(logo());
    expect(card()).toBeNull();
    expect(engine()).not.toBe(e);
    expect(engine().index).toBe(1);
  });

  it("Done clears the paused record, and the logo then opens the card", async () => {
    markTourPaused("u1", "dashboard", "dash-chart");
    render(tree());
    await userEvent.click(logo()); // resumes
    act(() => engine().done());
    expect(getPausedTour("u1", "dashboard")).toBeNull();
    expect(document.activeElement).toBe(logo());

    // The card opened on its own at the start (first visit), so it is
    // hidden now; the logo shows it again.
    await userEvent.click(logo());
    expect(card()).not.toBeNull();
  });

  it("Close on the last step counts as finished", async () => {
    const e = await startFromMore();
    act(() => e.show(2));
    act(() => e.cancel());
    expect(getPausedTour("u1", "dashboard")).toBeNull();
  });

  it("resumes at the next step on screen when the saved one has gone", async () => {
    markTourPaused("u1", "dashboard", "dash-chart");
    render(tree());
    await userEvent.click(screen.getByRole("button", { name: "hide chart" }));
    await userEvent.click(logo());
    expect(titles()).toEqual(["Your Activity Calendar", "Dig Deeper in CODAP"]);
    expect(engine().index).toBe(1);
  });

  it("resumes at the last step on screen when nothing comes after the saved one", async () => {
    markTourPaused("u1", "dashboard", "dash-quick-view");
    render(tree());
    await userEvent.click(logo());
    expect(engine().index).toBe(2);
  });

  it("toggles the card instead when no step is on screen", async () => {
    ctx.loadState = {
      status: "loaded",
      profile: { profileComplete: true, trackingSetupComplete: true },
    } as ProfileLoadState;
    markTourPaused("u1", "dashboard", "dash-chart");
    render(tree());
    await userEvent.click(screen.getByRole("button", { name: "hide all" }));
    await userEvent.click(logo());
    expect(fake.engines).toHaveLength(0);
    expect(card()).not.toBeNull();
    expect(getPausedTour("u1", "dashboard")).toBeNull();
  });

  it("keeps the card and changes nothing when the steps go away while the card collapses", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) => ({ matches: false, media: query }) as MediaQueryList,
    );
    render(tree());
    await userEvent.click(more());
    await userEvent.click(screen.getByRole("button", { name: "hide all" }));
    fireEvent.transitionEnd(card()!, { propertyName: "max-height" });
    expect(fake.engines).toHaveLength(0);
    expect(card()?.style.maxHeight).toBe("");
    expect(main().style.overflow).toBe("");
    expect(screen.getByTestId("overlay").textContent).toBe("closed");
    expect(logo().getAttribute("aria-expanded")).toBe("true");
  });

  it("Back on step 1 reopens the card and focuses 'More'", async () => {
    const e = await startFromMore();
    main().scrollTop = 300;
    act(() => e.backFromFirst());
    expect(card()).not.toBeNull();
    expect(main().scrollTop).toBe(0);
    expect(getPausedTour("u1", "dashboard")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(more()));
  });

  it("leaving the screen mid-tour ends the tour and saves it as paused", async () => {
    const e = await startFromMore();
    act(() => e.show(1));
    // The page behind a real tour is inert; the fake engine doesn't block it.
    await userEvent.click(screen.getByRole("link", { name: "to about" }));
    expect(e.destroyed).toBe(true);
    expect(getPausedTour("u1", "dashboard")).toBe("dash-chart");
    expect(main().style.overflow).toBe("");
    expect(screen.getByTestId("overlay").textContent).toBe("closed");

    await userEvent.click(screen.getByRole("link", { name: "to dashboard" }));
    await userEvent.click(logo());
    expect(engine().index).toBe(1);
  });

  describe("Metric Info", () => {
    const infoCard = () => screen.queryByRole("region", { name: "About This Metric" });

    async function pauseOn(start: string) {
      render(tree(start));
      await userEvent.click(more());
      const e = engine();
      act(() => e.show(1));
      act(() => e.cancel());
      expect(getPausedTour("u1", "metricInfo")).toBe("info-range");
      return e;
    }

    it("forgets a paused tour when another metric opens", async () => {
      const e = await pauseOn("/metric/hydration");
      await userEvent.click(screen.getByRole("link", { name: "to sleep" }));
      expect(getPausedTour("u1", "metricInfo")).toBeNull();
      await userEvent.click(logo());
      expect(infoCard()).not.toBeNull();
      expect(engine()).toBe(e);
    });

    it("forgets a paused tour when the same metric opens again", async () => {
      const e = await pauseOn("/metric/sleep");
      await userEvent.click(screen.getByRole("link", { name: "to about" }));
      await userEvent.click(screen.getByRole("link", { name: "to sleep" }));
      expect(getPausedTour("u1", "metricInfo")).toBeNull();
      await userEvent.click(logo());
      expect(infoCard()).not.toBeNull();
      expect(engine()).toBe(e);
    });

    it("resumes a paused tour while the metric stays open", async () => {
      const e = await pauseOn("/metric/hydration");
      await userEvent.click(logo());
      expect(engine()).not.toBe(e);
      expect(engine().index).toBe(1);
    });
  });

  describe("the goat", () => {
    // The last way the goat was asked to face (true = left).
    const facing = () => goat.setTourGoatFacing.mock.lastCall?.[0];

    it("stands on the spotlight's top edge", async () => {
      const e = await startFromMore();
      expect(isValidElement(e.args.perch)).toBe(true);
    });

    it("doesn't jump when the tour opens, then jumps on each step change", async () => {
      fake.smooth = true;
      const e = await startFromMore();
      expect(goat.crouchTourGoat).not.toHaveBeenCalled();
      act(() => e.show(1));
      expect(goat.crouchTourGoat).toHaveBeenCalledTimes(1);
      act(() => e.show(2));
      expect(goat.crouchTourGoat).toHaveBeenCalledTimes(2);
    });

    it("doesn't jump when a paused tour resumes, but jumps on the next step", async () => {
      fake.smooth = true;
      markTourPaused("u1", "dashboard", "dash-chart");
      render(tree());
      await userEvent.click(logo());
      expect(engine().index).toBe(1);
      expect(goat.crouchTourGoat).not.toHaveBeenCalled();
      act(() => engine().show(2));
      expect(goat.crouchTourGoat).toHaveBeenCalledOnce();
    });

    it("jumps on a quick Next before the opening step is placed", async () => {
      fake.smooth = true;
      fake.deferHighlight = true;
      const e = await startFromMore();
      act(() => e.show(1));
      expect(goat.crouchTourGoat).toHaveBeenCalledOnce();
    });

    it("faces the way the tour goes, even when steps change during a crouch", async () => {
      fake.smooth = true;
      fake.deferHighlight = true;
      const e = await startFromMore();
      act(() => e.show(1));
      expect(facing()).toBe(false);
      act(() => e.show(2)); // a second Next during the crouch
      expect(facing()).toBe(false);
      act(() => e.show(1)); // Back during the crouch
      expect(facing()).toBe(true);
    });

    it("gets the direction right around a step with no target", async () => {
      fake.smooth = true;
      const e = await startFromMore();
      e.steps[1] = { ...e.steps[1], element: undefined as unknown as HTMLElement };
      act(() => e.show(1)); // no target: no jump
      expect(goat.crouchTourGoat).not.toHaveBeenCalled();
      act(() => e.show(2));
      expect(facing()).toBe(false);
      act(() => e.show(1));
      act(() => e.show(0));
      expect(facing()).toBe(true);
    });

    it("saves the step the card shows when the tour is closed during a crouch", async () => {
      fake.smooth = true;
      fake.deferHighlight = true;
      const e = await startFromMore();
      act(() => e.show(1));
      act(() => e.cancel());
      expect(getPausedTour("u1", "dashboard")).toBe("dash-chart");
    });

    it("cancels the takeoff when the tour ends during a crouch", async () => {
      fake.smooth = true;
      const e = await startFromMore();
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      act(() => e.show(1));
      act(() => e.cancel());
      act(() => vi.advanceTimersByTime(1000));
      expect(goat.flyTourGoat).not.toHaveBeenCalled();
      expect(goat.stopTourGoat).toHaveBeenCalled();
    });

    it("cancels the takeoff on a move to a step with no target during a crouch", async () => {
      fake.smooth = true;
      const e = await startFromMore();
      e.steps[2] = { ...e.steps[2], element: undefined as unknown as HTMLElement };
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      act(() => e.show(1));
      act(() => e.show(2));
      act(() => vi.advanceTimersByTime(1000));
      expect(goat.flyTourGoat).not.toHaveBeenCalled();
    });
  });
});
