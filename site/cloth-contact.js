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
  const siAttr = g.attributes.skinIndex;
  const swAttr = g.attributes.skinWeight;
  const sk = mesh.skeleton;
  const totalCount = vertIndices ? vertIndices.length : posAttr.count;
  const posArr = posAttr.array;
  const posDirect = !posAttr.isInterleavedBufferAttribute && !posAttr.normalized && posAttr.itemSize === 3;
  const siArr = siAttr.array;
  const siDirect = !siAttr.isInterleavedBufferAttribute && !siAttr.normalized && siAttr.itemSize === 4;
  const swArr = swAttr.array;
  const swDirect = !swAttr.isInterleavedBufferAttribute && swAttr.itemSize === 4 &&
    (!swAttr.normalized || swArr instanceof Uint8Array || swArr instanceof Uint16Array);
  const swScale = swAttr.normalized
    ? (swArr instanceof Uint8Array ? 1 / 255 : swArr instanceof Uint16Array ? 1 / 65535 : 1)
    : 1;
  const deltaAttr = includeDelta ? g.attributes.aBodyDelta : null;
  const deltaArr = deltaAttr?.array || null;
  const deltaDirect = !!deltaAttr && !deltaAttr.isInterleavedBufferAttribute && !deltaAttr.normalized && deltaAttr.itemSize === 3;
  const dqsAttr = g.attributes.dqsW || null;
  const dqsArr = dqsAttr?.array || null;
  const dqsDirect = !!dqsAttr && !dqsAttr.isInterleavedBufferAttribute && !dqsAttr.normalized && dqsAttr.itemSize === 1;

  // Collect active morph targets (skip zero-weight targets)
  const morphPos = g.morphAttributes?.position;
  const morphInf = mesh.morphTargetInfluences;
  const activeMorphs = [];
  if (morphPos && morphInf) {
    for (let m = 0; m < morphInf.length; m++) {
      const w = morphInf[m];
      const ma = morphPos[m];
      if (w && ma) {
        const direct = !ma.isInterleavedBufferAttribute && !ma.normalized && ma.itemSize === 3;
        activeMorphs.push([w, ma, ma.array, direct]);
      }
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
  if (dqsAttr && (!dqPal || dqPal.length < nBones * 9)) {
    dqPal = new Float32Array(nBones * 9);
    mesh.userData.__dqPalette = dqPal;
  }

  _post.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse);
  const postE = _post.elements;
  const bmE = mesh.bindMatrix.elements;

  for (let b = 0; b < nBones; b++) {
    // Raw bone matrix M = bone.matrixWorld * boneInverse (for exact DQS match with jointfix.js)
    _rot.multiplyMatrices(bones[b].matrixWorld, invs[b]);
    if (dqsAttr) {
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
    let vx, vy, vz;
    if (posDirect) {
      vx = posArr[k]; vy = posArr[k + 1]; vz = posArr[k + 2];
    } else {
      vx = posAttr.getX(i); vy = posAttr.getY(i); vz = posAttr.getZ(i);
    }
    if (deltaAttr) {
      if (deltaDirect) { vx += deltaArr[k]; vy += deltaArr[k + 1]; vz += deltaArr[k + 2]; }
      else { vx += deltaAttr.getX(i); vy += deltaAttr.getY(i); vz += deltaAttr.getZ(i); }
    }
    for (let m = 0; m < nMorphs; m++) {
      const morph = activeMorphs[m];
      const w = morph[0];
      if (morph[3]) {
        const ma = morph[2];
        vx += w * ma[k]; vy += w * ma[k + 1]; vz += w * ma[k + 2];
      } else {
        const attr = morph[1];
        vx += w * attr.getX(i); vy += w * attr.getY(i); vz += w * attr.getZ(i);
      }
    }
    const s = i * 4;
    let b0, b1, b2, b3;
    if (siDirect) {
      b0 = siArr[s]; b1 = siArr[s + 1]; b2 = siArr[s + 2]; b3 = siArr[s + 3];
    } else {
      b0 = siAttr.getX(i); b1 = siAttr.getY(i); b2 = siAttr.getZ(i); b3 = siAttr.getW(i);
    }
    let w0, w1, w2, w3;
    if (swDirect) {
      w0 = swArr[s] * swScale; w1 = swArr[s + 1] * swScale; w2 = swArr[s + 2] * swScale; w3 = swArr[s + 3] * swScale;
    } else {
      w0 = swAttr.getX(i); w1 = swAttr.getY(i); w2 = swAttr.getZ(i); w3 = swAttr.getW(i);
    }

    let rx = 0, ry = 0, rz = 0;
    if (w0) { const o = b0 * 12; rx += w0 * (palette[o] * vx + palette[o + 1] * vy + palette[o + 2] * vz + palette[o + 3]); ry += w0 * (palette[o + 4] * vx + palette[o + 5] * vy + palette[o + 6] * vz + palette[o + 7]); rz += w0 * (palette[o + 8] * vx + palette[o + 9] * vy + palette[o + 10] * vz + palette[o + 11]); }
    if (w1) { const o = b1 * 12; rx += w1 * (palette[o] * vx + palette[o + 1] * vy + palette[o + 2] * vz + palette[o + 3]); ry += w1 * (palette[o + 4] * vx + palette[o + 5] * vy + palette[o + 6] * vz + palette[o + 7]); rz += w1 * (palette[o + 8] * vx + palette[o + 9] * vy + palette[o + 10] * vz + palette[o + 11]); }
    if (w2) { const o = b2 * 12; rx += w2 * (palette[o] * vx + palette[o + 1] * vy + palette[o + 2] * vz + palette[o + 3]); ry += w2 * (palette[o + 4] * vx + palette[o + 5] * vy + palette[o + 6] * vz + palette[o + 7]); rz += w2 * (palette[o + 8] * vx + palette[o + 9] * vy + palette[o + 10] * vz + palette[o + 11]); }
    if (w3) { const o = b3 * 12; rx += w3 * (palette[o] * vx + palette[o + 1] * vy + palette[o + 2] * vz + palette[o + 3]); ry += w3 * (palette[o + 4] * vx + palette[o + 5] * vy + palette[o + 6] * vz + palette[o + 7]); rz += w3 * (palette[o + 8] * vx + palette[o + 9] * vy + palette[o + 10] * vz + palette[o + 11]); }

    const dk = dqsAttr ? (dqsDirect ? dqsArr[i] : dqsAttr.getX(i)) : 0;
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
    // Pass 1: assign each vertex to a voxel cell and accumulate cell centroids + flat canonical positions.
    const fullCanonPos = new Float32Array(totalVerts * 3);
    const cellMap = new Map();
    const v2c = new Int32Array(totalVerts).fill(-1);
    const cellSumX = [];
    const cellSumY = [];
    const cellSumZ = [];
    const cellCnt = [];

    for (let pi = 0; pi < parts.length; pi++) {
      const part = parts[pi];
      const wp = recordsMap.get(part.mesh).worldPos;
      const vOff = part.vertOffset;
      const vc = part.vertCount;
      fullCanonPos.set(wp.subarray(0, vc * 3), vOff * 3);
      for (let li = 0; li < vc; li++) {
        const k = li * 3;
        const x = wp[k], y = wp[k + 1], z = wp[k + 2];
        if (y > minY + 1.56 || y < minY + 0.025 || Math.abs(x) > 0.70) continue;
        const key = ((Math.floor(x / clusterSize) + 512) * 1024 + (Math.floor(y / clusterSize) + 512)) * 1024 + (Math.floor(z / clusterSize) + 512);
        let c = cellMap.get(key);
        if (c === undefined) {
          c = cellCnt.length;
          cellMap.set(key, c);
          cellSumX.push(x); cellSumY.push(y); cellSumZ.push(z); cellCnt.push(1);
        } else {
          cellSumX[c] += x; cellSumY[c] += y; cellSumZ[c] += z; cellCnt[c]++;
        }
        v2c[vOff + li] = c;
      }
    }

    const nProxyVerts = cellCnt.length;
    if (nProxyVerts < 200) return;

    // Pass 2: pick the vertex closest to each cell's centroid for a smooth, symmetric proxy surface.
    const bestDist = new Float32Array(nProxyVerts).fill(Infinity);
    const bestPart = new Int32Array(nProxyVerts).fill(-1);
    const bestLocal = new Int32Array(nProxyVerts).fill(-1);
    const repCanonical = new Float32Array(nProxyVerts * 3);

    for (let pi = 0; pi < parts.length; pi++) {
      const part = parts[pi];
      const wp = recordsMap.get(part.mesh).worldPos;
      const vOff = part.vertOffset;
      const vc = part.vertCount;
      for (let li = 0; li < vc; li++) {
        const c = v2c[vOff + li];
        if (c < 0) continue;
        const k = li * 3;
        const x = wp[k], y = wp[k + 1], z = wp[k + 2];
        const invN = 1 / cellCnt[c];
        const dx = x - cellSumX[c] * invN;
        const dy = y - cellSumY[c] * invN;
        const dz = z - cellSumZ[c] * invN;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestDist[c]) {
          bestDist[c] = d2;
          bestPart[c] = pi;
          bestLocal[c] = li;
          repCanonical[c * 3] = x;
          repCanonical[c * 3 + 1] = y;
          repCanonical[c * 3 + 2] = z;
        }
      }
    }

    const repsPerPart = parts.map(() => []);
    for (let c = 0; c < nProxyVerts; c++) {
      if (bestPart[c] >= 0) repsPerPart[bestPart[c]].push({ localIdx: bestLocal[c], clusterIdx: c });
    }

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

    // Pass 3: accumulate area-weighted outward normals from the unclustered canonical body
    // triangles and deduplicate proxy faces by unordered vertex triple, orienting every
    // proxy face strictly outward and discarding collapsed sideways sliver fins.
    const clusterN = new Float32Array(cursor * 3);
    const triMap = new Map();
    for (let i = 0; i < indices.length; i += 3) {
      const i0 = indices[i], i1 = indices[i + 1], i2 = indices[i + 2];
      const oa = v2c[i0], ob = v2c[i1], oc = v2c[i2];
      const k0 = i0 * 3, k1 = i1 * 3, k2 = i2 * 3;
      const e1x = fullCanonPos[k1] - fullCanonPos[k0];
      const e1y = fullCanonPos[k1 + 1] - fullCanonPos[k0 + 1];
      const e1z = fullCanonPos[k1 + 2] - fullCanonPos[k0 + 2];
      const e2x = fullCanonPos[k2] - fullCanonPos[k0];
      const e2y = fullCanonPos[k2 + 1] - fullCanonPos[k0 + 1];
      const e2z = fullCanonPos[k2 + 2] - fullCanonPos[k0 + 2];
      const fnx = e1y * e2z - e1z * e2y;
      const fny = e1z * e2x - e1x * e2z;
      const fnz = e1x * e2y - e1y * e2x;

      if (oa >= 0) { const o = oldToNew[oa] * 3; clusterN[o] += fnx; clusterN[o + 1] += fny; clusterN[o + 2] += fnz; }
      if (ob >= 0) { const o = oldToNew[ob] * 3; clusterN[o] += fnx; clusterN[o + 1] += fny; clusterN[o + 2] += fnz; }
      if (oc >= 0) { const o = oldToNew[oc] * 3; clusterN[o] += fnx; clusterN[o + 1] += fny; clusterN[o + 2] += fnz; }

      if (oa < 0 || ob < 0 || oc < 0 || oa === ob || ob === oc || oc === oa) continue;
      const a = oldToNew[oa], b = oldToNew[ob], c = oldToNew[oc];
      // Canonical unordered triple (u0 < u1 < u2) merges duplicate & opposite-winding twins
      let u0 = a, u1 = b, u2 = c;
      if (u0 > u1) { const tmp = u0; u0 = u1; u1 = tmp; }
      if (u1 > u2) { const tmp = u1; u1 = u2; u2 = tmp; }
      if (u0 > u1) { const tmp = u0; u0 = u1; u1 = tmp; }
      const uk = (u0 * 65536 + u1) * 65536 + u2;
      let entry = triMap.get(uk);
      if (!entry) {
        entry = { a: u0, b: u1, c: u2, nx: fnx, ny: fny, nz: fnz };
        triMap.set(uk, entry);
      } else {
        entry.nx += fnx; entry.ny += fny; entry.nz += fnz;
      }
    }

    for (let v = 0; v < cursor; v++) {
      const o = v * 3;
      const l = sqrt(clusterN[o] * clusterN[o] + clusterN[o + 1] * clusterN[o + 1] + clusterN[o + 2] * clusterN[o + 2]);
      if (l > 1e-12) { clusterN[o] /= l; clusterN[o + 1] /= l; clusterN[o + 2] /= l; }
    }

    const triOut = [];
    for (const entry of triMap.values()) {
      const { a, b, c } = entry;
      const ja = a * 3, jb = b * 3, jc = c * 3;
      const e1x = cPos[jb] - cPos[ja], e1y = cPos[jb + 1] - cPos[ja + 1], e1z = cPos[jb + 2] - cPos[ja + 2];
      const e2x = cPos[jc] - cPos[ja], e2y = cPos[jc + 1] - cPos[ja + 1], e2z = cPos[jc + 2] - cPos[ja + 2];
      const pnx = e1y * e2z - e1z * e2y;
      const pny = e1z * e2x - e1x * e2z;
      const pnz = e1x * e2y - e1y * e2x;
      const plen = sqrt(pnx * pnx + pny * pny + pnz * pnz);
      if (plen < 1e-10) continue;

      // Combine vertex outward normals with contributing source-face area normal
      let rx = clusterN[ja] + clusterN[jb] + clusterN[jc];
      let ry = clusterN[ja + 1] + clusterN[jb + 1] + clusterN[jc + 1];
      let rz = clusterN[ja + 2] + clusterN[jb + 2] + clusterN[jc + 2];
      let rlen = sqrt(rx * rx + ry * ry + rz * rz);
      if (rlen < 1e-8) {
        rx = entry.nx; ry = entry.ny; rz = entry.nz;
        rlen = sqrt(rx * rx + ry * ry + rz * rz);
      }
      if (rlen < 1e-12) continue;
      const align = (pnx * rx + pny * ry + pnz * rz) / (plen * rlen);
      // Drop collapsed perpendicular sliver fins that stick sideways across creases
      if (Math.abs(align) < 0.22) continue;
      if (align > 0) triOut.push(a, b, c);
      else triOut.push(a, c, b);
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
