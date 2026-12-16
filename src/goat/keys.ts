// Key builders: the helpers the move definitions call (K, pronkKeys, jumpKeys,
// walkMove, trotMove, ...).
import type { GoatKey, GoatMove, Leg, Pose, Pt } from "./types";
import { LEG_OF, P, REST_FET, SOLE, TOPY, fkFetlock, keepSoleUp, restPose, solveLeg } from "./rig";
import { ease, sampleMove } from "./sample";

/* ── Moves: keyframes on pose params. t is 0–1 of dur (ms).
      Params a move doesn't name keep their slider value. ───────────── */
/* ── Gait builder ──────────────────────────────────────────────────────
   One leg's stride as keys on [upper, lower] over t 0–1 (t=0 = hoof
   touches down). Each leg runs the same cycle shifted by its phase.
   Stance (hoof planted, leg sweeps back) is LINEAR so the hoof doesn't
   skate; swing (hoof in the air) eases.
   The hoof column is the hoof's angle to the GROUND (0 = sole flat), so a
   planted hoof stays flat however the leg above it swings; gaitKeys turns
   it into the joint angle. Positive = toe down / heel up. */
/* ── Hind legs by IK path ────────────────────────────────────────────────
   A goat's hind leg can't lift by kicking the hock backwards, so walk/trot don't
   key hind angles. Instead the FETLOCK follows a smooth path and 2-bone IK bends
   the leg the natural way every key:
     stance 0–s: on the ground, sliding back at a steady speed (xF → xB)
     swing  s–1: lifts in a soft arc (height h) forward to xF, easing in and out
   The hoof's angle to the ground: level in stance, heel rolls up into a toe-down
   break-over (toe°) just after lift-off, then levels out and lands flat. */
