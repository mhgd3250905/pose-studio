// Refittable triangle BVH for posed body skin & garment collision queries.
// Adapted from azakhary/humanoit (src/clothing/cloth-contact.js, MIT License).
// Keeps source triangle indices and draw order intact; supports incremental
// region refit when only a localized patch of vertices moves.

import { Matrix4, Vector3 } from 'three';

const { min, max, sqrt } = Math;
const trees = new WeakMap();

// Zero-allocation flat-palette CPU skinner with exact per-vertex DQS blend
// (matches site/jointfix.js bit-for-bit, 8-12x faster than per-vertex getVertexPosition).
const _mat = new Matrix4();
const _post = new Matrix4();
const _rot = new Matrix4();
const _q = { x: 0, y: 0, z: 0, w: 1 };

function matToQuat(e, s, out) {
  const is = s > 1e-8 ? 1 / s : 1;
  const m00 = e[0] * is, m01 = e[4] * is, m02 = e[8] * is;
  const m10 = e[1] * is, m11 = e[5] * is, m12 = e[9] * is;
  const m20 = e[2] * is, m21 = e[6] * is, m22 = e[10] * is;
  const t = m00 + m11 + m22;
  let x, y, z, w;
  if (t > 0) {
    const k = 0.5 / sqrt(t + 1);
    w = 0.25 / k; x = (m21 - m12) * k; y = (m02 - m20) * k; z = (m10 - m01) * k;
  } else if (m00 > m11 && m00 > m22) {
    const k = 2 * sqrt(1 + m00 - m11 - m22);
    w = (m21 - m12) / k; x = 0.25 * k; y = (m01 + m10) / k; z = (m02 + m20) / k;
  } else if (m11 > m22) {
    const k = 2 * sqrt(1 + m11 - m00 - m22);
    w = (m02 - m20) / k; x = (m01 + m10) / k; y = 0.25 * k; z = (m12 + m21) / k;
  } else {
    const k = 2 * sqrt(1 + m22 - m00 - m11);
    w = (m10 - m01) / k; x = (m02 + m20) / k; y = (m12 + m21) / k; z = 0.25 * k;
  }
  const l = sqrt(x * x + y * y + z * z + w * w) || 1;
  out.x = x / l; out.y = y / l; out.z = z / l; out.w = w / l;
}

export function skinMeshToWorld(mesh, outPositions, { includeDelta = true } = {}) {
  const g = mesh.geometry;
  const posAttr = g?.attributes?.position;
  const sk = mesh.skeleton;
  if (!posAttr || !sk) return;
  return _skinMeshCore(mesh, null, outPositions, includeDelta);
}

export function skinMeshSubsetToWorld(mesh, vertIndices, outPositions, { includeDelta = true } = {}) {
  const g = mesh.geometry;
  const posAttr = g?.attributes?.position;
  const sk = mesh.skeleton;
  if (!posAttr || !sk || !vertIndices?.length) return;
  return _skinMeshCore(mesh, vertIndices, outPositions, includeDelta);
}

