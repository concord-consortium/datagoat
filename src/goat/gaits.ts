// Gait transitions: the clips that take the goat from standing into a walk or
// trot (intro) and back to standing (outro).
import type { GoatKey, GoatMove, Leg, Pose, Pt } from "./types";
import { LEG_LEGACY, LEG_OF, REST_FET, SLACK_FULL, SLACK_TAIL, SOLE, fkFetlock, restPose, setLegLegacy, setSlack, solveLeg } from "./rig";
import { ease, sampleMove } from "./sample";
import { ALL4, K } from "./keys";

/* The intro is one real cycle of the gait with its amplitude ramped up from
   zero, so the first step is short and the stride grows. It ends on the cycle's
   first frame, so it hands over to the looping gait exactly. The outro is the
   same ramp reversed and starts on that frame.

   Where the intro joins the cycle (gaitEntry) matters: at some phases a foot is
   behind its standing spot and could only get there by moving backward. */

// Gaits whose entry phase is chosen by which front leg leads (see gaitEntry).
export var LEAD_WALK: Record<string, number> = { Walk1:1, Walk2:1, Walk3:1 };
// A trot is two-beat diagonal: the lead leg's diagonal partner swings with it.
export var LEAD_TROT: Record<string, number> = { Trot1:1, Trot2:1, Trot3:1 };
export var DIAG: Record<string, string> = { FN:'HF', HF:'FN', FF:'HN', HN:'FF' }; // the leg that swings WITH each one
// A trot's intro starts as a walk and tightens into a trot: each hind leg starts
// TROT_SPLIT cycles behind its diagonal front partner, and the gap closes to zero.
// This has to be a phase offset, not an amplitude: a foot can only leave the
// ground when the cycle lifts it.
export var TROT_SPLIT = 0.25; // a walk's spacing, in cycles
export var TROT_INTRO_T = 1.6; // the trot intro takes 1.6 cycles of time
// The trot intro also starts slow: phase advances at 1/S of the cycle rate at
// first and speeds up to exactly the cycle rate at the join, so there is no
// tempo jump. k makes the warp cover the whole cycle.
export function introWarp(f: number, S: number) {
  var k = 2 - 1 / S; // => warp(1) === 1 and warp'(1) === 1/S
  return k * f + (1 / S - k) * f * f / 2;
}
export function inSlots(mv: GoatMove) { return LEAD_TROT[mv.group + mv.v] ? TROT_INTRO_T : 1; }
export var NO_GATHER_HEAD: Record<string, number> = { Walk1:1 }; // Walk 1 keeps the weight shift, not the head lift
export var FIRST_LIFT: Record<string, number> = { Walk3:1.7 }; // Walk 3's first step needs more clearance
export var gaitEntryCache: Record<string, number> = {};
// The phase at which the intro joins the gait's cycle.
export function gaitEntry(mv: GoatMove): number {
  var key = mv.group + mv.v;
  if (gaitEntryCache[key] !== undefined) return gaitEntryCache[key];
  // Sample the cycle once and work from the table.
  var rest = restPose(), N = 360, i, L;
  var H: Record<string, number[]> = { HN:[], HF:[], FN:[], FF:[] }, X: Record<string, number[]> = { HN:[], HF:[], FN:[], FF:[] };
  for (i = 0; i < N; i++) {
    var sp = sampleMove(mv, i / N, rest);
    for (var q = 0; q < ALL4.length; q++) {
      L = ALL4[q];
      var f = fkFetlock(sp, L);
      H[L].push(REST_FET[L][1] - f[1]); // height above its standing spot
      X[L].push(f[0] - REST_FET[L][0]); // and how far forward it is
    }
  }
  var lead: any = null, pair = LEAD_TROT[key];
  if (LEAD_WALK[key] || pair) {
    // The lead is the front leg trailing furthest back when its swing begins:
    // it has the most ground to make up, so it takes the big first step.
    var furthest = 1e9;
    ['FN', 'FF'].forEach(function (L2) {
      for (var i2 = 0; i2 < N; i2++) {
        if (H[L2][i2] > 0.8 && H[L2][(i2 - 1 + N) % N] <= 0.8) {
          if (X[L2][i2] < furthest) { furthest = X[L2][i2]; lead = L2; }
          break;
        }
      }
    });
  }
  if (lead) {
    // Join while the lead leg is the only one in the air (in a trot, the only
    // one besides its diagonal partner). Its swing windows overlap the previous
    // leg's, so the moment it lifts is too early. Find where its swing begins,
    // then walk forward.
    var start = -1;
    for (i = 0; i < N; i++) {
      if (H[lead][i] > 0.8 && H[lead][(i - 1 + N) % N] <= 0.8) { start = i; break; }
    }
    if (start >= 0) {
      var mate = pair ? DIAG[lead] : null;
      for (var j = 0; j < N; j++) {
        var at2 = (start + j) % N, others = 0, mateUp = false;
        for (var q2 = 0; q2 < ALL4.length; q2++) {
          L = ALL4[q2];
          if (L === lead) continue;
          if (L === mate) mateUp = H[L][at2] > 0.8; // the diagonal partner is meant to be up
          else if (H[L][at2] > 0.8) others++;
        }
        if (H[lead][at2] > 0.8 && others === 0 && (!pair || mateUp)) {
          return (gaitEntryCache[key] = at2 / N);
        }
      }
    }
  }
  var best = 0, bw = -1e9; // otherwise: rearmost foot least far back
  for (i = 0; i < N; i++) {
    var mn = 1e9;
    for (var q3 = 0; q3 < ALL4.length; q3++) mn = Math.min(mn, X[ALL4[q3]][i]);
    if (mn > bw) { bw = mn; best = i / N; }
  }
  return (gaitEntryCache[key] = best);
}
export var GAIT_STEPS = 56; // samples per cycle in a transition
export function gaitRampKeys(mv: GoatMove, spans: any[]) { // spans: [{from,to,amp0,amp1}, ...] in cycles
  var ph = gaitEntry(mv);
  var total = spans.reduce(function (a, s) { return a + (s.tspan || (s.to - s.from)); }, 0);
  var k: any[] = [], at = 0;
  var floorX: Record<string, any> = {}; // how far forward each swinging foot has got
  var win = footWindows(mv);
  spans.forEach(function (sp) {
    var cycles = sp.to - sp.from, tspan = sp.tspan || cycles;
    var n = Math.max(2, Math.round(GAIT_STEPS * Math.max(cycles, tspan)));
    // the trot intro splits its diagonal pairs apart and closes them again
    var split = (sp.foot && sp.amp0 < sp.amp1 && LEAD_TROT[mv.group + mv.v]) ? TROT_SPLIT : 0;
    for (var i = 0; i <= n; i++) {
      if (i === 0 && k.length) continue; // the join is one frame, not two
      var f = i / n, amp = sp.amp0 + (sp.amp1 - sp.amp0) * ease(f);
      // the hinds trail their diagonal fronts, by less and less, to nothing at the join
      var off: any = split ? { HN: split * (1 - ease(f)), HF: split * (1 - ease(f)) } : null;
      var famp: any = null;
      if (sp.foot) { // every foot on its own clock
        famp = {};
        var down = sp.amp0 > sp.amp1; // coming to a stop rather than setting off
        ALL4.forEach(function (L) {
          // a lagging leg's clock is its own phase, not the body's, or its stride would
          // ramp while it is still standing and the foot would slide
          var wn = win[L], at2 = sp.from + cycles * f - (off && off[L] ? off[L] : 0);
          var w2 = ease(Math.max(0, Math.min(1, (at2 - wn[0]) / Math.max(0.001, wn[1] - wn[0]))));
          famp[L] = down ? 1 - w2 : w2; // its stride ramps only during its own swing
          famp[L + 'lift'] = wn[2]; // and its clearance matches its step size
          // Mid-swing, map the gait's own horizontal progress onto this shorter step,
          // instead of scaling by a factor that is still ramping (which lifts the
          // foot before it has any stride).
          if (!down && at2 > wn[0] && at2 < wn[1])
            famp[L + 'arc'] = [wn[3], wn[4], (at2 - wn[0]) / Math.max(0.001, wn[1] - wn[0])];
          else famp[L + 'arc'] = null;
        });
      }
      // The body leads going in and lags coming out. Clamp before easing:
      // ease() is only defined on 0..1.
      var bamp = !sp.foot ? undefined
               : sp.amp0 < sp.amp1 ? ease(Math.max(0, Math.min(1, f / 0.45)))
                                   : ease(Math.max(0, Math.min(1, (1 - f) / 0.75)));
      // The gather peaks before the first hoof leaves the ground, then fades.
      // sin squared, so it starts from zero speed instead of snapping on.
      var gth = (sp.foot && sp.amp0 < sp.amp1)
              ? Math.pow(Math.sin(Math.PI * Math.min(1, f / 0.26)), 2) : 0;
      var o = gaitPhase(mv, ph + sp.from + cycles * f, amp, floorX, famp,
                        sp.amp0 > sp.amp1, bamp, gth, NO_GATHER_HEAD[mv.group + mv.v] ? 0 : 1, off);
      // Time is warped where the span asks for it, phase is not: the keys stay evenly
      // spaced in the cycle, and their spacing in time stretches at the start.
      var tw = sp.tspan ? introWarp(f, sp.tspan / cycles) : f;
      o.t = (at + tspan * tw) / total; o.lin = 1;
      k.push(o);
    }
    at += tspan;
  });
  k[k.length - 1].t = 1;
  return k;
}
/* A foot's stride only changes while that foot is in the air. Each foot has its
   own stride factor, which moves only during its swing: a foot that hasn't
   stepped yet stays still, and a foot that has stepped slides back exactly as
   far as it stepped forward. Otherwise feet slide on the ground. */
