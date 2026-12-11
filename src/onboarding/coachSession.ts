import type { ProfileLoadState } from "../types/profile";

// Per-tab memory for the coach cards: whether this is the athlete's first
// visit, and which cards they have closed. It is kept in sessionStorage, so
// it lasts for the browser tab (and survives a reload), and a new tab starts
// fresh. Everything is keyed by the athlete's uid, so signing in as someone
// else in the same tab starts clean.
//
// sessionStorage can throw (private browsing, browser policy). When it does,
// the values are kept in memory for the life of the page instead, so the
// screen never breaks.

const memory = new Map<string, string>();

// The in-memory value wins: it is only set when a sessionStorage write failed,
// so it is newer than anything sessionStorage holds for that key.
function read(key: string): string | null {
  const fallback = memory.get(key);
  if (fallback !== undefined) return fallback;
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
}

const firstVisitKey = (uid: string) => `datagoat:coach:${uid}:firstVisit`;
const closedKey = (uid: string) => `datagoat:coach:${uid}:closed`;

// The first-visit rule. The athlete is on a first visit if their onboarding
// isn't finished: no profile yet, or the profile or tracking setup isn't
// complete. Only call this with a successful load ("missing" or "loaded").
export function isFirstVisitProfile(
  loadState: Extract<ProfileLoadState, { status: "missing" | "loaded" }>,
): boolean {
  if (loadState.status === "missing") return true;
  const { profileComplete, trackingSetupComplete } = loadState.profile;
  return !profileComplete || !trackingSetupComplete;
}

// Whether this tab's session is the athlete's first visit. The answer is
// decided the first time the profile loads from the server, then kept for
// the rest of the session, even after onboarding finishes. While the
// profile is loading, failed to load, or has come only from the local copy,
// nothing is decided and this returns undefined.
export function decideFirstVisit(
  uid: string,
  loadState: ProfileLoadState,
): boolean | undefined {
  const stored = read(firstVisitKey(uid));
  if (stored === "1") return true;
  if (stored === "0") return false;
  if (loadState.status === "loading" || loadState.status === "error") return undefined;
  if (loadState.fromCache) return undefined;
  const firstVisit = isFirstVisitProfile(loadState);
  write(firstVisitKey(uid), firstVisit ? "1" : "0");
  return firstVisit;
}

function readClosed(uid: string): string[] {
  const raw = read(closedKey(uid));
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

// A card's key is its screen, plus the metric id on Metric Info, because
// that card is remembered per metric (for example "metricInfo:hydration").
export function coachCardKey(screen: string, instance?: string): string {
  return instance ? `${screen}:${instance}` : screen;
}

export function isClosed(uid: string, cardKey: string): boolean {
  return readClosed(uid).includes(cardKey);
}

export function markClosed(uid: string, cardKey: string): void {
  const closed = readClosed(uid);
  if (closed.includes(cardKey)) return;
  write(closedKey(uid), JSON.stringify([...closed, cardKey]));
}

export function clearClosed(uid: string, cardKey: string): void {
  const closed = readClosed(uid);
  if (!closed.includes(cardKey)) return;
  write(closedKey(uid), JSON.stringify(closed.filter((k) => k !== cardKey)));
}

// Paused guided tours. When the athlete closes a tour partway through, the
// step they were on is saved here, so the logo can pick the tour up again.
// The step is saved by its data-tour target id, not its position: which
// steps are on screen can change before the tour resumes.
const pausedKey = (uid: string) => `datagoat:coach:${uid}:pausedTours`;

function readPaused(uid: string): Record<string, string> {
  const raw = read(pausedKey(uid));
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

// The saved step's target id for this card's tour, or null.
export function getPausedTour(uid: string, cardKey: string): string | null {
  return readPaused(uid)[cardKey] ?? null;
}

export function markTourPaused(uid: string, cardKey: string, stepId: string): void {
  write(pausedKey(uid), JSON.stringify({ ...readPaused(uid), [cardKey]: stepId }));
}

export function clearPausedTour(uid: string, cardKey: string): void {
  const paused = readPaused(uid);
  if (!(cardKey in paused)) return;
  delete paused[cardKey];
  write(pausedKey(uid), JSON.stringify(paused));
}
