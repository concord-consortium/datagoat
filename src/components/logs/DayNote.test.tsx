// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DayNote } from "./DayNote";
import { emptyHealthEntry, type HealthEntry } from "../../types/data";

const DATE = "2026-12-08";

function entryWith(fields: Partial<HealthEntry> = {}): HealthEntry {
  return { ...emptyHealthEntry(DATE), ...fields };
}

function setup(fields: Partial<HealthEntry> = {}) {
  const save = vi.fn();
  const view = render(<DayNote entry={entryWith(fields)} save={save} />);
  const note = screen.getByRole("textbox", { name: "Notes" }) as HTMLTextAreaElement;
  return { save, note, ...view };
}

const saveButton = () => screen.queryByRole("button", { name: "Save" });
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const focus = (el: HTMLElement) => act(() => el.focus());
const blur = (el: HTMLElement) => act(() => el.blur());

describe("DayNote note", () => {
  it("shows the saved note and offers Save only while editing", () => {
    const { note } = setup({ note: "Felt strong" });
    expect(note.value).toBe("Felt strong");
    expect(saveButton()).toBeNull();
    focus(note);
    expect(saveButton()).not.toBeNull();
  });

  it("saves once and dismisses the keyboard when Save is pressed", () => {
    const { note, save } = setup();
    focus(note);
    type(note, "Tired legs");
    const button = saveButton()!;
    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toStrictEqual({ note: "Tired legs" });
    expect(document.activeElement).not.toBe(note);
    expect(saveButton()).toBeNull();
  });

  it("keeps editing without saving when focus moves to Save", () => {
    const { note, save } = setup();
    focus(note);
    type(note, "Tired legs");
    focus(saveButton()!);
    expect(save).not.toHaveBeenCalled();
    expect(saveButton()).not.toBeNull();
  });

  it("saves when the note loses focus", () => {
    const { note, save } = setup();
    focus(note);
    type(note, "Tired legs");
    blur(note);
    expect(save.mock.calls[0][0]).toStrictEqual({ note: "Tired legs" });
  });

  it("writes nothing when the note is unchanged", () => {
    const { note, save } = setup({ note: "Same" });
    focus(note);
    blur(note);
    expect(save).not.toHaveBeenCalled();
  });

  it("deletes the note when it is emptied or only whitespace", () => {
    const { note, save } = setup({ note: "Old" });
    focus(note);
    type(note, "   ");
    blur(note);
    expect(save.mock.calls[0][0]).toStrictEqual({ note: undefined });
  });

  it("saves an unsaved draft when the date changes or the page closes", () => {
    const { note, save, unmount } = setup();
    focus(note);
    type(note, "Half written");
    unmount();
    expect(save.mock.calls[0][0]).toStrictEqual({ note: "Half written" });
  });

  it("saves an unsaved draft when the page is hidden", () => {
    const { note, save } = setup();
    focus(note);
    type(note, "Half written");
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    });
    visibility.mockRestore();
    expect(save.mock.calls[0][0]).toStrictEqual({ note: "Half written" });
  });

  it("caps the note at 10,000 characters and counts down near the cap", () => {
    const { note } = setup();
    expect(note.maxLength).toBe(10000);
    focus(note);
    type(note, "x".repeat(9000));
    expect(screen.queryByText(/\/ 10,000/)).toBeNull();
    type(note, "x".repeat(9001));
    expect(screen.getByText("9,001 / 10,000")).toBeTruthy();
  });

  it("shows a change saved elsewhere when not editing", () => {
    const { note, save, rerender } = setup({ note: "A" });
    rerender(<DayNote entry={entryWith({ note: "B" })} save={save} />);
    expect(note.value).toBe("B");
  });

  it("keeps the student's draft when a change arrives mid-edit", () => {
    const { note, save, rerender } = setup({ note: "A" });
    focus(note);
    type(note, "Mine");
    rerender(<DayNote entry={entryWith({ note: "B" })} save={save} />);
    expect(note.value).toBe("Mine");
  });

  it("shows a change saved elsewhere while focused but not yet edited", () => {
    const { note, save, rerender } = setup({ note: "A" });
    focus(note);
    rerender(<DayNote entry={entryWith({ note: "B" })} save={save} />);
    expect(note.value).toBe("B");
    blur(note);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("DayNote emoji", () => {
  const emojiSlot = () => screen.getByRole("textbox", { name: "Day emoji" }) as HTMLInputElement;

  it("saves a typed emoji", () => {
    const { save } = setup();
    type(emojiSlot(), "🔥");
    expect(save.mock.calls[0][0]).toStrictEqual({ dayEmoji: "🔥" });
  });

  it("replaces the current emoji with a newly typed one, wherever the cursor was", () => {
    const { save } = setup({ dayEmoji: "😀" });
    type(emojiSlot(), "😀🔥");
    type(emojiSlot(), "🔥😀");
    expect(save.mock.calls[0][0]).toStrictEqual({ dayEmoji: "🔥" });
    expect(save.mock.calls[1][0]).toStrictEqual({ dayEmoji: "🔥" });
  });

  it("keeps skin tones, flags and keycaps whole", () => {
    const { save } = setup();
    type(emojiSlot(), "👍🏽");
    type(emojiSlot(), "🇺🇸");
    type(emojiSlot(), "1️⃣");
    expect(save.mock.calls[0][0]).toStrictEqual({ dayEmoji: "👍🏽" });
    expect(save.mock.calls[1][0]).toStrictEqual({ dayEmoji: "🇺🇸" });
    expect(save.mock.calls[2][0]).toStrictEqual({ dayEmoji: "1️⃣" });
  });

  it("ignores text that isn't an emoji", () => {
    const { save } = setup();
    type(emojiSlot(), "a");
    expect(save).not.toHaveBeenCalled();
    expect(emojiSlot().value).toBe("");
  });

  it("clears the emoji by deleting it or with the clear button", () => {
    const { save } = setup({ dayEmoji: "😀" });
    type(emojiSlot(), "");
    fireEvent.click(screen.getByRole("button", { name: "Clear day emoji" }));
    expect(save.mock.calls[0][0]).toStrictEqual({ dayEmoji: undefined });
    expect(save.mock.calls[1][0]).toStrictEqual({ dayEmoji: undefined });
  });

  it("says how to reach the emoji keyboard while the box has focus", () => {
    setup();
    expect(emojiSlot()).not.toHaveAccessibleDescription();
    focus(emojiSlot());
    expect(emojiSlot()).toHaveAccessibleDescription(/emoji/i);
    blur(emojiSlot());
    expect(emojiSlot()).not.toHaveAccessibleDescription();
  });

  it("offers the clear button only when an emoji is set", () => {
    setup();
    expect(screen.queryByRole("button", { name: "Clear day emoji" })).toBeNull();
  });
});
