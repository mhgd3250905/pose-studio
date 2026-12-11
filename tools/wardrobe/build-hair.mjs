// node tools/wardrobe/build-hair.mjs [hair-v3r5.glb] [body.glb] [output.glb]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

const [
  baseHairPath = 'site/model/hair-v3r5.glb',
  bodyPath = 'site/model/wardrobe/body.glb',
  outputPath = 'site/model/hair-v4.glb',
] = process.argv.slice(2);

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
  const buf = fs.readFileSync(file);
  return loader.parseAsync(new Uint8Array(buf).buffer, '');
}

const [baseHairGltf, bodyGltf] = await Promise.all([loadGlb(baseHairPath), loadGlb(bodyPath)]);
baseHairGltf.scene.updateMatrixWorld(true);
bodyGltf.scene.updateMatrixWorld(true);

/* ---------- Seeded PRNG (deterministic) ---------- */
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

  const NAZ = 48, NEL = 28;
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
      // Exclude ear flaps when measuring smooth scalp cranium shell
      if (Math.abs(v.x) > 0.0835 && v.y < 0.095 && v.z > -0.042 && v.z < 0.032) continue;
      dir.copy(v).sub(CRANIUM_CENTER);
      const r = dir.length();
      if (r < 0.03 || r > 0.14) continue;
      const el = Math.asin(Math.max(-1, Math.min(1, dir.y / r)));
      if (el < -0.75) continue;
      const az = Math.atan2(dir.x, dir.z); // -pi..pi, 0 = front
      const ia = Math.min(NAZ - 1, Math.max(0, Math.floor(((az + Math.PI) / (2 * Math.PI)) * NAZ)));
      const ie = Math.min(NEL - 1, Math.max(0, Math.floor(((el + 0.75) / (Math.PI * 0.5 + 0.75)) * NEL)));
      const idx = ie * NAZ + ia;
      if (r > grid[idx]) grid[idx] = r;
    }
  }

  // Fill empty bins from neighbors, then smooth cleanly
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
  for (let ie = 0; ie < NEL; ie++) {
    for (let ia = 0; ia < NAZ; ia++) {
      if (grid[ie * NAZ + ia] <= 0) grid[ie * NAZ + ia] = 0.092;
    }
  }
  // Light bilateral smoothing across grid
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
    const fe = Math.max(0, Math.min(NEL - 1.001, ((el + 0.75) / (Math.PI * 0.5 + 0.75)) * (NEL - 1)));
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

  function clampClear(p, minClear = 0.0025, keepAboveEyes = true) {
    const d = p.clone().sub(CRANIUM_CENTER);
    const len = d.length();
    if (len > 1e-6) {
      const el = Math.asin(Math.max(-1, Math.min(1, d.y / len)));
      const az = Math.atan2(d.x, d.z);
      if (el > -0.65) {
        const minR = skullR(az, el) + minClear;
        if (len < minR) p.copy(CRANIUM_CENTER).addScaledVector(d.normalize(), minR);
      }
    }
    // Keep neck clear below chin/nape
    if (p.y < 0.018 && p.z < 0.04) {
      const nx = p.x, nz = p.z - 0.002;
      const nr = Math.hypot(nx, nz);
      const minNeckR = 0.062;
      if (nr < minNeckR && nr > 1e-5) {
        p.x = (nx / nr) * minNeckR;
        p.z = 0.002 + (nz / nr) * minNeckR;
      }
    }
    // Keep front eye zone clear
    if (keepAboveEyes && p.z > 0.072 && Math.abs(p.x) < 0.056 && p.y < 0.095) {
      p.y = 0.095 + (0.095 - p.y) * 0.15;
    }
    return p;
  }

  return { skullR, unitFromAzEl, skullPoint, clampClear };
}

const skull = buildSkullSampler(bodyGltf);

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
 * Watertight sculpted scalp cap covering the cranium with azimuth-shaped hairline.
 */
