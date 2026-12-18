// @vitest-environment jsdom
// The message goat's routine, against a mocked engine and driver: the calm and
// lively runs, the boom's shove and reaction, and the reset.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./goatRig", () => {
  const names = [
    "pronk1", "pronk2", "pronk3", "rear1", "rear2", "rear3", "flehmen1", "flehmen2", "flehmen3",
    "jump1", "jump2", "jump3", "jump4", "jump5", "jump6", "headbutt1", "headbutt2", "buck1", "buck2", "buck3",
    "yes2", "yes3", "scratch1", "scratch2", "scratch3", "rub1", "rub2", "rub3", "eat1", "eat2", "bleat",
  ];
  const moves: Record<string, { dur: number; keys: [] }> = {};
  for (const n of names) moves[n] = { dur: 1000, keys: [] };
  return { GoatRig: { moves, play: vi.fn(), stop: vi.fn() } };
});

vi.mock("./coachGoat", () => ({
  drive: vi.fn(() => true),
  halt: vi.fn(),
  knock: vi.fn(),
  reduced: vi.fn(() => false),
}));

type Mod = typeof import("./messageGoat");
type Rig = typeof import("./goatRig")["GoatRig"];
type Driver = typeof import("./coachGoat");
let M: Mod;
let rig: Rig;
let D: Driver;
let cancelKnock: ReturnType<typeof vi.fn>;

const played = () => vi.mocked(rig.play).mock.calls.map((c) => c[0]);
// Ends the move that is playing now (calls its done callback).
function finishMove() {
  const calls = vi.mocked(rig.play).mock.calls;
  const done = calls[calls.length - 1][1];
  if (done) done();
}
// Math.random returns these in turn. A lively run draws its plan up front:
// opener 1, opener 2 (again while it repeats opener 1), jump, headbutt or buck,
// strike, arc. A boom draws its flehmen later.
function randoms(...vals: number[]) {
  let i = 0;
  vi.spyOn(Math, "random").mockImplementation(() => {
    if (i >= vals.length) throw new Error("unscripted Math.random draw");
    return vals[i++];
  });
}
const ARC = { mid: 0, roll: 0.4, boom: 0.9 };
// pronk1, rear2, jump3, headbutt1, then the arc.
const headbutt = (arc: keyof typeof ARC = "mid") => [0, 0.45, 0.4, 0.2, 0, ARC[arc]];
// pronk1, rear2, jump3, flip and buck1, then the arc.
const buck = (arc: keyof typeof ARC = "mid") => [0, 0.45, 0.4, 0.7, 0, ARC[arc]];

const classes = {
  knocked: "knocked",
  soft: "soft",
  shoved: "shoved",
  arcs: { mid: "fly-mid", roll: "fly-roll", boom: "fly-boom" },
};

function rect(left: number, top: number, width: number, height: number) {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} } as DOMRect;
}