export function smoother(u: number) { return u * u * u * (u * (u * 6 - 15) + 10); }
export function hindStrideX(L: Leg, hip: number) { // fetlock x offset when the (rest-shaped) leg is swung to hip°
  var k = restPose(); k[LEG_OF[L][0]] = hip; return fkFetlock(k, L)[0] - REST_FET[L][0];
}
export function hindTarget(L: Leg, local: number, hp: any) {
  var x0 = REST_FET[L][0], y0 = REST_FET[L][1], v = (hp.xB - hp.xF) / hp.s; // ground speed (per cycle)
  if (local <= hp.s) return { x: x0 + hp.xF + v * local, y: y0, toe: 0 };
  // swing: Hermite curve that leaves and lands at ground speed (no dead stop at lift-off or touch-down)
  var u = (local - hp.s) / (1 - hp.s), m = v * (1 - hp.s);
  var h00 = 2*u*u*u - 3*u*u + 1, h10 = u*u*u - 2*u*u + u, h01 = -2*u*u*u + 3*u*u, h11 = u*u*u - u*u;
  // w = u: the lift peaks mid-swing. Lifting faster than this makes the knee
  // jump at lift-off.
  var w = u, lift = 16 * w * w * (1 - w) * (1 - w); // eases off and onto the ground
  var bo = u < 0.6 ? Math.pow(Math.sin(Math.PI * u / 0.6), 2) : 0; // break-over: heel rolls up, then level to land
  return { x: x0 + hp.xB * h00 + m * h10 + hp.xF * h01 + m * h11, y: y0 - hp.h * lift, toe: hp.toe * bo };
}
export function solveHind(full: Pose, k: any, L: Leg, local: number, hp: any) {
  var j = LEG_OF[L], T = hindTarget(L, local, hp);
  solveLeg(full, L, [T.x, T.y]);
  k[j[0]] = full[j[0]]; k[j[1]] = full[j[1]];
  k[j[2]] = T.toe - (full.rootR + full.rear + full.spin + full.body + full[j[0]] + full[j[1]]);
  full[j[2]] = k[j[2]];
}
export function hindParams(L: Leg, table: any[], o: any) { // stride + timing from the old angle table, so each variation keeps its feel
  var s = table.filter(function (c) { return c[4]; })[0][0];
  var xF = hindStrideX(L, table[0][1]), xB = hindStrideX(L, table[1][1]);
  // centre the stride under the hip: a leg slanted back at rest
  // would otherwise run out of length at the back of every stance and lock straight
  var under = P[LEG_OF[L][0]].pivot[0] - REST_FET[L][0] + 1, mid = (xF + xB) / 2; // +1: a touch forward keeps a little bend at lift-off
  return { s: s, xF: xF - mid + under, xB: xB - mid + under, h: o.lift, toe: o.toe };
}
export function frontParams(L: Leg, table: any[]) { // same idea for a front leg; height + tuck measured from its old table
  var s = table.filter(function (c) { return c[4]; })[0][0], j = LEG_OF[L], lift = 0, toe = 0;
  for (var i = 0; i <= 40; i++) { var t = s + (1 - s) * i / 40, a: any = null;
    for (var q = 1; q < table.length; q++) if (t <= table[q][0]) { var A = table[q-1], B = table[q], u = (t - A[0]) / (B[0] - A[0]); if (!B[4]) u = ease(u); a = [A[1] + (B[1]-A[1])*u, A[2] + (B[2]-A[2])*u, A[3] + (B[3]-A[3])*u]; break; }
    var k = restPose(); k[j[0]] = a[0]; k[j[1]] = a[1];
    lift = Math.max(lift, REST_FET[L][1] - fkFetlock(k, L)[1]); if (i <= 24) toe = Math.max(toe, a[2]); }
  var xF = hindStrideX(L, table[0][1]), xB = hindStrideX(L, table[1][1]), under = P[j[0]].pivot[0] - REST_FET[L][0] + 1, mid = (xF + xB) / 2;
  return { s: s, xF: xF - mid + under, xB: xB - mid + under, h: lift, toe: toe };
}
export function gaitKeys(cfg: any) {
  var legs = [
    { L:'HN', up:'hipN',   lo:'hockN', hf:'hoofHN', cyc:cfg.hind,  ph:cfg.phase.hipN   },
    { L:'FN', up:'elbowN', lo:'kneeN', hf:'hoofFN', cyc:cfg.front, ph:cfg.phase.elbowN },
    { L:'HF', up:'hipF',   lo:'hockF', hf:'hoofHF', cyc:cfg.hind,  ph:cfg.phase.hipF   },
    { L:'FF', up:'elbowF', lo:'kneeF', hf:'hoofFF', cyc:cfg.front, ph:cfg.phase.elbowF }
  ];
  function sampleCycle(cyc: any[], t: number) {
    t = ((t % 1) + 1) % 1;
    for (var i = 1; i < cyc.length; i++) if (t <= cyc[i][0]) {
      var a = cyc[i-1], b = cyc[i], u = (t - a[0]) / (b[0] - a[0]);
      if (!b[4]) u = ease(u); // b[4] === 'lin' → linear segment
      return [a[1] + (b[1]-a[1])*u, a[2] + (b[2]-a[2])*u, a[3] + (b[3]-a[3])*u];
    }
    return [cyc[0][1], cyc[0][2], cyc[0][3]];
  }
  var keys: any[] = [], N = cfg.samples || 32;
  for (var s = 0; s <= N; s++) {
    var t = s / N, k: GoatKey = { t:t, lin:1 };
    legs.forEach(function (L) { var v = sampleCycle(L.cyc, t - L.ph); k[L.up] = v[0]; k[L.lo] = v[1]; k[L.hf] = v[2] - v[0] - v[1]; });
    if (cfg.extra) Object.assign(k, cfg.extra(t));
    // Planted legs: keep the hoof's fore-aft position from the cycle, but solve the
    // leg so the hoof sits exactly on the ground whatever the body bob/pitch is doing.
    var full = Object.assign(restPose(), k);
    legs.forEach(function (L) {
      var local = (((t - L.ph) % 1) + 1) % 1, stanceEnd = L.cyc.filter(function (c: any) { return c[4]; })[0][0];
      var Fp = fkFetlock(full, L.L);
      // swing: same fetlock spot, but always the leg’s natural bend (a hind hock never points forward)
      // stance: same fore-aft spot, on the ground
      solveLeg(full, L.L, local > stanceEnd ? Fp : [Fp[0], REST_FET[L.L][1]]);
      if (local > stanceEnd) { k[L.up] = full[L.up]; k[L.lo] = full[L.lo]; k[L.hf] = sampleCycle(L.cyc, t - L.ph)[2] - (full.rootR + full.rear + full.spin + full.body + full[L.up] + full[L.lo]); return; }
      k[L.up] = full[L.up]; k[L.lo] = full[L.lo];
      k[L.hf] = -(full.rootR + full.rear + full.spin + full.body + full[L.up] + full[L.lo]);
    });
    Object.assign(full, k);
    if (cfg.hindPath) legs.forEach(function (L) { if (!cfg.hindPath(L.L)) return;
      solveHind(full, k, L.L, (((t - L.ph) % 1) + 1) % 1, cfg.hindPath(L.L)); });
    legs.forEach(function (L) { keepSoleUp(full, L.L); k[L.up] = full[L.up]; k[L.lo] = full[L.lo]; k[L.hf] = full[L.hf]; });
    keys.push(k);
  }
  return keys;
}
// [t, upper°, lower°, hoof-to-ground°, 'lin'?]  negative upper = leg reaching forward
// About 2/3 stance (hoof flat), then break-over (heel up, toe down), swing, and
// a reach toe-up to land. The hind leg lifts low.
export var WALK_FRONT = [[0,-9,0,0],[0.66,10,0,0,'lin'],[0.71,8,26,35],[0.78,-32,66,95],[0.88,-24,30,20],[0.95,-11,5,-6],[1,-9,0,0]];
export var WALK_HIND  = [[0,-8,0,0],[0.66,12,0,0,'lin'],[0.72,8,22,30],[0.82,-14,40,24],[0.92,-12,10,-4],[1,-8,0,0]];
/* Full-pose key: every param starts at rest, so a move owns the whole goat.
   flat: legs whose hooves are planted; their hoof joint is solved so the sole
   stays level with the ground whatever the root, body and leg angles are. */
