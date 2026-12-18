// The goat's behaviour on a coach card or in a tour: an opening move, then an
// idle that never stops, and a closing move when the card is dismissed.
//
// The driver runs on a "subject": anything with a mounted rig svg and a way to
// say whether it is still on screen. A coach card is one subject; the tour goat
// is another.
import { GoatRig } from "./goatRig";

// One step of a move list: a move, a wait (ms), or a turn to face the other way.
export interface SeqStep {
  move?: string;
  wait?: number;
  flip?: boolean;
}

// A coach card, as the driver sees it.
export interface CardSubject {
  key: string;
  svg: () => SVGSVGElement | null;
  live: () => boolean;
  // While true, the card lets the goat move past its clipped edge.
  setLeaping: (on: boolean) => void;
}

// The label a closing strike hits, and the classes that show the hit.
export interface KnockTarget {
  target: HTMLElement;
  knocked: string;
  soft: string;
}

// A target's position already in the goat's own frame, for a goat whose host
// is mirrored: the caller reflects the target about the host's centre.
export interface KnockBox {
  left: number;
  mid: number;
}

export interface DriveOptions {
  key: string;
  svg: SVGSVGElement | (() => SVGSVGElement | null);
  live: () => boolean;
  onActivity?: (move: string, dur: number) => void;
  onPause?: () => void;
  noGait?: () => boolean;
  // ms at rest before the first move (default OPEN_DELAY)
  lead?: number | null;
  first?: string;
  seq?: SeqStep[];
  onSeqDone?: () => void;
}

// A driven subject and its timers.
interface Sub {
  svg: DriveOptions["svg"];
  live: () => boolean;
  onActivity?: DriveOptions["onActivity"];
  onPause?: () => void;
  noGait?: () => boolean;
  t?: number; // overlay timer
  lead?: number;
  gap?: number;
  flick?: number;
  dbl?: number;
  seqT?: number;
  base?: string; // the move running now ('' while standing)
  lastFam?: string; // the previous activity, so the picker never repeats it
  next?: string | null;
  nextFam?: string;
  lastOver?: string | null;
}

// The idle activities. Each starts and ends at rest, so they chain without a pop.
var IDLE_BASES = ['walk1', 'walk2', 'walk3', 'trot1', 'trot2', 'trot3',
                  'scratch1', 'scratch2', 'scratch3', 'rub1', 'rub2', 'rub3',
                  'excited1', 'excited2', 'excited3',
                  'bleat']; // bleat moves 18 joints, so it takes a turn instead of layering
// A gait runs as intro -> a random 1-6 cycles -> outro.
var IS_GAIT: Record<string, number> = { walk1:1, walk2:1, walk3:1, trot1:1, trot2:1, trot3:1 };
var CYC_MIN = 1, CYC_MAX = 6;
// Small moves (flicks) on top of whatever runs, every 1-5s. A flick replaces only
// its own joint, so it is skipped when the running move already animates that joint.
var IDLE_OVERLAYS = ['blink', 'mouth', 'ear', 'tail'];
var OVER_MIN = 1000, OVER_MAX = 5000;
var OPEN_DELAY = 1000; // at rest after the card appears, before the opening move
var GAP_MIN = 1000, GAP_MAX = 4000; // a random pause at rest between activities
var FLICK_MIN = 350, FLICK_MAX = 1100; // flicks come faster during a pause
// Some flicks come in pairs, like a double blink.
var DOUBLE: Record<string, number> = { blink:1, ear:1, tail:1 };
var DOUBLE_CHANCE = 0.4, DBL_GAP_MIN = 70, DBL_GAP_MAX = 180;
var ownsCache: Record<string, string[]> = {};
function ownedBy(move: string) { return ownsCache[move] || (ownsCache[move] = GoatRig.owns(move)); }

var subs: Record<string, Sub> = {}; // key -> subject + its timers

export var REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
export function reduced() { return !!window.matchMedia && window.matchMedia(REDUCED_QUERY).matches; }
function pick(list: string[], not: string | null | undefined): string | null {
  if (!list.length) return null;
  var n = list[(Math.random() * list.length) | 0];
  return (n === not && list.length > 1) ? pick(list, not) : n; // never the same one twice running
}
function svgOf(st: Sub) { return typeof st.svg === 'function' ? st.svg() : st.svg; }

