// @vitest-environment jsdom
import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from "vitest";
import { renderHook, act, waitFor, render, screen, fireEvent } from "@testing-library/react";
import {
  createElement,
  StrictMode,
  useState,
  type ReactNode,
} from "react";
import {
  DeleteFieldSentinel,
  authMockFactory,
  firestoreMockFactory,
  latestSub,
  resetFirestoreState,
  type FirestoreMockState,
  type MockSnapshotDoc,
  type MockSubscriptionHandle,
} from "../test/firestoreMocks";

const state = vi.hoisted<FirestoreMockState>(() => ({
  setDoc: vi.fn(async () => undefined),
  healthSubs: [],
  competitionSubs: [],
  user: { current: null },
}));

vi.mock("firebase/firestore", () => firestoreMockFactory(state));
vi.mock("../firebase", () => ({ db: {} }));
vi.mock("./AuthContext", () => authMockFactory(state));
vi.mock("../utils/logError", () => ({ logError: vi.fn() }));

import { DataProvider, useData } from "./DataContext";
import { logError } from "../utils/logError";
import { emptyHealthEntry, type HealthEntry } from "../types/data";
import { DayNote } from "../components/logs/DayNote";

function wrapper({ children }: { children: ReactNode }) {
  // Wrap in StrictMode so the test suite catches latent
  // double-invocation bugs that production already exercises (the
  // app mounts under <StrictMode> in main.tsx).
  return createElement(
    StrictMode,
    null,
    createElement(DataProvider, null, children),
  );
}

function emit(
  sub: MockSubscriptionHandle | undefined,
  docs: MockSnapshotDoc[],
  metadata?: { hasPendingWrites: boolean },
) {
  if (!sub) throw new Error("no active subscription");
  act(() => {
    sub.emit(docs, metadata);
  });
}

const HEALTH_DATE = "2026-04-28";
const HEALTH_DATE_B = "2026-04-29";

const FULL_AVAILABILITY = {
  practiceHeld: false,
  gameHeld: false,
} as const;

beforeEach(() => {
  resetFirestoreState(state);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("DataContext bi-state transitions", () => {
  it("starts in 'loading' for both kinds when no user is signed in", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    expect(result.current.health.status).toBe("loading");
    expect(result.current.competition.status).toBe("loading");
  });

  it("transitions health loading -> loaded with empty entries", async () => {
    state.user.current = { uid: "u1" };
    const { result } = renderHook(() => useData(), { wrapper });
    expect(result.current.health.status).toBe("loading");
    emit(latestSub(state.healthSubs), []);
    await waitFor(() => {
      expect(result.current.health.status).toBe("loaded");
      if (result.current.health.status === "loaded") {
        expect(result.current.health.entries).toEqual([]);
      }
    });
  });

  it("transitions health loading -> loaded with migrated entries", async () => {
    state.user.current = { uid: "u1" };
    const { result } = renderHook(() => useData(), { wrapper });
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          hydration: 4,
          sleepTime: 8,
          sleepEfficiency: 85,
          protein: 1.5,
          leanMass: 60,
          availability: FULL_AVAILABILITY,
        },
      },
    ]);
    await waitFor(() => {
      expect(result.current.health.status).toBe("loaded");
      if (result.current.health.status === "loaded") {
        expect(result.current.health.entries.length).toBe(1);
        expect(result.current.health.entries[0].hydration).toBe(4);
      }
    });
  });

  it("health and competition load states are independent", async () => {
    state.user.current = { uid: "u1" };
    const { result } = renderHook(() => useData(), { wrapper });
    emit(latestSub(state.healthSubs), []);
    await waitFor(() => {
      expect(result.current.health.status).toBe("loaded");
    });
    expect(result.current.competition.status).toBe("loading");
    emit(latestSub(state.competitionSubs), []);
    await waitFor(() => {
      expect(result.current.competition.status).toBe("loaded");
    });
  });
});

// Helper: drive snapshot synchronously and assert state is loaded
// without relying on waitFor (waitFor uses real timers and deadlocks
// under vi.useFakeTimers).
function driveLoaded(
  result: { current: ReturnType<typeof useData> },
  uid: string,
) {
  emit(latestSub(state.healthSubs), []);
  emit(latestSub(state.competitionSubs), []);
  if (result.current.health.status !== "loaded") {
    throw new Error(`health not loaded after emit (uid=${uid})`);
  }
  if (result.current.competition.status !== "loaded") {
    throw new Error(`competition not loaded after emit (uid=${uid})`);
  }
}

