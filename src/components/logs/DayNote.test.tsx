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
});
