// node tools/wardrobe/build-footwear.mjs
// Generates high-tops.glb, chunky-runners.glb, and boots.glb in site/model/wardrobe/
// sharing coach-v6j.glb's 56-bone skeleton, corrToe morphs, and sneaker-trim/upper/sole materials.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const vendor = s => new URL('../../site/vendor/' + s, import.meta.url).href;
registerHooks({
  resolve(s, c, next) {
    return s === 'three' ? { url: vendor('three.module.min.js'), shortCircuit: true } : next(s, c);
  },
});

const [T, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
  import(vendor('three.module.min.js')),
  import(vendor('addons/GLTFLoader.js')),
  import(vendor('addons/meshopt_decoder.module.js')),
]);

const INPUT = 'site/model/coach-v6j.glb';
const OUT_DIR = 'site/model/wardrobe';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const { scene, parser } = await loader.parseAsync(new Uint8Array(fs.readFileSync(INPUT)).buffer, '');
scene.updateMatrixWorld(true);

const source = parser.json;
const cfg = source.extras.jointFix.corrToe;
assert.deepEqual(cfg.prims, [5, 6, 7]);
assert.equal(cfg.targets.length, 2);

const srcMeshes = new Map();
scene.traverse(o => {
  if (o.isSkinnedMesh) srcMeshes.set(parser.associations.get(o).primitives, o);
});
for (const pi of cfg.prims) assert.equal(srcMeshes.get(pi)?.material?.name, 'shoe');

const baseSkeleton = srcMeshes.get(5).skeleton;
const boneIndex = name => {
  const idx = baseSkeleton.bones.findIndex(b => b.name === name);
  assert.ok(idx >= 0, `Missing bone ${name}`);
  return idx;
};

const bindAccessor = await parser.getDependency('accessor', source.skins[0].inverseBindMatrices);
const ease = t => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

// Foot reference geometry (left foot x > 0 in canonical rest space, meters):
// Bare ankle/calf X:[0.052..0.115], Z:[-0.055..0.046] across y=0.08..0.22
const FOOT_CX = 0.083;
const SOLE_MID_Z = 0.060;

function ankleWeights(side, y) {
  const shinBone = boneIndex(`${side}Shin`);
  const footBone = boneIndex(`${side}Foot`);
  const shinW = ease((y - 0.082) / 0.058);
  const wShin = Math.round(255 * shinW);
  const wFoot = 255 - wShin;
  const dqs = 0.85 * 4 * shinW * (1 - shinW);
  if (wShin === 0) return { j: [footBone, 0, 0, 0], w: [255, 0, 0, 0], dqs: 0 };
  if (wFoot === 0) return { j: [shinBone, 0, 0, 0], w: [255, 0, 0, 0], dqs: 0 };
  return { j: [footBone, shinBone, 0, 0], w: [wFoot, wShin, 0, 0], dqs };
}

class PartBuilder {
  constructor(srcMesh) {
    this.srcMesh = srcMesh;
    this.g = srcMesh.geometry;
    this.a = this.g.attributes;
    this.M = srcMesh.skeleton.bones[0].matrixWorld
      .clone()
      .multiply(srcMesh.skeleton.boneInverses[0])
      .multiply(srcMesh.bindMatrix);
    this.inv = this.M.clone().invert();
    this.normMat = new T.Matrix3().getNormalMatrix(this.inv);
    this.positions = [];
    this.normals = [];
    this.joints = [];
    this.weights = [];
    this.dqs = [];
    this.deltas = cfg.targets.map(() => []);
    this.indices = [];
    this.worldOrig = [];
    const count = this.a.position.count;
    const v = new T.Vector3();
    for (let i = 0; i < count; i++) {
      this.worldOrig.push(v.fromBufferAttribute(this.a.position, i).applyMatrix4(this.M).clone());
    }
  }

  addBaseVertices(transformFn, tongueWeightsFn = null) {
    const count = this.a.position.count;
    const v = new T.Vector3();
    const n = new T.Vector3();
    for (let i = 0; i < count; i++) {
      const wPos = transformFn ? transformFn(this.worldOrig[i], i) : this.worldOrig[i].clone();
      const lPos = wPos.clone().applyMatrix4(this.inv);
      this.positions.push(lPos.x, lPos.y, lPos.z);
      n.fromBufferAttribute(this.a.normal, i);
      this.normals.push(n.x, n.y, n.z);

      let j = [0, 1, 2, 3].map(k => Math.round(this.a.skinIndex.getComponent(i, k)));
      let w = [0, 1, 2, 3].map(k => Math.round(this.a.skinWeight.getComponent(i, k) * 255));
      // Ensure exact sum 255
      const sum = w[0] + w[1] + w[2] + w[3];
      if (sum !== 255) w[0] += 255 - sum;
      let dqsVal = this.a._dqs ? this.a._dqs.getX(i) : 0;

      if (tongueWeightsFn) {
        const res = tongueWeightsFn(this.worldOrig[i], j, w, dqsVal);
        if (res) {
          j = res.j;
          w = res.w;
          dqsVal = res.dqs;
        }
      }
      this.joints.push(...j);
      this.weights.push(...w);
      this.dqs.push(dqsVal);

      for (let t = 0; t < cfg.targets.length; t++) {
        const attr = this.g.morphAttributes.position[cfg.offset + t];
        v.fromBufferAttribute(attr, i);
        this.deltas[t].push(v.x, v.y, v.z);
      }
    }
    this.indices.push(...this.g.index.array);
  }