describe("DataContext debounce accumulator (lifted from log components)", () => {
  beforeEach(() => {
    state.user.current = { uid: "u1" };
    vi.useFakeTimers();
  });

  it("single-field typing fires one setDoc after 500ms idle", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
    });
    expect(state.setDoc).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    expect(state.setDoc.mock.calls[0][1]).toMatchObject({
      hydration: 5,
      date: HEALTH_DATE,
      version: 1,
    });
  });

  it("writes a note still being typed, with other pending edits, when the page is hidden", () => {
    let data!: ReturnType<typeof useData>;
    function LogNote() {
      data = useData();
      return <DayNote entry={emptyHealthEntry(HEALTH_DATE)} save={(p) => data.setHealthEntry(HEALTH_DATE, p)} />;
    }
    render(<LogNote />, { wrapper });
    driveLoaded({ get current() { return data; } }, "u1");
    const note = screen.getByRole("textbox", { name: "Notes" });
    act(() => note.focus());
    fireEvent.change(note, { target: { value: "Draft" } });
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    // The metric edit leaves a render queued, so the note's save isn't
    // recorded at once unless DayNote forces it.
    act(() => {
      data.setHealthEntry(HEALTH_DATE, { hydration: 5 });
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    });
    visibility.mockRestore();
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    expect(state.setDoc.mock.calls[0][1]).toMatchObject({ hydration: 5, note: "Draft" });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
  });

  it("multi-field typing within 500ms fires one merged setDoc", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
    });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { sleepTime: 8 });
    });
    expect(state.setDoc).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    expect(state.setDoc.mock.calls[0][1]).toMatchObject({
      hydration: 5,
      sleepTime: 8,
    });
  });

  it("typing on date A then date B flushes both independently (per-date timers)", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE_B, { sleepTime: 8 });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(2);
    const calls = state.setDoc.mock.calls.map((c) => c[1]);
    expect(calls).toContainEqual(
      expect.objectContaining({ hydration: 5, date: HEALTH_DATE }),
    );
    expect(calls).toContainEqual(
      expect.objectContaining({ sleepTime: 8, date: HEALTH_DATE_B }),
    );
  });

  it("provider unmount flushes all pending dates with their captured uid", () => {
    state.user.current = { uid: "userA" };
    const { result, unmount } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "userA");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
      result.current.setHealthEntry(HEALTH_DATE_B, { hydration: 3 });
    });
    expect(state.setDoc).not.toHaveBeenCalled();
    unmount();
    expect(state.setDoc).toHaveBeenCalledTimes(2);
    for (const call of state.setDoc.mock.calls) {
      const ref = call[0] as { path: string };
      expect(ref.path).toContain("userA");
    }
  });

  it("4b sign-out: pending writes are dropped, not flushed", () => {
    state.user.current = { uid: "userA" };
    const { result, rerender } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "userA");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
    });
    state.user.current = null;
    rerender();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).not.toHaveBeenCalled();
    expect(result.current.health.status).toBe("loading");
  });

  it("4c captured-uid: timer-fired flush uses queued uid even after user mutation", () => {
    state.user.current = { uid: "userA" };
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "userA");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
    });
    // Mutate the user ref WITHOUT triggering a re-render. The
    // [user]-effect cleanup does NOT fire.
    state.user.current = { uid: "userB" };
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    const ref = state.setDoc.mock.calls[0][0] as { path: string };
    expect(ref.path).toContain("userA");
    expect(ref.path).not.toContain("userB");
  });

  it("4c captured-uid: unmount-flush uses queued uid even after user mutation", () => {
    state.user.current = { uid: "userA" };
    const { result, unmount } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "userA");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
    });
    state.user.current = { uid: "userB" };
    unmount();
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    const ref = state.setDoc.mock.calls[0][0] as { path: string };
    expect(ref.path).toContain("userA");
    expect(ref.path).not.toContain("userB");
  });

  it("rejects out-of-window, future, and malformed dates: no setDoc, no overlay, logError fires", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");
    vi.mocked(logError).mockClear();
    // 400 days ago is past the 365-day listener floor; the snapshot
    // would never round-trip the write so the optimistic entry would
    // be stuck forever.
    const farPast = new Date();
    farPast.setHours(0, 0, 0, 0);
    farPast.setDate(farPast.getDate() - 400);
    const farPastIso = `${farPast.getFullYear()}-${String(farPast.getMonth() + 1).padStart(2, "0")}-${String(farPast.getDate()).padStart(2, "0")}`;
    const future = new Date();
    future.setHours(0, 0, 0, 0);
    future.setDate(future.getDate() + 5);
    const futureIso = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, "0")}-${String(future.getDate()).padStart(2, "0")}`;
    act(() => {
      result.current.setHealthEntry(farPastIso, { hydration: 5 });
      result.current.setHealthEntry(futureIso, { hydration: 5 });
      result.current.setHealthEntry("not-a-date", { hydration: 5 });
      result.current.setCompetitionEntry(farPastIso, {
        metrics: { goals: 1 },
      });
      result.current.setCompetitionEntry(futureIso, {
        metrics: { goals: 1 },
      });
      result.current.setCompetitionEntry("2026-13-40", {
        metrics: { goals: 1 },
      });
    });
    if (result.current.health.status !== "loaded") {
      throw new Error("expected loaded");
    }
    if (result.current.competition.status !== "loaded") {
      throw new Error("expected loaded");
    }
    expect(result.current.health.entries).toEqual([]);
    expect(result.current.competition.entries).toEqual([]);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).not.toHaveBeenCalled();
    expect(vi.mocked(logError)).toHaveBeenCalledTimes(6);
  });

  it("4d no-user no-op: setHealthEntry / setCompetitionEntry are no-ops when signed out", () => {
    state.user.current = null;
    const { result } = renderHook(() => useData(), { wrapper });
    expect(() => {
      act(() => {
        result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
        result.current.setCompetitionEntry(HEALTH_DATE, {
          metrics: { goals: 3 },
        });
      });
    }).not.toThrow();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).not.toHaveBeenCalled();
    expect(result.current.health.status).toBe("loading");
    expect(result.current.competition.status).toBe("loading");
  });

  it("4e user A -> user B switch: pending discarded, no setDoc, fresh subscribe", () => {
    state.user.current = { uid: "userA" };
    const { result, rerender } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "userA");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
    });
    state.user.current = { uid: "userB" };
    rerender();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).not.toHaveBeenCalled();
    // health resets to loading until B's snapshot lands.
    expect(result.current.health.status).toBe("loading");
    emit(latestSub(state.healthSubs), [
      {
        path: `users/userB/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          hydration: 1,
          sleepTime: 0,
          sleepEfficiency: 0,
          protein: 0,
          leanMass: 0,
          availability: FULL_AVAILABILITY,
        },
      },
    ]);
    expect(result.current.health.status).toBe("loaded");
    if (result.current.health.status === "loaded") {
      expect(result.current.health.entries[0].hydration).toBe(1);
    }
  });

  it("omits version stamp when server snapshot is already at CURRENT", () => {
    // No-op stamp avoidance: when the server doc is already at our
    // CURRENT_*_VERSION, partial writes should not include `version`
    // in the setDoc payload (no behavior change, just less write-amp).
    const { result } = renderHook(() => useData(), { wrapper });
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1, // === CURRENT_HEALTH_ENTRY_VERSION
          date: HEALTH_DATE,
          hydration: 4,
          sleepTime: 8,
          sleepEfficiency: 85,
          protein: 1.5,
          leanMass: 60,
          availability: FULL_AVAILABILITY,
        },
      },
    ]);
    emit(latestSub(state.competitionSubs), []);
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 6 });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    const payload = state.setDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.hydration).toBe(6);
    expect(payload.date).toBe(HEALTH_DATE);
    expect("version" in payload).toBe(false);
  });

  it("stale client does not downgrade version when server is ahead of CURRENT", () => {
    // Regression for the cross-version coexistence hazard: a stale tab
    // running an older schema must not roll `version` backward on a
    // doc the newer tab just stamped at a higher version. The raw
    // server version is cached pre-migration so the downgrade guard
    // works even when the stale client cannot migrate (and therefore
    // cannot render) the doc.
    const { result } = renderHook(() => useData(), { wrapper });
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 5, // far ahead of this client's CURRENT
          date: HEALTH_DATE,
          hydration: 4,
        },
      },
    ]);
    emit(latestSub(state.competitionSubs), []);
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 6 });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    const payload = state.setDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.hydration).toBe(6);
    expect("version" in payload).toBe(false);
  });

  it("creation: partial availability write stores ONLY the provided sub-keys (no null-stamping) [DGT-53]", () => {
    // Under the new optional model, writing { availability: { practiceHeld: true } }
    // on a brand-new doc produces ONLY { practiceHeld: true } on disk -
    // no null-defaulting for the other sub-keys. The readers use typeof
    // checks so absent keys are correctly treated as "not answered."
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        availability: { practiceHeld: true },
      } as Parameters<typeof result.current.setHealthEntry>[1]);
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    const payload = state.setDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.availability).toEqual({ practiceHeld: true });
    expect(payload.version).toBe(1);
  });

  it("upgrade path: partial availability write is NOT expanded (existing sub-keys preserved)", () => {
    // The existing doc may already have non-null sub-key values that
    // merge:true would overwrite. Stamping defaults is safe only on
    // creation; an existing doc just gets the partial sub-keys.
    const { result } = renderHook(() => useData(), { wrapper });
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          // version below CURRENT triggers the upgrade-stamp path while
          // proving the doc exists on the server.
          version: 0,
          date: HEALTH_DATE,
          availability: {
            practiceHeld: true,
            practiceParticipation: true,
            gameHeld: false,
          },
        },
      },
    ]);
    emit(latestSub(state.competitionSubs), []);
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        availability: { practiceHeld: false },
      } as Parameters<typeof result.current.setHealthEntry>[1]);
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    const payload = state.setDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.availability).toEqual({ practiceHeld: false });
  });

  it("Strict-Mode mount->unmount->remount cycle does not emit empty setDoc", () => {
    const { unmount } = renderHook(() => useData(), { wrapper });
    unmount();
    renderHook(() => useData(), { wrapper });
    expect(state.setDoc).not.toHaveBeenCalled();
  });
});