export function K(t: number, o: any, flat?: Leg[], plant?: Record<string, Pt>): GoatKey {
  var k = Object.assign(restPose(), o, { t:t });
  plant = plant || {};
  Object.keys(plant).forEach(function (L) { solveLeg(k, L, plant[L]); });
  (flat || []).concat(Object.keys(plant)).forEach(function (L) { var j = LEG_OF[L]; k[j[2]] = (o[j[2]] || 0) - (k.rootR + k.rear + k.spin + k.body + k[j[0]] + k[j[1]]); });
  k._plant = plant; // kept so IK can also run on every in-between frame (sampleMove)
  return k;
}
export function PLANT_ALL(dx?: number, dy?: number): Record<string, Pt> { return { HN:at('HN',dx,dy), HF:at('HF',dx,dy), FN:at('FN',dx,dy), FF:at('FF',dx,dy) }; }
// Hinds only: the front pair is left out, so it follows its own channels
// instead of being pinned. This lets the front feet leave the ground first.
export function HIND_FEET(dx?: number, dy?: number): Record<string, Pt> { return { HN:at('HN',dx,dy), HF:at('HF',dx,dy) }; }
// settleFlip: after a flip, keep each hoof angle within half a turn of the key
// before it, so playback doesn't unwind a whole turn of hoof. K() writes a
// planted hoof's angle relative to everything above it, including a full turn
// of `spin`. Keys after the turn also drop `_plant`, because sampleMove's
// in-between re-solve would bring the full turn back.
// limbTuck: how folded one leg is during a flight (0 = straight, 1 = tucked).
// Each leg has its own start (`lead`, in cycles of the flight) and finish
// (`settle`, how folded it still is at touchdown), so the four legs never share
// a pose.
export function limbTuck(u: number, lead: number, settle: number, from?: number, rise?: number) {
  // `from` is how folded the leg already is when the flight starts, so it
  // doesn't snap straight first.
  from = from || 0;
  var t = (u - lead) / (1 - lead);
  if (t <= 0) return from;
  if (t >= 1) return settle;
  // `rise` sets how fast it folds: the front legs fold fast so they leave the
  // ground first, while the hinds are still pushing.
  var r = Math.min(1, t / (rise || 0.22)); r = r * r * (3 - 2 * r); // folds as it leaves
  r = from + (1 - from) * r; // ...on from where it already was
  // Then it loosens toward `settle`, staying folded under the belly.
  var o = Math.max(0, (t - 0.30) / 0.70);
  return r * (1 - (1 - settle) * o * o);
}
// linFrom: makes the keys from i0 on linear. Every eased key is a moment of
// stopping, which a launch must not have.
export function linFrom(k: GoatKey[], i0: number) { for (var i = i0; i < k.length; i++) k[i].lin = 1; return k; }
// flightFrom: carries the launch key's leg angles onto the first flight key and
// drops its plant. `arc` plants all four feet on its first key, which would drag
// feet that already left back to the floor.
// leanForward: adds forward travel inside the flight, out and back to zero by
// touchdown, because every move must end where it began.
export function leanForward(k: GoatKey[], i0: number, amt: number) {
  // pow(u, 2.6) puts the forward peak after the top of the arc, so the path is
  // an oval.
  var n = k.length - 1 - i0;
  for (var i = 0; i <= n; i++)
    k[i0 + i].rootX = (k[i0 + i].rootX || 0) + amt * Math.sin(Math.PI * Math.pow(i / n, 2.6));
  return k;
}
export function flightFrom(k: GoatKey[], i0: number) {
  var a = k[i0], prev = k[i0 - 1];
  if (prev) ALL4.forEach(function (L) {
    LEG_OF[L].forEach(function (ch) { if (ch in prev) a[ch] = prev[ch]; });
  });
  delete a._plant;
  return linFrom(k, i0);
}
export function settleFlip(k: GoatKey[]) {
  ['hoofFN', 'hoofFF', 'hoofHN', 'hoofHF'].forEach(function (q) {
    var prev = 0;
    k.forEach(function (key) {
      if (typeof key[q] !== 'number') return;
      while (key[q] - prev >  180) key[q] -= 360;
      while (key[q] - prev < -180) key[q] += 360;
      prev = key[q];
    });
  });
  k.forEach(function (key) { if (Math.abs(key.spin || 0) >= 180) delete key._plant; });
  return k;
}
export function arc(k: GoatKey[], t0: number, t1: number, from: Pt, to: Pt, H: number, pose: (u: number) => any, ms: (x: number) => number, steps?: number) { // ballistic flight: parabola on linear keys; pose(u) supplies the rest
  steps = steps || 8;
  for (var i = 0; i <= steps; i++) { var u = i / steps;
    var o = Object.assign(pose(u), { rootX: from[0] + (to[0]-from[0])*u, rootY: from[1] + (to[1]-from[1])*u - H*4*u*(1-u) });
    var key = i === 0 ? K(ms(t0 + (t1-t0)*u), o, [], PLANT_ALL(from[0], from[1])) : K(ms(t0 + (t1-t0)*u), o); // take-off frame planted
    key.lin = 1; k.push(key); }
}
export function at(L: Leg, dx?: number, dy?: number): Pt { return [REST_FET[L][0] + (dx || 0), REST_FET[L][1] + (dy || 0)]; } // a planted fetlock, dx from its rest spot
export var ALL4 = ['HN','HF','FN','FF'], HIND = ['HN','HF'];
/* ── Move builders: each takes options, so one builder makes all three
      variations of a move. ─────────────────────────────────────────── */