  addBorrowedVert(srcIdx, worldPos, worldNormal) {
    const lPos = worldPos.clone().applyMatrix4(this.inv);
    const lNrm = worldNormal.clone().applyMatrix3(this.normMat).normalize();
    const idx = this.positions.length / 3;
    this.positions.push(lPos.x, lPos.y, lPos.z);
    this.normals.push(lNrm.x, lNrm.y, lNrm.z);
    const j = [0, 1, 2, 3].map(k => this.joints[srcIdx * 4 + k]);
    const w = [0, 1, 2, 3].map(k => this.weights[srcIdx * 4 + k]);
    this.joints.push(...j);
    this.weights.push(...w);
    this.dqs.push(this.dqs[srcIdx]);
    for (let t = 0; t < cfg.targets.length; t++) {
      this.deltas[t].push(
        this.deltas[t][srcIdx * 3],
        this.deltas[t][srcIdx * 3 + 1],
        this.deltas[t][srcIdx * 3 + 2]
      );
    }
    return idx;
  }

  addProcVert(worldPos, worldNormal, skinInfo) {
    const lPos = worldPos.clone().applyMatrix4(this.inv);
    const lNrm = worldNormal.clone().applyMatrix3(this.normMat).normalize();
    const idx = this.positions.length / 3;
    this.positions.push(lPos.x, lPos.y, lPos.z);
    this.normals.push(lNrm.x, lNrm.y, lNrm.z);
    this.joints.push(...skinInfo.j);
    this.weights.push(...skinInfo.w);
    this.dqs.push(skinInfo.dqs ?? 0);
    for (let t = 0; t < cfg.targets.length; t++) {
      this.deltas[t].push(0, 0, 0);
    }
    return idx;
  }

  addTri(a, b, c) {
    const pa = new T.Vector3(this.positions[a * 3], this.positions[a * 3 + 1], this.positions[a * 3 + 2]);
    const pb = new T.Vector3(this.positions[b * 3], this.positions[b * 3 + 1], this.positions[b * 3 + 2]);
    const pc = new T.Vector3(this.positions[c * 3], this.positions[c * 3 + 1], this.positions[c * 3 + 2]);
    const fn = pb.clone().sub(pa).cross(pc.clone().sub(pa));
    const na = new T.Vector3(this.normals[a * 3], this.normals[a * 3 + 1], this.normals[a * 3 + 2]);
    if (fn.dot(na) >= 0) this.indices.push(a, b, c);
    else this.indices.push(a, c, b);
  }

  addQuad(a, b, c, d, outwardDir = null) {
    if (outwardDir) {
      const pa = new T.Vector3(this.positions[a * 3], this.positions[a * 3 + 1], this.positions[a * 3 + 2]).applyMatrix4(this.M);
      const pb = new T.Vector3(this.positions[b * 3], this.positions[b * 3 + 1], this.positions[b * 3 + 2]).applyMatrix4(this.M);
      const pc = new T.Vector3(this.positions[c * 3], this.positions[c * 3 + 1], this.positions[c * 3 + 2]).applyMatrix4(this.M);
      const fn = pb.clone().sub(pa).cross(pc.clone().sub(pa));
      if (fn.dot(outwardDir) >= 0) {
        this.indices.push(a, b, c, a, c, d);
      } else {
        this.indices.push(a, c, b, a, d, c);
      }
      return;
    }
    this.addTri(a, b, c);
    this.addTri(a, c, d);
  }
}

function addThickShaft(pb, side, rings, nSeg = 32) {
  // rings: array of { y, backY?, cx, cz, rxOut, rzOut, rxIn, rzIn } ordered bottom -> top.
  // Builds closed outer wall + rounded top lip + inner lining tucked down + closed bottom floor.
  const sgn = side === 'left' ? 1 : -1;
  const cxOf = r => sgn * r.cx;

  // Compute profile loop points around the cross-section wall:
  // bottom-in -> outer bottom -> ... -> outer top -> rounded lip -> inner top -> ... -> inner bottom -> close to bottom-in
  const prof = [];
  // Outer profile bottom to top
  for (let i = 0; i < rings.length; i++) {
    prof.push({ ring: rings[i], side: 'out', extraY: 0, shrink: 0 });
  }
  // Rounded top collar lip (outer -> mid -> inner)
  const top = rings[rings.length - 1];
  prof.push({ ring: top, side: 'lipMid', extraY: 0.0028, shrink: 0.5 });
  // Inner profile top down to deep inside
  for (let i = rings.length - 1; i >= 0; i--) {
    prof.push({ ring: rings[i], side: 'in', extraY: 0, shrink: 1 });
  }

  const ringGrid = [];
  for (let p = 0; p < prof.length; p++) {
    const { ring, side: pSide, extraY, shrink } = prof[p];
    const row = [];
    for (let j = 0; j < nSeg; j++) {
      const ang = (j / nSeg) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang); // ca: X, sa: Z (sa < 0 is back heel)
      const rx = ring.rxOut * (1 - shrink) + ring.rxIn * shrink;
      const rz = ring.rzOut * (1 - shrink) + ring.rzIn * shrink;
      const x = cxOf(ring) + ca * rx;
      const z = ring.cz + sa * rz;
      const backFactor = ease((-sa - 0.15) / 0.85);
      const y = (ring.backY != null ? ring.y * (1 - backFactor) + ring.backY * backFactor : ring.y) + extraY;
      const pos = new T.Vector3(x, y, z);

      let nrm;
      if (pSide === 'lipMid') {
        nrm = new T.Vector3(ca * 0.25, 1, sa * 0.25).normalize();
      } else if (pSide === 'out') {
        nrm = new T.Vector3(ca / rx, 0.04, sa / rz).normalize();
      } else {
        nrm = new T.Vector3(-ca / rx, 0.02, -sa / rz).normalize();
      }
      row.push({ idx: pb.addProcVert(pos, nrm, ankleWeights(side, y)), pos });
    }
    ringGrid.push(row);
  }

  for (let p = 0; p < prof.length; p++) {
    const nextP = (p + 1) % prof.length;
    const r0 = ringGrid[p], r1 = ringGrid[nextP];
    for (let j = 0; j < nSeg; j++) {
      const nj = (j + 1) % nSeg;
      const a = r0[j], b = r0[nj], c = r1[nj], d = r1[j];
      const mid = a.pos.clone().add(b.pos).add(c.pos).add(d.pos).multiplyScalar(0.25);
      const ringRef = prof[p].ring;
      let outDir;
      if (p === prof.length - 1) {
        outDir = new T.Vector3(0, -1, 0);
      } else if (prof[p].side === 'lipMid' || prof[nextP].side === 'lipMid') {
        outDir = new T.Vector3(mid.x - cxOf(ringRef), 0.035, mid.z - ringRef.cz).normalize();
      } else if (prof[p].side === 'out') {
        outDir = new T.Vector3(mid.x - cxOf(ringRef), 0, mid.z - ringRef.cz).normalize();
      } else {
        outDir = new T.Vector3(cxOf(ringRef) - mid.x, 0, ringRef.cz - mid.z).normalize();
      }
      pb.addQuad(a.idx, b.idx, c.idx, d.idx, outDir);
    }
  }
}