function makeParts(live = () => true, key = "message-goat") {
  const screen = document.createElement("div");
  screen.innerHTML =
    '<span class="icon"><svg></svg></span><span class="host"><svg class="goat"><path></path></svg></span>' +
    '<div class="line"></div>';
  document.body.appendChild(screen);
  const icon = screen.querySelector(".icon") as HTMLElement;
  const host = screen.querySelector(".host") as HTMLElement;
  const svg = screen.querySelector(".goat") as SVGSVGElement;
  const accentLine = screen.querySelector(".line") as HTMLElement;
  vi.spyOn(screen, "getBoundingClientRect").mockReturnValue(rect(10, 0, 360, 100));
  vi.spyOn(icon, "getBoundingClientRect").mockReturnValue(rect(250, 40, 24, 24));
  vi.spyOn(host, "getBoundingClientRect").mockReturnValue(rect(286, 32, 48, 40));
  vi.spyOn(svg, "getBoundingClientRect").mockReturnValue(rect(286, 32, 48, 40));
  vi.spyOn(svg.querySelector("path")!, "getBoundingClientRect").mockReturnValue(rect(290, 34, 40, 36));
  vi.spyOn(accentLine, "getBoundingClientRect").mockReturnValue(rect(0, 110, 400, 2));
  return { key, svg, host, icon, screen, accentLine, classes, live };
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  M = await import("./messageGoat");
  rig = (await import("./goatRig")).GoatRig;
  D = await import("./coachGoat");
  vi.mocked(rig.play).mockClear();
  vi.mocked(rig.stop).mockClear();
  for (const f of [D.drive, D.halt, D.knock]) vi.mocked(f).mockClear();
  vi.mocked(D.reduced).mockReturnValue(false);
  cancelKnock = vi.fn();
  vi.mocked(D.knock).mockReturnValue(cancelKnock as () => void);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("the lively plan", () => {
  function knockSeq() {
    return vi.mocked(D.knock).mock.calls[0][1];
  }

  it("plays two openers, then a jump and a headbutt, or a jump, a flip and a buck, on a random arc", () => {
    const first = makeParts();
    randoms(0, 0.5, 0.5, 0.2, 0.9, 0.99);
    M.runLively(first);
    finishMove(); finishMove();
    expect(played()).toEqual(["pronk1", "rear2"]);
    expect(knockSeq()).toEqual([{ move: "jump4" }, { move: "headbutt2" }]);
    expect(first.icon.classList.contains("fly-boom")).toBe(true);

    vi.mocked(rig.play).mockClear();
    vi.mocked(D.knock).mockClear();
    const second = makeParts();
    randoms(0.9, 0.1, 0, 0.7, 0.5, 0.4);
    M.runLively(second);
    finishMove(); finishMove();
    expect(played()).toEqual(["flehmen3", "pronk1"]);
    expect(knockSeq()).toEqual([{ move: "jump1" }, { flip: true }, { move: "buck2" }]);
    expect(second.icon.classList.contains("fly-roll")).toBe(true);
  });

  it("never plays the same opener twice running", () => {
    randoms(0.2, 0.2, 0.25, 0.5, 0, 0, 0);
    M.runLively(makeParts());
    finishMove();
    expect(played()).toEqual(["pronk2", "pronk3"]);
  });

  it("draws only from the pools", () => {
    const openers = ["pronk1", "pronk2", "pronk3", "rear1", "rear2", "rear3", "flehmen1", "flehmen2", "flehmen3"];
    for (let i = 0; i < 100; i++) {
      vi.mocked(rig.play).mockClear();
      vi.mocked(D.knock).mockClear();
      const parts = makeParts();
      const stop = M.runLively(parts);
      finishMove(); finishMove();
      const [m1, m2] = played();
      expect(openers).toContain(m1);
      expect(openers).toContain(m2);
      expect(m1).not.toBe(m2);
      const seq = knockSeq();
      expect(seq[0].move).toMatch(/^jump[1-6]$/);
      if (seq.length === 2) expect(seq[1].move).toMatch(/^headbutt[12]$/);
      else {
        expect(seq[1]).toEqual({ flip: true });
        expect(seq[2].move).toMatch(/^buck[123]$/);
      }
      expect(["fly-mid", "fly-roll", "fly-boom"].filter((c) => parts.icon.classList.contains(c))).toHaveLength(1);
      stop();
    }
  });
});

describe("runCalm", () => {
  it("waits a beat, plays one calm move, then stands at rest", () => {
    randoms(0.99);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    M.runCalm(svg);
    vi.advanceTimersByTime(999);
    expect(rig.play).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(played()).toEqual(["bleat"]);
    expect(rig.stop).not.toHaveBeenCalled();
    finishMove();
    expect(rig.stop).toHaveBeenCalledWith(svg);
  });

  it("stops before the move when told to", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const stop = M.runCalm(svg);
    stop();
    vi.advanceTimersByTime(5000);
    expect(rig.play).not.toHaveBeenCalled();
  });

  it("stops the move and stands at rest when stopped mid-move", () => {
    randoms(0);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const stop = M.runCalm(svg);
    vi.advanceTimersByTime(1000);
    expect(played()).toEqual(["scratch1"]);
    stop();
    expect(rig.stop).toHaveBeenCalledWith(svg);
    stop();
    expect(rig.stop).toHaveBeenCalledOnce();
  });

  it("does nothing under reduced motion", () => {
    vi.mocked(D.reduced).mockReturnValue(true);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    M.runCalm(svg);
    vi.advanceTimersByTime(5000);
    expect(rig.play).not.toHaveBeenCalled();
  });

  it("plays nothing if reduced motion turns on during the beat", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    M.runCalm(svg);
    vi.advanceTimersByTime(500);
    vi.mocked(D.reduced).mockReturnValue(true);
    vi.advanceTimersByTime(5000);
    expect(rig.play).not.toHaveBeenCalled();
  });
});