/* Dip the HIPS by d (rig units, + = down) while the shoulders stay at standing height:
   a walking goat's front legs are straight columns in stance and its back rocks; only
   the hind end settles, keeping the hocks bent. Returns { bodyY, body° } to add. */
export function hipDip(d: number) {
  var c = P.body.pivot[0], a = P.elbowN.pivot[0] - c, h = P.hipN.pivot[0] - c;
  var r = d / (h - a); // radians, so that bodyY + a·r = 0 and bodyY + h·r = d
  return { bodyY: -a * r, body: r * 180 / Math.PI };
}
/* ── Walk (rebuilt from Muybridge, Animal Locomotion Plate 676 "Goat; walking", 1887) ──
   Lateral 4-beat: near hind → near front → far hind → far front. Read off the plate:
   · long strides: a front hoof lands well ahead of the shoulder; a hind hoof is pushed well back
   · the hind hoof swings forward LOW and lands just behind the same-side front hoof, which then lifts
   · at the end of every stance the heel rises and the hoof rolls over its toe (that's how the leg reaches)
   · front legs are straight columns in stance; in swing the knee folds hard, then the leg reaches forward
   · hind hocks stay bent; the body settles when the legs are spread and rises over an upright leg
   So here the HOOVES follow paths, the BODY height follows the legs (shoulders and hips separately),
   and IK bends each leg to fit. */