function addScalpCap(col, {
  naz = 48,
  nel = 20,
  hairlineEl, // fn(az) -> bottom elevation (radians, 0 = level with CRANIUM_CENTER.y = 0.102)
  offsetFn,   // fn(az, el, frac) -> radial offset above skull
  tuckDepth = 0.004,
}) {
  const outer = [];
  const inner = [];
  const poleAz = 0;
  const topR = skull.skullR(0, Math.PI / 2) + offsetFn(0, Math.PI / 2, 1);
  const topOut = col.addVertex(CRANIUM_CENTER.x, CRANIUM_CENTER.y + topR, CRANIUM_CENTER.z);
  const topIn = col.addVertex(CRANIUM_CENTER.x, CRANIUM_CENTER.y + topR - 0.005, CRANIUM_CENTER.z);

  for (let r = 0; r < nel; r++) {
    const frac = r / (nel - 1); // 0 = bottom hairline rim, 1 = near pole
    const ringOut = [], ringIn = [];
    for (let a = 0; a < naz; a++) {
      const az = -Math.PI + (a / naz) * (Math.PI * 2);
      const el0 = hairlineEl(az);
      const el = el0 + (Math.PI * 0.488 - el0) * frac;
      const off = offsetFn(az, el, frac);
      const po = skull.skullPoint(az, el, off);
      const pi = skull.skullPoint(az, el, Math.min(0.001, off - tuckDepth));
      ringOut.push(col.addVertex(po.x, po.y, po.z));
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
    // Stitch hairline rim watertight
    col.addQuad(inner[0][a], inner[0][an], outer[0][an], outer[0][a]);
  }
  void poleAz;
}

/**
 * Closed anime hair strand/ribbon swept along a CatmullRomCurve3 with diamond/lenticular profile.
 */
function addHairStrand(col, ctrlPts, {
  segs = 11,
  width = 0.018,
  thick = 0.007,
  taperPower = 0.72,
  rootFraction = 0.75,
  crest = 0.0,
  twistDeg = 0,
  minClear = 0.0022,
  keepAboveEyes = true,
  backBias = 0.45,
} = {}) {
  const curve = new T.CatmullRomCurve3(ctrlPts, false, 'catmullrom', 0.45);
  const rings = [];
  const profile = [
    [0, 1.0],
    [0.64, 0.44],
    [1.0, -0.04],
    [0, -backBias],
    [-1.0, -0.04],
    [-0.64, 0.44],
  ];

  const tangent = new T.Vector3();
  const prevOut = new T.Vector3();
  for (let s = 0; s < segs; s++) {
    const u = s / segs; // 0 .. <1; last ring tapers into tip vertex at u=1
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
    const t = thick * (0.85 + 0.3 * bulge) * taper;
    const cOffset = crest * Math.sin(u * Math.PI);

    const ring = [];
    for (const [sx, sy] of profile) {
      const vp = pt.clone()
        .addScaledVector(side, sx * w)
        .addScaledVector(out, sy * t + cOffset);
      if (minClear > 0) skull.clampClear(vp, minClear, keepAboveEyes);
      ring.push(col.addVertex(vp.x, vp.y, vp.z));
    }
    rings.push(ring);
  }

  // Root cap
  const p0 = curve.getPoint(0);
  if (minClear > 0) skull.clampClear(p0, minClear * 0.6, keepAboveEyes);
  const rootCenter = col.addVertex(p0.x, p0.y, p0.z);
  const K = profile.length;
  for (let k = 0; k < K; k++) col.addTri(rings[0][(k + 1) % K], rings[0][k], rootCenter);

  // Body quads
  for (let s = 0; s < segs - 1; s++) {
    for (let k = 0; k < K; k++) {
      const kn = (k + 1) % K;
      col.addQuad(rings[s][k], rings[s][kn], rings[s + 1][kn], rings[s + 1][k]);
    }
  }

  // Pointed apex tip
  const tipPt = curve.getPoint(1);
  if (minClear > 0) skull.clampClear(tipPt, minClear, keepAboveEyes);
  const tipIdx = col.addVertex(tipPt.x, tipPt.y, tipPt.z);
  const last = rings[segs - 1];
  for (let k = 0; k < K; k++) col.addTri(last[k], last[(k + 1) % K], tipIdx);
}

/**
 * Watertight sphere-based blob (for bun core / cap button).
 */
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

/**
 * Compute smooth face-weighted normals and radial-blended _OLN outline normals.
 */
function finalizePart(col, { center = CRANIUM_CENTER, radialBlend = 0.42 } = {}) {
  const n = col.pos.length / 3;
  const pos = Float32Array.from(col.pos);
  const idxArr = n > 65535 ? Uint32Array.from(col.idx) : Uint16Array.from(col.idx);

  // Weld coincident positions so seam-adjacent vertices share smooth normals & _oln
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

  return { position: pos, normal: nrm, _oln: oln, indices: idxArr };
}

/* ---------- Helper to place strands in spherical coords around skull ---------- */
function strandPath(pointsSpec, { minClear = 0.0022, keepAboveEyes = true } = {}) {
  return pointsSpec.map(([az, el, off]) => {
    const p = skull.skullPoint(az, el, off);
    if (minClear > 0) skull.clampClear(p, minClear, keepAboveEyes);
    return p;
  });
}

/* ---------- 1. Wolf Cut (wolf - 日系狼尾碎发) ---------- */
function buildWolf() {
  const rng = makeRng(104729);
  const col = buildPartCollector();

  const hairlineEl = az => {
    const ad = Math.abs(az);
    const front = 0.21 * (1 - Math.min(1, ad / 0.88));
    const earArch = 0.06 * Math.exp(-(((ad - 1.50) / 0.40) ** 2));
    const backDip = -0.66 * Math.max(0, (ad - 1.72) / (Math.PI - 1.72));
    return front + earArch + backDip;
  };
  addScalpCap(col, {
    naz: 48,
    nel: 20,
    hairlineEl,
    offsetFn: (az, el, frac) => 0.0085 + 0.006 * Math.sin(frac * Math.PI * 0.72) + 0.0015 * Math.cos(az * 2),
  });

  // Layered asymmetric off-center parted bangs arching naturally longer toward temples
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const azEnd = -0.82 + t * 1.64;
    const shift = azEnd > 0.10 ? 0.14 : -0.11;
    const azStart = azEnd * 0.40 + shift * 0.45;
    // Higher airy center gap over forehead, sweeping down to cover temple corners
    const partLift = 0.14 * Math.exp(-(((azEnd - 0.08) / 0.26) ** 2));
    const sideDrop = -0.15 * Math.max(0, Math.abs(azEnd) - 0.35);
    const tipEl = 0.05 + partLift + sideDrop + 0.045 * rng();
    const pts = strandPath([
      [azStart, 1.00, 0.005],
      [azEnd * 0.86, 0.48, 0.014],
      [azEnd, 0.20, 0.015],
      [azEnd + shift * 0.45, tipEl, 0.008],
    ]);
    addHairStrand(col, pts, {
      segs: 10,
      width: 0.015 + 0.003 * (1 - Math.abs(azEnd)),
      thick: 0.0072,
      taperPower: 0.74,
      rootFraction: 0.9,
      backBias: 0.72,
    });
  }

  // Face-framing temple/cheek locks tapering neatly down in front of ears
  for (const side of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const az0 = side * (0.96 + k * 0.20);
      const pts = [
        skull.skullPoint(az0, 0.58, 0.007),
        skull.skullPoint(az0 * 0.94, 0.10, 0.015 + k * 0.002),
        new T.Vector3(side * (0.090 + k * 0.003), 0.056 - k * 0.010, 0.036 - k * 0.014),
        new T.Vector3(side * (0.081 + k * 0.002), 0.014 - k * 0.006, 0.040 - k * 0.016),
      ].map(p => skull.clampClear(p, 0.003, true));
      addHairStrand(col, pts, { segs: 11, width: 0.013, thick: 0.0064, taperPower: 0.78, backBias: 0.7 });
    }
  }

  // Broad upper-crown & side feathered layers (buried roots for smooth surface)
  for (let tier = 0; tier < 2; tier++) {
    const cnt = tier === 0 ? 11 : 14;
    const el0 = tier === 0 ? 1.32 : 0.92;
    const el1 = tier === 0 ? 0.54 : 0.16;
    for (let i = 0; i < cnt; i++) {
      const az = -Math.PI + ((i + 0.5 * tier) / cnt) * Math.PI * 2;
      if (Math.abs(az) < 0.70) continue;
      const sway = (rng() - 0.5) * 0.12;
      const outB = 0.015 + 0.004 * rng();
      const pts = strandPath([
        [az, el0, 0.004],
        [az + sway * 0.4, (el0 + el1) * 0.54, outB + 0.003],
        [az + sway, el1, outB],
        [az + sway * 1.15, el1 - 0.16, outB * 0.65],
      ]);
      addHairStrand(col, pts, { segs: 10, width: 0.0185, thick: 0.0085, taperPower: 0.68, rootFraction: 0.92, backBias: 0.75 });
    }
  }

  // Signature wolf-cut layered nape/back tail locks flaring gently outward
  for (let i = 0; i < 16; i++) {
    const s = (i / 15) * 2 - 1;
    const az = Math.PI - s * 1.32;
    const p0 = skull.skullPoint(az, 0.36, 0.005);
    const p1 = skull.skullPoint(az + s * 0.04, -0.18, 0.013);
    const tailDrop = -0.022 + 0.018 * Math.abs(s) + (rng() - 0.5) * 0.009;
    const flare = 0.015 + 0.008 * (1 - Math.abs(s));
    const dirXZ = new T.Vector2(Math.sin(az), Math.cos(az)).normalize();
    const p2 = new T.Vector3(dirXZ.x * (0.072 + flare * 0.6), 0.018, dirXZ.y * (0.075 + flare * 0.8));
    const p3 = new T.Vector3(dirXZ.x * (0.079 + flare * 1.15), tailDrop, dirXZ.y * (0.081 + flare * 1.3));
    skull.clampClear(p2, 0.004);
    skull.clampClear(p3, 0.004);
    addHairStrand(col, [p0, p1, p2, p3], {
      segs: 12,
      width: 0.0175 + 0.003 * (1 - Math.abs(s)),
      thick: 0.0082,
      taperPower: 0.72,
      rootFraction: 0.9,
      backBias: 0.75,
    });
  }

  return [{ name: 'hair_wolf', materialIndex: 0, ...finalizePart(col, { radialBlend: 0.45 }) }];
}

