// The goat at the end of the dashboard header's message line. A calm message
// gets one quiet move; a lively one gets a routine: two warm-up moves, a jump,
// and a strike that knocks the message's icon off the header.
import { GoatRig } from "./goatRig";
import { drive, halt, knock, reduced, type SeqStep } from "./coachGoat";

// Any two may open, a family may repeat with another variant; only the same
// move twice running is ruled out.
export const OPENER_POOL = ['pronk1', 'pronk2', 'pronk3',
                            'rear1', 'rear2', 'rear3',
                            'flehmen1', 'flehmen2', 'flehmen3'];
export const CALM_MOVES = ['scratch1', 'scratch2', 'scratch3', 'rub1', 'rub2', 'rub3', 'eat1', 'eat2', 'bleat'];
var JUMPS = ['jump1', 'jump2', 'jump3', 'jump4', 'jump5', 'jump6'];
var HEADBUTTS = ['headbutt1', 'headbutt2'];
var BUCKS = ['buck1', 'buck2', 'buck3'];
var FLEHMENS = ['flehmen1', 'flehmen2', 'flehmen3'];
var ARCS: Arc[] = ['mid', 'roll', 'boom'];

var CALM_DELAY = 1000;
// The 62% keyframe of the boom's flight (iconBoomX, 1.05s): the icon is back at the goat.
var BOOM_HIT = 1050 * 0.62;
// yes2/yes3 wind up before the nod shows, so the reaction starts this far ahead of the impact.
var YES_LEAD = 180;
// goatShoved's duration.
var SHOVE_MS = 520;
// goatShoved's final frame, if the host doesn't declare --shove-rest.
var SHOVE_REST = '9.5%';

export type Arc = 'mid' | 'roll' | 'boom';

export interface RoutinePlan {
  opener: [string, string];
  jump: string;
  butted: boolean;
  strike: string;
  arc: Arc;
}

export interface LivelyParts {
  key: string;
  svg: SVGSVGElement;
  // The goat's mirrored host.
  host: HTMLElement;
  // The icon box the strike knocks.
  icon: HTMLElement;
  // The icon flies past this element's left edge.
  screen: HTMLElement;
  // A 'roll' lands on this line.
  accentLine: HTMLElement | null;
  classes: { knocked: string; soft: string; shoved: string; arcs: Record<Arc, string> };
  live: () => boolean;
}

function pick<T>(list: T[], random: () => number): T { return list[(random() * list.length) | 0]; }

export function planRoutine(random: () => number = Math.random): RoutinePlan {
  var m1 = pick(OPENER_POOL, random), m2 = pick(OPENER_POOL, random);
  while (m2 === m1) m2 = pick(OPENER_POOL, random);
  var jump = pick(JUMPS, random);
  var butted = random() < 0.5;
  var strike = pick(butted ? HEADBUTTS : BUCKS, random);
  return { opener: [m1, m2], jump: jump, butted: butted, strike: strike, arc: pick(ARCS, random) };
}

// A headbutt faces the icon; a buck turns away so the hind hooves strike.
export function strikeSeq(plan: RoutinePlan): SeqStep[] {
  return plan.butted
    ? [{ move: plan.jump }, { move: plan.strike }]
    : [{ move: plan.jump }, { flip: true }, { move: plan.strike }];
}

// A run's stop undoes what it changed on the elements it was given. Runs that
// share elements must be stopped before the next one starts, or the older stop
// resets the newer run's goat; an effect's cleanup does exactly that.
export function runCalm(svg: SVGSVGElement): () => void {
  var stopped = false, t = 0, started = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    if (t) clearTimeout(t);
    if (started) GoatRig.stop(svg);
  }
  if (reduced()) return stop;
  t = window.setTimeout(function () {
    t = 0;
    started = true;
    GoatRig.play(pick(CALM_MOVES, Math.random), function () { if (!stopped) GoatRig.stop(svg); }, svg);
  }, CALM_DELAY);
  return stop;
}

export function idleInPlace(parts: Pick<LivelyParts, 'key' | 'svg' | 'live'>) {
  drive({ key: parts.key, svg: parts.svg, live: parts.live, noGait: function () { return true; }, lead: 0 });
}

// The leftmost painted pixel of the goat. The svg's box is wider than the
// drawing, and the boom has to meet the goat, not the box.
function inkLeft(svg: SVGSVGElement) {
  var l = Infinity;
  svg.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line').forEach(function (n) {
    var b = n.getBoundingClientRect();
    if (b.width || b.height) l = Math.min(l, b.left);
  });
  return isFinite(l) ? l : svg.getBoundingClientRect().left;
}