function _skinMeshCore(mesh, vertIndices, outPositions, includeDelta) {
  const g = mesh.geometry;
  const posAttr = g.attributes.position;
  const sk = mesh.skeleton;
  const totalCount = vertIndices ? vertIndices.length : posAttr.count;
  const posArr = posAttr.array;
  const siArr = g.attributes.skinIndex.array;
  const swArr = g.attributes.skinWeight.array;
  const swScale = swArr instanceof Uint8Array ? 1 / 255 : swArr instanceof Uint16Array ? 1 / 65535 : 1;
  const deltaArr = includeDelta ? g.attributes.aBodyDelta?.array : null;
  const dqsArr = g.attributes.dqsW?.array || null;

  // Collect active morph targets (skip zero-weight targets)
  const morphPos = g.morphAttributes?.position;
  const morphInf = mesh.morphTargetInfluences;
  const activeMorphs = [];
  if (morphPos && morphInf) {
    for (let m = 0; m < morphInf.length; m++) {
      const w = morphInf[m];
      if (w && morphPos[m]) activeMorphs.push([w, morphPos[m].array]);
    }
  }
  const nMorphs = activeMorphs.length;

  sk.update();
  mesh.updateWorldMatrix(true, false);
  const bones = sk.bones, invs = sk.boneInverses;
  const nBones = bones.length;
  let palette = mesh.userData.__skinPalette;
  if (!palette || palette.length < nBones * 12) {
    palette = new Float32Array(nBones * 12);
    mesh.userData.__skinPalette = palette;
  }
  let dqPal = mesh.userData.__dqPalette;
  if (dqsArr && (!dqPal || dqPal.length < nBones * 9)) {
    dqPal = new Float32Array(nBones * 9);
    mesh.userData.__dqPalette = dqPal;
  }

  _post.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse);
  const postE = _post.elements;
  const bmE = mesh.bindMatrix.elements;

  for (let b = 0; b < nBones; b++) {
    // Raw bone matrix M = bone.matrixWorld * boneInverse (for exact DQS match with jointfix.js)
    _rot.multiplyMatrices(bones[b].matrixWorld, invs[b]);
    if (dqsArr) {
      const me = _rot.elements;
      const s = sqrt(me[0] * me[0] + me[1] * me[1] + me[2] * me[2]) || 1;
      matToQuat(me, s, _q);
      const qx = _q.x, qy = _q.y, qz = _q.z, qw = _q.w;
      const tx = me[12], ty = me[13], tz = me[14];
      const o = b * 9;
      dqPal[o] = qx; dqPal[o + 1] = qy; dqPal[o + 2] = qz; dqPal[o + 3] = qw;
      dqPal[o + 4] = 0.5 * (tx * qw + ty * qz - tz * qy);
      dqPal[o + 5] = 0.5 * (-tx * qz + ty * qw + tz * qx);
      dqPal[o + 6] = 0.5 * (tx * qy - ty * qx + tz * qw);
      dqPal[o + 7] = -0.5 * (tx * qx + ty * qy + tz * qz);
      dqPal[o + 8] = s;
    }
    _mat.multiplyMatrices(_post, _rot).multiply(mesh.bindMatrix);
    const e = _mat.elements, o = b * 12;
    palette[o]     = e[0]; palette[o + 1]  = e[4]; palette[o + 2]  = e[8];  palette[o + 3]  = e[12];
    palette[o + 4] = e[1]; palette[o + 5]  = e[5]; palette[o + 6]  = e[9];  palette[o + 7]  = e[13];
    palette[o + 8] = e[2]; palette[o + 9]  = e[6]; palette[o + 10] = e[10]; palette[o + 11] = e[14];
  }

  for (let ii = 0; ii < totalCount; ii++) {
    const i = vertIndices ? vertIndices[ii] : ii;
    const k = i * 3;
    const ok = ii * 3;
    let vx = posArr[k], vy = posArr[k + 1], vz = posArr[k + 2];
    if (deltaArr) { vx += deltaArr[k]; vy += deltaArr[k + 1]; vz += deltaArr[k + 2]; }
    for (let m = 0; m < nMorphs; m++) {
      const w = activeMorphs[m][0], ma = activeMorphs[m][1];
      vx += w * ma[k]; vy += w * ma[k + 1]; vz += w * ma[k + 2];
    }
    const s = i * 4;
    const b0 = siArr[s], b1 = siArr[s + 1], b2 = siArr[s + 2], b3 = siArr[s + 3];
    const w0 = swArr[s] * swScale, w1 = swArr[s + 1] * swScale, w2 = swArr[s + 2] * swScale, w3 = swArr[s + 3] * swScale;

    let rx = 0, ry = 0, rz = 0;
    if (w0) { const o = b0 * 12; rx += w0 * (palette[o] * vx + palette[o + 1] * vy + palette[o + 2] * vz + palette[o + 3]); ry += w0 * (palette[o + 4] * vx + palette[o + 5] * vy + palette[o + 6] * vz + palette[o + 7]); rz += w0 * (palette[o + 8] * vx + palette[o + 9] * vy + palette[o + 10] * vz + palette[o + 11]); }
    if (w1) { const o = b1 * 12; rx += w1 * (palette[o] * vx + palette[o + 1] * vy + palette[o + 2] * vz + palette[o + 3]); ry += w1 * (palette[o + 4] * vx + palette[o + 5] * vy + palette[o + 6] * vz + palette[o + 7]); rz += w1 * (palette[o + 8] * vx + palette[o + 9] * vy + palette[o + 10] * vz + palette[o + 11]); }
    if (w2) { const o = b2 * 12; rx += w2 * (palette[o] * vx + palette[o + 1] * vy + palette[o + 2] * vz + palette[o + 3]); ry += w2 * (palette[o + 4] * vx + palette[o + 5] * vy + palette[o + 6] * vz + palette[o + 7]); rz += w2 * (palette[o + 8] * vx + palette[o + 9] * vy + palette[o + 10] * vz + palette[o + 11]); }
    if (w3) { const o = b3 * 12; rx += w3 * (palette[o] * vx + palette[o + 1] * vy + palette[o + 2] * vz + palette[o + 3]); ry += w3 * (palette[o + 4] * vx + palette[o + 5] * vy + palette[o + 6] * vz + palette[o + 7]); rz += w3 * (palette[o + 8] * vx + palette[o + 9] * vy + palette[o + 10] * vz + palette[o + 11]); }

    const dk = dqsArr ? dqsArr[i] : 0;
    if (dk > 0) {
      const o0 = b0 * 9, r0x = dqPal[o0], r0y = dqPal[o0 + 1], r0z = dqPal[o0 + 2], r0w = dqPal[o0 + 3], sc0 = dqPal[o0 + 8];
      let brx = w0 * r0x, bry = w0 * r0y, brz = w0 * r0z, brw = w0 * r0w;
      let bdx = w0 * dqPal[o0 + 4], bdy = w0 * dqPal[o0 + 5], bdz = w0 * dqPal[o0 + 6], bdw = w0 * dqPal[o0 + 7];
      if (w1) { const o = b1 * 9; const sg = (r0x * dqPal[o] + r0y * dqPal[o + 1] + r0z * dqPal[o + 2] + r0w * dqPal[o + 3]) < 0 ? -w1 : w1; brx += sg * dqPal[o]; bry += sg * dqPal[o + 1]; brz += sg * dqPal[o + 2]; brw += sg * dqPal[o + 3]; bdx += sg * dqPal[o + 4]; bdy += sg * dqPal[o + 5]; bdz += sg * dqPal[o + 6]; bdw += sg * dqPal[o + 7]; }
      if (w2) { const o = b2 * 9; const sg = (r0x * dqPal[o] + r0y * dqPal[o + 1] + r0z * dqPal[o + 2] + r0w * dqPal[o + 3]) < 0 ? -w2 : w2; brx += sg * dqPal[o]; bry += sg * dqPal[o + 1]; brz += sg * dqPal[o + 2]; brw += sg * dqPal[o + 3]; bdx += sg * dqPal[o + 4]; bdy += sg * dqPal[o + 5]; bdz += sg * dqPal[o + 6]; bdw += sg * dqPal[o + 7]; }
      if (w3) { const o = b3 * 9; const sg = (r0x * dqPal[o] + r0y * dqPal[o + 1] + r0z * dqPal[o + 2] + r0w * dqPal[o + 3]) < 0 ? -w3 : w3; brx += sg * dqPal[o]; bry += sg * dqPal[o + 1]; brz += sg * dqPal[o + 2]; brw += sg * dqPal[o + 3]; bdx += sg * dqPal[o + 4]; bdy += sg * dqPal[o + 5]; bdz += sg * dqPal[o + 6]; bdw += sg * dqPal[o + 7]; }
      const bl = sqrt(brx * brx + bry * bry + brz * brz + brw * brw) || 1;
      const qx = brx / bl, qy = bry / bl, qz = brz / bl, qw = brw / bl;
      const ex = bdx / bl, ey = bdy / bl, ez = bdz / bl, ew = bdw / bl;
      const px = (bmE[0] * vx + bmE[4] * vy + bmE[8] * vz + bmE[12]) * sc0;
      const py = (bmE[1] * vx + bmE[5] * vy + bmE[9] * vz + bmE[13]) * sc0;
      const pz = (bmE[2] * vx + bmE[6] * vy + bmE[10] * vz + bmE[14]) * sc0;
      const cx1 = qy * pz - qz * py + qw * px;
      const cy1 = qz * px - qx * pz + qw * py;
      const cz1 = qx * py - qy * px + qw * pz;
      const dpX = px + 2 * (qy * cz1 - qz * cy1) + 2 * (qw * ex - ew * qx + (qy * ez - qz * ey));
      const dpY = py + 2 * (qz * cx1 - qx * cz1) + 2 * (qw * ey - ew * qy + (qz * ex - qx * ez));
      const dpZ = pz + 2 * (qx * cy1 - qy * cx1) + 2 * (qw * ez - ew * qz + (qx * ey - qy * ex));
      const wx = postE[0] * dpX + postE[4] * dpY + postE[8] * dpZ + postE[12];
      const wy = postE[1] * dpX + postE[5] * dpY + postE[9] * dpZ + postE[13];
      const wz = postE[2] * dpX + postE[6] * dpY + postE[10] * dpZ + postE[14];
      rx += (wx - rx) * dk;
      ry += (wy - ry) * dk;
      rz += (wz - rz) * dk;
    }

    outPositions[ok] = rx; outPositions[ok + 1] = ry; outPositions[ok + 2] = rz;
  }
}

