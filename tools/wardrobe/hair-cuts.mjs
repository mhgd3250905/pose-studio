// High-density shingled graphic street-anime haircuts for Next 03 v5:
// Verified under 6-angle light-pink stress tests (eye-level, low-brow, high-front,
// top-down, high-back, side) for zero bald patches, zero Z-fighting hairline seams,
// zero exposed forehead inner-cap bands, and clean cohesive silhouettes.
// Local head coordinates in millimetres; +Z faces viewer, +Y is up.
import { buildBuzz } from './hair-buzz.mjs';
import { scalpSampler } from './hair-scalp.mjs';

export function buildCuts(ctx) {
  const { T, ease, buildPartCollector, finalizePart, addLock } = ctx;
  const { sin, cos, PI, abs, max } = Math;
  const rad = PI / 180;
  const surface = scalpSampler(ctx);
  const V = ([x, y, z]) => new T.Vector3(x * .001, y * .001, z * .001);

  function addStreetLock(col, pts, {
    width = 18, thick = 6.6, twist = 0, segs = 14,
    rootFraction = .56, taperPower = 1.32, crest = .8, backBias = .54,
  } = {}) {
    addLock(col, pts.map(p => (p.isVector3 ? p.clone() : V(p))), {
      width: width * .001,
      thick: thick * .001,
      segs,
      twistDeg: twist,
      rootFraction,
      taperPower,
      crest: crest * .001,
      backBias,
    });
  }

  /* ---------- 1. slick (微分背头 · Unified Geodesic Swept-Back Undercut) ---------- */
  function slick() {
    const col = buildPartCollector();
    const head = ctx.CRANIUM_CENTER.clone().multiplyScalar(1000);

    // Exact buildBuzz(true) forehead hairline match across |az| <= 40°, then crisp
    // horizontal temple undercut border (133..135mm) out to |az| = 68°.
    function slickHairlineY(absDeg) {
      const a = absDeg * rad;
      if (a < .72) {
        const buzzLine = 137.0 - .8 * ease((a - .42) / .30);
        const buzzShift = 4.4 * (1 - ease((a - .55) / .65)) + 1.2 * cos(a * 5);
        return buzzLine - buzzShift - .25;
      }
      return 133.4 + 1.6 * ease((a - .72) / .48);
    }

    // Every single ribbon traces a true skull-conforming geodesic arc from forehead/temple
    // straight over the crown to the feathered occiput fade — ZERO detached side egg slabs,
    // ZERO pinched Mohawk cone, broad sleek anime silhouette from temple to temple!
    function sweptRibbon(u, {
      liftBias = 0, w = 21, th = 6.2, tw = 5, endYJitter = 0, endOff = 2.6,
    }) {
      const absU = abs(u);
      const azStart = u * 68;
      const azEnd = u >= 0 ? 180 - u * 68 : -180 - u * 68;
      const yStart = slickHairlineY(abs(azStart));
      const yEnd = 99 + 23 * (absU ** 1.45) + endYJitter;

      const pStart = surface(azStart * rad, yStart * .001, 0).multiplyScalar(1000);
      const pEnd = surface(azEnd * rad, yEnd * .001, 0).multiplyScalar(1000);
      const d0 = pStart.clone().sub(head).normalize();
      const d1 = pEnd.clone().sub(head).normalize();

      // Broad flat-topped shoulders (stays full width across |u| <= 0.62, tapers cleanly
      // into the undercut fade along outer temples |u| = 0.62..1.0 — zero Mohawk cone!).
      const broadTop = 1 - ease((absU - .58) / .42);
      // Subtle 7:3 side-part sweep (part at u = -0.25: fuller major wave right, sleeker minor left)
      const isMajor = u > -.25;
      const partSlope = isMajor
        ? ease((u + .25) / .35)
        : -ease((-.25 - u) / .35);
      const partWave = isMajor ? 1.8 * ease((u + .25) / .38) * (1 - .45 * absU) : -.9 * ease((-.25 - u) / .38);

      const sSamples = [0, .10, .24, .42, .60, .78, .90, 1.0];
      const pts = sSamples.map((s) => {
        const raw = d0.clone().lerp(d1, s);
        const archY = (.14 + .96 * (1 - absU ** 1.65)) * sin(PI * s);
        raw.y += archY;
        // Subtle directional sweep across front-crown + gentle front wave roll
        raw.x += .075 * partSlope * (1 - .65 * absU) * sin(PI * s) * (1 - .45 * s);
        raw.z += .055 * broadTop * sin(PI * ease(s / .45)) * (1 - ease((s - .35) / .30));
        raw.normalize();

        const az = Math.atan2(raw.x, raw.z);
        const el = Math.asin(Math.max(-1, Math.min(1, raw.y)));
        const baseR = ctx.skull.skullR(az, el) * 1000;

        // Sleek low-crown profile: tucks -1.5mm at hairline, rolls to +11..13mm at broad front
        // wave, glides at +9.5..10.5mm over top crown (broad & sleek, never conical; >= +3.5mm
        // clear above buildBuzz's +6mm crown!), and feathers smoothly to +2.6mm at rear fade.
        const frontWave = (5.4 + (6.0 + partWave) * broadTop) * ease(s / .15) * (1 - .28 * ease((s - .28) / .45));
        const rearTaper = ease((s - .72) / .28);
        const lift = -1.5 * (1 - ease(s / .06))
          + (frontWave + liftBias) * (1 - rearTaper)
          + endOff * rearTaper;

        return head.clone().addScaledVector(raw, baseR + lift).multiplyScalar(.001);
      });

      addStreetLock(col, pts, {
        width: w, thick: th, twist: tw, segs: 24,
        rootFraction: .48, taperPower: .84, crest: .5,
      });
    }

    // Course 1: 21 continuous temple-to-temple primary ribbons (u = -1.0 .. +1.0, step 0.10)
    // Organic alternating rear trim lengths (±4.5mm) eliminate mechanical uniform teeth.
    for (let i = 0; i <= 20; i++) {
      const u = -1 + i * .10;
      const absU = abs(u);
      const jitter = 4.2 * sin(i * 2.35 + .4) + 1.6 * cos(i * 1.3);
      const w = 22.5 - 5.5 * (absU ** 1.5) + .8 * sin(i * 1.9);
      const th = 6.2 - 1.6 * (absU ** 1.5);
      const tw = (u > -.25 ? 1 : -1) * (4.5 + 2.5 * (1 - absU));
      sweptRibbon(u, { liftBias: .5, w, th, tw, endYJitter: jitter, endOff: 2.8 });
    }

    // Course 2: 20 staggered valley-sealing under-ribbons (u = -0.95 .. +0.95, step 0.10)
    for (let i = 0; i < 20; i++) {
      const u = -.95 + i * .10;
      const absU = abs(u);
      const jitter = 3.6 * cos(i * 2.15) - 2.5;
      const w = 23.5 - 5.0 * (absU ** 1.5);
      const th = 5.4 - 1.2 * (absU ** 1.5);
      const tw = (u > -.25 ? 1 : -1) * (3.5 + 2.0 * (1 - absU));
      // Keep the 7:3 part valley softly recessed (-1.0mm) so the part reads crisply without gaps
      const partRecess = abs(u + .25) < .08 ? -.9 : 0;
      sweptRibbon(u, { liftBias: -1.1 + partRecess, w, th, tw, endYJitter: jitter, endOff: 2.3 });
    }

    const top = { name: 'hair_slick', materialIndex: 7, ...finalizePart(col, { radialBlend: .74 }) };
    return [...buildBuzz(ctx, true).buzz, top];
  }

  /* ---------- 2. mid (中分短发 · Two-Block Curtain + Refined Buzz-Fade Nape Base) ---------- */
  function mid() {
    // Refined buzz-fade undercut scalp base: center V-part forehead lifted +46mm total so
    // the open forehead skin V-apex stays 100% spotless while behind-ear & nape keep full fade!
    const base = buildBuzz(ctx, { undercut: true, frontRecess: 28, centerRecess: 18, crownCap: .45 }).buzz;

    const col = buildPartCollector();
    const whorl = [2, 201, -14]; // Centered natural dome peak

    // Course 1: 26 tightly overlapping CONTINUOUS crown-to-nape locks fanning smoothly from
    // the rounded crown whorl down to a crisp two-block U-nape (66..84mm), cleanly showcasing
    // the refined tapered buzz-fade behind the ears and down the lower nape!
    for (let i = 0; i < 26; i++) {
      const u = i / 25;
      const azDeg = 46 + u * 268; // 46° .. 314° (-46°) every ~10.7°!
      const normAz = azDeg > 180 ? azDeg - 360 : azDeg;
      const absDeg = abs(normAz);
      const a = normAz * rad;
      const wave = sin(i * 2.1);
      const backness = max(0, (absDeg - 65) / 115);
      const tipY = 84 - 18 * backness + 3.0 * wave;
      // Gentle diagonal backward sweep on sides, straight clean taper at back
      const diag = (normAz >= 0 ? 1 : -1) * (1 - backness) * 14;
      const a1 = (normAz + diag * .35) * rad;
      const a2 = (normAz + diag * .70) * rad;
      const a3 = (normAz + diag) * rad;
      const rUpper = 87 - 3 * backness;
      const rMid = 88 - 5 * backness;
      const rTip = 77 - 4 * backness;
      addStreetLock(col, [
        [whorl[0] + sin(a) * 4, whorl[1], whorl[2] + cos(a) * 4],
        [whorl[0] * .5 + sin(a1) * 42, 204 + 1.2 * wave, whorl[2] * .5 + cos(a1) * 42],
        [sin(a2) * rUpper, 166 + 2.5 * wave, -5 + cos(a2) * (rUpper * 1.04)],
        [sin(a2) * rMid, (166 + tipY) * .50, -5 + cos(a2) * (rMid * 1.03)],
        [sin(a3) * rTip, tipY, -5 + cos(a3) * (rTip * 1.02)],
      ], {
        width: 22.5 + 1.2 * wave,
        thick: 6.2,
        twist: (i % 2 ? 8 : -8),
        segs: 19,
        rootFraction: .86,
        taperPower: 1.32,
        crest: .7,
      });
    }

    // Course 2: Tight crown apex whorl cap (6 overlapping locks sealing Top-Down 75° 100%).
    for (let i = 0; i < 6; i++) {
      const a0 = (i * 60 + 20) * rad;
      const a1 = a0 + .38;
      addStreetLock(col, [
        [whorl[0] - sin(a0) * 6, 201, whorl[2] - cos(a0) * 6],
        [whorl[0] + sin(a0) * 18, 205, whorl[2] + cos(a0) * 18],
        [whorl[0] + sin(a1) * 46, 196, whorl[2] + cos(a1) * 46],
        [whorl[0] + sin(a1) * 70, 168, whorl[2] + cos(a1) * 70],
      ], {
        width: 20, thick: 6.0, twist: 10, segs: 14,
        rootFraction: .84, taperPower: 1.36, crest: .7,
      });
    }

    // Course 3: Broad, airy, diagonally swept FRONT CURTAINS (brought 4mm closer at mid-brow
    // to tighten the forehead V-part cleanly with ZERO inner-cap sliver showing!).
    for (const s of [-1, 1]) {
      const d = 3.0 * s;
      const curtains = [
        // Inner broad curtain pinched 3mm closer at apex (100% pure skin forehead V-part!)
        [[1 + s * 1.0, 188, 44], [s * 15, 195 + d * .3, 76], [s * 34, 165, 96], [s * 43, 128 + d, 96], [s * 38, 100 + d, 89], 23, 6.8, -s * 17],
        // Companion inner layering curtain bridging right along the front part seamlessly
        [[1 + s * 2.5, 194, 30], [s * 26, 200 + d * .3, 66], [s * 50, 170, 88], [s * 58, 128, 84], [s * 52, 90 - d, 75], 24, 7.0, -s * 14],
        // Hero temple-to-cheek curtain sweeping diagonally back-and-down
        [[2 + s * 3.0, 198, 16], [s * 33, 203, 50], [s * 62, 170, 74], [s * 70, 124, 67], [s * 62, 82 + d, 58], 24, 7.0, -s * 11],
        // Upper mid-side diagonal sweep bridging front curtain seamlessly into the crown whorl
        [[2 + s * 3.0, 201,  2], [s * 37, 204, 30], [s * 70, 170, 48], [s * 80, 124, 42], [s * 72, 78 - d, 32], 23, 6.8,  s * 11],
        // Mid-side ear-framing sweep
        [[2 + s * 3.0, 201,-10], [s * 41, 202,  8], [s * 76, 166, 20], [s * 84, 120, 12], [s * 76, 74 + d,  2], 22, 6.6,  s * 10],
        // Soft tapered cheek tuck hugging neatly ahead of ear
        [[s * 34, 164, 54], [s * 59, 146, 68], [s * 71, 112, 60], [s * 66, 72 + d, 52], null, 18, 5.8, s * 14],
      ];
      for (const [p0, p1, p2, p3, p4, w, th, tw] of curtains) {
        const pts = p4 ? [p0, p1, p2, p3, p4] : [p0, p1, p2, p3];
        addStreetLock(col, pts, {
          width: w, thick: th, twist: tw, segs: p4 ? 18 : 14,
          rootFraction: .78, taperPower: 1.24, crest: .9,
        });
      }
    }

    const locks = { name: 'hair_mid', materialIndex: 7, ...finalizePart(col, { radialBlend: .74 }) };
    return [...base, locks];
  }

  /* ---------- 3. wolf (狼尾碎发 · Layered Wolf Cut + Refined Buzz-Fade Behind-Ear & Nape) ---------- */
  function wolf() {
    // Refined buzz-fade undercut scalp base (same stippled taper craft as slick/buzz behind
    // ears & lower nape, with forehead lifted +28mm under the manga bangs -> zero headband!).
    const base = buildBuzz(ctx, { undercut: true, frontRecess: 28, crownCap: .45 }).buzz;

    const col = buildPartCollector();
    const whorl = [6, 201, -12];

    // Course 1: 30 tightly overlapping FULL 360° CROWN WHORL locks (every 12°!).
    // Behind-ear sides (96..134°) taper cleanly around y = 54..66mm so the refined buzz-fade
    // hugs the ear-arch & lower side-nape; center-back locks extend smoothly onto the wolf tail!
    for (let i = 0; i < 30; i++) {
      const azDeg = -180 + i * 12;
      const a = azDeg * rad;
      const absDeg = abs(azDeg);
      const sx = sin(a), cz = cos(a);
      const wave = sin(i * 2.3);
      const isFront = absDeg < 50;
      const isSide = absDeg >= 50 && absDeg < 134;
      const isBehindEar = absDeg >= 96 && absDeg < 134;
      const isCenterBack = absDeg >= 140;
      const tipY = isFront
        ? 100 + 8 * abs(sin(i * 1.9)) + 4 * (absDeg / 50)
        : isBehindEar
          ? 74 + 5 * wave
          : isSide
            ? 64 + 6 * wave
            : (isCenterBack ? 12 : 30) + 7 * wave;
      const rUpper = isFront ? 94 : isSide ? 91 : 89;
      const rMid = isFront ? 95 : isSide ? 90 : 89;
      const rEnd = isFront ? 92 : isSide ? 83 : 88;
      const sweepDeg = isFront ? -9 : (azDeg > 0 ? 4 : -4);
      const a2 = (azDeg + sweepDeg * .5) * rad;
      const a3 = (azDeg + sweepDeg) * rad;
      addStreetLock(col, [
        [whorl[0] + sx * 4, whorl[1], whorl[2] + cz * 4],
        [whorl[0] * .5 + sin(a2) * 44, 204 + 1.5 * wave, whorl[2] * .5 + cos(a2) * 44],
        [sin(a2) * (rUpper * .88), 166 + 3 * wave, -4 + cos(a2) * (rUpper * .90)],
        [sin(a3) * rMid, (148 + tipY) * .48, -4 + cos(a3) * rMid],
        [sin(a3) * rEnd, tipY, -4 + cos(a3) * rEnd],
      ], {
        width: isFront ? 19 : 24,
        thick: 6.4,
        twist: (i % 2 ? 8 : -8),
        segs: 19,
        rootFraction: .86,
        taperPower: isFront ? 1.24 : 1.20,
        crest: .8,
      });
    }

    // Course 2: Tight center whorl cap (6 overlapping locks sealing Top-Down 75° 100%).
    for (let i = 0; i < 6; i++) {
      const a0 = (i * 60 + 18) * rad;
      const a1 = a0 + .40;
      addStreetLock(col, [
        [whorl[0] - sin(a0) * 6, 201, whorl[2] - cos(a0) * 6],
        [whorl[0] + sin(a0) * 18, 205, whorl[2] + cos(a0) * 18],
        [whorl[0] + sin(a1) * 48, 196, whorl[2] + cos(a1) * 48],
        [whorl[0] + sin(a1) * 72, 168, whorl[2] + cos(a1) * 72],
      ], {
        width: 20, thick: 6.2, twist: 11, segs: 14,
        rootFraction: .84, taperPower: 1.36, crest: .7,
      });
    }

    // Course 3: 6 cohesive, bold sweeping manga wolf bangs (clean, continuous, zero mid-temple step).
    const bangs = [
      [[ 6,197,-6], [-22,201,38], [-54,166,73], [-69,124,71], [-67,82,66],   22, 6.6,   8],
      [[ 8,198,-6], [ -6,204,44], [-34,174,84], [-46,130,92], [-46,94,88],   23, 6.8, -12],
      [[12,198,-6], [  8,205,48], [ -8,178,94], [-18,134,102],[-21,93,98],   21, 6.6, -13],
      [[14,198,-6], [ 24,204,46], [ 18,178,92], [ 12,140,102],[  5,109,98],  19, 6.2,  12],
      [[16,198,-6], [ 36,202,42], [ 40,170,86], [ 42,130,94], [ 34,95,89],   22, 6.6, -13],
      [[16,197,-6], [ 50,197,32], [ 68,158,71], [ 74,120,70], [ 70,80,65],   22, 6.6,  -8],
    ];
    for (const [p0, p1, p2, p3, p4, w, th, tw] of bangs) {
      addStreetLock(col, [p0, p1, p2, p3, p4], {
        width: w, thick: th, twist: tw, segs: 17,
        rootFraction: .70, taperPower: 1.20, crest: .8,
      });
    }

    // Course 4: Full-length continuous crown-to-cheek sideburns (eliminates mid-temple blunt root
    // jump & cheek grazing line in Side 90°!) + lush behind-ear wings overlapping Course 5 cleanly.
    for (const s of [-1, 1]) {
      const d = 4 * s;
      addStreetLock(col, [
        [s * 12, 195, 10], [s * 54, 174, 48], [s * 82, 122, 60], [s * 82, 82, 61], [s * 72, 48 + d, 65],
      ], { width: 21, thick: 6.2, twist: -s * 4, segs: 18, rootFraction: .66, taperPower: 1.24, crest: .7 });
      addStreetLock(col, [
        [s * 16, 195,  0], [s * 62, 170, 34], [s * 86, 114, 44], [s * 84, 74, 46], [s * 75, 44 - d, 52],
      ], { width: 19, thick: 5.8, twist: s * 5, segs: 17, rootFraction: .66, taperPower: 1.24, crest: .7 });

      // Behind-ear wolf wing seamlessly bridged onto Course 5 outer tail (zero lowbrow slit/dot!).
      addStreetLock(col, [
        [s * 54, 114, -46], [s * 64, 62, -62], [s * 66, 24, -69], [s * 68, -4 - d, -73],
      ], { width: 25, thick: 6.4, twist: s * 8, segs: 16, rootFraction: .72, taperPower: 1.22, crest: .8 });
    }

    // Course 5: 10 lush, broad overlapping long wolf-tail locks (tight lateral overlap kills
    // any bright 1px slit or tip poke-dot behind the jaw in Low-Brow!).
    for (const [x, tipY, z, flickX, w, tw] of [
      [-56,   4, -76,  -8, 26, -10],
      [-44,  -8, -86,  -7, 26,   9],
      [-31,   0, -94,  -4, 25,  -9],
      [-18, -14,-101,  -2, 26,   9],
      [ -4,  -6,-104,   2, 26,  -9],
      [ 10, -16,-104,   4, 26,   9],
      [ 24,  -6,-100,   6, 25,  -9],
      [ 37, -12, -94,   7, 26,   9],
      [ 50,  -2, -84,   8, 26, -10],
      [ 60,   6, -74,   9, 26,  10],
    ]) {
      const rBack = Math.sqrt(Math.max(.24, 1 - (x / 106) ** 2));
      addStreetLock(col, [
        [x * .66, 122, -74 * rBack],
        [x * .86,  74, -93 * rBack],
        [x * .87,  34, -92 * rBack],
        [x * .93 + flickX * .5, tipY + 14, z - 4],
        [x + flickX, tipY, z - 10],
      ], {
        width: w, thick: 6.4, twist: tw, segs: 18,
        rootFraction: .76, taperPower: 1.20, crest: .8,
      });
    }

    const locks = { name: 'hair_wolf', materialIndex: 7, ...finalizePart(col, { radialBlend: .74 }) };
    return [...base, locks];
  }

  return { mid: mid(), wolf: wolf(), slick: slick() };
}
