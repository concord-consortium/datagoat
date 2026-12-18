// The move definitions. A new move from Goat Studio is pasted into
// buildMoves().
import type { GoatMoves, Pt } from "./types";
import { ALL4, GLARE, HIT, K, LUNGE, PLANT_ALL, REAR1, REAR2, REAR_FEET, arc, at, chews, jumpKeys, leanForward, limbTuck, linFrom, pronkKeys, settleFlip, trotMove, walkMove, withHead } from "./keys";
import { solveLeg } from "./rig";

export function buildMoves(): GoatMoves { return {
  // ── Walk ──
    // hindLift is high enough that the hind hooves visibly step instead of drag.
  walk1: walkMove('Walk', 1, { dur:1150, duty:0.72, roll:0.16, stride:24, frontReach:10, hindReach:11, frontLift:6.5, hindLift:5,
    frontRoll:30, hindRoll:16, frontFold:55, hindFold:25, frontBend:4, hindBend:25, pushBend:6, touchBend:10, bodyMotion:1, nod:1.2, pose:{} }),
  walk2: walkMove('Strut', 2, { dur:1300, duty:0.70, roll:0.16, stride:26, frontReach:11, hindReach:11, frontLift:9.5, hindLift:8, // head high, tail up, high knees
    frontRoll:35, hindRoll:18, frontFold:75, hindFold:30, frontBend:4, hindBend:25, pushBend:6, touchBend:10, bodyMotion:1, nod:1.4, pose:{ neck:-12, head:-8, tail:-22 } }),
  walk3: walkMove('Sniff along', 3, { dur:1600, duty:0.75, roll:0.14, stride:16, frontReach:6, hindReach:8, frontLift:4, hindLift:2, // nose down, short careful steps
    frontRoll:22, hindRoll:12, frontFold:40, hindFold:18, frontBend:4, hindBend:25, pushBend:6, touchBend:10, bodyMotion:1, nod:0.8, sniff:2, pose:{ neck:16, head:14, ear:-10, tail:8 } }),
  // ── Trot ──
  trot1: trotMove('Trot', 1,   { dur:680, lift:4, toe:20, swing:14, knee:40, hock:28, bob:1.3, nod:2 }),
  trot2: trotMove('Bouncy', 2, { dur:600, lift:6, toe:30, swing:18, knee:62, hock:42, bob:3,   nod:4, pose:{ tail:-20, ear:10 } }),
  trot3: trotMove('Jog', 3,    { dur:460, lift:3, toe:14, swing:9,  knee:30, hock:18, bob:0.8, nod:1.5, pose:{ neck:4 } }),
  // ── Headbutt ── rear, drop, horns-first hit, shove
  headbutt1: { group:'Headbutt', v:1, label:'Rear up', dur:1400, keys:[
    K(0, {}, ALL4),
    K(0.08, { neck:-8, head:-6, ear:16, tail:-14 }, ALL4), // notices
    K(0.30, REAR1, [], REAR_FEET()), // rears up
    K(0.40, REAR2, [], REAR_FEET()), // hangs at the top
    K(0.52, { rootX:10, bodyY:3, hipNY:3, hipFY:3, body:7, neck:18, head:38, ear:-22, tail:10, eye:0.6 }, [], LUNGE()), // drops + lunges, horns first
    K(0.56, HIT, [], LUNGE()), // HIT: recoil, eyes shut
    K(0.66, { rootX:11, bodyY:3, hipNY:3, hipFY:3, body:7, neck:17, head:36, ear:-24, tail:8, eye:0.45 }, [], LUNGE()), // shove
    K(0.74, { rootX:9.5, bodyY:3, hipNY:3, hipFY:3, body:6, neck:15, head:33, ear:-20, tail:6, eye:0.55 }, [], LUNGE()), // shove again
    K(0.90, { rootX:2, neck:-4, head:-5, ear:8, eye:1 }, [], PLANT_ALL()), // backs off, head up
    K(1, {}, ALL4)
  ]},
  headbutt2: { group:'Headbutt', v:2, label:'Quick jab', dur:900, keys: (function () { // no rear: a short draw-back, then straight in
    var D = 900, ms = function (x: number) { return x / D; };
    return [
      K(0, {}, [], PLANT_ALL()),
      K(ms(140), { rootX:-4, body:-3, neck:-8, head:14, ear:-10, tail:-10, elbowNY:2, elbowFY:2 }, [], PLANT_ALL()), // draws back, chin tucked
      K(ms(330), { rootX:9, bodyY:3, hipNY:3, hipFY:3, body:7, neck:17, head:38, ear:-24, tail:10, eye:0.5 }, [], LUNGE()), // jab
      K(ms(380), HIT, [], LUNGE()), // HIT
      K(ms(560), { rootX:8.5, bodyY:3, hipNY:3, hipFY:3, body:6, neck:15, head:32, ear:-20, eye:0.5 }, [], LUNGE()),
      // No recoil key before the last one: a near-rest key followed by the rest key
      // makes the goat stop and then start again.
      K(1, {}, [], PLANT_ALL())
    ];
  })() },
  headbutt3: { group:'Headbutt', v:3, label:'Paw & charge', dur:2400, keys: (function () { // glare, paw the ground twice, then the full rear-up butt
    var D = 2400, ms = function (x: number) { return x / D; }, k = [];
    var three = { HN:at('HN'), HF:at('HF'), FF:at('FF') };
    k.push(K(0, {}, [], PLANT_ALL()));
    k.push(K(ms(180), { neck:-8, head:-6, ear:16, tail:-14 }, [], PLANT_ALL())); // notices
    k.push(K(ms(380), GLARE, [], PLANT_ALL())); // head down, glares
    [500, 760].forEach(function (t) { // paws: lift, then scrape back along the ground
      k.push(K(ms(t),       withHead(GLARE, { elbowN:-44, kneeN:92, hoofFN:40 }), [], three));
      k.push(K(ms(t + 120), GLARE, [], Object.assign({ FN:at('FN', -8) }, three)));
    });
    k.push(K(ms(980), GLARE, [], PLANT_ALL()));
    k.push(K(ms(1240), REAR1, [], REAR_FEET())); // rears up
    k.push(K(ms(1380), REAR2, [], REAR_FEET()));
    k.push(K(ms(1540), { rootX:10, bodyY:3, hipNY:3, hipFY:3, body:7, neck:18, head:38, ear:-22, tail:10, eye:0.6 }, [], LUNGE()));
    k.push(K(ms(1728), HIT, [], LUNGE())); // HIT
    k.push(K(ms(1740), { rootX:11, bodyY:3, hipNY:3, hipFY:3, body:7, neck:17, head:36, ear:-24, tail:8, eye:0.45 }, [], LUNGE()));
    k.push(K(ms(1860), { rootX:9.5, bodyY:3, hipNY:3, hipFY:3, body:6, neck:15, head:33, ear:-20, tail:6, eye:0.55 }, [], LUNGE()));
    k.push(K(1, {}, [], PLANT_ALL()));
    return k;
  })() },
  // Eat leans in, so its keys use hip travel (hipNY/hipFY) to let the hind legs
  // reach the ground; keys that tug back use shoulder travel (elbowNY/elbowFY)
  // for the front legs.
  // ── Eat ── about 0.55 s per chew, small quick opening
  eat1: { group:'Eat', v:1, label:'Chew', dur:2600, keys: (function () {
    var D = 2600, ms = function (x: number) { return x / D; }, k = [];
    k.push(K(0, {}, [], PLANT_ALL()));
    k.push(K(ms(300), { rootX:2, body:2, hipNY:3, hipFY:3, elbowNY:2, elbowFY:2, neck:10, head:8, ear:10 }, [], PLANT_ALL())); // eyes the target
    k.push(K(ms(560), { rootX:4, body:4, hipNY:3, hipFY:3, elbowNY:2, elbowFY:2, neck:16, head:4, jaw:24, tongueOut:0.7, tongue:-12, ear:12 }, [], PLANT_ALL())); // reach: mouth wide, tongue out
    k.push(K(ms(680), { rootX:4, body:4, hipNY:3, hipFY:3, elbowNY:2, elbowFY:2, neck:16, head:6, ear:4, eye:0.7 }, [], PLANT_ALL())); // CHOMP
    k.push(K(ms(860), { rootX:-1, body:-1, elbowNY:1, elbowFY:1, neck:-6, head:-6, ear:-6, eye:0.7 }, [], PLANT_ALL())); // tug back
    chews(k, ms, 980, 3, 550, 8, 0.6);
    k.push(K(ms(2300), { neck:-5, head:-6, ear:6 }, [], PLANT_ALL())); // swallow, head up
    k.push(K(1, {}, [], PLANT_ALL()));
    return k;
  })() },
  eat2: { group:'Eat', v:2, label:'Gobble', dur:2300, keys: (function () { // two greedy bites, then fast chewing
    var D = 2300, ms = function (x: number) { return x / D; }, k = [];
    k.push(K(0, {}, [], PLANT_ALL()));
    k.push(K(ms(200), { rootX:4, body:4, hipNY:3, hipFY:3, elbowNY:2, elbowFY:2, neck:16, head:4, jaw:26, tongueOut:0.6, tongue:-10, ear:12 }, [], PLANT_ALL()));
    k.push(K(ms(300), { rootX:4, body:4, hipNY:3, hipFY:3, elbowNY:2, elbowFY:2, neck:16, head:6, ear:4, eye:0.7 }, [], PLANT_ALL())); // chomp
    k.push(K(ms(420), { rootX:5, body:5, hipNY:3, hipFY:3, elbowNY:2, elbowFY:2, neck:19, head:6, jaw:24, tongueOut:0.4, ear:10 }, [], PLANT_ALL())); // dives back in
    k.push(K(ms(520), { rootX:5, body:5, hipNY:3, hipFY:3, elbowNY:2, elbowFY:2, neck:19, head:8, ear:2, eye:0.7 }, [], PLANT_ALL())); // chomp
    k.push(K(ms(680), { rootX:-1, body:-1, elbowNY:1, elbowFY:1, neck:-6, head:-6, ear:-6, eye:0.7 }, [], PLANT_ALL())); // tug back
    chews(k, ms, 760, 5, 300, 10, 0.75);
    k.push(K(ms(2050), { neck:-5, head:-6, ear:6 }, [], PLANT_ALL()));
    k.push(K(1, {}, [], PLANT_ALL()));
    return k;
  })() },
  eat3: { group:'Eat', v:3, label:'Picky', dur:3600, keys: (function () { // sniff, taste, nibble, two slow chews, works its mouth; no tongue
    var D = 3600, ms = function (x: number) { return x / D; }, k = [];
    var NOSE = { rootX:3, body:3, hipNY:3, hipFY:3, elbowNY:2, elbowFY:2, neck:14, ear:14 };
    k.push(K(0, {}, [], PLANT_ALL()));
    k.push(K(ms(500), withHead(NOSE, { head:10 }), [], PLANT_ALL())); // leans in slowly
    [620, 720, 820, 920].forEach(function (t, i) { k.push(K(ms(t), withHead(NOSE, { head: i % 2 ? 9 : 12 }), [], PLANT_ALL())); }); // sniff sniff
    k.push(K(ms(1150), withHead(NOSE, { head:10, jaw:6 }), [], PLANT_ALL())); // a taste
    k.push(K(ms(1350), withHead(NOSE, { head:10 }), [], PLANT_ALL()));
    k.push(K(ms(1500), withHead(NOSE, { neck:15, head:8, jaw:9 }), [], PLANT_ALL())); // nibble
    k.push(K(ms(1580), withHead(NOSE, { neck:15, head:9, eye:0.8 }), [], PLANT_ALL()));
    k.push(K(ms(1760), { neck:-3, head:-3, eye:0.8 }, [], PLANT_ALL())); // pulls back
    chews(k, ms, 1850, 2, 700, 5, 0.75);
    k.push(K(ms(3350), { neck:-3, head:-3, jaw:4 }, [], PLANT_ALL())); // licks its lips
    k.push(K(ms(3500), { neck:-3, head:-3 }, [], PLANT_ALL()));
    k.push(K(1, {}, [], PLANT_ALL()));
    return k;
  })() },
  // ── Pronk ── heights follow a true arc
  pronk1: { group:'Pronk', v:1, label:'Double', dur:1700, keys: pronkKeys({ dur:1700, noRecoil:1, crouch:[220, 6], start:300, hops:[
    { dur:420, H:30, twist:-9, peak:{ neck:-10, head:-8, ear:20 }, gap:140, squash:5 },
    { dur:320, H:16, twist:6,  peak:{ neck:-6,  head:-5, ear:14 }, gap:140, squash:3.5 } ] }) },
  pronk2: { group:'Pronk', v:2, label:'Big one', dur:1500, keys: pronkKeys({ dur:1500, noRecoil:1, crouch:[260, 8], start:340, hops:[
    { dur:560, H:48, twist:-16, peak:{ neck:-14, head:-10, ear:26 }, gap:180, squash:7 } ] }) },
  pronk3: { group:'Pronk', v:3, label:'Boing ×4', dur:1600, keys: pronkKeys({ dur:1600, noRecoil:1, crouch:[160, 4], start:200, hops:[0,1,2,3].map(function (i) {
    return { dur:230, H:12, twist: i % 2 ? 5 : -5, peak:{ neck:-4, head:-3, ear:12 }, gap:70, squash:2.5 }; }) }) },
  // ── Yes ── in a side view, turning the head about its pivot moves it up and
  // down, so these read as nods. 1: slow, head only. 2: fast, head only.
  // 3: whole body.
  yes1: { group:'Yes', v:1, label:'Slow head shake', dur:1800, keys: (function () {
    var D = 1800, ms = function (x: number) { return x / D; }, k = [K(0, {})];
    k.push(K(ms(180), { neck:-4, head:-5, ear:10 }, [], PLANT_ALL())); // lifts its head first
    [[420,-19,16],[720,17,-14],[1020,-17,14],[1320,13,-11]].forEach(function (f) {
      k.push(K(ms(f[0]), { neck:f[1] * 0.45, head:f[1], ear:f[2], eye:0.8 }, [], PLANT_ALL()));
    });
    k.push(K(ms(1560), { neck:-2, head:-4, ear:6, eye:0.95 }, [], PLANT_ALL()));
    k.push(K(1, {}));
    return k;
  })() },
  yes2: { group:'Yes', v:2, label:'Head shake', dur:700, keys: (function () {
    var D = 700, ms = function (x: number) { return x / D; }, k = [];
    k.push(K(0, {}));
    [[110,-14,22],[200,13,-20],[290,-12,18],[380,10,-15],[470,-6,10]].forEach(function (f) {
      k.push(K(ms(f[0]), { neck:f[1] * 0.5, head:f[1], ear:f[2], eye:0.4 }, [], PLANT_ALL()));
    });
    k.push(K(ms(570), { head:3, ear:5, eye:0.9 }, [], PLANT_ALL()));
    k.push(K(1, {}));
    return k;
  })() },
  yes3: { group:'Yes', v:3, label:'Shake off', dur:900, keys: (function () {
    var D = 900, ms = function (x: number) { return x / D; }, k = [];
    k.push(K(0, {}));
    k.push(K(ms(120), { rootR:-4, neck:-6, head:-4, ear:14, bodyY:-1 }, [], PLANT_ALL()));
    [[220,7,-22],[320,-7,20],[420,6,-18],[520,-5,16],[620,3,-10]].forEach(function (f) {
      k.push(K(ms(f[0]), { rootR:f[1], body:f[1] * 0.8, neck:f[1] * 1.2, head:-f[1], ear:f[2], tail:-f[1] * 2, eye:0.35 }, [], PLANT_ALL()));
    });
    k.push(K(ms(740), { rootR:-1, neck:-2, ear:6, eye:0.9 }, [], PLANT_ALL()));
    k.push(K(1, {}));
    return k;
  })() },
  // ── Scratch ── the flank, not the ear: the hind hoof can't reach the head.
  // The lifted hoof is planted at a raised target.
  scratch1: { group:'Scratch', v:1, label:'Flank scratch', dur:1600, keys: (function () {
    var D = 1600, ms = function (x: number) { return x / D; }, k = [];
    var up = function (dx: number, dy: number) { return { HF:at('HF'), FN:at('FN'), FF:at('FF'), HN:at('HN', dx, dy) }; };
    k.push(K(0, {}, [], PLANT_ALL()));
    k.push(K(ms(200), { neck:6, head:10, ear:-12, rootR:-2 }, [], PLANT_ALL())); // turns to it
    k.push(K(ms(400), { neck:10, head:14, ear:-16, rootR:-4, bodyY:-2, hipNY:-2 }, [], up(12, -18))); // hoof comes up
    [[560,16,-23],[700,12,-19],[840,16,-23],[980,12,-19]].forEach(function (f) { // scratch scratch
      k.push(K(ms(f[0]), { neck:11, head:15, ear:-18, rootR:-4, bodyY:-2, hipNY:-2, eye:0.35 }, [], up(f[1], f[2])));
    });
    k.push(K(ms(1180), { neck:8, head:11, ear:-10, rootR:-2, hipNY:-1 }, [], up(6, -8)));
    k.push(K(ms(1340), { neck:3, head:4, ear:-2 }, [], PLANT_ALL()));
    k.push(K(1, {}, [], PLANT_ALL()));
    return k;
  })() },
  scratch2: { group:'Scratch', v:2, label:'Quick flick', dur:800, keys: (function () {
    var D = 800, ms = function (x: number) { return x / D; }, k = [];
    var up = function (dx: number, dy: number) { return { HF:at('HF'), FN:at('FN'), FF:at('FF'), HN:at('HN', dx, dy) }; };
    k.push(K(0, {}, [], PLANT_ALL()));
    k.push(K(ms(140), { neck:5, head:8, ear:-10 }, [], PLANT_ALL()));
    k.push(K(ms(280), { neck:8, head:11, ear:-14, bodyY:-1, hipNY:-2 }, [], up(14, -20)));
    k.push(K(ms(400), { neck:8, head:11, ear:-16, bodyY:-1, hipNY:-2, eye:0.4 }, [], up(10, -16)));
    k.push(K(ms(520), { neck:6, head:8, ear:-8, hipNY:-1 }, [], up(5, -7)));
    k.push(K(ms(650), { neck:2, head:3 }, [], PLANT_ALL()));
    k.push(K(1, {}, [], PLANT_ALL()));
    return k;
  })() },
  scratch3: { group:'Scratch', v:3, label:'Belly scratch', dur:1400, keys: (function () {
    var D = 1400, ms = function (x: number) { return x / D; }, k = [];
    var up = function (dx: number, dy: number) { return { HF:at('HF'), FN:at('FN'), FF:at('FF'), HN:at('HN', dx, dy) }; };
    k.push(K(0, {}, [], PLANT_ALL()));
    k.push(K(ms(220), { neck:4, head:6, ear:-8, bodyY:-3, rootR:-3 }, [], PLANT_ALL()));
    k.push(K(ms(430), { neck:7, head:9, ear:-12, bodyY:-4, rootR:-5, hipNY:-3 }, [], up(20, -14))); // reaches under
    [[580,23,-16],[730,19,-11],[880,23,-16]].forEach(function (f) {
      k.push(K(ms(f[0]), { neck:7, head:9, ear:-14, bodyY:-4, rootR:-5, hipNY:-3, eye:0.4 }, [], up(f[1], f[2])));
    });
    k.push(K(ms(1060), { neck:5, head:6, ear:-6, bodyY:-2, rootR:-2, hipNY:-1 }, [], up(8, -6)));
    k.push(K(ms(1220), { neck:2, head:2 }, [], PLANT_ALL()));
    k.push(K(1, {}, [], PLANT_ALL()));
    return k;
  })() },

  // ── Rub ── head and horns against something. Feet planted, the work is in the neck.
  rub1: { group:'Rub', v:1, label:'Head rub', dur:1500, keys: (function () {
    var D = 1500, ms = function (x: number) { return x / D; }, k = [];
    k.push(K(0, {}, [], PLANT_ALL()));
    k.push(K(ms(220), { neck:18, head:20, ear:-16, bodyY:1 }, [], PLANT_ALL())); // head down to it
    [[400,24,26,-6],[560,20,18,4],[720,25,27,-6],[880,20,18,4],[1040,24,25,-5]].forEach(function (f) {
      k.push(K(ms(f[0]), { neck:f[1], head:f[2], rootR:f[3] * 0.4, ear:-18, tail:f[3], eye:0.45 }, [], PLANT_ALL()));
    });
    k.push(K(ms(1230), { neck:8, head:8, ear:-4, eye:0.9 }, [], PLANT_ALL()));
    k.push(K(1, {}, [], PLANT_ALL()));
    return k;
  })() },
  rub2: { group:'Rub', v:2, label:'Horn rub', dur:1700, keys: (function () {
    var D = 1700, ms = function (x: number) { return x / D; }, k = [];
    k.push(K(0, {}, [], PLANT_ALL()));
    k.push(K(ms(240), { neck:-14, head:-20, ear:-10 }, [], PLANT_ALL())); // tips the horns over
    [[440,-20,-30,5],[620,-16,-24,-4],[800,-21,-31,5],[980,-16,-24,-4],[1160,-20,-29,4]].forEach(function (f) {
      k.push(K(ms(f[0]), { neck:f[1], head:f[2], rootR:f[3] * 0.5, ear:-14, tail:-f[3] * 2, eye:0.4 }, [], PLANT_ALL()));
    });
    k.push(K(ms(1400), { neck:-6, head:-8, ear:-2, eye:0.9 }, [], PLANT_ALL()));
    k.push(K(1, {}, [], PLANT_ALL()));
    return k;
  })() },
  rub3: { group:'Rub', v:3, label:'Lean & rub', dur:1900, keys: (function () {
    var D = 1900, ms = function (x: number) { return x / D; }, k = [];
    k.push(K(0, {}, [], PLANT_ALL()));
    k.push(K(ms(260), { rootR:-6, body:-4, neck:10, head:12, ear:-14, hipNY:1, elbowNY:1 }, [], PLANT_ALL())); // leans in
    [[500,-9,14],[720,-6,9],[940,-9,14],[1160,-6,9],[1380,-8,12]].forEach(function (f) {
      k.push(K(ms(f[0]), { rootR:f[1], body:f[1] * 0.7, neck:f[2], head:f[2] + 2, ear:-16, tail:-f[1] * 2,
                           hipNY:1, elbowNY:1, eye:0.45 }, [], PLANT_ALL()));
    });
    k.push(K(ms(1620), { rootR:-2, neck:4, head:4, ear:-4, eye:0.9 }, [], PLANT_ALL()));
    k.push(K(1, {}, [], PLANT_ALL()));
    return k;
  })() },

  // ── Flehmen ── the lip curl after smelling something. The art has no upper
  // lip, so this is the pose around it: nose down to the scent, then the head
  // thrown up and back with the mouth open and held.
  flehmen1: { group:'Flehmen', v:1, label:'Lip curl', dur:1800, keys:[
    K(0, {}, [], PLANT_ALL()),
    K(0.14, { neck:16, head:18, ear:8 }, [], PLANT_ALL()), // noses at it
    K(0.26, { neck:18, head:20, ear:6, jaw:4 }, [], PLANT_ALL()),
    K(0.42, { neck:-30, head:-34, ear:-16, jaw:14, eye:0.45 }, [], PLANT_ALL()), // head up and back
    K(0.60, { neck:-33, head:-37, ear:-20, jaw:16, eye:0.3 }, [], PLANT_ALL()), // holds it
    K(0.78, { neck:-31, head:-35, ear:-18, jaw:15, eye:0.35 }, [], PLANT_ALL()),
    K(0.90, { neck:-10, head:-12, ear:-4, jaw:3, eye:0.9 }, [], PLANT_ALL()),
    K(1, {}, [], PLANT_ALL())
  ]},
  flehmen2: { group:'Flehmen', v:2, label:'Sniff & curl', dur:2400, keys:[
    K(0, {}, [], PLANT_ALL()),
    K(0.10, { neck:14, head:16, ear:10 }, [], PLANT_ALL()),
    K(0.18, { neck:17, head:20, ear:8, jaw:3 }, [], PLANT_ALL()), // sniff
    K(0.25, { neck:15, head:17, ear:10 }, [], PLANT_ALL()),
    K(0.32, { neck:18, head:21, ear:8, jaw:3 }, [], PLANT_ALL()), // sniff again
    K(0.48, { neck:-28, head:-32, ear:-14, jaw:13, eye:0.5 }, [], PLANT_ALL()),
    K(0.64, { neck:-33, head:-37, ear:-20, jaw:17, eye:0.25 }, [], PLANT_ALL()), // curl
    K(0.80, { neck:-32, head:-36, ear:-19, jaw:16, eye:0.3 }, [], PLANT_ALL()),
    K(0.92, { neck:-8, head:-10, ear:-2, jaw:2, eye:0.9 }, [], PLANT_ALL()),
    K(1, {}, [], PLANT_ALL())
  ]},
  flehmen3: { group:'Flehmen', v:3, label:'Long curl', dur:3000, keys:[
    K(0, {}, [], PLANT_ALL()),
    K(0.10, { neck:17, head:19, ear:8, jaw:4 }, [], PLANT_ALL()),
    K(0.26, { neck:-30, head:-34, ear:-16, jaw:15, eye:0.4 }, [], PLANT_ALL()),
    K(0.40, { neck:-34, head:-38, ear:-22, jaw:18, eye:0.2 }, [], PLANT_ALL()),
    K(0.56, { neck:-34, head:-38, ear:-22, jaw:18, eye:0.2 }, [], PLANT_ALL()), // a long hold
    K(0.70, { neck:-33, head:-37, ear:-20, jaw:17, eye:0.25, rootR:-2 }, [], PLANT_ALL()),
    K(0.84, { neck:-32, head:-36, ear:-18, jaw:16, eye:0.3, rootR:2 }, [], PLANT_ALL()),
    K(0.93, { neck:-10, head:-12, ear:-4, jaw:3, eye:0.9 }, [], PLANT_ALL()),
    K(1, {}, [], PLANT_ALL())
  ]},

  // ── Excited ── head up, ears forward, the tail going, the body answering it a
  // little. 1 and 2 are 3 at lower intensity.
  excited1: { group:'Excited', v:1, label:'Pleased', dur:900, keys: (function () {
    var D = 900, ms = function (x: number) { return x / D; }, k = [K(0, {})];
    k.push(K(ms(90), { neck:-5, head:-4, ear:10 }, [], PLANT_ALL()));
    [[180,-18],[270,15],[360,-16],[450,13],[540,-11],[630,8]].forEach(function (f) {
      k.push(K(ms(f[0]), { tail:f[1], ear:9 + f[1] * 0.18, neck:-5, head:-4,
                           bodyY:f[1] > 0 ? -0.3 : 0.3 }, [], PLANT_ALL()));
    });
    k.push(K(ms(760), { tail:-4, ear:7, neck:-3, head:-2 }, [], PLANT_ALL()));
    k.push(K(1, {}));
    return k;
  })() },
  excited2: { group:'Excited', v:2, label:'Delighted', dur:1200, keys: (function () {
    var D = 1200, ms = function (x: number) { return x / D; }, k = [K(0, {})];
    k.push(K(ms(100), { neck:-7, head:-5, ear:12 }, [], PLANT_ALL()));
    [[190,-24,-2],[270,20,2],[350,-23,-2],[430,19,2],[510,-21,-1],[590,17,1],
     [670,-18,-1],[750,14,1],[830,-14,0]].forEach(function (f) {
      k.push(K(ms(f[0]), { tail:f[1], ear:11 + f[1] * 0.22, neck:-7, head:-5,
                           rootR:f[2], bodyY:f[1] > 0 ? -0.5 : 0.5 }, [], PLANT_ALL()));
    });
    k.push(K(ms(990), { tail:-5, ear:9, neck:-4, head:-3 }, [], PLANT_ALL()));
    k.push(K(1, {}));
    return k;
  })() },
  excited3: { group:'Excited', v:3, label:'Happy wag', dur:1400, keys: (function () {
    var D = 1400, ms = function (x: number) { return x / D; }, k = [K(0, {})];
    k.push(K(ms(100), { neck:-8, head:-6, ear:14 }, [], PLANT_ALL()));
    [[200,-30],[290,26],[380,-28],[470,24],[560,-26],[650,22],[740,-22],[830,18],[920,-16],[1010,12]].forEach(function (f) {
      k.push(K(ms(f[0]), { tail:f[1], ear:12 + f[1] * 0.25, neck:-8, head:-6, bodyY:f[1] > 0 ? -0.6 : 0.6 }, [], PLANT_ALL()));
    });
    k.push(K(ms(1180), { tail:-6, ear:10, neck:-4, head:-3 }, [], PLANT_ALL()));
    k.push(K(1, {}));
    return k;
  })() },

  // ── Rear ── up on the hind legs and held. The hinds keep hip travel so the far
  // hind still reaches the ground when the body pitches back.
  rear1: { group:'Rear', v:1, label:'Rear up', dur:1200, keys:[
    K(0, {}),
    K(0.12, { neck:4, head:6, ear:12, tail:-8 }, [], PLANT_ALL()), // gathers under itself
    K(0.34, { rear:-38, hipNY:2, hipFY:2, neck:-14, head:-10, ear:6, tail:-26,
              elbowN:-50, kneeN:98, hoofFN:40, elbowF:-42, kneeF:90, hoofFF:36 }, [], REAR_FEET()),
    K(0.52, { rear:-43, hipNY:2, hipFY:2, neck:-17, head:-13, ear:2, tail:-28,
              elbowN:-55, kneeN:103, hoofFN:42, elbowF:-47, kneeF:95, hoofFF:38 }, [], REAR_FEET()), // at the top
    // It falls back down: the front feet reach for the ground as it drops, then
    // the weight arrives on them.
    K(0.63, { rear:-22, hipNY:2, hipFY:2, neck:-6, head:-2, ear:8, tail:-14,
              elbowN:-16, kneeN:30, hoofFN:12, elbowF:-13, kneeF:26, hoofFF:10 }, [], REAR_FEET()), // dropping, legs reaching
    K(0.70, { rear:-3, hipNY:1, hipFY:1, neck:1, head:4, ear:2, tail:-6 }, [], PLANT_ALL()), // front feet down
    K(0.77, { bodyY:2.5, body:1, neck:5, head:6, ear:-4, tail:2 }, [], PLANT_ALL()), // takes the weight
    K(0.88, { bodyY:0.6, neck:1, head:1, ear:4 }, [], PLANT_ALL()),
    K(1, {})
  ]},
  rear2: { group:'Rear', v:2, label:'Browse', dur:3000, keys:[
    K(0, {}),
    K(0.10, { neck:-10, head:-12, ear:10 }, [], PLANT_ALL()), // looks up at it
    K(0.28, { rear:-34, hipNY:2, hipFY:2, neck:-26, head:-18, ear:4, tail:-18,
              elbowN:-40, kneeN:76, hoofFN:30, elbowF:-34, kneeF:70, hoofFF:28 }, [], REAR_FEET()), // stands up to reach
    // A bleat: the mouth thrown wide and held for the call, head tipped up, ears
    // back.
    K(0.40, { rear:-36, hipNY:2, hipFY:2, neck:-33, head:-25, ear:-12, tail:-14, jaw:28, eye:0.5,
              elbowN:-38, kneeN:72, hoofFN:28, elbowF:-32, kneeF:66, hoofFF:26 }, [], REAR_FEET()), // BLEAT
    K(0.50, { rear:-36, hipNY:2, hipFY:2, neck:-34, head:-26, ear:-14, tail:-13, jaw:31, eye:0.4,
              elbowN:-38, kneeN:72, hoofFN:28, elbowF:-32, kneeF:66, hoofFF:26 }, [], REAR_FEET()), // ...holds the call
    K(0.58, { rear:-36, hipNY:2, hipFY:2, neck:-30, head:-20, ear:-2, tail:-15, jaw:4, eye:0.85,
              elbowN:-38, kneeN:72, hoofFN:28, elbowF:-32, kneeF:66, hoofFF:26 }, [], REAR_FEET()), // shuts
    K(0.68, { rear:-35, hipNY:2, hipFY:2, neck:-33, head:-24, ear:-10, tail:-14, jaw:24, eye:0.5,
              elbowN:-39, kneeN:74, hoofFN:29, elbowF:-33, kneeF:68, hoofFF:27 }, [], REAR_FEET()), // a shorter second one
    K(0.76, { rear:-35, hipNY:2, hipFY:2, neck:-30, head:-20, ear:0, tail:-14, jaw:3, eye:0.9,
              elbowN:-39, kneeN:74, hoofFN:29, elbowF:-33, kneeF:68, hoofFF:27 }, [], REAR_FEET()),
    // Falls back with rear1's timing, in ms from the top key: +132 dropping,
    // +84 front feet down, +84 the weight arrives, then the settle.
    K(0.804, { rear:-18, hipNY:2, hipFY:2, neck:-8, head:-4, ear:6, tail:-10,
              elbowN:-14, kneeN:26, hoofFN:10, elbowF:-11, kneeF:22, hoofFF:8 }, [], REAR_FEET()), // dropping, legs reaching
    K(0.832, { rear:-3, hipNY:1, hipFY:1, neck:1, head:3, ear:2, tail:-4 }, [], PLANT_ALL()), // front feet down
    K(0.860, { bodyY:2.5, body:1, neck:5, head:6, ear:-4, tail:2 }, [], PLANT_ALL()), // takes the weight
    K(0.920, { bodyY:0.6, neck:1, head:1, ear:4 }, [], PLANT_ALL()),
    K(1, {})
  ]},
  rear3: { group:'Rear', v:3, label:'Paw the air', dur:1700, keys:[
    K(0, {}),
    K(0.10, { neck:2, head:4, ear:14, tail:-10 }, [], PLANT_ALL()),
    K(0.28, { rear:-40, hipNY:2, hipFY:2, neck:-15, head:-11, ear:4, tail:-26,
              elbowN:-52, kneeN:100, hoofFN:40, elbowF:-44, kneeF:92, hoofFF:36 }, [], REAR_FEET()),
    K(0.42, { rear:-41, hipNY:2, hipFY:2, neck:-16, head:-12, ear:2, tail:-26,
              elbowN:-18, kneeN:40, hoofFN:14, elbowF:-58, kneeF:106, hoofFF:44 }, [], REAR_FEET()), // near leg strikes out
    K(0.56, { rear:-41, hipNY:2, hipFY:2, neck:-16, head:-12, ear:2, tail:-26,
              elbowN:-58, kneeN:106, hoofFN:44, elbowF:-16, kneeF:36, hoofFF:12 }, [], REAR_FEET()), // ...and the far one
    K(0.68, { rear:-40, hipNY:2, hipFY:2, neck:-15, head:-11, ear:4, tail:-25,
              elbowN:-20, kneeN:42, hoofFN:16, elbowF:-56, kneeF:102, hoofFF:42 }, [], REAR_FEET()), // again
    // Falls back with rear1's timing, in ms from the top key: +132 dropping,
    // +84 front feet down, +84 the weight arrives, then the settle.
    K(0.758, { rear:-20, hipNY:2, hipFY:2, neck:-6, head:-2, ear:8, tail:-14,
              elbowN:-15, kneeN:28, hoofFN:11, elbowF:-12, kneeF:24, hoofFF:9 }, [], REAR_FEET()), // dropping, legs reaching
    K(0.807, { rear:-3, hipNY:1, hipFY:1, neck:1, head:4, ear:2, tail:-6 }, [], PLANT_ALL()), // front feet down
    K(0.856, { bodyY:2.5, body:1, neck:5, head:6, ear:-4, tail:2 }, [], PLANT_ALL()), // takes the weight
    K(0.934, { bodyY:0.6, neck:1, head:1, ear:4 }, [], PLANT_ALL()),
    K(1, {})
  ]},

  // ── Buck ── head down, hindquarters up, kicking out with the hind legs. hipN
  // does the kicking (it swings the whole leg back and up); hockN only shortens
  // the reach, so it stays near zero. The kicking legs are posed, not planted,
  // and rootY lifts the goat by what rootR would otherwise push its front feet
  // through the floor.
  buck1: { group:'Buck', v:1, label:'Kick out', dur:950, keys:[
    K(0, {}, [], PLANT_ALL()),
    K(0.16, { rootR:3, bodyY:1, neck:5, head:7, ear:-8, tail:-6 }, [], PLANT_ALL()), // weight forward
    // A kick is a coil and a snap: the hock folds and the hoof tucks under the
    // belly, then the leg fires out and holds for two frames. The reach comes from
    // the hip, not the hoof joint.
    K(0.34, { rootR:6, rootY:-2, bodyY:0, neck:9, head:11, ear:-16, tail:-20,
              hipN:11, hockN:-60, hoofHN:40 }, [], { FN:at('FN'), FF:at('FF'), HF:at('HF') }), // COILS: hock folds, hoof tucks up
    // rootY stays at -3: at -4 the planted far hind can't reach the ground.
    K(0.41, { rootR:9, rootY:-3, bodyY:-1, neck:12, head:14, ear:-24, tail:-28,
              hipN:76, hockN:-2, hoofHN:0 }, [], { FN:at('FN'), FF:at('FF'), HF:at('HF') }), // SNAPS out -- hoof above the croup
    K(0.46, { rootR:8, rootY:-3, bodyY:-1, neck:11, head:13, ear:-22, tail:-26,
              hipN:73, hockN:-2, hoofHN:0 }, [], { FN:at('FN'), FF:at('FF'), HF:at('HF') }), // ...and HOLDS it
    K(0.60, { rootR:5, rootY:-2, neck:8, head:10, ear:-14, tail:-16,
              hipN:26, hockN:-10, hoofHN:-6 }, [], { FN:at('FN'), FF:at('FF'), HF:at('HF') }),
    K(0.76, { rootR:1, neck:3, head:4, ear:-4, tail:-6 }, [], PLANT_ALL()), // foot back down
    K(1, {}, [], PLANT_ALL())
  ]},
  buck2: { group:'Buck', v:2, label:'Buck', dur:1150, keys:[
    K(0, {}, [], PLANT_ALL()),
    K(0.14, { rootR:-4, bodyY:3, neck:-7, head:-7, ear:12, tail:-4 }, [], PLANT_ALL()), // gathers, head up
    K(0.32, { rootR:16, rootY:-5, bodyY:-1, neck:15, head:16, ear:-24, tail:-28,
              hipN:10, hipF:8, hockN:-62, hockF:-58, hoofHN:40, hoofHF:36 }, [],
            { FN:at('FN'), FF:at('FF') }), // COILS under the belly
    K(0.39, { rootR:27, rootY:-10, bodyY:-2, neck:23, head:23, ear:-32, tail:-36,
              hipN:78, hipF:72, hockN:-2, hockF:-2, hoofHN:0, hoofHF:0 }, [],
            { FN:at('FN'), FF:at('FF') }), // BOTH snap out, hooves over the croup
    K(0.44, { rootR:26, rootY:-9, bodyY:-2, neck:22, head:22, ear:-30, tail:-34,
              hipN:74, hipF:68, hockN:-2, hockF:-2, hoofHN:0, hoofHF:0 }, [],
            { FN:at('FN'), FF:at('FF') }), // ...and HOLDS
    // One fall back to the ground at rear1's rate, then the same landing beats.
    K(0.63, { rootR:2, neck:2, head:2, ear:-2, tail:-4 }, [], PLANT_ALL()), // hinds land
    K(0.70, { bodyY:2.5, body:1, neck:5, head:6, ear:-4, tail:2 }, [], PLANT_ALL()), // takes the weight
    K(0.82, { bodyY:0.6, neck:1, head:1, ear:4 }, [], PLANT_ALL()),
    K(1, {}, [], PLANT_ALL())
  ]},
  buck3: { group:'Buck', v:3, label:'Bucking leap', dur:1350, keys: (function () {
    var D = 1350, ms = function (x: number) { return x / D; }, k = [];
    k.push(K(0, {}, [], PLANT_ALL()));
    k.push(K(ms(190), { bodyY:6, body:-4, neck:-6, head:-6, ear:12, tail:6 }, [], PLANT_ALL())); // crouch
    arc(k, 250, 800, [0, 0], [0, -4], 42, function (u) { // airborne, bucking at the apex
      var s = Math.sin(u * Math.PI);
      var fold = Math.pow(Math.max(0, Math.sin(u * Math.PI * 2)), 2); // coils on the way up...
      var ext = Math.pow(s, 4); // ...then fires LATE and fast
      return { rootR:30 * s, neck:22 * s, head:20 * s, ear:-30 * s, tail:-34 * s,
               hipN:76 * ext + 10 * fold, hipF:70 * ext + 8 * fold,
               hockN:-62 * fold, hockF:-58 * fold,
               hoofHN:40 * fold, hoofHF:36 * fold,
               elbowN:-16 * s, kneeN:24 * s, elbowF:-14 * s, kneeF:20 * s };
    }, ms, 12);
    k.push(K(ms(880), { bodyY:5, body:3, neck:7, head:9, ear:-14, tail:-6 }, [], PLANT_ALL())); // lands
    k.push(K(ms(1030), { bodyY:1, neck:2, head:2, ear:-4 }, [], PLANT_ALL()));
    k.push(K(1, {}, [], PLANT_ALL()));
    return k;
  })() },

  // ── Jump ── in place: it lands where it took off, so `floor` stays at 105.5.
  // 1-3 land and are done; 4-6 end with a stamp or a flop.
  jump1: { group:'Jump', v:1, label:'Hop', dur:1100, keys: jumpKeys([0, 0], { dur:1100, stamps:[], H:30, fly:420 }) },
  jump2: { group:'Jump', v:2, label:'Leap', dur:1300, keys: jumpKeys([0, 0], { dur:1300, stamps:[], frontFirst:true }) },
  jump3: { group:'Jump', v:3, label:'High jump', dur:1500, keys: jumpKeys([0, 0], { dur:1500, stamps:[], H:70, fly:640 }) },
  jump4: { group:'Jump', v:4, label:'Stamp', dur:1400, keys: jumpKeys([0, 0], { dur:1400, stamps:['FN'] }) },
  jump5: { group:'Jump', v:5, label:'Double stamp', dur:1900, keys: jumpKeys([0, 0], { dur:1900, stamps:['FN','FF','FN','FF'] }) },
  jump6: { group:'Jump', v:6, label:'Belly flop', dur:1700, keys: jumpKeys([0, 0], { dur:1700, flop:true }) },
  blink: { label:'Blink', dur:180, keys:[ { t:0, eye:1 }, { t:0.45, eye:0.08 }, { t:1, eye:1 } ]},
  mouth: { label:'Open mouth', dur:600, keys:[ { t:0, jaw:0 }, { t:0.3, jaw:22 }, { t:0.65, jaw:22 }, { t:1, jaw:0 } ]},
  // A bleat: the jaw opens wider than `mouth` and holds for the call, with the
  // head tipped up, ears back, and a small push from the body.
  bleat: { label:'Bleat', dur:900, keys:[
    { t:0,    jaw:0,  neck:0,   head:0,   ear:0,   bodyY:0,   eye:1 },
    { t:0.12, jaw:6,  neck:-6,  head:-8,  ear:6,   bodyY:-1,  eye:1 }, // draws breath
    { t:0.24, jaw:30, neck:-16, head:-20, ear:-14, bodyY:1.5, eye:0.5 }, // the call
    { t:0.46, jaw:32, neck:-18, head:-22, ear:-16, bodyY:1,   eye:0.4 }, // held
    { t:0.60, jaw:27, neck:-16, head:-19, ear:-12, bodyY:0.5, eye:0.5 }, // falls away
    { t:0.72, jaw:4,  neck:-8,  head:-9,  ear:-2,  bodyY:0,   eye:0.9 },
    { t:1,    jaw:0,  neck:0,   head:0,   ear:0,   bodyY:0,   eye:1 } ]},
  ear:   { label:'Ear twitch', dur:420, keys:[ { t:0, ear:0 }, { t:0.2, ear:18 }, { t:0.5, ear:-6 }, { t:1, ear:0 } ]},
  tail:  { label:'Tail flick', dur:480, keys:[ { t:0, tail:0 }, { t:0.25, tail:-24 }, { t:0.55, tail:10 }, { t:1, tail:0 } ]},
  // ── Backflip ── a whole turn backward, over the tail: spin -360. Every key
  // after the arc keeps -360 and the move ends on it (the same orientation as 0),
  // so the last segment doesn't turn the goat back round. The hind legs tuck with
  // hip positive (thigh under the belly) and hock negative (shank folded up
  // behind).
  // The three differ in what they do: 1 is shallow in front and driven from
  // behind; 2 crouches deepest, goes highest and lands heavy enough to rebound;
  // 3 lifts its front feet one at a time, pushes off the hinds alone, and lands
  // hind first. A leg left out of a plant set follows its own channels, which is
  // how a foot leaves early.
  // Built like a jump: a crouch key, then `arc`. The arc's first key is planted,
  // so the body starts rising while the feet are still on the ground, and the
  // rise is the legs extending.
  backflip: { label:'Backflip', dur:2080, keys: (function () {
    var D = 2080, ms = function (x: number) { return x / D; }, k = [], i0;
    k.push(K(0, {}));
    k.push(K(ms(130), { neck:22, head:17, ear:-9, tail:3 }, [], PLANT_ALL())); // head starts down
    i0 = k.length;
    k.push(K(ms(345), { bodyY:20, hipNY:12, hipFY:2, elbowNY:1, elbowFY:9, rear:-4,
                        neck:50, head:39, ear:-21, tail:-6 }, [], PLANT_ALL())); // crouch: head is DEEPEST here, with the hinds
    // The arc starts on the frame the front legs finish extending, and the drive
    // key carries bodyY nearly to 0, so the push and the flight are one motion.
    k.push(K(ms(437), { bodyY:2, hipNY:2, hipFY:0, elbowNY:0, elbowFY:1, rear:-38,
                        neck:-2, head:-5, ear:3, tail:-21 }, [], PLANT_ALL())); // ...and the body is already at launch speed
    linFrom(k, i0);
    i0 = k.length;
    arc(k, 447, 1200, [0, 0], [0, 0], 86, function (u) {
      var s  = Math.sin(u * Math.PI);
      // the tuck starts from NOTHING, because the feet are still on the floor here
      var fN = limbTuck(u, 0.00, 0.74, 0, 0.085), fF = limbTuck(u, 0.045, 0.63, 0, 0.105);
      var hN = limbTuck(u, 0.15, 0.10, 0, 0.27),  hF = limbTuck(u, 0.225, 0.16, 0, 0.33);
      // the rear swing carries on into the flight instead of finishing before it
      var rUp = Math.min(1, u / 0.10);
      var rDn = Math.max(0, Math.min(1, (u - 0.09) / 0.19));
      // the throw PEAKS just after the feet leave, so the head is still accelerating
      // while the legs are still pushing
      var hUp = Math.min(1, u / 0.055), hDn = Math.max(0, Math.min(1, (u - 0.055) / 0.50));
      var hA = hUp * hUp * (3 - 2 * hUp) * (1 - 0.62 * hDn * hDn * (3 - 2 * hDn));
      // It pitches nose-down on the way down, so the hindquarters are already high
      // when the front feet land.
      var pit = Math.max(0, Math.min(1, (u - 0.52) / 0.48));
      return { spin:-360 * u,
               rear:(-33 - 7 * rUp) * (1 - rDn * rDn * (3 - 2 * rDn)),
               body:20 * pit * pit * (3 - 2 * pit),
               neck:-24 * hA, head:-31 * hA,
               tail:-30 * s, ear:-26 * s + 9 * hA,
               elbowN:-58 * fN, kneeN:100 * fN, elbowF:-52 * fF, kneeF:92 * fF,
               hipN:60 * hN, hockN:-100 * hN, hipF:56 * hF, hockF:-94 * hF };
    }, ms, 20);
    // The far hind is released explicitly: it is re-planted a few units up on the
    // take-off key, so it leaves before the near one.
    (function (a) { a._plant.HF = at('HF', 0, -6); solveLeg(a, 'HF', a._plant.HF); })(k[i0]);
    linFrom(k, i0); leanForward(k, i0, 26); // arc's planted take-off frame KEPT
    // Front feet land first. The hinds are planted in the air for those beats;
    // left unplanted, keepSoleUp would push them to the floor. Three feet land on
    // their marks; the near front lands ahead of its spot and steps into place.
    var FD = function (fn: Pt, ff: Pt, hn: Pt, hf: Pt) { // where the four feet are, this beat
      return { FN:at('FN', fn[0], fn[1]), FF:at('FF', ff[0], ff[1]),
               HN:at('HN', hn[0], hn[1]), HF:at('HF', hf[0], hf[1]) };
    };
    k.push(K(ms(1198), { spin:-360, bodyY:-1, body:21, neck:-13, head:-11, ear:-12 }, [],
            FD([-6,1], [-10,3], [-13,5], [-13,3]))); // caught exactly where the flight left them
    k.push(K(ms(1240), { spin:-360, bodyY:0, body:20, neck:-13, head:-11, ear:-12 }, [],
            FD([9,0], [-7,0], [-10,-3], [-11,-2]))); // near front swings forward and plants
    k.push(K(ms(1264), { spin:-360, bodyY:3, body:16, neck:-11, head:-9, ear:-14 }, [],
            FD([9,0], [-3,0], [-6,-2], [-8,-1]))); // far front joins it, on the spot
    k.push(K(ms(1330), { spin:-360, bodyY:5, body:10, neck:-9, head:-7, ear:-15 }, [],
            FD([9,0], [0,0], [-2,-1], [-2,0]))); // hindquarters still swinging down
    k.push(K(ms(1398), { spin:-360, bodyY:8, body:4, neck:-7, head:-5, ear:-16 }, [],
            FD([9,0], [0,0], [0,0], [0,0]))); // near hind arrives
    k.push(K(ms(1452), { spin:-360, bodyY:12, hipNY:3, body:2, neck:-4, head:-2, ear:-16 }, [],
            FD([9,0], [0,0], [0,0], [0,0]))); // far hind, and it TAKES IT
    // ...then it straightens up slowly.
    k.push(K(ms(1600), { spin:-360, bodyY:7, body:1, neck:-3, head:-2, ear:-10 }, [],
            FD([9,0], [0,0], [0,0], [0,0])));
    k.push(K(ms(1760), { spin:-360, bodyY:0, body:0, neck:-1, head:-1, ear:-3 }, [],
            FD([9,0], [0,0], [0,0], [0,0]))); // as straight as it gets
    k.push(K(ms(1840), { spin:-360, bodyY:3, body:-1, neck:-2, head:-1, ear:-6 }, [],
            FD([5,-4], [0,0], [0,0], [0,0]))); // the one foot lifts
    k.push(K(ms(1930), { spin:-360, bodyY:1, neck:-1, head:-1, ear:-2 }, [], PLANT_ALL())); // ...and it is standing square
    k.push(K(ms(2010), { spin:-360, bodyY:0.5, neck:-1, head:0, ear:-1 }, [], PLANT_ALL()));
    k.push(K(1, { spin:-360 }));
    return settleFlip(k);
  })() }
}; }