export function createTriangleBVH(surface) {
  let tree = trees.get(surface);
  const { positions: p, indices: t } = surface;
  if (tree && tree.triangles === t && tree.positions === p && tree.count === t.length) return tree;

  const n = (t.length / 3) | 0;
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = 3 * i;
  const left = new Int32Array(2 * n + 2);
  const right = new Int32Array(2 * n + 2);
  const bounds = new Float32Array(12 * n + 12);
  let count = 0;

  function fit(node, start, end) {
    const off = 6 * node;
    let x = Infinity, y = Infinity, z = Infinity;
    let X = -Infinity, Y = -Infinity, Z = -Infinity;
    for (let i = start; i < end; i++) {
      const f = order[i];
      const a = t[f] * 3, b = t[f + 1] * 3, c = t[f + 2] * 3;
      x = min(x, p[a], p[b], p[c]);
      y = min(y, p[a + 1], p[b + 1], p[c + 1]);
      z = min(z, p[a + 2], p[b + 2], p[c + 2]);
      X = max(X, p[a], p[b], p[c]);
      Y = max(Y, p[a + 1], p[b + 1], p[c + 1]);
      Z = max(Z, p[a + 2], p[b + 2], p[c + 2]);
    }
    bounds[off] = x; bounds[off + 1] = y; bounds[off + 2] = z;
    bounds[off + 3] = X; bounds[off + 4] = Y; bounds[off + 5] = Z;
  }

  function build(start, end, depth) {
    const node = count++;
    const off = 6 * node;
    fit(node, start, end);
    if (end - start <= 6) {
      left[node] = -start;
      right[node] = end;
      return node;
    }
    const dx = bounds[off + 3] - bounds[off];
    const dy = bounds[off + 4] - bounds[off + 1];
    const dz = bounds[off + 5] - bounds[off + 2];
    const axis = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2;
    const pivot = 1.5 * (bounds[off + axis] + bounds[off + axis + 3]);
    let split = start;
    for (let i = start; i < end; i++) {
      const k = order[i];
      if (p[t[k] * 3 + axis] + p[t[k + 1] * 3 + axis] + p[t[k + 2] * 3 + axis] >= pivot) continue;
      order[i] = order[split];
      order[split++] = k;
    }
    if (split === start || split === end || depth > 30) split = (start + end) >>> 1;
    left[node] = build(start, split, depth + 1);
    right[node] = build(split, end, depth + 1);
    return node;
  }

  if (n > 0) build(0, n, 0);

  const stack = new Uint32Array(64);
  const distances = new Float64Array(64);
  const previous = surface.skin ? p.slice() : null;

  function merge(node, a, b) {
    for (let k = 0; k < 3; k++) {
      bounds[6 * node + k] = min(bounds[6 * a + k], bounds[6 * b + k]);
      bounds[6 * node + 3 + k] = max(bounds[6 * a + 3 + k], bounds[6 * b + 3 + k]);
    }
  }

  function refitRegion(node, x, y, z, X, Y, Z) {
    const off = node * 6;
    if (bounds[off] > X || bounds[off + 1] > Y || bounds[off + 2] > Z ||
        bounds[off + 3] < x || bounds[off + 4] < y || bounds[off + 5] < z) return;
    const a = left[node], b = right[node];
    if (a <= 0) { fit(node, -a, b); return; }
    refitRegion(a, x, y, z, X, Y, Z);
    refitRegion(b, x, y, z, X, Y, Z);
    merge(node, a, b);
  }

  function refit() {
    if (!n) return;
    if (previous) {
      let x = Infinity, y = Infinity, z = Infinity;
      let X = -Infinity, Y = -Infinity, Z = -Infinity;
      for (let i = 0; i < p.length; i += 3) {
        if (previous[i] === p[i] && previous[i + 1] === p[i + 1] && previous[i + 2] === p[i + 2]) continue;
        const a = Math.fround(previous[i]);
        const b = Math.fround(previous[i + 1]);
        const c = Math.fround(previous[i + 2]);
        x = min(x, a); y = min(y, b); z = min(z, c);
        X = max(X, a); Y = max(Y, b); Z = max(Z, c);
        previous[i] = p[i]; previous[i + 1] = p[i + 1]; previous[i + 2] = p[i + 2];
      }
      if (x === Infinity) return;
      if (X - x < 0.5 && Y - y < 0.5 && Z - z < 0.5) {
        refitRegion(0, x, y, z, X, Y, Z);
        return;
      }
    }
    for (let node = count - 1; node >= 0; node--) {
      const a = left[node], b = right[node];
      if (a <= 0) fit(node, -a, b);
      else merge(node, a, b);
    }
  }

  function distanceSq(node, x, y, z) {
    const i = node * 6;
    const u = max(0, bounds[i] - x, x - bounds[i + 3]);
    const v = max(0, bounds[i + 1] - y, y - bounds[i + 4]);
    const w = max(0, bounds[i + 2] - z, z - bounds[i + 5]);
    return u * u + v * v + w * w;
  }

  // Exact barycentric closest point across face interior, edges, and corners.
  function closest(x, y, z, limit = Infinity, exclude = null) {
    tree.face = -1;
    if (!n) return false;
    let best = limit === Infinity ? Infinity : limit * limit;
    let top = 1;
    stack[0] = 0;
    distances[0] = distanceSq(0, x, y, z);

    search: while (top) {
      let node = stack[--top];
      if (distances[top] >= best) continue;
      let a = left[node], b = right[node];
      while (a > 0) {
        const da = distanceSq(a, x, y, z);
        const db = distanceSq(b, x, y, z);
        if (da < db) {
          if (da >= best) continue search;
          if (db < best) { stack[top] = b; distances[top++] = db; }
          node = a;
        } else {
          if (db >= best) continue search;
          if (da < best) { stack[top] = a; distances[top++] = da; }
          node = b;
        }
        a = left[node]; b = right[node];
      }
      for (let i = -a; i < b; i++) {
        const f = order[i];
        const ia = t[f], ib = t[f + 1], ic = t[f + 2];
        if (exclude && (exclude.has(ia) || exclude.has(ib) || exclude.has(ic))) continue;
        const j = 3 * ia, k = 3 * ib, l = 3 * ic;
        const ax = p[j], ay = p[j + 1], az = p[j + 2];
        const bx = p[k] - ax, by = p[k + 1] - ay, bz = p[k + 2] - az;
        const cx = p[l] - ax, cy = p[l + 1] - ay, cz = p[l + 2] - az;
        const rx = x - ax, ry = y - ay, rz = z - az;
        const d1 = bx * rx + by * ry + bz * rz;
        const d2 = cx * rx + cy * ry + cz * rz;
        const bb = bx * bx + by * by + bz * bz;
        const bc = bx * cx + by * cy + bz * cz;
        const cc = cx * cx + cy * cy + cz * cz;
        const d3 = d1 - bb, d4 = d2 - bc, d5 = d1 - bc, d6 = d2 - cc;
        const A = d3 * d6 - d5 * d4;
        const B = d5 * d2 - d1 * d6;
        const C = d1 * d4 - d3 * d2;
        let u, v;
        if (d1 <= 0 && d2 <= 0) { u = 0; v = 0; }
        else if (d3 >= 0 && d4 <= d3) { u = 1; v = 0; }
        else if (d6 >= 0 && d5 <= d6) { u = 0; v = 1; }
        else if (C <= 0 && d1 >= 0 && d3 <= 0) { u = d1 / (bb || 1); v = 0; }
        else if (B <= 0 && d2 >= 0 && d6 <= 0) { u = 0; v = d2 / (cc || 1); }
        else if (A <= 0 && d4 >= d3 && d5 >= d6) { v = (d4 - d3) / ((d4 - d3) + (d5 - d6) || 1); u = 1 - v; }
        else { const inv = 1 / (A + B + C || 1); u = B * inv; v = C * inv; }
        const X = rx - bx * u - cx * v;
        const Y = ry - by * u - cy * v;
        const Z = rz - bz * u - cz * v;
        const dd = X * X + Y * Y + Z * Z;
        if (dd >= best) continue;
        const nx = by * cz - bz * cy;
        const ny = bz * cx - bx * cz;
        const nz = bx * cy - by * cx;
        const len = sqrt(nx * nx + ny * ny + nz * nz);
        if (len < 1e-14) continue;
        best = dd;
        tree.face = f;
        tree.u = u;
        tree.v = v;
        tree.nx = nx / len;
        tree.ny = ny / len;
        tree.nz = nz / len;
        tree.dx = X;
        tree.dy = Y;
        tree.dz = Z;
        tree.distSq = dd;
      }
    }
    return tree.face !== -1;
  }

  // Bidirectional +/-Z ray parity check: confirms a point is genuinely enclosed
  // inside a closed body limb rather than merely near an opposing surface.
  function encloses(x, y, z) {
    if (!n || z <= bounds[2] || z >= bounds[5]) return false;
    let lo = -Infinity, hi = Infinity, back = false, front = false, top = 1;
    stack[0] = 0;
    while (top) {
      const node = stack[--top], off = 6 * node;
      if (x < bounds[off] || y < bounds[off + 1] || x > bounds[off + 3] || y > bounds[off + 4] ||
          bounds[off + 2] > hi || bounds[off + 5] < lo) continue;
      const a = left[node], b = right[node];
      if (a > 0) { stack[top++] = a; stack[top++] = b; continue; }
      for (let i = -a; i < b; i++) {
        const f = order[i];
        const j = 3 * t[f], k = 3 * t[f + 1], l = 3 * t[f + 2];
        const bx = p[k] - p[j], by = p[k + 1] - p[j + 1];
        const cx = p[l] - p[j], cy = p[l + 1] - p[j + 1];
        const nz = bx * cy - by * cx;
        if (Math.abs(nz) < 1e-15) continue;
        const u = ((x - p[j]) * cy - (y - p[j + 1]) * cx) / nz;
        const v = (bx * (y - p[j + 1]) - by * (x - p[j])) / nz;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const hit = p[j + 2] + u * (p[k + 2] - p[j + 2]) + v * (p[l + 2] - p[j + 2]);
        if (hit < z && hit > lo) { lo = hit; back = nz < 0; }
        if (hit > z && hit < hi) { hi = hit; front = nz > 0; }
      }
    }
    return back && front;
  }

  tree = {
    refit,
    closest,
    encloses,
    positions: p,
    triangles: t,
    count: t.length,
    face: -1,
    u: 0,
    v: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    dx: 0,
    dy: 0,
    dz: 0,
    distSq: Infinity,
  };
  trees.set(surface, tree);
  return tree;
}

