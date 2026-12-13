// node tools/wardrobe/build-hair.mjs --v5 [output.glb] | --only=cuts|tied|locs|curls [output.glb]
// Legacy v4 reproduction: node tools/wardrobe/build-hair.mjs [hair-v3r5.glb] [body.glb] [output.glb]
import fs from 'node:fs';
import { buildV5 } from './hair-v5.mjs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

const only = process.argv[2]?.match(/^--only=(.+)$/)?.[1];
const v5 = process.argv[2] === '--v5' || !!only;
const [
  baseHairPath = 'site/model/hair-v3r5.glb',
  bodyPath = 'site/model/wardrobe/body.glb',
  outputPath = 'site/model/hair-v4.glb',
] = v5 ? [undefined, undefined, process.argv[3] ?? (only ? 'out/hair/' + only + '.glb' : 'site/model/hair-v5.glb')] : process.argv.slice(2);

const vendor = name => pathToFileURL(path.resolve('site/vendor', name)).href;
const threeUrl = vendor('three.module.min.js');
registerHooks({
  resolve(spec, ctx, next) {
    return spec === 'three' ? { url: threeUrl, shortCircuit: true } : next(spec, ctx);
  },
});

const [T, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
  import(threeUrl),
  import(vendor('addons/GLTFLoader.js')),
  import(vendor('addons/meshopt_decoder.module.js')),
]);

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

function loadGlb(file) {
  return loader.parseAsync(new Uint8Array(fs.readFileSync(file)).buffer, '');
}

const [baseHairGltf, bodyGltf] = await Promise.all([v5 ? null : loadGlb(baseHairPath), loadGlb(bodyPath)]);
baseHairGltf?.scene.updateMatrixWorld(true);
bodyGltf.scene.updateMatrixWorld(true);

const ease = t => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/* ---------- Deterministic PRNG ---------- */
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ---------- Skull Surface Sampler (head-local space) ---------- */
const CRANIUM_CENTER = new T.Vector3(0, 0.102, 0.008);

function buildSkullSampler(gltf) {
  let headBone = null;
  const meshes = [];
  gltf.scene.traverse(o => {
    if (o.isBone && o.name === 'head') headBone = o;
    if (o.isSkinnedMesh) meshes.push(o);
  });
  assert.ok(headBone && meshes.length, 'Missing head bone or skinned meshes in body.glb');
  const hi = meshes[0].skeleton.bones.indexOf(headBone);
  const toHead = new T.Matrix4().multiplyMatrices(meshes[0].skeleton.boneInverses[hi], meshes[0].bindMatrix);

  const NAZ = 56, NEL = 32;
  const grid = Float32Array.from({ length: NAZ * NEL }, () => 0);
  const v = new T.Vector3();
  const dir = new T.Vector3();

  for (const m of meshes) {
    const P = m.geometry.attributes.position;
    const J = m.geometry.attributes.skinIndex;
    const W = m.geometry.attributes.skinWeight;
    for (let i = 0; i < P.count; i++) {
      let hw = 0;
      for (let k = 0; k < 4; k++) if (J.getComponent(i, k) === hi) hw += W.getComponent(i, k);
      if (hw < 0.35) continue;
      v.fromBufferAttribute(P, i).applyMatrix4(toHead);
      if (v.y < 0.005) continue;
      if (Math.abs(v.x) > 0.083 && v.y < 0.095 && v.z > -0.042 && v.z < 0.032) continue;
      dir.copy(v).sub(CRANIUM_CENTER);
      const r = dir.length();
      if (r < 0.03 || r > 0.14) continue;
      const el = Math.asin(Math.max(-1, Math.min(1, dir.y / r)));
      if (el < -0.78) continue;
      const az = Math.atan2(dir.x, dir.z);
      const ia = Math.min(NAZ - 1, Math.max(0, Math.floor(((az + Math.PI) / (2 * Math.PI)) * NAZ)));
      const ie = Math.min(NEL - 1, Math.max(0, Math.floor(((el + 0.78) / (Math.PI * 0.5 + 0.78)) * NEL)));
      const idx = ie * NAZ + ia;
      if (r > grid[idx]) grid[idx] = r;
    }
  }

  for (let pass = 0; pass < 8; pass++) {
    const next = grid.slice();
    for (let ie = 0; ie < NEL; ie++) {
      for (let ia = 0; ia < NAZ; ia++) {
        const idx = ie * NAZ + ia;
        if (grid[idx] > 0) continue;
        let sum = 0, cnt = 0;
        for (const [de, da] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const je = Math.max(0, Math.min(NEL - 1, ie + de));
          const ja = (ia + da + NAZ) % NAZ;
          const val = grid[je * NAZ + ja];
          if (val > 0) { sum += val; cnt++; }
        }
        if (cnt) next[idx] = sum / cnt;
      }
    }
    grid.set(next);
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] <= 0) grid[i] = 0.092;

  for (let pass = 0; pass < 2; pass++) {
    const next = grid.slice();
    for (let ie = 1; ie < NEL - 1; ie++) {
      for (let ia = 0; ia < NAZ; ia++) {
        const c = grid[ie * NAZ + ia];
        const l = grid[ie * NAZ + ((ia - 1 + NAZ) % NAZ)];
        const r = grid[ie * NAZ + ((ia + 1) % NAZ)];
        const d = grid[(ie - 1) * NAZ + ia];
        const u = grid[(ie + 1) * NAZ + ia];
        next[ie * NAZ + ia] = c * 0.52 + (l + r + d + u) * 0.12;
      }
    }
    grid.set(next);
  }

  function skullR(az, el) {
    const aNorm = (((az + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const fa = (aNorm / (2 * Math.PI)) * NAZ;
    const fe = Math.max(0, Math.min(NEL - 1.001, ((el + 0.78) / (Math.PI * 0.5 + 0.78)) * (NEL - 1)));
    const ia0 = Math.floor(fa) % NAZ, ia1 = (ia0 + 1) % NAZ, ta = fa - Math.floor(fa);
    const ie0 = Math.floor(fe), ie1 = Math.min(NEL - 1, ie0 + 1), te = fe - ie0;
    const r00 = grid[ie0 * NAZ + ia0], r10 = grid[ie0 * NAZ + ia1];
    const r01 = grid[ie1 * NAZ + ia0], r11 = grid[ie1 * NAZ + ia1];
    return (r00 * (1 - ta) + r10 * ta) * (1 - te) + (r01 * (1 - ta) + r11 * ta) * te;
  }

  function unitFromAzEl(az, el) {
    const ce = Math.cos(el);
    return new T.Vector3(Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce);
  }

  function skullPoint(az, el, offset = 0) {
    const r = skullR(az, el) + offset;
    return CRANIUM_CENTER.clone().addScaledVector(unitFromAzEl(az, el), r);
  }

  function elForTargetY(az, targetY, offset = 0.004) {
    let el = Math.asin(Math.max(-0.92, Math.min(0.92, (targetY - CRANIUM_CENTER.y) / 0.095)));
    for (let k = 0; k < 4; k++) {
      const r = skullR(az, el) + offset;
      el = Math.asin(Math.max(-0.92, Math.min(0.92, (targetY - CRANIUM_CENTER.y) / r)));
    }
    return el;
  }

  function clampClear(p, minClear = 0.0025, protectEyes = true) {
    const d = p.clone().sub(CRANIUM_CENTER);
    const len = d.length();
    if (len > 1e-6) {
      const el = Math.asin(Math.max(-1, Math.min(1, d.y / len)));
      const az = Math.atan2(d.x, d.z);
      if (el > -0.70) {
        const minR = skullR(az, el) + minClear;
        if (len < minR) p.copy(CRANIUM_CENTER).addScaledVector(d.normalize(), minR);
      }
    }
    if (p.y < 0.024 && p.z < 0.045) {
      const nx = p.x, nz = p.z - 0.002;
      const nr = Math.hypot(nx, nz);
      const minNeckR = 0.068;
      if (nr < minNeckR && nr > 1e-5) {
        p.x = (nx / nr) * minNeckR;
        p.z = 0.002 + (nz / nr) * minNeckR;
      }
    }
    if (Math.abs(p.x) > 0.078 && Math.abs(p.x) < 0.101 && p.y > 0.036 && p.y < 0.090 && p.z > -0.042 && p.z < 0.032) {
      p.x = Math.sign(p.x || 1) * 0.098;
    }
    if (protectEyes && Math.abs(p.x) < 0.052 && p.y > 0.048 && p.y < 0.092 && p.z > 0.082) {
      p.z = Math.min(p.z, 0.082);
      p.y = 0.092 + (p.y - 0.048) * 0.25;
    }
    return p;
  }

  return { skullR, unitFromAzEl, skullPoint, elForTargetY, clampClear };
}

const skull = buildSkullSampler(bodyGltf);

function piecewiseLinear(t, stops) {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [x1, y1] = stops[i];
    if (t <= x1) {
      const [x0, y0] = stops[i - 1];
      return y0 + (y1 - y0) * ease((t - x0) / (x1 - x0));
    }
  }
  return stops[stops.length - 1][1];
}

function anatomicalHairlineEl(az, {
  frontY = 0.141,
  templeY = 0.114,
  sideburnY = 0.063,
  earArchY = 0.082,
  behindEarY = 0.038,
  napeY = 0.022,
  offset = 0.0025,
} = {}) {
  const ad = Math.abs(az);
  const targetY = piecewiseLinear(ad, [
    [0.00, frontY],
    [0.52, frontY * 0.65 + templeY * 0.35],
    [0.96, templeY],
    [1.28, sideburnY],
    [1.64, earArchY],
    [2.12, behindEarY],
    [2.65, napeY + 0.003],
    [Math.PI, napeY],
  ]);
  return skull.elForTargetY(az, targetY, offset);
}

/* ---------- Sculpting Primitives ---------- */
function buildPartCollector() {
  const pos = [];
  const idx = [];
  return {
    pos,
    idx,
    addVertex(x, y, z) {
      const id = pos.length / 3;
      pos.push(x, y, z);
      return id;
    },
    addTri(a, b, c) {
      if (a === b || b === c || c === a) return;
      idx.push(a, b, c);
    },
    addQuad(a, b, c, d) {
      this.addTri(a, b, c);
      this.addTri(a, c, d);
    },
  };
}

/**
 * Tight inner scalp liner sitting strictly below the sculpted lock shell so locks
 * NEVER graze/intersect the under-cap surface (eliminates dotted Z-seam ticks!).
 */
function addScalpCap(col, {
  naz = 56,
  nel = 20,
  hairlineEl,
  comb = 0,
  offsetFn,
  tuckDepth = 0.0035,
}) {
  const outer = [], inner = [];
  const topR = skull.skullR(0, Math.PI / 2) + offsetFn(0, Math.PI / 2, 1);
  const topOut = col.addVertex(CRANIUM_CENTER.x, CRANIUM_CENTER.y + topR, CRANIUM_CENTER.z);
  const topIn = col.addVertex(CRANIUM_CENTER.x, CRANIUM_CENTER.y + topR - tuckDepth, CRANIUM_CENTER.z);

  for (let r = 0; r < nel; r++) {
    const frac = r / (nel - 1);
    const ringOut = [], ringIn = [];
    for (let a = 0; a < naz; a++) {
      const az = -Math.PI + (a / naz) * (Math.PI * 2);
      const el0 = hairlineEl(az);
      const el = el0 + (Math.PI * 0.488 - el0) * frac;
      const off = offsetFn(az, el, frac);
      const po = skull.skullPoint(az, el, off);
      const pi = skull.skullPoint(az, el, Math.min(0.0004, off - tuckDepth));
      ringOut.push(col.addVertex(po.x, po.y, po.z));
      if (v5) {
        // Comb the underlayer, too. Mirror the cross coordinate at the back
        // seam, so no stroke jumps across the parting line.
        const grain = col.groom ??= [];
        const drift = .28*frac + .080*Math.sin(az*3 + frac*5) + comb*frac*Math.sin(az);
        const phase = Math.acos(Math.cos(az + drift))/Math.PI;
        grain[ringOut.at(-1)] = [phase, .93 - .84*frac, .5, 1];
      }
      ringIn.push(col.addVertex(pi.x, pi.y, pi.z));
    }
    outer.push(ringOut);
    inner.push(ringIn);
  }

  for (let r = 0; r < nel - 1; r++) {
    for (let a = 0; a < naz; a++) {
      const an = (a + 1) % naz;
      col.addQuad(outer[r][a], outer[r][an], outer[r + 1][an], outer[r + 1][a]);
      col.addQuad(inner[r][an], inner[r][a], inner[r + 1][a], inner[r + 1][an]);
    }
  }
  for (let a = 0; a < naz; a++) {
    const an = (a + 1) % naz;
    col.addTri(outer[nel - 1][a], outer[nel - 1][an], topOut);
    col.addTri(inner[nel - 1][an], inner[nel - 1][a], topIn);
    col.addQuad(inner[0][a], inner[0][an], outer[0][an], outer[0][a]);
  }
}

/**
 * 8-point sculpted anime lock floating smoothly above the under-cap (clean silhouette & highlight).
 */
function addSculptedLock(col, ctrlPts, {
  segs = 13,
  width = 0.019,
  thick = 0.0082,
  taperPower = 0.72,
  rootFraction = 0.90,
  crest = 0.0,
  twistDeg = 0,
  minClear = 0.0030,
  protectEyes = true,
  backBias = 0.48,
} = {}) {
  const curve = new T.CatmullRomCurve3(ctrlPts, false, 'catmullrom', 0.45);
  const rings = [];
  const profile = [
    [0, 1.0],
    [0.48, 0.76],
    [0.92, 0.24],
    [0.95, -0.14],
    [0, -backBias],
    [-0.95, -0.14],
    [-0.92, 0.24],
    [-0.48, 0.76],
  ];

  const tangent = new T.Vector3();
  const prevOut = new T.Vector3();
  for (let s = 0; s < segs; s++) {
    const u = s / segs;
    const pt = curve.getPoint(u);
    curve.getTangent(u, tangent).normalize();
    const radial = pt.clone().sub(CRANIUM_CENTER);
    if (radial.lengthSq() < 1e-8) radial.set(0, 1, 0);
    radial.normalize();
    const out = radial.clone().addScaledVector(tangent, -radial.dot(tangent));
    if (out.lengthSq() < 1e-6) {
      out.copy(prevOut.lengthSq() ? prevOut : new T.Vector3(0, 1, 0));
      out.addScaledVector(tangent, -out.dot(tangent));
    }
    out.normalize();
    if (s > 0 && out.dot(prevOut) < 0) out.negate();
    prevOut.copy(out);
    const side = new T.Vector3().crossVectors(out, tangent).normalize();

    if (twistDeg) {
      const ang = (twistDeg * Math.PI / 180) * u;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const ns = side.clone().multiplyScalar(ca).addScaledVector(out, sa);
      const no = out.clone().multiplyScalar(ca).addScaledVector(side, -sa);
      side.copy(ns); out.copy(no);
    }

    const taper = Math.pow(1 - u, taperPower);
    const bulge = Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.85);
    const w = width * (rootFraction + (1 - rootFraction) * bulge) * taper;
    const t = thick * (0.88 + 0.30 * bulge) * taper;
    const cOffset = crest * Math.sin(u * Math.PI);

    const ring = [];
    for (const [sx, sy] of profile) {
      const vp = pt.clone()
        .addScaledVector(side, sx * w)
        .addScaledVector(out, sy * t + cOffset);
      if (minClear > 0) skull.clampClear(vp, minClear, protectEyes);
      ring.push(col.addVertex(vp.x, vp.y, vp.z));
    }
    rings.push(ring);
  }

  const p0 = curve.getPoint(0);
  if (minClear > 0) skull.clampClear(p0, minClear * 0.5, protectEyes);
  const rootCenter = col.addVertex(p0.x, p0.y, p0.z);
  const K = profile.length;
  for (let k = 0; k < K; k++) col.addTri(rings[0][(k + 1) % K], rings[0][k], rootCenter);

  for (let s = 0; s < segs - 1; s++) {
    for (let k = 0; k < K; k++) {
      const kn = (k + 1) % K;
      col.addQuad(rings[s][k], rings[s][kn], rings[s + 1][kn], rings[s + 1][k]);
    }
  }

  const tipPt = curve.getPoint(1);
  if (minClear > 0) skull.clampClear(tipPt, minClear, protectEyes);
  const tipIdx = col.addVertex(tipPt.x, tipPt.y, tipPt.z);
  const last = rings[segs - 1];
  for (let k = 0; k < K; k++) col.addTri(last[k], last[(k + 1) % K], tipIdx);
}

