// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Outlet, Route, Routes, useLocation } from "react-router-dom";
import type { ProfileLoadState, UserProfile } from "../types/profile";

const ctx = vi.hoisted(() => ({
  loadState: { status: "missing" } as ProfileLoadState,
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u1" } }),
}));
vi.mock("../contexts/UserContext", () => ({
  useUser: () => ({ loadState: ctx.loadState }),
}));

import { AppHeader } from "../components/layout/AppHeader";
import { CoachCard } from "./CoachCard";
import { CoachMarkProvider } from "./CoachMarkContext";
import { isClosed } from "./coachSession";
import { SCREEN_TEXT } from "./coachCardContent";
import { setReducedMotion } from "../test/motion";

const COMPLETE: ProfileLoadState = {
  status: "loaded",
  profile: { profileComplete: true, trackingSetupComplete: true } as UserProfile,
};

function Shell() {
  return (
    <CoachMarkProvider>
      <header>
        <AppHeader />
      </header>
      <main id="main-content">
        <Outlet />
      </main>
    </CoachMarkProvider>
  );
}

function Nav() {
  return (
    <nav>
      <Link to="/dashboard">to dashboard</Link>
      <Link to="/log">to log</Link>
      <Link to="/about">to about</Link>
      <Link to="/once/a">to once a</Link>
      <Link to="/once/b">to once b</Link>
    </nav>
  );
}

// A screen whose card opens on its own only once. Like Metric Info, the
// same card stays mounted across /once/a and /once/b unless it has a key.
type OnceScreen = "metricInfo" | "editMetric" | "addMetric";
let onceScreen: OnceScreen = "metricInfo";
function OnceScreen() {
  const { pathname } = useLocation();
  return <><CoachCard key={pathname} screen={onceScreen} /><Nav /></>;
}

