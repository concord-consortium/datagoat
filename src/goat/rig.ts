// The rig's joints, pivots and rest pose, applying a pose to a rendered goat,
// and the leg IK.
import type { Leg, Pose, Pt } from "./types";

/* Pivots (rest-pose coords) + slider ranges. Angles in degrees;
   positive = clockwise. For a leg that means the hoof swings BACK,
   negative swings it FORWARD; for the jaw positive opens the mouth. */
export var GOAT_PARAMS = [
  { key:'rootX',  label:'Goat ↔ (x)',      group:'Whole goat', min:-60, max:60, def:0 },
  { key:'rootY',  label:'Goat ↕ (y)',      group:'Whole goat', min:-60, max:30, def:0 },
  { key:'rootR',  label:'Goat tilt',       group:'Whole goat', min:-45, max:45, def:0, pivot:[70,105.5] },
  { key:'rear',   label:'Rear up (hind hooves)', group:'Whole goat', min:-60, max:20, def:0, pivot:[45,105.5] },
  { key:'spin',   label:'Spin (body centre)', group:'Whole goat', min:-1080, max:1080, def:0, pivot:[66,57] },
  { key:'bodyY',  label:'Body bob',        group:'Body',       min:-8,  max:8,  def:0, step:0.1 },
  { key:'body',   label:'Body lean',       group:'Body',       min:-25, max:25, def:0, pivot:[66,57] },
  { key:'tail',   label:'Tail',            group:'Body',       min:-40, max:40, def:0, pivot:[35.55,48.45] },
  { key:'neck',   label:'Neck',            group:'Head',       min:-40, max:50, def:0, pivot:[94,50] },
  { key:'head',   label:'Head',            group:'Head',       min:-40, max:50, def:0, pivot:[101.4,30.23] },
  { key:'ear',    label:'Ear',             group:'Head',       min:-40, max:40, def:0, pivot:[101.33,23.6] },
  { key:'jaw',    label:'Jaw (mouth)',     group:'Head',       min:-2,  max:35, def:0, pivot:[103.46,28.1] },
  { key:'tongue', label:'Tongue (curl)',   group:'Head',       min:-45, max:30, def:0, pivot:[107.35,30.26] },
  { key:'tongueOut', label:'Tongue out',  group:'Head',       min:0,   max:1,  def:0, step:0.01 },
  { key:'eye',    label:'Eye open',        group:'Head',       min:0,   max:1,  def:1, step:1, pivot:[108.95,20.71] },
  { key:'elbowN', label:'Front near: upper', group:'Legs',     min:-60, max:60, def:0, pivot:[81.96,61.46] },
  { key:'kneeN',  label:'Front near: lower', group:'Legs',     min:-20, max:90, def:0, pivot:[83.19,83.46] },
  { key:'elbowF', label:'Front far: upper',  group:'Legs',     min:-60, max:60, def:0, pivot:[91.73,61.46] },
  { key:'kneeF',  label:'Front far: lower',  group:'Legs',     min:-20, max:90, def:0, pivot:[92.96,83.46] },
  { key:'hipN',   label:'Hind near: upper',  group:'Legs',     min:-60, max:60, def:0, pivot:[42.61,64.35] },
  { key:'hockN',  label:'Hind near: lower',  group:'Legs',     min:-60, max:60, def:0, pivot:[37.09,80.16] },
  { key:'hipF',   label:'Hind far: upper',   group:'Legs',     min:-60, max:60, def:0, pivot:[55.26,64.35] },
  { key:'hockF',  label:'Hind far: lower',   group:'Legs',     min:-60, max:60, def:0, pivot:[48.87,80.16] },
  { key:'hoofFN', label:'Front near: hoof',  group:'Hooves',   min:-60, max:90, def:0, pivot:[82.3,99.61] },
  { key:'hoofFF', label:'Front far: hoof',   group:'Hooves',   min:-60, max:90, def:0, pivot:[92.07,99.61] },
  { key:'hoofHN', label:'Hind near: hoof',   group:'Hooves',   min:-60, max:90, def:0, pivot:[36.3,99] },
  { key:'hipNY',  label:'Hind near: hip ↕ (pelvis roll)',  group:'Legs', min:-4, max:4, def:0, step:0.1 },
  { key:'hipFY',  label:'Hind far: hip ↕ (pelvis roll)',   group:'Legs', min:-4, max:4, def:0, step:0.1 },
  { key:'elbowNY',label:'Front near: shoulder ↕ (blade)',  group:'Legs', min:-4, max:4, def:0, step:0.1 },
  { key:'elbowFY',label:'Front far: shoulder ↕ (blade)',   group:'Legs', min:-4, max:4, def:0, step:0.1 },
  { key:'hoofHF', label:'Hind far: hoof',    group:'Hooves',   min:-60, max:90, def:0, pivot:[48.04,99] }
];
export var P: Record<string, any> = {}; GOAT_PARAMS.forEach(function (p) { P[p.key] = p; });