// Fire one flick, and sometimes fire it again right after the first ends.
function fireOver(k: string, name: string) {
  var st = subs[k]; if (!st) return;
  var svg = svgOf(st); if (!svg) return;
  var twice = DOUBLE[name] && Math.random() < DOUBLE_CHANCE;
  GoatRig.over(name, svg, twice ? function () {
    var st2 = subs[k]; if (!st2) return;
    st2.dbl = window.setTimeout(function () {
      st2.dbl = 0;
      var st3 = subs[k];
      if (alive(st3)) GoatRig.over(name, svgOf(st3)!);
    }, DBL_GAP_MIN + Math.random() * (DBL_GAP_MAX - DBL_GAP_MIN));
  } : undefined);
}
function alive(st: Sub | undefined): st is Sub { return !!st && !!svgOf(st) && st.live(); }

// Stop driving a subject and clear all its timers. The rig keeps its pose.
export function halt(k: string) {
  var st = subs[k];
  if (st) { if (st.t) clearTimeout(st.t); if (st.lead) clearTimeout(st.lead);
            if (st.gap) clearTimeout(st.gap); if (st.flick) clearTimeout(st.flick);
            if (st.dbl) clearTimeout(st.dbl); if (st.seqT) clearTimeout(st.seqT);
            if (st.onPause) st.onPause(); }
  delete subs[k];
}

// Choose the next activity: a family first, then a length if it is a gait.
// noGait() true (no room to walk) leaves the gaits out.
function nextActivity(lastFam: string | undefined, st: Sub | undefined) {
  var list = (st && st.noGait && st.noGait()) ? IDLE_BASES.filter(function (n) { return !IS_GAIT[n]; })
                                              : IDLE_BASES;
  var f = pick(list, lastFam)!;
  return { fam: f, move: IS_GAIT[f] ? f + 'x' + (CYC_MIN + ((Math.random() * (CYC_MAX - CYC_MIN + 1)) | 0)) : f };
}

// Stand at rest for a random beat, then the next activity.
function pause(k: string) {
  var st = subs[k]; if (!st) return;
  st.base = '';
  if (st.onPause) st.onPause();
  var nx = nextActivity(st.lastFam, st);
  st.next = nx.move; st.nextFam = nx.fam;
  // Bake the next clip now, while the goat stands still, so it doesn't stutter
  // when it starts.
  window.setTimeout(function () {
    var m = GoatRig.moves[nx.move];
    if (m) { void m.keys; if (GoatRig.travel) GoatRig.travel(nx.move); }
  }, 50);
  st.gap = window.setTimeout(function () { st.gap = 0; if (alive(st)) idle(k); },
                             GAP_MIN + Math.random() * (GAP_MAX - GAP_MIN));
  if (!st.t) scheduleOverlay(k);
  pauseFlick(k);
}

// During a pause, flicks run at their own, faster pace. The chain stops when
// the next activity starts (st.base is set again).
function pauseFlick(k: string) {
  var st: Sub | undefined = subs[k]; if (!st || st.flick) return;
  st.flick = window.setTimeout(function () {
    st!.flick = 0; st = subs[k];
    if (!alive(st) || st.base) return; // the pause is over
    var n = pick(IDLE_OVERLAYS, st.lastOver)!;
    st.lastOver = n;
    fireOver(k, n); // nothing owns a joint at rest, so any of them
    pauseFlick(k);
  }, FLICK_MIN + Math.random() * (FLICK_MAX - FLICK_MIN));
}

// One activity, then a pause, then the next, forever.
function idle(k: string) {
  var st = subs[k]; if (!st) return;
  var svg = svgOf(st); if (!svg) return;
  if (reduced()) { GoatRig.stop(svg); return; }
  if (!st.next) { var nx = nextActivity(st.lastFam, st); st.next = nx.move; st.nextFam = nx.fam; }
  var mv = st.next, fam = st.nextFam;
  st.next = null;
  st.lastFam = fam; st.base = mv;
  if (st.onActivity) st.onActivity(mv, GoatRig.moves[mv] ? GoatRig.moves[mv].dur : 0);
  GoatRig.play(mv, function () { if (alive(subs[k])) pause(k); }, svg);
  if (!st.t) scheduleOverlay(k);
}

