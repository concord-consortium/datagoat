// @vitest-environment jsdom
// The goat driver, against a mocked engine: the move list grammar, the opening
// and idle, halting, the closing move and its knock, and reduced motion.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./goatRig", () => {
  const names = [
    "pronk1", "pronk3", "yes2", "backflip", "bleat", "blink", "mouth", "ear", "tail",
    "jump1", "jump2", "jump3", "headbutt1", "headbutt2", "headbutt3", "buck1", "buck2", "buck3",
    "scratch1", "scratch2", "scratch3", "rub1", "rub2", "rub3", "excited1", "excited2", "excited3",
  ];
  for (const g of ["walk1", "walk2", "walk3", "trot1", "trot2", "trot3"])
    for (let c = 1; c <= 6; c++) names.push(`${g}x${c}`);
  const moves: Record<string, { dur: number; keys: [] }> = {};
  for (const n of names) moves[n] = { dur: 1000, keys: [] };
  return {
    GoatRig: {
      moves,
      overlays: { blink: ["eye"], mouth: ["jaw"], ear: ["ear"], tail: ["tail"] },
      owns: vi.fn(() => []),
      play: vi.fn(),
      over: vi.fn(() => true),
      stop: vi.fn(),
      travel: vi.fn(),
      airborne: vi.fn(() => ({ takeoff: 200, land: 600, dur: 1000, flies: true })),
      contact: vi.fn(() => ({ at: 400, dur: 1000, reach: 10, nose: 0.9, headMid: 0.3 })),
      kick: vi.fn(() => ({ at: 500, touchAt: 300, dur: 1000, reach: 7, heel: 0.2, hoofMid: 0.6, hoofW: 4 })),
    },
  };
});

type Driver = typeof import("./coachGoat");
type Rig = typeof import("./goatRig")["GoatRig"];
let D: Driver;
let rig: Rig;

// The reduced-motion query, with listeners the test can fire.
let reduce = false;
let changeListeners: ((e: { matches: boolean }) => void)[] = [];
function setReduce(on: boolean, fire = false) {
  reduce = on;
  if (fire) changeListeners.forEach((l) => l({ matches: on }));
}

// The move names GoatRig.play was asked to play, in order.
const played = () => vi.mocked(rig.play).mock.calls.map((c) => c[0]);
// Ends the move that is playing now (calls its done callback).
function finishMove() {
  const calls = vi.mocked(rig.play).mock.calls;
  const done = calls[calls.length - 1][1];
  if (done) done();
}

function makeCard(key = "card") {
  const section = document.createElement("section");
  section.innerHTML = '<svg class="goat-svg"></svg><h2>Title</h2>';
  document.body.appendChild(section);
  const svg = section.querySelector("svg") as SVGSVGElement;
  const title = section.querySelector("h2") as HTMLElement;
  const leaping: boolean[] = [];
  const card = {
    key,
    svg: () => svg,
    live: () => section.isConnected,
    setLeaping: (on: boolean) => leaping.push(on),
  };
  return { card, svg, title, section, leaping };
}

beforeEach(async () => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
  reduce = false;
  changeListeners = [];
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        get matches() {
          return reduce && query.includes("reduce");
        },
        media: query,
        addEventListener: (_: string, l: (e: { matches: boolean }) => void) => changeListeners.push(l),
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  // jsdom has no canvas; the label's text box falls back to its line box.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.resetModules();
  D = await import("./coachGoat");
  rig = (await import("./goatRig")).GoatRig;
  vi.mocked(rig.play).mockClear();
  vi.mocked(rig.over).mockClear();
  vi.mocked(rig.stop).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("parseSeq", () => {
  it("reads move names, waits and flip", () => {
    expect(D.parseSeq("pronk1 1s pronk3")).toEqual([{ move: "pronk1" }, { wait: 1000 }, { move: "pronk3" }]);
    expect(D.parseSeq("jump1 flip buck2")).toEqual([{ move: "jump1" }, { flip: true }, { move: "buck2" }]);
    expect(D.parseSeq("250, 250ms 1.5s")).toEqual([{ wait: 250 }, { wait: 250 }, { wait: 1500 }]);
  });

  it("drops names that aren't moves, and reads nothing from an empty list", () => {
    expect(D.parseSeq("pronk1 nonsense")).toEqual([{ move: "pronk1" }]);
    expect(D.parseSeq("")).toEqual([]);
    expect(D.parseSeq(null)).toEqual([]);
  });
});

describe("randomCloser", () => {
  it("is a jump 1-3, then a headbutt 1-3, or a flip and a buck 1-3", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const c = D.randomCloser();
      expect(c).toMatch(/^jump[123] (headbutt[123]|flip buck[123])$/);
      seen.add(c);
    }
    // all 18 combinations come up
    expect(seen.size).toBe(18);
  });
});

