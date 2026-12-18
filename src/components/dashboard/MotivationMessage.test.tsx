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

// Each icon renders as an svg naming its file, so the test pins which icon goes with which message.
const iconMock = vi.hoisted(() => (name: string) => async () => {
  const { createElement } = await import("react");
  return { default: () => createElement("svg", { "data-icon": name }) };
});
vi.mock("@/icons/motivation-streak.svg?react", iconMock("streak"));
vi.mock("@/icons/motivation-pb.svg?react", iconMock("pb"));
vi.mock("@/icons/motivation-comeback.svg?react", iconMock("comeback"));
vi.mock("@/icons/motivation-pb-clock.svg?react", iconMock("pb-clock"));
vi.mock("@/icons/motivation-trophy.svg?react", iconMock("trophy"));
vi.mock("@/icons/motivation-scoreboard.svg?react", iconMock("scoreboard"));

vi.mock("./MessageGoat", async () => {
  const { createElement } = await import("react");
  return { MessageGoat: () => createElement("span", { "data-message-goat": "" }) };
});

import type { HeaderMessage } from "../../headerMessage/headerMessage";
import { MotivationMessage } from "./MotivationMessage";
import css from "./DashboardHeaderSlide.module.css";

const withProfile = (patch: Partial<UserProfile>) => {
  ctx.loadState = {
    ...ctx.loadState,
    profile: { ...(ctx.loadState as { profile: UserProfile }).profile, ...patch },
  } as ProfileLoadState;
};

describe("MotivationMessage", () => {
  it("shows the welcome, with an empty icon box, for the welcome message", () => {
    withProfile({ nickname: "", fullName: "Casey River" });
    const { container } = render(<MotivationMessage active={false} holding={false} message={{ kind: "welcome" }} />);
    expect(container.textContent).toBe("Welcome Casey! Time to log some data.");
    const icon = container.querySelector(`.${css.streakIcon}`);
    expect(icon).not.toBeNull();
    expect(icon?.querySelector("svg")).toBeNull();
  });

  it("puts the goat at the end of the row", () => {
    const { container } = render(<MotivationMessage active={false} holding={false} message={{ kind: "pb" }} />);
    const row = container.querySelector(`.${css.streakInner}`);
    expect(row?.lastElementChild?.hasAttribute("data-message-goat")).toBe(true);
  });

  it("shows the welcome while no message has been chosen", () => {
    withProfile({ nickname: "", fullName: "Casey River" });
    const { container } = render(<MotivationMessage active={false} holding={false} message={null} />);
    expect(container.textContent).toBe("Welcome Casey! Time to log some data.");
  });

  it("shows the summary prompt with its ball", () => {
    withProfile({ nickname: "", fullName: "Casey River" });
    const { container } = render(<MotivationMessage active={false} holding={false} message={{ kind: "summary", ball: "basketball" }} />);
    expect(container.textContent).toBe("Casey, your week in review is ready.");
    expect(container.querySelector("svg")?.getAttribute("data-ball")).toBe("basketball");
  });

  it("uses the nickname, then the first name, then (name)", () => {
    withProfile({ nickname: "Slick", fullName: "Jordan Patel" });
    expect(render(<MotivationMessage active={false} holding={false} message={{ kind: "welcome" }} />).container.textContent).toContain("Slick");

    withProfile({ nickname: "", fullName: "Jordan Patel" });
    const first = render(<MotivationMessage active={false} holding={false} message={{ kind: "welcome" }} />).container.textContent;
    expect(first).toContain("Jordan");
    expect(first).not.toContain("Patel");

    withProfile({ nickname: "", fullName: "" });
    expect(render(<MotivationMessage active={false} holding={false} message={{ kind: "welcome" }} />).container.textContent).toContain("(name)");
  });

  it("shows each data message with its icon", () => {
    withProfile({ nickname: "Slick", fullName: "Jordan Patel" });
    const cases: Array<[HeaderMessage, string, string]> = [
      [{ kind: "comeback" }, "Welcome back! Every step counts, Slick.", "comeback"],
      [{ kind: "pb" }, "New personal best! Keep pushing, Slick!", "pb"],
      [{ kind: "timePb" }, "Slick, that’s a personal best! Keep it up.", "pb-clock"],
      [{ kind: "bigWin" }, "Big win - your effort showed out there.", "trophy"],
      [{ kind: "scoreboard" }, "On the scoreboard this week. Nice job.", "scoreboard"],
      [{ kind: "streak", days: 4 }, "You’re on a 4-day streak. Keep going!", "streak"],
    ];
    for (const [message, text, icon] of cases) {
      const { container, unmount } = render(<MotivationMessage active={false} holding={false} message={message} />);
      expect(container.textContent).toBe(text);
      expect(container.querySelector("svg")?.getAttribute("data-icon")).toBe(icon);
      unmount();
    }
  });
});
