// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, fireEvent } from "@testing-library/react";

import type { ProfileLoadState, UserProfile } from "../../types/profile";

const ctx = vi.hoisted(() => ({
  isAnyOverlayOpen: false as boolean,
  loadState: {
    status: "loaded",
    profile: {
      version: 1,
      fullName: "Test Athlete",
      email: "t@e.com",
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

vi.mock("../../contexts/OverlayContext", () => ({
  useIsAnyOverlayOpen: () => ctx.isAnyOverlayOpen,
}));

// The coach-card context: no card registered unless a test sets one.
const coach = vi.hoisted(() => ({
  registered: null as { cardKey: string; screen: "dashboard"; domId: string } | null,
}));

vi.mock("../../onboarding/CoachMarkContext", async () => {
  const actual = await vi.importActual<typeof import("../../onboarding/CoachMarkContext")>(
    "../../onboarding/CoachMarkContext",
  );
  return {
    ...actual,
    useCoachMark: () => ({
      registered: coach.registered,
      openKey: null,
      firstVisit: false,
      register: () => {},
      unregister: () => {},
      isTourOpen: false,
      startTour: () => false,
      activateFromLogo: () => {},
      close: () => {},
      logoButtonRef: { current: null },
    }),
  };
});

vi.mock("../../contexts/UserContext", () => ({
  useUser: () => ({ loadState: ctx.loadState }),
}));

// The goat's own behavior is tested in MessageGoat.test.tsx; here only what the header tells it.
const goatProps = vi.hoisted(() => ({ last: null as { active: boolean; holding: boolean } | null }));
vi.mock("./MessageGoat", () => ({
  MessageGoat: (props: { active: boolean; holding: boolean }) => {
    goatProps.last = props;
    return null;
  },
}));

import type { HeaderMessageState } from "../../headerMessage/useHeaderMessage";

const header = vi.hoisted(() => ({
  state: {
    message: null,
    summary: null,
    cardOpen: false,
    openCard: () => {},
    closeCard: () => {},
  } as HeaderMessageState,
}));

vi.mock("../../headerMessage/useHeaderMessage", () => ({
  useHeaderMessage: () => header.state,
}));

const SUMMARY_STATE = (patch: Partial<HeaderMessageState> = {}): HeaderMessageState => ({
  message: { kind: "summary", ball: "tennis" },
  summary: { weekStart: "2026-12-06", lines: ["One.", "Two.", "Three."] },
  cardOpen: false,
  openCard: vi.fn(),
  closeCard: vi.fn(),
  ...patch,
});

import {
  DashboardHeaderSlide,
  WORDMARK_HOLD_MS,
  MOTIVATION_HOLD_MS,
  EXIT_RESET_MS,
} from "./DashboardHeaderSlide";

// matchMedia mock with an addEventListener / removeEventListener spy so the
// tests can assert subscribe / unsubscribe + drive the change event.
function makeMatchMedia(initialMatches: boolean) {
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  const mql = {
    matches: initialMatches,
    media: "(prefers-reduced-motion: reduce)",
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn((_type: string, cb: EventListener) => {
      listeners.add(cb as (e: MediaQueryListEvent) => void);
    }),
    removeEventListener: vi.fn((_type: string, cb: EventListener) => {
      listeners.delete(cb as (e: MediaQueryListEvent) => void);
    }),
    dispatchEvent: vi.fn(),
    _listeners: listeners,
    _setMatches(m: boolean) {
      mql.matches = m;
      listeners.forEach((cb) =>
        cb({ matches: m } as unknown as MediaQueryListEvent),
      );
    },
  };
  return mql;
}

describe("DashboardHeaderSlide", () => {
  let mql: ReturnType<typeof makeMatchMedia>;

  beforeEach(() => {
    header.state = { message: null, summary: null, cardOpen: false, openCard: vi.fn(), closeCard: vi.fn() };
    vi.clearAllMocks();
    ctx.isAnyOverlayOpen = false;
    coach.registered = null;
    mql = makeMatchMedia(false);
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: vi.fn(() => mql),
    });
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses asymmetric hold timings (WORDMARK_HOLD_MS, MOTIVATION_HOLD_MS)", () => {
    expect(WORDMARK_HOLD_MS).toBe(6750);
    expect(MOTIVATION_HOLD_MS).toBe(9000);
    expect(WORDMARK_HOLD_MS).not.toBe(MOTIVATION_HOLD_MS);
  });

  it("advances on the wordmark hold then the motivation hold", async () => {
    const { container } = render(<DashboardHeaderSlide />);
    // Wordmark slide is initially active.
    const slideItems = container.querySelectorAll(`[class*='headerSlideItem']`);
    expect(slideItems.length).toBe(2);
    expect(slideItems[0].className).toMatch(/active/);
    expect(slideItems[1].className).not.toMatch(/active/);

    await act(async () => {
      vi.advanceTimersByTime(WORDMARK_HOLD_MS + 10);
    });
    const after1 = container.querySelectorAll(`[class*='headerSlideItem']`);
    expect(after1[1].className).toMatch(/active/);

    await act(async () => {
      vi.advanceTimersByTime(MOTIVATION_HOLD_MS + 10);
    });
    const after2 = container.querySelectorAll(`[class*='headerSlideItem']`);
    expect(after2[0].className).toMatch(/active/);
  });

  it("clears the exit class after EXIT_RESET_MS so a slide re-enters from the right", async () => {
    // Regression guard: the reset timeout was previously scheduled by
    // advance() but cancelled by the slide-scheduling effect's cleanup
    // (which re-runs on every `slide` change). exitingSlide never
    // cleared, so the just-exited slide stayed pinned at its exitLeft
    // (off-screen LEFT) position and every entrance after the first
    // animated in from the left instead of the right.
    const { container } = render(<DashboardHeaderSlide />);
    const items = () =>
      container.querySelectorAll(`[class*='headerSlideItem']`);

    // Advance past the wordmark hold: slide 0 exits, slide 1 activates.
    await act(async () => {
      vi.advanceTimersByTime(WORDMARK_HOLD_MS + 10);
    });
    // Slide 0 is mid-exit -- it carries the exitLeft class.
    expect(items()[0].className).toMatch(/exitLeft/);
    expect(items()[1].className).toMatch(/active/);

    // After EXIT_RESET_MS the exit class must be gone: slide 0 is back
    // in its default (off-screen RIGHT) state -- neither exitLeft nor
    // active -- so its next entrance sweeps in from the right.
    await act(async () => {
      vi.advanceTimersByTime(EXIT_RESET_MS + 10);
    });
    expect(items()[0].className).not.toMatch(/exitLeft/);
    expect(items()[0].className).not.toMatch(/active/);
    expect(items()[1].className).toMatch(/active/);
  });

  it("does NOT advance when any overlay is open (carousel paused)", async () => {
    ctx.isAnyOverlayOpen = true;
    const { container } = render(<DashboardHeaderSlide />);
    const slideItems = container.querySelectorAll(`[class*='headerSlideItem']`);
    expect(slideItems[0].className).toMatch(/active/);
    await act(async () => {
      vi.advanceTimersByTime(WORDMARK_HOLD_MS + MOTIVATION_HOLD_MS + 1000);
    });
    const after = container.querySelectorAll(`[class*='headerSlideItem']`);
    // Still on slide 0.
    expect(after[0].className).toMatch(/active/);
  });

  it("does NOT advance when prefers-reduced-motion: reduce", async () => {
    mql._setMatches(true);
    const { container } = render(<DashboardHeaderSlide />);
    await act(async () => {
      vi.advanceTimersByTime(WORDMARK_HOLD_MS + 1000);
    });
    const after = container.querySelectorAll(`[class*='headerSlideItem']`);
    expect(after[0].className).toMatch(/active/);
  });

  it("inactive-slide wordmark has tabIndex=-1 to avoid focusable inside aria-hidden", async () => {
    const { container } = render(<DashboardHeaderSlide />);
    const wordmark = container.querySelector("button[class*='wordmark']");
    expect(wordmark).not.toBeNull();
    // Initially active (slide 0): tabIndex 0.
    expect((wordmark as HTMLElement).tabIndex).toBe(0);

    await act(async () => {
      vi.advanceTimersByTime(WORDMARK_HOLD_MS + 10);
    });
    // Now inactive (slide 1 active): tabIndex -1.
    expect((wordmark as HTMLElement).tabIndex).toBe(-1);
  });

  it("subscribes to matchMedia 'change' and unsubscribes on unmount", () => {
    const { unmount } = render(<DashboardHeaderSlide />);
    expect(mql.addEventListener).toHaveBeenCalledWith(
      "change",
      expect.any(Function),
    );
    expect(mql._listeners.size).toBeGreaterThan(0);
    unmount();
    expect(mql.removeEventListener).toHaveBeenCalledWith(
      "change",
      expect.any(Function),
    );
    expect(mql._listeners.size).toBe(0);
  });

  describe("weekly summary", () => {
    it("makes the summary slide a button that opens the card", () => {
      header.state = SUMMARY_STATE();
      const { container } = render(<DashboardHeaderSlide />);
      const button = container.querySelector<HTMLButtonElement>("button[aria-controls]");
      expect(button?.textContent).toContain("your week in review is ready");
      expect(button?.getAttribute("aria-expanded")).toBe("false");
      fireEvent.click(button!);
      expect(header.state.openCard).toHaveBeenCalledOnce();
    });

    it("keeps the welcome slide as plain text", () => {
      header.state = { ...header.state, message: { kind: "welcome" } };
      const { container } = render(<DashboardHeaderSlide />);
      expect(container.querySelector("button[aria-controls]")).toBeNull();
      expect(container.textContent).toContain("Time to log some data.");
    });

    it("shows the card while it is open, and holds on the summary slide", async () => {
      header.state = SUMMARY_STATE({ cardOpen: true });
      const { container, getByRole } = render(<DashboardHeaderSlide />);
      const items = () => container.querySelectorAll(`[class*='headerSlideItem']`);
      expect(items()[1].className).toMatch(/active/);
      expect(getByRole("region", { name: "Your week in review" })).toBeTruthy();
      await act(async () => {
        vi.advanceTimersByTime(WORDMARK_HOLD_MS + MOTIVATION_HOLD_MS * 2);
      });
      expect(items()[1].className).toMatch(/active/);
    });

    it("tells the goat its slide is up, and to hold still while the card is open", async () => {
      header.state = SUMMARY_STATE();
      const { rerender } = render(<DashboardHeaderSlide />);
      expect(goatProps.last).toMatchObject({ active: false, holding: false });
      await act(async () => {
        vi.advanceTimersByTime(WORDMARK_HOLD_MS + 10);
      });
      expect(goatProps.last).toMatchObject({ active: true, holding: false });
      header.state = SUMMARY_STATE({ cardOpen: true });
      rerender(<DashboardHeaderSlide />);
      expect(goatProps.last).toMatchObject({ active: true, holding: true });
    });

    it("keeps the goat going until its slide has fully left", async () => {
      header.state = SUMMARY_STATE();
      render(<DashboardHeaderSlide />);
      await act(async () => {
        vi.advanceTimersByTime(WORDMARK_HOLD_MS + 10);
      });
      await act(async () => {
        vi.advanceTimersByTime(MOTIVATION_HOLD_MS + 10);
      });
      expect(goatProps.last).toMatchObject({ active: true });
      await act(async () => {
        vi.advanceTimersByTime(EXIT_RESET_MS + 10);
      });
      expect(goatProps.last).toMatchObject({ active: false });
    });

    it("hides the card while it is closed", () => {
      header.state = SUMMARY_STATE();
      const { queryByRole } = render(<DashboardHeaderSlide />);
      expect(queryByRole("region", { name: "Your week in review" })).toBeNull();
    });

    it("closes the card from its close button", () => {
      header.state = SUMMARY_STATE({ cardOpen: true });
      const { getByRole } = render(<DashboardHeaderSlide />);
      fireEvent.click(getByRole("button", { name: "Close week in review" }));
      expect(header.state.closeCard).toHaveBeenCalledOnce();
    });
  });

  describe("weekly summary focus and rotation", () => {
    it("resumes rotating once the card closes", async () => {
      header.state = SUMMARY_STATE({ cardOpen: true });
      const { container, rerender } = render(<DashboardHeaderSlide />);
      const items = () => container.querySelectorAll(`[class*='headerSlideItem']`);
      expect(items()[1].className).toMatch(/active/);
      header.state = { ...header.state, cardOpen: false };
      rerender(<DashboardHeaderSlide />);
      await act(async () => {
        vi.advanceTimersByTime(MOTIVATION_HOLD_MS + 10);
      });
      expect(items()[0].className).toMatch(/active/);
    });

    it("moves focus to the card's heading on open and back to the summary on close", () => {
      header.state = SUMMARY_STATE({
        openCard: vi.fn(() => {
          header.state = { ...header.state, cardOpen: true };
        }),
        closeCard: vi.fn(() => {
          header.state = { ...header.state, cardOpen: false };
        }),
      });
      const { container, getByRole, rerender } = render(<DashboardHeaderSlide />);
      const summaryButton = container.querySelector<HTMLButtonElement>("button[aria-controls]")!;

      fireEvent.click(summaryButton);
      rerender(<DashboardHeaderSlide />);
      expect(document.activeElement).toBe(getByRole("heading", { name: "Your week in review" }));

      fireEvent.click(getByRole("button", { name: "Close week in review" }));
      rerender(<DashboardHeaderSlide />);
      expect(document.activeElement).toBe(summaryButton);
    });

    it("makes the summary button focusable only while its slide is active", async () => {
      header.state = SUMMARY_STATE();
      const { container } = render(<DashboardHeaderSlide />);
      const summaryButton = container.querySelector<HTMLButtonElement>("button[aria-controls]")!;
      expect(summaryButton.tabIndex).toBe(-1);
      await act(async () => {
        vi.advanceTimersByTime(WORDMARK_HOLD_MS + 10);
      });
      expect(summaryButton.tabIndex).toBe(0);
    });
  });

  describe("logo", () => {
    it("is a plain image when the Dashboard has no coach card", () => {
      const { container } = render(<DashboardHeaderSlide />);
      expect(container.querySelector('img[alt="DataGOAT logo"]')).not.toBeNull();
      expect(
        container.querySelector('button[aria-label="Tips for this screen"]'),
      ).toBeNull();
    });

    it("is the coach-card button when the Dashboard has a card, and the wordmark is still a button", () => {
      coach.registered = { cardKey: "dashboard", screen: "dashboard", domId: "coach-card-dashboard" };
      const { container } = render(<DashboardHeaderSlide />);
      const logo = container.querySelector('button[aria-label="Tips for this screen"]');
      expect(logo).not.toBeNull();
      expect(logo?.getAttribute("aria-expanded")).toBe("false");
      expect(container.querySelector('img[alt="DataGOAT logo"]')).toBeNull();
      expect(
        container.querySelector('button[aria-label="DataGOAT - tap to advance dashboard message"]'),
      ).not.toBeNull();
    });
  });
});
