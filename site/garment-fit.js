// Pose Studio Next 03 Garment Lattice Transfer & Fold-Preserving BVH Anti-Clipping (P0-3).
// Adapted from azakhary/humanoit (src/clothing/tailored-bind.js & fold-clearance.js, MIT License),
// coupled with Pose Studio's DQS-aware inverse skinning (site/tissue-skin.js).

import { Vector3 } from 'three';
import { createTriangleBVH, skinMeshToWorld } from './cloth-contact.js';
import { createSkinDifferential } from './tissue-skin.js';

const { floor, max, min, sqrt } = Math;

// ---------- 1. Sparse 22 mm 3D Lattice Transfer (from Humanoit tailored-bind.js) ----------
// Keeps overlapping trims, puffer baffles, collars, pockets, and loose folds coherent
// when transferring body proportion deltas from canonical Next 03 skin to garments.
const LATTICE_STRIDE = 0.022;
const bodyTreeCache = new WeakMap();

export function createLatticeBind(bodyPositions, bodyIndices, garmentWorldPos) {
  let tree = bodyTreeCache.get(bodyPositions);
  if (!tree) {
    tree = createTriangleBVH({ positions: bodyPositions, indices: bodyIndices, skin: false });
    bodyTreeCache.set(bodyPositions, tree);
  }

  const cells = [];
  const ids = new Map();
  const vertCount = (garmentWorldPos.length / 3) | 0;
  const corners = new Uint32Array(vertCount * 8);
  const blend = new Float32Array(vertCount * 8);

  function corner(i, j, k) {
    // Safe integer hash for typical [-2m, +2m] grid coords (~[-100, 100])
    const key = ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
    const hit = ids.get(key);
    if (hit !== undefined) return hit;
    const x = i * LATTICE_STRIDE;
    const y = j * LATTICE_STRIDE;
    const z = k * LATTICE_STRIDE;
    tree.closest(x, y, z, Infinity, null);
    const f = tree.face >= 0 ? tree.face : 0;
    const a = bodyIndices[f] * 3;
    const b = bodyIndices[f + 1] * 3;
    const c = bodyIndices[f + 2] * 3;
    const u = tree.u, v = tree.v, w = 1 - u - v;
    const id = cells.length;
    cells.push({ a, b, c, u, v, w });
    ids.set(key, id);
    return id;
  }

  for (let i = 0, h = 0; i < garmentWorldPos.length; i += 3) {
    const x = garmentWorldPos[i] / LATTICE_STRIDE;
    const y = garmentWorldPos[i + 1] / LATTICE_STRIDE;
    const z = garmentWorldPos[i + 2] / LATTICE_STRIDE;
    const a = floor(x), b = floor(y), c = floor(z);
    const fx = x - a, fy = y - b, fz = z - c;
    for (let l = 0; l < 8; l++, h++) {
      const dx = l & 1, dy = (l >> 1) & 1, dz = l >> 2;
      corners[h] = corner(a + dx, b + dy, c + dz);
      blend[h] = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz);
    }
  }

  const samples = new Float32Array(cells.length * 3);
  const out = new Float32Array(garmentWorldPos.length);

  function transferDelta(bodyWorldDelta) {
    for (let j = 0; j < cells.length; j++) {
      const { a, b, c, u, v, w } = cells[j];
      const o = j * 3;
      samples[o]     = w * bodyWorldDelta[a]     + u * bodyWorldDelta[b]     + v * bodyWorldDelta[c];
      samples[o + 1] = w * bodyWorldDelta[a + 1] + u * bodyWorldDelta[b + 1] + v * bodyWorldDelta[c + 1];
      samples[o + 2] = w * bodyWorldDelta[a + 2] + u * bodyWorldDelta[b + 2] + v * bodyWorldDelta[c + 2];
    }
    for (let i = 0, h = 0; i < out.length; i += 3) {
      let x = 0, y = 0, z = 0;
      for (let n = 0; n < 8; n++, h++) {
        const j = corners[h] * 3, bw = blend[h];
        x += bw * samples[j];
        y += bw * samples[j + 1];
        z += bw * samples[j + 2];
      }
      out[i] = x; out[i + 1] = y; out[i + 2] = z;
    }
    return out;
  }

  return { transferDelta, cellCount: cells.length };
}