function addSolidBox(pb, side, { cx, cz, y0, y1, hx, hz, tiltZ = 0, insetBottom = 0, bevelTop = 0.002 }) {
  // Adds a seated 3D block with smooth vertical taper/bevel and foot-shin ankle skinning.
  const sgn = side === 'left' ? 1 : -1;
  const centerX = sgn * cx;
  const nH = 4, nSeg = 16;
  const rows = [];
  for (let iy = 0; iy <= nH; iy++) {
    const v = iy / nH;
    const y = y0 + (y1 - y0) * v;
    const topPinch = v > 0.8 ? (1 - 0.14 * ((v - 0.8) / 0.2)) : 1;
    const botPinch = v < 0.15 ? (1 - insetBottom * (1 - v / 0.15)) : 1;
    const sx = hx * topPinch * botPinch;
    const sz = hz * topPinch * botPinch;
    const zShift = tiltZ * v;
    const row = [];
    for (let k = 0; k < nSeg; k++) {
      const th = (k / nSeg) * Math.PI * 2;
      // Squircle shape (exponent 0.55) for crisp stitched leather/strap feel
      const ca = Math.cos(th), sa = Math.sin(th);
      const px = centerX + Math.sign(ca) * Math.pow(Math.abs(ca), 0.55) * sx;
      const pz = cz + zShift + Math.sign(sa) * Math.pow(Math.abs(sa), 0.55) * sz;
      const pos = new T.Vector3(px, y + (iy === nH ? bevelTop * 0.2 : 0), pz);
      const nrm = new T.Vector3(ca, iy === nH ? 0.55 : iy === 0 ? -0.55 : 0, sa).normalize();
      row.push({ idx: pb.addProcVert(pos, nrm, ankleWeights(side, y)), pos });
    }
    rows.push(row);
  }
  const skinBot = ankleWeights(side, y0), skinTop = ankleWeights(side, y1);
  const botCenter = pb.addProcVert(new T.Vector3(centerX, y0, cz), new T.Vector3(0, -1, 0), skinBot);
  const topCenter = pb.addProcVert(new T.Vector3(centerX, y1 + bevelTop * 0.2, cz + tiltZ), new T.Vector3(0, 1, 0), skinTop);

  for (let iy = 0; iy < nH; iy++) {
    const r0 = rows[iy], r1 = rows[iy + 1];
    for (let k = 0; k < nSeg; k++) {
      const nk = (k + 1) % nSeg;
      const mid = r0[k].pos.clone().add(r0[nk].pos).add(r1[nk].pos).add(r1[k].pos).multiplyScalar(0.25);
      const outDir = new T.Vector3(mid.x - centerX, 0, mid.z - (cz + tiltZ * (iy / nH))).normalize();
      pb.addQuad(r0[k].idx, r0[nk].idx, r1[nk].idx, r1[k].idx, outDir);
    }
  }
  // Caps
  for (let k = 0; k < nSeg; k++) {
    const nk = (k + 1) % nSeg;
    // Top cap
    {
      const a = rows[nH][k], b = rows[nH][nk];
      const fn = b.pos.clone().sub(a.pos).cross(new T.Vector3(centerX, y1, cz + tiltZ).sub(a.pos));
      if (fn.y >= 0) pb.indices.push(a.idx, b.idx, topCenter);
      else pb.indices.push(a.idx, topCenter, b.idx);
    }
    // Bottom cap
    {
      const a = rows[0][k], b = rows[0][nk];
      const fn = b.pos.clone().sub(a.pos).cross(new T.Vector3(centerX, y0, cz).sub(a.pos));
      if (fn.y <= 0) pb.indices.push(a.idx, b.idx, botCenter);
      else pb.indices.push(a.idx, botCenter, b.idx);
    }
  }
}

