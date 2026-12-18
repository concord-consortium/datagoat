// @vitest-environment jsdom
// The message goat's routine, against a mocked engine and driver: the plan,
// the calm and lively runs, the boom's shove and reaction, and the reset.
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
// A random() that returns the given values in turn.
const script = (...vals: number[]) => {
  let i = 0;
  return () => vals[i++];
};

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

function plan(over: Partial<import("./messageGoat").RoutinePlan> = {}) {
  return { opener: ["pronk1", "rear2"] as [string, string], jump: "jump3", butted: true,
           strike: "headbutt1", arc: "mid" as const, ...over };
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

describe("planRoutine", () => {
  it("picks two openers, a jump, a strike and an arc", () => {
    // draws: opener 1, opener 2, jump, butted?, strike, arc
    const p = M.planRoutine(script(0, 0.5, 0.5, 0.2, 0.9, 0.99));
    expect(p).toEqual({ opener: ["pronk1", "rear2"], jump: "jump4", butted: true, strike: "headbutt2", arc: "boom" });
    const q = M.planRoutine(script(0.9, 0.1, 0, 0.7, 0.5, 0.4));
    expect(q).toEqual({ opener: ["flehmen3", "pronk1"], jump: "jump1", butted: false, strike: "buck2", arc: "roll" });
  });

  it("never plays the same opener twice running", () => {
    const p = M.planRoutine(script(0.2, 0.2, 0.25, 0.5, 0, 0, 0));
    expect(p.opener).toEqual(["pronk2", "pronk3"]);
  });

  it("draws only from the pools", () => {
    for (let i = 0; i < 200; i++) {
      const p = M.planRoutine();
      expect(M.OPENER_POOL).toContain(p.opener[0]);
      expect(M.OPENER_POOL).toContain(p.opener[1]);
      expect(p.opener[0]).not.toBe(p.opener[1]);
      expect(p.jump).toMatch(/^jump[1-6]$/);
      expect(p.strike).toMatch(p.butted ? /^headbutt[12]$/ : /^buck[123]$/);
      expect(["mid", "roll", "boom"]).toContain(p.arc);
    }
  });
});

describe("strikeSeq", () => {
  it("is a jump and a headbutt, or a jump, a flip and a buck", () => {
    expect(M.strikeSeq(plan())).toEqual([{ move: "jump3" }, { move: "headbutt1" }]);
    expect(M.strikeSeq(plan({ butted: false, strike: "buck2" })))
      .toEqual([{ move: "jump3" }, { flip: true }, { move: "buck2" }]);
  });
});

describe("runCalm", () => {
  it("waits a beat, plays one calm move, then stands at rest", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    M.runCalm(svg);
    vi.advanceTimersByTime(999);
    expect(rig.play).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(played()).toHaveLength(1);
    expect(M.CALM_MOVES).toContain(played()[0]);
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
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const stop = M.runCalm(svg);
    vi.advanceTimersByTime(1000);
    expect(played()).toHaveLength(1);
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
});

describe("runLively", () => {
  it("plays the openers in order, then knocks the icon with the strike", () => {
    const parts = makeParts();
    M.runLively(parts, plan());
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
    M.runLively(parts, plan());
    finishMove(); finishMove();
    // icon right 274 - screen left 10 + icon width 24
    expect(parts.icon.style.getPropertyValue("--fly")).toBe("-288px");
    expect(parts.icon.classList.contains("fly-mid")).toBe(true);
  });

  it("drops a roll onto the accent line", () => {
    const parts = makeParts();
    M.runLively(parts, plan({ arc: "roll" }));
    finishMove(); finishMove();
    // line top 110 - icon bottom 64
    expect(parts.icon.style.getPropertyValue("--drop")).toBe("46px");
    expect(parts.icon.classList.contains("fly-roll")).toBe(true);
  });

  it("idles in place once the knock ends on a mid or roll arc", () => {
    const parts = makeParts();
    M.runLively(parts, plan());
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
    M.runLively(parts, plan({ arc: "boom" }));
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
    expect(played()[played().length - 1]).toMatch(/^flehmen[123]$/);
    finishMove();
    expect(vi.mocked(D.drive).mock.calls[0][0].noGait!()).toBe(true);
  });

  it("on a boom whose flight never starts, idles in place instead of freezing", () => {
    const parts = makeParts();
    M.runLively(parts, plan({ arc: "boom" }));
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
    M.runLively(parts, plan({ arc: "boom" }));
    finishMove(); finishMove();
    parts.icon.dispatchEvent(new Event("animationstart"));
    vi.mocked(D.knock).mock.calls[0][3]();
    vi.advanceTimersByTime(1050 * 0.62);
    expect(D.drive).not.toHaveBeenCalled();
    expect(played()[played().length - 1]).toBe("yes2");
  });

  it("reacts with yes3 after a buck", () => {
    const parts = makeParts();
    M.runLively(parts, plan({ arc: "boom", butted: false, strike: "buck1" }));
    finishMove(); finishMove();
    parts.icon.dispatchEvent(new Event("animationstart"));
    vi.advanceTimersByTime(1050 * 0.62 - 180);
    expect(played()[played().length - 1]).toBe("yes3");
  });

  it("does nothing under reduced motion", () => {
    vi.mocked(D.reduced).mockReturnValue(true);
    const parts = makeParts();
    M.runLively(parts, plan());
    vi.advanceTimersByTime(5000);
    expect(rig.play).not.toHaveBeenCalled();
    expect(D.knock).not.toHaveBeenCalled();
  });

  it("stops at once and undoes everything it changed", () => {
    const parts = makeParts();
    const stop = M.runLively(parts, plan({ arc: "boom" }));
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
    const stop = M.runLively(parts, plan());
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
    const stopOlder = M.runLively(older, plan());
    finishMove(); finishMove(); // the older one is knocking
    M.runLively(newer, plan({ arc: "roll" }));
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
    const stop = M.runLively(parts, plan());
    stop();
    finishMove();
    expect(played()).toEqual(["pronk1"]);
    expect(D.knock).not.toHaveBeenCalled();
  });

  it("stops early when the slide is gone", () => {
    let on = true;
    const parts = makeParts(() => on);
    M.runLively(parts, plan());
    on = false;
    finishMove();
    expect(played()).toEqual(["pronk1"]);
  });
});
