// @vitest-environment jsdom
// The shared frame loop: one requestAnimationFrame loop drives every mounted
// goat, stops when nothing plays, pauses while the tab is hidden, and forgets
// an unmounted goat.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GoatRig } from "./goatRig";

let frames: FrameRequestCallback[] = [];
let hidden = false;
let goats: SVGSVGElement[] = [];

function runFrame(now: number) {
  const queued = frames;
  frames = [];
  queued.forEach((cb) => cb(now));
}

function rootTransform(svg: SVGSVGElement) {
  return svg.querySelector('[data-bone="root"]')!.getAttribute("transform");
}

beforeEach(() => {
  frames = [];
  hidden = false;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    frames = [];
  });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  vi.spyOn(performance, "now").mockReturnValue(1000);
});

afterEach(() => {
  GoatRig.stop();
  goats.forEach((svg) => GoatRig.unmount(svg));
  goats = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function mountGoat() {
  const host = document.createElement("span");
  document.body.appendChild(host);
  const svg = GoatRig.mount(host);
  goats.push(svg);
  return svg;
}

describe("GoatRig frame loop", () => {
  it("mounts at the rest pose and does not start the loop", () => {
    const svg = mountGoat();
    expect(rootTransform(svg)).toContain("translate(0 0)");
    expect(frames).toHaveLength(0);
  });

  it("plays a move, then stops the loop and calls done when it ends", () => {
    const svg = mountGoat();
    const done = vi.fn();
    GoatRig.play("jump1", done, svg);
    expect(frames).toHaveLength(1);

    runFrame(1000 + GoatRig.moves.jump1.dur / 2);
    expect(rootTransform(svg)).not.toContain("translate(0 0)");
    expect(frames).toHaveLength(1);

    runFrame(1000 + GoatRig.moves.jump1.dur + 1);
    expect(done).toHaveBeenCalledTimes(1);
    expect(frames).toHaveLength(0);
  });

  it("starts the clock after a lazy clip's keys are built", () => {
    // A clip whose keys take 300ms to build.
    const jump = GoatRig.moves.jump1;
    const slow = { dur: jump.dur } as typeof jump;
    Object.defineProperty(slow, "keys", {
      configurable: true,
      get: () => {
        vi.mocked(performance.now).mockReturnValue(1300);
        return jump.keys;
      },
    });
    GoatRig.moves.slowJump = slow;
    try {
      const svg = mountGoat();
      GoatRig.play("slowJump", undefined, svg);
      runFrame(1300 + jump.dur * 0.3);
      // The pose 30% into the move, counted from when the keys were ready.
      const expected = mountGoat();
      GoatRig.applyPose(expected, GoatRig.sample(jump, 0.3, GoatRig.rest()));
      expect(rootTransform(svg)).toBe(rootTransform(expected));
    } finally {
      delete GoatRig.moves.slowJump;
    }
  });

  it("forgets an unmounted goat: no more frames, no done", () => {
    const svg = mountGoat();
    const done = vi.fn();
    GoatRig.play("jump1", done, svg);
    GoatRig.unmount(svg);
    const before = rootTransform(svg);

    runFrame(1000 + GoatRig.moves.jump1.dur / 2);
    expect(rootTransform(svg)).toBe(before);
    expect(frames).toHaveLength(0);

    runFrame(1000 + GoatRig.moves.jump1.dur + 1);
    expect(done).not.toHaveBeenCalled();
  });

  it("pauses while the tab is hidden and resumes when it is shown", () => {
    const svg = mountGoat();
    GoatRig.play("jump1", undefined, svg);
    hidden = true;
    const before = rootTransform(svg);

    runFrame(1000 + GoatRig.moves.jump1.dur / 2);
    expect(rootTransform(svg)).toBe(before);
    expect(frames).toHaveLength(0);

    // A visibilitychange while still hidden starts nothing.
    document.dispatchEvent(new Event("visibilitychange"));
    expect(frames).toHaveLength(0);

    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(frames).toHaveLength(1);
    runFrame(1000 + GoatRig.moves.jump1.dur / 2);
    expect(rootTransform(svg)).not.toBe(before);
  });

  it("does not restart the loop on show when nothing is playing", () => {
    mountGoat();
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(frames).toHaveLength(0);
  });
});
