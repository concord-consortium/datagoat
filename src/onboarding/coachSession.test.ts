// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileLoadState, UserProfile } from "../types/profile";
import {
  clearClosed,
  clearPausedTour,
  coachCardKey,
  decideFirstVisit,
  getPausedTour,
  isClosed,
  isFirstVisitProfile,
  markClosed,
  markTourPaused,
} from "./coachSession";

function loaded(partial: Partial<UserProfile>): Extract<ProfileLoadState, { status: "loaded" }> {
  return {
    status: "loaded",
    profile: { profileComplete: true, trackingSetupComplete: true, ...partial } as UserProfile,
  };
}

const LOADING: ProfileLoadState = { status: "loading" };
const MISSING: ProfileLoadState = { status: "missing" };
const ERROR: ProfileLoadState = { status: "error", error: new Error("x"), kind: "subscription" };

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isFirstVisitProfile", () => {
  it("is a first visit when there is no profile yet", () => {
    expect(isFirstVisitProfile({ status: "missing" })).toBe(true);
  });

  it("is a first visit when the profile is incomplete", () => {
    expect(isFirstVisitProfile(loaded({ profileComplete: false }))).toBe(true);
  });

  it("is a first visit when tracking setup is incomplete", () => {
    expect(isFirstVisitProfile(loaded({ trackingSetupComplete: false }))).toBe(true);
  });

  it("is not a first visit when onboarding is complete", () => {
    expect(isFirstVisitProfile(loaded({}))).toBe(false);
  });
});

describe("decideFirstVisit", () => {
  it("stays undecided and stores nothing while loading or after an error", () => {
    expect(decideFirstVisit("u1", LOADING)).toBeUndefined();
    expect(decideFirstVisit("u1", ERROR)).toBeUndefined();
    expect(sessionStorage.length).toBe(0);
  });

  it("decides a first visit on an incomplete profile that loads after an error", () => {
    expect(decideFirstVisit("u1", ERROR)).toBeUndefined();
    expect(decideFirstVisit("u1", loaded({ trackingSetupComplete: false }))).toBe(true);
  });

  it("waits for the server, not the local copy", () => {
    // The local copy is out of date: onboarding was finished on another device.
    expect(
      decideFirstVisit("u1", { ...loaded({ profileComplete: false }), fromCache: true }),
    ).toBeUndefined();
    expect(decideFirstVisit("u1", { status: "missing", fromCache: true })).toBeUndefined();
    expect(sessionStorage.length).toBe(0);
    expect(decideFirstVisit("u1", { ...loaded({}), fromCache: false })).toBe(false);
  });

  it("decides on a missing profile", () => {
    expect(decideFirstVisit("u1", MISSING)).toBe(true);
  });

  it("keeps the decision once made, even after onboarding completes", () => {
    expect(decideFirstVisit("u1", loaded({ profileComplete: false }))).toBe(true);
    expect(decideFirstVisit("u1", loaded({}))).toBe(true);
    expect(decideFirstVisit("u1", LOADING)).toBe(true);
  });

  it("keeps a returning decision too", () => {
    expect(decideFirstVisit("u1", loaded({}))).toBe(false);
    expect(decideFirstVisit("u1", MISSING)).toBe(false);
  });

  it("decides separately for each uid", () => {
    expect(decideFirstVisit("u1", MISSING)).toBe(true);
    expect(decideFirstVisit("u2", loaded({}))).toBe(false);
    expect(decideFirstVisit("u1", loaded({}))).toBe(true);
  });
});