/**
 * Parallel-transport frames along a Catmull-Rom curve so curved crown-crossing dreads
 * maintain smooth continuous twist orientation without gimbal flips.
 */
function sampleCurveFrames(curve, segs) {
  const frames = [];
  const tangent = new T.Vector3();
  const prevOut = new T.Vector3();
  for (let s = 0; s <= segs; s++) {
    const u = s / segs;
    const pt = curve.getPoint(u);
    curve.getTangent(u, tangent).normalize();
    const out = new T.Vector3();
    if (s === 0) {
      const radial = pt.clone().sub(CRANIUM_CENTER);
      if (radial.lengthSq() < 1e-8) radial.set(0, 1, 0);
      radial.normalize();
      out.copy(radial).addScaledVector(tangent, -radial.dot(tangent));
      if (out.lengthSq() < 1e-6) {
        const up = Math.abs(tangent.y) < 0.85 ? new T.Vector3(0, 1, 0) : new T.Vector3(0, 0, 1);
        out.crossVectors(up, tangent);
      }
    } else {
      out.copy(prevOut).addScaledVector(tangent, -prevOut.dot(tangent));
      if (out.lengthSq() < 1e-6) out.copy(prevOut);
    }
    out.normalize();
    if (s > 0 && out.dot(prevOut) < 0) out.negate();
    prevOut.copy(out);
    const side = new T.Vector3().crossVectors(out, tangent).normalize();
    frames.push({ u, pt, tangent: tangent.clone(), out, side });
  }
  return frames;
}

/**
 * Watertight plump two-strand interlocking braided twist (for radial dreads).
 */
function addTwoStrandTwistLoc(col, ctrlPts, {
  segs = 17,
  subR = 0.0050,
  helixSep = subR * 0.62,
  twistTurns = 3.0,
  phase = 0,
  minClear = 0.0028,
} = {}) {
  const curve = new T.CatmullRomCurve3(ctrlPts, false, 'catmullrom', 0.45);
  const frames = sampleCurveFrames(curve, segs);
  const K = 7;

  for (let strand = 0; strand < 2; strand++) {
    const rings = [];
    const strandPhase = phase + strand * Math.PI;
    const centerAt = f => {
      const sepK = f.u < 0.14
        ? 0.35 + 0.65 * ease(f.u / 0.14)
        : f.u > 0.86
          ? 1.0 - 0.72 * ease((f.u - 0.86) / 0.14)
          : 1.0;
      const ang = twistTurns * Math.PI * 2 * f.u + strandPhase;
      const sep = helixSep * sepK;
      return f.pt.clone()
        .addScaledVector(f.side, Math.cos(ang) * sep)
        .addScaledVector(f.out, Math.sin(ang) * sep);
    };

    for (let s = 0; s < segs; s++) {
      const f = frames[s];
      const u = f.u;
      const cPt = centerAt(f);
      const rScale = u < 0.10
        ? 0.82 + 0.18 * ease(u / 0.10)
        : u > 0.88
          ? 1.0 - 0.42 * ease((u - 0.88) / 0.12)
          : 1.0 + 0.05 * Math.sin(u * 26 + strandPhase);
      const r = subR * rScale;

      const ring = [];
      for (let k = 0; k < K; k++) {
        const th = (k / K) * Math.PI * 2;
        const vp = cPt.clone()
          .addScaledVector(f.side, Math.cos(th) * r)
          .addScaledVector(f.out, Math.sin(th) * r);
        if (minClear > 0) skull.clampClear(vp, minClear, true);
        ring.push(col.addVertex(vp.x, vp.y, vp.z));
      }
      rings.push(ring);
    }

    const r0 = centerAt(frames[0]);
    if (minClear > 0) skull.clampClear(r0, minClear, true);
    const rootIdx = col.addVertex(r0.x, r0.y, r0.z);
    for (let k = 0; k < K; k++) col.addTri(rings[0][(k + 1) % K], rings[0][k], rootIdx);

    for (let s = 0; s < rings.length - 1; s++) {
      for (let k = 0; k < K; k++) {
        const kn = (k + 1) % K;
        col.addQuad(rings[s][k], rings[s][kn], rings[s + 1][kn], rings[s + 1][k]);
      }
    }

    const tipPt = centerAt(frames[segs]);
    if (minClear > 0) skull.clampClear(tipPt, minClear, true);
    const tipIdx = col.addVertex(tipPt.x, tipPt.y, tipPt.z);
    const last = rings[rings.length - 1];
    for (let k = 0; k < K; k++) col.addTri(last[k], last[(k + 1) % K], tipIdx);
  }
}

/**
 * Thick chunky organic wrapped rope dread with optional frayed brush tufts (for Arcane Ekko).
 */
function addChunkyEkkoLoc(col, ctrlPts, {
  segs = 20,
  radius = 0.0124,
  twistTurns = 2.4,
  phase = 0,
  frayTips = false,
  minClear = 0.0028,
} = {}) {
  const curve = new T.CatmullRomCurve3(ctrlPts, false, 'catmullrom', 0.45);
  const frames = sampleCurveFrames(curve, segs);
  const rings = [];
  const K = 11;

  for (let s = 0; s < segs; s++) {
    const f = frames[s];
    const u = f.u;
    const tipDome = u > 0.87 ? (1.0 - 0.52 * ease((u - 0.87) / 0.13)) : 1.0;
    const rootTaper = u < 0.12 ? (0.78 + 0.22 * ease(u / 0.12)) : 1.0;
    const knotWave = 1.0 + 0.065 * Math.sin(u * 20 + phase) + 0.045 * Math.cos(u * 32 - phase * 0.8);
    const rBase = radius * rootTaper * knotWave * tipDome;
    const twist = twistTurns * Math.PI * 2 * u + phase;

    const ring = [];
    for (let k = 0; k < K; k++) {
      const th = (k / K) * Math.PI * 2;
      const ridge = 0.90 + 0.12 * Math.cos(2 * th - twist) + 0.06 * Math.cos(3 * th + twist * 0.6);
      const r = rBase * ridge;
      const vp = f.pt.clone()
        .addScaledVector(f.side, Math.cos(th) * r)
        .addScaledVector(f.out, Math.sin(th) * r);
      if (minClear > 0) skull.clampClear(vp, minClear, true);
      ring.push(col.addVertex(vp.x, vp.y, vp.z));
    }
    rings.push(ring);
  }

  const p0 = frames[0].pt.clone();
  if (minClear > 0) skull.clampClear(p0, minClear, true);
  const rootIdx = col.addVertex(p0.x, p0.y, p0.z);
  for (let k = 0; k < K; k++) col.addTri(rings[0][(k + 1) % K], rings[0][k], rootIdx);

  for (let s = 0; s < rings.length - 1; s++) {
    for (let k = 0; k < K; k++) {
      const kn = (k + 1) % K;
      col.addQuad(rings[s][k], rings[s][kn], rings[s + 1][kn], rings[s + 1][k]);
    }
  }

  const tipPt = frames[segs].pt.clone();
  if (minClear > 0) skull.clampClear(tipPt, minClear, true);
  const tipIdx = col.addVertex(tipPt.x, tipPt.y, tipPt.z);
  const last = rings[rings.length - 1];
  for (let k = 0; k < K; k++) col.addTri(last[k], last[(k + 1) % K], tipIdx);

  if (frayTips) {
    const fBase = frames[Math.max(0, Math.floor(segs * 0.88))];
    const fEnd = frames[segs];
    for (let j = 0; j < 2; j++) {
      const ang = phase * 1.3 + j * 2.8;
      const spread = fBase.side.clone().multiplyScalar(Math.cos(ang))
        .addScaledVector(fBase.out, Math.sin(ang));
      const t0 = fBase.pt.clone();
      const t1 = fBase.pt.clone().lerp(fEnd.pt, 0.6).addScaledVector(spread, radius * 0.34);
      const t2 = fEnd.pt.clone()
        .addScaledVector(fEnd.tangent, 0.011 + 0.004 * j)
        .addScaledVector(spread, radius * 0.68);
      [t1, t2].forEach(p => { if (minClear > 0) skull.clampClear(p, minClear, true); });
      const tuftPts = [t0, t1, t2];
      const tCurve = new T.CatmullRomCurve3(tuftPts, false, 'catmullrom', 0.4);
      const tFrames = sampleCurveFrames(tCurve, 6);
      const TK = 7, tRings = [];
      const tr0 = radius * 0.36;
      for (let s = 0; s < 6; s++) {
        const tf = tFrames[s];
        const tr = tr0 * (1.0 - 0.52 * ease(tf.u));
        const r = [];
        for (let k = 0; k < TK; k++) {
          const th = (k / TK) * Math.PI * 2;
          const vp = tf.pt.clone().addScaledVector(tf.side, Math.cos(th) * tr).addScaledVector(tf.out, Math.sin(th) * tr);
          if (minClear > 0) skull.clampClear(vp, minClear, true);
          r.push(col.addVertex(vp.x, vp.y, vp.z));
        }
        tRings.push(r);
      }
      const r0i = col.addVertex(t0.x, t0.y, t0.z);
      const tEndPt = tFrames[6].pt.clone();
      if (minClear > 0) skull.clampClear(tEndPt, minClear, true);
      const r1i = col.addVertex(tEndPt.x, tEndPt.y, tEndPt.z);
      for (let k = 0; k < TK; k++) {
        const kn = (k + 1) % TK;
        col.addTri(tRings[0][kn], tRings[0][k], r0i);
        col.addTri(tRings[5][k], tRings[5][kn], r1i);
      }
      for (let s = 0; s < 5; s++) {
        for (let k = 0; k < TK; k++) {
          const kn = (k + 1) % TK;
          col.addQuad(tRings[s][k], tRings[s][kn], tRings[s + 1][kn], tRings[s + 1][k]);
        }
      }
    }
  }

  return { curve, frames, radius };
}

