// Shared queries and checks for the metric edit-form tests
// (CustomMetricForm and MetricOverrideForm).
import { expect } from "vitest";
import { screen, within } from "@testing-library/react";

// The chart preview, found by its label, never by its place in the form.
export function preview() {
  return screen.getByRole("region", { name: "Chart Preview" });
}

// The preview's chart. With no name, matches any "<name> chart preview".
export function previewChart(name?: string) {
  return within(preview()).getByRole("img", {
    name: name === undefined ? /chart preview$/ : `${name} chart preview`,
  });
}

export function previewGoalLine() {
  return preview().querySelector('line[class*="goalLine"]');
}

// A form's layout, top to bottom: each entry is a name for the failure
// message and a function that finds the element.
export type FormOrder = Array<[string, () => HTMLElement]>;

// Checks that each element in `order` comes after the one before it.
export function expectFormOrder(order: FormOrder) {
  const els = order.map(([, find]) => find());
  for (let i = 1; i < els.length; i++) {
    const follows =
      els[i - 1].compareDocumentPosition(els[i]) &
      Node.DOCUMENT_POSITION_FOLLOWING;
    expect(
      follows,
      `${order[i][0]} should come after ${order[i - 1][0]}`,
    ).toBeTruthy();
  }
}

// The hero tour step highlights both hero fields as one block.
export function expectHeroHookWrapsBothFields() {
  const hero = document.querySelector('[data-tour="form-hero"]')!;
  expect(hero.contains(screen.getByLabelText("Hero (optional)"))).toBe(true);
  expect(hero.contains(screen.getByLabelText("Hero goal (optional)"))).toBe(true);
}