function addCurvedShellArc(pb, side, { cx = FOOT_CX, cz = -0.020, rInnerX, rOuterX, rInnerZ, rOuterZ, y0, y1, angStart, angEnd, nAng = 20, nH = 3 }) {
  // Adds a solid curved arc cuff/panel (e.g. heel stabilizer, ankle collar strap, boot lace placket)
  const sgn = side === 'left' ? 1 : -1;
  const xCenter = sgn * cx;
  const grid = []; // [step around cross-section][ang]
  // Loop cross section: out-bottom -> out-top -> in-top -> in-bottom
  const cross = [];
  for (let iy = 0; iy <= nH; iy++) cross.push({ t: iy / nH, outer: true });
  for (let iy = nH; iy >= 0; iy--) cross.push({ t: iy / nH, outer: false });

  for (let c = 0; c < cross.length; c++) {
    const { t, outer } = cross[c];
    const y = y0 + (y1 - y0) * t;
    const rx = outer ? rOuterX : rInnerX;
    const rz = outer ? rOuterZ : rInnerZ;
    const row = [];
    for (let j = 0; j <= nAng; j++) {
      const a = angStart + (angEnd - angStart) * (j / nAng);
      const ca = Math.cos(a), sa = Math.sin(a);
      const x = xCenter + sgn * ca * rx;
      const z = cz + sa * rz;
      const pos = new T.Vector3(x, y, z);
      const nrm = outer
        ? new T.Vector3(sgn * ca / rx, 0, sa / rz).normalize()
        : new T.Vector3(-sgn * ca / rx, 0, -sa / rz).normalize();
      row.push({ idx: pb.addProcVert(pos, nrm, ankleWeights(side, y)), pos, x, y, z });
    }
    grid.push(row);
  }

  for (let c = 0; c < cross.length; c++) {
    const nc = (c + 1) % cross.length;
    for (let j = 0; j < nAng; j++) {
      const a = grid[c][j], b = grid[c][j + 1], cc = grid[nc][j + 1], d = grid[nc][j];
      const mid = a.pos.clone().add(b.pos).add(cc.pos).add(d.pos).multiplyScalar(0.25);
      let outDir;
      if (c === nH) outDir = new T.Vector3(0, 1, 0);
      else if (c === cross.length - 1) outDir = new T.Vector3(0, -1, 0);
      else if (cross[c].outer) outDir = new T.Vector3(mid.x - xCenter, 0, mid.z - cz).normalize();
      else outDir = new T.Vector3(xCenter - mid.x, 0, cz - mid.z).normalize();
      pb.addQuad(a.idx, b.idx, cc.idx, d.idx, outDir);
    }
  }
  // Cap start and end angular faces (skip for closed 360 loops)
  if (Math.abs(angEnd - angStart) < Math.PI * 1.99) {
    for (const [j, signTangent] of [[0, -1], [nAng, 1]]) {
      const ang = angStart + (angEnd - angStart) * (j / nAng);
      const tangent = new T.Vector3(-sgn * Math.sin(ang) * signTangent, 0, Math.cos(ang) * signTangent).normalize();
      for (let iy = 0; iy < nH; iy++) {
        const outB = grid[iy][j], outT = grid[iy + 1][j];
        const inB = grid[cross.length - 1 - iy][j], inT = grid[cross.length - 2 - iy][j];
        pb.addQuad(outB.idx, outT.idx, inT.idx, inB.idx, tangent);
      }
    }
  }
}

function addLoopTab(pb, side, { cx = FOOT_CX, z0, z1, y0, y1, halfW = 0.008, thick = 0.0045 }) {
  // Rear pull-tab / boot strap loop anchored firmly inside collar wall
  addSolidBox(pb, side, {
    cx, cz: (z0 + z1) * 0.5, y0, y1,
    hx: halfW, hz: Math.abs(z1 - z0) * 0.5 + thick, tiltZ: -0.006, bevelTop: 0.003,
  });
}

function extrudeSole(pb, profileFn, shellFn) {
  const g = pb.g;
  const world = pb.worldOrig.map((p, i) => (shellFn ? shellFn(p, i) : p.clone()));
  const keys = world.map(p => p.toArray().map(v => Math.round(v * 1e5)).join(','));
  const edges = new Map();
  const idx = pb.indices;
  for (let t = 0; t < g.index.count; t += 3) {
    for (let j = 0; j < 3; j++) {
      const i = idx[t + j], h = idx[t + (j + 1) % 3];
      const k = [keys[i], keys[h]].sort().join(':');
      const edge = edges.get(k) ?? { i, h, count: 0 };
      edge.count++;
      edges.set(k, edge);
    }
  }
  const perimeter = [...edges.values()].filter(e => e.count === 1);
  assert.equal(perimeter.length, 344, 'Unexpected sole perimeter');

  const average = new Map();
  for (const { i, h } of perimeter) {
    const p = world[i], q = world[h];
    const n = new T.Vector3(q.z - p.z, 0, p.x - q.x).normalize();
    const radial = new T.Vector3((p.x + q.x) / 2 - Math.sign(p.x) * FOOT_CX, 0, (p.z + q.z) / 2 - SOLE_MID_Z);
    if (n.dot(radial) < 0) n.negate();
    for (const key of [keys[i], keys[h]]) {
      if (!average.has(key)) average.set(key, new T.Vector3());
      average.get(key).add(n);
    }
  }
  for (const n of average.values()) n.normalize();

  for (const { i, h } of perimeter) {
    const p = world[i], q = world[h];
    const radial = new T.Vector3((p.x + q.x) / 2 - Math.sign(p.x) * FOOT_CX, 0, (p.z + q.z) / 2 - SOLE_MID_Z);
    const out = new T.Vector3(q.z - p.z, 0, p.x - q.x).normalize();
    if (out.dot(radial) < 0) out.negate();

    const profI = profileFn(p, average.get(keys[i]));
    const profH = profileFn(q, average.get(keys[h]));
    for (let k = 1; k < profI.length; k++) {
      const [d0i, y0i] = profI[k - 1], [d1i, y1i] = profI[k];
      const [d0h, y0h] = profH[k - 1], [d1h, y1h] = profH[k];
      const avgY = ((y1i - y0i) + (y1h - y0h)) * 0.5;
      const avgD = ((d1i - d0i) + (d1h - d0h)) * 0.5;
      const n = out.clone().multiplyScalar(avgY);
      n.y = -avgD;
      if (n.lengthSq() < 1e-10) n.copy(out);
      else n.normalize();

      const make = (j, pt, d, y) => {
        const pos = pt.clone().addScaledVector(average.get(keys[j]), d);
        pos.y += y;
        return pb.addBorrowedVert(j, pos, n);
      };
      const s = make(i, p, d0i, y0i), e = make(h, q, d0h, y0h);
      const u = make(h, q, d1h, y1h), t = make(i, p, d1i, y1i);
      const z = q.clone().sub(p).cross(out.clone().multiplyScalar(avgD).add(new T.Vector3(0, avgY, 0)));
      if (z.dot(n) > 0) pb.indices.push(s, e, u, s, u, t);
      else pb.indices.push(s, u, e, s, t, u);
    }
  }
}