/**
 * Chunky beveled leather/metal cuff sleeve seated snugly around an Ekko dreadlock.
 */
function addLocCuff(cuffCol, locMeta, uCenter, {
  len = 0.022,
  rScale = 1.24,
  segU = 14,
  segL = 5,
} = {}) {
  const { curve, frames, radius } = locMeta;
  const approxLen = Math.max(0.06, curve.getLength());
  const halfDu = (len * 0.5) / approxLen;
  const uMin = Math.max(0.08, uCenter - halfDu);
  const uMax = Math.min(0.92, uCenter + halfDu);
  const profile = [0.93, 1.01, 1.04, 1.04, 1.01, 0.93];
  const rings = [];

  for (let i = 0; i <= segL; i++) {
    const f = i / segL;
    const u = uMin + (uMax - uMin) * f;
    const pt = curve.getPoint(u);
    const fIdx = Math.min(frames.length - 2, Math.max(0, Math.floor(u * (frames.length - 1))));
    const tf = u * (frames.length - 1) - fIdx;
    const out = frames[fIdx].out.clone().lerp(frames[fIdx + 1].out, tf).normalize();
    const tangent = curve.getTangent(u).normalize();
    const side = new T.Vector3().crossVectors(out, tangent).normalize();
    const r = radius * rScale * profile[Math.min(profile.length - 1, i)];
    const ring = [];
    for (let k = 0; k < segU; k++) {
      const th = (k / segU) * Math.PI * 2;
      const vp = pt.clone()
        .addScaledVector(side, Math.cos(th) * r)
        .addScaledVector(out, Math.sin(th) * r);
      ring.push(cuffCol.addVertex(vp.x, vp.y, vp.z));
    }
    rings.push(ring);
  }

  const pStart = curve.getPoint(uMin);
  const pEnd = curve.getPoint(uMax);
  const c0 = cuffCol.addVertex(pStart.x, pStart.y, pStart.z);
  const c1 = cuffCol.addVertex(pEnd.x, pEnd.y, pEnd.z);
  for (let k = 0; k < segU; k++) {
    const kn = (k + 1) % segU;
    cuffCol.addTri(rings[0][kn], rings[0][k], c0);
    cuffCol.addTri(rings[segL][k], rings[segL][kn], c1);
  }
  for (let i = 0; i < segL; i++) {
    for (let k = 0; k < segU; k++) {
      const kn = (k + 1) % segU;
      cuffCol.addQuad(rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]);
    }
  }
}

function addEllipsoid(col, center, rx, ry, rz, segU = 22, segV = 14) {
  const rows = [];
  const top = col.addVertex(center.x, center.y + ry, center.z);
  const bot = col.addVertex(center.x, center.y - ry, center.z);
  for (let v = 1; v < segV; v++) {
    const phi = (v / segV) * Math.PI;
    const sp = Math.sin(phi), cp = Math.cos(phi);
    const row = [];
    for (let u = 0; u < segU; u++) {
      const th = (u / segU) * Math.PI * 2;
      row.push(col.addVertex(
        center.x + rx * sp * Math.sin(th),
        center.y + ry * cp,
        center.z + rz * sp * Math.cos(th),
      ));
    }
    rows.push(row);
  }
  for (let u = 0; u < segU; u++) {
    const un = (u + 1) % segU;
    col.addTri(top, rows[0][u], rows[0][un]);
    col.addTri(bot, rows[rows.length - 1][un], rows[rows.length - 1][u]);
  }
  for (let r = 0; r < rows.length - 1; r++) {
    for (let u = 0; u < segU; u++) {
      const un = (u + 1) % segU;
      col.addQuad(rows[r][u], rows[r + 1][u], rows[r + 1][un], rows[r][un]);
    }
  }
}

function strandPath(pointsSpec, { minClear = 0.0028, protectEyes = true } = {}) {
  return pointsSpec.map(([az, el, off]) => {
    const p = skull.skullPoint(az, el, off);
    if (minClear > 0) skull.clampClear(p, minClear, protectEyes);
    return p;
  });
}

/**
 * Flush close-hugging sideburns in front of ears (zero outward flare!).
 */
function addSideburns(col, { tipY = 0.056, zFront = 0.044, width = 0.0082, thick = 0.0034 } = {}) {
  for (const side of [-1, 1]) {
    const azBase = side * 1.14;
    const p0 = skull.skullPoint(azBase, skull.elForTargetY(azBase, 0.110), 0.0020);
    const p1 = skull.skullPoint(azBase + side * 0.02, skull.elForTargetY(azBase, 0.082), 0.0034);
    const p2 = new T.Vector3(side * 0.068, tipY, zFront);
    p1.z = Math.max(p1.z, zFront - 0.002);
    skull.clampClear(p1, 0.0020, true);
    skull.clampClear(p2, 0.0020, true);
    addSculptedLock(col, [p0, p1, p2], {
      segs: 8, width, thick, taperPower: 0.85, rootFraction: 0.90, backBias: 0.35, minClear: 0.0020,
    });
  }
}

