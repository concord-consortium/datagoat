import { SPORTS_BALLS, type SportsBall } from "../data/motivationMessages";

export type HeaderMessage = { kind: "summary"; ball: SportsBall } | { kind: "welcome" };

export function chooseHeaderMessage({
  hasSummary,
  random = Math.random,
}: {
  hasSummary: boolean;
  random?: () => number;
}): HeaderMessage {
  if (hasSummary) return { kind: "summary", ball: SPORTS_BALLS[Math.floor(random() * SPORTS_BALLS.length)] };
  return { kind: "welcome" };
}

// The day's choice and the closed week are kept per athlete in localStorage.
// When storage throws (private browsing, browser policy), values are kept in
// memory for the life of the page; the choice is then made again next load.
const memory = new Map<string, string>();

// Memory holds a value only after a storage write failed, so it is newer than storage.
function read(key: string): string | null {
  const fallback = memory.get(key);
  if (fallback !== undefined) return fallback;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
}

function remove(key: string): void {
  memory.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage is unavailable; memory is already cleared.
  }
}

const choiceKey = (uid: string) => `datagoat:headerMessage:${uid}:choice`;
const closedKey = (uid: string) => `datagoat:headerMessage:${uid}:summaryClosed`;

export interface SavedChoice {
  // The athlete's local calendar date (YYYY-MM-DD) the message was chosen on, not UTC.
  date: string;
  message: HeaderMessage;
}

function isHeaderMessage(value: unknown): value is HeaderMessage {
  if (!value || typeof value !== "object") return false;
  const { kind, ball } = value as { kind?: unknown; ball?: unknown };
  return kind === "welcome" || (kind === "summary" && (SPORTS_BALLS as readonly unknown[]).includes(ball));
}

export function readChoice(uid: string): SavedChoice | null {
  const raw = read(choiceKey(uid));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { date?: unknown; message?: unknown };
    return typeof parsed.date === "string" && isHeaderMessage(parsed.message)
      ? { date: parsed.date, message: parsed.message }
      : null;
  } catch {
    return null;
  }
}

export function saveChoice(uid: string, choice: SavedChoice): void {
  write(choiceKey(uid), JSON.stringify(choice));
}

export function isSummaryClosed(uid: string, weekStart: string): boolean {
  return read(closedKey(uid)) === weekStart;
}

export function closeSummary(uid: string, weekStart: string): void {
  write(closedKey(uid), weekStart);
}

export function clearHeaderMessage(uid: string): void {
  remove(choiceKey(uid));
  remove(closedKey(uid));
}
