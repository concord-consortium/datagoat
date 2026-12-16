// Sampling a move at a point in time.
import type { GoatMove, Pose } from "./types";
import { LEG_LEGACY, LEG_OF, keepSoleUp, setLegLegacy, solveLeg, straightLower } from "./rig";

export function ease(u: number) { return u < 0.5 ? 2*u*u : 1 - Math.pow(-2*u + 2, 2) / 2; } // ease-in-out per segment
export function sampleMove(move: GoatMove, t: number, base: Pose): Pose {
  var out = Object.assign({}, base), keys = move.keys;
  var names: Record<string, number> = {}; keys.forEach(function (k) { Object.keys(k).forEach(function (n) { if (n !== 't' && n !== 'lin' && n[0] !== '_') names[n] = 1; }); });
  Object.keys(names).forEach(function (n) {
    var ks = keys.filter(function (k) { return n in k; });
    if (t <= ks[0].t) { out[n] = ks[0][n]; return; }
    for (var i = 1; i < ks.length; i++) {
      if (t <= ks[i].t) { var a = ks[i-1], b = ks[i], u = (t - a.t) / (b.t - a.t); if (!b.lin) u = ease(u); out[n] = a[n] + (b[n] - a[n]) * u; return; }
    }
    out[n] = ks[ks.length - 1][n];
  });
  // In-between frames: a hoof planted in both neighbouring keys gets its target
  // interpolated and the leg re-solved, so it can't drift off the ground between
  // keys. Use the solver the keys were built with: blade moves (move.blade) were
  // built with LEG_LEGACY = 0.
  var wasLegacy = LEG_LEGACY;
  setLegLegacy(move.blade ? 0 : 1);
  for (var i = 1; i < keys.length; i++) {
    if (t > keys[i].t) continue;
    var a = keys[i-1], b = keys[i];
    if (a._plant && b._plant && t > a.t) {
      var u = (t - a.t) / (b.t - a.t); if (!b.lin) u = ease(u);
      Object.keys(b._plant).forEach(function (L) {
        if (!a._plant[L]) return;
        var j = LEG_OF[L], pa = a._plant[L], pb = b._plant[L];
        solveLeg(out, L, [pa[0] + (pb[0]-pa[0])*u, pa[1] + (pb[1]-pa[1])*u], out[j[1]], true);
        out[j[2]] = -(out.rootR + out.rear + out.spin + out.body + out[j[0]] + out[j[1]]);
      });
    }
    break;
  }
  setLegLegacy(wasLegacy);
  // Joint limit: a hind hock can bend, but never past straight (it would point forward,
  // and the floor guard would then flip it back = a one-frame snap). The hoof keeps its angle to the ground.
  ['HN','HF'].forEach(function (L) { var j = LEG_OF[L], lim = straightLower(L);
    if (out[j[1]] > lim) { out[j[2]] += out[j[1]] - lim; out[j[1]] = lim; } });
  // Floor guard: no sole corner below the ground. move.floor = ground y (default
  // 105.5), or a function of t for moves that land somewhere else.
  var floor = typeof move.floor === 'function' ? move.floor(t) : (move.floor || 105.5);
  ['HN','HF','FN','FF'].forEach(function (L) { keepSoleUp(out, L, floor); });
  return out;
}
