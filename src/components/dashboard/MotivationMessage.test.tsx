// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";

import type { ProfileLoadState, UserProfile } from "../../types/profile";

const ctx = vi.hoisted(() => ({
  loadState: {
    status: "loaded",
    profile: {
      version: 1,
      fullName: "Casey River",
      email: "c@e.com",
      nickname: "",
      age: 18,
      heightFt: 5,
      heightIn: 9,
      weight: 150,
      gender: "male" as const,
      athleteType: "endurance" as const,
      competitionTerm: "game",
      trackedHealthMetrics: [],
      trackedCompetitionMetrics: [],
      profileComplete: true,
      trackingSetupComplete: true,
    } as UserProfile,
  } as ProfileLoadState,
}));

vi.mock("../../contexts/UserContext", () => ({
  useUser: () => ({ loadState: ctx.loadState }),
}));

import type { HeaderMessage } from "../../headerMessage/headerMessage";
import { MotivationMessage } from "./MotivationMessage";

const withProfile = (patch: Partial<UserProfile>) => {
  ctx.loadState = {
    ...ctx.loadState,
    profile: { ...(ctx.loadState as { profile: UserProfile }).profile, ...patch },
  } as ProfileLoadState;
};

describe("MotivationMessage", () => {
  it("shows the welcome, with no icon, for the welcome message", () => {
    withProfile({ nickname: "", fullName: "Casey River" });
    const { container } = render(<MotivationMessage message={{ kind: "welcome" }} />);
    expect(container.textContent).toBe("Welcome Casey!Time to log some data.");
    expect(container.querySelector("svg")).toBeNull();
  });

  it("shows the welcome while no message has been chosen", () => {
    withProfile({ nickname: "", fullName: "Casey River" });
    const { container } = render(<MotivationMessage message={null} />);
    expect(container.textContent).toBe("Welcome Casey!Time to log some data.");
  });

  it("shows the summary prompt with its ball", () => {
    withProfile({ nickname: "", fullName: "Casey River" });
    const { container } = render(<MotivationMessage message={{ kind: "summary", ball: "basketball" }} />);
    expect(container.textContent).toBe("Your week in review is ready,Casey. Tap to see it.");
    expect(container.querySelector("svg")?.getAttribute("data-ball")).toBe("basketball");
  });

  it("uses the nickname, then the first name, then (name)", () => {
    withProfile({ nickname: "Slick", fullName: "Jordan Patel" });
    expect(render(<MotivationMessage message={{ kind: "welcome" }} />).container.textContent).toContain("Slick");

    withProfile({ nickname: "", fullName: "Jordan Patel" });
    const first = render(<MotivationMessage message={{ kind: "welcome" }} />).container.textContent;
    expect(first).toContain("Jordan");
    expect(first).not.toContain("Patel");

    withProfile({ nickname: "", fullName: "" });
    expect(render(<MotivationMessage message={{ kind: "welcome" }} />).container.textContent).toContain("(name)");
  });

  it("shows each data message with its icon", () => {
    withProfile({ nickname: "Slick", fullName: "Jordan Patel" });
    const cases: Array<[HeaderMessage, string]> = [
      [{ kind: "comeback" }, "Welcome back! Every step counts, Slick."],
      [{ kind: "pb" }, "New personal best! Keep pushing, Slick!"],
      [{ kind: "timePb" }, "Slick, that’s a personal best! Keep it up."],
      [{ kind: "bigWin" }, "Big win - your effort showed out there."],
      [{ kind: "scoreboard" }, "On the scoreboard this week. Nice job."],
      [{ kind: "streak", days: 4 }, "You’re on a 4-day streak. Keep going!"],
    ];
    for (const [message, text] of cases) {
      const { container, unmount } = render(<MotivationMessage message={message} />);
      expect(container.textContent).toBe(text);
      expect(container.querySelector("svg")).not.toBeNull();
      unmount();
    }
  });
});