function baseShell(p, expandX = 1.045, expandZ = 1.015) {
  const q = p.clone();
  const cx = Math.sign(q.x) * FOOT_CX;
  q.x = cx + (q.x - cx) * expandX;
  q.z = 0.055 + (q.z - 0.055) * expandZ;
  return q;
}

function tongueFactor(p) {
  const center = 1 - ease((Math.abs(Math.abs(p.x) - 0.084) - 0.024) / 0.017);
  return center * ease((p.z + 0.002) / 0.019) * ease((p.y - 0.087) / 0.024);
}

function tongueSkinFn(p) {
  const shin = Math.round(255 * 0.60 * tongueFactor(p));
  if (!shin) return null;
  const side = p.x > 0 ? 'left' : 'right';
  const f = boneIndex(side + 'Foot'), s = boneIndex(side + 'Shin');
  return { j: [f, s, 0, 0], w: [255 - shin, shin, 0, 0], dqs: 0.5 * 4 * (shin / 255) * (1 - shin / 255) };
}

function accessorPush(state, data, count, type, componentType, extra = {}, target = undefined) {
  const bufferView = state.views.push({
    buffer: 0,
    byteOffset: state.bytes,
    byteLength: data.byteLength,
    ...(target ? { target } : {}),
  }) - 1;
  const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const pad = Buffer.alloc((-b.length) & 3);
  state.bins.push(b, pad);
  state.bytes += b.length + pad.length;
  return state.acc.push({ bufferView, componentType, count, type, ...extra }) - 1;
}

