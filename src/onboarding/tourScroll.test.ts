// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelTourScroll,
  scrollDeltaFor,
  scrollToTourTarget,
  stickyChromeHeight,
  tourTopPadding,
} from "./tourScroll";

function stubRect(el: Element, top: number, height: number) {
  vi.spyOn(el, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, top, 300, height),
  );
}

// A <main> at viewport 100-700 (600px tall) that can scroll 1000px. jsdom
// has no layout, so its sizes and scrollTop are plain properties here.
function makeMain(): HTMLElement {
  const main = document.createElement("main");
  main.id = "main-content";
  document.body.appendChild(main);
  stubRect(main, 100, 600);
  Object.defineProperty(main, "scrollHeight", { value: 1600, configurable: true });
  Object.defineProperty(main, "clientHeight", { value: 600, configurable: true });
  let scrollTop = 0;
  Object.defineProperty(main, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (v: number) => {
      scrollTop = v;
    },
  });
  return main;
}

function addTarget(parent: HTMLElement, top: number, height: number): HTMLElement {
  const el = document.createElement("div");
  parent.appendChild(el);
  stubRect(el, top, height);
  return el;
}

// A manual animation-frame queue, so tests step through a scroll.
let frames: Map<number, FrameRequestCallback>;
let nextId: number;
function runFrame(time: number) {
  const pending = [...frames.entries()];
  frames.clear();
  for (const [, cb] of pending) cb(time);
}

beforeEach(() => {
  frames = new Map();
  nextId = 1;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    const id = nextId++;
    frames.set(id, cb);
    return id;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
    frames.delete(id);
  });
});

afterEach(() => {
  cancelTourScroll();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("scrollDeltaFor", () => {
  it("puts a target's middle about a third of the way down", () => {
    const main = makeMain();
    // Middle at 1020; wanted at 100 + 600 * 0.32 = 292.
    const target = addTarget(main, 1000, 40);
    expect(scrollDeltaFor(target, main, 150)).toBeCloseTo(1020 - 292);
  });

  it("clamps to the top and bottom of what <main> can scroll", () => {
    const main = makeMain();
    expect(scrollDeltaFor(addTarget(main, 120, 40), main, 150)).toBe(0);
    expect(scrollDeltaFor(addTarget(main, 5000, 40), main, 150)).toBe(1000);
  });

  it("puts the first line of a tall target just under the pinned card", () => {
    const main = makeMain();
    // 500px + 12px padding is too tall for 600 - (10 + 150 + 14) - 12.
    const target = addTarget(main, 900, 500);
    // Wanted at 100 + 10 + 150 + 14 + 6 = 280.
    expect(scrollDeltaFor(target, main, 150)).toBe(900 - 280);
  });

  it("keeps a long target's highlight inside the visible area", () => {
    const main = makeMain();
    // 400px tall: not too tall for the card (412 <= 600 - 174 - 12), but
    // centered at 292 it would start at 92, above <main>'s top (100). Its
    // highlight should start 10px down instead: target top at 100 + 16.
    const target = addTarget(main, 1000, 400);
    expect(scrollDeltaFor(target, main, 150)).toBe(1000 - 116);
  });

  it("doesn't scroll for a target outside <main>", () => {
    const main = makeMain();
    const header = document.createElement("header");
    document.body.appendChild(header);
    expect(scrollDeltaFor(addTarget(header, 20, 40), main, 150)).toBe(0);
  });

  it("doesn't scroll for a target inside sticky chrome", () => {
    const main = makeMain();
    const sticky = document.createElement("div");
    sticky.style.position = "sticky";
    main.appendChild(sticky);
    expect(scrollDeltaFor(addTarget(sticky, 900, 40), main, 150)).toBe(0);
  });

  it("keeps targets clear of the sticky chrome", () => {
    const main = makeMain();
    const nav = document.createElement("div");
    nav.setAttribute("data-sticky-chrome", "");
    nav.style.position = "sticky";
    main.appendChild(nav);
    stubRect(nav, 100, 60);
    expect(stickyChromeHeight(main)).toBe(60);
    expect(tourTopPadding(main)).toBe(70);
    // Visible area 160-700; wanted at 160 + 540 * 0.32 = 332.8.
    const target = addTarget(main, 1000, 40);
    expect(scrollDeltaFor(target, main, 150)).toBeCloseTo(1020 - 332.8);
  });
});

describe("scrollToTourTarget", () => {
  const card = document.createElement("div");
  const withCard = (smooth: boolean) => ({ smooth, getPopover: () => card });

  it("scrolls at once when not smooth, and says so", () => {
    const main = makeMain();
    const result = scrollToTourTarget(addTarget(main, 1000, 40), withCard(false));
    expect(main.scrollTop).toBeCloseTo(1020 - 292);
    expect(result.distance).toBeCloseTo(1020 - 292);
    expect(result.duration).toBe(0);
  });

  it("eases the scroll over several frames when smooth, and says how long it takes", () => {
    const main = makeMain();
    const result = scrollToTourTarget(addTarget(main, 5000, 40), withCard(true));
    expect(result).toEqual({ distance: 1000, duration: 500 });
    runFrame(0);
    expect(main.scrollTop).toBe(0);
    runFrame(250);
    expect(main.scrollTop).toBe(500);
    runFrame(500);
    expect(main.scrollTop).toBe(1000);
    expect(frames.size).toBe(0);
  });

  it("returns no scroll for a target that is already in place", () => {
    const main = makeMain();
    // Middle at 292, where a target is wanted.
    expect(scrollToTourTarget(addTarget(main, 272, 40), withCard(true))).toEqual({
      distance: 0,
      duration: 0,
    });
    expect(frames.size).toBe(0);
  });

  it("returns no scroll for a target outside <main>", () => {
    makeMain();
    const header = document.createElement("header");
    document.body.appendChild(header);
    expect(scrollToTourTarget(addTarget(header, 20, 40), withCard(true))).toEqual({
      distance: 0,
      duration: 0,
    });
  });

  it("allows for the card's height in a tall target", () => {
    const main = makeMain();
    const tall = document.createElement("div");
    Object.defineProperty(tall, "offsetHeight", { value: 200 });
    // Wanted at 100 + 10 + 200 + 14 + 6 = 330.
    const result = scrollToTourTarget(addTarget(main, 900, 500), {
      smooth: false,
      getPopover: () => tall,
    });
    expect(result.distance).toBe(900 - 330);
  });

  it("a new scroll stops the one still running", () => {
    const main = makeMain();
    scrollToTourTarget(addTarget(main, 5000, 40), withCard(true));
    runFrame(0);
    runFrame(250);
    expect(main.scrollTop).toBe(500);
    // The next target is already in place (its middle at 292): no new
    // scroll, and the old one must not keep moving <main>.
    scrollToTourTarget(addTarget(main, 272, 40), withCard(true));
    runFrame(500);
    expect(main.scrollTop).toBe(500);
    expect(frames.size).toBe(0);
  });

  it("cancelTourScroll stops a running scroll", () => {
    const main = makeMain();
    scrollToTourTarget(addTarget(main, 5000, 40), withCard(true));
    runFrame(0);
    runFrame(250);
    cancelTourScroll();
    runFrame(500);
    expect(main.scrollTop).toBe(500);
    expect(frames.size).toBe(0);
  });
});
