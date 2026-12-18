// @vitest-environment jsdom
// Closing a coach card with ✕ while its goat plays the closing move: what is
// recorded, when the card goes, and what ends the move early. The goat driver
// is mocked; its own tests are in src/goat/coachGoat.test.ts.
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Link, Outlet, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileLoadState } from "../types/profile";

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u1" } }),
}));
vi.mock("../contexts/UserContext", () => ({
  // No profile yet: a first visit, so the card opens on its own.
  useUser: () => ({ loadState: { status: "missing" } as ProfileLoadState }),
}));

const goat = vi.hoisted(() => ({
  reduce: false,
  enter: vi.fn(),
  exit: vi.fn((): boolean => true),
  abort: vi.fn(),
}));
vi.mock("../goat/coachGoat", () => ({
  enter: goat.enter,
  exit: goat.exit,
  abort: goat.abort,
  reduced: () => goat.reduce,
}));

import { AppHeader } from "../components/layout/AppHeader";
import { CoachCard } from "./CoachCard";
import { CoachMarkProvider } from "./CoachMarkContext";
import { isClosed } from "./coachSession";

function Shell() {
  return (
    <CoachMarkProvider>
      <header>
        <AppHeader />
      </header>
      <main id="main-content">
        <Outlet />
        <Link to="/about">to about</Link>
        <Link to="/dashboard">to dashboard</Link>
      </main>
    </CoachMarkProvider>
  );
}

function renderApp() {
  return render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="/dashboard" element={<CoachCard screen="dashboard" />} />
          <Route path="/about" element={null} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const card = () => screen.queryByRole("region", { name: "Your Dashboard" });
const x = () => screen.getByRole("button", { name: "Dismiss tip" });
const logo = () => screen.getByRole("button", { name: "Tips for this screen" });
// The done callback the card passed to the last exit() call.
const closingDone = () => (goat.exit.mock.lastCall as unknown as unknown[])[2] as () => void;

beforeEach(() => {
  sessionStorage.clear();
  goat.reduce = false;
  goat.enter.mockClear();
  goat.exit.mockReset().mockReturnValue(true);
  goat.abort.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("closing a coach card with ✕", () => {
  it("keeps the card while the closing move plays, records it closed and focuses the logo at once", async () => {
    renderApp();
    await userEvent.click(x());
    expect(goat.exit).toHaveBeenCalledOnce();
    expect(card()).not.toBeNull();
    expect(isClosed("u1", "dashboard")).toBe(true);
    expect(document.activeElement).toBe(logo());
    act(() => closingDone()());
    expect(card()).toBeNull();
  });

  it("closes at once on a second ✕", async () => {
    renderApp();
    await userEvent.click(x());
    await userEvent.click(x());
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(logo());
    expect(goat.exit).toHaveBeenCalledOnce();
    expect(goat.abort).toHaveBeenCalled();
  });

  it("closes at once from the logo, and ignores the move's end afterwards", async () => {
    renderApp();
    await userEvent.click(x());
    const done = closingDone();
    await userEvent.click(logo());
    expect(card()).toBeNull();
    expect(goat.abort).toHaveBeenCalled();
    // The logo opens it again; the old closing move ending doesn't close it.
    await userEvent.click(logo());
    expect(card()).not.toBeNull();
    act(() => done());
    expect(card()).not.toBeNull();
  });

  it("stops the goat when the screen changes mid-close, and the card stays closed", async () => {
    renderApp();
    await userEvent.click(x());
    goat.abort.mockClear();
    await userEvent.click(screen.getByRole("link", { name: "to about" }));
    expect(goat.abort).toHaveBeenCalled();
    expect(isClosed("u1", "dashboard")).toBe(true);
    await userEvent.click(screen.getByRole("link", { name: "to dashboard" }));
    expect(card()).toBeNull();
  });

  it("closes at once under reduced motion, with no closing move", async () => {
    goat.reduce = true;
    renderApp();
    await userEvent.click(x());
    expect(card()).toBeNull();
    expect(goat.exit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(logo());
  });

  it("plays no closing move when the logo closes the card", async () => {
    renderApp();
    expect(card()).not.toBeNull();
    await userEvent.click(logo());
    expect(card()).toBeNull();
    expect(goat.exit).not.toHaveBeenCalled();
  });

  it("plays the opening move each time the card opens", async () => {
    renderApp();
    expect(goat.enter).toHaveBeenCalledTimes(1);
    await userEvent.click(logo());
    await userEvent.click(logo());
    expect(goat.enter).toHaveBeenCalledTimes(2);
  });
});