export function smooth01(e: number) { e = Math.max(0, Math.min(1, e)); return e * e * (3 - 2 * e); }
export function walkHoof(L: Leg, u: number, w: any) { // fetlock target + hoof-to-ground angle at local cycle time u (0 = touch-down)
  var pth = w.path[L], y0 = REST_FET[L][1], toeC = SOLE[L][1], v = -w.stride / w.duty, rs = w.duty - w.roll;
  function onToe(uu: number, a: number) { // hoof rolled a° over its toe; the toe slides at ground speed
    var r = a * Math.PI / 180, tx = pth.land + v * uu + toeC[0], ty = y0 + toeC[1];
    return { x: tx - (toeC[0] * Math.cos(r) - toeC[1] * Math.sin(r)), y: ty - (toeC[0] * Math.sin(r) + toeC[1] * Math.cos(r)), a: a };
  }
  if (u <= rs) return { x: pth.land + v * u, y: y0, a: 0 };
  if (u <= w.duty) return onToe(u, pth.roll * smooth01((u - rs) / w.roll) );
  var s0 = onToe(w.duty, pth.roll), us = (u - w.duty) / (1 - w.duty), m = v * (1 - w.duty);
  var h00 = 2*us*us*us - 3*us*us + 1, h10 = us*us*us - 2*us*us + us, h01 = -2*us*us*us + 3*us*us, h11 = us*us*us - us*us;
  var q = Math.pow(us, 0.8), bump = 16 * q * q * (1 - q) * (1 - q);
  var fold = Math.pow(Math.sin(Math.PI * Math.min(1, us / 0.85)), 2);
  return { x: s0.x * h00 + m * h10 + pth.land * h01 + m * h11,
           y: s0.y + (y0 - s0.y) * smooth01(us) - pth.h * bump,
           a: pth.roll * (1 - smooth01(us / 0.6)) + pth.fold * fold };
}
export function walkKeys(w: any) {
  var N = 120, PH: Record<string, number> = { HN:0, FN:0.25, HF:0.5, FF:0.75 }, c = P.body.pivot[0];
  var sx = P.elbowN.pivot[0], hx = P.hipN.pivot[0];
  w.path = {};
  Object.keys(PH).forEach(function (L) {
    var top = P[LEG_OF[L][0]].pivot[0], fr = L[0] === 'F';
    var land = top + (fr ? w.frontReach : w.hindReach);
    w.path[L] = { land: land, h: fr ? w.frontLift : w.hindLift, roll: fr ? w.frontRoll : w.hindRoll, fold: fr ? w.frontFold : w.hindFold };
  });
  function reachLen(L: Leg, u: number) { // how long the leg may be in stance: front nearly straight; hind keeps its hock
    var j = LEG_OF[L], H = P[j[0]].pivot, K = P[j[1]].pivot, F = P[j[2]].pivot; // bent, then EXTENDS through push-off (Muybridge 676)
    // hind: lands fairly straight, settles into its bend mid-stance, straightens again through push-off
    var bd = L[0] !== 'H' ? w.frontBend : u < 0.35 ? w.touchBend + (w.hindBend - w.touchBend) * smooth01(u / 0.35)
                                                 : w.hindBend + (w.pushBend - w.hindBend) * smooth01((u - 0.35) / (w.duty - 0.35));
    var L1 = Math.hypot(K[0]-H[0], K[1]-H[1]), L2 = Math.hypot(F[0]-K[0], F[1]-K[1]), b = bd * Math.PI / 180;
    return Math.min(Math.sqrt(L1*L1 + L2*L2 + 2*L1*L2*Math.cos(b)), L1 + L2 - 0.45); // stay inside the soft-IK zone, so planted hooves land exactly
  }
  // pass 1: hoof targets, and how far each planted leg's hip / shoulder must settle for it to reach
  var T: any[] = [], NEED: Record<string, (number | null)[]> = { HN:[], HF:[], FN:[], FF:[] };
  for (var i = 0; i < N; i++) {
    var t = i / N, tg: Record<string, any> = {};
    Object.keys(PH).forEach(function (L) {
      var u = ((t - PH[L]) % 1 + 1) % 1, hf = walkHoof(L, u, w); tg[L] = hf;
      if (u > w.duty) { NEED[L].push(null); return; }
      var top = P[LEG_OF[L][0]].pivot;
      NEED[L].push((hf.y - top[1]) - Math.sqrt(Math.max(0, Math.pow(reachLen(L, u), 2) - Math.pow(hf.x - top[0], 2))));
    });
    T.push(tg);
  }
  function blur(A: number[], R: number, sg: number) { // circular gaussian
    var out: number[] = [];
    for (var i = 0; i < N; i++) { var s = 0, ws = 0;
      for (var k = -R; k <= R; k++) { var g = Math.exp(-k*k / (2*sg*sg)); s += g * A[(i + k + N) % N]; ws += g; }
      out.push(s / ws); }
    return out;
  }
  function fillSwing(A: (number | null)[]): number[] { // through a swing, ease from the lift-off value to the next touch-down value
    var out = A.slice() as number[];
    for (var i = 0; i < N; i++) if (A[i] === null) {
      var a = i, b = i; while (A[(a - 1 + N) % N] === null) a--; while (A[(b + 1) % N] === null) b++;
      var va = A[(a - 1 + N) % N] as number, vb = A[(b + 1) % N] as number, e = smooth01((i - a + 1) / (b - a + 2));
      out[i] = va + (vb - va) * e;
    }
    return out;
  }
  // the BODY takes the average of what its two legs need (that's the bob/rock); each leg's own
  // difference goes into its hip/shoulder slide (pelvis roll, shoulder blade), so a pushing-off leg
  // can straighten while the other leg is landing
  var N4: Record<string, number[]> = {}; Object.keys(NEED).forEach(function (L) { N4[L] = fillSwing(NEED[L]); });
  var DH = blur(N4.HN.map(function (v, i) { return Math.max(0, (v + N4.HF[i]) / 2); }), 8, 4).map(function (v) { return v * w.bodyMotion; });
  var DS = blur(N4.FN.map(function (v, i) { return Math.max(0, (v + N4.FF[i]) / 2); }), 8, 4).map(function (v) { return v * w.bodyMotion; });
  var OFF: Record<string, number[]> = {};
  ['HN','HF','FN','FF'].forEach(function (L) { var base = L[0] === 'H' ? DH : DS;
    OFF[L] = blur(N4[L].map(function (v, i) { return Math.max(-3, Math.min(3, v - base[i])); }), 5, 2.5); });
  // pass 2: body pose + slides, then IK every leg onto its target
  var keys: GoatKey[] = [];
  for (var i = 0; i <= N; i++) {
    var t = i / N, n = i % N, k = Object.assign({ t: t, lin: 1 }, w.pose);
    var a = sx - c, h = hx - c, r = (DH[n] - DS[n]) / (h - a);
    k.bodyY = DS[n] - a * r; k.body = (k.body || 0) + r * 180 / Math.PI;
    k.hipNY = OFF.HN[n]; k.hipFY = OFF.HF[n]; k.elbowNY = OFF.FN[n]; k.elbowFY = OFF.FF[n];
    k.neck = (k.neck || 0) + w.nod * (DS[n] - 0.5 * DH[n]); // the head bobs with the shoulders
    if (w.sniff) k.head = (k.head || 0) + w.sniff * Math.sin(t * Math.PI * 8);
    var full = Object.assign(restPose(), k);
    Object.keys(PH).forEach(function (L) { var j = LEG_OF[L], g = T[n][L];
      solveLeg(full, L, [g.x, g.y]); k[j[0]] = full[j[0]]; k[j[1]] = full[j[1]];
      k[j[2]] = full[j[2]] = g.a - (full.rootR + full.rear + full.spin + full.body + full[j[0]] + full[j[1]]); });
    Object.keys(PH).forEach(function (L) { var j = LEG_OF[L]; keepSoleUp(full, L); k[j[0]] = full[j[0]]; k[j[1]] = full[j[1]]; k[j[2]] = full[j[2]]; });
    keys.push(k);
  }
  return keys;
}
export function walkMove(label: string, v: number, o: any): GoatMove {
  return { group:'Walk', v:v, label:label, dur:o.dur, loop:true, flicks:true, _w:o, keys: walkKeys(o) };
}
export function trotMove(label: string, v: number, o: any): GoatMove { // 2-beat diagonal trot
  var sw = o.swing, kn = o.knee, hk = o.hock, b = o.bob, n = o.nod;
  var keys = [
    { t:0,    elbowN:-sw, hipF:-sw, elbowF:sw,  hipN:sw,  kneeN:0,  hockF:0,  kneeF:0,  hockN:0,  bodyY:b,  neck:0 },
    { t:0.25, elbowN:0,   hipF:0,   elbowF:-2,  hipN:-2,  kneeN:0,  hockF:0,  kneeF:kn, hockN:hk, bodyY:0,  neck:n },
    { t:0.5,  elbowN:sw,  hipF:sw,  elbowF:-sw, hipN:-sw, kneeN:0,  hockF:0,  kneeF:0,  hockN:0,  bodyY:b,  neck:0 },
    { t:0.75, elbowN:-2,  hipF:-2,  elbowF:0,   hipN:0,   kneeN:kn, hockF:hk, kneeF:0,  hockN:0,  bodyY:0,  neck:n },
    { t:1,    elbowN:-sw, hipF:-sw, elbowF:sw,  hipN:sw,  kneeN:0,  hockF:0,  kneeF:0,  hockN:0,  bodyY:b,  neck:0 }
  ].map(function (k) { var c = Object.assign({}, o.pose, k); if (o.pose && o.pose.neck) c.neck = k.neck + o.pose.neck; return c; });
  // Front legs keep these keys; hind legs follow an IK path (see hindTarget). Resample densely
  // so the IK runs every few ms, then guard the soles.
  var hp: Record<string, any> = {}, N = 64, dense: any[] = [], src: any = { keys:keys, floor:1e9 };
  ['HN','HF'].forEach(function (L) {
    var xF = hindStrideX(L, -sw), xB = hindStrideX(L, sw), under = P[LEG_OF[L][0]].pivot[0] - REST_FET[L][0] + 1, mid = (xF + xB) / 2;
    hp[L] = { s:0.5, xF:xF - mid + under, xB:xB - mid + under, h:o.lift, toe:o.toe };
  });
  ['FN','FF'].forEach(function (L) {
    var j = LEG_OF[L], xF = hindStrideX(L, -sw), xB = hindStrideX(L, sw), under = P[j[0]].pivot[0] - REST_FET[L][0] + 1, mid = (xF + xB) / 2;
    var k0 = restPose(); k0[j[0]] = -2; k0[j[1]] = kn; // the old keys' highest front pose
    hp[L] = { s:0.5, xF:xF - mid + under, xB:xB - mid + under, h:REST_FET[L][1] - fkFetlock(k0, L)[1], toe:kn - 2 };
  });
  // As in the walk, cap a planted leg's reach at L1+L2-0.45 (outside the soft-IK
  // zone) and let its hip or shoulder settle to suit, eased across the swing, so
  // the leg lands already in its stance shape.
  var LOCAL: Record<string, (t: number) => number> = { HN:function(t: number){return ((t-0.5)%1+1)%1;}, HF:function(t: number){return t;},
                FN:function(t: number){return t;}, FF:function(t: number){return ((t-0.5)%1+1)%1;} };
  var NEED: Record<string, number[]> = {};
  ALL4.forEach(function (L) {
    var j = LEG_OF[L], H = P[j[0]].pivot, Kp = P[j[1]].pivot, F = P[j[2]].pivot;
    var L1 = Math.hypot(Kp[0]-H[0], Kp[1]-H[1]), L2 = Math.hypot(F[0]-Kp[0], F[1]-Kp[1]);
    // Sample 0..N-1 ONLY: index N is the same frame as index 0, so every circular
    // operation is mod N. Wrapping over N+1 instead puts a seam in the smoother.
    var cap = L1 + L2 - 0.45, a: (number | null)[] = [];
    for (var i = 0; i < N; i++) {
      var u = LOCAL[L](i / N);
      if (u > hp[L].s) { a.push(null); continue; } // swing: filled in below
      var T = hindTarget(L, u, hp[L]), dx = T.x - H[0];
      a.push((T.y - H[1]) - Math.sqrt(Math.max(0, cap*cap - dx*dx)));
    }
    var filled = a.slice() as number[];
    for (var i = 0; i < N; i++) if (a[i] === null) { // ease across the swing
      var p = i, q = i;
      while (a[(p - 1 + N) % N] === null) p--;
      while (a[(q + 1) % N] === null) q++;
      var va = a[(p - 1 + N) % N] as number, vb = a[(q + 1) % N] as number;
      filled[i] = va + (vb - va) * smooth01((i - p + 1) / (q - p + 2));
    }
    var sm: number[] = [], R = Math.round(N / 16), sg = R / 2 || 1; // then smooth it round the cycle
    for (var i = 0; i < N; i++) { var acc = 0, ws = 0;
      for (var d = -R; d <= R; d++) { var g = Math.exp(-d*d / (2*sg*sg));
        acc += g * filled[(i + d + N) % N]; ws += g; }
      sm.push(acc / ws); }
    sm.push(sm[0]); // close the loop exactly
    NEED[L] = sm;
  });
  for (var i = 0; i <= N; i++) {
    var t = i / N, k = sampleMove(src, t, restPose()); k.t = t; k.lin = 1;
    ALL4.forEach(function (L) { k[TOPY[L]] = (k[TOPY[L]] || 0) + Math.max(0, NEED[L][i]); });
    var hd = hipDip(k.bodyY); k.bodyY = hd.bodyY; k.body = (k.body || 0) + hd.body; // dip the hips, not the shoulders
    var full = Object.assign(restPose(), k);
    solveHind(full, k, 'HN', ((t - 0.5) % 1 + 1) % 1, hp.HN); // near hind lifts at t=0, lands at 0.5
    solveHind(full, k, 'HF', t, hp.HF); // far hind lands at t=0
    solveHind(full, k, 'FN', t, hp.FN); // near front lands with the far hind
    solveHind(full, k, 'FF', ((t - 0.5) % 1 + 1) % 1, hp.FF);
    ALL4.forEach(function (L) { keepSoleUp(full, L); var j = LEG_OF[L]; k[j[0]] = full[j[0]]; k[j[1]] = full[j[1]]; k[j[2]] = full[j[2]]; });
    dense.push(k);
  }
  return { group:'Trot', v:v, label:label, dur:o.dur, loop:true, keys:dense };
}
export function chews(k: GoatKey[], ms: (x: number) => number, t0: number, n: number, period: number, open: number, eye: number) { // n chews: quick small opening, mostly closed
  for (var i = 0; i < n; i++) {
    var c = t0 + i * period, e = i % 2 ? 3 : -3;
    k.push(K(ms(c),                { neck:-3, head:-2, jaw:0,    eye:eye + 0.05, ear:e }, [], PLANT_ALL()));
    k.push(K(ms(c + period * 0.3), { neck:-3, head:1,  jaw:open, eye:eye,        ear:e }, [], PLANT_ALL()));
    k.push(K(ms(c + period * 0.6), { neck:-3, head:-2, jaw:0,    eye:eye + 0.05, ear:e }, [], PLANT_ALL()));
  }
}
export var AIR: Record<string, number> = { elbowN:12, elbowF:8, kneeN:4, kneeF:4, hipN:-14, hipF:-10, hockN:4, hockF:4,
            hoofFN:20, hoofFF:18, hoofHN:16, hoofHF:14 }; // pronk: stiff legs, hooves bunched under the belly
