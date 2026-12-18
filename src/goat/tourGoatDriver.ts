// The guided tour's goat. It stands on the spotlight's top edge (the coachmarks
// "perch"), idles there, walks along the edge where there's room, and jumps to
// the next step's spotlight on Next or Back.
//
// TourGoat renders in the coachmarks library's own React root, so it can't use
// the app's React context. It and the tour code talk through this module.
import { drive, halt, reduced } from "./coachGoat";
import { GOAT_WIDTH, GoatRig } from "./goatRig";
import css from "./TourGoat.module.css";

const KEY = "tour-goat";
const JUMPS = ["jump1", "jump2", "jump3", "jump4", "jump5", "jump6"];
// Speed of the walk along the edge. 1 = the gait's own speed, so the feet don't slide.
const SPEED_X = 1;

// The mounted goat: its wrapper (moved with transforms) and the rig's SVG.
let host: HTMLElement | null = null;
let svg: SVGSVGElement | null = null;
let faceLeft = false;

// The wrapper's offset from its spot on the perch (px). The walk moves x; a
// jump's flight moves both.
let ox = 0;
let oy = 0;
function applyOffset() {
  if (host) host.style.transform = ox || oy ? `translate(${ox}px, ${oy}px)` : "";
}

// ── mounting ──

// Called by TourGoat when the goat mounts. Returns the cleanup for unmount.
export function attachTourGoat(el: HTMLElement, rig: SVGSVGElement): () => void {
  host = el;
  svg = rig;
  ox = 0;
  oy = 0;
  applyOffset();
  el.classList.toggle(css.faceLeft, faceLeft);
  armTourGoat();
  return () => {
    if (host !== el) return;
    stopTourGoat();
    host = null;
    svg = null;
  };
}

// Faces the goat left (a step Back) or right.
export function setTourGoatFacing(left: boolean) {
  faceLeft = left;
  host?.classList.toggle(css.faceLeft, left);
}

// ── idle and walking ──

// How far the goat may walk each way from the middle of the perch (the straight
// part of the spotlight's top edge), or null when there's no room.
function band(): { min: number; max: number } | null {
  const perch = host?.parentElement;
  if (!host || !perch) return null;
  const width = parseFloat(getComputedStyle(perch).getPropertyValue("--coachmarks-perch-width"));
  const half = ((Number.isFinite(width) ? width : 0) - host.offsetWidth) / 2;
  return half > 0 ? { min: -half, max: half } : null;
}

// The idle starts a second after the goat lands on a step.
export function armTourGoat() {
  if (!host || !svg) return;
  stopTravel();
  const el = host;
  drive({
    key: KEY,
    svg: () => svg,
    lead: 1000,
    noGait: () => !band(), // nothing to walk along on a narrow target
    live: () => el.isConnected,
    onActivity: startTravel,
    onPause: stopTravel,
  });
}

// A gait walks in place, so the goat is moved along the edge by the gait's
// measured travel curve (GoatRig.travel), which keeps its feet from sliding.
let travelRaf = 0;
let travel: { t0: number; dur: number; gw: number; curve: number[]; p: number } | null = null;

function stopTravel() {
  if (travelRaf) cancelAnimationFrame(travelRaf);
  travelRaf = 0;
  travel = null;
  host?.classList.remove(css.walking);
}

function startTravel(move: string, dur: number) {
  stopTravel();
  if (!host || !band() || !/^(walk|trot)\d/.test(move)) return; // only gaits travel
  const curve = GoatRig.travel(move);
  if (!curve) return;
  travel = { t0: performance.now(), dur, gw: host.offsetWidth || GOAT_WIDTH, curve, p: 0 };
  host.classList.add(css.walking); // turns at the ends are instant, not the 0.2s about-face
  travelRaf = requestAnimationFrame(stepTravel);
}

function curveAt(c: number[], u: number) {
  const n = c.length - 1;
  const f = Math.max(0, Math.min(1, u)) * n;
  const i = Math.floor(f);
  return i >= n ? c[n] : c[i] + (c[i + 1] - c[i]) * (f - i);
}

