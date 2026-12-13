import type { ScrollToTargetContext, ScrollToTargetResult } from "@concord-consortium/coachmarks";
import { SPOTLIGHT_PADDING } from "./tourRingRects";

// How the guided tour scrolls <main> to each step's target. It replaces the
// coachmarks library's own scroll (see useGuidedTour), so a target lands
// about a third of the way down the visible area, with room for the tour
// card below it.

// The coachmarks full-width card's gap to the target (the engine gets the
// same value), and how close the card may come to the scroll area's bottom
// (the library's default; it isn't an option).
export const CARD_GAP = 14;
const CARD_BOTTOM_PADDING = 12;
// The closest the card may come to the top of the visible area. The engine
// gets the same value, plus any sticky chrome (see tourTopPadding).
export const CARD_TOP_PADDING = 10;
// Used for the card's height if it can't be measured.
const FALLBACK_CARD_HEIGHT = 150;
// How long the scroll between steps takes. The prototype's scroll lasts as
// long as its goat's jump (390 to 594 ms, about 500 on average), so it ends a
// little after the spotlight's 420 ms glide. DGT-108 (the goat) will replace
// this with the timing of the chosen jump.
const SCROLL_MS = 500;
// Where a target's middle lands, as a share of the visible height.
const TARGET_POSITION = 0.32;

const scrollArea = () => document.getElementById("main-content");

// The height of the sticky chrome pinned at the top of <main> (the Log's
// date navigator), or 0. Targets are kept clear of it.
export function stickyChromeHeight(main: HTMLElement): number {
  let height = 0;
  for (const node of main.querySelectorAll<HTMLElement>("[data-sticky-chrome]")) {
    if (getComputedStyle(node).position !== "sticky") continue;
    height = Math.max(height, node.getBoundingClientRect().height);
  }
  return height;
}

// The engine's fullWidth.topPadding for this screen: keeps the card below
// any sticky chrome.
export function tourTopPadding(main: HTMLElement | null): number {
  return (main ? stickyChromeHeight(main) : 0) + CARD_TOP_PADDING;
}

function isInsideSticky(target: HTMLElement, main: HTMLElement): boolean {
  for (let el: HTMLElement | null = target; el && el !== main; el = el.parentElement) {
    if (getComputedStyle(el).position === "sticky") return true;
  }
  return false;
}

// How far to scroll <main> (px, positive = down) for this target, clamped
// to what <main> can scroll. Returns 0 for a target that doesn't move when
// <main> scrolls: one outside <main> (the header's Menu and Home) or one
// inside sticky chrome.
export function scrollDeltaFor(
  target: HTMLElement,
  main: HTMLElement,
  cardHeight: number,
): number {
  if (!main.contains(target) || isInsideSticky(target, main)) return 0;
  const tr = target.getBoundingClientRect();
  const mr = main.getBoundingClientRect();
  const sticky = stickyChromeHeight(main);
  const topPadding = sticky + CARD_TOP_PADDING;
  const highlightHeight = tr.height + 2 * SPOTLIGHT_PADDING;
  // The library's rule for a target too tall to fit with the card: the card
  // is then pinned at the top, over the target.
  const tooTall =
    highlightHeight > mr.height - (topPadding + cardHeight + CARD_GAP) - CARD_BOTTOM_PADDING;
  let from: number;
  let want: number;
  if (tooTall) {
    // The target's first line lands just under the pinned card.
    from = tr.top;
    want = mr.top + topPadding + cardHeight + CARD_GAP + SPOTLIGHT_PADDING;
  } else {
    const visibleTop = mr.top + sticky;
    from = tr.top + tr.height / 2;
    want = visibleTop + (mr.bottom - visibleTop) * TARGET_POSITION;
    // A long target centered there can start above the visible area, with
    // its highlight's top edge out of sight. Scroll less, so the highlight
    // starts CARD_TOP_PADDING below the top. (The prototype doesn't do this.)
    const highestTop = topPadding + SPOTLIGHT_PADDING;
    const topAfter = tr.top - (from - want);
    if (topAfter < mr.top + highestTop) want = from - (tr.top - (mr.top + highestTop));
  }
  const maxScroll = main.scrollHeight - main.clientHeight;
  const newTop = Math.max(0, Math.min(maxScroll, main.scrollTop + (from - want)));
  return newTop - main.scrollTop;
}

// The pending animation frame, so a new scroll or the tour's end can stop
// one that is still running.
let frame: number | null = null;

// Stops a running tour scroll. The tour calls this whenever it ends, before
// it gives <main> its own scrolling back.
export function cancelTourScroll(): void {
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function animateScroll(main: HTMLElement, delta: number): void {
  const start = main.scrollTop;
  let startTime: number | null = null;
  const step = (time: number) => {
    if (startTime === null) startTime = time;
    const t = Math.min(1, (time - startTime) / SCROLL_MS);
    main.scrollTop = start + delta * easeInOutQuad(t);
    frame = t < 1 ? requestAnimationFrame(step) : null;
  };
  frame = requestAnimationFrame(step);
}

const NO_SCROLL: ScrollToTargetResult = { distance: 0, duration: 0 };

// The engine's scrollToTarget. It starts the scroll and tells the engine
// what it will do, so the spotlight and the card move to where the target
// will be at the same time as the scroll.
export function scrollToTourTarget(
  target: HTMLElement,
  ctx: ScrollToTargetContext,
): ScrollToTargetResult {
  cancelTourScroll();
  const main = scrollArea();
  if (!main) return NO_SCROLL;
  const cardHeight = ctx.getPopover()?.offsetHeight || FALLBACK_CARD_HEIGHT;
  const delta = scrollDeltaFor(target, main, cardHeight);
  if (Math.abs(delta) < 1) return NO_SCROLL;
  if (ctx.smooth) {
    animateScroll(main, delta);
    return { distance: delta, duration: SCROLL_MS };
  }
  main.scrollTop += delta;
  return { distance: delta, duration: 0 };
}