// ---------- 2. Fold-Preserving Spatial-Hash Push-Out (from Humanoit fold-clearance.js) ----------
const FOLD_REACH = 0.04;
const FOLD_DEPTH = 0.008;
const MAX_PUSH = 0.026;
const cellKey = (x, y, z) =>
  ((floor(x / FOLD_REACH) + 512) * 1024 + (floor(y / FOLD_REACH) + 512)) * 1024 + (floor(z / FOLD_REACH) + 512);
const NEIGHBORS = [];
for (let i = -1; i <= 1; i++) {
  for (let j = -1; j <= 1; j++) {
    for (let k = -1; k <= 1; k++) {
      NEIGHBORS.push((i * 1024 + j) * 1024 + k);
    }
  }
}

function createFoldClearance() {
  // O(1)-per-cell voxel aggregation guarantees strictly O(N) runtime (< 2 ms)
  // even when hundreds of dense garment vertices penetrate the same 40 mm region.
  const grid = new Map();
  let count = 0;

  function support(x, y, z, nx, ny, nz, depth) {
    const id = cellKey(x, y, z);
    const influence = min(1, (depth - FOLD_DEPTH) / FOLD_DEPTH);
    const d = min(MAX_PUSH, depth * influence);
    const w = d * d;
    let cell = grid.get(id);
    if (!cell) {
      grid.set(id, { wx: x * w, wy: y * w, wz: z * w, nx: nx * w, ny: ny * w, nz: nz * w, wSum: w, depth: d });
      count++;
      return;
    }
    cell.wx += x * w; cell.wy += y * w; cell.wz += z * w;
    cell.nx += nx * w; cell.ny += ny * w; cell.nz += nz * w;
    cell.wSum += w;
    if (d > cell.depth) cell.depth = d;
    count++;
  }

  function apply(tree, source, out, clearance, clusters = null, restClearance = null) {
    if (!count) return 0;
    // Normalize representative per-cell support points & normals once
    for (const c of grid.values()) {
      const iw = c.wSum > 1e-12 ? 1 / c.wSum : 0;
      c.x = c.wx * iw; c.y = c.wy * iw; c.z = c.wz * iw;
      const nl = sqrt(c.nx * c.nx + c.ny * c.ny + c.nz * c.nz) || 1;
      c.nx /= nl; c.ny /= nl; c.nz /= nl;
    }
    let lifted = 0;
    const r2 = FOLD_REACH * FOLD_REACH;

    const liftVertex = (vi) => {
      if (restClearance && restClearance[vi] < -1e6) return;
      const i = vi * 3;
      const x = source[i], y = source[i + 1], z = source[i + 2];
      const id = cellKey(x, y, z);
      let amount = 0, nx = 0, ny = 0, nz = 0;
      for (let oi = 0; oi < NEIGHBORS.length; oi++) {
        const a = grid.get(id + NEIGHBORS[oi]);
        if (!a) continue;
        const dx = x - a.x, dy = y - a.y, dz = z - a.z;
        const f = 1 - (dx * dx + dy * dy + dz * dz) / r2;
        if (f <= 0) continue;
        const lift = f * a.depth;
        const w = lift * lift * a.depth;
        nx += w * a.nx; ny += w * a.ny; nz += w * a.nz;
        if (lift > amount) amount = lift;
      }
      const len = sqrt(nx * nx + ny * ny + nz * nz);
      if (len < 1e-10 || amount <= 1e-5) return;
      const gain = min(MAX_PUSH, amount) / len;
      let ax = x + nx * gain, ay = y + ny * gain, az = z + nz * gain;
      const tgtClear = restClearance ? restClearance[vi] : clearance;
      // Recheck after lifting across a curved limb/crease, keeping total push <= MAX_PUSH
      for (let step = 0; step < 2; step++) {
        if (!tree.closest(ax, ay, az, tgtClear + 0.024, null)) break;
        const gap = tree.dx * tree.nx + tree.dy * tree.ny + tree.dz * tree.nz;
        if (gap >= tgtClear - 1e-5) break;
        const d = min(MAX_PUSH, tgtClear - gap);
        ax += d * tree.nx; ay += d * tree.ny; az += d * tree.nz;
      }
      const tdx = ax - x, tdy = ay - y, tdz = az - z;
      const tlen = sqrt(tdx * tdx + tdy * tdy + tdz * tdz);
      if (tlen > MAX_PUSH) {
        const sc = MAX_PUSH / tlen;
        ax = x + tdx * sc; ay = y + tdy * sc; az = z + tdz * sc;
      }
      out[i] = ax; out[i + 1] = ay; out[i + 2] = az;
      lifted++;
    };

    if (clusters) {
      // Coarse cluster cull: only touch clusters whose cell neighborhood contains a fold support!
      for (let ci = 0; ci < clusters.length; ci++) {
        const cl = clusters[ci];
        const ri = cl.rep * 3;
        const cid = cellKey(source[ri], source[ri + 1], source[ri + 2]);
        let near = false;
        for (let oi = 0; oi < NEIGHBORS.length; oi++) {
          if (grid.has(cid + NEIGHBORS[oi])) { near = true; break; }
        }
        if (!near) continue;
        const mem = cl.members;
        for (let m = 0; m < mem.length; m++) liftVertex(mem[m]);
      }
    } else {
      const nVerts = (source.length / 3) | 0;
      for (let vi = 0; vi < nVerts; vi++) liftVertex(vi);
    }
    return lifted;
  }

  return { support, apply, get count() { return count; } };
}

