// Pose Studio Next 03 Voxel Inter-Layer Contact Ambient Occlusion (P0-3).
// Adapted from azakhary/humanoit (src/clothing/layer-light.js, MIT License).
// Projects occluding garment surface area into a compact local voxel grid over the
// overlap AABB, applies a separable tent blur, and samples an outward-hemisphere cone
// on receiver vertices (skin under collars/cuffs/waistbands, trousers under shirt hems,
// ankles/cuffs near footwear collars). Compatible with all 17 Pose Studio art styles.

import { Box3, BufferAttribute, DynamicDrawUsage, Vector3 } from 'three';
import { skinMeshToWorld } from './cloth-contact.js';

const { ceil, floor, max, min, sqrt } = Math;

// Occluder slot -> Receiver slot -> contact occlusion search radius (metres)
const RECEIVERS = {
  top:      { skin: 0.022, bottom: 0.026 },
  bottom:   { skin: 0.020 },
  footwear: { skin: 0.018, bottom: 0.022, top: 0.022 },
};

function deposit(grid, n, stride, x, y, z, a) {
  const i = floor(x), j = floor(y), k = floor(z);
  const at = i + n * j + stride * k;
  x -= i; y -= j; z -= k;
  const l = a * (1 - x), r = a * x;
  const p = (1 - y) * (1 - z), q = y * (1 - z), s = (1 - y) * z, t = y * z;
  grid[at] += l * p;              grid[at + 1] += r * p;
  grid[at + n] += l * q;          grid[at + n + 1] += r * q;
  grid[at + stride] += l * s;     grid[at + stride + 1] += r * s;
  grid[at + stride + n] += l * t; grid[at + stride + n + 1] += r * t;
}

function sampleGrid(grid, n, stride, x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z);
  const at = i + n * j + stride * k, b = at + stride;
  x -= i; y -= j; z -= k;
  const l = 1 - x;
  const a0 = (grid[at] * l + grid[at + 1] * x) * (1 - y) + (grid[at + n] * l + grid[at + n + 1] * x) * y;
  const c0 = (grid[b] * l + grid[b + 1] * x) * (1 - y) + (grid[b + n] * l + grid[b + n + 1] * x) * y;
  return a0 + (c0 - a0) * z;
}

function computeNormals(points, indices, out) {
  if (!out || out.length !== points.length) out = new Float32Array(points.length);
  else out.fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ux = points[b] - points[a], uy = points[b + 1] - points[a + 1], uz = points[b + 2] - points[a + 2];
    const vx = points[c] - points[a], vy = points[c + 1] - points[a + 1], vz = points[c + 2] - points[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    out[a] += nx; out[a + 1] += ny; out[a + 2] += nz;
    out[b] += nx; out[b + 1] += ny; out[b + 2] += nz;
    out[c] += nx; out[c + 1] += ny; out[c + 2] += nz;
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = sqrt(out[i] * out[i] + out[i + 1] * out[i + 1] + out[i + 2] * out[i + 2]);
    if (l > 1e-10) {
      const inv = 1 / l;
      out[i] *= inv; out[i + 1] *= inv; out[i + 2] *= inv;
    }
  }
  return out;
}