function scheduleOverlay(k: string) {
  var st = subs[k]; if (!st) return;
  st.t = window.setTimeout(function () {
    var st = subs[k]; if (!st) return;
    st.t = 0;
    if (!alive(st)) { halt(k); return; }
    var busy = ownedBy(st.base || ''), ok = IDLE_OVERLAYS.filter(function (o) {
      return busy.indexOf(GoatRig.overlays[o][0]) < 0;
    });
    var n = pick(ok, null);
    if (n) fireOver(k, n);
    scheduleOverlay(k);
  }, OVER_MIN + Math.random() * (OVER_MAX - OVER_MIN));
}

// Start a subject: hold rest for `lead` ms, play `seq` (or `first`) if given,
// then idle forever.
export function drive(o: DriveOptions) {
  watchReduced();
  halt(o.key);
  var svg = typeof o.svg === 'function' ? o.svg() : o.svg;
  if (!svg) return false;
  GoatRig.stop(svg); // hold the rest pose while things settle
  if (reduced()) { if (o.onSeqDone) o.onSeqDone(); return true; }
  var st: Sub = subs[o.key] = { svg:o.svg, live:o.live, onActivity:o.onActivity, onPause:o.onPause, noGait:o.noGait };
  st.lead = window.setTimeout(function () { // ...then a beat, THEN the first move
    st.lead = 0;
    if (!alive(subs[o.key])) { halt(o.key); return; }
    // The opening may be a sequence with waits; when it ends, the idle starts.
    var seq = (o.seq && o.seq.length) ? o.seq
            : (o.first && GoatRig.moves[o.first]) ? [{ move: o.first }] : [];
    if (!seq.length) { idle(o.key); return; }
    (function step(i: number) {
      if (!alive(subs[o.key])) { halt(o.key); return; }
      if (i >= seq.length) { if (o.onSeqDone) o.onSeqDone(); pause(o.key); return; }
      var e = seq[i];
      if (e.wait) {
        st.base = ''; // standing still, so every overlay is eligible
        st.seqT = window.setTimeout(function () { st.seqT = 0; step(i + 1); }, e.wait);
      } else {
        st.base = e.move;
        if (st.onActivity) st.onActivity(e.move!, GoatRig.moves[e.move!].dur);
        GoatRig.play(e.move!, function () { step(i + 1); }, svgOf(st)!);
      }
      if (!st.t) scheduleOverlay(o.key); // blinks and ear flicks run right through it
    })(0);
  }, o.lead == null ? OPEN_DELAY : o.lead);
  return true;
}

// ── a coach card, as a subject ──

// Start a card's goat: its opening move, then the idle. The card stops clipping
// for the length of the opening, since some openings leave the badge.
export function enter(card: CardSubject, opts: { opening: string }) {
  resetCloser(card);
  var seq = parseSeq(opts.opening);
  if (!seq.length || !card.svg()) return false;
  card.setLeaping(true);
  return drive({ key: card.key, svg: card.svg, live: card.live, seq: seq,
                 onSeqDone: function () { card.setLeaping(false); } });
}

// A move list: move names, waits ("1s" or a bare number of ms) and "flip".
export function parseSeq(raw: string | null | undefined): SeqStep[] {
  if (!raw) return [];
  return raw.split(/[\s,]+/).map(function (tok): SeqStep | null {
    if (tok === 'flip') return { flip: true }; // turn around, so the HIND end strikes
    var ms = /^(\d+(?:\.\d+)?)(ms|s)?$/.exec(tok);
    if (ms) return { wait: parseFloat(ms[1]) * (ms[2] === 's' ? 1000 : 1) };
    return GoatRig.moves[tok] ? { move: tok } : null;
  }).filter(Boolean) as SeqStep[];
}