async function exportFootwear({ id, meshName, parts }) {
  const rig = structuredClone(source.skins);
  const state = { bins: [], views: [], acc: [], bytes: 0 };
  rig[0].inverseBindMatrices = accessorPush(state, bindAccessor.array, bindAccessor.count, 'MAT4', 5126);

  const colors = { 'sneaker-trim': '#cf323c', 'sneaker-upper': '#f3f0ea', 'sneaker-sole': '#292a32' };
  const materials = parts.map(({ name }) => ({
    name,
    doubleSided: name === 'sneaker-upper',
    pbrMetallicRoughness: {
      baseColorFactor: [...new T.Color(colors[name]).toArray(), 1],
      metallicFactor: 0,
      roughnessFactor: 0.86,
    },
  }));

  const primitives = [];
  for (const [matIdx, { name, pb }] of parts.entries()) {
    const N = pb.positions.length / 3;
    assert.ok(N < 65536, `${id} ${name} vertex count ${N} >= 65536`);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pb.positions.length; i++) {
      const c = i % 3;
      min[c] = Math.min(min[c], pb.positions[i]);
      max[c] = Math.max(max[c], pb.positions[i]);
    }
    const toeIndices = ['leftToe', 'rightToe'].map(boneIndex);
    const shinIndices = ['leftShin', 'rightShin'].map(boneIndex);
    const toeCounts = [0, 0], shinCounts = [0, 0];
    for (let i = 0; i < N; i++) {
      const wsum = pb.weights[4 * i] + pb.weights[4 * i + 1] + pb.weights[4 * i + 2] + pb.weights[4 * i + 3];
      assert.equal(wsum, 255, `${id} ${name} v=${i} weight sum ${wsum}`);
      for (let k = 0; k < 4; k++) {
        if (!pb.weights[4 * i + k]) continue;
        const jid = pb.joints[4 * i + k];
        const ti = toeIndices.indexOf(jid); if (ti >= 0) toeCounts[ti]++;
        const si = shinIndices.indexOf(jid); if (si >= 0) shinCounts[si]++;
      }
    }
    assert.ok(toeCounts.every(n => n > 0), `${id} ${name} missing toe weights`);

    const A = (arr, type = 'VEC3', extra = {}) =>
      accessorPush(state, Float32Array.from(arr), N, type, 5126, extra, 34962);
    const attributes = {
      POSITION: A(pb.positions, 'VEC3', { min, max }),
      NORMAL: A(pb.normals),
      JOINTS_0: accessorPush(state, Uint8Array.from(pb.joints), N, 'VEC4', 5121, {}, 34962),
      WEIGHTS_0: accessorPush(state, Uint8Array.from(pb.weights), N, 'VEC4', 5121, { normalized: true }, 34962),
      _REGION: A(new Float32Array(N).fill(3), 'SCALAR'),
      _DQS: A(pb.dqs, 'SCALAR'),
    };
    const targets = cfg.targets.map((_, t) => {
      const d = pb.deltas[t];
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < d.length; i++) {
        const c = i % 3;
        lo[c] = Math.min(lo[c], d[i]);
        hi[c] = Math.max(hi[c], d[i]);
      }
      return { POSITION: A(d, 'VEC3', { min: lo, max: hi }) };
    });
    primitives.push({
      attributes,
      indices: accessorPush(state, Uint16Array.from(pb.indices), pb.indices.length, 'SCALAR', 5123, {}, 34963),
      material: matIdx,
      targets,
    });
    console.log(`  [${id}] ${name}: ${N} verts, ${pb.indices.length / 3} tris, toes=${toeCounts.join('/')}, shins=${shinCounts.join('/')}`);
  }

  const doc = {
    asset: { version: '2.0', generator: 'Pose Studio footwear pack builder' },
    scene: source.scene,
    scenes: source.scenes,
    nodes: source.nodes,
    skins: rig,
    materials,
    meshes: [{ name: meshName, primitives, weights: [0, 0], extras: { targetNames: cfg.targets.map(x => x.name) } }],
    extras: { wardrobe: { id, slot: 'footwear', correctives: { corrToe: { ...cfg, offset: 0, prims: [0, 1, 2] } } } },
    accessors: state.acc,
    bufferViews: state.views,
    buffers: [{ byteLength: state.bytes }],
  };

  const js = Buffer.from(JSON.stringify(doc));
  const pad = Buffer.alloc((-js.length) & 3, 32);
  const header = Buffer.alloc(20);
  const bin = Buffer.alloc(8);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + js.length + pad.length + state.bytes, 8);
  header.writeUInt32LE(js.length + pad.length, 12);
  header.write('JSON', 16);
  bin.writeUInt32LE(state.bytes);
  bin.write('BIN\0', 4);
  const data = Buffer.concat([header, js, pad, bin, ...state.bins]);

  // Self-verify parse & geometry bounds
  const check = await loader.parseAsync(new Uint8Array(data).buffer, '');
  check.scene.updateMatrixWorld(true);
  let checked = 0;
  let minY = Infinity;
  let hasShin = false;
  const tv = new T.Vector3();
  check.scene.traverse(o => {
    if (!o.isSkinnedMesh) return;
    assert.equal(o.morphTargetInfluences.length, 2);
    assert.deepEqual(
      o.skeleton.boneInverses.map(b => b.elements),
      baseSkeleton.boneInverses.map(b => b.elements)
    );
    const P = o.geometry.attributes.position, J = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight;
    const shins = new Set(['leftShin', 'rightShin'].map(boneIndex));
    for (let i = 0; i < P.count; i++) {
      o.getVertexPosition(i, tv).applyMatrix4(o.matrixWorld);
      if (tv.y < minY) minY = tv.y;
      for (let k = 0; k < 4; k++) if (W.getComponent(i, k) > 0 && shins.has(J.getComponent(i, k))) hasShin = true;
    }
    checked++;
  });
  assert.equal(checked, 3);
  if (id !== 'low-sneakers') assert.ok(hasShin || id === 'chunky-runners', `${id} missing shin blend`);
  assert.ok(minY >= 0.000 && minY <= 0.005, `${id} minY=${minY} out of ground contact range`);

  const outFile = path.join(OUT_DIR, `${id}.glb`);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(outFile, data);
  console.log(`=> Wrote ${outFile} (${(data.length / 1024).toFixed(1)} KB, minY=${minY.toFixed(4)}m)`);
}