function tree() {
  return (
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="/dashboard" element={<><CoachCard screen="dashboard" /><Nav /></>} />
          <Route path="/log" element={<><CoachCard screen="log" /><Nav /></>} />
          <Route path="/about" element={<Nav />} />
          <Route path="/once/:id" element={<OnceScreen />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

const logo = () => screen.getByRole("button", { name: "Tips for this screen" });
const queryLogo = () => screen.queryByRole("button", { name: "Tips for this screen" });
const dashboardCard = () => screen.queryByRole("region", { name: "Your Dashboard" });
const logCard = () => screen.queryByRole("region", { name: "Your Metrics Data Entry Log" });
const go = (name: string) => userEvent.click(screen.getByRole("link", { name }));

beforeEach(() => {
  sessionStorage.clear();
  ctx.loadState = { status: "missing" };
  onceScreen = "metricInfo";
  // ✕ closes the card at once, so these tests see what it records. The goat's
  // closing move is tested in coachCardClosing.test.tsx.
  setReducedMotion(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CoachMarkProvider", () => {
  it("opens the card on its own on a first visit", () => {
    render(tree());
    expect(dashboardCard()).not.toBeNull();
    expect(logo().getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps the card closed for a returning athlete", () => {
    ctx.loadState = COMPLETE;
    render(tree());
    expect(dashboardCard()).toBeNull();
    expect(logo().getAttribute("aria-expanded")).toBe("false");
  });

  it("records ✕ as closed and moves focus to the logo", async () => {
    render(tree());
    await userEvent.click(screen.getByRole("button", { name: "Dismiss tip" }));
    expect(dashboardCard()).toBeNull();
    expect(isClosed("u1", "dashboard")).toBe(true);
    expect(document.activeElement).toBe(logo());
  });

  it("records closing from the logo as closed", async () => {
    render(tree());
    await userEvent.click(logo());
    expect(dashboardCard()).toBeNull();
    expect(isClosed("u1", "dashboard")).toBe(true);
  });

  it("clears the closed record when the logo reopens the card", async () => {
    render(tree());
    await userEvent.click(logo());
    await userEvent.click(logo());
    expect(dashboardCard()).not.toBeNull();
    expect(isClosed("u1", "dashboard")).toBe(false);
  });

  it("scrolls <main> to the top when the logo opens the card", async () => {
    ctx.loadState = COMPLETE;
    render(tree());
    const main = document.getElementById("main-content")!;
    main.scrollTop = 120;
    await userEvent.click(logo());
    expect(main.scrollTop).toBe(0);
  });

  it("applies the rule when the first-visit answer is decided after the card registers", () => {
    ctx.loadState = { status: "loading" };
    const { rerender } = render(tree());
    expect(dashboardCard()).toBeNull();
    ctx.loadState = { status: "missing" };
    rerender(tree());
    expect(dashboardCard()).not.toBeNull();
  });

  it("keeps a card opened from the logo open when the server says it's not a first visit", async () => {
    ctx.loadState = { ...COMPLETE, fromCache: true };
    const { rerender } = render(tree());
    await userEvent.click(logo());
    expect(dashboardCard()).not.toBeNull();
    ctx.loadState = COMPLETE;
    rerender(tree());
    expect(dashboardCard()).not.toBeNull();
  });

  it("stays undecided after a load error, then decides on the next load", () => {
    ctx.loadState = { status: "error", error: new Error("x"), kind: "subscription" };
    const { rerender } = render(tree());
    expect(dashboardCard()).toBeNull();
    ctx.loadState = { status: "missing" };
    rerender(tree());
    expect(dashboardCard()).not.toBeNull();
  });

  describe("route transitions", () => {
    it("gives the next screen its own card and ? badge on a first visit", async () => {
      render(tree());
      await go("to log");
      expect(dashboardCard()).toBeNull();
      expect(logCard()).not.toBeNull();
      expect(logo().getAttribute("aria-expanded")).toBe("true");
      expect(logo().getAttribute("aria-controls")).toBe("coach-card-log");
    });

    it("doesn't carry an open card over to a returning athlete's next screen", async () => {
      ctx.loadState = COMPLETE;
      render(tree());
      await userEvent.click(logo());
      expect(dashboardCard()).not.toBeNull();
      await go("to log");
      expect(logCard()).toBeNull();
      expect(logo().getAttribute("aria-expanded")).toBe("false");
      expect(logo().hasAttribute("aria-controls")).toBe(false);
    });

    it("shows the plain logo on a screen with no card", async () => {
      render(tree());
      await go("to about");
      expect(queryLogo()).toBeNull();
      expect(document.querySelector("[aria-expanded]")).toBeNull();
      expect(document.querySelector("header img")).not.toBeNull();
    });

    it("keeps a closed card closed when returning to its screen", async () => {
      render(tree());
      await userEvent.click(screen.getByRole("button", { name: "Dismiss tip" }));
      await go("to about");
      await go("to dashboard");
      expect(dashboardCard()).toBeNull();
      expect(logo().getAttribute("aria-expanded")).toBe("false");
    });

    it("opens a card again on a first visit when it wasn't closed", async () => {
      render(tree());
      await go("to log");
      await go("to dashboard");
      expect(dashboardCard()).not.toBeNull();
    });

    it("closes a card a returning athlete opened, after they leave and come back", async () => {
      ctx.loadState = COMPLETE;
      render(tree());
      await userEvent.click(logo());
      await go("to about");
      await go("to dashboard");
      expect(dashboardCard()).toBeNull();
      expect(logo().getAttribute("aria-expanded")).toBe("false");
    });

    describe.each<OnceScreen>(["metricInfo", "editMetric", "addMetric"])("%s card", (name) => {
      const onceCard = () => screen.queryByRole("region", { name: SCREEN_TEXT[name].heading });
      beforeEach(() => {
        onceScreen = name;
      });

      it("opens on its own only on the first screen, even when not closed", async () => {
        render(tree());
        await go("to once a");
        expect(onceCard()).not.toBeNull();
        await go("to dashboard");
        await go("to once b");
        expect(onceCard()).toBeNull();
        await userEvent.click(logo());
        expect(onceCard()).not.toBeNull();
      });

      it("doesn't open on its own again after the logo reopened it", async () => {
        render(tree());
        await go("to once a");
        await userEvent.click(screen.getByRole("button", { name: "Dismiss tip" }));
        await userEvent.click(logo());
        expect(onceCard()).not.toBeNull();
        await go("to once b");
        expect(onceCard()).toBeNull();
      });
    });

    it("opens a show-once card on its own in React's development double mount", async () => {
      onceScreen = "metricInfo";
      render(<StrictMode>{tree()}</StrictMode>);
      await go("to once a");
      expect(
        screen.queryByRole("region", { name: SCREEN_TEXT.metricInfo.heading }),
      ).not.toBeNull();
    });

    it("records a show-once card as closed when it opens after the first-visit answer arrives", async () => {
      // Only the local copy so far, so the answer waits for the server.
      ctx.loadState = { status: "missing", fromCache: true };
      const { rerender } = render(tree());
      await go("to once a");
      const infoCard = () =>
        screen.queryByRole("region", { name: SCREEN_TEXT.metricInfo.heading });
      expect(infoCard()).toBeNull();
      ctx.loadState = { status: "missing" };
      rerender(tree());
      expect(infoCard()).not.toBeNull();
      await go("to dashboard");
      await go("to once b");
      expect(infoCard()).toBeNull();
    });

    it("reopens a card on a first visit after it was closed and then reopened", async () => {
      render(tree());
      await userEvent.click(screen.getByRole("button", { name: "Dismiss tip" }));
      await userEvent.click(logo());
      await go("to about");
      await go("to dashboard");
      expect(dashboardCard()).not.toBeNull();
    });
  });
});