/* ---------- 2. Slicked Back Undercut (slick - 微分背头) ---------- */
function buildSlick() {
  const col = buildPartCollector();

  // Unified sculpted swept-back pompadour dome + clean undercut fade (silky silhouette, zero jagged steps!)
  const hairlineEl = az => {
    const ad = Math.abs(az);
    const front = 0.26 * (1 - Math.min(1, ad / 0.98));
    const earArch = 0.08 * Math.exp(-(((ad - 1.48) / 0.38) ** 2));
    const backFade = -0.44 * Math.max(0, (ad - 1.85) / (Math.PI - 1.85));
    return front + earArch + backFade;
  };
  addScalpCap(col, {
    naz: 64,
    nel: 24,
    hairlineEl,
    offsetFn: (az, el, frac) => {
      // Smooth rounded undercut fade on lower sides, sweeping cleanly up into rounded crown peak
      const fadeIn = Math.max(0, Math.min(1, (frac - 0.18) / 0.45));
      const domeArch = Math.sin(frac * Math.PI * 0.82);
      // Center-weighted rounded quiff crest peaking near front-top, tapering toward sides & back
      const centerWeight = Math.exp(-((az / 0.95) ** 2));
      const quiff = 0.014 * centerWeight * Math.sin(Math.pow(frac, 0.72) * Math.PI);
      // Soft smooth organic hair wave flutes across top crown (low amplitude -> smooth specular sheen, no crease lines)
      const smoothFlow = 0.0018 * (Math.cos((az - 0.12) * 7) + 0.5 * Math.cos(az * 13)) * fadeIn * (1 - frac * 0.45);
      return 0.0035 + fadeIn * (0.0115 * domeArch + quiff) + smoothFlow;
    },
  });

  // Natural off-center comma part: one sleek outward sweeping C-curl + tiny side tuck (no V cross!)
  for (const [pts, w, t] of [
    [[new T.Vector3(0.020, 0.168, 0.088), new T.Vector3(0.044, 0.140, 0.109), new T.Vector3(0.056, 0.106, 0.098)], 0.013, 0.0068],
    [[new T.Vector3(-0.028, 0.162, 0.084), new T.Vector3(-0.056, 0.136, 0.098), new T.Vector3(-0.072, 0.108, 0.082)], 0.011, 0.0058],
  ]) {
    skull.clampClear(pts[1], 0.0055);
    skull.clampClear(pts[2], 0.0035);
    addHairStrand(col, pts, { segs: 10, width: w, thick: t, taperPower: 0.8, rootFraction: 0.9, backBias: 0.85 });
  }

  return [{ name: 'hair_slick', materialIndex: 0, ...finalizePart(col, { radialBlend: 0.42 }) }];
}