describe("DataContext optimistic merge memo", () => {
  beforeEach(() => {
    state.user.current = { uid: "u1" };
    vi.useFakeTimers();
  });

  it("6 setHealthEntry exposes the partial synchronously before flush", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
    });
    if (result.current.health.status !== "loaded") {
      throw new Error("expected loaded");
    }
    const entry = result.current.health.entries.find(
      (e) => e.date === HEALTH_DATE,
    );
    expect(entry?.hydration).toBe(5);
    expect(state.setDoc).not.toHaveBeenCalled();
  });

  it("6b competition optimistic merge preserves established metrics", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    emit(latestSub(state.healthSubs), []);
    emit(latestSub(state.competitionSubs), [
      {
        path: `users/u1/competitionEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          metrics: { wins: 5, losses: 2, goals: 4 },
        },
      },
    ]);
    expect(result.current.competition.status).toBe("loaded");
    act(() => {
      result.current.setCompetitionEntry(HEALTH_DATE, {
        metrics: { goals: 7 },
      });
    });
    if (result.current.competition.status !== "loaded") {
      throw new Error("expected loaded");
    }
    const entry = result.current.competition.entries.find(
      (e) => e.date === HEALTH_DATE,
    );
    expect(entry?.metrics).toEqual({ wins: 5, losses: 2, goals: 7 });
  });

  it("6b' health optimistic merge preserves established customMetrics", () => {
    // Mirror of 6b for the health customMetrics map. The metrics log writes
    // a sparse partial (only the metric being edited); the optimistic
    // overlay must merge it against the server's other custom-metric
    // values rather than clobber them, otherwise other custom-metric
    // rows blink to blank for the debounce + RTT window on every
    // keystroke.
    const { result } = renderHook(() => useData(), { wrapper });
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          hydration: 0,
          sleepTime: 0,
          sleepEfficiency: 0,
          protein: 0,
          leanMass: 0,
          availability: FULL_AVAILABILITY,
          customMetrics: { c_a: 5, c_b: 3 },
        },
      },
    ]);
    emit(latestSub(state.competitionSubs), []);
    expect(result.current.health.status).toBe("loaded");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        customMetrics: { c_a: 7 },
      });
    });
    if (result.current.health.status !== "loaded") {
      throw new Error("expected loaded");
    }
    const entry = result.current.health.entries.find(
      (e) => e.date === HEALTH_DATE,
    );
    expect(entry?.customMetrics).toEqual({ c_a: 7, c_b: 3 });
  });

  it("6c optimistic UI is not gated on initial server load", () => {
    // Server never settles - we never call .emit() on the health
    // subscription. The optimistic value must still surface.
    const { result } = renderHook(() => useData(), { wrapper });
    expect(result.current.health.status).toBe("loading");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
    });
    expect(result.current.health.status).toBe("loaded");
    if (result.current.health.status === "loaded") {
      const entry = result.current.health.entries.find(
        (e) => e.date === HEALTH_DATE,
      );
      expect(entry?.hydration).toBe(5);
    }
    expect(result.current.competition.status).toBe("loading");
    act(() => {
      result.current.setCompetitionEntry(HEALTH_DATE, {
        metrics: { goals: 3 },
      });
    });
    expect(result.current.competition.status).toBe("loaded");
  });
});

describe("DataContext reconciliation against onSnapshot", () => {
  beforeEach(() => {
    state.user.current = { uid: "u1" };
    vi.useFakeTimers();
  });

  it("7a primitive fields: drops confirmed, keeps mid-flight", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        hydration: 5,
        sleepTime: 7,
      });
    });
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          hydration: 5,
          sleepTime: 0,
          sleepEfficiency: 0,
          protein: 0,
          leanMass: 0,
          availability: FULL_AVAILABILITY,
        },
      },
    ]);
    if (result.current.health.status !== "loaded") {
      throw new Error("expected loaded");
    }
    const entry = result.current.health.entries.find(
      (e) => e.date === HEALTH_DATE,
    );
    expect(entry?.hydration).toBe(5);
    expect(entry?.sleepTime).toBe(7);
  });

  it("7b availability object: deep equality drops confirmed even with fresh reference", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");
    const availability = {
      practiceHeld: false,
      gameHeld: true,
      gameParticipation: true,
    } as const;
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        availability: { ...availability },
      });
    });
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          hydration: 0,
          sleepTime: 0,
          sleepEfficiency: 0,
          protein: 0,
          leanMass: 0,
          availability: { ...availability },
        },
      },
    ]);
    // After reconciliation, pending availability should be dropped.
    // Now a snapshot with a DIFFERENT availability lands; if pending
    // had not been dropped, the optimistic overlay would still apply
    // the OLD value and mask the server's new value.
    const newAvail = {
      practiceHeld: true,
      practiceParticipation: true,
      gameHeld: true,
      gameParticipation: true,
    } as const;
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          hydration: 0,
          sleepTime: 0,
          sleepEfficiency: 0,
          protein: 0,
          leanMass: 0,
          availability: { ...newAvail },
        },
      },
    ]);
    if (result.current.health.status !== "loaded") {
      throw new Error("expected loaded");
    }
    const entry = result.current.health.entries.find(
      (e) => e.date === HEALTH_DATE,
    );
    expect(entry?.availability).toEqual(newAvail);
  });

  it("7b' availability sub-keys: per-sub-key reconciliation drops only confirmed fields", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");
    // Pending payload sets only two of the four availability sub-keys.
    // A future caller (or a refactor that drives one Y/N input at a
    // time) could legitimately produce this shape; the reducer must
    // not stick the partial across snapshots.
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        availability: { practiceHeld: true, practiceParticipation: true } as HealthEntry["availability"],
      });
    });
    // Server confirms practiceHeld but NOT practiceParticipation.
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          hydration: 0,
          sleepTime: 0,
          sleepEfficiency: 0,
          protein: 0,
          leanMass: 0,
          availability: {
            practiceHeld: true,
          },
        },
      },
    ]);
    // Pending should retain only practiceParticipation. A second
    // snapshot replacing practiceParticipation with false stays masked
    // by the optimistic overlay (pending=true wins).
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          hydration: 0,
          sleepTime: 0,
          sleepEfficiency: 0,
          protein: 0,
          leanMass: 0,
          availability: {
            practiceHeld: true,
            practiceParticipation: false,
          },
        },
      },
    ]);
    if (result.current.health.status !== "loaded") {
      throw new Error("expected loaded");
    }
    const entry = result.current.health.entries.find(
      (e) => e.date === HEALTH_DATE,
    );
    expect(entry?.availability.practiceParticipation).toBe(true);
    expect(entry?.availability.practiceHeld).toBe(true);
    // Now the server confirms practiceParticipation = true too.
    // After reconciliation pending is fully consumed, so a later
    // snapshot with a DIFFERENT practiceParticipation must surface.
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          hydration: 0,
          sleepTime: 0,
          sleepEfficiency: 0,
          protein: 0,
          leanMass: 0,
          availability: {
            practiceHeld: true,
            practiceParticipation: true,
          },
        },
      },
    ]);
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          hydration: 0,
          sleepTime: 0,
          sleepEfficiency: 0,
          protein: 0,
          leanMass: 0,
          availability: {
            practiceHeld: true,
            practiceParticipation: false,
          },
        },
      },
    ]);
    if (result.current.health.status !== "loaded") {
      throw new Error("expected loaded");
    }
    const after = result.current.health.entries.find(
      (e) => e.date === HEALTH_DATE,
    );
    expect(after?.availability.practiceParticipation).toBe(false);
  });

  it("7c competition.metrics map: per-key reconciliation", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    emit(latestSub(state.healthSubs), []);
    emit(latestSub(state.competitionSubs), []);
    expect(result.current.competition.status).toBe("loaded");
    act(() => {
      result.current.setCompetitionEntry(HEALTH_DATE, {
        metrics: { goals: 2, assists: 1 },
      });
    });
    // Server confirms goals only.
    emit(latestSub(state.competitionSubs), [
      {
        path: `users/u1/competitionEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          metrics: { goals: 2 },
        },
      },
    ]);
    // After reconciliation, pending metrics should retain only
    // assists. A second snapshot replacing assists with 99 is masked
    // by the optimistic overlay (assists pending=1 wins).
    emit(latestSub(state.competitionSubs), [
      {
        path: `users/u1/competitionEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          metrics: { goals: 2, assists: 99 },
        },
      },
    ]);
    if (result.current.competition.status !== "loaded") {
      throw new Error("expected loaded");
    }
    const entry = result.current.competition.entries.find(
      (e) => e.date === HEALTH_DATE,
    );
    expect(entry?.metrics?.assists).toBe(1);
    expect(entry?.metrics?.goals).toBe(2);
  });

  it("7d stale server: mid-flight value is preserved", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 6 });
    });
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          hydration: 5,
          sleepTime: 0,
          sleepEfficiency: 0,
          protein: 0,
          leanMass: 0,
          availability: FULL_AVAILABILITY,
        },
      },
    ]);
    if (result.current.health.status !== "loaded") {
      throw new Error("expected loaded");
    }
    const entry = result.current.health.entries.find(
      (e) => e.date === HEALTH_DATE,
    );
    expect(entry?.hydration).toBe(6);
  });

  it("7e cache snapshot with hasPendingWrites is skipped (pending preserved against self-mirror)", () => {
    // Persistent-cache + offline: onSnapshot fires from the cache
    // with metadata.hasPendingWrites === true, mirroring the local
    // optimistic write back at us. If reconciliation ran on this
    // snapshot, pending would drop because the cache "matches"
    // pending; a later server-side rejection would then surface the
    // pre-write server value with no optimistic state to fall back
    // on. The fix is a snapshot-level early return.
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
    });
    // Cache mirror of the optimistic write. With the filter, this
    // snapshot is ignored - server state is not updated and pending
    // is not reconciled.
    emit(
      latestSub(state.healthSubs),
      [
        {
          path: `users/u1/healthEntries/${HEALTH_DATE}`,
          data: {
            version: 1,
            date: HEALTH_DATE,
            hydration: 5,
            sleepTime: 0,
            sleepEfficiency: 0,
            protein: 0,
            leanMass: 0,
            availability: FULL_AVAILABILITY,
          },
        },
      ],
      { hasPendingWrites: true },
    );
    // Server-acked snapshot lands later showing a DIFFERENT hydration
    // (simulates the queued write being rejected and a different
    // server value winning). Without the filter, pending would
    // already have been dropped by the cache snapshot above and this
    // value would surface; with the filter, pending survives the
    // cache snapshot and the optimistic value still wins.
    emit(latestSub(state.healthSubs), [
      {
        path: `users/u1/healthEntries/${HEALTH_DATE}`,
        data: {
          version: 1,
          date: HEALTH_DATE,
          hydration: 999,
          sleepTime: 0,
          sleepEfficiency: 0,
          protein: 0,
          leanMass: 0,
          availability: FULL_AVAILABILITY,
        },
      },
    ]);
    if (result.current.health.status !== "loaded") {
      throw new Error("expected loaded");
    }
    const entry = result.current.health.entries.find(
      (e) => e.date === HEALTH_DATE,
    );
    expect(entry?.hydration).toBe(5);
  });

  it("drops a confirmed day note from the overlay so a later server change shows", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { note: "Felt strong" });
    });
    const path = `users/u1/healthEntries/${HEALTH_DATE}`;
    emit(latestSub(state.healthSubs), [
      { path, data: { version: 1, date: HEALTH_DATE, availability: {}, note: "Felt strong" } },
    ]);
    // Another device clears the note. A pending entry that was never
    // reconciled would keep overlaying the old text.
    emit(latestSub(state.healthSubs), [
      { path, data: { version: 1, date: HEALTH_DATE, availability: {} } },
    ]);
    if (result.current.health.status !== "loaded") throw new Error("expected loaded");
    const entry = result.current.health.entries.find((e) => e.date === HEALTH_DATE);
    expect(entry?.note).toBeUndefined();
  });
});

describe("DataContext deleteField sentinels (DGT-53)", () => {
  beforeEach(() => {
    state.user.current = { uid: "u1" };
    vi.useFakeTimers();
  });

  it("clears practiceParticipation via deleteField when practiceHeld flips to false [DGT-53]", () => {
    // AvailabilityTree sets practiceParticipation: undefined when held=false.
    // The Firestore boundary must translate that undefined to deleteField()
    // so the stored doc loses the key entirely (not store explicit null).
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");

    // First write: log practiceHeld=true + practiceParticipation=true (played)
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        availability: {
          practiceHeld: true,
          practiceParticipation: true,
        } as Parameters<typeof result.current.setHealthEntry>[1]["availability"],
      });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    const firstPayload = state.setDoc.mock.calls[0][1] as Record<string, unknown>;
    expect((firstPayload.availability as Record<string, unknown>).practiceHeld).toBe(true);
    expect((firstPayload.availability as Record<string, unknown>).practiceParticipation).toBe(true);
    state.setDoc.mockClear();

    // Second write: flip to practiceHeld=false with practiceParticipation=undefined.
    // Must produce deleteField() sentinel for practiceParticipation.
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        availability: {
          practiceHeld: false,
          practiceParticipation: undefined,
        } as Parameters<typeof result.current.setHealthEntry>[1]["availability"],
      });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    const payload = state.setDoc.mock.calls[0][1] as Record<string, unknown>;
    const avail = payload.availability as Record<string, unknown>;
    expect(avail.practiceHeld).toBe(false);
    expect(avail.practiceParticipation).toBeInstanceOf(DeleteFieldSentinel);
  });

  it("clears a built-in numeric field when setHealthEntry receives undefined (DGT-53)", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");

    // First write: set hydration to 5 and flush to server.
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    expect(state.setDoc.mock.calls[0][1]).toMatchObject({ hydration: 5 });
    state.setDoc.mockClear();

    // Second write: clear hydration by passing undefined. The Firestore
    // payload must use deleteField() — not undefined (rejected by SDK),
    // not 5 (stale), not 0 (falsy but still a number).
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        hydration: undefined,
      } as Parameters<typeof result.current.setHealthEntry>[1]);
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    const payload = state.setDoc.mock.calls[0][1] as Record<string, unknown>;
    // deleteField() returns a sentinel object; undefined would be rejected
    // by Firestore SDK and is never a valid payload value.
    expect(payload.hydration).toBeInstanceOf(DeleteFieldSentinel);
  });

  it("removes a customMetrics key when setHealthEntry sets it to undefined (DGT-53)", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");

    // First write: log a custom metric value.
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        customMetrics: { c_stretch: 30 },
      });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    const firstPayload = state.setDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(
      (firstPayload.customMetrics as Record<string, unknown>).c_stretch,
    ).toBe(30);
    state.setDoc.mockClear();

    // Second write: clear the custom metric by passing undefined. The
    // Firestore payload must nest deleteField() under customMetrics.c_stretch
    // — not undefined (rejected by SDK), not 30 (stale), not 0.
    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        customMetrics: { c_stretch: undefined },
      });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc).toHaveBeenCalledTimes(1);
    const payload = state.setDoc.mock.calls[0][1] as Record<string, unknown>;
    const customs = payload.customMetrics as Record<string, unknown>;
    expect(customs.c_stretch).toBeInstanceOf(DeleteFieldSentinel);
  });

  it("writes a day note and emoji, and deletes them when cleared", () => {
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");

    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { note: "Felt strong", dayEmoji: "🔥" });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(state.setDoc.mock.calls[0][1]).toMatchObject({ note: "Felt strong", dayEmoji: "🔥" });
    state.setDoc.mockClear();

    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { note: undefined, dayEmoji: undefined });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    const payload = state.setDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.note).toBeInstanceOf(DeleteFieldSentinel);
    expect(payload.dayEmoji).toBeInstanceOf(DeleteFieldSentinel);
  });
});

describe("DataContext optimistic overlay clearing (DGT-53)", () => {
  beforeEach(() => {
    state.user.current = { uid: "u1" };
    vi.useFakeTimers();
  });

  it("clears built-in numeric field in optimistic overlay", () => {
    // Write { hydration: 5 }, read it from useData(), then write
    // { hydration: undefined } and assert it's undefined pre-flush.
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");

    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: 5 });
    });
    if (result.current.health.status !== "loaded") {
      throw new Error("expected loaded");
    }
    let entry = result.current.health.entries.find((e) => e.date === HEALTH_DATE);
    expect(entry?.hydration).toBe(5);

    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, { hydration: undefined } as Parameters<typeof result.current.setHealthEntry>[1]);
    });
    entry = result.current.health.entries.find((e) => e.date === HEALTH_DATE);
    expect(entry?.hydration).toBe(undefined);
    // Verify no timer-advancing; check state pre-flush
    expect(state.setDoc).not.toHaveBeenCalled();
  });

  it("clears customMetrics key in optimistic overlay", () => {
    // Write { customMetrics: { c_stretch: 30 } }, read it, then write
    // { customMetrics: { c_stretch: undefined } } and assert undefined pre-flush.
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");

    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        customMetrics: { c_stretch: 30 },
      });
    });
    if (result.current.health.status !== "loaded") {
      throw new Error("expected loaded");
    }
    let entry = result.current.health.entries.find((e) => e.date === HEALTH_DATE);
    expect(entry?.customMetrics?.c_stretch).toBe(30);

    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        customMetrics: { c_stretch: undefined },
      });
    });
    entry = result.current.health.entries.find((e) => e.date === HEALTH_DATE);
    expect(entry?.customMetrics?.c_stretch).toBe(undefined);
    // Verify no timer-advancing; check state pre-flush
    expect(state.setDoc).not.toHaveBeenCalled();
  });

  it("clears availability sub-key in optimistic overlay", () => {
    // Write { availability: { practiceHeld: true, practiceParticipation: true } },
    // read it, then write { availability: { practiceHeld: false, practiceParticipation: undefined } }
    // and assert the overlay reflects both changes pre-flush.
    const { result } = renderHook(() => useData(), { wrapper });
    driveLoaded(result, "u1");

    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        availability: {
          practiceHeld: true,
          practiceParticipation: true,
        } as Parameters<typeof result.current.setHealthEntry>[1]["availability"],
      });
    });
    if (result.current.health.status !== "loaded") {
      throw new Error("expected loaded");
    }
    let entry = result.current.health.entries.find((e) => e.date === HEALTH_DATE);
    expect(entry?.availability.practiceParticipation).toBe(true);

    act(() => {
      result.current.setHealthEntry(HEALTH_DATE, {
        availability: {
          practiceHeld: false,
          practiceParticipation: undefined,
        } as Parameters<typeof result.current.setHealthEntry>[1]["availability"],
      });
    });
    entry = result.current.health.entries.find((e) => e.date === HEALTH_DATE);
    expect(entry?.availability.practiceHeld).toBe(false);
    expect(entry?.availability.practiceParticipation).toBe(undefined);
    // Verify no timer-advancing; check state pre-flush
    expect(state.setDoc).not.toHaveBeenCalled();
  });
});

describe("DataProvider component", () => {
  it("renders children", () => {
    state.user.current = { uid: "u1" };
    function Child() {
      const [v] = useState("ok");
      return createElement("div", { "data-testid": "child" }, v);
    }
    const { getByTestId } = render(
      createElement(DataProvider, null, createElement(Child)),
    );
    expect(getByTestId("child").textContent).toBe("ok");
  });
});