// A random closer: a jump (1-3), then either a headbutt (1-3), or a flip and a
// buck (1-3). The long jumps (4-6) are left out so a close stays short.
export function randomCloser() {
  var jump = 'jump' + (1 + (Math.random() * 3 | 0));
  return Math.random() < 0.5
    ? jump + ' headbutt' + (1 + (Math.random() * 3 | 0))
    : jump + ' flip buck' + (1 + (Math.random() * 3 | 0));
}

// Cards whose closing move is running: key -> the card and its done callback.
var closers: Record<string, { card: CardSubject; done: () => void; svg: SVGSVGElement }> = {};
// Each card's last close: the label it knocks, so resetCloser can undo the knock,
// and its cancel. Kept after done, since the strike's last frame can still be pending.
var closes: Record<string, { knock?: KnockTarget; cancel: () => void }> = {};
// Strikes started by knock() that are still running, for stopAll.
var knocking = new Set<() => void>();

// Play the card's closing move, then call done. "random" picks randomCloser().
// Returns false (and doesn't call done) when there is no move to play.
export function exit(card: CardSubject, opts: { closing: string; knock?: KnockTarget }, done: () => void) {
  watchReduced();
  var raw = opts.closing, svg = card.svg();
  if (!raw || !svg) return false;
  if (raw.trim() === 'random') raw = randomCloser();
  var seq = parseSeq(raw); // same grammar as the opening: moves, waits, flip
  if (!seq.length) return false;
  halt(card.key);
  if (reduced()) { done(); return true; }
  // The entrance animation keeps its last frame, and an animated transform
  // beats the inline one the closer sets, so it has to go.
  svg.style.animation = 'none';
  card.setLeaping(true); // it leaves the badge, past the card's clipped edge
  var key = card.key;
  closers[key] = { card: card, done: done, svg: svg };
  closes[key] = { knock: opts.knock,
                  cancel: runCloser(svg, seq, function () { delete closers[key]; done(); }, opts.knock) };
  return true;
}

// Run a move list whose last move strikes `target`, then call done. The same
// measured travel and contact timing a coach card's close uses. Returns a cancel
// that stops the strike's pending wait and frame; the caller undoes the knock.
// If motion becomes reduced mid-strike, the knock is undone and done fires, as a
// closing card's does, so the caller moves on to its rest pose.
export function knock(svg: SVGSVGElement, seq: SeqStep[], target: KnockTarget, done: () => void,
                      opts?: { box?: KnockBox }): () => void {
  watchReduced();
  if (reduced() || !seq.length) { done(); return function () {}; }
  svg.style.animation = 'none';
  var over = false;
  function finish() { over = true; knocking.delete(stopNow); }
  function stopNow() {
    finish();
    cancel();
    GoatRig.stop(svg); // so the move's done never fires
    unknock(target);
    done();
  }
  var cancel = runCloser(svg, seq, function () { finish(); done(); }, target, opts && opts.box);
  if (!over) knocking.add(stopNow);
  return function () { finish(); cancel(); };
}

function unknock(kn: KnockTarget) {
  kn.target.classList.remove(kn.knocked, kn.soft);
  kn.target.style.removeProperty('--shove');
}

// Undo a close: the card's clipping, the goat's travel and the knocked label.
function resetCloser(card: CardSubject) {
  card.setLeaping(false);
  var svg = card.svg(); if (svg) svg.style.transform = '';
  var c = closes[card.key];
  if (c) { delete closes[card.key]; if (c.knock) unknock(c.knock); c.cancel(); }
}

