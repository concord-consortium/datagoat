import type { RingRect } from "@concord-consortium/coachmarks";
import type { TourRingRect } from "./tourSteps";

// Per-step changes to the shape of the tour's highlight. The coachmarks
// library measures the target, adds the spotlight's padding on each side,
// and passes that rect (in viewport px) to the step's ringRect function,
// which returns the rect to draw.

// Space between a target and the spotlight's edge. Passed to the engine too
// (see useGuidedTour), so the helpers below know how much was added.
export const SPOTLIGHT_PADDING = 6;

export type RingRectFn = (rect: DOMRect) => RingRect;

function plain(rect: DOMRect): RingRect {
  return { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
}

// Round the ends to match a pill-shaped control.
export function pill(): RingRectFn {
  return (rect) => ({ ...plain(rect), radius: rect.height / 2 });
}

// Keep the highlight `px` in from each side of the boundary (the scroll
// area), for targets that run edge to edge.
export function inset(px: number, boundary: () => HTMLElement | null): RingRectFn {
  return (rect) => {
    const b = boundary()?.getBoundingClientRect();
    if (!b) return plain(rect);
    return { ...plain(rect), left: b.left + px, width: b.width - 2 * px };
  };
}

// Pull the right edge in by `px`, for cells wider than their content.
export function tightRight(px: number): RingRectFn {
  return (rect) => ({ ...plain(rect), width: rect.width - px });
}

// Reach down to the lowest descendant of `target`, for content that hangs
// below the target's own box (for example a chart's axis labels).
export function includeOverflow(target: HTMLElement): RingRectFn {
  return (rect) => {
    let bottom = target.getBoundingClientRect().bottom;
    for (const child of target.querySelectorAll("*")) {
      bottom = Math.max(bottom, child.getBoundingClientRect().bottom);
    }
    return { ...plain(rect), height: bottom + SPOTLIGHT_PADDING - rect.top };
  };
}

// The right edge of the target's text. A table cell can be much wider than
// its text, so measure the text itself when the browser allows it.
function contentRight(target: HTMLElement): number {
  let right = 0;
  try {
    const range = document.createRange();
    range.selectNodeContents(target);
    for (const r of range.getClientRects()) right = Math.max(right, r.right);
  } catch {
    // Fall back to the target's box below.
  }
  return right || target.getBoundingClientRect().right;
}

// Move the right edge to halfway between the target's text and `other`.
export function rightHalfTo(target: HTMLElement, other: HTMLElement | null): RingRectFn {
  return (rect) => {
    if (!other) return plain(rect);
    const textRight = contentRight(target);
    const otherLeft = other.getBoundingClientRect().left;
    const right = textRight + (otherLeft - textRight) / 2;
    return { ...plain(rect), width: right - rect.left };
  };
}

// Builds the ringRect function for one step's shape change.
export function buildRingRect(
  spec: TourRingRect,
  target: HTMLElement,
  env: {
    boundary: () => HTMLElement | null;
    findTarget: (id: string) => HTMLElement | null;
  },
): RingRectFn {
  switch (spec.kind) {
    case "pill":
      return pill();
    case "inset":
      return inset(spec.px, env.boundary);
    case "tightRight":
      return tightRight(spec.px);
    case "includeOverflow":
      return includeOverflow(target);
    case "rightHalfTo":
      return rightHalfTo(target, env.findTarget(spec.target));
  }
}