// Clearance margins in metres per garment silhouette type
function clearanceFor(mesh) {
  const wd = mesh.userData?.wardrobe;
  if (!wd) return 0.0025;
  if (wd.id === 'puffer-jacket' || wd.id === 'jacket') return 0.0042;
  if (wd.id === 'oversized-long' || wd.id === 'sweatshirt' || wd.id === 'parachute-pants' || wd.id === 'baggy-denim' || wd.id === 'wide-pants') {
    return 0.0034;
  }
  return 0.0024;
}

// ---------- 3. Runtime Garment Anti-Clipping Controller ----------
function buildGarmentClusters(worldPos, cell = 0.014) {
  const n = (worldPos.length / 3) | 0;
  if (n < 3000) return null;
  const map = new Map();
  const clusters = [];
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    const x = worldPos[k], y = worldPos[k + 1], z = worldPos[k + 2];
    const key = ((floor(x / cell) + 512) * 1024 + (floor(y / cell) + 512)) * 1024 + (floor(z / cell) + 512);
    let cl = map.get(key);
    if (!cl) {
      cl = { rep: i, members: [i], maxR: 0 };
      map.set(key, cl);
      clusters.push(cl);
    } else {
      cl.members.push(i);
      const rk = cl.rep * 3;
      const dx = x - worldPos[rk], dy = y - worldPos[rk + 1], dz = z - worldPos[rk + 2];
      const r = sqrt(dx * dx + dy * dy + dz * dz);
      if (r > cl.maxR) cl.maxR = r;
    }
  }
  return clusters;
}