// Where a label's letters are. A block label's box starts at the card's content
// edge, left of the floated goat, while its words start after the goat.
function textBox(el: HTMLElement) {
  var b = el.getBoundingClientRect(), L = b.left, T = b.top, B = b.bottom, i;
  // A label without text is its own box.
  if (!(el.textContent || '').trim()) return { left: L, mid: (T + B) / 2 };
  try {
    var r = document.createRange(); r.selectNodeContents(el);
    var rs = r.getClientRects();
    if (rs.length) {
      L = Infinity; T = Infinity; B = -Infinity;
      for (i = 0; i < rs.length; i++) { L = Math.min(L, rs[i].left); T = Math.min(T, rs[i].top); B = Math.max(B, rs[i].bottom); }
    }
  } catch { /* keep the box */ }
  var mid = (T + B) / 2;
  // The middle of the glyphs, not of the line box (which adds half-leading
  // above and below). The canvas gives the ink's extent.
  try {
    var cs = getComputedStyle(el);
    var cx = textBoxCanvas || (textBoxCanvas = document.createElement('canvas').getContext('2d'));
    cx!.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + '/' + cs.lineHeight + ' ' + cs.fontFamily;
    var m = cx!.measureText((el.textContent || '').trim());
    if (m && m.fontBoundingBoxAscent != null && m.actualBoundingBoxAscent != null) {
      var half = ((B - T) - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2;
      var base = T + half + m.fontBoundingBoxAscent; // the baseline the glyphs sit on
      mid = base + (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2;
    }
  } catch { /* keep the line box's middle */ }
  return { left: L, mid: mid };
}
var textBoxCanvas: CanvasRenderingContext2D | null = null;

// A kick lands a little below the middle of the glyphs.
var KICK_DROP = 2;
// Per-move tuning from Goat Studio's strike lab. Moves not listed use the defaults.
var SHOVE = 17; // px the label is thrown by a full strike
var STRIKE_TUNE: Record<string, { nudgeX?: number; shove?: number; soft?: boolean; drop?: number; bias?: number; lead?: number }> = {
  buck3:     { nudgeX: -5 },
  headbutt2: { shove: 7, soft: true } // the soft jab
};
// How far into the contact window the label reacts: 0 is the instant the hoof
// reaches the letter, 1 is full extension.
var HIT_BIAS = 0.25;

// Run a closing sequence: every move before the last carries the goat to the
// label, and the last move is the strike.
// - How far to travel is measured: the distance that puts the nose (or, turned
//   away, the hind hoof) on the label's text at the strike's contact frame.
// - A carrying move moves the goat only while its feet are off the floor
//   (GoatRig.airborne), so it doesn't skate.
// - The label takes the hit at the measured contact frame.
// - `box`, when given, stands in for measuring the label's text.
// Returns a cancel for this run's pending wait and frame. They are kept apart
// because timer ids and frame ids can be the same number: each must be
// cancelled only with its own function.
function runCloser(svg: SVGSVGElement, seq: SeqStep[], done: () => void, knock?: KnockTarget, box?: KnockBox) {
  var hitTimer = 0, hitRaf = 0;
  var label = knock && knock.target;
  var strike: string | null = null, faces = 1, flipAtStrike = 1, k;
  for (k = 0; k < seq.length; k++) { // which way is it facing when it strikes?
    if (seq[k].flip) faces = -faces;
    if (seq[k].move) { strike = seq[k].move!; flipAtStrike = faces; }
  }
  // Facing the label, the head strikes (contact); turned away, the hind hooves (kick).
  var con: any = (label && strike) ? (flipAtStrike < 0 ? GoatRig.kick(strike) : GoatRig.contact(strike)) : null;
  var tune = (strike && STRIKE_TUNE[strike]) || {};
  var drop = tune.drop != null ? tune.drop : KICK_DROP;
  var bias = tune.bias != null ? tune.bias : HIT_BIAS;
  var dx = 0, dy = 0;
  if (con) {
    var gr = svg.getBoundingClientRect(), tb = box || textBox(label!);
    if (flipAtStrike < 0) {
      // scaleX(-1) mirrors about the box centre, so a point `heel` across the box
      // lands at (1 - heel). The whole hoof lands on the first letter: it overlaps
      // the text by its own width.
      dx = tb.left - (gr.left + (1 - con.heel) * gr.width + con.reach) + (con.hoofW || 0);
      dy = tb.mid - (gr.top + con.hoofMid * gr.height) + drop;
    } else {
      // Facing it: land flush against the words and let the head's reach carry into them.
      dx = Math.max(0, tb.left - gr.right);
      dy = tb.mid - (gr.top + con.headMid * gr.height);
    }
    dx += (tune.nudgeX || 0);
  }
  var carriers = Math.max(1, seq.length - 1);
  var fx = 0, fy = 0, face = 1;
  // An inline transform beats a class rule, so the facing lives in the same string.
  function put(x: number, y: number, f: number) { svg.style.transform = 'translate(' + x + 'px,' + y + 'px)' + (f < 0 ? ' scaleX(-1)' : ''); }
  (function play(i: number) {
    if (i >= seq.length) { done(); return; }
    var e = seq[i];
    if (e.flip) { face = -face; put(fx, fy, face); play(i + 1); return; }
    if (e.wait) { hitTimer = window.setTimeout(function () { hitTimer = 0; play(i + 1); }, e.wait); return; }
    var name = e.move!, dur = GoatRig.moves[name].dur;
    var isStrike = (name === strike && i === seq.lastIndexOf(e));
    var carries = (i < carriers) && (dx !== 0 || dy !== 0);
    var ax = fx, ay = fy, bx = carries ? dx : fx, by = carries ? dy : fy;
    var air = carries ? GoatRig.airborne(name) : null;
    var span = isStrike && con ? con.at : dur;
    var t0 = performance.now(), hit = false;
    GoatRig.play(name, function () { fx = bx; fy = by; play(i + 1); }, svg);
    // The last move's final frame can still be pending. It would only place the
    // goat where this move starts, so it is dropped: one frame is pending at most.
    if (hitRaf) { cancelAnimationFrame(hitRaf); hitRaf = 0; }
    (function step(now: number) {
      hitRaf = 0;
      var t = now - t0, p;
      if (!carries) p = 1;
      else if (air && air.flies) p = t <= air.takeoff ? 0
             : t >= air.land ? 1 : ease((t - air.takeoff) / (air.land - air.takeoff));
      else p = ease(Math.min(1, t / Math.max(1, span)));
      put(ax + (bx - ax) * p, ay + (by - ay) * p, face);
      // The label moves when it is hit: for a kick, part way from first touch to
      // full extension (bias); for a headbutt, at the head's furthest point. Half
      // a frame early, because rAF only looks every ~17ms. tune.lead pulls one
      // strike earlier, in ms.
      if (isStrike && con && !hit) {
        var hitAt = (con.touchAt != null ? con.touchAt + (con.at - con.touchAt) * bias : con.at)
                    - 8 - (tune.lead || 0);
        if (t >= hitAt) {
          hit = true;
          label!.style.setProperty('--shove', (tune.shove != null ? tune.shove : SHOVE) + 'px');
          if (tune.soft) label!.classList.add(knock!.soft);
          label!.classList.add(knock!.knocked);
        }
      }
      if (t < dur) hitRaf = requestAnimationFrame(step);
    })(t0);
  })(0);
  return function cancel() {
    if (hitTimer) { clearTimeout(hitTimer); hitTimer = 0; }
    if (hitRaf) { cancelAnimationFrame(hitRaf); hitRaf = 0; }
  };
}

function ease(u: number) { return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; }

// Stop a card's goat at once, undo what a closing move had done to the card, and
// stop that closing move so its done callback never fires.
export function abort(card: CardSubject) {
  halt(card.key);
  resetCloser(card);
  var c = closers[card.key];
  if (c) { delete closers[card.key]; GoatRig.stop(c.svg); }
}

// When motion becomes reduced, every goat stops at its rest pose at once, and a
// card that is closing, or a strike that is running, finishes.
var watching = false;
function watchReduced() {
  if (watching || !window.matchMedia) return;
  var mq = window.matchMedia(REDUCED_QUERY);
  if (!mq || !mq.addEventListener) return;
  watching = true;
  mq.addEventListener('change', function (e) { if (e.matches) stopAll(); });
}
function stopAll() {
  Object.keys(closers).forEach(function (k) {
    var c = closers[k];
    abort(c.card);
    c.done();
  });
  knocking.forEach(function (stopNow) { stopNow(); });
  Object.keys(subs).forEach(function (k) {
    var svg = svgOf(subs[k]);
    halt(k);
    if (svg) GoatRig.stop(svg);
  });
}
