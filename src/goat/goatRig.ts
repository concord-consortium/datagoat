// Playback and measuring: mounting goats, the shared frame loop, overlays,
// and the travel, airborne, contact and kick measurements.
import type { Airborne, Pose } from "./types";
import { GOAT_RIG_SVG } from "./rigSvg";
import { applyPose, restPose } from "./rig";
import { GOAT_MOVES } from "./goatMoves";
import { sampleMove } from "./sample";

// The goat's drawn size, in px. The measurements below are made at this size,
// so --goat-width and --goat-height in index.css must match it.
export const GOAT_WIDTH = 56.25;
export const GOAT_HEIGHT = GOAT_WIDTH * 116 / 140; // the rig's 140:116 viewBox

// One mounted goat: its SVG, the move it is playing, and its overlay.
interface Mounted {
  svg: SVGSVGElement;
  clock: { name: string; t0: number; done?: (() => void) | null } | null;
  over?: { name: string; t0: number; joints: string[]; done?: () => void } | null;
}

  // Each mounted goat has its own clock, so a card's goat and the tour's goat
  // can play different moves. play() and stop() with no svg address every goat.
  var mounted: Mounted[] = [], raf = 0;

  function entry(svg: SVGSVGElement) { for (var i = 0; i < mounted.length; i++) if (mounted[i].svg === svg) return mounted[i]; return null; }

  function mount(host: HTMLElement): SVGSVGElement {
    host.innerHTML = GOAT_RIG_SVG;
    var svg = host.querySelector('svg')!;
    applyPose(svg, restPose());
    if (!entry(svg)) mounted.push({ svg: svg, clock: null });
    return svg;
  }
  function unmount(svg: SVGSVGElement) {
    for (var i = 0; i < mounted.length; i++) if (mounted[i].svg === svg) { mounted.splice(i, 1); return; }
  }

  // Each goat runs a base move and at most one overlay on top. An overlay moves
  // only a few joints, and replaces the base move's values for those joints while
  // it runs.
  var OVERLAY_JOINTS: Record<string, string[]> = { blink:['eye'], mouth:['jaw'], ear:['ear'], tail:['tail'] };

  function frame(now: number) {
    // Nothing animates while the tab is hidden. The loop stops here, and the
    // visibilitychange listener below starts it again.
    if (document.hidden) { raf = 0; return; }
    for (var i = 0; i < mounted.length; i++) {
      var g = mounted[i], c = g.clock, pose: Pose | null = null;
      if (c) {
        var m = GOAT_MOVES[c.name];
        var t = (now - c.t0) / m.dur;
        if (m.loop) { t = t % 1; pose = sampleMove(m, t, restPose()); }
        else if (t >= 1) {
          // Land on the move's final frame, then hand over. done() may start the next
          // move on this goat, so the check below reads every clock again.
          var done = c.done; g.clock = null;
          pose = sampleMove(m, 1, restPose());
          applyOver(g, now, pose); applyPose(g.svg, pose);
          if (done) done();
          continue;
        }
        else pose = sampleMove(m, t, restPose());
      } else if (g.over) pose = restPose(); // overlay alone: blinking while standing still
      if (!pose) continue;
      applyOver(g, now, pose);
      applyPose(g.svg, pose);
    }
    var any = false;
    for (var j = 0; j < mounted.length; j++) if (mounted[j].clock || mounted[j].over) { any = true; break; }
    raf = any ? requestAnimationFrame(frame) : 0;
  }

  // When the tab is shown again, restart the loop if a goat still has a move or
  // an overlay running. Moves keep their start times, so a move that should have
  // ended while the tab was hidden ends on the first frame.
  function resume() {
    if (document.hidden || raf) return;
    for (var j = 0; j < mounted.length; j++)
      if (mounted[j].clock || mounted[j].over) { raf = requestAnimationFrame(frame); return; }
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', resume);

  function applyOver(g: Mounted, now: number, pose: Pose) {
    var o = g.over; if (!o) return;
    var m = GOAT_MOVES[o.name], t = (now - o.t0) / m.dur;
    if (t >= 1) { g.over = null; var d = o.done; if (d) d(); return; }
    var op = sampleMove(m, t, restPose());
    for (var i = 0; i < o.joints.length; i++) { var J = o.joints[i]; pose[J] = op[J]; }
  }

  // svg omitted = every mounted goat.
  function play(name: string, done?: (() => void) | null, svg?: SVGSVGElement) {
    if (!GOAT_MOVES[name]) return;
    var g = svg ? entry(svg) : null;
    if (svg && !g) return;
    // Build a lazy clip's keys before the clock starts, so the clip plays
    // from its first frame.
    void GOAT_MOVES[name].keys;
    var t0 = performance.now();
    if (g) g.clock = { name:name, t0:t0, done:done };
    else { for (var i = 0; i < mounted.length; i++) mounted[i].clock = { name:name, t0:t0, done: i ? null : done }; }
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function stop(svg?: SVGSVGElement) {
    if (svg) { var g = entry(svg); if (g) { g.clock = null; g.over = null; applyPose(g.svg, restPose()); } return; }
    for (var i = 0; i < mounted.length; i++) { mounted[i].clock = null; mounted[i].over = null; applyPose(mounted[i].svg, restPose()); }
    if (raf) cancelAnimationFrame(raf); raf = 0;
  }

  // Fire an overlay on top of whatever that goat is already doing. Returns false if the name is
  // not an overlay, or if one is already running on this goat.
  function over(name: string, svg: SVGSVGElement, done?: () => void) {
    var j = OVERLAY_JOINTS[name]; if (!j) return false;
    var g = entry(svg); if (!g || g.over) return false;
    g.over = { name:name, t0:performance.now(), joints:j, done:done };
    if (!raf) raf = requestAnimationFrame(frame);
    return true;
  }
  // travel(name): how far the body must move, frame by frame, for the planted
  // hooves to stay put, in goat widths. Measured on a hidden rendered rig: each
  // frame, the hooves on the ground in both this frame and the last vote, and the
  // median wins. A hoof counts as planted relative to its own lift. CURVE_K
  // scales each gait so a planted hoof's mean net drift is zero.
  var CURVE_K: Record<string, number> = { walk1:0.850, walk2:0.810, walk3:0.992, trot1:0.835, trot2:0.880, trot3:0.830 };
// WALK_FIX: walk1 and walk2 also get their curve smoothed, because the median
// jumps between feet and the body surges. This removes measurement noise; it is
// not an ease.
var WALK_FIX: Record<string, { r: number }> = { walk1:{ r:2 }, walk2:{ r:2 } }; // walk1 / walk2 only -- walk3 and the trots are not in here
// Average the per-sample deltas, re-integrate, renormalise so the TOTAL distance travelled is
// exactly what was measured. r is the box half-width, in samples of the 64-sample curve.
function smoothCurve(C: number[], r: number) {
  var n = C.length - 1, v: number[] = [], i, j;
  for (i = 1; i <= n; i++) v.push(C[i] - C[i - 1]);
  var o: number[] = [];
  for (i = 0; i < v.length; i++) {
    var s = 0, c = 0;
    for (j = Math.max(0, i - r); j <= Math.min(v.length - 1, i + r); j++) { s += v[j]; c++; }
    o.push(s / c);
  }
  var X = [0];
  for (i = 0; i < o.length; i++) X.push(X[i] + o[i]);
  var sc = X[n] ? C[n] / X[n] : 1;
  for (i = 0; i <= n; i++) X[i] *= sc;
  return X;
}
  var MEAS_W = GOAT_WIDTH, measSvg: SVGSVGElement | null = null, travelCache: Record<string, number[]> = {};
  function measureRig(): SVGSVGElement {
    if (measSvg) return measSvg;
    var host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;left:-9999px;top:0;pointer-events:none;opacity:0';
    host.innerHTML = GOAT_RIG_SVG;
    document.body.appendChild(host);
    measSvg = host.querySelector('svg')!;
    measSvg.style.width = MEAS_W + 'px';
    measSvg.style.height = (MEAS_W * 116 / 140) + 'px';
    measSvg.style.display = 'block';
    return measSvg;
  }
  function travel(name: string): number[] | null {
    if (travelCache[name]) return travelCache[name];
    var m = GOAT_MOVES[name]; if (!m) return null;
    var svg = measureRig(), N = 64, L4 = ['hoofFN', 'hoofFF', 'hoofHN', 'hoofHF'];
    var xs: Record<string, number>[] = [], ys: Record<string, number>[] = [], i, j, L: string;
    for (i = 0; i <= N; i++) {
      applyPose(svg, sampleMove(m, i / N, restPose()));
      var xr: Record<string, number> = {}, yr: Record<string, number> = {};
      for (j = 0; j < 4; j++) {
        var r = svg.querySelector('[data-bone="' + L4[j] + '"]:not([data-ghost])')!.getBoundingClientRect();
        xr[L4[j]] = r.right; // the toe: the point the hoof rolls over, so the stillest one
        yr[L4[j]] = r.bottom;
      }
      xs.push(xr); ys.push(yr);
    }
    var meta: Record<string, any> = {};
    for (j = 0; j < 4; j++) {
      L = L4[j];
      var col = ys.map(function (r) { return r[L]; });
      var floor = Math.max.apply(null, col), lift = floor - Math.min.apply(null, col);
      meta[L] = { floor: floor, tol: Math.max(0.08, lift * 0.25), use: lift >= 0.15 };
    }
    var X = [0], v = 0;
    for (i = 1; i <= N; i++) {
      var d: number[] = [];
      for (j = 0; j < 4; j++) {
        L = L4[j]; var mt = meta[L]; if (!mt.use) continue;
        if (mt.floor - ys[i][L] < mt.tol && mt.floor - ys[i - 1][L] < mt.tol) d.push(xs[i - 1][L] - xs[i][L]);
      }
      if (d.length) {
        d.sort(function (a, b) { return a - b; });
        v = d.length % 2 ? d[(d.length - 1) >> 1] : (d[d.length / 2 - 1] + d[d.length / 2]) / 2;
      }
      X.push(X[i - 1] + v);
    }
    var fam = name.replace(/(x\d+|In|Out)$/, ''), fx = WALK_FIX[fam];
    var k = (fx ? CURVE_K[fam] : CURVE_K[name.replace(/x\d+$/, '')]) || 1;
    for (i = 0; i <= N; i++) X[i] = X[i] / MEAS_W * k; // goat-widths, so a resize cannot stale it
    if (fx) X = smoothCurve(X, fx.r);
    return (travelCache[name] = X);
  }

  // airborne(name): when a move is off the ground, in ms: the first and last
  // frame where the lowest hoof has left the floor. Measured on the same hidden
  // rig as travel().
  var airCache: Record<string, Airborne> = {};
  function airborne(name: string): Airborne | null {
    if (airCache[name]) return airCache[name];
    var m = GOAT_MOVES[name]; if (!m) return null;
    var svg = measureRig(), N = 48, L4 = ['hoofFN', 'hoofFF', 'hoofHN', 'hoofHF'], low: number[] = [], i, j;
    for (i = 0; i <= N; i++) {
      applyPose(svg, sampleMove(m, i / N, restPose()));
      var b = -1e9;
      for (j = 0; j < 4; j++)
        b = Math.max(b, svg.querySelector('[data-bone="' + L4[j] + '"]:not([data-ghost])')!.getBoundingClientRect().bottom);
      low.push(b); // the lowest hoof: still down = not airborne
    }
    var floor = Math.max.apply(null, low), a = -1, z = -1;
    for (i = 0; i <= N; i++) if (floor - low[i] > 1.0) { if (a < 0) a = i; z = i; }
    var r = (a < 0) ? { takeoff: 0, land: m.dur, dur: m.dur, flies: false }
                    : { takeoff: a / N * m.dur, land: z / N * m.dur, dur: m.dur, flies: true };
    return (airCache[name] = r);
  }

  // contact(name): when a headbutt connects: the frame where the head reaches
  // furthest forward. Also reports where the nose and head sit in the goat's box,
  // so a caller can aim it.
  var hitCache: Record<string, any> = {};
  function contact(name: string) {
    if (hitCache[name]) return hitCache[name];
    var m = GOAT_MOVES[name]; if (!m) return null;
    var svg = measureRig(), N = 120, xs: number[] = [], i;
    for (i = 0; i <= N; i++) {
      applyPose(svg, sampleMove(m, i / N, restPose()));
      xs.push(svg.querySelector('[data-bone="head"]:not([data-ghost])')!.getBoundingClientRect().right);
    }
    var box = svg.getBoundingClientRect(), rest = xs[0], mx = -1e9, at = 0;
    for (i = 0; i <= N; i++) if (xs[i] > mx) { mx = xs[i]; at = i; }
    // Use the first strike, not the biggest: the earliest local maximum within 5%
    // of the furthest reach (headbutt1 and headbutt3 strike twice).
    for (i = 1; i < N; i++)
      if (xs[i] >= xs[i - 1] && xs[i] >= xs[i + 1] && (xs[i] - rest) >= (mx - rest) * 0.95) { at = i; break; }
    // Measure the head at the strike frame.
    applyPose(svg, sampleMove(m, at / N, restPose()));
    var h0 = svg.querySelector('[data-bone="head"]:not([data-ghost])')!.getBoundingClientRect();
    return (hitCache[name] = { at: at / N * m.dur, dur: m.dur, reach: xs[at] - rest,
                               nose: (rest - box.left) / box.width, // across the goat's box
                               headMid: ((h0.top + h0.bottom) / 2 - box.top) / box.height }); // and down it
  }

  // kick(name): when a buck's hind hoof kicks, and where it is. With the goat
  // flipped to face away, the hind hooves are the end aimed at the target.
  var MIN_APPROACH = 2; // px of travel a kicking hoof must have left before it touches
  var kickCache: Record<string, any> = {};
  function kick(name: string) {
    if (kickCache[name]) return kickCache[name];
    var m = GOAT_MOVES[name]; if (!m) return null;
    // Follow whichever hind hoof reaches furthest back, not the midpoint of the two.
    var svg = measureRig(), N = 120, L = ['hoofHN', 'hoofHF'], xs: number[][] = [[], []], ys: number[][] = [[], []], ws: number[][] = [[], []], i, j;
    for (i = 0; i <= N; i++) {
      applyPose(svg, sampleMove(m, i / N, restPose()));
      for (j = 0; j < 2; j++) {
        var r = svg.querySelector('[data-bone="' + L[j] + '"]:not([data-ghost])')!.getBoundingClientRect();
        xs[j].push(r.left); ys[j].push((r.top + r.bottom) / 2); ws[j].push(r.width);
      }
    }
    var box = svg.getBoundingClientRect(), best = -1e9, at = 0, leg = 0;
    for (j = 0; j < 2; j++) for (i = 0; i <= N; i++)
      if (xs[j][0] - xs[j][i] > best) { best = xs[j][0] - xs[j][i]; at = i; leg = j; }
    // touchAt: when the hoof first reaches the target, which is before full
    // extension. The goat is placed so the hoof overlaps the target by its own width
    // at full extension, so it first touches one hoof width earlier. The overlap is
    // capped so the hoof always travels at least MIN_APPROACH px before it touches.
    var hw = ws[leg][at], over = Math.min(hw, Math.max(0, best - MIN_APPROACH));
    var want = best - over, touch = at;
    for (i = 0; i <= N; i++) if (xs[leg][0] - xs[leg][i] >= want) { touch = i; break; }
    return (kickCache[name] = { at: at / N * m.dur, dur: m.dur, reach: best,
                                touchAt: touch / N * m.dur, // first contact
                                heel: (xs[leg][0] - box.left) / box.width, // across the box, at rest
                                hoofMid: (ys[leg][at] - box.top) / box.height, // down it, at the kick
                                hoofW: over, hoofInk: hw });
  }

  // Which joints a move animates -- so a caller can tell whether an overlay would fight the base.
  function owns(name: string): string[] {
    var m = GOAT_MOVES[name]; if (!m) return [];
    var r = restPose(), hit: Record<string, number> = {};
    for (var k = 0; k <= 24; k++) {
      var pp = sampleMove(m, k / 24, restPose());
      for (var q in pp) if (Math.abs((pp[q] || 0) - (r[q] || 0)) > 0.02) hit[q] = 1;
    }
    return Object.keys(hit);
  }

export const GoatRig = { mount:mount, unmount:unmount, play:play, stop:stop, over:over, owns:owns, airborne:airborne, contact:contact, kick:kick,
           overlays:OVERLAY_JOINTS, travel:travel,
           moves:GOAT_MOVES, rest:restPose, applyPose:applyPose, sample:sampleMove,
           SVG:GOAT_RIG_SVG };
