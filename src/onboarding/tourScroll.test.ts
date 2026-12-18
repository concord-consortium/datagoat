// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The tour goat. Its own tests are in src/goat/tourGoatDriver.test.ts.
const goat = vi.hoisted(() => ({
  crouchTourGoat: vi.fn((): { takeoff: number; fly: number } | null => null),
  flyTourGoat: vi.fn(),
  stopTourGoat: vi.fn(),
  armTourGoat: vi.fn(),
}));
vi.mock("../goat/tourGoatDriver", () => goat);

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
  const withCard = (smooth: boolean) => ({ smooth, getPopover: () => card, canDelay: true });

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
    expect(result).toEqual({ distance: 1000, duration: 420 });
    runFrame(0);
    expect(main.scrollTop).toBe(0);
    runFrame(210);
    expect(main.scrollTop).toBe(500);
    runFrame(420);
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
      canDelay: true,
    });
    expect(result.distance).toBe(900 - 330);
  });

  it("a new scroll stops the one still running", () => {
    const main = makeMain();
    scrollToTourTarget(addTarget(main, 5000, 40), withCard(true));
    runFrame(0);
    runFrame(210);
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
    runFrame(210);
    cancelTourScroll();
    runFrame(420);
    expect(main.scrollTop).toBe(500);
    expect(frames.size).toBe(0);
  });
});

describe("scrollToTourTarget with a jump", () => {
  const card = document.createElement("div");
  const smooth = { smooth: true, getPopover: () => card, canDelay: true };
  const JUMP = { takeoff: 280, fly: 450 };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    goat.crouchTourGoat.mockReset().mockReturnValue(JUMP);
    goat.flyTourGoat.mockClear();
    goat.stopTourGoat.mockClear();
    goat.armTourGoat.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it("holds everything for the crouch, then scrolls for as long as the goat is in the air", () => {
    const main = makeMain();
    const result = scrollToTourTarget(addTarget(main, 5000, 40), smooth, { jump: true });
    expect(result).toEqual({ distance: 1000, duration: 450, delay: 280 });
    expect(goat.crouchTourGoat).toHaveBeenCalledOnce();
    // Nothing moves during the crouch.
    vi.advanceTimersByTime(279);
    expect(frames.size).toBe(0);
    expect(goat.flyTourGoat).not.toHaveBeenCalled();
    // Takeoff: the scroll and the flight start together.
    vi.advanceTimersByTime(1);
    expect(goat.flyTourGoat).toHaveBeenCalledWith(450);
    runFrame(1000);
    runFrame(1225);
    expect(main.scrollTop).toBe(500);
    runFrame(1450);
    expect(main.scrollTop).toBe(1000);
  });

  it("still jumps to a target that needs no scroll, with no scroll", () => {
    const main = makeMain();
    // Middle at 292, where a target is wanted.
    const result = scrollToTourTarget(addTarget(main, 272, 40), smooth, { jump: true });
    expect(result).toEqual({ distance: 0, duration: 450, delay: 280 });
    vi.advanceTimersByTime(280);
    expect(goat.flyTourGoat).toHaveBeenCalledWith(450);
    expect(frames.size).toBe(0);
  });

  it("glides for 420ms with no delay when the jump never leaves the ground", () => {
    goat.crouchTourGoat.mockReturnValue(null);
    const main = makeMain();
    const result = scrollToTourTarget(addTarget(main, 5000, 40), smooth, { jump: true });
    expect(result).toEqual({ distance: 1000, duration: 420 });
    expect(goat.armTourGoat).toHaveBeenCalled();
  });

  it("doesn't jump when not asked to, and the goat idles again", () => {
    const main = makeMain();
    const result = scrollToTourTarget(addTarget(main, 5000, 40), smooth);
    expect(result).toEqual({ distance: 1000, duration: 420 });
    expect(goat.crouchTourGoat).not.toHaveBeenCalled();
    expect(goat.armTourGoat).toHaveBeenCalled();
  });

  it("doesn't jump when the engine won't honor a delay, and glides instead", () => {
    const main = makeMain();
    const result = scrollToTourTarget(addTarget(main, 5000, 40), { ...smooth, canDelay: false }, { jump: true });
    expect(result).toEqual({ distance: 1000, duration: 420 });
    expect(goat.crouchTourGoat).not.toHaveBeenCalled();
    expect(goat.armTourGoat).toHaveBeenCalled();
  });

  it("doesn't jump under reduced motion, and scrolls at once", () => {
    const main = makeMain();
    const result = scrollToTourTarget(addTarget(main, 5000, 40), { ...smooth, smooth: false }, { jump: true });
    expect(result).toEqual({ distance: 1000, duration: 0 });
    expect(goat.crouchTourGoat).not.toHaveBeenCalled();
    expect(main.scrollTop).toBe(1000);
  });

  it("cancelTourScroll during the crouch cancels the takeoff and stops the goat", () => {
    const main = makeMain();
    scrollToTourTarget(addTarget(main, 5000, 40), smooth, { jump: true });
    goat.stopTourGoat.mockClear();
    cancelTourScroll();
    expect(goat.stopTourGoat).toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(goat.flyTourGoat).not.toHaveBeenCalled();
    expect(frames.size).toBe(0);
  });

  it("cancelTourScroll in flight stops the scroll and the goat", () => {
    const main = makeMain();
    scrollToTourTarget(addTarget(main, 5000, 40), smooth, { jump: true });
    vi.advanceTimersByTime(280);
    runFrame(1000);
    runFrame(1225);
    goat.stopTourGoat.mockClear();
    cancelTourScroll();
    expect(goat.stopTourGoat).toHaveBeenCalled();
    runFrame(1450);
    expect(main.scrollTop).toBe(500);
  });

  it("a second jump during the crouch replaces the first", () => {
    const main = makeMain();
    scrollToTourTarget(addTarget(main, 5000, 40), smooth, { jump: true });
    vi.advanceTimersByTime(100);
    scrollToTourTarget(addTarget(main, 272, 40), smooth, { jump: true });
    vi.advanceTimersByTime(280);
    // Only the second takeoff happens, and it has no scroll.
    expect(goat.flyTourGoat).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
    expect(main.scrollTop).toBe(0);
  });
});
