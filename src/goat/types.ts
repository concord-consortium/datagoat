// Types for the goat engine. The engine is a port of plain JavaScript, so its
// internal objects stay loose; these types mark the boundaries.

// A pose: one number per joint channel (rootX, neck, kneeN, eye, ...).
export type Pose = Record<string, number>;

// A leg: "HN" (near hind), "HF" (far hind), "FN" (near front), "FF" (far front).
export type Leg = string;

// A point in rig units: [x, y].
export type Pt = number[];

// One keyframe: `t` is 0-1 of the move's length. The other keys are joint
// channels, plus engine bookkeeping such as `lin` (linear segment) and
// `_plant` (feet held at world points).
export interface GoatKey {
  t: number;
  lin?: number;
  _plant?: any;
  [channel: string]: any;
}

// A move: keyframes plus how long they last (ms). Other fields are engine
// bookkeeping (group, v, label, loop, blade, floor, gait, ...). Some moves
// have no group or label, so those stay loose.
export interface GoatMove {
  dur: number;
  keys: GoatKey[];
  loop?: boolean;
  blade?: number;
  [field: string]: any;
}

export type GoatMoves = Record<string, GoatMove>;

// When a move is off the ground (from `GoatRig.airborne`), in ms.
export interface Airborne {
  takeoff: number;
  land: number;
  dur: number;
  flies: boolean;
}