// ---------------------------------------------------------------------------
// 1. HIGH-TOPS (AJ1 / Dunk style court silhouette, ~16.2cm shaft + collar wrap)
// ---------------------------------------------------------------------------
{
  const trim = new PartBuilder(srcMeshes.get(5));
  trim.addBaseVertices(p => baseShell(p, 1.045, 1.015), p => null);
  for (const side of ['left', 'right']) {
    // Bold contrast AJ1 ankle collar wrap (seated firmly around upper shaft)
    addCurvedShellArc(trim, side, {
      cx: 0.083, cz: -0.020,
      rInnerX: 0.036, rOuterX: 0.0445,
      rInnerZ: 0.044, rOuterZ: 0.0525,
      y0: 0.118, y1: 0.156,
      angStart: -Math.PI * 0.92, angEnd: Math.PI * 0.28,
      nAng: 24, nH: 3,
    });
    // Raised front eyestay panels climbing onto the ankle collar
    for (const sSide of [-1, 1]) {
      addSolidBox(trim, side, {
        cx: 0.083 + sSide * (side === 'left' ? 0.022 : -0.022),
        cz: 0.024, y0: 0.082, y1: 0.146,
        hx: 0.0095, hz: 0.017, tiltZ: -0.018, bevelTop: 0.002,
      });
    }
    // Contrast lower heel counter wrap
    addCurvedShellArc(trim, side, {
      cx: 0.083, cz: -0.024,
      rInnerX: 0.038, rOuterX: 0.0465,
      rInnerZ: 0.042, rOuterZ: 0.0525,
      y0: 0.024, y1: 0.072,
      angStart: -Math.PI * 0.96, angEnd: -Math.PI * 0.04,
      nAng: 20, nH: 2,
    });
  }

  const upper = new PartBuilder(srcMeshes.get(6));
  upper.addBaseVertices(p => {
    const q = baseShell(p, 1.045, 1.015);
    const t = tongueFactor(p);
    q.z += 0.020 * t;
    q.y += 0.026 * t; // Tall padded high-top tongue
    return q;
  }, tongueSkinFn);

  // Bare ankle at y=8..16cm: front instep reaches z=+0.046 @y10, so keep lower front rings roomy
  const hiRings = [
    { y: 0.068, cx: 0.083, cz: -0.003, rxOut: 0.042, rzOut: 0.058, rxIn: 0.033, rzIn: 0.048 },
    { y: 0.095, cx: 0.083, cz: -0.008, rxOut: 0.042, rzOut: 0.054, rxIn: 0.034, rzIn: 0.045 },
    { y: 0.125, cx: 0.083, cz: -0.015, rxOut: 0.042, rzOut: 0.049, rxIn: 0.034, rzIn: 0.041 },
    { y: 0.160, backY: 0.150, cx: 0.083, cz: -0.018, rxOut: 0.042, rzOut: 0.047, rxIn: 0.034, rzIn: 0.039 },
  ];
  for (const side of ['left', 'right']) addThickShaft(upper, side, hiRings, 32);

  const sole = new PartBuilder(srcMeshes.get(7));
  sole.addBaseVertices(p => {
    const q = baseShell(p, 1.045, 1.015);
    q.y = 0.002 + (q.y - 0.006) * 0.10;
    return q;
  });
  extrudeSole(
    sole,
    () => [[0, 0], [0.0068, 0.0045], [0.0068, 0.018], [0.0060, 0.021], [-0.006, 0.020]],
    p => {
      const q = baseShell(p, 1.045, 1.015);
      q.y = 0.002 + (q.y - 0.006) * 0.10;
      return q;
    }
  );

  await exportFootwear({
    id: 'high-tops',
    meshName: 'HighTopSneakers',
    parts: [{ name: 'sneaker-trim', pb: trim }, { name: 'sneaker-upper', pb: upper }, { name: 'sneaker-sole', pb: sole }],
  });
}

// ---------------------------------------------------------------------------
// 2. CHUNKY RUNNERS (Exaggerated wave midsole + flared heel stabilizer)
// ---------------------------------------------------------------------------
{
  const trim = new PartBuilder(srcMeshes.get(5));
  trim.addBaseVertices(p => baseShell(p, 1.06, 1.028));
  for (const side of ['left', 'right']) {
    // Flared sculpted heel stability clip
    addCurvedShellArc(trim, side, {
      cx: 0.083, cz: -0.025,
      rInnerX: 0.040, rOuterX: 0.051,
      rInnerZ: 0.044, rOuterZ: 0.063,
      y0: 0.026, y1: 0.062,
      angStart: -Math.PI * 0.94, angEnd: -Math.PI * 0.06,
      nAng: 22, nH: 3,
    });
    // Dual outer & inner sculpted midsole wave pods seated closely along the quarter
    for (const sideSign of [-1, 1]) {
      addSolidBox(trim, side, {
        cx: 0.083 + sideSign * (side === 'left' ? 0.043 : -0.043),
        cz: 0.048, y0: 0.024, y1: 0.050,
        hx: 0.0085, hz: 0.038, tiltZ: 0.005, bevelTop: 0.004,
      });
    }
    // Rear heel pull loop
    addLoopTab(trim, side, { z0: -0.072, z1: -0.054, y0: 0.086, y1: 0.126, halfW: 0.009 });
  }

  const upper = new PartBuilder(srcMeshes.get(6));
  upper.addBaseVertices(p => {
    const q = baseShell(p, 1.06, 1.028);
    // Higher sculpted sporty heel collar curve & tall tongue
    const t = tongueFactor(p);
    q.z += 0.022 * t;
    q.y += 0.026 * t;
    const rear = ease((-p.z - 0.022) / 0.045) * ease((p.y - 0.070) / 0.030);
    q.y += 0.016 * rear;
    q.z -= 0.006 * rear;
    return q;
  }, p => {
    const t = Math.max(tongueFactor(p), ease((-p.z - 0.025) / 0.04) * ease((p.y - 0.082) / 0.028) * 0.45);
    const shin = Math.round(255 * 0.50 * t);
    if (!shin) return null;
    const side = p.x > 0 ? 'left' : 'right';
    const f = boneIndex(side + 'Foot'), s = boneIndex(side + 'Shin');
    return { j: [f, s, 0, 0], w: [255 - shin, shin, 0, 0], dqs: 0.5 * 4 * (shin / 255) * (1 - shin / 255) };
  });

  // Cushioned collar ring (low cut, ~10.8cm rear scoop) so collar looks plush & sporty
  const runnerRings = [
    { y: 0.068, cx: 0.083, cz: -0.015, rxOut: 0.042, rzOut: 0.052, rxIn: 0.032, rzIn: 0.042 },
    { y: 0.095, backY: 0.114, cx: 0.083, cz: -0.017, rxOut: 0.043, rzOut: 0.051, rxIn: 0.033, rzIn: 0.041 },
  ];
  for (const side of ['left', 'right']) addThickShaft(upper, side, runnerRings, 28);

  const sole = new PartBuilder(srcMeshes.get(7));
  sole.addBaseVertices(p => {
    const q = baseShell(p, 1.06, 1.028);
    q.y = 0.002 + (q.y - 0.006) * 0.10;
    return q;
  });
  extrudeSole(
    sole,
    pt => {
      const heel = ease((0.025 - pt.z) / 0.08);
      const mid = Math.exp(-(((pt.z - 0.062) / 0.042) ** 2));
      const archDip = Math.exp(-(((pt.z - 0.022) / 0.024) ** 2));
      const flare = 0.010 + 0.012 * heel + 0.006 * mid - 0.003 * archDip;
      const wallH = 0.026 + 0.016 * heel + 0.005 * mid - 0.002 * archDip;
      return [[0, 0], [flare * 0.88, 0.005], [flare, wallH * 0.50], [flare * 0.68, wallH], [-0.008, wallH * 0.80]];
    },
    p => {
      const q = baseShell(p, 1.06, 1.028);
      q.y = 0.002 + (q.y - 0.006) * 0.10;
      return q;
    }
  );

  await exportFootwear({
    id: 'chunky-runners',
    meshName: 'ChunkyRunners',
    parts: [{ name: 'sneaker-trim', pb: trim }, { name: 'sneaker-upper', pb: upper }, { name: 'sneaker-sole', pb: sole }],
  });
}

