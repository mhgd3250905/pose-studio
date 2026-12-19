// Graphic street-anime v5 dreadlocks for Next 03:
// - `dreads` (散开脏辫 · Flagship Featured): Sleek swept-back woven two-strand plait braids
//   inspired by modern anime street-drip (slender tightly-interlocking `><` chevron plaits,
//   short-medium athletic length, warm metallic-gold/accent cuffs) directly over FULL
//   un-recessed `buildBuzz(ctx, true)` so ZERO peach skin scalp can ever show through!
// - `ekko` (侧扫脏辫 · Secondary catalog style): Preserved clean v5 swept cel locs.
// Local head coordinates in millimetres; +Z faces viewer, +Y is up.
import { buildBuzz } from './hair-buzz.mjs';
import { scalpSampler } from './hair-scalp.mjs';

export function buildLocs(ctx) {
  const { T, skull, CRANIUM_CENTER: center, ease, buildPartCollector,
    sampleCurveFrames, finalizePart } = ctx;
  const { sin, cos, PI, abs, max, min, atan2, asin } = Math;
  const tau = 2 * PI, rad = PI / 180;
  const sat = x => max(0, min(1, x));
  const V = p => (p.isVector3 ? p.clone().multiplyScalar(.001) : new T.Vector3(p[0] * .001, p[1] * .001, p[2] * .001));
  const surface = scalpSampler(ctx);

  // Exact buildBuzz(true) forehead hairline match across |az| <= 40°, then crisp
  // temple undercut border out to |az| = 66°.
  function hairlineY(absDeg) {
    const a = absDeg * rad;
    if (a < .72) {
      const buzzLine = 137.0 - .8 * ease((a - .42) / .30);
      const buzzShift = 4.4 * (1 - ease((a - .55) / .65)) + 1.2 * cos(a * 5);
      return buzzLine - buzzShift - .20;
    }
    return 133.4 + 1.4 * ease((a - .72) / .48);
  }

  /* ============================================================================
   * 1. FLAGSHIP FEATURED `dreads` — Swept-Back Woven Plaits + Sleek Gold Cuffs
   * ============================================================================ */
  function buildSweptDreads() {
    const hair = buildPartCollector();
    const bands = buildPartCollector(), edging = buildPartCollector(), piping = buildPartCollector();
    const grain = hair.groom = [];
    const head = center.clone().multiplyScalar(1000);

    function join(col, a, b) {
      for (let k = 0; k < a.length; k++) {
        const j = (k + 1) % a.length;
        col.addQuad(a[k], a[j], b[j], b[k]);
      }
    }

    function cap(col, row, p, start, shade, isHair) {
      const c = col.addVertex(p.x, p.y, p.z);
      if (isHair) grain[c] = [.5, start ? 0 : 1, shade, start ? .32 : .74];
      for (let k = 0; k < row.length; k++) {
        const j = (k + 1) % row.length;
        if (start) col.addTri(row[j], row[k], c);
        else col.addTri(row[k], row[j], c);
      }
    }

    // Sleek slim cylindrical gold cuff (tasteful jewelry on a few trailing rear/side locs,
    // zero clutter on the crisp open forehead hairline!).
    function addGoldCuff(frame, rx, ry, length) {
      function band(col, profile) {
        let last;
        for (const [offset, scale] of profile) {
          const pt = frame.pt.clone().addScaledVector(frame.tangent, offset * length);
          const verts = [];
          for (let k = 0; k < 14; k++) {
            const a = tau * k / 14;
            const v = pt.clone()
              .addScaledVector(frame.side, rx * scale * cos(a))
              .addScaledVector(frame.out, ry * scale * sin(a));
            verts.push(col.addVertex(v.x, v.y, v.z));
          }
          if (last) join(col, last, verts);
          else cap(col, verts, pt, true, 0, false);
          last = verts;
        }
        const endPt = frame.pt.clone().addScaledVector(frame.tangent, profile.at(-1)[0] * length);
        cap(col, last, endPt, false, 0, false);
      }
      band(piping, [[-.44, 1.04], [-.39, 1.15], [.39, 1.15], [.44, 1.04]]);
      band(bands, [[-.50, .98], [-.45, 1.19], [-.37, 1.19], [-.34, 1.08]]);
      band(bands, [[ .34, 1.08], [ .37, 1.19], [ .45, 1.19], [ .50, .98]]);
      band(edging, [[-.52, .92], [-.48, 1.13], [.48, 1.13], [.52, .92]]);
    }

    // Refined, slender tightly-interlocking TWO-STRAND WOVEN PLAIT (`>< >< ><` chevron braid!)
    // ~14mm crisp woven width -> realistic individual short-medium dreads (60-96mm each!),
    // ZERO caterpillar sausages, ZERO flat carpet wall!
    let count = 0;
    function addWovenBraid(radiusMm, guide, {
      segs = 17, cuff = 0, cuffLen = 13.8, twistDensity = 32, rootScale = .64, anchorToSkull = true,
    } = {}) {
      const points = guide.map(V);
      if (anchorToSkull) {
        const rootDir = points[0].clone().sub(center).normalize();
        points[0] = skull.skullPoint(atan2(rootDir.x, rootDir.z), asin(max(-1, min(1, rootDir.y))), -.0018);
      }
      const curve = new T.CatmullRomCurve3(points, false, 'centripetal');
      const len = curve.getLength();
      const span = min(.06, .0014 * radiusMm / max(.035, len));
      const frames = sampleCurveFrames({
        getPoint: u => curve.getPointAt(u),
        getTangent: (u, v) => v.subVectors(
          curve.getPointAt(min(1, u + span)),
          curve.getPointAt(max(0, u - span)),
        ),
      }, segs);

      const idx = ++count;
      const phase = idx * 2.17;
      const baseShade = .24 + .56 * ((idx * .61803398875) % 1);
      // 1 crisp interlocking woven crossing every ~15mm (~2.2-3.8 full turns per short dread!)
      const turns = max(1.9, min(4.0, len * twistDensity));
      const baseW = radiusMm * .001;
      const station = cuff ? Math.round(cuff * segs) : -1;
      const flattenOut = .82;
      const sides = 6;

      for (const hand of [-1, 1]) {
        const strandShade = sat(baseShade + hand * .07);
        let last, lastCenter;
        for (const [j, frame] of frames.entries()) {
          const { u } = frame;
          const rootRamp = rootScale + (1 - rootScale) * ease(u / .18);
          const shaftTaper = 1 - .09 * ease((u - .45) / .42);
          const tipTaper = 1 - .46 * (ease((u - .84) / .16) ** 1.35);
          const w = baseW * rootRamp * shaftTaper * tipTaper;

          const bind = cuff ? 1 - ease(abs(j - station) / 2.2) : 0;
          const spin = phase + tau * turns * u;
          const offset = w * (.37 - .20 * bind);
          const plyW = w * (.60 + .10 * bind);
          const plyD = w * (.52 + .08 * bind);

          const cx = hand * offset * cos(spin);
          const cy = hand * offset * flattenOut * sin(spin);
          const strandPt = frame.pt.clone()
            .addScaledVector(frame.side, cx)
            .addScaledVector(frame.out, cy);

          const maxOut = offset * flattenOut + plyD;
          const row = [];
          for (let k = 0; k < sides; k++) {
            const a = tau * k / sides;
            const lx = plyW * cos(a);
            const ly = plyD * sin(a);
            const v = strandPt.clone()
              .addScaledVector(frame.side, lx)
              .addScaledVector(frame.out, ly);
            const id = hair.addVertex(v.x, v.y, v.z);
            row.push(id);
            const outerNorm = (cy + ly) / max(1e-5, maxOut);
            const face = .30 + .66 * sat(.48 + .60 * outerNorm);
            grain[id] = [.5 + .5 * cos(a), u, strandShade, face];
          }
          if (last) join(hair, last, row);
          else cap(hair, row, strandPt, true, strandShade, true);

          if (hand === 1 && cuff && j === station) {
            addGoldCuff(frame, w * .96, w * .88, cuffLen * .001);
          }
          last = row;
          lastCenter = strandPt;
        }
        const tipPt = lastCenter.clone().addScaledVector(frames[segs].tangent, baseW * .42);
        cap(hair, last, tipPt, false, strandShade, true);
      }
    }

    // Individual short-medium swept-back dread builder (60-96mm each!):
    // Projects cleanly backward along the dome tangent (even on the rear crown where n0.z < 0!)
    // so upper-rear crown dreads hug and seal the dome cleanly before trailing loosely behind!
    function shortSweptDread({
      rootPt,           // [x, y, z] in mm on/near skull
      length = 74,      // true individual dread length in mm
      lift = 10.5,      // controlled loft off skull (sleek Ekko/Ref-2 launch, zero upright horns!)
      fanX = 0,         // subtle outward fan
      dropY = -12,      // natural gravity droop past mid-shaft
      wiggleX = 0,      // organic S-curve lateral sway
      wiggleY = 0,      // subtle organic tip curl
      radius = 7.0,     // crisp ~14mm woven width
      cuff = 0,
      rootScale = .64,
      freeTrail = false,
    }) {
      const p0 = new T.Vector3(...rootPt);
      const n0 = p0.clone().sub(head).normalize();
      // Main sweep vector: backward (-Z) and slightly downward on the back half so rear-crown
      // dreads flow smoothly DOWN the occiput instead of shooting straight off into empty space!
      const rearBias = max(0, -n0.z);
      const aimDir = new T.Vector3(fanX * .011, -.55 * rearBias, -1).normalize();
      const tan0 = aimDir.clone().addScaledVector(n0, -aimDir.dot(n0));
      if (tan0.lengthSq() < .04) tan0.set(fanX >= 0 ? .15 : -.15, -.35, -1);
      tan0.normalize();

      const pts = [0, .20, .48, .76, 1.0].map((s) => {
        if (s === 0) return p0.clone();
        const dist = length * s;
        const arch = sin(PI * min(1, s * 1.06));
        const p = p0.clone()
          .addScaledVector(tan0, dist * (freeTrail ? .88 : .95))
          .addScaledVector(n0, lift * (.32 + .68 * arch));
        p.x += fanX * (s ** 1.35) + wiggleX * sin(PI * s * 1.45);
        p.y += dropY * (ease((s - .28) / .72) ** 1.15) + wiggleY * (s ** 1.5);
        // Stronger natural backward sweep on front rows (n0.z > 0.4) so Row 1 lays cleanly
        // back over Row 2 instead of stopping vertically with a front saddle V-notch!
        const frontBackSweep = max(0, n0.z) * 14;
        p.z -= ((freeTrail ? 12 : 6) + frontBackSweep) * (s ** 1.25);

        // Enforce strict clearance above buildBuzz's +2.4mm crown everywhere (zero black dots!)
        const dir = p.clone().sub(head);
        const curR = dir.length();
        const uDir = dir.clone().divideScalar(max(1e-4, curR));
        const az = atan2(uDir.x, uDir.z);
        const el = asin(max(-1, min(1, uDir.y)));
        const skullR = skull.skullR(az, el) * 1000;
        const minClear = freeTrail ? (s < .55 ? 8.2 : 10.0) : 8.2;
        if (curR < skullR + minClear) {
          p.copy(head).addScaledVector(uDir, skullR + minClear);
        }
        return p;
      });

      addWovenBraid(radius, pts, { segs: freeTrail ? 18 : 16, cuff, rootScale, anchorToSkull: true });
    }

    const surfMm = (azDeg, yMm) => surface(azDeg * rad, yMm * .001, 0).multiplyScalar(1000).toArray();
    const skullMm = (azDeg, elDeg) => skull.skullPoint(azDeg * rad, elDeg * rad, 0).multiplyScalar(1000).toArray();

    // =========================================================================
    // 7 DENSE SHINGLED ROWS OF SHORT-MEDIUM SWEPT WOVEN DREADS (Ref 1 + Ref 2!)
    // =========================================================================

    // ROW 1 — Dense Front Hairline Row (15 closely-packed dreads across az = -48°..+48°!)
    // Rooted +4.2mm back from buildBuzz's hairline -> preserves crisp Ref-1 hairline margin &
    // sharp 90° temple corner, now sweeping +16mm further back over Row 2 (zero sideR notch!).
    for (let i = 0; i < 15; i++) {
      const u = -1 + (i / 14) * 2;
      const az = u * 47;
      const w = sin(i * 2.5 + .4);
      const yRoot = hairlineY(abs(az)) + 4.2 + 1.2 * abs(u);
      shortSweptDread({
        rootPt: surfMm(az, yRoot),
        length: 78 + 6 * (1 - abs(u) * .4) + 3.5 * w,
        lift: 8.6 + 1.6 * (1 - abs(u) * .5) + 1.0 * w,
        fanX: u * 5.0 + 2.0 * w,
        dropY: -12 + 2.5 * w,
        wiggleX: 3.0 * sin(i * 2.7),
        wiggleY: 1.0 * w,
        radius: 7.2 + .25 * w,
        rootScale: .60,
      });
    }

    // ROW 1.5 — Front-Crown Crescent Bridge (11 staggered dreads at el = 38°..45°, z ≈ +56..+68mm)
    // 100% SEALS the topdown Row 1 <-> Row 2 crescent band & the mid-upper sideR pocket!
    for (let i = 0; i < 11; i++) {
      const u = -1 + (i / 10) * 2;
      const az = u * 64 + 1.8 * cos(i * 2.3);
      const el = 43 - 6 * (abs(u) ** 1.3) + 1.8 * sin(i * 1.9);
      const w = cos(i * 2.4 + .6);
      shortSweptDread({
        rootPt: skullMm(az, el),
        length: 74 + 6 * w,
        lift: 9.6 + 1.4 * (1 - abs(u) * .4) + 1.0 * w,
        fanX: u * 8 + 2.5 * w,
        dropY: -12 + 3.0 * w,
        wiggleX: 4.0 * sin(i * 2.5),
        wiggleY: 1.5 * w,
        radius: 7.2 + .25 * w,
        rootScale: .66,
      });
    }

    // Mid-upper side pocket bridge (2 per side at az = ±74°, ±86°, el = 40°..44° -> seals sideR!)
    for (const s of [-1, 1]) {
      for (const [azDeg, elDeg] of [[s * 74, 42], [s * 88, 38]]) {
        shortSweptDread({
          rootPt: skullMm(azDeg, elDeg),
          length: 76,
          lift: 9.4,
          fanX: s * 8,
          dropY: -26,
          wiggleX: s * 4.5,
          wiggleY: 2.0,
          radius: 7.1,
          rootScale: .66,
          freeTrail: true,
        });
      }
    }

    // ROW 2 — Upper-Front Crown Row (13 staggered dreads across az = -58°..+58°, el = 52°..60°)
    for (let i = 0; i < 13; i++) {
      const u = -1 + (i / 12) * 2;
      const az = u * 58 + 1.5 * sin(i * 2.1);
      const el = 56 - 7 * (abs(u) ** 1.35) + 1.8 * cos(i * 1.9);
      const w = sin(i * 2.6 + 1.0);
      shortSweptDread({
        rootPt: skullMm(az, el),
        length: 72 + 7 * w,
        lift: 10.2 + 1.8 * (1 - abs(u) * .4) + 1.2 * w,
        fanX: u * 9 + 3 * w,
        dropY: -10 + 3.5 * w,
        wiggleX: 4.5 * cos(i * 2.3),
        wiggleY: 2.0 * w,
        radius: 7.2 + .25 * w,
        rootScale: .66,
      });
    }

    // ROW 3 — Top-Front & Apex Dome Row (12 dreads across az = -86°..+86°, el = 66°..84°)
    for (let i = 0; i < 12; i++) {
      const u = -1 + (i / 11) * 2;
      const az = u * 84 + 2.0 * cos(i * 2.2);
      const el = 78 - 18 * (abs(u) ** 1.35) + 2.0 * sin(i * 1.8);
      const w = sin(i * 2.5 + .2);
      shortSweptDread({
        rootPt: skullMm(az, el),
        length: 80 + 8 * w,
        lift: 11.2 + 1.8 * (1 - abs(u) * .5) + 1.2 * w,
        fanX: u * 12 + 4 * w,
        dropY: -18 + 5 * w,
        wiggleX: 5.5 * sin(i * 3.0),
        wiggleY: 2.5 * cos(i * 2.1),
        radius: 7.3 + .25 * w,
        rootScale: .68,
        freeTrail: abs(u) > .55,
      });
    }

    // ROW 3.5 — Upper-Rear Crown Dome Sealer (12 dreads spanning the back half of the top dome
    // z = -8..-44mm, el = 58°..78° -> 100% SEALS the 30x45mm bald upper-rear patch in topdown & rear34!)
    for (let i = 0; i < 12; i++) {
      const u = -1 + (i / 11) * 2;
      const azBack = 180 - u * 102; // 78° (high right) .. 180° (upper-rear crown) .. -78° (high left)
      const normAz = azBack > 180 ? azBack - 360 : azBack;
      const sideFactor = abs(u);
      const el = 74 - 16 * (sideFactor ** 1.3) + 2.2 * cos(i * 2.0);
      const w = cos(i * 2.5 + .6);
      shortSweptDread({
        rootPt: skullMm(normAz, el),
        length: 86 + 8 * w,
        lift: 11.0 + 1.8 * w,
        fanX: (normAz >= 0 ? 1 : -1) * (6 + 12 * sideFactor) + 5 * w,
        dropY: -34 - 8 * (1 - sideFactor) + 8 * w,
        wiggleX: 6.5 * sin(i * 2.8),
        wiggleY: 3.5 * cos(i * 2.2),
        radius: 7.3 + .3 * w,
        rootScale: .68,
        freeTrail: true,
      });
    }

    // ROW 4 — Mid-Side & Upper-Occiput Loose Fanned Row (13 trailing dreads, 84-98mm!)
    // Creates Ref-2's airy, separated, gently S-curved trailing silhouette behind the ear & back!
    // 3 sleek tall gold cuffs (13.8mm) seated strictly on unobstructed outer rear trails (i = 2, 6, 10)!
    const row4Cuffs = new Set([2, 6, 10]);
    for (let i = 0; i < 13; i++) {
      const u = -1 + (i / 12) * 2;
      const azBack = 180 - u * 92; // 88° .. 180° .. -88°
      const normAz = azBack > 180 ? azBack - 360 : azBack;
      const sideFactor = abs(u);
      const el = 49 - 10 * (sideFactor ** 1.3) + 2.5 * sin(i * 2.1);
      const w = sin(i * 2.6 + .7);
      shortSweptDread({
        rootPt: skullMm(normAz, el),
        length: 88 + 9 * w - 6 * sideFactor,
        lift: 10.5 + 2.0 * w,
        fanX: (normAz >= 0 ? 1 : -1) * (6 + 12 * sideFactor) + 5 * w,
        dropY: -42 - 10 * (1 - sideFactor) + 9 * w,
        wiggleX: 7.5 * sin(i * 2.7 + .4),
        wiggleY: 4.0 * cos(i * 2.1),
        radius: 7.2 + .3 * w,
        cuff: row4Cuffs.has(i) ? .78 : 0,
        rootScale: .68,
        freeTrail: true,
      });
    }

    // ROW 5 — Dense Lower-Occiput & Behind-Ear Sealer Row (12 dreads across az = 100°..180°..-100°)
    // Seals buildBuzz's horizontal rear smooth-to-stipple seam completely in rear34 while letting
    // the clean stippled lower nape fade shine below the airy trailing braided tips!
    for (let i = 0; i < 12; i++) {
      const u = -1 + (i / 11) * 2;
      const azBack = 180 - u * 80; // 100° .. 180° .. -100°
      const normAz = azBack > 180 ? azBack - 360 : azBack;
      const sideFactor = abs(u);
      const el = 24 + 5 * sideFactor + 2.2 * cos(i * 2.3);
      const w = cos(i * 2.4 + .3);
      shortSweptDread({
        rootPt: skullMm(normAz, el),
        length: 72 + 9 * w,
        lift: 8.5 + 1.8 * w,
        fanX: (normAz >= 0 ? 1 : -1) * (4 + 10 * sideFactor) + 4 * w,
        dropY: -44 + 8 * w,
        wiggleX: 6.0 * cos(i * 2.9),
        wiggleY: 3.5 * sin(i * 2.5),
        radius: 7.1 + .3 * w,
        rootScale: .70,
        freeTrail: true,
      });
    }

    // Sleek High-Fade Side-Edge Trim Locks (4 per side, sweeping CLEANLY BACKWARD over the
    // high-fade line — ZERO floppy downward temple corners in front, seals the 12mm sideR gap,
    // and trails gracefully behind the ear just like Ref 2!)
    for (const s of [-1, 1]) {
      for (const [azDeg, yMm, len, drop, fan] of [
        [s * 50, 141, 66, -10, s * 4],
        [s * 66, 139, 72, -20, s * 6],
        [s * 82, 136, 78, -34, s * 8],
        [s * 98, 131, 80, -44, s * 10],
      ]) {
        shortSweptDread({
          rootPt: surfMm(azDeg, yMm),
          length: len,
          lift: 8.6,
          fanX: fan,
          dropY: drop,
          wiggleX: s * 4.0,
          wiggleY: 2.5,
          radius: 7.0,
          rootScale: .64,
          freeTrail: abs(azDeg) >= 75,
        });
      }
    }

    // FULL un-recessed buildBuzz(ctx, { undercut: true, crownCap: 0.24 }):
    // - Razor-clean Ekko/Ref-2 curved forehead hairline & sharp 90° temple corner!
    // - Crisp stippled high-fade on both shaved sides, ear arches & lower nape!
    // - 100% hair-color scalp under all 6 shingled rows -> ZERO peach skin & ZERO black dots!
    const buzz = buildBuzz(ctx, { undercut: true, crownCap: .24 }).buzz;
    const part = (col, materialIndex, radialBlend) => ({
      name: 'hair_dreads_' + materialIndex, materialIndex,
      ...finalizePart(col, { center, radialBlend }),
    });
    return [
      ...buzz,
      part(hair, 7, .52),
      part(bands, 2, .14),
      part(edging, 4, .14),
      part(piping, 5, .14),
    ];
  }

  /* ============================================================================
   * 2. SECONDARY `ekko` (侧扫脏辫 · Kept cleanly built for catalog/test integrity)
   * ============================================================================ */
  function buildEkkoStyle() {
    const hair = buildPartCollector();
    const bands = buildPartCollector(), edging = buildPartCollector(), piping = buildPartCollector();
    const grain = hair.groom = [];

    function ring(col, frame, rx, ry, shade, twistPhase, isHair) {
      const sides = isHair ? 10 : 16;
      const verts = [];
      for (let k = 0; k < sides; k++) {
        const a = tau * k / sides;
        const mr = isHair
          ? 1 + .13 * cos(2 * (a - twistPhase)) + .05 * cos(3 * (a + .5 * twistPhase))
          : 1;
        const v = frame.pt.clone()
          .addScaledVector(frame.side, rx * mr * cos(a))
          .addScaledVector(frame.out, ry * mr * sin(a));
        const i = col.addVertex(v.x, v.y, v.z);
        verts.push(i);
        if (isHair) {
          const outFace = max(0, sin(a));
          const coilRidge = .5 + .5 * cos(2 * (a - twistPhase));
          const face = .30 + .66 * sat(.58 * outFace + .42 * coilRidge);
          grain[i] = [.5 + .5 * cos(a), frame.u, shade, face];
        }
      }
      return verts;
    }

    function join(col, a, b) {
      for (let k = 0; k < a.length; k++) {
        const j = (k + 1) % a.length;
        col.addQuad(a[k], a[j], b[j], b[k]);
      }
    }

    function cap(col, row, p, start, shade, isHair) {
      const c = col.addVertex(p.x, p.y, p.z);
      if (isHair) grain[c] = [.5, start ? 0 : 1, shade, start ? .28 : .76];
      for (let k = 0; k < row.length; k++) {
        const j = (k + 1) % row.length;
        if (start) col.addTri(row[j], row[k], c);
        else col.addTri(row[k], row[j], c);
      }
    }

    function addCuff(frame, rx, ry, length) {
      function band(col, profile) {
        let last;
        for (const [offset, scale] of profile) {
          const pt = frame.pt.clone().addScaledVector(frame.tangent, offset * length);
          const next = ring(col, { ...frame, pt }, rx * scale, ry * scale, 0, 0, false);
          if (last) join(col, last, next);
          else cap(col, next, pt, true, 0, false);
          last = next;
        }
        const endPt = frame.pt.clone().addScaledVector(frame.tangent, profile.at(-1)[0] * length);
        cap(col, last, endPt, false, 0, false);
      }
      band(edging, [[-.50, .92], [-.42, 1.14], [.42, 1.14], [.50, .92]]);
      band(bands, [[-.36, 1.09], [-.29, 1.20], [.29, 1.20], [.36, 1.09]]);
      band(piping, [[-.44, 1.08], [-.40, 1.22], [-.31, 1.22], [-.28, 1.10]]);
    }

    let count = 0;
    function addCelLoc(radiusMm, guide, {
      cuff = 0, cuffLen = 13, rootScale = .72, buryMm = -2.6, oval = .90,
    } = {}) {
      const points = guide.map(V);
      const rootDir = points[0].clone().sub(center).normalize();
      points[0] = skull.skullPoint(atan2(rootDir.x, rootDir.z), asin(max(-1, min(1, rootDir.y))), buryMm * .001);
      const curve = new T.CatmullRomCurve3(points, false, 'centripetal');
      const len = curve.getLength();
      const segs = 26;
      const span = min(.06, .0014 * radiusMm / max(.04, len));
      const frames = sampleCurveFrames({
        getPoint: u => curve.getPointAt(u),
        getTangent: (u, v) => v.subVectors(
          curve.getPointAt(min(1, u + span)),
          curve.getPointAt(max(0, u - span)),
        ),
      }, segs);

      const idx = ++count;
      const phase = idx * 2.39996;
      const shade = .18 + .68 * ((idx * .61803398875) % 1);
      const turns = min(2.8, len * 12.5);
      const baseR = radiusMm * .001;
      const station = cuff ? Math.round(cuff * segs) : -1;

      let last, lastPt;
      for (const [j, frame] of frames.entries()) {
        const { u } = frame;
        const rootRamp = rootScale + (1 - rootScale) * ease(u / .16);
        const bodyTaper = 1 - .10 * ease((u - .45) / .40);
        const tipRound = 1 - .42 * (ease((u - .84) / .16) ** 1.35);
        const bead = 1 + .065 * sin(u * tau * (turns * 2.0) + phase);
        const bind = cuff ? 1 - ease(abs(j - station) / 2.2) : 0;
        const r = baseR * rootRamp * bodyTaper * tipRound * (1 - .08 * bind) * bead;
        const twistPhase = phase + tau * turns * u;
        const next = ring(hair, frame, r, r * oval, shade, twistPhase, true);
        if (last) join(hair, last, next);
        else cap(hair, next, frame.pt, true, shade, true);
        if (cuff && j === station) addCuff(frame, r * 1.02, r * oval * 1.02, cuffLen * .001);
        last = next;
        lastPt = frame.pt;
      }
      const tipEnd = lastPt.clone().addScaledVector(frames[segs].tangent, baseR * .42);
      cap(hair, last, tipEnd, false, shade, true);
    }

    function sweptLoc(r, pts, cfg = {}) {
      const p0 = pts[0];
      if (p0[0] <= -42) {
        const p1 = pts[1];
        const pop = [p0[0] - 8, p0[1] + 10, p0[2] * .88 + p1[2] * .12];
        addCelLoc(r, [p0, pop, ...pts.slice(1)], { rootScale: .76, buryMm: -3.2, ...cfg });
      } else {
        addCelLoc(r, pts, { rootScale: .74, buryMm: -2.6, ...cfg });
      }
    }

    const buzz = buildBuzz(ctx, { undercut: true, frontRecess: 10, crownCap: .34 }).buzz;
    for (const [r, pts, cfg] of [
      [10.4, [[-48,132,62],[-20,158,95],[14,154,109],[36,128,112],[34,102,107]], {}],
      [10.0, [[-56,131,52],[-38,162,84],[-6,174,102],[22,160,113],[28,124,113]], {}],
      [11.6, [[-54,134,48],[-18,176,89],[24,178,108],[54,152,113],[61,118,108],[55,90,101]], { cuff: .72, cuffLen: 14 }],
      [10.8, [[-60,136,38],[-18,186,80],[28,194,97],[64,168,102],[74,130,98],[68,94,88]], {}],
      [10.4, [[-28,158,56],[16,182,88],[58,166,94],[79,130,90],[75,84,80]], { cuff: .64, cuffLen: 11 }],
      [10.2, [[  8,164,62],[48,172,80],[77,142,78],[85,104,70],[80,74,60]], {}],
      [ 9.4, [[ 38,146,62],[72,142,64],[84,110,58],[80,78,52]], {}],
      [10.2, [[-64,135,32],[-42,172,62],[-8,194,84],[32,190,94],[64,162,92]], {}],
      [11.4, [[-66,136,24],[-26,194,62],[26,214,76],[70,196,84],[92,160,86],[94,122,82],[88,92,74]], {}],
      [11.2, [[-68,136,14],[-24,200,46],[30,222,56],[76,204,64],[100,168,66],[104,128,62],[96,84,54]], {}],
      [10.8, [[-36,168,20],[ 12,208,46],[58,200,56],[90,166,56],[98,128,50],[94,100,44]], {}],
      [11.6, [[-70,136, 4],[-22,204,24],[34,227,30],[82,212,38],[108,174,44],[110,132,38],[102,94,32]], {}],
      [10.6, [[-26,174, 4],[ 22,210,20],[68,198,26],[96,162,28],[104,122,24],[96,78,18]], {}],
      [11.4, [[-70,135,-8],[-20,204, 2],[36,226, 4],[84,210,10],[110,174,12],[112,134, 8],[104,106, 4]], {}],
      [10.6, [[-18,176,-14],[28,208,-4],[72,194,-2],[100,158,-2],[106,118,-6],[96,80,-10]], {}],
      [11.4, [[-68,132,-20],[-20,200,-20],[32,220,-24],[78,204,-20],[106,168,-18],[108,128,-20],[98,98,-24]], {}],
      [10.8, [[-64,129,-32],[-18,194,-38],[30,212,-42],[74,194,-38],[102,158,-36],[104,116,-36],[94,78,-38]], {}],
      [10.4, [[ 10,174,-28],[ 52,188,-24],[88,156,-22],[98,116,-20],[92,88,-22]], {}],
      [10.0, [[ 28,162, 16],[ 64,174,24],[94,148,26],[100,114,22],[92,88,18]], {}],
      [10.0, [[ 26,162,-12],[ 64,172,-10],[94,144,-12],[100,108,-16],[94,76,-20]], {}],
      [11.0, [[-52,146, 14],[-12,208,38],[38,224,44],[80,202,50],[102,162,52],[100,114,46]], {}],
      [10.4, [[-70,132, -2],[-44,178,10],[-2,208,16],[42,206,20],[78,176,22]], {}],
      [11.2, [[-60,126,-42],[-16,186,-54],[28,198,-64],[68,182,-62],[94,148,-54],[96,110,-54],[90,82,-54]], {}],
      [11.2, [[-56,122,-50],[-10,176,-72],[34,176,-84],[68,148,-78],[80,112,-72],[76,76,-68]], { cuff: .56, cuffLen: 13 }],
      [10.6, [[ 12,162,-48],[52,168,-54],[84,142,-50],[92,102,-46],[86,74,-42]], {}],
      [10.8, [[-50,120,-58],[-8,162,-84],[30,156,-98],[56,126,-96],[56,84,-88]], {}],
      [10.6, [[-52,116,-54],[-16,144,-86],[16,138,-102],[36,108,-104],[34,76,-96]], {}],
      [10.2, [[-54,112,-48],[-28,128,-80],[-4,116,-100],[12,88,-102],[10,70,-94]], {}],
      [ 9.8, [[-54,108,-42],[-38,116,-74],[-20,98,-94],[-14,72,-92]], {}],
      [10.4, [[-66,134, 18],[-44,176,42],[-10,202,62],[28,204,74],[58,176,82]], {}],
      [10.4, [[-68,131,-14],[-42,176,-16],[ 2,202,-20],[46,196,-22],[80,166,-22]], {}],
      [10.4, [[-62,126,-34],[-38,168,-44],[ 0,188,-52],[42,180,-52],[74,152,-50]], {}],
    ]) sweptLoc(r, pts, cfg);

    const part = (col, materialIndex, radialBlend) => ({
      name: 'hair_ekko_' + materialIndex, materialIndex,
      ...finalizePart(col, { center, radialBlend }),
    });
    return [
      ...buzz,
      part(hair, 7, .55),
      part(bands, 2, .14),
      part(edging, 4, .14),
      part(piping, 5, .14),
    ];
  }

  return { dreads: buildSweptDreads(), ekko: buildEkkoStyle() };
}