describe("enter", () => {
  it("waits a beat at rest, plays the opening with its waits, then idles", () => {
    const { card, leaping } = makeCard();
    expect(D.enter(card, { opening: "pronk1 1s pronk3" })).toBe(true);
    expect(leaping).toEqual([false, true]); // reset, then lifted for the opening
    vi.advanceTimersByTime(999);
    expect(played()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(played()).toEqual(["pronk1"]);
    finishMove();
    vi.advanceTimersByTime(999);
    expect(played()).toEqual(["pronk1"]);
    vi.advanceTimersByTime(1);
    expect(played()).toEqual(["pronk1", "pronk3"]);
    finishMove();
    expect(leaping[leaping.length - 1]).toBe(false); // clipped again once the opening ends
    // a pause of 1-4s, then an idle activity
    vi.advanceTimersByTime(4000);
    expect(played()).toHaveLength(3);
    expect(played()[2]).toMatch(/^(walk|trot)[123]x[1-6]$|^(scratch|rub|excited)[123]$|^bleat$/);
  });

  it("does nothing without an opening move", () => {
    const { card } = makeCard();
    expect(D.enter(card, { opening: "" })).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(played()).toEqual([]);
  });

  it("stops by itself once the card is gone", () => {
    const { card, section } = makeCard();
    D.enter(card, { opening: "yes2" });
    section.remove();
    vi.advanceTimersByTime(10_000);
    expect(played()).toEqual([]);
  });
});

describe("halt", () => {
  it("clears every timer, so nothing more plays", () => {
    const { card } = makeCard();
    D.enter(card, { opening: "pronk1 1s pronk3" });
    vi.advanceTimersByTime(1000);
    finishMove(); // now in the 1s wait, with overlay timers running
    D.halt(card.key);
    const before = played().length;
    const flicks = vi.mocked(rig.over).mock.calls.length;
    vi.advanceTimersByTime(60_000);
    expect(played()).toHaveLength(before);
    expect(vi.mocked(rig.over).mock.calls).toHaveLength(flicks);
  });

  it("stops the idle too", () => {
    const { card } = makeCard();
    D.enter(card, { opening: "yes2" });
    vi.advanceTimersByTime(1000);
    finishMove();
    vi.advanceTimersByTime(4000); // into the idle
    D.halt(card.key);
    const before = played().length;
    vi.advanceTimersByTime(60_000);
    expect(played()).toHaveLength(before);
  });
});

describe("exit", () => {
  it("plays a random closer of the allowed kinds, then calls done", () => {
    for (let i = 0; i < 20; i++) {
      vi.mocked(rig.play).mockClear();
      const { card, title } = makeCard(`card${i}`);
      const done = vi.fn();
      expect(D.exit(card, { closing: "random", knock: { target: title, knocked: "k", soft: "s" } }, done)).toBe(true);
      finishMove(); // the jump
      finishMove(); // the strike
      expect(played().join(" ")).toMatch(/^jump[123] (headbutt[123]|buck[123])$/);
      expect(done).toHaveBeenCalledOnce();
    }
  });

  it("lifts the card's clipping and stops the entrance animation", () => {
    const { card, svg, leaping } = makeCard();
    D.exit(card, { closing: "jump1 headbutt1" }, () => {});
    expect(leaping).toEqual([true]);
    expect(svg.style.animation).toContain("none");
  });

  it("knocks the title at the headbutt's contact frame", () => {
    const { card, title } = makeCard();
    D.exit(card, { closing: "jump1 headbutt1", knock: { target: title, knocked: "k", soft: "s" } }, () => {});
    finishMove(); // the jump ends; the headbutt starts now
    vi.advanceTimersByTime(370); // contact is at 400ms, fired half a frame early
    expect(title.classList.contains("k")).toBe(false);
    vi.advanceTimersByTime(40);
    expect(title.classList.contains("k")).toBe(true);
    expect(title.classList.contains("s")).toBe(false);
    expect(title.style.getPropertyValue("--shove")).toBe("17px");
  });

  it("knocks softly for headbutt2", () => {
    const { card, title } = makeCard();
    D.exit(card, { closing: "jump1 headbutt2", knock: { target: title, knocked: "k", soft: "s" } }, () => {});
    finishMove();
    vi.advanceTimersByTime(500);
    expect(title.classList.contains("s")).toBe(true);
    expect(title.style.getPropertyValue("--shove")).toBe("7px");
  });

  it("knocks during a buck's kick, between first touch and full extension", () => {
    const { card, title } = makeCard();
    D.exit(card, { closing: "jump1 flip buck1", knock: { target: title, knocked: "k", soft: "s" } }, () => {});
    expect(rig.kick).toHaveBeenCalledWith("buck1");
    finishMove();
    // touchAt 300 + (500 - 300) * 0.25 = 350, fired half a frame early
    vi.advanceTimersByTime(320);
    expect(title.classList.contains("k")).toBe(false);
    vi.advanceTimersByTime(40);
    expect(title.classList.contains("k")).toBe(true);
  });

  it("calls done at once under reduced motion, with no move", () => {
    setReduce(true);
    const { card } = makeCard();
    const done = vi.fn();
    expect(D.exit(card, { closing: "random" }, done)).toBe(true);
    expect(done).toHaveBeenCalledOnce();
    expect(played()).toEqual([]);
  });

  it("returns false, without calling done, when there's nothing to play", () => {
    const { card } = makeCard();
    const done = vi.fn();
    expect(D.exit(card, { closing: "" }, done)).toBe(false);
    expect(done).not.toHaveBeenCalled();
  });
});

describe("knock", () => {
  // A target with no text, so its own rect is its text box.
  function makeTarget(left: number) {
    const target = document.createElement("span");
    document.body.appendChild(target);
    const rect = vi.spyOn(target, "getBoundingClientRect").mockReturnValue(
      { left, right: left + 24, top: 0, bottom: 20, width: 24, height: 20, x: left, y: 0, toJSON: () => ({}) } as DOMRect,
    );
    return { target, rect };
  }

  it("plays the moves, then calls done", () => {
    const { svg } = makeCard();
    const { target } = makeTarget(100);
    const done = vi.fn();
    D.knock(svg, D.parseSeq("jump1 headbutt1"), { target, knocked: "k", soft: "s" }, done);
    expect(played()).toEqual(["jump1"]);
    finishMove();
    expect(played()).toEqual(["jump1", "headbutt1"]);
    expect(done).not.toHaveBeenCalled();
    finishMove();
    expect(done).toHaveBeenCalledOnce();
  });

  it("travels to a given box instead of measuring the target", () => {
    const { svg } = makeCard();
    const { target, rect } = makeTarget(100);
    D.knock(svg, D.parseSeq("jump1 headbutt1"), { target, knocked: "k", soft: "s" }, () => {},
            { box: { left: 40, mid: 10 } });
    vi.advanceTimersByTime(700); // past the jump's landing
    expect(svg.style.transform).toBe("translate(40px,10px)");
    expect(rect).not.toHaveBeenCalled();
  });

  it("calls done at once under reduced motion, with no move", () => {
    setReduce(true);
    const { svg } = makeCard();
    const { target } = makeTarget(100);
    const done = vi.fn();
    D.knock(svg, D.parseSeq("jump1 headbutt1"), { target, knocked: "k", soft: "s" }, done);
    expect(done).toHaveBeenCalledOnce();
    expect(played()).toEqual([]);
  });

  it("returns a cancel that stops its own strike before the hit", () => {
    const { svg } = makeCard();
    const { target } = makeTarget(100);
    const cancel = D.knock(svg, D.parseSeq("jump1 headbutt1"), { target, knocked: "k", soft: "s" }, () => {});
    finishMove();
    cancel();
    vi.advanceTimersByTime(1000);
    expect(target.classList.contains("k")).toBe(false);
  });

  it("keeps striking when a coach card's close is aborted", () => {
    const { card } = makeCard("card");
    const { svg } = makeCard("message");
    const { target } = makeTarget(100);
    D.exit(card, { closing: "jump1 headbutt1" }, () => {});
    D.knock(svg, D.parseSeq("jump1 headbutt1"), { target, knocked: "k", soft: "s" }, () => {});
    finishMove(); // the knock's jump ends; its headbutt starts
    D.abort(card);
    D.enter(card, { opening: "yes2" });
    vi.advanceTimersByTime(410);
    expect(target.classList.contains("k")).toBe(true);
  });

  it("leaves a coach card's close striking when a knock is cancelled", () => {
    const { card, title } = makeCard("card");
    const { svg } = makeCard("message");
    const { target } = makeTarget(100);
    D.exit(card, { closing: "jump1 headbutt1", knock: { target: title, knocked: "k", soft: "s" } }, () => {});
    finishMove(); // the card's jump ends; its headbutt starts
    const cancel = D.knock(svg, D.parseSeq("jump1 headbutt1"), { target, knocked: "k", soft: "s" }, () => {});
    cancel();
    vi.advanceTimersByTime(410);
    expect(title.classList.contains("k")).toBe(true);
  });
});

describe("abort", () => {
  it("stops a closing move and undoes the knock, the travel and the clipping", () => {
    const { card, svg, title, leaping } = makeCard();
    const done = vi.fn();
    D.exit(card, { closing: "jump1 headbutt1", knock: { target: title, knocked: "k", soft: "s" } }, done);
    finishMove();
    vi.advanceTimersByTime(500);
    expect(title.classList.contains("k")).toBe(true);
    D.abort(card);
    expect(title.classList.contains("k")).toBe(false);
    expect(title.style.getPropertyValue("--shove")).toBe("");
    expect(svg.style.transform).toBe("");
    expect(leaping[leaping.length - 1]).toBe(false);
    expect(rig.stop).toHaveBeenCalledWith(svg); // so the move's done never fires
    vi.advanceTimersByTime(10_000);
    expect(done).not.toHaveBeenCalled();
  });

  // Timer ids and frame ids can be the same number, so each must be cancelled
  // only with its own function.
  it("cancels a pending wait only as a timer", () => {
    const { card } = makeCard();
    D.exit(card, { closing: "jump1 1s headbutt1" }, () => {});
    const setTimer = vi.spyOn(window, "setTimeout");
    finishMove(); // the jump ends; the wait starts
    const timer = setTimer.mock.results[setTimer.mock.results.length - 1].value;
    const clearTimer = vi.spyOn(window, "clearTimeout");
    const cancelFrame = vi.spyOn(window, "cancelAnimationFrame");
    D.abort(card);
    expect(clearTimer).toHaveBeenCalledWith(timer);
    expect(cancelFrame).not.toHaveBeenCalledWith(timer);
  });

  it("cancels a pending frame only as a frame", () => {
    const { card } = makeCard();
    const requestFrame = vi.spyOn(window, "requestAnimationFrame");
    D.exit(card, { closing: "jump1 headbutt1" }, () => {});
    vi.advanceTimersByTime(100);
    const frame = requestFrame.mock.results[requestFrame.mock.results.length - 1].value;
    const clearTimer = vi.spyOn(window, "clearTimeout");
    const cancelFrame = vi.spyOn(window, "cancelAnimationFrame");
    D.abort(card);
    expect(cancelFrame).toHaveBeenCalledWith(frame);
    expect(clearTimer).not.toHaveBeenCalledWith(frame);
  });

  it("keeps one frame pending at most, so abort can always cancel it", () => {
    const { card, svg } = makeCard();
    const requestFrame = vi.spyOn(window, "requestAnimationFrame");
    D.exit(card, { closing: "jump1 headbutt1" }, () => {});
    vi.advanceTimersByTime(100);
    const jumpFrame = requestFrame.mock.results[requestFrame.mock.results.length - 1].value;
    const cancelFrame = vi.spyOn(window, "cancelAnimationFrame");
    finishMove(); // the headbutt starts while the jump's next frame is pending
    expect(cancelFrame).toHaveBeenCalledWith(jumpFrame);
    D.abort(card);
    vi.advanceTimersByTime(1000);
    expect(svg.style.transform).toBe(""); // no frame ran after the abort
  });

  it("cancels nothing of a closing move that has finished", () => {
    const { card } = makeCard();
    const setTimer = vi.spyOn(window, "setTimeout");
    const requestFrame = vi.spyOn(window, "requestAnimationFrame");
    D.exit(card, { closing: "jump1 1s headbutt1" }, () => {});
    finishMove();
    vi.advanceTimersByTime(1000); // the wait
    finishMove();
    vi.advanceTimersByTime(2000); // the last move's frames run out
    const ids = [...setTimer.mock.results, ...requestFrame.mock.results].map((r) => r.value);
    const clearTimer = vi.spyOn(window, "clearTimeout");
    const cancelFrame = vi.spyOn(window, "cancelAnimationFrame");
    D.enter(card, { opening: "yes2" });
    for (const id of ids) {
      expect(clearTimer).not.toHaveBeenCalledWith(id);
      expect(cancelFrame).not.toHaveBeenCalledWith(id);
    }
  });
});

describe("reduced motion", () => {
  it("plays no opening or idle, and holds the rest pose", () => {
    setReduce(true);
    const { card, svg } = makeCard();
    expect(D.enter(card, { opening: "yes2" })).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(played()).toEqual([]);
    expect(rig.stop).toHaveBeenCalledWith(svg);
  });

  it("stops an idling goat at its rest pose when it turns on", () => {
    const { card, svg } = makeCard();
    D.enter(card, { opening: "yes2" });
    vi.advanceTimersByTime(1000);
    vi.mocked(rig.stop).mockClear();
    setReduce(true, true);
    expect(rig.stop).toHaveBeenCalledWith(svg);
    finishMove();
    vi.advanceTimersByTime(60_000);
    expect(played()).toEqual(["yes2"]);
  });

  it("finishes a closing card at once when it turns on", () => {
    const { card, title } = makeCard();
    const done = vi.fn();
    D.exit(card, { closing: "jump1 headbutt1", knock: { target: title, knocked: "k", soft: "s" } }, done);
    setReduce(true, true);
    expect(done).toHaveBeenCalledOnce();
  });

  it("stops a running knock when it turns on: undone, at rest, and done once", () => {
    const { svg } = makeCard();
    const target = document.createElement("span");
    document.body.appendChild(target);
    const done = vi.fn();
    D.knock(svg, D.parseSeq("jump1 headbutt1"), { target, knocked: "k", soft: "s" }, done);
    finishMove();
    vi.advanceTimersByTime(410);
    expect(target.classList.contains("k")).toBe(true);
    const transform = svg.style.transform;
    setReduce(true, true);
    expect(done).toHaveBeenCalledOnce();
    expect(rig.stop).toHaveBeenCalledWith(svg);
    expect(target.classList.contains("k")).toBe(false);
    expect(target.style.getPropertyValue("--shove")).toBe("");
    vi.advanceTimersByTime(1000);
    expect(svg.style.transform).toBe(transform); // no frame ran after the stop
    setReduce(false, true);
    setReduce(true, true);
    expect(done).toHaveBeenCalledOnce();
  });

  it("starts nothing when it turns off again", () => {
    const { card } = makeCard();
    D.enter(card, { opening: "yes2" });
    setReduce(true, true);
    setReduce(false, true);
    vi.advanceTimersByTime(60_000);
    expect(played()).toEqual([]);
  });
});