// ---------------------------------------------------------------------------
// 3. COMBAT BOOTS (Sturdy rounded toe, 22cm mid-calf shaft, heavy lug sole)
// ---------------------------------------------------------------------------
{
  const trim = new PartBuilder(srcMeshes.get(5));
  trim.addBaseVertices(p => baseShell(p, 1.05, 1.02));
  for (const side of ['left', 'right']) {
    // Tall front lace placket overlapping instep cleanly down to y=0.074 + 5 lace rungs
    addCurvedShellArc(trim, side, {
      cx: 0.083, cz: -0.006,
      rInnerX: 0.036, rOuterX: 0.048,
      rInnerZ: 0.044, rOuterZ: 0.059,
      y0: 0.074, y1: 0.205,
      angStart: Math.PI * 0.30, angEnd: Math.PI * 0.70,
      nAng: 14, nH: 5,
    });
    for (const ry of [0.090, 0.116, 0.142, 0.168, 0.194]) {
      addSolidBox(trim, side, {
        cx: 0.083, cz: 0.049 - (ry - 0.08) * 0.15,
        y0: ry - 0.004, y1: ry + 0.004,
        hx: 0.019, hz: 0.008, tiltZ: 0, bevelTop: 0.001,
      });
    }
    // Iconic top collar trim band
    addCurvedShellArc(trim, side, {
      cx: 0.083, cz: -0.018,
      rInnerX: 0.042, rOuterX: 0.050,
      rInnerZ: 0.045, rOuterZ: 0.053,
      y0: 0.204, y1: 0.218,
      angStart: -Math.PI, angEnd: Math.PI,
      nAng: 32, nH: 2,
    });
    // Iconic rear boot pull-tab loop extending cleanly above collar
    addLoopTab(trim, side, { z0: -0.072, z1: -0.055, y0: 0.198, y1: 0.238, halfW: 0.0085 });
  }

  const upper = new PartBuilder(srcMeshes.get(6));
  upper.addBaseVertices(p => {
    const q = baseShell(p, 1.05, 1.02);
    // Rounded reinforced boot toe box dome + raise tongue slightly to seal instep
    const toe = ease((q.z - 0.115) / 0.055);
    q.y += 0.0065 * toe * (1 - ease((q.y - 0.055) / 0.03));
    const t = tongueFactor(p);
    q.z += 0.016 * t;
    q.y += 0.022 * t;
    return q;
  }, tongueSkinFn);

  // Lower shaft shifts forward at y=6..12cm so bare instep (z<=0.046 @y10) is completely sealed during shin/foot flex
  const bootRings = [
    { y: 0.066, cx: 0.083, cz: 0.000, rxOut: 0.044, rzOut: 0.060, rxIn: 0.034, rzIn: 0.050 },
    { y: 0.105, cx: 0.083, cz: -0.006, rxOut: 0.044, rzOut: 0.056, rxIn: 0.035, rzIn: 0.047 },
    { y: 0.155, cx: 0.083, cz: -0.015, rxOut: 0.046, rzOut: 0.052, rxIn: 0.037, rzIn: 0.044 },
    { y: 0.218, backY: 0.212, cx: 0.083, cz: -0.018, rxOut: 0.048, rzOut: 0.050, rxIn: 0.038, rzIn: 0.042 },
  ];
  for (const side of ['left', 'right']) addThickShaft(upper, side, bootRings, 32);

  const sole = new PartBuilder(srcMeshes.get(7));
  sole.addBaseVertices(p => {
    const q = baseShell(p, 1.05, 1.02);
    q.y = 0.002 + (q.y - 0.006) * 0.10;
    return q;
  });
  extrudeSole(
    sole,
    pt => {
      // Heavy stepped welt sole + subtle lower lug modulation along edge
      const lug = 0.0018 * Math.sin(pt.z * 210);
      return [
        [0, 0],
        [0.0085 + lug, 0.005],
        [0.0095 + lug, 0.013],
        [0.0085, 0.016],
        [0.0102, 0.025],
        [0.0085, 0.028],
        [-0.006, 0.027],
      ];
    },
    p => {
      const q = baseShell(p, 1.05, 1.02);
      q.y = 0.002 + (q.y - 0.006) * 0.10;
      return q;
    }
  );

  await exportFootwear({
    id: 'boots',
    meshName: 'CombatBoots',
    parts: [{ name: 'sneaker-trim', pb: trim }, { name: 'sneaker-upper', pb: upper }, { name: 'sneaker-sole', pb: sole }],
  });
}