export function restPose(): Pose { var o: Pose = {}; GOAT_PARAMS.forEach(function (p) { o[p.key] = p.def; }); return o; }

/* Apply a pose to one rendered goat. */
export function applyPose(svg: SVGSVGElement, pose: Pose) {
  // Set every matching bone: the far horn is a second data-bone="head" (see
  // data-ghost in the rig).
  function set(bone: string, t: string) {
    var gs = svg.querySelectorAll('[data-bone="' + bone + '"]');
    for (var i = 0; i < gs.length; i++) gs[i].setAttribute('transform', t);
  }
  function rot(k: string) { var pv = P[k].pivot; return 'rotate(' + pose[k] + ' ' + pv[0] + ' ' + pv[1] + ')'; }
  set('root', 'translate(' + pose.rootX + ' ' + pose.rootY + ') ' + rot('rootR') + ' ' + rot('rear') + ' ' + rot('spin'));
  set('body', 'translate(0 ' + pose.bodyY + ') ' + rot('body'));
  ['tail','neck','head','ear','jaw','kneeN','kneeF','hockN','hockF','hoofFN','hoofFF','hoofHN','hoofHF'].forEach(function (k) { set(k, rot(k)); });
  ['elbowN','elbowF','hipN','hipF'].forEach(function (k) { set(k, 'translate(0 ' + (pose[k + 'Y'] || 0) + ') ' + rot(k)); }); // pelvis roll / shoulder-blade slide
  // tongue slides out along the mouth line (up to 13 units), then curls about its root; negative curl = tip up
  var tg = P.tongue.pivot;
  set('tongue', 'translate(' + (13 * pose.tongueOut) + ' ' + (0.8 * pose.tongueOut) + ') rotate(' + pose.tongue + ' ' + tg[0] + ' ' + tg[1] + ')');
  // The eye swaps between two drawn shapes, open and closed. Below 0.5 counts as
  // closed, so moves that ramp `eye` from 1 to 0.08 and back still blink.
  var shut = pose.eye < 0.5;
  function show(bone: string, on: boolean) {
    var g = svg.querySelector<SVGElement>('[data-bone="' + bone + '"]');
    if (g) g.style.display = on ? '' : 'none';
  }
  show('eye', !shut); show('eyeclosed', shut);
}
export var LEG_OF: Record<string, string[]> = { HN:['hipN','hockN','hoofHN'], HF:['hipF','hockF','hoofHF'], FN:['elbowN','kneeN','hoofFN'], FF:['elbowF','kneeF','hoofFF'] };
/* ── 2-bone IK ──────────────────────────────────────────────────────────
   plant: { HN:[x,y], … } puts that leg's FETLOCK (hoof pivot) at a world
   point; the upper + lower angles are solved, then the hoof is levelled.
   Ground contact = fetlock at y 100.5 (sole at 105.5). Front knees fold
   back, hind hocks fold forward, matching the walk. */
export function rotPt(p: Pt, deg: number, c: Pt): Pt { var r = deg * Math.PI / 180, x = p[0]-c[0], y = p[1]-c[1];
  return [c[0] + x*Math.cos(r) - y*Math.sin(r), c[1] + x*Math.sin(r) + y*Math.cos(r)]; }
