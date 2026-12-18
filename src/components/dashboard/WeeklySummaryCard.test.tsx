// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { WeeklySummaryCard } from "./WeeklySummaryCard";
import type { WeeklySummary } from "../../headerMessage/weeklySummary";

const SUMMARY: WeeklySummary = {
  weekStart: "2026-12-06",
  lines: ["Line one.", "Line two.", "Line three."],
};

function renderCard(focusOnOpen = false) {
  const onClose = vi.fn();
  render(<WeeklySummaryCard id="wsc" summary={SUMMARY} ball="volleyball" focusOnOpen={focusOnOpen} onClose={onClose} />);
  return { onClose };
}

describe("WeeklySummaryCard", () => {
  it("is a region named by its heading, with the three lines and the day's ball", () => {
    renderCard();
    const region = screen.getByRole("region", { name: "Your week in review" });
    expect(region.id).toBe("wsc");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(SUMMARY.lines);
    expect(region.querySelector("svg[data-ball='volleyball']")).not.toBeNull();
  });

  it("calls onClose from the close button", () => {
    const { onClose } = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Close week in review" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("moves focus to the heading only when asked to", () => {
    renderCard(true);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Your week in review" }));
  });

  it("leaves focus alone when it opens by itself", () => {
    renderCard(false);
    expect(document.activeElement).toBe(document.body);
  });
});