describe("closed records", () => {
  it("records, reads and clears a closed card", () => {
    expect(isClosed("u1", "dashboard")).toBe(false);
    markClosed("u1", "dashboard");
    expect(isClosed("u1", "dashboard")).toBe(true);
    clearClosed("u1", "dashboard");
    expect(isClosed("u1", "dashboard")).toBe(false);
  });

  it("keeps separate records for each uid", () => {
    markClosed("u1", "dashboard");
    expect(isClosed("u2", "dashboard")).toBe(false);
  });

  it("keeps Metric Info records per metric", () => {
    const hydration = coachCardKey("metricInfo", "hydration");
    const sleep = coachCardKey("metricInfo", "sleepTime");
    expect(hydration).toBe("metricInfo:hydration");
    markClosed("u1", hydration);
    expect(isClosed("u1", hydration)).toBe(true);
    expect(isClosed("u1", sleep)).toBe(false);
  });

  it("treats an unreadable stored value as no records", () => {
    sessionStorage.setItem("datagoat:coach:u1:closed", "not json");
    expect(isClosed("u1", "dashboard")).toBe(false);
    markClosed("u1", "dashboard");
    expect(isClosed("u1", "dashboard")).toBe(true);
  });
});

describe("paused tours", () => {
  it("records, reads and clears a paused step by its target id", () => {
    expect(getPausedTour("u1", "dashboard")).toBeNull();
    markTourPaused("u1", "dashboard", "dash-chart");
    expect(getPausedTour("u1", "dashboard")).toBe("dash-chart");
    markTourPaused("u1", "dashboard", "dash-range");
    expect(getPausedTour("u1", "dashboard")).toBe("dash-range");
    clearPausedTour("u1", "dashboard");
    expect(getPausedTour("u1", "dashboard")).toBeNull();
  });

  it("keeps separate records for each uid and each card", () => {
    const hydration = coachCardKey("metricInfo", "hydration");
    const sleep = coachCardKey("metricInfo", "sleep");
    markTourPaused("u1", hydration, "info-chart");
    expect(getPausedTour("u1", sleep)).toBeNull();
    expect(getPausedTour("u2", hydration)).toBeNull();
    markTourPaused("u1", sleep, "info-range");
    clearPausedTour("u1", hydration);
    expect(getPausedTour("u1", sleep)).toBe("info-range");
  });

  it("treats an unreadable stored value as no records", () => {
    sessionStorage.setItem("datagoat:coach:u1:pausedTours", "[1,2]");
    expect(getPausedTour("u1", "dashboard")).toBeNull();
    sessionStorage.setItem("datagoat:coach:u1:pausedTours", "not json");
    expect(getPausedTour("u1", "dashboard")).toBeNull();
    markTourPaused("u1", "dashboard", "dash-chart");
    expect(getPausedTour("u1", "dashboard")).toBe("dash-chart");
  });
});

describe("when sessionStorage throws", () => {
  function breakStorage() {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
  }

  it("keeps the first-visit decision in memory", () => {
    breakStorage();
    expect(decideFirstVisit("mem1", MISSING)).toBe(true);
    expect(decideFirstVisit("mem1", loaded({}))).toBe(true);
  });

  it("keeps closed records in memory", () => {
    breakStorage();
    markClosed("mem2", "dashboard");
    expect(isClosed("mem2", "dashboard")).toBe(true);
    clearClosed("mem2", "dashboard");
    expect(isClosed("mem2", "dashboard")).toBe(false);
  });

  it("keeps paused tours in memory", () => {
    breakStorage();
    markTourPaused("mem5", "dashboard", "dash-chart");
    expect(getPausedTour("mem5", "dashboard")).toBe("dash-chart");
    clearPausedTour("mem5", "dashboard");
    expect(getPausedTour("mem5", "dashboard")).toBeNull();
  });

  it("keeps a value in memory when only writing fails", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    markClosed("mem3", "log");
    expect(isClosed("mem3", "log")).toBe(true);
  });

  it("reads sessionStorage again once a later write succeeds", () => {
    // Only the first write fails, so "log" goes to memory.
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("quota");
    });
    markClosed("mem4", "log");
    // This write succeeds. It must clear the memory copy, or reads keep
    // returning the older value without "dashboard".
    markClosed("mem4", "dashboard");
    expect(isClosed("mem4", "log")).toBe(true);
    expect(isClosed("mem4", "dashboard")).toBe(true);
  });
});