function resetParts(p: LivelyParts) {
  var c = p.classes;
  p.icon.classList.remove(c.knocked, c.soft, c.arcs.mid, c.arcs.roll, c.arcs.boom);
  ['--fly', '--drop', '--boom-hit', '--shove'].forEach(function (v) { p.icon.style.removeProperty(v); });
  p.host.classList.remove(c.shoved);
  p.host.style.transform = '';
  p.svg.style.transform = '';
  // knock() turns the svg's animation off; the host's pop-in needs it back.
  p.svg.style.animation = '';
}

export function runLively(parts: LivelyParts, plan: RoutinePlan = planRoutine()): () => void {
  var key = parts.key, svg = parts.svg, host = parts.host, icon = parts.icon, classes = parts.classes;
  var stopped = false, timers: number[] = [], offs: (() => void)[] = [], cancelKnock: (() => void) | null = null;
  function alive() { return !stopped && parts.live(); }
  function later(ms: number, fn: () => void) {
    timers.push(window.setTimeout(function () { if (alive()) fn(); }, ms));
  }
  function play(mv: string, fn: () => void) { GoatRig.play(mv, function () { if (alive()) fn(); }, svg); }
  function stop() {
    if (stopped) return;
    stopped = true;
    timers.forEach(clearTimeout); timers = [];
    offs.forEach(function (off) { off(); }); offs = [];
    // Also after the strike's done: its last frame can still be pending.
    if (cancelKnock) { cancelKnock(); cancelKnock = null; }
    halt(key);
    GoatRig.stop(svg);
    resetParts(parts);
  }

  resetParts(parts);
  if (reduced()) return stop;
  halt(key);

  function strike() {
    var ir = icon.getBoundingClientRect(), sr = parts.screen.getBoundingClientRect();
    // Past the screen's left edge, and its own width again so it is fully clear.
    icon.style.setProperty('--fly', -(ir.right - sr.left + ir.width) + 'px');
    icon.classList.add(classes.arcs[plan.arc]);
    if (plan.arc === 'roll' && parts.accentLine)
      icon.style.setProperty('--drop', Math.max(8, parts.accentLine.getBoundingClientRect().top - ir.bottom) + 'px');
    // The host is mirrored, so the icon is reflected about its centre into the
    // frame the strike's maths works in.
    var hr = host.getBoundingClientRect(), cx = hr.left + hr.width / 2;
    var box = { left: 2 * cx - ir.right, mid: ir.top + ir.height / 2 };

    var flying = false;
    if (plan.arc === 'boom') {
      var onStart = function (e: Event) {
        if (e.target !== icon) return; // the icon's own flight, not its svg's spin
        flying = true;
        icon.removeEventListener('animationstart', onStart);
        // He jumped, so where the icon comes back to is only known now.
        icon.style.setProperty('--boom-hit', Math.round(inkLeft(svg) - ir.right) + 'px');
        later(BOOM_HIT, function () {
          host.classList.add(classes.shoved);
          halt(key);
          later(SHOVE_MS, function () {
            // He stays knocked back: dropping the class alone would snap him home.
            var rest = getComputedStyle(host).getPropertyValue('--shove-rest').trim() || SHOVE_REST;
            host.classList.remove(classes.shoved);
            host.style.transform = 'translateX(' + rest + ') scaleX(-1)';
          });
        });
        later(Math.max(0, BOOM_HIT - YES_LEAD), function () {
          halt(key);
          play(plan.butted ? 'yes2' : 'yes3', function () {
            play(pick(FLEHMENS, Math.random), function () { idleInPlace(parts); });
          });
        });
      };
      icon.addEventListener('animationstart', onStart);
      offs.push(function () { icon.removeEventListener('animationstart', onStart); });
    }

    cancelKnock = knock(svg, strikeSeq(plan), { target: icon, knocked: classes.knocked, soft: classes.soft }, function () {
      if (!alive()) return;
      if (plan.arc !== 'boom') { idleInPlace(parts); return; }
      // On a boom the reaction owns him, but only once the icon flies. If its
      // flight never starts (no animation, reduced motion), he idles instead of
      // standing frozen.
      later(BOOM_HIT, function () {
        if (flying) return;
        icon.removeEventListener('animationstart', onStart);
        idleInPlace(parts);
      });
    }, { box: box });
  }

  // Played one by one, not handed to knock(): knock spreads the travel across
  // every move before the strike, and the travel belongs to the jump alone.
  play(plan.opener[0], function () { play(plan.opener[1], strike); });
  return stop;
}