export function gaitStride(mv: GoatMove, L: Leg) { // how far this foot travels in a cycle
  var rest = restPose(), N = 48, lo = 1e9, hi = -1e9;
  for (var i = 0; i < N; i++) {
    var x = fkFetlock(sampleMove(mv, i / N, rest), L)[0];
    lo = Math.min(lo, x); hi = Math.max(hi, x);
  }
  return hi - lo;
}
// The windows are the same for every clip of a gait, and only read, so they
// are worked out once per gait, like gaitEntry.
var footWindowsCache: Record<string, Record<string, any>> = {};
export function footWindows(mv: GoatMove) { // each foot's ONE swing in the first cycle
  var key = mv.group + mv.v;
  if (footWindowsCache[key]) return footWindowsCache[key];
  var rest = restPose(), ph = gaitEntry(mv), N = 240, win: Record<string, any> = {};
  ALL4.forEach(function (L) {
    var lo: any = null, hi: any = null, was = false;
    for (var i = 0; i <= N; i++) {
      var u = i / N;
      var up = (REST_FET[L][1] - fkFetlock(sampleMove(mv, (ph + u) % 1, rest), L)[1]) > 0.8;
      if (up && !was && lo === null) lo = u;
      if (!up && was && lo !== null && hi === null) hi = u;
      was = up;
    }
    if (lo === null) { lo = 0; hi = 0.001; } // this foot never leaves the ground
    if (hi === null) hi = 1;
    // The first step starts from standing, so it is shorter than a full stride;
    // its clearance is scaled to match. The foot rolls back a little at
    // break-over, so the swing's start (lift0) is its lowest x, not its x at lift-off.
    var lift0 = 1e9;
    for (var q2 = 0; q2 <= 24; q2++)
      lift0 = Math.min(lift0, fkFetlock(sampleMove(mv, (ph + lo + (hi - lo) * q2 / 24) % 1, rest), L)[0]);
    var land = fkFetlock(sampleMove(mv, (ph + hi) % 1, rest), L)[0];
    var span = gaitStride(mv, L);
    var boost = FIRST_LIFT[mv.group + mv.v] || 1;
    win[L] = [lo, hi, span > 0.5
      ? Math.max(0.18, Math.min(1, boost * Math.abs(land - REST_FET[L][0]) / span)) : 1,
      lift0, land];
  });
  footWindowsCache[key] = win;
  return win;
}
// Body channels: these get their own, leading ramp (bamp) in the intro.
export var BODY_CH: Record<string, number> = { rootY:1, rootR:1, body:1, bodyY:1, neck:1, head:1, ear:1, tail:1, spin:1 };
// One key of a transition clip: the gait's pose at phase u, scaled by amp.
export function gaitPhase(mv: GoatMove, u: number, amp: number, floorX: any, famp: any, down: boolean, bamp: number | undefined, gth: number, gHead: number, off: any) {
  var rest = restPose(), g = sampleMove(mv, ((u % 1) + 1) % 1, restPose()), o: Pose = {};
  // Each leg may read the cycle at its own phase (see TROT_SPLIT). The body
  // always reads the un-offset one.
  var gOf: Record<string, Pose> = {};
  ALL4.forEach(function (L) {
    var dL = off && off[L] ? off[L] : 0;
    gOf[L] = dL ? sampleMove(mv, (((u - dL) % 1) + 1) % 1, restPose()) : g;
  });
  Object.keys(g).forEach(function (q) {
    if (typeof g[q] !== 'number') { o[q] = g[q]; return; }
    var w = (bamp !== undefined && BODY_CH[q]) ? bamp : amp;
    o[q] = (rest[q] || 0) + (g[q] - (rest[q] || 0)) * w;
  });
  // The gather: before the first step, the goat lifts its head and shifts its
  // weight. This is not in the gait's cycle, so it is added here and fades.
  // gHead = 0 leaves out the head and neck part.
  if (gth > 0) {
    o.neck = (o.neck || 0) + 5.0 * gth * gHead;
    o.head = (o.head || 0) + 6.0 * gth * gHead;
    o.ear  = (o.ear  || 0) + 9.0 * gth * gHead;
    o.tail = (o.tail || 0) - 4.0 * gth;
    o.bodyY = (o.bodyY || 0) + 0.9 * gth;
  }
  if (amp > 0.999 && !famp) return o;
  // Clearance reaches full almost at once, but is zero at a standstill, so no
  // hoof hangs in the air next to a standing goat.
  var lift = Math.min(1, amp * 5);
  var feet: Record<string, Pt> = {};
  ALL4.forEach(function (L) {
    var gf = fkFetlock(gOf[L], L);
    var a = famp ? famp[L] : amp; // the intro gives every foot its own
    var x = REST_FET[L][0] + (gf[0] - REST_FET[L][0]) * a;
    var arc = famp && famp[L + 'arc'];
    if (arc && Math.abs(arc[1] - arc[0]) > 0.5) { // follow the gait's swing timing
      var p = Math.max(0, Math.min(1, (gf[0] - arc[0]) / (arc[1] - arc[0])));
      // fade the mapping in across the first part of the swing, so the window's edge
      // stays continuous with the plain scaling either side of it
      var bl = ease(Math.max(0, Math.min(1, arc[2] / 0.22)));
      x = x + (REST_FET[L][0] + (arc[1] - REST_FET[L][0]) * p - x) * bl;
    }
    var y = REST_FET[L][1] + (gf[1] - REST_FET[L][1])
          * (famp ? ease(Math.min(1, a * 4)) * (famp[L + 'lift'] === undefined ? 1 : famp[L + 'lift'])
                  : lift);
    // Clamps that keep feet from sliding the wrong way:
    // - a foot in the air never moves back past where it already got to;
    // - a foot coming down never moves forward (it lands and sticks).
    // A foot whose lift is rising is taking off, not landing, so the second
    // clamp leaves it alone.
    var hNow = REST_FET[L][1] - y, air = hNow > 0.8;
    var rising = !floorX || floorX[L + 'h'] === undefined || hNow >= floorX[L + 'h'];
    if (floorX && air && floorX[L] !== undefined) x = Math.max(x, floorX[L]);
    if (floorX && !air && !rising && floorX[L + 'd'] !== undefined) x = Math.min(x, floorX[L + 'd']);
    feet[L] = [x, y];
    if (floorX) {
      floorX[L] = air ? x : undefined;
      floorX[L + 'd'] = (air || rising) ? undefined : x;
      floorX[L + 'h'] = hNow;
    }
  });
  // Solve these keys with the narrow soft zone (LEG_LEGACY = 0), and with no
  // shoulder-blade slack so the standing legs bend to carry the weight. The old
  // solver's 0.02 dead-band makes the knee flip as a foot drifts across it.
  var wasLegacy = LEG_LEGACY, sfWas = SLACK_FULL, stWas = SLACK_TAIL;
  setLegLegacy(0); setSlack(0, 0.001);
  var key: any = K(0, o, [], feet);
  setLegLegacy(wasLegacy); setSlack(sfWas, stWas);
  // K() sets a planted hoof flat to the ground, which is wrong for a hoof in the
  // air. So set each hoof's angle to the ground to match the gait's, scaled by
  // that foot's own stride factor (flat at none, the gait's angle at full), and
  // drop `_plant` so sampleMove doesn't flatten it again between keys.
  ALL4.forEach(function (L) {
    var h = LEG_OF[L][2], aL = famp ? famp[L] : lift;
    var j2 = LEG_OF[L], gL = gOf[L];
    var gSum = (gL.rootR || 0) + (gL.rear || 0) + (gL.spin || 0) + (gL.body || 0)
             + (gL[j2[0]] || 0) + (gL[j2[1]] || 0) + (gL[j2[2]] || 0);
    var kSum = (key.rootR || 0) + (key.rear || 0) + (key.spin || 0) + (key.body || 0)
             + (key[j2[0]] || 0) + (key[j2[1]] || 0);
    key[h] = gSum * aL - kSum;
  });
  delete key._plant; delete key.t;
  // Blend from the solved key back to the plainly scaled pose `o`:
  // - settle: when coming to a stop, below 0.45 of the stride (cubed weight).
  //   With the feet nearly home, the IK costs whole degrees of knee for a
  //   fraction of a unit, and `o` at amp 0 is the rest pose.
  // - join: near full stride, so the switch to `o` at amp 1 is not a jump.
  // Both sides of the blend get the floor guard, so neither switches it on and
  // off between frames.
  ALL4.forEach(function (L) { softSoleUp(o, L); });
  var settle = down ? Math.min(1, amp / 0.45) : 1;
  var join = Math.max(0, Math.min(1, (1 - amp) / 0.14));
  if (settle < 1 || join < 1) {
    var wgt = Math.pow(ease(settle), 3) * ease(join);
    Object.keys(key).forEach(function (q) {
      if (typeof key[q] === 'number' && typeof o[q] === 'number')
        key[q] = o[q] + (key[q] - o[q]) * wgt;
    });
  }
  // Floor guard last, after everything that moves the pose, so sampleMove's own
  // hard guard (keepSoleUp) has nothing left to do.
  ALL4.forEach(function (L) { softSoleUp(key, L); });
  return key;
}
/* The floor guard for the transition clips. keepSoleUp switches on hard at zero,
   so it lifts a leg on one frame and not the next, which shows as a step. This
   one corrects the whole depth, so the sole ends exactly on the floor and
   keepSoleUp never fires between keys. The gait cycles keep keepSoleUp. */
