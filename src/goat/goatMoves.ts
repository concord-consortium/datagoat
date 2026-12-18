// Builds the move library, in this order: the moves from buildMoves(), the
// lazily baked gait clips, and the blade re-bake.
import type { GoatKey, GoatMove } from "./types";
import { buildMoves } from "./moves";
import { gaitDemo, gaitEntry, gaitOut, gaitRunKeys, inSlots } from "./gaits";
import { setLegLegacy } from "./rig";

export var GOAT_MOVES = buildMoves();

['walk1','walk2','walk3','trot1','trot2','trot3'].forEach(function (n) {
  var mv = GOAT_MOVES[n], v = mv.v, g = mv.group;
  // Built on first use, not on load: baking a clip is slow, and nothing reads
  // `keys` until the clip plays. The getter builds the keys once, then replaces
  // itself with them.
  function lazyKeys(o: any, make: () => GoatKey[]): GoatMove {
    Object.defineProperty(o, 'keys', {
      configurable: true,
      get: function () {
        var k = make();
        Object.defineProperty(this, 'keys', { value:k, writable:true, configurable:true });
        return k;
      }
    });
    return o;
  }
  // `phase` is worked out on first read too: gaitEntry samples the whole gait.
  function lazyPhase(o: GoatMove, gait: GoatMove): GoatMove {
    Object.defineProperty(o, 'phase', {
      configurable: true, enumerable: true,
      get: function () {
        var p = gaitEntry(gait);
        Object.defineProperty(this, 'phase', { value:p, writable:true, configurable:true, enumerable:true });
        return p;
      }
    });
    return o;
  }
  GOAT_MOVES[n + 'In']  = lazyKeys({ group:g, v:'In ' + v,  label:'In ' + v, // intro + 3 cycles + outro
                            dur:mv.dur * (inSlots(mv) + 4), gait:n },
                            function () { return gaitDemo(mv); });
  GOAT_MOVES[n + 'Out'] = lazyPhase(lazyKeys({ group:g, v:'Out ' + v, label:'Out ' + v, dur:mv.dur, gait:n, outro:1 },
                            function () { return gaitOut(mv); }), mv);
});
['walk1','walk2','walk3','trot1','trot2','trot3'].forEach(function (n) {
  var mv = GOAT_MOVES[n], g = mv.group, v = mv.v;
  function lazy(o: any, make: () => GoatKey[]): GoatMove {
    Object.defineProperty(o, 'keys', { configurable: true, get: function () {
      var k = make();
      Object.defineProperty(this, 'keys', { value:k, writable:true, configurable:true });
      return k;
    }});
    return o;
  }
  for (var c = 1; c <= 6; c++) (function (c) {
    GOAT_MOVES[n + 'x' + c] = lazy(
      { group:g, v:v + ' x' + c, label:v + ' x' + c, gait:n,
        dur: mv.dur * (inSlots(mv) + c + 1) }, // intro + c cycles + outro, same as the In clip
      function () { return gaitRunKeys(mv, c); });
  })(c);
});

// Rebuild these with the blade fix on (see LEG_LEGACY in rig.ts).
export var BLADE_MOVES = ['headbutt2','eat1','eat2','scratch1','scratch2','scratch3',
                   'rub1','rub2','rub3','excited1','excited2','excited3','buck1','buck2','headbutt3',
                   'pronk1','pronk2','pronk3'];
(function () {
  setLegLegacy(0);
  var fixed = buildMoves();
  BLADE_MOVES.forEach(function (n) { GOAT_MOVES[n].keys = fixed[n].keys; GOAT_MOVES[n].blade = 1; });
  setLegLegacy(1);
})();