/* ---------- 3. Fluffy Curly Crop (curly - 蓬松微卷) ---------- */
function buildCurly() {
  const rng = makeRng(88421);
  const col = buildPartCollector();

  const hairlineEl = az => {
    const ad = Math.abs(az);
    const front = 0.14 * (1 - Math.min(1, ad / 0.85));
    const earArch = 0.03 * Math.exp(-(((ad - 1.50) / 0.40) ** 2));
    const backDip = -0.60 * Math.max(0, (ad - 1.75) / (Math.PI - 1.75));
    return front + earArch + backDip;
  };
  // Sculpted organic wavy volumetric hair cloud (multi-harmonic curly ripples on dome, ZERO grape spheres!)
  addScalpCap(col, {
    naz: 64,
    nel: 28,
    hairlineEl,
    offsetFn: (az, el, frac) => {
      const env = Math.sin(Math.pow(frac, 0.72) * Math.PI * 0.88);
      const bigWave = 0.0055 * Math.cos(az * 5 + el * 4.5) + 0.0042 * Math.sin(az * 7 - el * 6.0);
      const midCurl = 0.0030 * Math.cos(az * 11 + el * 9.0) * env;
      const baseVol = 0.015 + 0.008 * env;
      return baseVol + (bigWave + midCurl) * (0.35 + 0.65 * env);
    },
  });

  // Clean non-crossing curled fringe & temple locks (all flowing coherently without criss-cross lines)
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const az = -0.86 + t * 1.72;
    const sweep = az >= 0 ? 0.05 : -0.05;
    const tipEl = 0.02 + 0.04 * (1 - Math.abs(az)) + 0.03 * rng();
    const pts = strandPath([
      [az, 0.62, 0.004],
      [az + sweep * 0.5, 0.34, 0.020],
      [az + sweep, 0.16, 0.019],
      [az + sweep * 1.35, tipEl, 0.009],
    ]);
    addHairStrand(col, pts, {
      segs: 10,
      width: 0.0185,
      thick: 0.0098,
      taperPower: 0.7,
      rootFraction: 0.95,
      backBias: 0.9,
    });
  }

  // Coherent soft nape curl fringe tucked smoothly out of the lower back cap
  for (let i = 0; i < 10; i++) {
    const s = (i / 9) * 2 - 1;
    const az = Math.PI - s * 1.38;
    const pts = strandPath([
      [az, 0.10, 0.004],
      [az + s * 0.04, -0.22, 0.013],
      [az + s * 0.02, -0.54 - 0.05 * (1 - Math.abs(s)), 0.0075],
    ]);
    addHairStrand(col, pts, {
      segs: 9,
      width: 0.019,
      thick: 0.0092,
      taperPower: 0.72,
      rootFraction: 0.95,
      backBias: 0.9,
    });
  }

  return [{ name: 'hair_curly', materialIndex: 0, ...finalizePart(col, { radialBlend: 0.5 }) }];
}

