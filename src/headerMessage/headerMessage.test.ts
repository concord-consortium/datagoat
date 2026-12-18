// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import {
  chooseHeaderMessage,
  clearHeaderMessage,
  closeSummary,
  isSummaryClosed,
  readChoice,
  saveChoice,
} from "./headerMessage";

const UID = "athlete-1";

afterEach(() => {
  vi.restoreAllMocks();
  clearHeaderMessage(UID);
});

describe("chooseHeaderMessage", () => {
  const WEEK = "2026-12-06";
  const STREAK = { kind: "streak", days: 4 } as const;

  it("chooses the summary on its first day, with a ball picked at random", () => {
    expect(chooseHeaderMessage({ summaryWeekStart: WEEK, lastChosen: null, rule: STREAK, random: () => 0 }))
      .toEqual({ kind: "summary", ball: "soccer" });
    expect(chooseHeaderMessage({ summaryWeekStart: WEEK, lastChosen: "2026-12-12", rule: STREAK, random: () => 0.99 }))
      .toEqual({ kind: "summary", ball: "volleyball" });
  });

  it("chooses the rule after the summary's first day", () => {
    expect(chooseHeaderMessage({ summaryWeekStart: WEEK, lastChosen: "2026-12-13", rule: STREAK })).toEqual(STREAK);
  });

  it("keeps showing the summary when no rule fires", () => {
    expect(chooseHeaderMessage({ summaryWeekStart: WEEK, lastChosen: "2026-12-14", rule: null, random: () => 0 }))
      .toEqual({ kind: "summary", ball: "soccer" });
  });

  it("chooses the rule, else the welcome, when there is no summary", () => {
    expect(chooseHeaderMessage({ summaryWeekStart: null, lastChosen: null, rule: STREAK })).toEqual(STREAK);
    expect(chooseHeaderMessage({ summaryWeekStart: null, lastChosen: null, rule: null })).toEqual({ kind: "welcome" });
  });
});

describe("the saved choice", () => {
  it("is null until one is saved, then reads back", () => {
    expect(readChoice(UID)).toBeNull();
    saveChoice(UID, { date: "2026-12-16", message: { kind: "summary", ball: "tennis" } });
    expect(readChoice(UID)).toEqual({ date: "2026-12-16", message: { kind: "summary", ball: "tennis" } });
  });

  it("is kept per athlete", () => {
    saveChoice(UID, { date: "2026-12-16", message: { kind: "welcome" } });
    expect(readChoice("someone-else")).toBeNull();
  });

  it("ignores a stored value it can't read", () => {
    localStorage.setItem(`datagoat:headerMessage:${UID}:choice`, "not json");
    expect(readChoice(UID)).toBeNull();
    localStorage.setItem(
      `datagoat:headerMessage:${UID}:choice`,
      JSON.stringify({ date: "2026-12-16", message: { kind: "summary", ball: "curling" } }),
    );
    expect(readChoice(UID)).toBeNull();
  });

  it("reads back a rule message, and rejects a streak with no day count", () => {
    saveChoice(UID, { date: "2026-12-16", message: { kind: "streak", days: 4 } });
    expect(readChoice(UID)?.message).toEqual({ kind: "streak", days: 4 });
    localStorage.setItem(
      `datagoat:headerMessage:${UID}:choice`,
      JSON.stringify({ date: "2026-12-16", message: { kind: "streak" } }),
    );
    expect(readChoice(UID)).toBeNull();
  });

  it("is kept in memory when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    saveChoice(UID, { date: "2026-12-16", message: { kind: "welcome" } });
    expect(readChoice(UID)).toEqual({ date: "2026-12-16", message: { kind: "welcome" } });
  });
});

describe("the closed summary", () => {
  it("stays closed for its week only", () => {
    expect(isSummaryClosed(UID, "2026-12-06")).toBe(false);
    closeSummary(UID, "2026-12-06");
    expect(isSummaryClosed(UID, "2026-12-06")).toBe(true);
    expect(isSummaryClosed(UID, "2026-12-13")).toBe(false);
  });

  it("is cleared along with the choice", () => {
    saveChoice(UID, { date: "2026-12-16", message: { kind: "welcome" } });
    closeSummary(UID, "2026-12-06");
    clearHeaderMessage(UID);
    expect(readChoice(UID)).toBeNull();
    expect(isSummaryClosed(UID, "2026-12-06")).toBe(false);
  });
});