function stepTravel(now: number) {
  const b = band();
  if (!travel || !host || !b) {
    stopTravel();
    return;
  }
  const u = (now - travel.t0) / travel.dur;
  if (u >= 1) {
    stopTravel();
    return;
  }
  // Move by the change since the last frame, so a turn mid-clip just reverses
  // the direction.
  const p = curveAt(travel.curve, u);
  const d = (p - travel.p) * travel.gw;
  travel.p = p;
  ox += (faceLeft ? -1 : 1) * d * SPEED_X;
  // Turn at the ends of the band.
  if (ox >= b.max) {
    ox = b.max;
    setTourGoatFacing(true);
  } else if (ox <= b.min) {
    ox = b.min;
    setTourGoatFacing(false);
  }
  applyOffset();
  travelRaf = requestAnimationFrame(stepTravel);
}

// ── jumping between steps ──

let jumpToken = 0;
let flightRaf = 0;

function jumpEase(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

// Starts a random jump where the goat stands: the crouch. Returns when it takes
// off and how long it is in the air (ms), or null when there is no jump to make
// (no goat, reduced motion, or a jump that never leaves the ground).
export function crouchTourGoat(): { takeoff: number; fly: number } | null {
  if (!host || !svg || reduced()) return null;
  const name = JUMPS[(Math.random() * JUMPS.length) | 0];
  const air = GoatRig.airborne(name);
  if (!air || !air.flies) return null;
  halt(KEY); // no idle move underneath the jump
  stopTravel();
  const token = ++jumpToken;
  GoatRig.play(
    name,
    () => {
      if (token !== jumpToken) return;
      stopFlight();
      ox = 0;
      oy = 0;
      applyOffset();
      armTourGoat(); // the idle resumes a second after it lands
    },
    svg,
  );
  return { takeoff: air.takeoff, fly: Math.max(1, air.land - air.takeoff) };
}

// At takeoff: flies the goat from where it is painted now to its spot on the
// perch, over `fly` ms. The perch is measured on every frame, because the
// library moves it in its own render after its own timer: until it has moved,
// the goat stays where it took off.
export function flyTourGoat(fly: number) {
  if (!host || reduced()) return;
  stopFlight();
  const el = host;
  const start = el.getBoundingClientRect(); // painted, offset included
  const t0 = performance.now();
  const step = (now: number) => {
    if (host !== el) return;
    const r = el.getBoundingClientRect();
    // The goat's spot on the perch: where it is painted, less its offset.
    const spotX = r.left - ox;
    const spotY = r.top - oy;
    const p = Math.min(1, (now - t0) / fly);
    const e = jumpEase(p);
    ox = (start.left - spotX) * (1 - e);
    oy = (start.top - spotY) * (1 - e);
    applyOffset();
    flightRaf = p < 1 ? requestAnimationFrame(step) : 0;
  };
  step(t0);
}

function stopFlight() {
  if (flightRaf) cancelAnimationFrame(flightRaf);
  flightRaf = 0;
}

// Stops everything the goat is doing on the tour's behalf: the idle, the walk,
// a jump's flight, and a jump's landing callback. The goat stays where it is
// on the perch, finishes the move it is playing, and starts nothing new.
export function stopTourGoat() {
  jumpToken++;
  halt(KEY);
  stopTravel();
  stopFlight();
}

// When motion becomes reduced, a goat in the air drops its offset and stands on
// its perch, at rest.
let watching = false;
function watchReduced() {
  if (watching || !window.matchMedia) return;
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (!mq?.addEventListener) return;
  watching = true;
  mq.addEventListener("change", (e) => {
    if (!e.matches) return;
    stopTourGoat();
    ox = 0;
    oy = 0;
    applyOffset();
    if (svg) GoatRig.stop(svg);
  });
}
if (typeof window !== "undefined") watchReduced();