/* ---------- 4. Top-Knot Man Bun (bun - 潮流丸子头 + 发圈) ---------- */
function buildBun() {
  const rng = makeRng(51903);
  const hairCol = buildPartCollector();
  const bandCol = buildPartCollector();

  const bunBase = new T.Vector3(0, 0.193, -0.036);
  const bunCenter = new T.Vector3(0, 0.214, -0.046);

  const hairlineEl = az => {
    const ad = Math.abs(az);
    const front = 0.24 * (1 - Math.min(1, ad / 1.02));
    const earArch = 0.07 * Math.exp(-(((ad - 1.48) / 0.38) ** 2));
    const backTrim = -0.44 * Math.max(0, (ad - 1.88) / (Math.PI - 1.88));
    return front + earArch + backTrim;
  };
  addScalpCap(hairCol, {
    naz: 52,
    nel: 22,
    hairlineEl,
    offsetFn: (az, el, frac) => 0.0042 + 0.0038 * Math.sin(frac * Math.PI * 0.7) + 0.0008 * Math.cos(az * 10) * Math.sin(frac * Math.PI),
  });

  for (const side of [-1, 1]) {
    const p0 = skull.skullPoint(side * 0.86, 0.32, 0.004);
    const p1 = new T.Vector3(side * 0.078, 0.106, 0.070);
    const p2 = new T.Vector3(side * 0.082, 0.062, 0.056);
    skull.clampClear(p1, 0.003, true);
    skull.clampClear(p2, 0.003, true);
    addHairStrand(hairCol, [p0, p1, p2], { segs: 9, width: 0.0085, thick: 0.0048, taperPower: 0.82, backBias: 0.75 });
  }

  addEllipsoid(hairCol, bunCenter, 0.037, 0.031, 0.036, 24, 14);
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2;
    const a1 = a0 + 1.15;
    const a2 = a0 + 2.25;
    const rOuter = 0.035 + 0.003 * rng();
    const wrap = [
      new T.Vector3(bunCenter.x + Math.sin(a0) * 0.022, bunBase.y + 0.006, bunCenter.z + Math.cos(a0) * 0.022),
      new T.Vector3(bunCenter.x + Math.sin(a1) * rOuter, bunCenter.y + 0.004 * Math.sin(i), bunCenter.z + Math.cos(a1) * rOuter),
      new T.Vector3(bunCenter.x + Math.sin(a2) * 0.020, bunCenter.y + 0.024, bunCenter.z + Math.cos(a2) * 0.020),
    ];
    addHairStrand(hairCol, wrap, {
      segs: 10, width: 0.013, thick: 0.007, taperPower: 0.65, rootFraction: 0.9, backBias: 0.85, minClear: 0, keepAboveEyes: false,
    });
  }
  for (const [dx, dy, dz] of [[0.018, 0.024, -0.055], [-0.018, 0.018, -0.057], [0.002, 0.035, -0.048]]) {
    const p0 = bunCenter.clone();
    const p1 = bunCenter.clone().add(new T.Vector3(dx * 0.6, dy * 0.55, dz * 0.6));
    const p2 = bunCenter.clone().add(new T.Vector3(dx, dy - 0.010, dz));
    addHairStrand(hairCol, [p0, p1, p2], {
      segs: 9, width: 0.011, thick: 0.006, taperPower: 0.84, minClear: 0, keepAboveEyes: false,
    });
  }

  const tieNormal = bunCenter.clone().sub(bunBase).normalize();
  const tieQuat = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), tieNormal);
  const tieCenter = bunBase.clone().lerp(bunCenter, 0.25);
  const segU = 28, segV = 12, R = 0.0255, rTube = 0.0075;
  const rings = [];
  const pTmp = new T.Vector3();
  for (let u = 0; u < segU; u++) {
    const th = (u / segU) * Math.PI * 2;
    const ripple = 1 + 0.08 * Math.sin(u * 4);
    const ring = [];
    for (let v = 0; v < segV; v++) {
      const ph = (v / segV) * Math.PI * 2;
      const rad = R + rTube * ripple * Math.cos(ph);
      pTmp.set(rad * Math.sin(th), rTube * ripple * Math.sin(ph), rad * Math.cos(th)).applyQuaternion(tieQuat).add(tieCenter);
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
    { name: 'hair_bun_1', materialIndex: 0, ...finalizePart(hairCol, { center: CRANIUM_CENTER, radialBlend: 0.4 }) },
    { name: 'hair_bun_2', materialIndex: 2, ...finalizePart(bandCol, { center: tieCenter, radialBlend: 0.25 }) },
  ];
}

