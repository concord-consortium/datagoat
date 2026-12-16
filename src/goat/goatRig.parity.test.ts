// @vitest-environment jsdom
// Checks that the TypeScript port moves the goat exactly as the prototype
// does. The prototype's engine code is kept unchanged in __fixtures__ and both
// are sampled side by side.
import { describe, expect, it } from "vitest";
import { GoatRig as Port } from "./goatRig";
import { GoatRig as Proto } from "./__fixtures__/goatRig.prototype.js";

const FRAMES = 121; // the prototype's own check uses 121 frames
const TOLERANCE = 1e-9;

const names = Object.keys(Proto.moves).sort();

// The fields a move carries besides its keys.
const META = ["dur", "loop", "blade", "group", "v", "label", "gait", "outro", "phase", "flicks", "floor"];

function comparePoses(name: string, t: number, a: Record<string, number>, b: Record<string, number>) {
  const channels = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const ch of channels) {
    const diff = Math.abs(a[ch] - b[ch]);
    if (!(diff <= TOLERANCE)) {
      throw new Error(`${name} at t=${t}: ${ch} is ${a[ch]} in the port, ${b[ch]} in the prototype`);
    }
  }
  return channels.size;
}

describe("goat engine parity with the prototype", () => {
  it("has the same moves", () => {
    expect(Object.keys(Port.moves).sort()).toEqual(names);
    expect(names.length).toBeGreaterThan(90);
  });

  it("has the same rest pose and overlays", () => {
    expect(Port.rest()).toEqual(Proto.rest());
    expect(Port.overlays).toEqual(Proto.overlays);
    expect(Port.SVG).toBe(Proto.SVG);
  });

  it.each(names)("%s matches at every frame", (name) => {
    const a = Port.moves[name];
    const b = Proto.moves[name];
    for (const f of META) expect(a[f], `${name}.${f}`).toEqual(b[f]);
    let channels = 0;
    for (let i = 0; i < FRAMES; i++) {
      const t = i / (FRAMES - 1);
      channels = comparePoses(name, t, Port.sample(a, t, Port.rest()), Proto.sample(b, t, Proto.rest()));
    }
    expect(channels).toBeGreaterThan(0);
  }, 30_000);

  // These four measure a hidden, rendered goat with getBoundingClientRect.
  // jsdom has no layout (every box is 0 x 0), so here they only show that both
  // versions run the same code to the same result. They can't catch a wrong
  // measurement; that needs a real browser.
  describe("measurements (no layout in jsdom)", () => {
    it.each(names)("airborne(%s) matches", (name) => {
      expect(Port.airborne(name)).toEqual(Proto.airborne(name));
    });
    it.each(["headbutt1", "headbutt2", "headbutt3"])("contact(%s) matches", (name) => {
      expect(Port.contact(name)).toEqual(Proto.contact(name));
    });
    it.each(["buck1", "buck2", "buck3"])("kick(%s) matches", (name) => {
      expect(Port.kick(name)).toEqual(Proto.kick(name));
    });
    const gaits = names.filter((n) => /^(walk|trot)\d/.test(n));
    it.each(gaits)("travel(%s) matches", (name) => {
      expect(Port.travel(name)).toEqual(Proto.travel(name));
    });
  });
});