function finalizePart(col, { center = CRANIUM_CENTER, radialBlend = 0.42 } = {}) {
  const n = col.pos.length / 3;
  const pos = Float32Array.from(col.pos);
  const idxArr = n > 65535 ? Uint32Array.from(col.idx) : Uint16Array.from(col.idx);

  const groups = new Map();
  const rep = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos[i * 3] * 1e5)},${Math.round(pos[i * 3 + 1] * 1e5)},${Math.round(pos[i * 3 + 2] * 1e5)}`;
    let g = groups.get(key);
    if (g === undefined) { g = groups.size; groups.set(key, g); }
    rep[i] = g;
  }

  const acc = new Float32Array(groups.size * 3);
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), e1 = new T.Vector3(), e2 = new T.Vector3(), fn = new T.Vector3();
  for (let t = 0; t < idxArr.length; t += 3) {
    const i0 = idxArr[t], i1 = idxArr[t + 1], i2 = idxArr[t + 2];
    a.fromArray(pos, i0 * 3); b.fromArray(pos, i1 * 3); c.fromArray(pos, i2 * 3);
    fn.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
    for (const iv of [i0, i1, i2]) {
      const g = rep[iv] * 3;
      acc[g] += fn.x; acc[g + 1] += fn.y; acc[g + 2] += fn.z;
    }
  }

  const nrm = new Float32Array(n * 3);
  const oln = new Float32Array(n * 3);
  const rad = new T.Vector3();
  for (let i = 0; i < n; i++) {
    const g = rep[i] * 3;
    fn.set(acc[g], acc[g + 1], acc[g + 2]);
    if (fn.lengthSq() < 1e-12) fn.set(0, 1, 0);
    fn.normalize();
    nrm[i * 3] = fn.x; nrm[i * 3 + 1] = fn.y; nrm[i * 3 + 2] = fn.z;

    rad.set(pos[i * 3] - center.x, pos[i * 3 + 1] - center.y, pos[i * 3 + 2] - center.z);
    if (rad.lengthSq() < 1e-8) rad.copy(fn);
    else rad.normalize();
    fn.lerp(rad, radialBlend).normalize();
    oln[i * 3] = fn.x; oln[i * 3 + 1] = fn.y; oln[i * 3 + 2] = fn.z;
  }

  const part = { position: pos, normal: nrm, _oln: oln, indices: idxArr };
  if (v5) {
    part.groom = col.precise ? new Uint16Array(n * 4) : new Uint8Array(n * 4);
    const unit = col.precise ? 65535 : 255;
    col.groom?.forEach((values, i) => {
      for (let c=0; c<4; c++) {
        part.groom[4*i+c] = Math.round(unit * values[c]);
      }
    });
  }
  return part;
}

/* ---------- 1. Wolf Cut (wolf - 日系狼尾碎发) ---------- */
function buildWolf() {
  const rng = makeRng(104729);
  const col = buildPartCollector();

  const hairlineEl = az => anatomicalHairlineEl(az, {
    frontY: 0.138, templeY: 0.106, sideburnY: 0.058, earArchY: 0.072, behindEarY: 0.032, napeY: 0.020,
  });
  // Sculpted smooth rounded base shell (+5..9mm) matching hair_mid/spiky density so overlapping
  // wide anime locks flow seamlessly over the dome without dark inner-liner stripes!
  addScalpCap(col, {
    naz: 60,
    nel: 22,
    hairlineEl,
    offsetFn: (az, el, frac) => 0.0045 + 0.0055 * Math.sin(frac * Math.PI * 0.80) + 0.0018 * Math.exp(-((az / 0.9) ** 2)) * frac,
    tuckDepth: 0.0030,
  });
  addSideburns(col, { tipY: 0.052, zFront: 0.038, width: 0.0095 });

  // Asymmetric 3:7 feathered anime bangs tapering to crisp varied points above brows
  const bangAngles = [-0.88, -0.70, -0.50, -0.32, -0.14, 0.06, 0.26, 0.46, 0.66, 0.86];
  for (let i = 0; i < bangAngles.length; i++) {
    const azEnd = bangAngles[i];
    const sweep = azEnd >= -0.02 ? 0.14 : -0.15;
    const azRoot = azEnd * 0.36 + sweep * 0.24;
    const airyPart = Math.exp(-(((azEnd + 0.06) / 0.22) ** 2));
    const tipY = 0.098 + 0.028 * airyPart - 0.016 * Math.max(0, Math.abs(azEnd) - 0.5) + 0.010 * rng();
    const elTip = skull.elForTargetY(azEnd + sweep * 0.42, tipY, 0.012);
    const pts = strandPath([
      [azRoot, 1.24, 0.009],
      [azEnd * 0.78, 0.68, 0.016],
      [azEnd, 0.36, 0.015],
      [azEnd + sweep * 0.42, elTip, 0.010],
    ]);
    addSculptedLock(col, pts, {
      segs: 12,
      width: 0.0175 + 0.003 * (1 - Math.abs(azEnd) * 0.5),
      thick: 0.0072,
      taperPower: 0.74,
      rootFraction: 0.90,
      crest: 0.0022,
      backBias: 0.28,
    });
  }

  // Tousled lively crown & upper-back sculpted layers (wider overlapping anime tufts, height loft)
  for (let tier = 0; tier < 2; tier++) {
    const cnt = tier === 0 ? 10 : 12;
    const el0 = tier === 0 ? 1.42 : 0.92;
    const el1 = tier === 0 ? 0.58 : 0.14;
    for (let i = 0; i < cnt; i++) {
      const az = -Math.PI + ((i + 0.45 * tier) / cnt) * Math.PI * 2;
      if (tier === 1 && Math.abs(az) < 0.74) continue;
      const sway = (az >= 0 ? 1 : -1) * (0.07 + 0.05 * rng());
      const loft = (tier === 0 ? 0.023 : 0.017) + 0.005 * rng();
      const pts = strandPath([
        [az, el0, 0.009],
        [az + sway * 0.4, (el0 + el1) * 0.54, loft],
        [az + sway, el1, loft * 0.88],
        [az + sway * 1.18, el1 - 0.16, loft * 0.48],
      ]);
      addSculptedLock(col, pts, {
        segs: 12, width: 0.026, thick: 0.0085, taperPower: 0.68, rootFraction: 0.92, crest: 0.0028, backBias: 0.26,
      });
    }
  }

  // Soft cheek-framing temple locks curving forward past ears
  for (const side of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const az0 = side * (0.96 + k * 0.20);
      const pts = [
        skull.skullPoint(az0, 0.56, 0.009),
        skull.skullPoint(az0 * 0.96, 0.14, 0.015),
        new T.Vector3(side * (0.090 + k * 0.002), 0.054 - k * 0.010, 0.044 - k * 0.010),
        new T.Vector3(side * (0.075 - k * 0.002), 0.016 - k * 0.008, 0.054 - k * 0.012),
      ].map(p => skull.clampClear(p, 0.0030, true));
      addSculptedLock(col, pts, {
        segs: 12, width: 0.0145, thick: 0.0064, taperPower: 0.78, backBias: 0.28,
      });
    }
  }

  // Wide overlapping feathered V-cut mullet nape layers (gentle outward flick, zero comb needles)
  for (let tier = 0; tier < 2; tier++) {
    const cnt = tier === 0 ? 9 : 10;
    for (let i = 0; i < cnt; i++) {
      const s = (i / (cnt - 1)) * 2 - 1;
      const az = Math.PI - s * (tier === 0 ? 1.28 : 1.16);
      const centerBonus = 1 - Math.abs(s);
      const flare = 0.011 + 0.009 * centerBonus;
      const p0 = skull.skullPoint(az, tier === 0 ? 0.52 : 0.22, 0.009);
      const p1 = skull.skullPoint(az + s * 0.04, -0.10, 0.014);
      const dirXZ = new T.Vector2(Math.sin(az), Math.cos(az)).normalize();
      const tailY = (tier === 0 ? 0.002 : -0.028) + 0.026 * Math.abs(s) + (rng() - 0.5) * 0.006;
      const p2 = new T.Vector3(dirXZ.x * (0.074 + flare * 0.48), 0.024, dirXZ.y * (0.078 + flare * 0.62));
      const p3 = new T.Vector3(dirXZ.x * (0.080 + flare * 1.00), tailY, dirXZ.y * (0.084 + flare * 1.10));
      skull.clampClear(p2, 0.0032);
      skull.clampClear(p3, 0.0032);
      addSculptedLock(col, [p0, p1, p2, p3], {
        segs: 13,
        width: 0.027 + 0.005 * centerBonus,
        thick: 0.0080,
        taperPower: 0.72,
        rootFraction: 0.92,
        backBias: 0.28,
      });
    }
  }

  return [{ name: 'hair_wolf', materialIndex: 0, ...finalizePart(col, { radialBlend: 0.46 }) }];
}

/* ---------- 2. Sleek Tapered Pompadour / Undercut (slick - 微分背头) ---------- */
function buildSlick() {
  const col = buildPartCollector();

  // Smooth sculpted pompadour + tapered undercut crown base (continuous sleek flow, zero boxy cliff or pinstripes!)
  const hairlineEl = az => anatomicalHairlineEl(az, {
    frontY: 0.144, templeY: 0.118, sideburnY: 0.068, earArchY: 0.085, behindEarY: 0.042, napeY: 0.028,
  });
  addScalpCap(col, {
    naz: 64,
    nel: 24,
    hairlineEl,
    offsetFn: (az, el, frac) => {
      const fadeIn = ease((frac - 0.12) / 0.42);
      const frontWeight = Math.exp(-((az / 0.95) ** 2));
      const domeArch = Math.sin(frac * Math.PI * 0.85);
      // Tallest sleek quiff sweep over forehead, rolling smoothly backward along the crown
      const quiff = 0.016 * frontWeight * Math.sin(Math.pow(frac, 0.68) * Math.PI);
      const subtleFlow = 0.0014 * Math.cos((az - 0.15) * 6) * fadeIn * (1 - frac * 0.35);
      return 0.0030 + fadeIn * (0.0095 * domeArch + quiff) + subtleFlow;
    },
    tuckDepth: 0.0035,
  });
  addSideburns(col, { tipY: 0.060, zFront: 0.036, width: 0.0082, thick: 0.0032 });

  // Wide low-relief swept-back pompadour ribbon layers hugging top crest cleanly (breaks toon specular smoothly!)
  for (let i = 0; i < 9; i++) {
    const s = (i / 8) * 2 - 1;
    const az0 = s * 0.72;
    const cWeight = Math.exp(-((az0 / 0.75) ** 2));
    const lift = 0.015 + 0.014 * cWeight;
    const el0 = skull.elForTargetY(az0, 0.145 - 0.014 * Math.abs(az0), 0.004);
    const p0 = skull.skullPoint(az0, el0, 0.004);
    const p1 = skull.skullPoint(az0 * 0.88 + 0.08, 0.86, lift);
    const p2 = skull.skullPoint(az0 * 0.65 + 0.10, 1.38, lift * 0.82);
    const p3 = skull.skullPoint(Math.sign(az0 || 1) * (Math.PI - Math.abs(az0) * 0.45), 0.72, 0.0095);
    [p0, p1, p2, p3].forEach(pt => skull.clampClear(pt, 0.0028));
    addSculptedLock(col, [p0, p1, p2, p3], {
      segs: 14, width: 0.025, thick: 0.0056, taperPower: 0.62, rootFraction: 0.90, backBias: 0.22,
    });
  }

  // Graceful off-center 3:7 comma strand framing one side of forehead
  const commaPts = [
    new T.Vector3(0.020, 0.172, 0.088),
    new T.Vector3(0.048, 0.144, 0.108),
    new T.Vector3(0.056, 0.108, 0.098),
  ].map(p => skull.clampClear(p, 0.0032, true));
  addSculptedLock(col, commaPts, {
    segs: 11, width: 0.012, thick: 0.0058, taperPower: 0.80, rootFraction: 0.90, backBias: 0.35,
  });

  return [{ name: 'hair_slick', materialIndex: 0, ...finalizePart(col, { radialBlend: 0.42 }) }];
}

/* ---------- 3. Chunky Airy Curly Perm (curly - 蓬松微卷) ---------- */
function buildCurly() {
  const rng = makeRng(88421);
  const col = buildPartCollector();

  const hairlineEl = az => anatomicalHairlineEl(az, {
    frontY: 0.136, templeY: 0.106, sideburnY: 0.058, earArchY: 0.074, behindEarY: 0.032, napeY: 0.020,
  });
  addScalpCap(col, {
    naz: 56,
    nel: 18,
    hairlineEl,
    offsetFn: (az, el, frac) => 0.0020 + 0.0022 * Math.sin(frac * Math.PI * 0.7),
    tuckDepth: 0.0022,
  });
  addSideburns(col, { tipY: 0.054, zFront: 0.038, width: 0.0095, thick: 0.0048 });

  function addSCurl({ az0, el0, dAz, dEl, rLoft = 0.020, ampAz = 0.12, ampR = 0.007, width = 0.022, thick = 0.012, phase = 0 }) {
    const pts = [];
    for (let k = 0; k < 5; k++) {
      const u = k / 4;
      const az = az0 + dAz * u + ampAz * Math.sin(u * Math.PI * 2 + phase);
      const el = el0 + dEl * u;
      const off = 0.0045 + rLoft * Math.sin(Math.min(1, u * 0.92) * Math.PI * 0.84) + ampR * Math.sin(u * Math.PI * 1.6 + phase);
      const pt = skull.skullPoint(az, el, Math.max(0.0035, off));
      skull.clampClear(pt, 0.0028, true);
      pts.push(pt);
    }
    addSculptedLock(col, pts, {
      segs: 13,
      width,
      thick,
      taperPower: 0.60,
      rootFraction: 0.90,
      twistDeg: (phase % 2 > 1 ? 1 : -1) * 42,
      backBias: 0.52,
    });
  }

  for (let i = 0; i < 14; i++) {
    const az0 = -Math.PI + (i / 14) * Math.PI * 2;
    addSCurl({
      az0,
      el0: 1.38,
      dAz: 0.34,
      dEl: -0.78,
      rLoft: 0.024 + 0.005 * rng(),
      ampAz: 0.13,
      ampR: 0.006,
      width: 0.023,
      thick: 0.0125,
      phase: i * 1.3,
    });
  }

  for (let i = 0; i < 18; i++) {
    const az0 = -Math.PI + ((i + 0.4) / 18) * Math.PI * 2;
    if (Math.abs(az0) < 0.65) continue;
    addSCurl({
      az0,
      el0: 0.88 + 0.10 * rng(),
      dAz: (az0 > 0 ? 0.15 : -0.15),
      dEl: -0.70,
      rLoft: 0.021 + 0.005 * rng(),
      ampAz: 0.11,
      ampR: 0.0065,
      width: 0.0225,
      thick: 0.012,
      phase: i * 0.9 + 0.4,
    });
  }

  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const az0 = -0.82 + t * 1.64;
    const tipY = 0.104 + 0.020 * Math.sin(i * 1.8) * 0.5 + 0.010 * rng();
    const elTip = skull.elForTargetY(az0, tipY, 0.012);
    addSCurl({
      az0: az0 * 0.70,
      el0: 0.84,
      dAz: az0 * 0.30 + (i % 2 ? 0.10 : -0.10),
      dEl: elTip - 0.84,
      rLoft: 0.020 + 0.004 * rng(),
      ampAz: 0.08,
      ampR: 0.0055,
      width: 0.019,
      thick: 0.0105,
      phase: i * 1.15,
    });
  }

  for (let i = 0; i < 13; i++) {
    const s = (i / 12) * 2 - 1;
    const az0 = Math.PI - s * 1.38;
    addSCurl({
      az0,
      el0: 0.36,
      dAz: s * 0.08,
      dEl: -0.80 + 0.14 * Math.abs(s),
      rLoft: 0.018 + 0.004 * rng(),
      ampAz: 0.09,
      ampR: 0.0055,
      width: 0.022,
      thick: 0.0115,
      phase: i * 1.7,
    });
  }

  return [{ name: 'hair_curly', materialIndex: 0, ...finalizePart(col, { radialBlend: 0.48 }) }];
}

/* ---------- 4. Samurai Top-Knot Man Bun (bun - 潮流丸子头) ---------- */
function buildBun() {
  const rng = makeRng(51903);
  const hairCol = buildPartCollector();
  const bandCol = buildPartCollector();

  const bunBase = new T.Vector3(0, 0.194, -0.040);
  const bunCenter = new T.Vector3(0, 0.218, -0.052);

  // Recessed matte liner (+1.8mm) while pulled-back locks ride strictly outside (+4.5..7.5mm -> ZERO Z-seam ticks!)
  const hairlineEl = az => anatomicalHairlineEl(az, {
    frontY: 0.143, templeY: 0.118, sideburnY: 0.068, earArchY: 0.085, behindEarY: 0.040, napeY: 0.024,
  });
  addScalpCap(hairCol, {
    naz: 56,
    nel: 18,
    hairlineEl,
    offsetFn: (az, el, frac) => 0.0018 + 0.0012 * Math.sin(frac * Math.PI * 0.7),
    tuckDepth: 0.0022,
  });
  addSideburns(hairCol, { tipY: 0.060, zFront: 0.036, width: 0.0080, thick: 0.0034 });

  // 28 pulled-back combed locks riding cleanly OUTSIDE the recessed liner
  for (let i = 0; i < 28; i++) {
    const az = -Math.PI + (i / 28) * Math.PI * 2;
    const el0 = hairlineEl(az) + 0.02;
    const p0 = skull.skullPoint(az, el0, 0.0035);
    const p1 = skull.skullPoint(az * 0.92, el0 + (Math.PI * 0.46 - el0) * 0.45, 0.0072);
    const p2 = skull.skullPoint(az * 0.75, el0 + (Math.PI * 0.48 - el0) * 0.80, 0.0072);
    const p3 = bunBase.clone().add(new T.Vector3(Math.sin(az) * 0.015, 0.004, Math.cos(az) * 0.015));
    [p0, p1, p2].forEach(pt => skull.clampClear(pt, 0.0028));
    addSculptedLock(hairCol, [p0, p1, p2, p3], {
      segs: 12, width: 0.016, thick: 0.0052, taperPower: 0.42, rootFraction: 0.92, backBias: 0.35, minClear: 0.0025,
    });
  }

  for (const side of [-1, 1]) {
    const pts = [
      skull.skullPoint(side * 0.88, 0.34, 0.0045),
      new T.Vector3(side * 0.072, 0.106, 0.074),
      new T.Vector3(side * 0.076, 0.072, 0.056),
    ].map(p => skull.clampClear(p, 0.0028, true));
    addSculptedLock(hairCol, pts, { segs: 9, width: 0.0068, thick: 0.0038, taperPower: 0.84, backBias: 0.42 });
  }

  addEllipsoid(hairCol, bunCenter, 0.033, 0.027, 0.032, 22, 14);
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * Math.PI * 2;
    const a1 = a0 + 1.05;
    const a2 = a0 + 2.15;
    const rOut = 0.033 + 0.005 * rng();
    const wrap = [
      new T.Vector3(bunCenter.x + Math.sin(a0) * 0.020, bunBase.y + 0.005, bunCenter.z + Math.cos(a0) * 0.020),
      new T.Vector3(bunCenter.x + Math.sin(a1) * rOut, bunCenter.y + 0.006 * Math.sin(i * 1.7), bunCenter.z + Math.cos(a1) * rOut),
      new T.Vector3(bunCenter.x + Math.sin(a2) * 0.018, bunCenter.y + 0.026, bunCenter.z + Math.cos(a2) * 0.018),
    ];
    addSculptedLock(hairCol, wrap, {
      segs: 10, width: 0.013, thick: 0.0068, taperPower: 0.58, rootFraction: 0.90, backBias: 0.55, minClear: 0, protectEyes: false,
    });
  }

  for (const [dx, dy, dz, w] of [
    [0.000, 0.032, -0.068, 0.014],
    [0.024, 0.022, -0.064, 0.012],
    [-0.024, 0.020, -0.064, 0.012],
    [0.032, 0.002, -0.060, 0.011],
    [-0.032, 0.004, -0.060, 0.011],
    [0.012, -0.014, -0.062, 0.012],
    [-0.014, -0.012, -0.062, 0.012],
  ]) {
    const p0 = bunCenter.clone();
    const p1 = bunCenter.clone().add(new T.Vector3(dx * 0.55, dy * 0.65 + 0.008, dz * 0.55));
    const p2 = bunCenter.clone().add(new T.Vector3(dx, dy - 0.012, dz));
    skull.clampClear(p2, 0.003, true);
    addSculptedLock(hairCol, [p0, p1, p2], {
      segs: 10, width: w, thick: 0.0068, taperPower: 0.78, rootFraction: 0.90, minClear: 0, protectEyes: false,
    });
  }

  const tieNormal = bunCenter.clone().sub(bunBase).normalize();
  const tieQuat = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), tieNormal);
  const tieCenter = bunBase.clone().lerp(bunCenter, 0.22);
  const segU = 28, segV = 12, R = 0.024, rTube = 0.0068;
  const rings = [];
  const pTmp = new T.Vector3();
  for (let u = 0; u < segU; u++) {
    const th = (u / segU) * Math.PI * 2;
    const ring = [];
    for (let v = 0; v < segV; v++) {
      const ph = (v / segV) * Math.PI * 2;
      const rad = R + rTube * Math.cos(ph);
      pTmp.set(rad * Math.sin(th), rTube * Math.sin(ph), rad * Math.cos(th)).applyQuaternion(tieQuat).add(tieCenter);
      ring.push(bandCol.addVertex(pTmp.x, pTmp.y, pTmp.z));
    }
    rings.push(ring);
  }
  for (let u = 0; u < segU; u++) {
    const un = (u + 1) % segU;
    for (let v = 0; v < segV; v++) {
      const vn = (v + 1) % segV;
      bandCol.addQuad(rings[u][v], rings[un][v], rings[un][vn], rings[u][vn]);
    }
  }

  return [
    { name: 'hair_bun_1', materialIndex: 0, ...finalizePart(hairCol, { center: CRANIUM_CENTER, radialBlend: 0.42 }) },
    { name: 'hair_bun_2', materialIndex: 2, ...finalizePart(bandCol, { center: tieCenter, radialBlend: 0.25 }) },
  ];
}

/* ---------- 5. Streetwear Baseball Cap + Seamless Visor & Clean Under-Hair (cap) ---------- */
function buildBaseballCap() {
  const capCol = buildPartCollector();
  const hairCol = buildPartCollector();

  const bandTargetY = az => piecewiseLinear(Math.abs(az), [
    [0.00, 0.114],
    [1.18, 0.095],
    [2.10, 0.098],
    [2.54, 0.102],
    [Math.PI, 0.136],
  ]);
  const capOffset = (az, el, frac) => {
    const seam = 0.0014 * Math.exp(-(((Math.sin((az + Math.PI / 6) * 3)) / 0.14) ** 2)) * (1 - frac * 0.5);
    const frontDome = 0.0055 * Math.max(0, Math.cos(az)) * Math.sin(frac * Math.PI * 0.85);
    return 0.0095 + 0.003 * Math.sin(frac * Math.PI * 0.7) + seam + frontDome;
  };

  const naz = 60, nel = 16;
  const outRings = [], inRings = [];
  const capCenter = new T.Vector3(0, 0.115, 0.006);
  const apexY = skull.skullPoint(0, Math.PI / 2, 0.0125).y;
  const topOut = capCol.addVertex(0, apexY, 0.006);
  const topIn = capCol.addVertex(0, apexY - 0.004, 0.006);

  for (let r = 0; r < nel; r++) {
    const frac = r / (nel - 1);
    const ringOut = [], ringIn = [];
    for (let a = 0; a < naz; a++) {
      const az = -Math.PI + (a / naz) * Math.PI * 2;
      const el0 = skull.elForTargetY(az, bandTargetY(az), 0.0095);
      const el = el0 + (Math.PI * 0.488 - el0) * frac;
      const off = capOffset(az, el, frac);
      const po = skull.skullPoint(az, el, off);
      const pi = skull.skullPoint(az, el, off - 0.004);
      ringOut.push(capCol.addVertex(po.x, po.y, po.z));
      ringIn.push(capCol.addVertex(pi.x, pi.y, pi.z));
    }
    outRings.push(ringOut);
    inRings.push(ringIn);
  }
  for (let r = 0; r < nel - 1; r++) {
    for (let a = 0; a < naz; a++) {
      const an = (a + 1) % naz;
      capCol.addQuad(outRings[r][a], outRings[r][an], outRings[r + 1][an], outRings[r + 1][a]);
      capCol.addQuad(inRings[r][an], inRings[r][a], inRings[r + 1][a], inRings[r + 1][an]);
    }
  }
  for (let a = 0; a < naz; a++) {
    const an = (a + 1) % naz;
    capCol.addTri(outRings[nel - 1][a], outRings[nel - 1][an], topOut);
    capCol.addTri(inRings[nel - 1][an], inRings[nel - 1][a], topIn);
    capCol.addQuad(inRings[0][a], inRings[0][an], outRings[0][an], outRings[0][a]);
  }

  addEllipsoid(capCol, new T.Vector3(0, apexY + 0.0022, 0.006), 0.009, 0.0042, 0.009, 16, 8);

  const strapSegs = 12, strapThick = 0.0032, strapH = 0.011;
  const sRings = [];
  for (let s = 0; s <= strapSegs; s++) {
    const u = s / strapSegs;
    const az = Math.PI - 0.62 + u * 1.24;
    const baseEl = skull.elForTargetY(az, 0.104, 0.0095);
    const pMid = skull.skullPoint(az, baseEl, 0.0095);
    const outDir = skull.unitFromAzEl(az, baseEl);
    const verts = [
      pMid.clone().add(new T.Vector3(0, -strapH * 0.5, 0)).addScaledVector(outDir, strapThick),
      pMid.clone().add(new T.Vector3(0, strapH * 0.5, 0)).addScaledVector(outDir, strapThick),
      pMid.clone().add(new T.Vector3(0, strapH * 0.5, 0)),
      pMid.clone().add(new T.Vector3(0, -strapH * 0.5, 0)),
    ];
    sRings.push(verts.map(v => capCol.addVertex(v.x, v.y, v.z)));
  }
  for (let s = 0; s < strapSegs; s++) {
    for (let k = 0; k < 4; k++) {
      const kn = (k + 1) % 4;
      capCol.addQuad(sRings[s][k], sRings[s + 1][k], sRings[s + 1][kn], sRings[s][kn]);
    }
  }
  capCol.addQuad(sRings[0][0], sRings[0][1], sRings[0][2], sRings[0][3]);
  capCol.addQuad(sRings[strapSegs][3], sRings[strapSegs][2], sRings[strapSegs][1], sRings[strapSegs][0]);

  const nu = 32, nv = 12;
  const vTop = [], vBot = [];
  for (let iv = 0; iv <= nv; iv++) {
    const v = iv / nv;
    const rowT = [], rowB = [];
    for (let iu = 0; iu <= nu; iu++) {
      const u = (iu / nu) * 2 - 1;
      const az = u * 1.18;
      const elRoot = skull.elForTargetY(az, bandTargetY(az) + 0.002, 0.0095);
      const rootPt = skull.skullPoint(az, elRoot, 0.0088);
      const cosTaper = Math.pow(Math.max(0, Math.cos(u * Math.PI * 0.5)), 0.72);
      const reach = 0.068 * cosTaper;
      const forwardDir = skull.unitFromAzEl(az, elRoot);
      const x = rootPt.x + (forwardDir.x * 0.65 + u * 0.14) * reach * v;
      const z = rootPt.z + reach * v * (0.65 + 0.35 * Math.cos(u * Math.PI * 0.42));
      const archY = (-0.016 * (u * u) - 0.010) * v * cosTaper + 0.003 * Math.sin(v * Math.PI * 0.7) * cosTaper;
      const y = rootPt.y + archY;
      const th = 0.0024 * (1 - 0.3 * v) * (0.45 + 0.55 * cosTaper);
      rowT.push(capCol.addVertex(x, y + th, z));
      rowB.push(capCol.addVertex(x, y - th, z));
    }
    vTop.push(rowT);
    vBot.push(rowB);
  }
  for (let iv = 0; iv < nv; iv++) {
    for (let iu = 0; iu < nu; iu++) {
      capCol.addQuad(vTop[iv][iu], vTop[iv + 1][iu], vTop[iv + 1][iu + 1], vTop[iv][iu + 1]);
      capCol.addQuad(vBot[iv][iu + 1], vBot[iv + 1][iu + 1], vBot[iv + 1][iu], vBot[iv][iu]);
    }
  }
  for (let iu = 0; iu < nu; iu++) {
    capCol.addQuad(vTop[nv][iu], vBot[nv][iu], vBot[nv][iu + 1], vTop[nv][iu + 1]);
    capCol.addQuad(vBot[0][iu], vTop[0][iu], vTop[0][iu + 1], vBot[0][iu + 1]);
  }
  for (let iv = 0; iv < nv; iv++) {
    capCol.addQuad(vTop[iv][0], vBot[iv][0], vBot[iv + 1][0], vTop[iv + 1][0]);
    capCol.addQuad(vBot[iv][nu], vTop[iv][nu], vTop[iv + 1][nu], vBot[iv + 1][nu]);
  }

  // Tight recessed liner under cap (+1.8mm) + smooth overlapping temple & nape locks cleanly outside (+5mm)
  addScalpCap(hairCol, {
    naz: 52,
    nel: 16,
    hairlineEl: az => anatomicalHairlineEl(az, {
      frontY: 0.122, templeY: 0.098, sideburnY: 0.058, earArchY: 0.072, behindEarY: 0.032, napeY: 0.022,
    }),
    offsetFn: (az, el, frac) => 0.0018 * (1 - 0.2 * frac),
    tuckDepth: 0.0022,
  });
  addSideburns(hairCol, { tipY: 0.054, zFront: 0.038, width: 0.009, thick: 0.0038 });

  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const f = k / 4;
      const az = side * (0.42 + f * 0.68);
      const rootPt = skull.skullPoint(az, skull.elForTargetY(az, 0.126, 0.004), 0.004);
      const midPt = skull.skullPoint(az + side * 0.04, skull.elForTargetY(az, 0.106, 0.006), 0.0072);
      const tipPt = skull.skullPoint(az + side * 0.06, skull.elForTargetY(az, 0.094 - f * 0.009, 0.006), 0.0068);
      [midPt, tipPt].forEach(pt => skull.clampClear(pt, 0.0026, true));
      addSculptedLock(hairCol, [rootPt, midPt, tipPt], {
        segs: 10, width: 0.0125, thick: 0.0052, taperPower: 0.80, rootFraction: 0.90, backBias: 0.40,
      });
    }
  }

  // Wide smooth overlapping back/nape anime locks below snapback cutout (clean, zero comb ticks)
  for (let i = 0; i < 12; i++) {
    const s = (i / 11) * 2 - 1;
    const az = Math.PI - s * 1.28;
    const p0 = skull.skullPoint(az, 0.14, 0.0045);
    const p1 = skull.skullPoint(az + s * 0.02, -0.26, 0.0075);
    const dirXZ = new T.Vector2(Math.sin(az), Math.cos(az)).normalize();
    const p2 = new T.Vector3(dirXZ.x * 0.078, 0.004 + 0.016 * Math.abs(s), dirXZ.y * 0.082);
    skull.clampClear(p1, 0.0030);
    skull.clampClear(p2, 0.0030);
    addSculptedLock(hairCol, [p0, p1, p2], {
      segs: 11, width: 0.020, thick: 0.0066, taperPower: 0.72, rootFraction: 0.92, backBias: 0.40,
    });
  }

  return [
    { name: 'hair_cap_1', materialIndex: 2, ...finalizePart(capCol, { center: capCenter, radialBlend: 0.28 }) },
    { name: 'hair_cap_2', materialIndex: 0, ...finalizePart(hairCol, { center: CRANIUM_CENTER, radialBlend: 0.42 }) },
  ];
}

/* ---------- 6. Radial High-Top Two-Strand Twist Dreads (dreads - 散开脏辫) ---------- */
function buildDreads() {
  const rng = makeRng(64219);
  const hairCol = buildPartCollector();
  const fadeCol = buildPartCollector();

  // Matte undercut fade: recessed above front hairline (frontY 0.154 -> zero smooth headband!), cleanly framing ears & lower nape
  addScalpCap(fadeCol, {
    naz: 52,
    nel: 16,
    hairlineEl: az => anatomicalHairlineEl(az, {
      frontY: 0.154, templeY: 0.126, sideburnY: 0.080, earArchY: 0.092, behindEarY: 0.056, napeY: 0.040,
    }),
    offsetFn: (az, el, frac) => 0.0014 + 0.0006 * Math.sin(frac * Math.PI * 0.6),
    tuckDepth: 0.0018,
  });

  function addRadialTwist({
    az,
    el,
    len = 0.112,
    lift = 0.22,
    drop = 0.044,
    sideSplay = 0,
    subR = 0.0055,
    turns = 2.7,
    phase = 0,
    radialOut = 1.0,
  }) {
    const p0 = skull.skullPoint(az, el, 0.0010);
    const rad = skull.unitFromAzEl(az, el);
    const tangLat = new T.Vector3(Math.cos(az), 0, -Math.sin(az));
    const dir1 = rad.clone().multiplyScalar(radialOut)
      .addScaledVector(new T.Vector3(0, 1, 0), lift * 0.55)
      .addScaledVector(tangLat, sideSplay * 0.45)
      .normalize();
    const dir2 = rad.clone().multiplyScalar(radialOut)
      .addScaledVector(new T.Vector3(0, 1, 0), lift * 0.18)
      .addScaledVector(tangLat, sideSplay)
      .normalize();
    const p1 = p0.clone().addScaledVector(dir1, len * 0.34);
    const p2 = p0.clone().addScaledVector(dir2, len * 0.72).add(new T.Vector3(0, -drop * 0.40, 0));
    const p3 = p0.clone().addScaledVector(dir2, len).add(new T.Vector3(0, -drop, 0));
    [p1, p2, p3].forEach(pt => skull.clampClear(pt, 0.0038, true));
    addTwoStrandTwistLoc(hairCol, [p0, p1, p2, p3], {
      segs: 17,
      subR,
      helixSep: subR * 0.60,
      twistTurns: turns,
      phase,
      minClear: 0.0030,
    });
  }

  // Zone 1: Crown apex burst (10 twists closing top pole with energetic starburst silhouette)
  for (const [az0, el0, dx, dy, dz, r, ph] of [
    [-0.18, 1.44, 0.058, 0.062, 0.048, 0.0057, 0.4],
    [0.24, 1.46, -0.054, 0.066, -0.038, 0.0057, 2.1],
  ]) {
    const p0 = skull.skullPoint(az0, el0, 0.0014);
    const p1 = p0.clone().add(new T.Vector3(dx * 0.36, dy * 0.62, dz * 0.36));
    const p2 = p0.clone().add(new T.Vector3(dx * 0.76, dy * 0.96, dz * 0.76));
    const p3 = p0.clone().add(new T.Vector3(dx * 1.12, dy * 0.80, dz * 1.12));
    [p1, p2, p3].forEach(pt => skull.clampClear(pt, 0.0035, true));
    addTwoStrandTwistLoc(hairCol, [p0, p1, p2, p3], {
      segs: 17, subR: r, helixSep: r * 0.60, twistTurns: 2.7, phase: ph, minClear: 0.0030,
    });
  }
  for (let i = 0; i < 8; i++) {
    const az = -Math.PI + ((i + 0.3) / 8) * Math.PI * 2;
    addRadialTwist({
      az,
      el: 1.18 + 0.16 * rng(),
      len: 0.100 + 0.022 * rng(),
      lift: 0.56 + 0.16 * rng(),
      drop: 0.014 + 0.014 * rng(),
      sideSplay: (rng() - 0.5) * 0.18,
      subR: 0.0055 + 0.0005 * rng(),
      turns: 2.6 + 0.4 * rng(),
      phase: i * 1.37,
    });
  }

  // Zone 2: Forehead overhang & forward temple twists (root right at forehead hairline so ZERO smooth headband peeks out!)
  const lowerFringeAz = [-0.88, -0.62, -0.36, -0.10, 0.16, 0.42, 0.68, 0.92];
  for (let i = 0; i < lowerFringeAz.length; i++) {
    const az0 = lowerFringeAz[i];
    const el0 = skull.elForTargetY(az0, 0.149, 0.002) + 0.03 * (i % 2);
    const p0 = skull.skullPoint(az0, el0, 0.0012);
    const tipY = 0.102 + 0.014 * Math.sin(i * 1.85 + 0.4) + (Math.abs(az0) < 0.25 ? 0.006 : -0.004);
    const azOut = az0 + Math.sign(az0 || 1) * 0.08 + (rng() - 0.5) * 0.06;
    const dXZ = new T.Vector2(Math.sin(azOut), Math.cos(azOut)).normalize();
    const p1 = skull.skullPoint(az0 * 0.5 + azOut * 0.5, el0 + 0.06, 0.028 + 0.006 * rng());
    const p2 = new T.Vector3(dXZ.x * 0.128, (p1.y + tipY) * 0.52 + 0.004, dXZ.y * 0.132);
    const p3 = new T.Vector3(dXZ.x * 0.132, tipY, dXZ.y * 0.134);
    [p1, p2, p3].forEach(pt => skull.clampClear(pt, 0.0038, true));
    addTwoStrandTwistLoc(hairCol, [p0, p1, p2, p3], {
      segs: 17, subR: 0.0054 + 0.0005 * rng(), helixSep: 0.0032, twistTurns: 2.6 + 0.4 * rng(), phase: i * 1.7 + 0.4, minClear: 0.0030,
    });
  }

  const upperFringeAz = [-0.94, -0.60, -0.26, 0.10, 0.44, 0.80];
  for (let i = 0; i < upperFringeAz.length; i++) {
    const az = upperFringeAz[i];
    addRadialTwist({
      az,
      el: 0.82 + 0.14 * rng(),
      len: 0.104 + 0.016 * rng(),
      lift: 0.28 + 0.12 * rng(),
      drop: 0.062 + 0.018 * rng(),
      sideSplay: Math.sign(az || 1) * 0.12 + (rng() - 0.5) * 0.08,
      subR: 0.0056 + 0.0004 * rng(),
      turns: 2.8 + 0.4 * rng(),
      phase: i * 2.1 + 0.9,
    });
  }

  for (const side of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const az0 = side * (1.06 + k * 0.16);
      const p0 = skull.skullPoint(az0, 0.46 + k * 0.18, 0.0014);
      const p1 = new T.Vector3(side * (0.102 + k * 0.010), 0.124 + k * 0.012, 0.072 - k * 0.018);
      const p2 = new T.Vector3(side * (0.108 + k * 0.010), 0.092 + k * 0.008, 0.070 - k * 0.022);
      const p3 = new T.Vector3(side * (0.100 + k * 0.008), 0.068 + k * 0.006, 0.062 - k * 0.020);
      [p1, p2, p3].forEach(pt => skull.clampClear(pt, 0.0036, true));
      addTwoStrandTwistLoc(hairCol, [p0, p1, p2, p3], {
        segs: 16, subR: 0.0050, helixSep: 0.0030, twistTurns: 2.5, phase: side * 1.4 + k, minClear: 0.0030,
      });
    }
  }

  // Zone 3: Upper-side & mid-crown radial wings (16 twists above exposed ear fade)
  for (let i = 0; i < 8; i++) {
    for (const side of [-1, 1]) {
      const az = side * (1.12 + (i / 7) * 1.18);
      const el = 0.60 + 0.38 * ((i % 2 === 0 ? 0.18 : 0.78) + 0.14 * rng());
      addRadialTwist({
        az,
        el,
        len: 0.108 + 0.024 * rng(),
        lift: 0.12 + 0.22 * (el > 0.82 ? 1 : 0),
        drop: 0.058 + 0.024 * rng(),
        sideSplay: -side * (0.10 + 0.08 * rng()),
        subR: 0.0055 + 0.0005 * rng(),
        turns: 2.8 + 0.4 * rng(),
        phase: i * 1.9 + (side > 0 ? 0.7 : 2.3),
      });
    }
  }

  // Zone 4: Dense swept-back rear cascade + behind-ear coverage (overlapping center-back so Back view has zero bare spot)
  for (let i = 0; i < 12; i++) {
    const row = i % 2;
    const s = (Math.floor(i / 2) / 5) * 2 - 1;
    const az = Math.PI - s * 1.18 + (row ? 0.08 : -0.08);
    const el = row === 0 ? (0.42 + 0.10 * rng()) : (0.80 + 0.14 * rng());
    addRadialTwist({
      az,
      el,
      len: 0.114 + 0.022 * rng(),
      lift: row === 0 ? -0.10 : 0.12,
      drop: 0.082 + 0.024 * rng(),
      sideSplay: s * 0.10,
      subR: 0.0055 + 0.0005 * rng(),
      turns: 2.8 + 0.4 * rng(),
      phase: i * 1.55 + 0.3,
    });
  }

  // Center-back & lower behind-ear drape (closes center-back gap and hangs naturally down nape)
  for (let i = 0; i < 12; i++) {
    const s = (i / 11) * 2 - 1;
    const az = Math.PI - s * 1.28;
    const el = 0.14 + 0.16 * (1 - Math.abs(s)) + 0.08 * rng();
    addRadialTwist({
      az,
      el,
      len: 0.096 + 0.020 * rng(),
      lift: -0.26,
      drop: 0.096 + 0.020 * rng(),
      sideSplay: s * 0.08 + (i % 2 ? 0.06 : -0.06),
      subR: 0.0053 + 0.0004 * rng(),
      turns: 2.5 + 0.3 * rng(),
      phase: i * 1.85 + 1.1,
    });
  }

  return [
    { name: 'hair_dreads_1', materialIndex: 0, ...finalizePart(hairCol, { center: CRANIUM_CENTER, radialBlend: 0.14 }) },
    { name: 'hair_dreads_fade', materialIndex: 3, ...finalizePart(fadeCol, { center: CRANIUM_CENTER, radialBlend: 0.45 }) },
  ];
}

/* ---------- 6b. Arcane Ekko Asymmetric Side-Swept Dreads (ekko - 艾克脏辫) ---------- */
function buildEkkoDreads() {
  const rng = makeRng(82417);
  const hairCol = buildPartCollector();
  const cuffCol = buildPartCollector();
  const fadeCol = buildPartCollector();

  // Asymmetric matte tapered fade: shaved cleanly higher on viewer's left (az < 0), and recessed on forehead center behind hero loc!
  addScalpCap(fadeCol, {
    naz: 56,
    nel: 18,
    hairlineEl: az => {
      const leftShave = az < 0 ? Math.min(1, Math.abs(az) / 0.85) : 0;
      const frontRecess = Math.exp(-(((az - 0.10) / 0.62) ** 2)) * 0.012;
      return anatomicalHairlineEl(az, {
        frontY: 0.147 + frontRecess,
        templeY: 0.122 + 0.008 * leftShave,
        sideburnY: 0.074 + 0.006 * leftShave,
        earArchY: 0.088 + 0.004 * leftShave,
        behindEarY: 0.052,
        napeY: 0.036,
      });
    },
    offsetFn: (az, el, frac) => 0.0014 + 0.0005 * Math.sin(frac * Math.PI * 0.6),
    tuckDepth: 0.0018,
  });

  // Group A: Viewer's-left (-X) clustered starter dreads rising vigorously along the part edge
  for (const [p0Arr, p1Arr, p2Arr, r, ph] of [
    [[-0.044, 0.144, 0.056], [-0.054, 0.166, 0.054], [-0.062, 0.184, 0.050], 0.0094, 0.4],
    [[-0.046, 0.156, 0.036], [-0.062, 0.184, 0.030], [-0.074, 0.208, 0.024], 0.0102, 1.3],
    [[-0.042, 0.168, 0.016], [-0.056, 0.200, 0.010], [-0.066, 0.228, 0.004], 0.0108, 2.2],
    [[-0.046, 0.172, -0.004], [-0.062, 0.204, -0.012], [-0.074, 0.230, -0.022], 0.0104, 3.1],
    [[-0.054, 0.156, -0.026], [-0.070, 0.184, -0.036], [-0.084, 0.208, -0.048], 0.0100, 4.0],
    [[-0.060, 0.140, -0.048], [-0.074, 0.164, -0.060], [-0.088, 0.184, -0.074], 0.0094, 4.9],
  ]) {
    const pts = [p0Arr, p1Arr, p2Arr].map(([x, y, z], idx) => {
      const v = new T.Vector3(x, y, z);
      if (idx > 0) skull.clampClear(v, 0.0032, true);
      return v;
    });
    addChunkyEkkoLoc(hairCol, pts, { segs: 14, radius: r, twistTurns: 1.5, phase: ph, frayTips: false, minClear: 0.0028 });
  }

  // Helper to create smooth sweeping dreadlock from left-top across toward viewer's right (+X)
  function placeEkkoLoc(ptsArr, { radius = 0.0132, turns = 2.3, phase = 0, frayTips = false } = {}) {
    const pts = ptsArr.map(([x, y, z], idx) => {
      const v = new T.Vector3(x, y, z);
      if (idx > 0) skull.clampClear(v, 0.0034, true);
      return v;
    });
    return addChunkyEkkoLoc(hairCol, pts, { segs: 20, radius, twistTurns: turns, phase, frayTips, minClear: 0.0028 });
  }

  // Group B: Hero front-sweeping forehead & brow dreads (+ the 2 iconic dark wrap cuffs!)
  const heroFront1 = placeEkkoLoc([
    [-0.056, 0.140, 0.060],
    [-0.002, 0.151, 0.105],
    [0.048, 0.135, 0.103],
    [0.058, 0.098, 0.094],
  ], { radius: 0.0138, turns: 2.2, phase: 0.3, frayTips: true });
  addLocCuff(cuffCol, heroFront1, 0.72, { len: 0.022, rScale: 1.24 });

  const heroFront2 = placeEkkoLoc([
    [-0.052, 0.158, 0.054],
    [0.000, 0.178, 0.100],
    [0.058, 0.162, 0.094],
    [0.096, 0.108, 0.076],
  ], { radius: 0.0144, turns: 2.4, phase: 1.8, frayTips: true });
  addLocCuff(cuffCol, heroFront2, 0.42, { len: 0.024, rScale: 1.24 });

  placeEkkoLoc([
    [-0.044, 0.178, 0.042],
    [0.018, 0.198, 0.084],
    [0.086, 0.178, 0.072],
    [0.138, 0.128, 0.050],
  ], { radius: 0.0136, turns: 2.3, phase: 3.1, frayTips: true });

  placeEkkoLoc([
    [-0.040, 0.186, 0.026],
    [0.028, 0.214, 0.066],
    [0.104, 0.200, 0.052],
    [0.168, 0.162, 0.032],
  ], { radius: 0.0130, turns: 2.2, phase: 4.2, frayTips: true });

  placeEkkoLoc([
    [-0.028, 0.194, 0.014],
    [0.044, 0.226, 0.048],
    [0.122, 0.212, 0.036],
    [0.178, 0.186, 0.020],
  ], { radius: 0.0124, turns: 2.1, phase: 5.4, frayTips: true });

  // Group C: Crown-to-right sweeping wind fan (11 massive dreads covering crown + viewer's right)
  const fanConfigs = [
    { z0: 0.002, x0: -0.042, yPeak: 0.228, xEnd: 0.164, yEnd: 0.146, zEnd: -0.006, r: 0.0138, fray: true, cuff: false },
    { z0: -0.012, x0: -0.046, yPeak: 0.222, xEnd: 0.150, yEnd: 0.114, zEnd: -0.020, r: 0.0132, fray: true, cuff: true },
    { z0: -0.024, x0: -0.038, yPeak: 0.236, xEnd: 0.170, yEnd: 0.174, zEnd: -0.028, r: 0.0126, fray: true, cuff: false },
    { z0: -0.036, x0: -0.048, yPeak: 0.214, xEnd: 0.144, yEnd: 0.102, zEnd: -0.044, r: 0.0134, fray: true, cuff: false },
    { z0: -0.048, x0: -0.036, yPeak: 0.226, xEnd: 0.156, yEnd: 0.146, zEnd: -0.058, r: 0.0128, fray: false, cuff: false },
    { z0: -0.060, x0: -0.046, yPeak: 0.204, xEnd: 0.136, yEnd: 0.094, zEnd: -0.072, r: 0.0124, fray: false, cuff: false },
    { z0: 0.022, x0: 0.006, yPeak: 0.214, xEnd: 0.142, yEnd: 0.108, zEnd: 0.042, r: 0.0120, fray: true, cuff: false },
    { z0: 0.004, x0: 0.018, yPeak: 0.208, xEnd: 0.132, yEnd: 0.090, zEnd: 0.018, r: 0.0122, fray: false, cuff: false },
    { z0: -0.018, x0: 0.012, yPeak: 0.202, xEnd: 0.136, yEnd: 0.088, zEnd: -0.036, r: 0.0124, fray: false, cuff: false },
    { z0: -0.042, x0: 0.004, yPeak: 0.210, xEnd: 0.142, yEnd: 0.122, zEnd: -0.078, r: 0.0120, fray: false, cuff: false },
    { z0: -0.068, x0: -0.026, yPeak: 0.194, xEnd: 0.124, yEnd: 0.082, zEnd: -0.102, r: 0.0118, fray: false, cuff: false },
  ];
  for (let i = 0; i < fanConfigs.length; i++) {
    const c = fanConfigs[i];
    const az0 = Math.atan2(c.x0, Math.max(0.01, c.z0 + 0.02));
    const el0 = skull.elForTargetY(az0, 0.174 + 0.012 * Math.sin(i * 1.4), 0.002);
    const p0 = skull.skullPoint(az0, Math.min(1.44, Math.max(0.86, el0)), 0.0015);
    const p1 = new T.Vector3(c.x0 + 0.056, c.yPeak, c.z0 + 0.008);
    const p2 = new T.Vector3((c.x0 + c.xEnd) * 0.56, c.yPeak * 0.52 + c.yEnd * 0.48, (c.z0 + c.zEnd) * 0.55);
    const p3 = new T.Vector3(c.xEnd, c.yEnd, c.zEnd);
    const meta = placeEkkoLoc(
      [[p0.x, p0.y, p0.z], [p1.x, p1.y, p1.z], [p2.x, p2.y, p2.z], [p3.x, p3.y, p3.z]],
      { radius: c.r, turns: 2.2 + 0.35 * rng(), phase: i * 1.6 + 0.7, frayTips: c.fray },
    );
    if (c.cuff) addLocCuff(cuffCol, meta, 0.62, { len: 0.019, rScale: 1.24 });
  }

  // Group D: Swept-back-right rear crown cascade (staggered lengths & natural gravity curve for clean Side-R & Back)
  for (let i = 0; i < 12; i++) {
    const f = i / 11;
    const az0 = -Math.PI + 0.25 + f * 1.75;
    const el0 = 0.46 + 0.56 * (1 - Math.abs(f - 0.48)) + 0.08 * (i % 2 ? 1 : -1);
    const p0 = skull.skullPoint(az0, el0, 0.0015);
    const azOut = Math.PI - 0.14 - f * 1.18 + (i % 2 ? 0.08 : -0.06);
    const dXZ = new T.Vector2(Math.sin(azOut), Math.cos(azOut)).normalize();
    const reach = 0.126 + 0.028 * Math.sin(f * Math.PI * 1.3 + 0.4);
    const staggerY = 0.052 + 0.048 * Math.sin(f * Math.PI) + (i % 2 ? -0.018 : 0.016);
    const p1 = skull.skullPoint((az0 + azOut) * 0.5, el0 * 0.86, 0.020 + 0.006 * (i % 2));
    const p2 = new T.Vector3(dXZ.x * (reach - 0.012) + 0.020, staggerY + 0.048 - f * 0.014, dXZ.y * (reach - 0.012) - 0.016);
    const p3 = new T.Vector3(dXZ.x * reach + 0.026, staggerY, dXZ.y * reach - 0.022);
    placeEkkoLoc(
      [[p0.x, p0.y, p0.z], [p1.x, p1.y, p1.z], [p2.x, p2.y, p2.z], [p3.x, p3.y, p3.z]],
      { radius: 0.0114 + 0.0020 * rng(), turns: 2.1, phase: i * 1.7 + 0.5, frayTips: false },
    );
  }

  return [
    { name: 'hair_ekko_1', materialIndex: 0, ...finalizePart(hairCol, { center: CRANIUM_CENTER, radialBlend: 0.16 }) },
    { name: 'hair_ekko_2', materialIndex: 2, ...finalizePart(cuffCol, { center: CRANIUM_CENTER, radialBlend: 0.18 }) },
    { name: 'hair_ekko_fade', materialIndex: 3, ...finalizePart(fadeCol, { center: CRANIUM_CENTER, radialBlend: 0.45 }) },
  ];
}

/* ---------- 7. High-Res Iconic Scalloped Fluffy Afro (afro - 爆炸头) ---------- */
function buildAfro() {
  const rng = makeRng(95117);
  const col = buildPartCollector();

  const hairlineEl = az => anatomicalHairlineEl(az, {
    frontY: 0.136, templeY: 0.112, sideburnY: 0.068, earArchY: 0.086, behindEarY: 0.040, napeY: 0.024,
  });
  addScalpCap(col, {
    naz: 44,
    nel: 14,
    hairlineEl,
    offsetFn: (az, el, frac) => 0.0032 + 0.010 * frac,
  });

  // High-frequency subdivided icosahedron (detail = 8 -> ~3,242 verts / ~6,480 tris for buttery smooth clouds!)
  const ico = new T.IcosahedronGeometry(1, 8);
  const posAttr = ico.attributes.position;
  const rawPts = [], remap = [], keyMap = new Map();
  const v = new T.Vector3();
  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i);
    const key = `${Math.round(v.x * 1e5)},${Math.round(v.y * 1e5)},${Math.round(v.z * 1e5)}`;
    let idx = keyMap.get(key);
    if (idx === undefined) {
      idx = rawPts.length;
      keyMap.set(key, idx);
      rawPts.push(v.clone().normalize());
    }
    remap.push(idx);
  }

  // 160 Fibonacci curly puff domes giving an unmistakable bouncy scalloped cloud silhouette
  const N_PUFFS = 160;
  const puffs = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < N_PUFFS; k++) {
    const y = 1 - ((k + 0.5) / N_PUFFS) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = k * goldenAngle + (rng() - 0.5) * 0.20;
    const dir = new T.Vector3(Math.cos(th) * r, y, Math.sin(th) * r).normalize();
    puffs.push({ dir, amp: 0.012 + 0.008 * rng(), sigma: 0.22 + 0.04 * rng() });
  }

  const AFRO_CENTER = new T.Vector3(0, 0.148, -0.012);
  const rx = 0.142, ry = 0.134, rz = 0.142;
  const vertIds = [];

  for (const dir of rawPts) {
    let puffDisp = 0, wSum = 0;
    for (const pf of puffs) {
      const dot = Math.max(-1, Math.min(1, dir.dot(pf.dir)));
      if (dot < 0.74) continue;
      const dist2 = 2 * (1 - dot);
      const w = Math.exp(-dist2 / (pf.sigma * pf.sigma * 0.42));
      const dome = Math.max(0, 1 - dist2 / (pf.sigma * pf.sigma));
      puffDisp += w * pf.amp * dome;
      wSum += w;
    }
    const localPuff = wSum > 1e-6 ? (puffDisp / Math.max(1.0, wSum * 0.72)) : 0.004;
    const micro = 0.0020 * Math.sin(dir.x * 40 + dir.y * 30) * Math.cos(dir.z * 36);

    const afroPt = new T.Vector3(
      AFRO_CENTER.x + dir.x * (rx + localPuff + micro),
      AFRO_CENTER.y + dir.y * (ry + localPuff + micro),
      AFRO_CENTER.z + dir.z * (rz + localPuff + micro),
    );

    const sd = afroPt.clone().sub(CRANIUM_CENTER);
    const sLen = sd.length() || 1e-5;
    const az = Math.atan2(sd.x, sd.z);
    const el = Math.asin(Math.max(-1, Math.min(1, sd.y / sLen)));
    const hlEl = hairlineEl(az);

    if (el < hlEl + 0.34) {
      const tTuck = 1 - ease((el - (hlEl - 0.10)) / 0.44);
      const clampedEl = Math.max(hlEl - 0.01, el);
      const targetPt = skull.skullPoint(az, clampedEl, 0.0050);
      afroPt.lerp(targetPt, Math.min(0.95, tTuck * 0.92));
    }

    skull.clampClear(afroPt, 0.0026, true);
    vertIds.push(col.addVertex(afroPt.x, afroPt.y, afroPt.z));
  }

  for (let i = 0; i < remap.length; i += 3) {
    col.addTri(vertIds[remap[i]], vertIds[remap[i + 1]], vertIds[remap[i + 2]]);
  }
  ico.dispose();

  return [{ name: 'hair_afro', materialIndex: 0, ...finalizePart(col, { center: AFRO_CENTER, radialBlend: 0.36 }) }];
}

/* ---------- Assemble the hair library ---------- */
const nodes = [], meshes = [], bins = [], views = [], accessors = [];
let bytes = 0;

function pushAccessor(data, count, type, componentType, target, extra = {}) {
  const rawBytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const pad = Buffer.alloc((-rawBytes.length) & 3);
  const bufferView = views.push({ buffer: 0, byteOffset: bytes, byteLength: rawBytes.length, ...(target ? { target } : {}) }) - 1;
  bins.push(rawBytes, pad);
  bytes += rawBytes.length + pad.length;
  return accessors.push({ bufferView, componentType, count, type, ...extra }) - 1;
}

function addPrimitive(part) {
  const N = part.position.length / 3;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < N; i++) {
    for (let c = 0; c < 3; c++) {
      const val = part.position[i * 3 + c];
      if (val < min[c]) min[c] = val;
      if (val > max[c]) max[c] = val;
    }
  }
  const posAcc = pushAccessor(part.position, N, 'VEC3', 5126, 34962, { min, max });
  // Keep positions at full precision. Directions tolerate signed bytes, with
  // a fourth byte for glTF vertex alignment, as in the wardrobe assets.
  function vectorAccessor(data) {
    if (!v5) return pushAccessor(data, N, 'VEC3', 5126, 34962);
    const packed = new Int8Array(4 * N);
    for (let i = 0; i < N; i++) {
      for (let c = 0; c < 3; c++) packed[4*i+c] = Math.round(data[3*i+c] * 127);
    }
    const acc = pushAccessor(packed, N, 'VEC3', 5120, 34962, {normalized:true});
    views[accessors[acc].bufferView].byteStride = 4;
    return acc;
  }
  const nrmAcc = vectorAccessor(part.normal);
  const olnAcc = vectorAccessor(part._oln);
  const idxComp = part.indices instanceof Uint32Array ? 5125 : 5123;
  const idxAcc = pushAccessor(part.indices, part.indices.length, 'SCALAR', idxComp, 34963);
  return {
    attributes: { POSITION: posAcc, NORMAL: nrmAcc, _OLN: olnAcc,
      ...(part.groom && { _GROOM: pushAccessor(part.groom, N, 'VEC4', part.groom instanceof Uint16Array ? 5123 : 5121, 34962, { normalized: true }) }) },
    indices: idxAcc,
    material: part.materialIndex,
  };
}

function extractExistingStyle(nodeName) {
  const obj = baseHairGltf.scene.getObjectByName(nodeName);
  assert.ok(obj, `Missing ${nodeName} in ${baseHairPath}`);
  const srcPrims = [];
  obj.traverse(c => {
    if (!c.isMesh) return;
    const region = c.material?.userData?.region || c.material?.name;
    const matIdx = region === 'beanie' ? 1 : 0;
    const g = c.geometry;
    srcPrims.push({
      name: c.name,
      materialIndex: matIdx,
      position: Float32Array.from(g.attributes.position.array),
      normal: Float32Array.from(g.attributes.normal.array),
      _oln: Float32Array.from(g.attributes._oln.array),
      indices: g.index.array instanceof Uint32Array
        ? Uint32Array.from(g.index.array)
        : Uint16Array.from(g.index.array),
    });
  });
  return srcPrims;
}

const styleBuilds = v5 ? await buildV5({
  T, bodyGltf, skull, CRANIUM_CENTER, ease, makeRng, piecewiseLinear, anatomicalHairlineEl,
  buildPartCollector, addScalpCap, addEllipsoid, finalizePart, sampleCurveFrames,
}, only) : [
  ['hair_spiky', extractExistingStyle('hair_spiky')],
  ['hair_mid', extractExistingStyle('hair_mid')],
  ['hair_beanie', extractExistingStyle('hair_beanie')],
  ['hair_wolf', buildWolf()],
  ['hair_slick', buildSlick()],
  ['hair_curly', buildCurly()],
  ['hair_bun', buildBun()],
  ['hair_cap', buildBaseballCap()],
  ['hair_dreads', buildDreads()],
  ['hair_ekko', buildEkkoDreads()],
  ['hair_afro', buildAfro()],
];

for (const [nodeName, parts] of styleBuilds) {
  const primitives = parts.map(addPrimitive);
  const meshIdx = meshes.push({ name: nodeName, primitives }) - 1;
  nodes.push({ name: nodeName, mesh: meshIdx });
}

const materials = [
  {
    name: 'hair',
    pbrMetallicRoughness: { baseColorFactor: [0.2, 0.2, 0.25, 1], metallicFactor: 0, roughnessFactor: 1 },
    extras: { region: 'hair', toonRegion: 'hair' },
  },
  {
    name: 'beanie',
    pbrMetallicRoughness: { baseColorFactor: [0.85, 0.2, 0.22, 1], metallicFactor: 0, roughnessFactor: 1 },
    extras: { region: 'beanie', toonRegion: 'hair' },
  },
  {
    name: 'cap',
    pbrMetallicRoughness: { baseColorFactor: [0.85, 0.2, 0.22, 1], metallicFactor: 0, roughnessFactor: 1 },
    extras: { region: 'cap', toonRegion: 'hair' },
  },
  {
    name: 'fade',
    pbrMetallicRoughness: { baseColorFactor: [0.16, 0.16, 0.20, 1], metallicFactor: 0, roughnessFactor: 1 },
    extras: { region: 'fade', toonRegion: 'hair' },
  },
];

if (v5) {
  for (const region of ['trim', 'patch', 'buzz', 'street', 'cloud']) {
    materials.push({ name: region, extras: { region, toonRegion: 'hair' } });
  }
}

const doc = {
  asset: { version: '2.0', generator: v5 ? 'Pose Studio hair v5' : 'Pose Studio stylized hair builder v2' },
  ...(v5 && { extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'] }),
  scene: 0,
  scenes: [{ name: 'Scene', nodes: nodes.map((_, i) => i) }],
  nodes,
  materials,
  meshes,
  accessors,
  bufferViews: views,
  buffers: [{ byteLength: bytes }],
};

const jsonBuf = Buffer.from(JSON.stringify(doc));
const padLen = (-jsonBuf.length) & 3;
const jsonPad = Buffer.alloc(padLen, 32);
const totalLen = 12 + 8 + jsonBuf.length + padLen + 8 + bytes;

const header = Buffer.alloc(20);
header.write('glTF', 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(totalLen, 8);
header.writeUInt32LE(jsonBuf.length + padLen, 12);
header.write('JSON', 16);

const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(bytes, 0);
binHeader.write('BIN\0', 4);

const outData = Buffer.concat([header, jsonBuf, jsonPad, binHeader, ...bins]);

/* ---------- Self-Verify Parsed Output ---------- */
const parsed = await loader.parseAsync(new Uint8Array(outData).buffer, '');
const foundStyles = new Map();
parsed.scene.traverse(o => {
  if (!o.isMesh) return;
  const style = (o.parent?.name?.startsWith('hair_') ? o.parent.name : o.name).replace(/^hair_/, '').replace(/_\d+$/, '');
  const g = o.geometry;
  assert.ok(g.attributes.position && g.attributes.normal && g.attributes._oln && g.index, `Missing attrs on ${o.name}`);
  const P = g.attributes.position;
  if (v5) {
    assert.equal(g.attributes._groom?.count, P.count, 'Missing grooming data in ' + style);
    assert.ok(g.index.array.every(i=>i<P.count), 'Invalid vertex index in ' + style);
  }
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `Non-finite vertex in ${o.name}`);
    if (v5) {
      for (const dir of [g.attributes.normal, g.attributes._oln]) {
        const len = Math.hypot(dir.getX(i), dir.getY(i), dir.getZ(i));
        assert.ok(Math.abs(len - 1) < .008, 'Invalid packed normal in ' + style);
      }
    }
    if (v5 || !['spiky', 'mid', 'beanie'].includes(style)) {
      assert.ok(!(Math.abs(x) < 0.048 && y > 0.052 && y < 0.088 && z > 0.085),
        `Eye intrusion in ${style}: (${x.toFixed(4)}, ${y.toFixed(4)}, ${z.toFixed(4)})`);
      assert.ok(!(Math.hypot(x, z - 0.002) < 0.056 && y < 0.015),
        `Neck intrusion in ${style}: (${x.toFixed(4)}, ${y.toFixed(4)}, ${z.toFixed(4)})`);
    }
  }
  const prev = foundStyles.get(style) || { verts: 0, tris: 0 };
  prev.verts += P.count;
  prev.tris += g.index.count / 3;
  foundStyles.set(style, prev);
});

if (only) assert.equal(foundStyles.size, styleBuilds.length);
else assert.deepEqual([...foundStyles.keys()].sort(), ['afro', 'beanie', 'bun', ...(v5 ? ['buzz'] : []), 'cap', 'curly', 'dreads', 'ekko', 'mid', 'slick', 'spiky', 'wolf']);

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, outData);
console.log('Generated:', outputPath, (outData.length / 1024).toFixed(1) + ' KB');
for (const [k, v] of foundStyles) console.log(' ', k.padEnd(8), v.verts, 'verts,', v.tris, 'tris');