/* ---------- 5. Streetwear Baseball Cap + Peeking Hair (cap - 街头棒球帽) ---------- */
function buildBaseballCap() {
  const rng = makeRng(70391);
  const capCol = buildPartCollector();
  const hairCol = buildPartCollector();

  // Structured 6-panel baseball cap crown with rear snapback cutout
  const naz = 54, nel = 16;
  const bandY = az => {
    const ad = Math.abs(az);
    // Slightly higher over front visor brow, dipping gently above temples, arching up for rear snapback opening
    const front = 0.114;
    const side = 0.105;
    const back = 0.106;
    let y = front * (1 - Math.min(1, ad / 1.2)) + side * Math.min(1, ad / 1.2);
    if (ad > 1.8) y = side + (back - side) * Math.min(1, (ad - 1.8) / 0.8);
    // Semicircular snapback cutout at rear |az| > 2.58 rad
    if (ad > 2.58) {
      const u = Math.min(1, (ad - 2.58) / (Math.PI - 2.58));
      y += 0.036 * Math.cos(u * Math.PI * 0.5) * 0 + 0.036 * Math.sin(u * Math.PI * 0.5);
    }
    return y;
  };
  const capOffset = (az, el, frac) => {
    // 6 subtle vertical panel ribs every 60 degrees
    const seam = 0.0014 * Math.exp(-(((Math.sin((az + Math.PI / 6) * 3)) / 0.14) ** 2)) * (1 - frac * 0.5);
    // Structured taller front dome so cap keeps crisp streetwear shape
    const frontDome = 0.0045 * Math.max(0, Math.cos(az)) * Math.sin(frac * Math.PI * 0.85);
    return 0.0085 + 0.003 * Math.sin(frac * Math.PI * 0.7) + seam + frontDome;
  };

  const outRings = [], inRings = [];
  const capCenter = new T.Vector3(0, 0.115, 0.006);
  const apexY = skull.skullPoint(0, Math.PI / 2, 0.0115).y;
  const topOut = capCol.addVertex(0, apexY, 0.006);
  const topIn = capCol.addVertex(0, apexY - 0.004, 0.006);

  for (let r = 0; r < nel; r++) {
    const frac = r / (nel - 1);
    const ringOut = [], ringIn = [];
    for (let a = 0; a < naz; a++) {
      const az = -Math.PI + (a / naz) * Math.PI * 2;
      const by = bandY(az);
      const basePt = new T.Vector3(Math.sin(az) * 0.09, by - CRANIUM_CENTER.y, Math.cos(az) * 0.09);
      const el0 = Math.asin(Math.max(-0.5, Math.min(0.8, basePt.y / basePt.length())));
      const el = el0 + (Math.PI * 0.488 - el0) * frac;
      const off = capOffset(az, el, frac);
      const po = skull.skullPoint(az, el, off);
      const pi = skull.skullPoint(az, el, off - 0.0038);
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

  // Crown top squatchee button
  addEllipsoid(capCol, new T.Vector3(0, apexY + 0.0022, 0.006), 0.009, 0.0042, 0.009, 16, 8);

  // Rear snapback strap bridging the back U-cutout
  const strapSegs = 12;
  const strapThick = 0.0032, strapH = 0.011;
  const sRings = [];
  for (let s = 0; s <= strapSegs; s++) {
    const u = s / strapSegs;
    const az = Math.PI - 0.62 + u * 1.24;
    const baseEl = 0.04;
    const pMid = skull.skullPoint(az, baseEl, 0.0085);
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

  // Curved Baseball Cap Visor / Brim extending smoothly from front rim
  const nu = 26, nv = 10;
  const vTop = [], vBot = [];
  for (let iv = 0; iv <= nv; iv++) {
    const v = iv / nv; // 0 = attached under crown rim, 1 = curved front tip edge
    const rowT = [], rowB = [];
    for (let iu = 0; iu <= nu; iu++) {
      const u = (iu / nu) * 2 - 1; // -1..+1 left to right
      const az = u * 1.06;
      const rootEl = 0.11;
      const rootPt = skull.skullPoint(az, rootEl, 0.0072);
      const reach = 0.078 * (1 - 0.52 * (u * u) * 0.65);
      const forwardShape = Math.cos(u * Math.PI * 0.46);
      const x = rootPt.x + u * 0.011 * v;
      const z = rootPt.z + v * reach * (0.45 + 0.55 * forwardShape);
      // Curved baseball brim arch: slightly peaked center, dipping laterally + slight downward tilt
      const archY = -0.020 * (u * u) * v - 0.011 * v + 0.0035 * Math.sin(v * Math.PI * 0.7);
      const y = rootPt.y + archY;
      const th = 0.0024 * (1 - 0.25 * v);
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
  // Stitch front and side edges of brim
  for (let iu = 0; iu < nu; iu++) {
    capCol.addQuad(vTop[nv][iu], vBot[nv][iu], vBot[nv][iu + 1], vTop[nv][iu + 1]);
    capCol.addQuad(vBot[0][iu], vTop[0][iu], vTop[0][iu + 1], vBot[0][iu + 1]);
  }
  for (let iv = 0; iv < nv; iv++) {
    capCol.addQuad(vTop[iv][0], vBot[iv][0], vBot[iv + 1][0], vTop[iv + 1][0]);
    capCol.addQuad(vBot[iv][nu], vTop[iv][nu], vTop[iv + 1][nu], vBot[iv + 1][nu]);
  }

  // Hair underneath the baseball cap: smooth lower hairline base tucked inside crown (clear of visor!)
  addScalpCap(hairCol, {
    naz: 46,
    nel: 14,
    hairlineEl: az => {
      const ad = Math.abs(az);
      if (ad < 1.15) return 0.17;
      const earArch = 0.05 * Math.exp(-(((ad - 1.50) / 0.36) ** 2));
      const back = -0.60 * Math.max(0, (ad - 1.70) / (Math.PI - 1.70));
      return 0.04 + earArch + back;
    },
    offsetFn: (az, el, frac) => 0.0046 * (1 - 0.3 * frac),
  });

  // Peeking temple sideburns ONLY at temples |az| > 0.70 (cleanly behind/clear of visor!)
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const az = side * (0.74 + k * 0.20);
      const pts = strandPath([
        [az, 0.20, 0.002],
        [az + side * 0.04, 0.01, 0.0065],
        [az + side * 0.02, -0.10 - k * 0.03, 0.0055],
      ]);
      addHairStrand(hairCol, pts, { segs: 9, width: 0.0115, thick: 0.0055, taperPower: 0.8, rootFraction: 0.9, backBias: 0.75 });
    }
  }

  // Smooth wider overlapping back nape locks tapering softly around neckline
  for (let i = 0; i < 10; i++) {
    const s = (i / 9) * 2 - 1;
    const az = Math.PI - s * 1.25;
    const pts = strandPath([
      [az, 0.14, 0.004],
      [az, -0.22, 0.007],
      [az + s * 0.03, -0.58 - 0.06 * (1 - Math.abs(s)) + 0.04 * rng(), 0.0065],
    ]);
    addHairStrand(hairCol, pts, { segs: 9, width: 0.017, thick: 0.0068, taperPower: 0.68, rootFraction: 0.92, backBias: 0.8 });
  }

  return [
    { name: 'hair_cap_1', materialIndex: 2, ...finalizePart(capCol, { center: capCenter, radialBlend: 0.28 }) },
    { name: 'hair_cap_2', materialIndex: 0, ...finalizePart(hairCol, { center: CRANIUM_CENTER, radialBlend: 0.42 }) },
  ];
}

/* ---------- Assemble hair-v4.glb ---------- */
const nodes = [];
const meshes = [];
const bins = [];
const views = [];
const accessors = [];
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
  const nrmAcc = pushAccessor(part.normal, N, 'VEC3', 5126, 34962);
  const olnAcc = pushAccessor(part._oln, N, 'VEC3', 5126, 34962);
  const idxComp = part.indices instanceof Uint32Array ? 5125 : 5123;
  const idxAcc = pushAccessor(part.indices, part.indices.length, 'SCALAR', idxComp, 34963);
  return {
    attributes: { POSITION: posAcc, NORMAL: nrmAcc, _OLN: olnAcc },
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

const styleBuilds = [
  ['hair_spiky', extractExistingStyle('hair_spiky')],
  ['hair_mid', extractExistingStyle('hair_mid')],
  ['hair_beanie', extractExistingStyle('hair_beanie')],
  ['hair_wolf', buildWolf()],
  ['hair_slick', buildSlick()],
  ['hair_curly', buildCurly()],
  ['hair_bun', buildBun()],
  ['hair_cap', buildBaseballCap()],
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
];

const doc = {
  asset: { version: '2.0', generator: 'Pose Studio stylized hair builder' },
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
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `Non-finite vertex in ${o.name}`);
    if (!['spiky', 'mid', 'beanie'].includes(style)) {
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

assert.deepEqual([...foundStyles.keys()].sort(), ['beanie', 'bun', 'cap', 'curly', 'mid', 'slick', 'spiky', 'wolf']);

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, outData);
console.log('Generated:', outputPath, (outData.length / 1024).toFixed(1) + ' KB');
for (const [k, v] of foundStyles) console.log(' ', k.padEnd(8), v.verts, 'verts,', v.tris, 'tris');