describe("runLively", () => {
  it("plays the openers in order, then knocks the icon with the strike", () => {
    const parts = makeParts();
    randoms(...headbutt());
    M.runLively(parts);
    expect(played()).toEqual(["pronk1"]);
    finishMove();
    expect(played()).toEqual(["pronk1", "rear2"]);
    expect(D.knock).not.toHaveBeenCalled();
    finishMove();
    const [svg, seq, target, , opts] = vi.mocked(D.knock).mock.calls[0];
    expect(svg).toBe(parts.svg);
    expect(seq).toEqual([{ move: "jump3" }, { move: "headbutt1" }]);
    expect(target).toEqual({ target: parts.icon, knocked: "knocked", soft: "soft" });
    // the icon reflected about the host's centre (310): 2*310 - 274 = 346
    expect(opts).toEqual({ box: { left: 346, mid: 52 } });
  });

  it("measures the flight and marks the arc", () => {
    const parts = makeParts();
    randoms(...headbutt());
    M.runLively(parts);
    finishMove(); finishMove();
    // icon right 274 - screen left 10 + icon width 24
    expect(parts.icon.style.getPropertyValue("--fly")).toBe("-288px");
    expect(parts.icon.classList.contains("fly-mid")).toBe(true);
  });

  it("drops a roll onto the accent line", () => {
    const parts = makeParts();
    randoms(...headbutt("roll"));
    M.runLively(parts);
    finishMove(); finishMove();
    // line top 110 - icon bottom 64
    expect(parts.icon.style.getPropertyValue("--drop")).toBe("46px");
    expect(parts.icon.classList.contains("fly-roll")).toBe(true);
  });

  it("idles in place once the knock ends on a mid or roll arc", () => {
    const parts = makeParts();
    randoms(...headbutt());
    M.runLively(parts);
    finishMove(); finishMove();
    vi.mocked(D.knock).mock.calls[0][3]();
    const o = vi.mocked(D.drive).mock.calls[0][0];
    expect(o.key).toBe("message-goat");
    expect(o.svg).toBe(parts.svg);
    expect(o.noGait!()).toBe(true);
    expect(o.lead).toBe(0);
  });

  it("on a boom, shoves the goat at impact and reacts with a yes and a flehmen", () => {
    const parts = makeParts();
    randoms(...headbutt("boom"), 0.5);
    M.runLively(parts);
    finishMove(); finishMove();
    vi.mocked(D.knock).mock.calls[0][3]();
    expect(D.drive).not.toHaveBeenCalled(); // the reaction owns him
    // the svg's own animation is not the icon's flight
    parts.icon.querySelector("svg")!.dispatchEvent(new Event("animationstart", { bubbles: true }));
    expect(parts.icon.style.getPropertyValue("--boom-hit")).toBe("");
    parts.icon.dispatchEvent(new Event("animationstart"));
    // ink left 290 - icon right 274
    expect(parts.icon.style.getPropertyValue("--boom-hit")).toBe("16px");
    vi.advanceTimersByTime(1050 * 0.62 - 180 - 1);
    expect(played()).not.toContain("yes2");
    vi.advanceTimersByTime(1);
    expect(played()[played().length - 1]).toBe("yes2");
    vi.advanceTimersByTime(180);
    expect(parts.host.classList.contains("shoved")).toBe(true);
    vi.advanceTimersByTime(520);
    expect(parts.host.classList.contains("shoved")).toBe(false);
    expect(parts.host.style.transform).toBe("translateX(9.5%) scaleX(-1)");
    finishMove();
    expect(played()[played().length - 1]).toBe("flehmen2");
    finishMove();
    expect(vi.mocked(D.drive).mock.calls[0][0].noGait!()).toBe(true);
  });

  it("on a boom whose flight never starts, idles in place instead of freezing", () => {
    const parts = makeParts();
    randoms(...headbutt("boom"));
    M.runLively(parts);
    finishMove(); finishMove();
    vi.mocked(D.knock).mock.calls[0][3]();
    vi.advanceTimersByTime(1050 * 0.62 - 1);
    expect(D.drive).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(vi.mocked(D.drive).mock.calls[0][0].noGait!()).toBe(true);
    // a flight that starts this late doesn't start the reaction on top of the idle
    parts.icon.dispatchEvent(new Event("animationstart"));
    vi.advanceTimersByTime(5000);
    expect(played()).not.toContain("yes2");
    expect(parts.host.classList.contains("shoved")).toBe(false);
  });

  it("doesn't fall back to the idle once the boom's flight has started", () => {
    const parts = makeParts();
    randoms(...headbutt("boom"));
    M.runLively(parts);
    finishMove(); finishMove();
    parts.icon.dispatchEvent(new Event("animationstart"));
    vi.mocked(D.knock).mock.calls[0][3]();
    vi.advanceTimersByTime(1050 * 0.62);
    expect(D.drive).not.toHaveBeenCalled();
    expect(played()[played().length - 1]).toBe("yes2");
  });

  it("reacts with yes3 after a buck", () => {
    const parts = makeParts();
    randoms(...buck("boom"));
    M.runLively(parts);
    finishMove(); finishMove();
    parts.icon.dispatchEvent(new Event("animationstart"));
    vi.advanceTimersByTime(1050 * 0.62 - 180);
    expect(played()[played().length - 1]).toBe("yes3");
  });

  it("does nothing under reduced motion", () => {
    vi.mocked(D.reduced).mockReturnValue(true);
    const parts = makeParts();
    randoms(...headbutt());
    M.runLively(parts);
    vi.advanceTimersByTime(5000);
    expect(rig.play).not.toHaveBeenCalled();
    expect(D.knock).not.toHaveBeenCalled();
  });

  it("plays no further move once reduced motion turns on during the openers", () => {
    randoms(...headbutt("boom"));
    M.runLively(makeParts());
    vi.mocked(D.reduced).mockReturnValue(true);
    finishMove();
    expect(played()).toEqual(["pronk1"]);
    expect(D.knock).not.toHaveBeenCalled();
  });

  it("skips the boom's shove and reaction once reduced motion turns on mid-flight", () => {
    const parts = makeParts();
    randoms(...headbutt("boom"));
    M.runLively(parts);
    finishMove(); finishMove();
    parts.icon.dispatchEvent(new Event("animationstart"));
    vi.mocked(D.reduced).mockReturnValue(true);
    vi.advanceTimersByTime(5000);
    expect(played()).toEqual(["pronk1", "rear2"]);
    expect(parts.host.classList.contains("shoved")).toBe(false);
    expect(parts.host.style.transform).toBe("");
    vi.mocked(D.knock).mock.calls[0][3]();
    vi.advanceTimersByTime(5000);
    expect(D.drive).not.toHaveBeenCalled();
  });

  it("stops at once and undoes everything it changed", () => {
    const parts = makeParts();
    randoms(...headbutt("boom"));
    const stop = M.runLively(parts);
    finishMove(); finishMove();
    parts.icon.classList.add("knocked", "soft");
    parts.icon.style.setProperty("--shove", "17px");
    parts.svg.style.transform = "translate(3px,4px)";
    parts.svg.style.animation = "none";
    parts.icon.dispatchEvent(new Event("animationstart"));
    vi.advanceTimersByTime(1050 * 0.62 + 100);
    expect(parts.host.classList.contains("shoved")).toBe(true);
    const playsBefore = played().length;
    stop();
    expect(parts.icon.classList.contains("knocked")).toBe(false);
    expect(parts.icon.classList.contains("soft")).toBe(false);
    expect(parts.icon.classList.contains("fly-boom")).toBe(false);
    for (const p of ["--fly", "--drop", "--boom-hit", "--shove"]) expect(parts.icon.style.getPropertyValue(p)).toBe("");
    expect(parts.host.classList.contains("shoved")).toBe(false);
    expect(parts.host.style.transform).toBe("");
    expect(parts.svg.style.transform).toBe("");
    expect(parts.svg.style.animation).toBe("");
    expect(D.halt).toHaveBeenCalledWith("message-goat");
    expect(cancelKnock).toHaveBeenCalledOnce();
    expect(rig.stop).toHaveBeenCalledWith(parts.svg);
    // nothing late fires
    vi.advanceTimersByTime(5000);
    expect(parts.host.style.transform).toBe("");
    finishMove();
    expect(played().length).toBe(playsBefore);
    expect(D.drive).not.toHaveBeenCalled();
  });

  it("resets only once, however often it is stopped", () => {
    const parts = makeParts();
    randoms(...headbutt());
    const stop = M.runLively(parts);
    finishMove(); finishMove();
    stop();
    parts.icon.classList.add("knocked");
    stop();
    expect(parts.icon.classList.contains("knocked")).toBe(true);
    expect(cancelKnock).toHaveBeenCalledOnce();
    expect(rig.stop).toHaveBeenCalledOnce();
  });

  it("stopping an older run after a newer one started still undoes the older one", () => {
    const older = makeParts(undefined, "older");
    const newer = makeParts(undefined, "newer");
    randoms(...headbutt());
    const stopOlder = M.runLively(older);
    finishMove(); finishMove(); // the older one is knocking
    randoms(...headbutt("roll"));
    M.runLively(newer);
    older.icon.classList.add("knocked");
    stopOlder();
    expect(older.icon.classList.contains("knocked")).toBe(false);
    expect(older.icon.classList.contains("fly-mid")).toBe(false);
    expect(cancelKnock).toHaveBeenCalledOnce();
    expect(D.halt).toHaveBeenCalledWith("older");
    expect(vi.mocked(rig.stop).mock.calls.map((c) => c[0])).toEqual([older.svg]);
    expect(vi.mocked(rig.stop).mock.calls[0][0]).toBe(older.svg);
    // the newer run carries on
    finishMove();
    expect(played()).toEqual(["pronk1", "rear2", "pronk1", "rear2"]);
  });

  it("ignores a late move end after it stops", () => {
    const parts = makeParts();
    randoms(...headbutt());
    const stop = M.runLively(parts);
    stop();
    finishMove();
    expect(played()).toEqual(["pronk1"]);
    expect(D.knock).not.toHaveBeenCalled();
  });

  it("stops early when the slide is gone", () => {
    let on = true;
    const parts = makeParts(() => on);
    randoms(...headbutt());
    M.runLively(parts);
    on = false;
    finishMove();
    expect(played()).toEqual(["pronk1"]);
  });
});