export var TOPY: Record<string, string> = { HN:'hipNY', HF:'hipFY', FN:'elbowNY', FF:'elbowFY' };
export function legTop(k: Pose, L: Leg) { var H = P[LEG_OF[L][0]].pivot; return bodyToWorld(k, [H[0], H[1] + (k[TOPY[L]] || 0)]); }
export function bodyToWorld(k: Pose, p: Pt) { // same order as applyPose: root → rootR → rear → bodyY → body
  p = rotPt(p, k.body, P.body.pivot); p = [p[0], p[1] + k.bodyY];
  p = rotPt(p, k.spin, P.spin.pivot); p = rotPt(p, k.rear, P.rear.pivot); p = rotPt(p, k.rootR, P.rootR.pivot);
  return [p[0] + k.rootX, p[1] + k.rootY];
}
export function wrap(a: number) { while (a > 180) a -= 360; while (a < -180) a += 360; return a; }
export function straightLower(L: Leg) { // lower-leg angle at which this leg is dead straight
  var j = LEG_OF[L], H = P[j[0]].pivot, Kp = P[j[1]].pivot, F = P[j[2]].pivot;
  return (Math.atan2(Kp[1]-H[1], Kp[0]-H[0]) - Math.atan2(F[1]-Kp[1], F[0]-Kp[0])) * 180 / Math.PI;
}
// How far a hip or shoulder may slide down to keep a planted foot on the ground.
export var REACH_DROP = 7;
export var reachBase: Record<string, number> = {};
// The blade fix. A goat's shoulder blade slides against its ribcage; the rig
// models this as elbowNY/elbowFY (hipNY/hipFY behind). With LEG_LEGACY = 0,
// solveLeg lets the top of a planted leg slide down (SLACK_FULL, then easing
// into SLACK_TAIL more) before the knee bends. A standing front leg is 99.8%
// extended, so without this a small body bob costs many degrees of knee.
// Only the moves in BLADE_MOVES are built this way; applied everywhere it would
// remove leg bends other moves rely on. LEG_LEGACY = 1 is the default solver.
export var LEG_LEGACY = 1; // 1 = the old solver; the default
export var SLACK_FULL = 2.5, SLACK_TAIL = 1;
// Other files change these three while they build some moves. A module can't
// assign to a variable it imports, so they call these setters.
export function setLegLegacy(v: number) { LEG_LEGACY = v; }
export function setSlack(full: number, tail: number) { SLACK_FULL = full; SLACK_TAIL = tail; }
export var standReach: Record<string, number> = {}; // how far each leg reaches just standing
export function standingReach(L: Leg) {
  if (standReach[L] === undefined) {
    var r = restPose(), T = legTop(r, L), F = fkFetlock(r, L);
    standReach[L] = Math.hypot(F[0] - T[0], F[1] - T[1]);
  }
  return standReach[L];
}
export function solveLeg(k: Pose, L: Leg, target: Pt, near?: number, noBlade?: boolean) {
  reachBase[L] = reachBase[L] === undefined ? 0 : reachBase[L]; // near: keep the bend closest to this lower-leg angle (no flipping mid-move)
  var j = LEG_OF[L], H = P[j[0]].pivot, Kp = P[j[1]].pivot, F = P[j[2]].pivot;
  var u0 = [Kp[0]-H[0], Kp[1]-H[1]], l0 = [F[0]-Kp[0], F[1]-Kp[1]];
  var L1 = Math.hypot(u0[0], u0[1]), L2 = Math.hypot(l0[0], l0[1]);
  // On the old solver, a foot already within 0.02 of its target is left alone.
  // Otherwise the wide soft zone below would bend a standing front leg a few
  // degrees for no reason. The new solver's narrow zone doesn't need this.
  var here = fkFetlock(k, L);
  if (LEG_LEGACY && Math.hypot(here[0] - target[0], here[1] - target[1]) < 0.02) return;
  var phi = k.rootR + k.rear + k.spin + k.body, Hw = legTop(k, L);
  var d = [target[0]-Hw[0], target[1]-Hw[1]], D = Math.hypot(d[0], d[1]);
  // If the leg can't reach its target, the hip or shoulder comes down to meet it
  // (by the amount it is short, up to REACH_DROP), so a planted foot stays on the
  // ground.
  for (var fix = 0; fix < 3 && D > L1 + L2 - 0.02; fix++) {
    var room = REACH_DROP - ((k[TOPY[L]] || 0) - (reachBase[L] || 0));
    if (room <= 0.01) break;
    k[TOPY[L]] = (k[TOPY[L]] || 0) + Math.min(D - (L1 + L2 - 0.02) + 0.05, room);
    Hw = legTop(k, L);
    d = [target[0]-Hw[0], target[1]-Hw[1]]; D = Math.hypot(d[0], d[1]);
  }
  // Blade: when the body comes down toward a planted foot, the shoulder blade
  // takes it first; past that, the knee bends.
  var slack = LEG_LEGACY ? 0 : standingReach(L) - D;
  if (!noBlade && slack > 0.02) {
    var give = slack <= SLACK_FULL ? slack
             : SLACK_FULL + SLACK_TAIL * (1 - Math.exp(-(slack - SLACK_FULL) / SLACK_TAIL));
    k[TOPY[L]] = (k[TOPY[L]] || 0) - give;
    Hw = legTop(k, L);
    d = [target[0]-Hw[0], target[1]-Hw[1]]; D = Math.hypot(d[0], d[1]);
  }
  // soft IK: ease into full stretch instead of slamming into it, so a leg reaching straight doesn't snap
  var soft = LEG_LEGACY ? 0.4 : 0.02, Ls = L1 + L2 - soft; if (soft && D > Ls) D = Ls + soft * (1 - Math.exp(-(D - Ls) / soft));
  D = Math.min(D, L1 + L2 - 0.01);
  var base = Math.atan2(d[1], d[0]) * 180 / Math.PI;
  var al = Math.acos(Math.max(-1, Math.min(1, (L1*L1 + D*D - L2*L2) / (2*L1*D)))) * 180 / Math.PI;
  var deg = function (v: Pt) { return Math.atan2(v[1], v[0]) * 180 / Math.PI; };
  var pref = L[0] === 'F' ? 1 : -1, best: any = null;
  [base + al, base - al].forEach(function (thU) {
    var hock = [Hw[0] + L1*Math.cos(thU*Math.PI/180), Hw[1] + L1*Math.sin(thU*Math.PI/180)];
    var thL = deg([target[0]-hock[0], target[1]-hock[1]]);
    var a = wrap(thU - phi - deg(u0)), b = wrap(thL - phi - a - deg(l0));
    var score = Math.abs(b - (near === undefined ? pref * 10 : near));
    if (!best || score < best.score) best = { a:a, b:b, score:score };
  });
  k[j[0]] = best.a; k[j[1]] = best.b;
}
export function fkFetlock(k: Pose, L: Leg): Pt { // world position of a leg's fetlock for pose k
  var j = LEG_OF[L], H = P[j[0]].pivot, Kp = P[j[1]].pivot, F = P[j[2]].pivot, phi = k.rootR + k.rear + k.spin + k.body;
  var Hw = legTop(k, L), r1 = (phi + k[j[0]]) * Math.PI / 180, r2 = (phi + k[j[0]] + k[j[1]]) * Math.PI / 180;
  var u0 = [Kp[0]-H[0], Kp[1]-H[1]], l0 = [F[0]-Kp[0], F[1]-Kp[1]];
  var kw = [Hw[0] + u0[0]*Math.cos(r1) - u0[1]*Math.sin(r1), Hw[1] + u0[0]*Math.sin(r1) + u0[1]*Math.cos(r1)];
  return [kw[0] + l0[0]*Math.cos(r2) - l0[1]*Math.sin(r2), kw[1] + l0[0]*Math.sin(r2) + l0[1]*Math.cos(r2)];
}
/* Never let a hoof corner go below the ground (y 105.5): a hoof rolling onto its
   toe pivots at the fetlock, so the toe would dip through the floor. If any sole
   corner is below, lift the leg (IK) by exactly that much and keep the hoof's angle. */
