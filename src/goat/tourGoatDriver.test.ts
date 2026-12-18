// @vitest-environment jsdom
// The tour goat: its idle, walking along the perch, facing, the jump's crouch
// and flight, and stopping. The engine and the card driver are mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reduce: false,
  drive: vi.fn(),
  halt: vi.fn(),
  play: vi.fn(),
  stop: vi.fn(),
  airborne: vi.fn(() => ({ takeoff: 280, land: 730, dur: 1100, flies: true })),
  travel: vi.fn((): number[] | null => null),
}));
vi.mock("./coachGoat", () => ({
  drive: mocks.drive,
  halt: mocks.halt,
  reduced: () => mocks.reduce,
}));
// The reduced-motion query, with listeners the test can fire. The driver binds
// its listener when it loads, so this is put in before that (vi.hoisted runs
// before the imports).
const motion = vi.hoisted(() => {
  const listeners: ((e: { matches: boolean }) => void)[] = [];
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener: (_: string, l: (e: { matches: boolean }) => void) => listeners.push(l),
      removeEventListener: () => {},
    }) as unknown as MediaQueryList;
  return { change: (matches: boolean) => listeners.forEach((l) => l({ matches })) };
});
vi.mock("./goatRig", () => ({
  GOAT_WIDTH: 56.25,
  GoatRig: { play: mocks.play, stop: mocks.stop, airborne: mocks.airborne, travel: mocks.travel },
}));

import css from "./TourGoat.module.css";
import {
  armTourGoat,
  attachTourGoat,
  crouchTourGoat,
  flyTourGoat,
  setTourGoatFacing,
  stopTourGoat,
} from "./tourGoatDriver";

// The perch at (perch.x, perch.y), its straight part `width` px wide, and the
// goat in it. jsdom has no layout, so the goat's painted box is its spot on the
// perch plus the offset the driver set.
const perch = { x: 0, y: 0, width: 300 };
let detach: () => void = () => {};
function mountGoat() {
  const strip = document.createElement("div");
  strip.style.setProperty("--coachmarks-perch-width", `${perch.width}px`);
  const host = document.createElement("div");
  Object.defineProperty(host, "offsetWidth", { value: 56 });
  host.getBoundingClientRect = () => {
    const m = /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(host.style.transform);
    const x = perch.x + (m ? parseFloat(m[1]) : 0);
    const y = perch.y + (m ? parseFloat(m[2]) : 0);
    return new DOMRect(x, y, 56, 47);
  };
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg") as SVGSVGElement;
  host.appendChild(svg);
  strip.appendChild(host);
  document.body.appendChild(strip);
  detach = attachTourGoat(host, svg);
  return { host, svg, strip };
}
const offset = (host: HTMLElement) => {
  const m = /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(host.style.transform);
  return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : { x: 0, y: 0 };
};
// The options of the last drive() call.
const driven = () => mocks.drive.mock.lastCall![0] as {
  key: string;
  lead: number;
  noGait: () => boolean;
  live: () => boolean;
  onActivity: (move: string, dur: number) => void;
  onPause: () => void;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  mocks.reduce = false;
  perch.x = 0;
  perch.y = 0;
  perch.width = 300;
  for (const f of [mocks.drive, mocks.halt, mocks.play, mocks.stop, mocks.travel]) f.mockClear();
  setTourGoatFacing(false);
});