export function pronkKeys(o: any) {
  var D = o.dur, ms = function (x: number) { return x / D; }, k: GoatKey[] = [];
  function hop(t0: number, dur: number, H: number, twist: number, peak: any) {
    for (var i = 0; i <= 6; i++) {
      var u = i / 6, w = Math.sin(u * Math.PI); // w: 0 on the ground, 1 at the apex
      var a: Pose = { rootY:-H * 4 * u * (1 - u), rootR:twist * w, body:-2 * w, neck:peak.neck * w, head:peak.head * w, ear:peak.ear * w, tail:-28 * w };
      Object.keys(AIR).forEach(function (n) { a[n] = AIR[n] * Math.min(1, w * 2.2); }); // legs snap to the air pose just after take-off
      var key = (i === 0 || i === 6) ? K(ms(t0 + dur * u), a, [], PLANT_ALL()) : K(ms(t0 + dur * u), a); // take-off + touch-down frames planted
      key.lin = 1; k.push(key);
    }
  }
  k.push(K(0, {}, [], PLANT_ALL()));
  k.push(K(ms(o.crouch[0]), { bodyY:o.crouch[1], neck:6, head:6, ear:-8, tail:6 }, [], PLANT_ALL())); // crouch, load up
  var t = o.start;
  o.hops.forEach(function (h: any) {
    hop(t, h.dur, h.H, h.twist, h.peak); t += h.dur;
    k.push(K(ms(t + h.gap * 0.55), { bodyY:h.squash, neck:h.squash * 1.6, head:h.squash * 1.2, ear:-10, tail:4 }, [], PLANT_ALL())); // land: squash
    t += h.gap;
  });
  // Each segment eases in and out, so a near-rest recoil key before the rest key
  // makes the goat stop and then start again. Pass noRecoil to go straight to rest.
  if (!o.noRecoil) k.push(K(ms(t + 140), { bodyY:-0.5, neck:-2, head:-2, ear:4 }, [], PLANT_ALL()));
  k.push(K(1, {}, [], PLANT_ALL()));
  return k;
}
// Jump: crouch, leap, come down hard on the landing spot, then the variation's
// ending. to = landing offset from the start (rig units; +x right, -y up). Ends
// at the landing spot.
export function jumpKeys(to: Pt, o: any) {
  var D = o.dur, ms = function (x: number) { return x / D; }, k: GoatKey[] = [], dx = to[0], dy = to[1];
  var lift = function (leg: Leg) { // one front hoof up, the other three planted
    var p = PLANT_ALL(dx, dy); delete p[leg];
    return p;
  };
  k.push(K(0, {}, [], PLANT_ALL()));
  k.push(K(ms(200), { bodyY:o.flop ? 7 : 6, body:-3, neck:4, head:10, ear:-10, tail:8 }, [], PLANT_ALL())); // crouch, eye the target
  if (o.flop) {
    // flop: the legs stretch out at the top of the arc and tuck back in by
    // touchdown, so it lands on its feet.
    arc(k, 260, 860, [0, 0], [dx * 0.96, dy - 8], 62, function (u) { // "superman" at the apex, gathered again by the landing
      var s = Math.sin(u * Math.PI);
      return { body:-8 * Math.sin(u * Math.PI) + 4 * u * u, neck:-10 + 14 * u, head:-8 + 16 * u, ear:24 - 30 * u, tail:-24,
               elbowN:-55 * s, elbowF:-45 * s, hipN:45 * s, hipF:40 * s, jaw:10 * s };
    }, ms, 10);
    // ...and every key from here plants where the feet belong, so they never move.
    var DOWN = PLANT_ALL(dx, dy);
    k.push(K(ms(900),  { rootX:dx, rootY:dy, bodyY:11, body:2, neck:14, head:16, ear:-30, tail:18, eye:0.08, jaw:6 }, [], DOWN)); // SPLAT
    k.push(K(ms(1180), { rootX:dx, rootY:dy, bodyY:10, body:2, neck:12, head:14, ear:-26, tail:10, eye:0.08 }, [], DOWN)); // lies there a beat
    k.push(K(ms(1420), { rootX:dx, rootY:dy, bodyY:1,  neck:-4, head:-6, ear:10, eye:1 }, [], DOWN)); // pushes up
    k.push(K(1,        { rootX:dx, rootY:dy }, [], DOWN)); // stood up again
    return k;
  }
  // o.fly (ms in the air) and o.H (height) size the jump. The beats after the
  // flight are timed from the landing. The move must be at least
  // 600 + fly + 160 x stamps ms long, or its last keys fall past t = 1.
  var fly = o.fly || 520, land = 260 + fly;
  arc(k, 260, land, [0, 0], [dx * 0.96, dy - 6], o.H || 48, function (u) {
    var tuck = Math.sin(Math.min(1, u * 1.6) * Math.PI / 2) * (1 - Math.max(0, (u - 0.55) / 0.45)); // tuck early, straighten for the smash
    return { body:-10 * Math.sin(u * Math.PI) + 8 * u * u, neck:-8 + 18 * u, head:-6 + 22 * u, ear:20 - 40 * u, tail:-20,
             elbowN:-30 * tuck + 10 * (1 - tuck) * u, kneeN:80 * tuck, elbowF:-24 * tuck, kneeF:74 * tuck,
             hipN:-22 * tuck, hockN:30 * tuck, hipF:-18 * tuck, hockF:26 * tuck };
  }, ms, 10);
  // frontFirst: the front feet land first and the hinds swing down after. The
  // hinds are planted in the air for those beats; left unplanted, keepSoleUp
  // would push them to the floor.
  if (o.frontFirst) {
    k.push(K(ms(land + 30), { rootX:dx, rootY:dy, bodyY:5, body:10, neck:10, head:16, ear:-26, tail:-10, eye:0.3 }, [],
            { FN:at('FN', dx, dy), FF:at('FF', dx, dy), HN:at('HN', dx, dy - 13), HF:at('HF', dx, dy - 12) })); // fronts touch, hinds still up
    k.push(K(ms(land + 95), { rootX:dx, rootY:dy, bodyY:6, body:5, neck:11, head:17, ear:-28, tail:4, eye:0.15 }, [],
            { FN:at('FN', dx, dy), FF:at('FF', dx, dy), HN:at('HN', dx, dy - 5), HF:at('HF', dx, dy - 4) })); // hinds swinging down
  }
  k.push(K(ms(land + 60),  { rootX:dx, rootY:dy, bodyY:7, body:4, neck:12, head:18, ear:-28, tail:16, eye:0.08 }, [], PLANT_ALL(dx, dy))); // SMASH
  k.push(K(ms(land + 200), { rootX:dx, rootY:dy, bodyY:2, body:1, neck:4, head:6, ear:-10, eye:0.8 }, [], PLANT_ALL(dx, dy)));
  var t = land + 220;
  o.stamps.forEach(function (leg: Leg) { // each stamp: lift a front hoof, bring it down hard
    var up = leg === 'FN' ? { elbowN:-48, kneeN:100, hoofFN:40 } : { elbowF:-48, kneeF:100, hoofFF:40 };
    k.push(K(ms(t + 70),  Object.assign({ rootX:dx, rootY:dy, bodyY:0, body:-2, head:6 }, up), [], lift(leg)));
    k.push(K(ms(t + 140), { rootX:dx, rootY:dy, bodyY:3, neck:6, head:12, ear:-14, eye:0.3 }, [], PLANT_ALL(dx, dy)));
    t += 160;
  });
  k.push(K(ms(t + 120), { rootX:dx, rootY:dy, bodyY:0.5, neck:2, head:2, eye:1 }, [], PLANT_ALL(dx, dy)));
  k.push(K(1, { rootX:dx, rootY:dy }, [], PLANT_ALL(dx, dy)));
  return k;
}
// Headbutt feet stay where they are. sampleMove re-solves `_plant` on every
// frame, so moving the targets would slide the hooves along the ground.
export var LUNGE = function () { return PLANT_ALL(); };
// Hip travel (hipNY/hipFY) lets the hind feet still reach the ground while the
// body rears (2) or lunges (3). These are the smallest values that keep the feet
// down.
export var REAR1 = { hipNY:2, hipFY:2, rear:-30, neck:-16, head:-12, ear:6, tail:-24, elbowN:-48, kneeN:96, hoofFN:40, elbowF:-38, kneeF:88, hoofFF:36 };
export var REAR2 = { hipNY:2, hipFY:2, rear:-33, neck:-18, head:-14, ear:4, tail:-26, elbowN:-52, kneeN:100, hoofFN:42, elbowF:-42, kneeF:92, hoofFF:38 };
export var REAR_FEET = function () { return { HN:at('HN'), HF:at('HF') }; }; // both hinds stay where they are
export var HIT = { rootX:8, bodyY:3, hipNY:3, hipFY:3, body:6, neck:14, head:26, ear:-32, tail:14, eye:0.08 };
export function withHead(o: any, extra: any) { return Object.assign({}, o, extra); }
export var GLARE = { neck:14, head:26, ear:-14, eye:0.5 };
