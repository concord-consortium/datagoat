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
  it("chooses the summary with a ball picked at random when there is one", () => {
    expect(chooseHeaderMessage({ hasSummary: true, random: () => 0 })).toEqual({ kind: "summary", ball: "soccer" });
    expect(chooseHeaderMessage({ hasSummary: true, random: () => 0.99 })).toEqual({ kind: "summary", ball: "volleyball" });
  });

  it("chooses the welcome when there is no summary", () => {
    expect(chooseHeaderMessage({ hasSummary: false })).toEqual({ kind: "welcome" });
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