afterEach(() => {
  detach();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("idle", () => {
  it("starts a second after the goat mounts, and only while it is in the page", () => {
    const { strip } = mountGoat();
    expect(driven()).toMatchObject({ key: "tour-goat", lead: 1000 });
    expect(driven().live()).toBe(true);
    strip.remove();
    expect(driven().live()).toBe(false);
  });

  it("walks only where the perch has room for it", () => {
    mountGoat();
    expect(driven().noGait()).toBe(false);
    perch.width = 56;
    detach();
    mountGoat();
    expect(driven().noGait()).toBe(true);
  });

  it("can be armed again, and stopped", () => {
    mountGoat();
    armTourGoat();
    expect(mocks.drive).toHaveBeenCalledTimes(2);
    stopTourGoat();
    expect(mocks.halt).toHaveBeenCalledWith("tour-goat");
  });
});

describe("walking", () => {
  it("moves along the edge with the gait's travel curve and turns at the end", () => {
    // The curve: the goat travels 4 goat widths over the clip.
    mocks.travel.mockReturnValue([0, 1, 2, 3, 4]);
    const { host } = mountGoat();
    driven().onActivity("walk1x2", 1000);
    expect(host.classList.contains(css.walking)).toBe(true);
    vi.advanceTimersByTime(100);
    expect(offset(host).x).toBeGreaterThan(0);
    // The band is (300 - 56) / 2 = 122 each way: it turns there.
    vi.advanceTimersByTime(500);
    expect(offset(host).x).toBeLessThanOrEqual(122);
    expect(host.classList.contains(css.faceLeft)).toBe(true);
    driven().onPause();
    expect(host.classList.contains(css.walking)).toBe(false);
  });

  it("doesn't walk for a move that isn't a gait", () => {
    mocks.travel.mockReturnValue([0, 1, 2]);
    const { host } = mountGoat();
    driven().onActivity("scratch1", 1000);
    vi.advanceTimersByTime(500);
    expect(host.style.transform).toBe("");
  });
});

describe("facing", () => {
  it("faces left for a step Back, and right again", () => {
    const { host } = mountGoat();
    setTourGoatFacing(true);
    expect(host.classList.contains(css.faceLeft)).toBe(true);
    setTourGoatFacing(false);
    expect(host.classList.contains(css.faceLeft)).toBe(false);
  });

  it("keeps the facing when the goat mounts again", () => {
    setTourGoatFacing(true);
    const { host } = mountGoat();
    expect(host.classList.contains(css.faceLeft)).toBe(true);
  });
});

describe("jumping", () => {
  it("crouches with a random jump, stopping the idle, and says when it takes off", () => {
    const { svg } = mountGoat();
    const air = crouchTourGoat();
    expect(air).toEqual({ takeoff: 280, fly: 450 });
    expect(mocks.halt).toHaveBeenCalledWith("tour-goat");
    expect(mocks.play.mock.lastCall![0]).toMatch(/^jump[1-6]$/);
    expect(mocks.play.mock.lastCall![2]).toBe(svg);
  });

  it("doesn't jump with no goat, under reduced motion, or for a jump that stays on the ground", () => {
    expect(crouchTourGoat()).toBeNull();
    mountGoat();
    mocks.reduce = true;
    expect(crouchTourGoat()).toBeNull();
    mocks.reduce = false;
    mocks.airborne.mockReturnValueOnce({ takeoff: 0, land: 1000, dur: 1000, flies: false });
    expect(crouchTourGoat()).toBeNull();
  });

  it("lands on the perch even when the perch moves a frame after takeoff", () => {
    const { host } = mountGoat();
    crouchTourGoat();
    flyTourGoat(450);
    // The library moves the perch in its own render, after takeoff.
    expect(offset(host)).toEqual({ x: 0, y: 0 });
    perch.x = 100;
    perch.y = -60;
    vi.advanceTimersByTime(16);
    // It is still painted near where it took off...
    const early = host.getBoundingClientRect();
    expect(early.left).toBeLessThan(10);
    expect(early.top).toBeGreaterThan(-10);
    // ...and flies to the perch, landing there with no offset.
    vi.advanceTimersByTime(225);
    const mid = host.getBoundingClientRect();
    expect(mid.left).toBeGreaterThan(30);
    expect(mid.left).toBeLessThan(70);
    vi.advanceTimersByTime(250);
    expect(host.style.transform).toBe("");
    expect(host.getBoundingClientRect().left).toBe(100);
  });

  it("idles again when the jump ends", () => {
    mountGoat();
    crouchTourGoat();
    mocks.drive.mockClear();
    const land = mocks.play.mock.lastCall![1] as () => void;
    land();
    expect(mocks.drive).toHaveBeenCalledOnce();
  });

  it("stopping it cancels the flight and the landing", () => {
    const { host } = mountGoat();
    crouchTourGoat();
    const land = mocks.play.mock.lastCall![1] as () => void;
    flyTourGoat(450);
    perch.x = 100;
    vi.advanceTimersByTime(100);
    stopTourGoat();
    const where = host.style.transform;
    vi.advanceTimersByTime(500);
    expect(host.style.transform).toBe(where);
    mocks.drive.mockClear();
    land();
    expect(mocks.drive).not.toHaveBeenCalled();
  });

  it("drops to the perch at rest if reduced motion turns on in flight", () => {
    const { host, svg } = mountGoat();
    crouchTourGoat();
    const land = mocks.play.mock.lastCall![1] as () => void;
    flyTourGoat(450);
    perch.x = 100;
    vi.advanceTimersByTime(100);
    // Turning it off does nothing.
    motion.change(false);
    expect(host.style.transform).not.toBe("");
    expect(mocks.stop).not.toHaveBeenCalled();
    motion.change(true);
    expect(host.style.transform).toBe("");
    expect(mocks.stop).toHaveBeenCalledWith(svg);
    expect(mocks.halt).toHaveBeenCalledWith("tour-goat");
    // The flight and the landing are stopped too.
    vi.advanceTimersByTime(500);
    expect(host.style.transform).toBe("");
    mocks.drive.mockClear();
    land();
    expect(mocks.drive).not.toHaveBeenCalled();
  });
});