export function softSoleUp(p: Pose, L: Leg) {
  var j3 = LEG_OF[L], phi3 = p.rootR + p.rear + p.spin + p.body, F3 = fkFetlock(p, L);
  var h3 = phi3 + p[j3[0]] + p[j3[1]] + p[j3[2]], r3 = h3 * Math.PI / 180;
  var low3 = Math.max.apply(0, SOLE[L].map(function (c: number[]) {
    return F3[1] + c[0] * Math.sin(r3) + c[1] * Math.cos(r3); }));
  var raw = low3 - 105.55;
  var soft = raw <= 0 ? 0 : raw;
  if (soft <= 0) return;
  // solveLeg ignores a target within 0.02 of the foot and answers whole degrees
  // of knee just outside it, so never ask it for a small correction. Solve to a
  // fixed lift (REF) well outside that band, then scale the angles by the lift
  // actually wanted. Near full extension the response is close to linear. Two
  // passes clear the small residual this leaves.
  var REF = 0.3;
  for (var it = 0; it < 2 && soft > 0.0005; it++) {
    var b0 = p[j3[0]], b1 = p[j3[1]], Fi = fkFetlock(p, L);
    solveLeg(p, L, [Fi[0], Fi[1] - REF]);
    var w3 = Math.min(1, soft / REF);
    p[j3[0]] = b0 + (p[j3[0]] - b0) * w3;
    p[j3[1]] = b1 + (p[j3[1]] - b1) * w3;
    p[j3[2]] = h3 - (phi3 + p[j3[0]] + p[j3[1]]);
    var Fn = fkFetlock(p, L), rn = (phi3 + p[j3[0]] + p[j3[1]] + p[j3[2]]) * Math.PI / 180;
    soft = Math.max(0, Math.max.apply(0, SOLE[L].map(function (c: number[]) {
      return Fn[1] + c[0] * Math.sin(rn) + c[1] * Math.cos(rn); })) - 105.55);
  }
}
export function gaitIn(mv: GoatMove)  { return gaitRampKeys(mv, [{ from:0, to:1, amp0:0, amp1:1, foot:1, tspan:inSlots(mv) }]); }
export function gaitOut(mv: GoatMove) { return gaitRampKeys(mv, [{ from:0, to:1, amp0:1, amp1:0 }]); }
export function remapKeys(keys: GoatKey[], t0: number, t1: number) {
  return keys.map(function (o) { var c = Object.assign({}, o); c.t = t0 + (t1 - t0) * o.t; return c; });
}
export function gaitSwingStart(mv: GoatMove, L: Leg) { // when this leg next leaves the ground
  var rest = restPose(), N = 60;
  for (var i = 0; i <= N; i++)
    if (REST_FET[L][1] - fkFetlock(sampleMove(mv, i / N, rest), L)[1] > 0.6) return i / N;
  return 1;
}
export function gaitDemo(mv: GoatMove) { // in -> three cycles -> out
  return gaitRampKeys(mv, [{ from:0, to:1, amp0:0, amp1:1, foot:1, tspan:inSlots(mv) },
                       { from:0, to:3, amp0:1, amp1:1 },
                       { from:0, to:1, amp0:1, amp1:0 }]);
}
// Intro, then c cycles, then outro. Used for the walks and trots in the idle.
export function gaitRunKeys(mv: GoatMove, c: number) {
  return gaitRampKeys(mv, [{ from:0, to:1, amp0:0, amp1:1, foot:1, tspan:inSlots(mv) },
                           { from:0, to:c, amp0:1, amp1:1 },
                           { from:0, to:1, amp0:1, amp1:0 }]);
}