function scatterLayer(src, dst, outAO, radius, scratch) {
  const box = dst.box.clone().expandByScalar(radius * 3).intersect(src.box);
  if (box.isEmpty()) return scratch;
  const span = box.getSize(new Vector3());
  if (!Number.isFinite(span.lengthSq()) || span.lengthSq() < 1e-8) return scratch;

  let step = radius;
  const cells = d => ceil(d / step) + 10;
  while (cells(span.x) * cells(span.y) * cells(span.z) > 280000) step *= 1.45;
  const n = cells(span.x), m = cells(span.y), h = cells(span.z);
  const stride = n * m;
  const length = stride * h;
  if (scratch.length < length) scratch = new Float32Array(length);
  else scratch.fill(0, 0, length);

  const scale = 1 / step;
  const ox = box.min.x - 4 * step;
  const oy = box.min.y - 4 * step;
  const oz = box.min.z - 4 * step;
  const factor = 0.5 * scale * scale;

  const p = src.points, ids = src.indices;
  for (let i = 0; i < ids.length; i += 3) {
    const a = ids[i] * 3, b = ids[i + 1] * 3, c = ids[i + 2] * 3;
    const x = ((p[a] + p[b] + p[c]) / 3 - ox) * scale;
    if (x < 2 || x >= n - 3) continue;
    const y = ((p[a + 1] + p[b + 1] + p[c + 1]) / 3 - oy) * scale;
    if (y < 2 || y >= m - 3) continue;
    const z = ((p[a + 2] + p[b + 2] + p[c + 2]) / 3 - oz) * scale;
    if (z < 2 || z >= h - 3) continue;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx;
    const area = factor * sqrt(X * X + Y * Y + Z * Z);
    if (area > 1e-8) deposit(scratch, n, stride, x, y, z, area);
  }

  // Separable [0.25, 0.5, 0.25] tent filter along X, Y, Z
  for (const offset of [1, n, stride]) {
    const stepLine = offset === 1 ? n : offset === n ? stride : length;
    for (let line = 0; line < length; line += stepLine) {
      const end = line + stepLine;
      for (let k = 0; k < offset; k++) {
        let prev = 0;
        for (let i = line + k; i < end - offset; i += offset) {
          const old = scratch[i];
          scratch[i] = 0.25 * (prev + 2 * old + scratch[i + offset]);
          prev = old;
        }
      }
    }
  }

  const dp = dst.points, dn = dst.normals;
  for (let i = 0, v = 0; i < dp.length; i += 3, v++) {
    const x = (dp[i] - ox) * scale;
    if (x < 2 || x >= n - 3) continue;
    const y = (dp[i + 1] - oy) * scale;
    if (y < 2 || y >= m - 3) continue;
    const z = (dp[i + 2] - oz) * scale;
    if (z < 2 || z >= h - 3) continue;
    const nx = dn[i], ny = dn[i + 1], nz = dn[i + 2];
    const near = sampleGrid(scratch, n, stride, x + 0.45 * nx, y + 0.45 * ny, z + 0.45 * nz);
    const far  = sampleGrid(scratch, n, stride, x + 1.65 * nx, y + 1.65 * ny, z + 1.65 * nz);
    const coverage = near + 0.52 * far;
    if (coverage > 1e-4) {
      outAO[v] = 1 - (1 - outAO[v]) / (1 + 3.8 * coverage);
    }
  }
  return scratch;
}

export function ensureLayerAOAttribute(mesh) {
  const g = mesh?.geometry;
  const count = g?.attributes?.position?.count;
  if (!count) return null;
  let attr = g.attributes.layerAO;
  if (!attr || attr.count !== count) {
    attr = new BufferAttribute(new Float32Array(count), 1);
    attr.setUsage(DynamicDrawUsage);
    g.setAttribute('layerAO', attr);
  }
  return attr;
}