export function createGarmentFitController({
  bones,
  skinned,
  bodyCollider,
  bodyShape,
  enabled = true,
  onUpdated,
}) {
  let isEnabled = !!enabled;
  const cache = new WeakMap();
  const dTmp = new Vector3();
  const nodeArg = { id: 0, dq: 0 };

  let lastSig = '';
  let stats = {
    enabled: isEnabled,
    activeGarments: 0,
    pushedVerts: 0,
    foldLiftedVerts: 0,
    maxPushMm: 0,
    bvhMs: 0,
    solveMs: 0,
  };

  function getEntry(mesh) {
    let e = cache.get(mesh);
    const count = mesh.geometry?.attributes?.position?.count || 0;
    if (!e || e.count !== count) {
      const clearance = clearanceFor(mesh);
      const canonPos = bodyShape?.getCanonicalWorld?.(mesh) || null;
      const clusters = canonPos ? buildGarmentClusters(canonPos) : null;
      let restClearance = null;
      const cTree = bodyCollider?.canonicalTree;
      if (canonPos && cTree) {
        // Calibrate per-vertex target clearance from canonical bind pose so authored
        // interior lining/cuff/collar backfaces (already buried at rest) never puff outward,
        // while any NEW pose or proportion penetration is cleanly pushed outside skin!
        restClearance = new Float32Array(count);
        restClearance.fill(clearance);
        if (clusters) {
          for (let ci = 0; ci < clusters.length; ci++) {
            const cl = clusters[ci];
            const rk = cl.rep * 3;
            if (!cTree.closest(canonPos[rk], canonPos[rk + 1], canonPos[rk + 2], 0.028 + cl.maxR, null)) continue;
            const rgap = cTree.dx * cTree.nx + cTree.dy * cTree.ny + cTree.dz * cTree.nz;
            if (rgap > clearance + cl.maxR * 0.9) continue;
            const mem = cl.members;
            for (let m = 0; m < mem.length; m++) {
              const vi = mem[m], k = vi * 3;
              if (!cTree.closest(canonPos[k], canonPos[k + 1], canonPos[k + 2], 0.028, null)) continue;
              const g0 = cTree.dx * cTree.nx + cTree.dy * cTree.ny + cTree.dz * cTree.nz;
              if (g0 < -0.0018) restClearance[vi] = -1e9;
              else if (g0 < clearance) restClearance[vi] = max(0.0006, g0 - 0.0002);
            }
          }
        } else {
          for (let vi = 0; vi < count; vi++) {
            const k = vi * 3;
            if (!cTree.closest(canonPos[k], canonPos[k + 1], canonPos[k + 2], 0.028, null)) continue;
            const g0 = cTree.dx * cTree.nx + cTree.dy * cTree.ny + cTree.dz * cTree.nz;
            if (g0 < -0.0018) restClearance[vi] = -1e9;
            else if (g0 < clearance) restClearance[vi] = max(0.0006, g0 - 0.0002);
          }
        }
      }
      e = {
        count,
        srcWorld: new Float32Array(count * 3),
        outWorld: new Float32Array(count * 3),
        localPush: new Float32Array(count * 3),
        diff: createSkinDifferential(mesh),
        clusters,
        restClearance,
      };
      cache.set(mesh, e);
    }
    return e;
  }

  function activeGarments() {
    const list = [];
    for (const m of skinned) {
      const wd = m.userData?.wardrobe;
      if (!wd || !m.visible || m.userData?.__outline) continue;
      // Rigid footwear encloses the foot by design; skip BVH skin push-out on shoes
      if (wd.slot === 'footwear') continue;
      list.push(m);
    }
    return list;
  }

  function poseSignature(garments) {
    let s = (bodyShape?.version || 0) + '|' + garments.length;
    for (const m of garments) {
      s += ':' + m.id + '@' + (m.geometry.attributes.position?.version || 0);
    }
    // Sample core body joints to detect pose change cheaply
    for (const name of [
      'pelvis', 'spineLower', 'spineUpper', 'torso', 'neck',
      'leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand',
      'rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand',
      'leftThigh', 'leftShin', 'leftFoot', 'rightThigh', 'rightShin', 'rightFoot',
    ]) {
      const b = bones[name];
      if (!b) continue;
      const q = b.quaternion, p = b.position;
      s += '|' + Math.round(q.x * 1e4) + ',' + Math.round(q.y * 1e4) + ',' + Math.round(q.z * 1e4) + ',' + Math.round(q.w * 1e4);
      if (name === 'pelvis') s += '@' + Math.round(p.x * 1e4) + ',' + Math.round(p.y * 1e4) + ',' + Math.round(p.z * 1e4);
    }
    return s;
  }

  function clearAll() {
    for (const m of skinned) {
      if (m.userData?.wardrobe && !m.userData?.__outline) {
        bodyShape?.setClothPush(m, null, false);
      }
    }
    lastSig = '';
    stats = { enabled: isEnabled, activeGarments: 0, pushedVerts: 0, foldLiftedVerts: 0, maxPushMm: 0, bvhMs: 0, solveMs: 0 };
    onUpdated?.();
  }

  function update({ force = false, interactive = false } = {}) {
    if (!isEnabled || !bodyCollider || !bodyShape) return stats;
    if (interactive && !force) return stats;

    const garments = activeGarments();
    if (!garments.length) {
      stats = { enabled: isEnabled, activeGarments: 0, pushedVerts: 0, foldLiftedVerts: 0, maxPushMm: 0, bvhMs: 0, solveMs: 0 };
      return stats;
    }

    const sig = poseSignature(garments);
    if (!force && sig === lastSig) return stats;
    lastSig = sig;

    const t0 = performance.now();
    // 1. Sample unmasked posed body skin proxy & refit BVH
    const tree = bodyCollider.sample({ includeDelta: true });
    const t1 = performance.now();

    let totalPushed = 0;
    let totalFoldLifted = 0;
    let maxPush = 0;
    let anyMeshMutated = false;
    const searchLimit = 0.028;

    for (const mesh of garments) {
      // Reset previous clothPush BEFORE evaluating garment's baseline posed positions
      // so we never accumulate push-out across frames!
      bodyShape.setClothPush(mesh, null, false);

      const entry = getEntry(mesh);
      const { count, srcWorld, outWorld, localPush, diff, clusters, restClearance } = entry;
      const dqsAttr = mesh.geometry.attributes.dqsW;
      const clearance = clearanceFor(mesh);

      // Evaluate baseline posed garment vertices in world metres (fast palette skinning)
      skinMeshToWorld(mesh, srcWorld, { includeDelta: true });
      outWorld.set(srcWorld);

      // Pass 1: Detect penetrating / sub-clearance vertices against refitted skin BVH
      const fold = createFoldClearance();
      let meshPushed = 0;

      const testVertex = (i) => {
        const tgtClear = restClearance ? restClearance[i] : clearance;
        if (tgtClear < -1e6) return;
        const k = i * 3;
        const x = srcWorld[k], y = srcWorld[k + 1], z = srcWorld[k + 2];
        if (!tree.closest(x, y, z, searchLimit, null)) return;

        const gap = tree.dx * tree.nx + tree.dy * tree.ny + tree.dz * tree.nz;
        if (gap >= tgtClear) return;

        const depth = tgtClear - gap;
        if (gap < -0.0025 && tree.distSq > 0.015 * 0.015 && !tree.encloses(x, y, z)) return;

        const clampedDepth = min(MAX_PUSH, depth);
        if (clampedDepth > FOLD_DEPTH) {
          fold.support(x, y, z, tree.nx, tree.ny, tree.nz, clampedDepth);
        }

        let ax = x + clampedDepth * tree.nx;
        let ay = y + clampedDepth * tree.ny;
        let az = z + clampedDepth * tree.nz;

        if (clampedDepth > 0.003 && tree.closest(ax, ay, az, tgtClear + 0.016, null)) {
          const gap2 = tree.dx * tree.nx + tree.dy * tree.ny + tree.dz * tree.nz;
          if (gap2 < tgtClear - 1e-5) {
            const d2 = min(MAX_PUSH - clampedDepth, tgtClear - gap2);
            if (d2 > 0) {
              ax += d2 * tree.nx;
              ay += d2 * tree.ny;
              az += d2 * tree.nz;
            }
          }
        }

        outWorld[k] = ax;
        outWorld[k + 1] = ay;
        outWorld[k + 2] = az;
        meshPushed++;
      };

      if (clusters) {
        for (let ci = 0; ci < clusters.length; ci++) {
          const cl = clusters[ci];
          const rk = cl.rep * 3;
          if (!tree.closest(srcWorld[rk], srcWorld[rk + 1], srcWorld[rk + 2], searchLimit + cl.maxR, null)) continue;
          const rgap = tree.dx * tree.nx + tree.dy * tree.ny + tree.dz * tree.nz;
          if (rgap > clearance + cl.maxR * 0.85) continue;
          const mem = cl.members;
          for (let m = 0; m < mem.length; m++) testVertex(mem[m]);
        }
      } else {
        for (let i = 0; i < count; i++) testVertex(i);
      }

      // Pass 2: Fold-preserving coherent patch lift for deep creases (Humanoit fold-clearance.js)
      let lifted = 0;
      if (fold.count > 0) {
        lifted = fold.apply(tree, srcWorld, outWorld, clearance, clusters, restClearance);
        totalFoldLifted += lifted;
      }

      if (!meshPushed && !lifted) continue;

      // Pass 3: Map world push-out vectors cleanly back into bind space via DQS-aware inverse skinning
      diff.prepareSkin();
      localPush.fill(0);
      let wroteAny = false;

      for (let i = 0; i < count; i++) {
        const k = i * 3;
        let dx = outWorld[k] - srcWorld[k];
        let dy = outWorld[k + 1] - srcWorld[k + 1];
        let dz = outWorld[k + 2] - srcWorld[k + 2];
        const lenSq = dx * dx + dy * dy + dz * dz;
        if (lenSq < 1e-10) continue;

        let len = sqrt(lenSq);
        if (len > MAX_PUSH) {
          const sc = MAX_PUSH / len;
          dx *= sc; dy *= sc; dz *= sc;
          len = MAX_PUSH;
        }
        if (len > maxPush) maxPush = len;

        dTmp.set(dx, dy, dz);
        nodeArg.id = i;
        nodeArg.dq = dqsAttr ? dqsAttr.getX(i) : 0;
        if (!diff.invertSkin(nodeArg, dTmp, null)) continue;

        localPush[k] = dTmp.x;
        localPush[k + 1] = dTmp.y;
        localPush[k + 2] = dTmp.z;
        wroteAny = true;
      }

      if (wroteAny) {
        bodyShape.setClothPush(mesh, localPush, true);
        totalPushed += meshPushed;
        anyMeshMutated = true;
      }
    }

    const t2 = performance.now();
    stats = {
      enabled: isEnabled,
      activeGarments: garments.length,
      pushedVerts: totalPushed,
      foldLiftedVerts: totalFoldLifted,
      maxPushMm: +(maxPush * 1000).toFixed(2),
      bvhMs: +(t1 - t0).toFixed(2),
      solveMs: +(t2 - t1).toFixed(2),
    };
    if (anyMeshMutated || force) onUpdated?.();
    return stats;
  }

  function setEnabled(value) {
    const next = !!value;
    if (isEnabled === next) return isEnabled;
    isEnabled = next;
    if (!isEnabled) clearAll();
    else update({ force: true });
    return isEnabled;
  }

  return {
    get enabled() { return isEnabled; },
    get stats() { return { ...stats }; },
    setEnabled,
    invalidate() { lastSig = ''; },
    clear: clearAll,
    update,
  };
}
