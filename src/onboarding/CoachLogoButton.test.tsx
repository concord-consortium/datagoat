// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ProfileLoadState, UserProfile } from "../types/profile";

const ctx = vi.hoisted(() => ({
  loadState: { status: "loaded" } as ProfileLoadState,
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

function renderHeader(withCard: boolean) {
  return render(
    <CoachMarkProvider>
      <AppHeader />
      {withCard && <CoachCard screen="dashboard" />}
    </CoachMarkProvider>,
  );
}

const logo = () => screen.getByRole("button", { name: "Show tips for this screen" });

beforeEach(() => {
  sessionStorage.clear();
  // A returning athlete, so the card starts closed.
  ctx.loadState = {
    status: "loaded",
    profile: { profileComplete: true, trackingSetupComplete: true } as UserProfile,
  };
});

describe("CoachLogoButton", () => {
  it("appears only when the screen has a card", () => {
    const { unmount } = renderHeader(false);
    expect(screen.queryByRole("button")).toBeNull();
    unmount();
    renderHeader(true);
    expect(logo()).toBeTruthy();
  });

  it("is a plain button with the tips label and skip-link exclusion", () => {
    renderHeader(true);
    expect(logo().getAttribute("type")).toBe("button");
    expect(logo().hasAttribute("data-skip-link-exclude")).toBe(true);
  });

  it("toggles the card and follows it with aria-expanded and aria-controls", async () => {
    renderHeader(true);
    expect(logo().getAttribute("aria-expanded")).toBe("false");
    expect(logo().hasAttribute("aria-controls")).toBe(false);

    await userEvent.click(logo());
    expect(screen.getByRole("region", { name: "Your Dashboard" })).toBeTruthy();
    expect(logo().getAttribute("aria-expanded")).toBe("true");
    expect(logo().getAttribute("aria-controls")).toBe("coach-card-dashboard");

    await userEvent.click(logo());
    expect(screen.queryByRole("region", { name: "Your Dashboard" })).toBeNull();
    expect(logo().getAttribute("aria-expanded")).toBe("false");
  });

  it("hides the badge and the logo image from assistive tech", () => {
    renderHeader(true);
    const badge = logo().querySelector("span");
    expect(badge?.getAttribute("aria-hidden")).toBe("true");
    expect(logo().querySelector("img")?.getAttribute("alt")).toBe("");
  });
});