export function createLayerAOController({
  bones,
  skinned,
  bodyShape,
  enabled = true,
  strength = 0.48,
  onUpdated,
}) {
  let isEnabled = !!enabled;
  let aoStrength = strength;
  let scratch = new Float32Array(0);
  let lastSig = '';
  const layerCache = new WeakMap();
  const tmpV = new Vector3();

  let stats = { enabled: isEnabled, shadedVerts: 0, maxAO: 0, computeMs: 0 };

  function syncMaterialUniforms(mesh, active) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m?.uniforms?.uLayerAO) continue;
      m.uniforms.uLayerAO.value = active ? aoStrength : 0;
    }
  }

  function clearAll() {
    for (const m of skinned) {
      if (m.userData?.__outline) continue;
      const attr = m.geometry?.attributes?.layerAO;
      if (attr) {
        attr.array.fill(0);
        attr.needsUpdate = true;
      }
      syncMaterialUniforms(m, false);
    }
    lastSig = '';
    stats = { enabled: isEnabled, shadedVerts: 0, maxAO: 0, computeMs: 0 };
    onUpdated?.();
  }

  function sampleLayer(mesh, slot) {
    const g = mesh.geometry;
    const posAttr = g?.attributes?.position;
    const idxAttr = g?.index;
    if (!posAttr || !idxAttr) return null;
    const count = posAttr.count;
    let entry = layerCache.get(mesh);
    if (!entry || entry.count !== count) {
      entry = {
        count,
        points: new Float32Array(count * 3),
        normals: new Float32Array(count * 3),
        box: new Box3(),
      };
      layerCache.set(mesh, entry);
    }
    skinMeshToWorld(mesh, entry.points, { includeDelta: true });
    const pts = entry.points;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity;
    let x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < pts.length; i += 3) {
      const x = pts[i], y = pts[i + 1], z = pts[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    entry.box.min.set(x0, y0, z0);
    entry.box.max.set(x1, y1, z1);
    const drawCount = g.drawRange?.count;
    const rawIdx = idxAttr.array;
    const indices = Number.isFinite(drawCount) && drawCount < rawIdx.length ? rawIdx.subarray(0, drawCount) : rawIdx;
    return { mesh, slot, points: pts, normals: entry.normals, indices, box: entry.box, entry };
  }

  function buildSig(visibleMeshes) {
    let s = (bodyShape?.version || 0) + '|' + visibleMeshes.length;
    for (const m of visibleMeshes) {
      s += ':' + m.id + '@' + (m.geometry.attributes.position?.version || 0) + '/' + (m.geometry.attributes.aBodyDelta?.version || 0);
    }
    for (const name of ['pelvis', 'torso', 'leftUpperArm', 'rightUpperArm', 'leftThigh', 'rightThigh', 'leftShin', 'rightShin']) {
      const b = bones[name];
      if (!b) continue;
      const q = b.quaternion;
      s += '|' + Math.round(q.x * 1e3) + ',' + Math.round(q.y * 1e3) + ',' + Math.round(q.z * 1e3);
    }
    return s;
  }

  function update({ force = false, interactive = false } = {}) {
    if (!isEnabled) return stats;
    if (interactive && !force) return stats;

    const visible = [];
    let hasGarment = false;
    for (const m of skinned) {
      if (!m?.isSkinnedMesh || !m.visible || m.userData?.__outline) continue;
      const slot = m.userData?.wardrobe?.slot || 'skin';
      if (slot !== 'skin') hasGarment = true;
      visible.push({ mesh: m, slot });
    }
    if (!hasGarment) {
      clearAll();
      return stats;
    }

    const sig = buildSig(visible.map(v => v.mesh));
    if (!force && sig === lastSig) return stats;
    lastSig = sig;

    const t0 = performance.now();
    const layers = [];
    for (const { mesh, slot } of visible) {
      const sampled = sampleLayer(mesh, slot);
      if (sampled) layers.push(sampled);
    }

    let shadedVerts = 0;
    let maxAO = 0;

    for (const dst of layers) {
      const occluders = layers.filter(src => src !== dst && RECEIVERS[src.slot]?.[dst.slot]);
      const attr = ensureLayerAOAttribute(dst.mesh);
      if (!attr) continue;
      const outAO = attr.array;
      outAO.fill(0);

      if (occluders.length) {
        dst.normals = computeNormals(dst.points, dst.indices, dst.entry.normals);
        for (const src of occluders) {
          const radius = RECEIVERS[src.slot][dst.slot];
          scratch = scatterLayer(src, dst, outAO, radius, scratch);
        }
        for (let i = 0; i < outAO.length; i++) {
          const v = min(1, outAO[i]);
          outAO[i] = v;
          if (v > 0.05) shadedVerts++;
          if (v > maxAO) maxAO = v;
        }
      }
      attr.needsUpdate = true;
      syncMaterialUniforms(dst.mesh, isEnabled && occluders.length > 0);
    }

    const t1 = performance.now();
    stats = {
      enabled: isEnabled,
      shadedVerts,
      maxAO: +maxAO.toFixed(3),
      computeMs: +(t1 - t0).toFixed(2),
    };
    onUpdated?.();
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

  function setStrength(value) {
    const v = Number(value);
    if (!Number.isFinite(v)) return aoStrength;
    aoStrength = max(0, min(1, v));
    for (const m of skinned) {
      if (!m.userData?.__outline) syncMaterialUniforms(m, isEnabled);
    }
    onUpdated?.();
    return aoStrength;
  }

  return {
    get enabled() { return isEnabled; },
    get strength() { return aoStrength; },
    get stats() { return { ...stats }; },
    setEnabled,
    setStrength,
    invalidate() { lastSig = ''; },
    clear: clearAll,
    update,
  };
}