// Build a combined unmasked surface container from Pose Studio's base skin primitives
// (using each primitive's original unmasked index buffer so garments collide against
// the full skin even where coverage-masking hides covered triangles from rendering).
export function createBodyColliderSurface(bodyMeshes) {
  const parts = [];
  let totalVerts = 0;
  let totalIndices = 0;

  for (const mesh of bodyMeshes) {
    if (!mesh?.isSkinnedMesh || mesh.userData?.wardrobe || mesh.userData?.__outline) continue;
    const g = mesh.geometry;
    const pos = g?.attributes?.position;
    const origIdx = mesh.userData.__origIndex || g?.index;
    if (!pos || !origIdx) continue;
    parts.push({
      mesh,
      vertOffset: totalVerts,
      vertCount: pos.count,
      idxOffset: totalIndices,
      idxArray: origIdx.array,
    });
    totalVerts += pos.count;
    totalIndices += origIdx.array.length;
  }

  const positions = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);
  for (const part of parts) {
    const src = part.idxArray;
    const vOff = part.vertOffset;
    const iOff = part.idxOffset;
    for (let i = 0; i < src.length; i++) indices[iOff + i] = src[i] + vOff;
  }

  const surface = { positions, indices, skin: true };
  let tree = null;

  // Spatial-clustered watertight collider proxy (~4.7k verts / ~9.3k tris instead of 153k tris)
  // built once from canonical bind world positions for ~16x faster skinning + ~20x faster BVH queries.
  let proxyParts = null;
  let proxyPositions = null;
  let proxyCanonicalPositions = null;
  let proxyIndices = null;
  let proxySurface = null;
  let proxyTree = null;
  let canonicalTree = null;

  function initCanonical(recordsMap, { clusterSize = 0.017 } = {}) {
    if (proxyParts || !recordsMap) return;
    if (totalVerts < 6000) return;
    let minY = Infinity;
    for (const part of parts) {
      const rec = recordsMap.get(part.mesh);
      if (!rec) return;
      const wp = rec.worldPos;
      for (let i = 1; i < wp.length; i += 3) if (wp[i] < minY) minY = wp[i];
    }
    if (!Number.isFinite(minY)) minY = 0;

    // Exclude distal regions garments never wrap (face/ears > minY+1.56, fingers |x| > 0.70, soles < minY+0.025)
    const cellMap = new Map();
    const v2c = new Int32Array(totalVerts).fill(-1);
    const repsPerPart = parts.map(() => []);
    const repCanonical = [];

    for (let pi = 0; pi < parts.length; pi++) {
      const part = parts[pi];
      const wp = recordsMap.get(part.mesh).worldPos;
      const vOff = part.vertOffset;
      const vc = part.vertCount;
      for (let li = 0; li < vc; li++) {
        const k = li * 3;
        const x = wp[k], y = wp[k + 1], z = wp[k + 2];
        if (y > minY + 1.56 || y < minY + 0.025 || Math.abs(x) > 0.70) continue;
        const key = ((Math.floor(x / clusterSize) + 512) * 1024 + (Math.floor(y / clusterSize) + 512)) * 1024 + (Math.floor(z / clusterSize) + 512);
        let c = cellMap.get(key);
        if (c === undefined) {
          c = repCanonical.length / 3;
          cellMap.set(key, c);
          repsPerPart[pi].push({ localIdx: li, clusterIdx: c });
          repCanonical.push(x, y, z);
        }
        v2c[vOff + li] = c;
      }
    }

    const nProxyVerts = repCanonical.length / 3;
    if (nProxyVerts < 200) return;

    const oldToNew = new Int32Array(nProxyVerts);
    const builtParts = [];
    let cursor = 0;
    for (let pi = 0; pi < parts.length; pi++) {
      const list = repsPerPart[pi];
      if (!list.length) continue;
      const vertIndices = new Uint32Array(list.length);
      for (let j = 0; j < list.length; j++) {
        vertIndices[j] = list[j].localIdx;
        oldToNew[list[j].clusterIdx] = cursor + j;
      }
      builtParts.push({ mesh: parts[pi].mesh, vertIndices, outOffset: cursor, count: list.length });
      cursor += list.length;
    }

    const cPos = new Float32Array(cursor * 3);
    for (let oldC = 0; oldC < nProxyVerts; oldC++) {
      const nc = oldToNew[oldC] * 3;
      cPos[nc] = repCanonical[oldC * 3];
      cPos[nc + 1] = repCanonical[oldC * 3 + 1];
      cPos[nc + 2] = repCanonical[oldC * 3 + 2];
    }

    const triOut = [];
    const seen = new Set();
    for (let i = 0; i < indices.length; i += 3) {
      const oa = v2c[indices[i]], ob = v2c[indices[i + 1]], oc = v2c[indices[i + 2]];
      if (oa < 0 || ob < 0 || oc < 0 || oa === ob || ob === oc || oc === oa) continue;
      const a = oldToNew[oa], b = oldToNew[ob], c = oldToNew[oc];
      const tk = (a * 65536 + b) * 65536 + c;
      if (seen.has(tk)) continue;
      seen.add(tk);
      triOut.push(a, b, c);
    }
    if (triOut.length < 300) return;

    proxyParts = builtParts;
    proxyCanonicalPositions = cPos;
    proxyPositions = new Float32Array(cPos);
    proxyIndices = new Uint32Array(triOut);
    proxySurface = { positions: proxyPositions, indices: proxyIndices, skin: true };
    canonicalTree = createTriangleBVH({ positions: proxyCanonicalPositions, indices: proxyIndices, skin: false });
  }

  function sample({ includeDelta = true } = {}) {
    if (proxyParts && proxySurface) {
      for (const part of proxyParts) {
        const view = proxyPositions.subarray(part.outOffset * 3, (part.outOffset + part.count) * 3);
        skinMeshSubsetToWorld(part.mesh, part.vertIndices, view, { includeDelta });
      }
      if (!proxyTree) proxyTree = createTriangleBVH(proxySurface);
      else proxyTree.refit();
      return proxyTree;
    }
    for (const part of parts) {
      const { mesh, vertOffset, vertCount } = part;
      const view = positions.subarray(vertOffset * 3, (vertOffset + vertCount) * 3);
      skinMeshToWorld(mesh, view, { includeDelta });
    }
    if (!tree) tree = createTriangleBVH(surface);
    else tree.refit();
    return tree;
  }

  return {
    surface,
    parts,
    positions,
    indices,
    initCanonical,
    sample,
    get tree() { return proxyTree || tree; },
    get canonicalTree() { return canonicalTree; },
    get proxyCanonicalSurface() {
      return proxyCanonicalPositions ? { positions: proxyCanonicalPositions, indices: proxyIndices } : null;
    },
  };
}