// sole corners relative to each fetlock, at rest (hind: fetlock at y 99, sole
// 6.5 below)
export var SOLE: Record<string, number[][]> = { HN:[[-2.61, 6.52], [4.17, 6.52]], HF:[[-2.69, 6.52], [4.09, 6.52]], FN:[[-1.85, 5.9], [4.88, 5.9]], FF:[[-1.82, 5.9], [4.91, 5.9]] };
export function keepSoleUp(k: Pose, L: Leg, floor?: number) {
  floor = floor || 105.5;
  var j = LEG_OF[L], phi = k.rootR + k.rear + k.spin + k.body, F = fkFetlock(k, L);
  var h = phi + k[j[0]] + k[j[1]] + k[j[2]], r = h * Math.PI / 180;
  var low = Math.max.apply(0, SOLE[L].map(function (c) { return F[1] + c[0] * Math.sin(r) + c[1] * Math.cos(r); }));
  var lift = low - (floor + 0.05); // starts from 0, so a near-straight leg eases up instead of snapping
  if (lift <= 0) return;
  solveLeg(k, L, [F[0], F[1] - lift]);
  k[j[2]] = h - (phi + k[j[0]] + k[j[1]]);
}
export var REST_FET: Record<string, Pt> = { HN:[36.3,99], HF:[48.04,99], FN:[82.3,99.61], FF:[92.07,99.61] }; // = the hoof pivots
