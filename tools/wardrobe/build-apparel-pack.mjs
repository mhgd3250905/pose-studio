// node tools/wardrobe/build-apparel-pack.mjs
// Generates remodeled/polished wardrobe GLBs (tank, sweatshirt, jacket, raglan,
// shorts, joggers, wide-pants, barrel-pants, cargo-pants, track-pants, denim-pants)
// in site/model/wardrobe/, preserving coach-v6j.glb skeleton, _DQS, and pose-space correctives.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { appendRolledBand, collectRimEdges, smoothCollarRim } from './collar-helper.mjs';

const vendor = name => pathToFileURL(path.resolve('site/vendor', name)).href;
const threeUrl = vendor('three.module.min.js');
registerHooks({
  resolve(name, context, next) {
    return name === 'three' ? { url: threeUrl, shortCircuit: true } : next(name, context);
  },
});
const [T, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
  import(threeUrl),
  import(vendor('addons/GLTFLoader.js')),
  import(vendor('addons/meshopt_decoder.module.js')),
]);

const INPUT = 'site/model/coach-v6j.glb';
const OUT_DIR = 'site/model/wardrobe';
const ONLY = new Set(process.argv.slice(2).filter(a => !a.startsWith('-')));
const want = id => !ONLY.size || ONLY.has(id);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.parseAsync(new Uint8Array(fs.readFileSync(INPUT)).buffer, '');
gltf.scene.updateMatrixWorld(true);
const source = gltf.parser.json;

const baked = new Map();
gltf.scene.traverse(mesh => {
  if (mesh.isSkinnedMesh) baked.set(gltf.parser.associations.get(mesh).primitives, mesh);
});
assert.equal(source.skins.length, 1);
const inverseBind = await gltf.parser.getDependency('accessor', source.skins[0].inverseBindMatrices);
const skinMeshRef = baked.get(0);
const boneIndex = name => {
  const i = skinMeshRef.skeleton.bones.findIndex(b => b.name === name);
  assert.ok(i >= 0, `Missing bone ${name}`);
  return i;
};

const ease = t => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};
const weldKey = p => p.toArray().map(x => Math.round(x * 200000)).join(',');
const sample = (attr, { a, b, t }, k) => (1 - t) * attr.getComponent(a, k) + t * attr.getComponent(b, k);

// ---------------------------------------------------------------------------
// Shared topology & surface ease helpers (consistent with build-garments.mjs)
// ---------------------------------------------------------------------------
function topology(mesh, cut) {
  const originalCount = mesh.geometry.attributes.position.count;
  const sourceIndices = mesh.geometry.index.array;
  if (!cut) {
    return {
      vertices: Array.from({ length: originalCount }, (_, a) => ({ a, b: a, t: 0 })),
      indices: [...sourceIndices],
    };
  }
  const p = new T.Vector3();
  const signs = Array.from({ length: originalCount }, (_, i) =>
    cut(mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld), i)
  );
  const vertices = [], indices = [], existing = new Map(), cuts = new Map();
  const original = a => {
    if (!existing.has(a)) { existing.set(a, vertices.length); vertices.push({ a, b: a, t: 0 }); }
    return existing.get(a);
  };
  const intersect = (a, b) => {
    if (b < a) [a, b] = [b, a];
    const t = signs[a] / (signs[a] - signs[b]);
    if (t < 1e-8) return original(a);
    if (t > 1 - 1e-8) return original(b);
    const edge = `${a}:${b}`;
    if (!cuts.has(edge)) { cuts.set(edge, vertices.length); vertices.push({ a, b, t }); }
    return cuts.get(edge);
  };
  for (let i = 0; i < sourceIndices.length; i += 3) {
    const face = [sourceIndices[i], sourceIndices[i + 1], sourceIndices[i + 2]], clipped = [];
    for (let j = 0; j < 3; j++) {
      const a = face[j], b = face[(j + 1) % 3];
      if (signs[a] >= 0) clipped.push(original(a));
      if ((signs[a] >= 0) !== (signs[b] >= 0)) clipped.push(intersect(a, b));
    }
    for (let j = 1; j < clipped.length - 1; j++) {
      const tri = [clipped[0], clipped[j], clipped[j + 1]];
      if (new Set(tri).size === 3) indices.push(...tri);
    }
  }
  return { vertices, indices };
}

function cutEdges(world, indices) {
  const keys = world.map(weldKey), counts = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = indices[i + j], b = indices[i + (j + 1) % 3];
      const key = [keys[a], keys[b]].sort().join(':');
      const edge = counts.get(key) ?? { count: 0, a, b };
      edge.count++;
      counts.set(key, edge);
    }
  }
  return [...counts.values()].filter(edge => edge.count === 1);
}

function surfaceNeighbors(world, indices) {
  const ids = new Map(), points = [], neighbors = [], representatives = [];
  const welded = world.map((p, i) => {
    const key = weldKey(p);
    if (!ids.has(key)) {
      ids.set(key, points.length);
      points.push(p);
      neighbors.push(new Set());
      representatives.push(i);
    }
    return ids.get(key);
  });
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = welded[indices[i + j]], b = welded[indices[i + (j + 1) % 3]];
      if (a !== b) { neighbors[a].add(b); neighbors[b].add(a); }
    }
  }
  return { welded, points, neighbors, representatives };
}

function relaxationDelta(values, neighbors, mask, passes, limit, strength = 0.52) {
  const active = mask.map((w, i) => (w && neighbors[i].size ? i : -1)).filter(i => i !== -1);
  let current = values.map(v => v.clone()), next = values.map(v => v.clone());
  const average = new T.Vector3();
  for (let pass = 0; pass < passes; pass++) {
    for (const i of active) {
      average.set(0, 0, 0);
      for (const j of neighbors[i]) average.add(current[j]);
      next[i].copy(current[i]).lerp(average.multiplyScalar(1 / neighbors[i].size), strength * mask[i]);
    }
    [current, next] = [next, current];
  }
  return current.map((v, i) => v.sub(values[i]).clampLength(0, limit));
}

function softenTorso(world, indices, edges) {
  const { welded, points, neighbors } = surfaceNeighbors(world, indices);
  const rim = new Set(edges.flatMap(({ a, b }) => [welded[a], welded[b]]));
  const radial = points.map(p => new T.Vector3(p.x, 0, p.z + 0.022));
  const radius = Float32Array.from(radial, p => p.length());
  const mask = points.map((p, i) => {
    const pinRim = rim.has(i) && (p.y < 1.03 || p.y > 1.34 || Math.abs(p.x) > 0.12);
    return pinRim ? 0 : ease((p.y - 0.995) / 0.035) * (1 - ease((p.y - 1.304) / 0.068));
  });
  let r = radius.slice(), next = radius.slice();
  for (let pass = 0; pass < 72; pass++) {
    for (let i = 0; i < r.length; i++) {
      const adj = neighbors[i];
      if (!mask[i] || !adj.size) { next[i] = r[i]; continue; }
      let avg = 0;
      for (const j of adj) avg += r[j];
      next[i] = r[i] + 0.53 * mask[i] * (avg / adj.size - r[i]);
    }
    [r, next] = [next, r];
  }
  const offset = radial.map((p, i) => p.normalize().multiplyScalar(Math.max(-0.007, Math.min(0.007, r[i] - radius[i]))));
  return welded.map(i => offset[i]);
}

function addEase(point, slot) {
  const cap = v => Math.max(-1, Math.min(1, v));
  if (slot === 'top') {
    const slack = 1 - 0.68 * ease((point.y - 1.295) / 0.115);
    const hem = 1 - ease((point.y - 0.994) / 0.150);
    return new T.Vector3(
      (0.012 + 0.005 * hem) * cap(point.x / 0.14) * slack,
      0.002 * ease((point.y - 1.34) / 0.1) - 0.012 * hem,
      (0.010 + 0.005 * hem) * cap((point.z + 0.022) / 0.078) * slack
    );
  }
  const hip = ease((point.y - 0.78) / 0.19), side = Math.sign(point.x);
  const thigh = cap((Math.abs(point.x) - 0.084) / 0.074) * side * ease(Math.abs(point.x) / 0.042);
  const crotch = Math.exp(-((point.x / 0.052) ** 2)) * ease((point.y - 0.72) / 0.08) * (1 - ease((point.y - 0.89) / 0.07));
  return new T.Vector3(
    (0.011 * (1 - hip) * thigh + 0.009 * hip * cap(point.x / 0.158)) * ease(Math.abs(point.x) / 0.036),
    -0.015 * crotch,
    0.010 * cap((point.z + 0.018) / 0.095) + 0.008 * crotch * Math.sign(point.z + 0.01)
  );
}

function jerseyEase(p) {
  const { x, y, z } = p;
  const v = addEase(p, 'top');
  const trunk = 1 - ease((y - 1.265) / 0.110);
  const hem = 1 - ease((y - 1.01) / 0.18);
  v.x += Math.tanh(x / 0.10) * (0.014 + 0.012 * hem) * trunk;
  v.z += Math.tanh((z + 0.018) / 0.065) * (0.010 + 0.006 * hem) * trunk;
  v.y -= hem * (0.012 + 0.013 * (1 - ease((z + 0.07) / 0.15)) - 0.010 * ease((Math.abs(x) - 0.105) / 0.054));
  return v;
}

function tankEase(p) {
  const { x, y, z } = p;
  const v = jerseyEase(p);
  const width = Math.abs(x);
  const strap = ease((y - 1.36) / 0.06) * ease((width - 0.058) / 0.045);
  // Keep shoulder straps seated flush along the upper deltoid/trapezius curve without floating bumps
  v.x -= Math.tanh(x / 0.09) * 0.002 * strap;
  v.y -= 0.0025 * strap;
  v.z -= Math.tanh((z + 0.016) / 0.06) * 0.0015 * strap;
  // Relaxed clean boxy hem drape
  const hem = 1 - ease((y - 1.02) / 0.16);
  v.x += Math.tanh(x / 0.11) * 0.005 * hem;
  v.z += Math.tanh((z + 0.012) / 0.07) * 0.004 * hem;
  return v;
}

function sweatshirtEase({ x, y, z }) {
  const reach = Math.abs(x);
  const hem = 1 - ease((y - 0.992) / 0.128);
  const neck = 1 - 0.78 * ease((y - 1.372) / 0.068) * (1 - ease((reach - 0.068) / 0.078));
  const torso = new T.Vector3(
    Math.tanh(x / 0.12) * (0.022 + 0.018 * hem) * neck,
    -0.018 * hem,
    Math.tanh((z + 0.012) / 0.082) * (0.024 + 0.020 * hem) * neck
  );
  // Natural sloped drop-shoulder sleeve (zero football-pad upward bulge)
  const u = Math.max(0, Math.min(1, (reach - 0.22) / 0.414));
  const cy = 1.358 - 0.022 * u, cz = -0.006 - 0.013 * Math.sin(u * Math.PI * 0.82);
  const yy = y - cy, zz = z - cz, a = Math.atan2(zz, yy);
  const cuff = ease((reach - 0.588) / 0.024);
  const drape = 0.0018 * Math.sin(a * 3 + reach * 16) * (1 - cuff);
  const radiusY = 0.063 - 0.013 * u - 0.018 * cuff + drape;
  const radiusZ = 0.063 - 0.012 * u - 0.017 * cuff + drape;
  const arm = new T.Vector3(
    0,
    0.90 * (Math.cos(a) * radiusY - yy) - 0.003 * (1 - cuff),
    0.90 * (Math.sin(a) * radiusZ - zz)
  );
  return torso.lerp(arm, ease((reach - 0.185) / 0.135));
}

function jacketEase(p) {
  const v = sweatshirtEase(p);
  const torsoOnly = 1 - ease((Math.abs(p.x) - 0.185) / 0.095);
  // Crisp outer layer clearance (+8 mm chest/back) with structured straight hem & clean shoulder line
  v.x += Math.tanh(p.x / 0.095) * 0.008 * torsoOnly;
  v.z += Math.tanh((p.z + 0.012) / 0.068) * 0.014 * torsoOnly;
  v.y -= 0.006 * (1 - ease((p.y - 1.01) / 0.14));
  return v;
}

function innerTeeEase(p) {
  const v = jerseyEase(p);
  // Tuck inner crew tee -9 mm cleanly behind open jacket panels
  v.x -= Math.tanh(p.x / 0.09) * 0.004;
  v.z -= Math.tanh((p.z + 0.015) / 0.07) * 0.009;
  return v;
}

function raglanEase(p) {
  const { x, y, z } = p, width = Math.abs(x);
  const v = jerseyEase(p);
  const atHem = 1 - ease((y - 1.01) / 0.21);
  // Baseball curved shirttail hem + clean back waistband clearance
  const centerDip = Math.exp(-((width / 0.095) ** 2));
  v.y -= 0.013 * atHem * centerDip;
  const backWaist = 1 - ease((z + 0.03) / 0.07);
  v.z -= 0.025 * atHem * backWaist;
  v.x += Math.tanh(x / 0.10) * 0.010 * atHem;
  const u = ease((width - 0.22) / 0.26);
  const cy = 1.362 - 0.016 * u, cz = -0.006 - 0.007 * u;
  const yy = y - cy, zz = z - cz, ang = Math.atan2(zz, yy);
  const sleeve = new T.Vector3(
    0,
    Math.cos(ang) * (0.059 - 0.009 * u) - yy - 0.002 * u,
    Math.sin(ang) * (0.062 - 0.009 * u) - zz
  );
  return v.lerp(sleeve, ease((width - 0.175) / 0.135));
}

function sectionOffset(x, z, centerX, centerZ, inner, outer, back, front) {
  const dx = x - centerX, dz = z - centerZ;
  const radiusX = dx < 0 ? inner : outer;
  const radiusZ = dz < 0 ? back : front;
  const scale = 1 / Math.max(0.25, Math.hypot(dx / radiusX, dz / radiusZ)) - 1;
  return new T.Vector3(dx * scale, 0, dz * scale);
}

// Smooth full-rise trouser base: attenuates ONLY X near x=0 so legs never cross symmetry plane,
// while preserving smooth positive Z/Y drape across the crotch bridge (no dark pinched shadow).
function smoothTrouserBase({ x, y, z }, cfg) {
  const side = Math.sign(x), width = Math.abs(x);
  const { centerXFn, centerZFn, radiiFn, waistExtraY = 0, dropY = 0, frontCrease = 0 } = cfg;
  const centerX = centerXFn(y);
  const centerZ = centerZFn(y);
  const [inner, outer, back, front] = radiiFn(y);
  const leg = sectionOffset(width, z, centerX, centerZ, inner, outer, back, front);
  if (frontCrease > 0) {
    const cr = Math.exp(-(((width - centerX) / 0.017) ** 2));
    leg.z += frontCrease * cr * ease((z - centerZ - 0.020) / 0.024) * ease((y - 0.18) / 0.06) * (1 - ease((y - 0.72) / 0.10));
  }

  const waist = ease((y - 0.86) / 0.15);
  const seatWidth = 0.168 - 0.022 * waist;
  const seatZ = 0.012 + 0.010 * waist;
  const seat = sectionOffset(width, z, 0, seatZ, seatWidth, seatWidth, 0.124 - 0.006 * waist, 0.110 - 0.006 * waist);
  const joined = ease((y - 0.745) / 0.105);
  const offset = leg.lerp(seat, joined).multiplyScalar(0.95);

  // Prevent inner-leg cross-over at x=0 without collapsing Z or Y (crotch stays gently dropped & clean)
  const centerMask = 1 - ease(width / 0.044);
  const crotchYBand = ease((y - 0.71) / 0.07) * (1 - ease((y - 0.89) / 0.07));
  offset.x *= side * ease(width / 0.032);
  offset.y = dropY - 0.018 * centerMask * crotchYBand + waistExtraY * waist;
  return offset;
}

function shortsEase(p) {
  const { y } = p;
  const hem = 1 - ease((y - 0.565) / 0.18);
  const t = 1 - ease((y - 0.56) / 0.24);
  return smoothTrouserBase(p, {
    centerXFn: () => 0.082,
    centerZFn: py => -0.002 + 0.018 * ease((py - 0.54) / 0.24),
    radiiFn: () => [
      0.070 + 0.006 * t,
      0.082 + 0.014 * hem,
      0.086 + 0.010 * hem,
      0.090 + 0.010 * hem,
    ],
    dropY: -0.006 * hem,
  });
}

function joggersEase(p) {
  const { y } = p;
  const cuff = 1 - ease((y - 0.212) / 0.036); // cinched ankle cuff below y=0.215
  const pool = ease((y - 0.215) / 0.04) * (1 - ease((y - 0.34) / 0.12));
  const thigh = ease((y - 0.45) / 0.30);
  const dropY = -0.016 * (1 - ease((y - 0.20) / 0.16));
  return smoothTrouserBase(p, {
    centerXFn: () => 0.084,
    centerZFn: py => -0.018 + 0.034 * ease((py - 0.30) / 0.36),
    radiiFn: () => {
      const i = (0.062 + 0.010 * thigh + 0.006 * pool) * (1 - 0.18 * cuff);
      const o = (0.072 + 0.020 * thigh + 0.012 * pool) * (1 - 0.28 * cuff);
      const b = (0.072 + 0.022 * thigh + 0.012 * pool) * (1 - 0.26 * cuff);
      const f = (0.074 + 0.024 * thigh + 0.014 * pool) * (1 - 0.26 * cuff);
      return [i, o, b, f];
    },
    dropY,
  });
}

function croppedKneeScale(flex) {
  return 1 - 0.72 * ease((flex - 45) / 75) - 0.17 * ease((flex - 120) / 45);
}

function widePantsEase(p) {
  return smoothTrouserBase(p, {
    centerXFn: () => 0.085,
    centerZFn: py => -0.008 + 0.026 * ease((py - 0.34) / 0.42),
    radiiFn: py => {
      const thigh = ease((py - 0.52) / 0.32);
      const flare = 1 - ease((py - 0.20) / 0.42);
      return [
        0.072 + 0.010 * thigh + 0.005 * flare,
        0.090 + 0.004 * thigh + 0.012 * flare,
        0.086 + 0.016 * thigh + 0.010 * flare,
        0.088 + 0.016 * thigh + 0.012 * flare,
      ];
    },
    dropY: -0.068 * (1 - ease((p.y - 0.15) / 0.24)),
    frontCrease: 0.0055,
  });
}

function barrelPantsEase(p) {
  // Architectural horseshoe / scimitar barrel silhouette:
  // Keep centerX at the true leg centroid (~0.083) so inner/outer leg sides NEVER flip across centerX,
  // keep inner radius wide enough to clear inner leg skin everywhere, and expand outer radius smoothly!
  const u = Math.max(0, Math.min(1, (p.y - 0.19) / 0.56));
  const bow = Math.sin(u * Math.PI);
  const res = smoothTrouserBase(p, {
    centerXFn: () => 0.083,
    centerZFn: py => -0.014 + 0.032 * ease((py - 0.28) / 0.40),
    radiiFn: py => {
      const bu = Math.max(0, Math.min(1, (py - 0.19) / 0.56));
      const b = Math.sin(bu * Math.PI);
      const upper = ease((py - 0.52) / 0.25);
      return [
        0.068 + 0.010 * b + 0.008 * upper,
        0.060 + 0.056 * b + 0.018 * upper,
        0.062 + 0.036 * b + 0.022 * upper,
        0.064 + 0.044 * b + 0.022 * upper,
      ];
    },
    dropY: -0.008 * (1 - ease((p.y - 0.20) / 0.16)),
  });
  // Gentle outward lateral sweep of the barrel mid-curve without pinching the inner seam
  const side = Math.sign(p.x);
  res.x += side * 0.014 * bow * ease((Math.abs(p.x) - 0.04) / 0.05);
  return res;
}

function cargoPantsEase(p) {
  const { y } = p;
  const calf = ease((y - 0.20) / 0.17), thigh = ease((y - 0.49) / 0.26);
  const cuff = ease((y - 0.189) / 0.034);
  return smoothTrouserBase(p, {
    centerXFn: () => 0.084,
    centerZFn: py => -0.018 + 0.030 * ease((py - 0.36) / 0.22),
    radiiFn: () => [
      0.062 + 0.010 * cuff + 0.012 * calf + 0.010 * thigh,
      0.052 + 0.018 * cuff + 0.018 * calf + 0.024 * thigh,
      0.054 + 0.018 * cuff + 0.019 * calf + 0.023 * thigh,
      0.054 + 0.017 * cuff + 0.021 * calf + 0.026 * thigh,
    ],
    dropY: -0.016 * (1 - ease((y - 0.20) / 0.19)),
  });
}

function widePantsBase({ x, y, z }, taperScale = 1.0) {
  return smoothTrouserBase({ x, y, z }, {
    centerXFn: py => 0.085,
    centerZFn: py => -0.011 + 0.028 * ease((py - 0.36) / 0.40),
    radiiFn: py => {
      const thigh = ease((py - 0.49) / 0.30);
      const ankle = 1 - ease((py - 0.17) / 0.16);
      const flare = 1 - ease((py - 0.19) / 0.37);
      return [
        (0.068 + 0.014 * thigh + 0.004 * flare) * taperScale,
        (0.076 + 0.008 * thigh + 0.010 * flare) * taperScale,
        (0.071 + 0.030 * thigh + 0.006 * flare) * taperScale,
        (0.073 + 0.030 * thigh + 0.009 * ankle) * taperScale,
      ];
    },
    dropY: -0.064 * (1 - ease((y - 0.149) / 0.240)),
  });
}

const trackPantsEase = p => widePantsBase(p, 0.94 + 0.10 * ease((p.y - 0.56) / 0.22));
const denimPantsEase = p => widePantsBase(p, 0.98 + 0.04 * ease((p.y - 0.62) / 0.20));

function softenTrouserRise(surface, slack) {
  const { welded, points, neighbors, representatives } = surface;
  const eased = points.map((p, i) => p.clone().add(slack[representatives[i]]));
  const mask = points.map(({ x, y }) =>
    ease((y - 0.741) / 0.062) * (1 - ease((y - 0.877) / 0.071)) * (1 - ease((Math.abs(x) - 0.031) / 0.074))
  );
  const adjustment = relaxationDelta(eased, neighbors, mask, 32, 0.008);
  for (let i = 0; i < slack.length; i++) slack[i].add(adjustment[welded[i]]);
}

function softenTrouserKnee(deltas, surface) {
  const { welded, points, neighbors, representatives } = surface;
  const mask = points.map(({ x, y, z }) =>
    ease((y - 0.408) / 0.070) * (1 - ease((y - 0.552) / 0.062))
    * (1 - ease((Math.abs(x) - 0.035) / 0.036)) * (1 - ease((Math.abs(z + 0.022) - 0.031) / 0.035))
  );
  const values = representatives.map(i => new T.Vector3().fromArray(deltas, i * 3));
  const adjustment = relaxationDelta(values, neighbors, mask, 52, 0.020);
  for (let i = 0; i < welded.length; i++) {
    const c = adjustment[welded[i]];
    deltas[i * 3] += c.x; deltas[i * 3 + 1] += c.y; deltas[i * 3 + 2] += c.z;
  }
}

function bentThighEase(point, target, direction) {
  const { x, y, z } = point;
  const band = ease((y - 0.615) / 0.046) * (1 - ease((y - 0.731) / 0.061));
  const center = Math.abs(x);
  const inseam = ease((center - 0.012) / 0.018) * (1 - ease((center - 0.065) / 0.032));
  const back = 1 - ease((z + 0.067) / 0.050);
  const right = 1 - ease((x + 0.033) / 0.066);
  const side = target.side === 'right' ? right : target.side === 'left' ? 1 - right : 1;
  const clearance = band * inseam * back * side;
  return new T.Vector3(-0.007 * Math.tanh(x / 0.023), -0.008, -0.011).multiplyScalar(clearance).applyMatrix3(direction);
}

function bentKneeEase({ x, y, z }, target, flex, direction) {
  const side = target.side === 'left' ? 1 : -1;
  const band = ease((y - 0.34) / 0.12) * (1 - ease((y - 0.54) / 0.12));
  const bend = ease((flex - 60) / 60);
  const rear = 1 - ease((z + 0.054) / 0.055);
  const lateral = ease((x * side - 0.10) / 0.044);
  const leg = ease(x * side / 0.035);
  return new T.Vector3(side * 0.019 * lateral, 0, -0.027 * rear).multiplyScalar(band * bend * leg).applyMatrix3(direction);
}

function makeSleeveSource(shirt, arms) {
  const count = shirt.geometry.attributes.position.count;
  const length = count + arms.geometry.attributes.position.count;
  const join = (a, b) => ({
    count: length,
    getComponent(i, k) {
      return (i < count ? a?.getComponent(i, k) : b?.getComponent(i - count, k)) ?? 0;
    },
  });
  const geometry = {
    attributes: Object.fromEntries(Object.keys(shirt.geometry.attributes).map(name => [
      name, join(shirt.geometry.attributes[name], arms.geometry.attributes[name]),
    ])),
    getAttribute(name) { return this.attributes[name]; },
    index: { array: [...shirt.geometry.index.array, ...arms.geometry.index.array.map(i => i + count)] },
    morphAttributes: Object.fromEntries(['position', 'normal'].map(name => [
      name, source.meshes[0].primitives[1].targets.map((_, i) =>
        join(shirt.geometry.morphAttributes[name]?.[i], arms.geometry.morphAttributes[name]?.[i])
      ),
    ])),
  };
  return {
    geometry, matrixWorld: shirt.matrixWorld, shirtCount: count,
    getVertexPosition: (i, v) => (i < count ? shirt.getVertexPosition(i, v) : arms.getVertexPosition(i - count, v)),
    applyBoneTransform: (i, v) => shirt.applyBoneTransform(i, v),
  };
}

function packAttributes(mesh, vertices) {
  const sg = mesh.geometry.attributes;
  const joints = new Uint8Array(vertices.length * 4), weights = new Uint8Array(joints.length);
  for (const [i, { a, b, t }] of vertices.entries()) {
    const combined = new Map();
    for (const [index, fraction] of [[a, 1 - t], [b, t]]) {
      for (let j = 0; j < 4; j++) {
        const bone = sg.skinIndex.getComponent(index, j);
        const value = fraction * sg.skinWeight.getComponent(index, j);
        if (value) combined.set(bone, (combined.get(bone) || 0) + value);
      }
    }
    const used = [...combined].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = used.reduce((tot, [, v]) => tot + v, 0) || 1;
    const packed = used.map(([, v]) => Math.round(v * 255 / sum));
    if (packed.length) packed[0] += 255 - packed.reduce((tot, v) => tot + v, 0);
    for (const [j, [bone]] of used.entries()) { joints[i * 4 + j] = bone; weights[i * 4 + j] = packed[j]; }
  }
  return { joints, weights };
}

function blendSleeveWeights(vertices, { representatives, neighbors, mask }, joints, weights) {
  const bones = [...new Set(joints)];
  const blended = representatives.map(() => []);
  for (const bone of bones) {
    let a = Float64Array.from(representatives, i => {
      let sum = 0;
      for (let k = i * 4; k < i * 4 + 4; k++) if (joints[k] === bone) sum += weights[k];
      return sum;
    });
    let b = a.slice();
    for (let pass = 0; pass < 18; pass++) {
      for (let i = 0; i < mask.length; i++) {
        if (!mask[i] || !neighbors[i].size) continue;
        let sum = 0;
        for (const j of neighbors[i]) sum += a[j];
        b[i] = a[i] + 0.52 * mask[i] * (sum / neighbors[i].size - a[i]);
      }
      [a, b] = [b, a];
    }
    a.forEach((weight, i) => { if (weight > 0) blended[i].push([bone, weight]); });
  }
  const packed = blended.map(row => {
    const used = row.sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = used.reduce((s, p) => s + p[1], 0) || 1;
    for (const p of used) p[1] = Math.round(255 * p[1] / sum);
    used[0][1] += 255 - used.reduce((s, p) => s + p[1], 0);
    return used;
  });
  vertices.forEach(({ sleeveNode }, i) => {
    if (!mask[sleeveNode]) return;
    const row = packed[sleeveNode];
    for (let k = 0; k < 4; k++) {
      joints[4 * i + k] = row[k]?.[0] ?? 0;
      weights[4 * i + k] = row[k]?.[1] ?? 0;
    }
  });
}

// ---------------------------------------------------------------------------
// Build eased base shell + precomputed local arrays & edge-split multi-prim support
// ---------------------------------------------------------------------------
function buildPreparedShell({ slot, sourcePrim, sleeves, sleeveEnd = 0.632, cut, shapeFn, region, rimOnly = true, thickness = 0.003, trouserFit = false, relieveFn = null, collarOpts = null, armholeSmooth = false, kneeScaleFn = null, skipRimPred = null }) {
  const originalMesh = baked.get(sourcePrim);
  const mesh = sleeves ? makeSleeveSource(originalMesh, baked.get(0)) : originalMesh;
  const fullCut = sleeves
    ? (v, i) => {
        const baseArm = i < mesh.shirtCount ? 1 : Math.min(Math.abs(v.x) - 0.23, sleeveEnd - Math.abs(v.x));
        return cut ? Math.min(baseArm, cut(v, i)) : baseArm;
      }
    : cut;
  const { vertices, indices } = topology(mesh, fullCut);
  assert.ok(indices.length > 600, `Empty topology for ${slot}`);

  const posAttr = mesh.geometry.attributes.position, nrmAttr = mesh.geometry.attributes.normal;
  const srcWorld = Array.from({ length: posAttr.count }, (_, i) =>
    mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld)
  );
  const world = vertices.map(({ a, b, t }) => srcWorld[a].clone().lerp(srcWorld[b], t));
  const edges = cutEdges(world, indices);
  const drape = slot === 'top' ? softenTorso(world, indices, edges) : null;
  const slack = world.map((p, i) => {
    const off = shapeFn(p);
    if (drape) off.add(drape[i]);
    return off;
  });

  let neckEdges = [];
  if (collarOpts) {
    const res = smoothCollarRim(T, world, edges, slack, collarOpts);
    neckEdges = res.neckEdges;
  }
  let armholeEdges = [];
  if (armholeSmooth) {
    const arm = collectRimEdges(world, edges, p => Math.abs(p.x) > 0.118 && p.y > 1.18);
    armholeEdges = arm.edges;
    const { points, welded, neighbors } = surfaceNeighbors(world, indices);
    const rimAdj = new Map();
    for (const { a, b } of armholeEdges) {
      const wa = welded[a], wb = welded[b];
      if (!rimAdj.has(wa)) rimAdj.set(wa, new Set());
      if (!rimAdj.has(wb)) rimAdj.set(wb, new Set());
      rimAdj.get(wa).add(wb);
      rimAdj.get(wb).add(wa);
    }
    const rings = neighbors.map((n, i) => rimAdj.get(i) || n);
    const mask = points.map((p, i) => (rimAdj.has(i) ? 1.0 : 0.45 * ease((Math.abs(p.x) - 0.105) / 0.045) * ease((p.y - 1.18) / 0.08)));
    const delta = relaxationDelta(points, rings, mask, 24, 0.008);
    for (let i = 0; i < slack.length; i++) slack[i].add(delta[welded[i]]);
  }

  let sleeveFit = null;
  if (sleeves) {
    sleeveFit = surfaceNeighbors(world, indices);
    sleeveFit.mask = sleeveFit.points.map(({ x, y }) =>
      ease((Math.abs(x) - 0.08) / 0.075) * ease((y - 1.14) / 0.12) * (1 - ease((Math.abs(x) - 0.34) / 0.06))
    );
    vertices.forEach((v, i) => { v.sleeveNode = sleeveFit.welded[i]; });
  }
  const fitSurface = trouserFit ? surfaceNeighbors(world, indices) : null;
  if (fitSurface) softenTrouserRise(fitSurface, slack);

  const eased = world.map((p, i) => p.clone().add(slack[i]));
  const map = v => mesh.applyBoneTransform(0, v).applyMatrix4(mesh.matrixWorld);
  const origin = map(new T.Vector3());
  const ax = map(new T.Vector3(1, 0, 0)).sub(origin);
  const ay = map(new T.Vector3(0, 1, 0)).sub(origin);
  const az = map(new T.Vector3(0, 0, 1)).sub(origin);
  const inv = new T.Matrix3().set(ax.x, ay.x, az.x, ax.y, ay.y, az.y, ax.z, ay.z, az.z).invert();
  const inv4 = new T.Matrix4().setFromMatrix3(inv);
  // Compute full 4x4 rest->local matrix accurately from boneInverses[0] * bindMatrix
  const M4 = originalMesh.skeleton.bones[0].matrixWorld.clone()
    .multiply(originalMesh.skeleton.boneInverses[0])
    .multiply(originalMesh.bindMatrix);
  const inv4Full = M4.clone().invert();
  const nrmMat = inv.clone().transpose(), localNormal = nrmMat.clone().invert();

  const directions = [], weldedMap = new Map();
  for (let i = 0; i < vertices.length; i++) {
    const k = weldKey(world[i]);
    const s = weldedMap.get(k) ?? new T.Vector3();
    weldedMap.set(k, s); directions.push(s);
  }
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
    const face = eased[b].clone().sub(eased[a]).cross(eased[c].clone().sub(eased[a]));
    for (const k of [a, b, c]) directions[k].add(face);
  }

  const baseVertCount = vertices.length, baseFaceCount = indices.length;
  const rim = new Map(edges.flatMap(({ a, b }) => [[a, null], [b, null]]));
  for (let i = 0; i < baseVertCount; i++) {
    const extra = slack[i];
    const dir = directions[i].clone();
    if (dir.lengthSq() < 1e-18) dir.set(...[0, 1, 2].map(k => sample(nrmAttr, vertices[i], k))).applyMatrix3(nrmMat);
    dir.normalize();
    const tNrm = dir.clone().applyMatrix3(localNormal).normalize().toArray();
    if (trouserFit) vertices[i].fitPoint = world[i];
    const relief = relieveFn ? relieveFn(eased[i]) : 0;
    const outerOff = extra.clone().addScaledVector(dir, thickness + relief);
    const innerOff = extra.clone().addScaledVector(dir, relief * 0.3);
    const inner = { ...vertices[i], inside: true, shift: innerOff.applyMatrix3(inv).toArray(), tangentNormal: tNrm, worldEased: eased[i].clone() };
    vertices[i].shift = outerOff.applyMatrix3(inv).toArray();
    vertices[i].tangentNormal = tNrm;
    vertices[i].worldEased = eased[i].clone().addScaledVector(dir, thickness + relief);
    vertices[i].worldDir = dir.clone();
    if (rimOnly && !rim.has(i)) continue;
    rim.set(i, vertices.length);
    vertices.push(inner);
  }
  if (thickness) {
    if (!rimOnly) for (let i = 0; i < baseFaceCount; i += 3) indices.push(indices[i] + baseVertCount, indices[i + 2] + baseVertCount, indices[i + 1] + baseVertCount);
    for (const edge of edges) {
      const { a, b } = edge;
      if (skipRimPred && skipRimPred(world[a], world[b])) continue;
      indices.push(b, a, rim.get(a), b, rim.get(a), rim.get(b));
    }
  }

  const floats = (attr, w) => Float32Array.from({ length: vertices.length * w }, (_, i) => sample(attr, vertices[Math.floor(i / w)], i % w));
  const positions = floats(posAttr, 3), normals = floats(nrmAttr, 3);
  for (let i = 0; i < positions.length; i++) {
    const v = vertices[Math.floor(i / 3)];
    if (v.shift) positions[i] += v.shift[i % 3];
    if (v.tangentNormal) normals[i] = v.tangentNormal[i % 3];
    if (v.inside) normals[i] = -normals[i];
  }
  const nVec = new T.Vector3();
  for (let i = 0; i < normals.length; i += 3) nVec.fromArray(normals, i).normalize().toArray(normals, i);
  const { joints, weights } = packAttributes(mesh, vertices);
  if (sleeveFit) blendSleeveWeights(vertices, sleeveFit, joints, weights);
  const dqsAttr = mesh.geometry.getAttribute('_dqs');
  const dqs = dqsAttr ? floats(dqsAttr, 1) : new Float32Array(vertices.length);
  const regions = new Float32Array(vertices.length).fill(region);

  // World position of each vertex in eased shell for spatial lookup
  const worldPos = Array.from({ length: vertices.length }, (_, i) =>
    new T.Vector3(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]).applyMatrix4(M4)
  );

  // Morph deltas array builder (returns Float32Array per target on request)
  const originalTargets = source.meshes[0].primitives[sourcePrim].targets;
  const { corr: hips, corrK: knees } = source.extras.jointFix;
  function computeMorph(kind, k) {
    const target = originalTargets[k];
    const sleeve = sleeves ? source.meshes[0].primitives[0].targets[k] : null;
    const srcIds = sleeve ? [target[kind], sleeve[kind]] : [target[kind]];
    const pantsFit = trouserFit && kind === 'POSITION';
    const hipTarget = pantsFit ? hips.targets[k - (hips.offset ?? 0)] : null;
    const kneeTarget = pantsFit ? knees.targets[k - knees.offset] : null;
    const fit = hipTarget || kneeTarget;
    const hasSource = srcIds.some(id => source.accessors[id]?.bufferView != null || source.accessors[id]?.sparse);
    if (!fit && !hasSource) return null;
    const deltas = floats(mesh.geometry.morphAttributes[kind.toLowerCase()][k], 3);
    if (kneeTarget) softenTrouserKnee(deltas, fitSurface);
    if (kind === 'POSITION' && sleeveFit) {
      const field = sleeveFit.representatives.map(i => new T.Vector3().fromArray(deltas, 3 * i));
      if (field.some((v, i) => sleeveFit.mask[i] && v.lengthSq() > 1e-12)) {
        const changes = relaxationDelta(field, sleeveFit.neighbors, sleeveFit.mask, 56, 0.025);
        vertices.forEach(({ sleeveNode }, i) => {
          const d = changes[sleeveNode];
          deltas[i * 3] += d.x; deltas[i * 3 + 1] += d.y; deltas[i * 3 + 2] += d.z;
        });
      }
    }
    if (fit) {
      const kScale = kneeTarget && kneeScaleFn ? kneeScaleFn(knees.flex[kneeTarget.fi]) : 1;
      for (let i = 0; i < deltas.length; i += 3) {
        const v = vertices[i / 3];
        if (!v.fitPoint) continue;
        const sign = kind === 'NORMAL' && v.inside ? -1 : 1;
        const adj = hipTarget ? bentThighEase(v.fitPoint, hipTarget, inv) : bentKneeEase(v.fitPoint, kneeTarget, knees.flex[kneeTarget.fi], inv);
        deltas[i] = (deltas[i] * sign + adj.x) * kScale;
        deltas[i + 1] = (deltas[i + 1] * sign + adj.y) * kScale;
        deltas[i + 2] = (deltas[i + 2] * sign + adj.z) * kScale;
      }
    }
    return deltas;
  }

  return {
    slot, sourcePrim, sleeves, region, mesh, originalMesh,
    M4, inv4Full, localNormal, worldPos, vertices,
    rimMap: rim, neckEdges, armholeEdges, allEdges: edges,
    positions: Array.from(positions),
    normals: Array.from(normals),
    joints: Array.from(joints),
    weights: Array.from(weights),
    dqs: Array.from(dqs),
    regions: Array.from(regions),
    indices: [...indices],
    originalTargets,
    extraMorphs: originalTargets.map(() => new Map()),
    hostVertex: Array.from({ length: vertices.length }, (_, i) => i),
    morphScale: Array.from({ length: vertices.length }, () => 1.0),
    splitMask: null,
    computeMorph,
  };
}

// Exact edge-split partition of a shell's base triangles into two sets (mask >= 0 -> prim 1 trim; < 0 -> prim 0 main)
function splitShellByMask(shell, maskFn) {
  const nVerts = shell.positions.length / 3;
  const signs = Array.from({ length: nVerts }, (_, i) => maskFn(shell.worldPos[i], i));
  const outPos = [], outNrm = [], outJ = [], outW = [], outDqs = [], outReg = [], outHost = [], outScale = [], outWorld = [];
  const origIdx = Array.from({ length: nVerts }, () => null);
  const edgeMid = new Map();

  function copyVert(i) {
    if (origIdx[i] !== null) return origIdx[i];
    const id = outPos.length / 3;
    origIdx[i] = id;
    outPos.push(shell.positions[3 * i], shell.positions[3 * i + 1], shell.positions[3 * i + 2]);
    outNrm.push(shell.normals[3 * i], shell.normals[3 * i + 1], shell.normals[3 * i + 2]);
    outJ.push(shell.joints[4 * i], shell.joints[4 * i + 1], shell.joints[4 * i + 2], shell.joints[4 * i + 3]);
    outW.push(shell.weights[4 * i], shell.weights[4 * i + 1], shell.weights[4 * i + 2], shell.weights[4 * i + 3]);
    outDqs.push(shell.dqs[i]);
    outReg.push(shell.regions[i]);
    outHost.push(shell.hostVertex[i]);
    outScale.push(shell.morphScale[i]);
    outWorld.push(shell.worldPos[i].clone());
    return id;
  }

  function interpVert(a, b) {
    if (b < a) [a, b] = [b, a];
    const t = signs[a] / (signs[a] - signs[b]);
    if (t <= 1e-6) return copyVert(a);
    if (t >= 1 - 1e-6) return copyVert(b);
    const key = `${a}:${b}`;
    if (edgeMid.has(key)) return edgeMid.get(key);
    const id = outPos.length / 3;
    edgeMid.set(key, id);
    const lerp = (arr, stride, c) => (1 - t) * arr[stride * a + c] + t * arr[stride * b + c];
    outPos.push(lerp(shell.positions, 3, 0), lerp(shell.positions, 3, 1), lerp(shell.positions, 3, 2));
    const n = new T.Vector3(lerp(shell.normals, 3, 0), lerp(shell.normals, 3, 1), lerp(shell.normals, 3, 2)).normalize();
    outNrm.push(n.x, n.y, n.z);
    // Combine quantized skin weights cleanly
    const comb = new Map();
    for (const [vi, frac] of [[a, 1 - t], [b, t]]) {
      for (let k = 0; k < 4; k++) {
        const w = frac * shell.weights[4 * vi + k];
        if (w > 0) comb.set(shell.joints[4 * vi + k], (comb.get(shell.joints[4 * vi + k]) || 0) + w);
      }
    }
    const used = [...comb].sort((x, y) => y[1] - x[1]).slice(0, 4);
    const sum = used.reduce((s, x) => s + x[1], 0) || 1;
    const pk = used.map(x => Math.round(x[1] * 255 / sum));
    if (pk.length) pk[0] += 255 - pk.reduce((s, v) => s + v, 0);
    for (let k = 0; k < 4; k++) {
      outJ.push(used[k]?.[0] ?? 0);
      outW.push(pk[k] ?? 0);
    }
    outDqs.push((1 - t) * shell.dqs[a] + t * shell.dqs[b]);
    outReg.push(shell.regions[a]);
    outHost.push(t < 0.5 ? shell.hostVertex[a] : shell.hostVertex[b]);
    outScale.push((1 - t) * shell.morphScale[a] + t * shell.morphScale[b]);
    outWorld.push(shell.worldPos[a].clone().lerp(shell.worldPos[b], t));
    return id;
  }

  const mainIdx = [], trimIdx = [];
  for (let i = 0; i < shell.indices.length; i += 3) {
    const tri = [shell.indices[i], shell.indices[i + 1], shell.indices[i + 2]];
    const keepPos = [], keepNeg = [];
    for (let j = 0; j < 3; j++) {
      const a = tri[j], b = tri[(j + 1) % 3];
      if (signs[a] >= 0) keepPos.push(copyVert(a)); else keepNeg.push(copyVert(a));
      if ((signs[a] >= 0) !== (signs[b] >= 0)) {
        const m = interpVert(a, b);
        keepPos.push(m); keepNeg.push(m);
      }
    }
    for (let j = 1; j < keepNeg.length - 1; j++) {
      const t3 = [keepNeg[0], keepNeg[j], keepNeg[j + 1]];
      if (new Set(t3).size === 3) mainIdx.push(...t3);
    }
    for (let j = 1; j < keepPos.length - 1; j++) {
      const t3 = [keepPos[0], keepPos[j], keepPos[j + 1]];
      if (new Set(t3).size === 3) trimIdx.push(...t3);
    }
  }

  // Extract compact standalone vertex buffers per primitive
  const extract = idxList => {
    const map = new Map();
    const part = {
      positions: [], normals: [], joints: [], weights: [], dqs: [], regions: [],
      hostVertex: [], morphScale: [], worldPos: [], indices: [],
    };
    for (const vIdx of idxList) {
      let ni = map.get(vIdx);
      if (ni === undefined) {
        ni = part.positions.length / 3;
        map.set(vIdx, ni);
        part.positions.push(outPos[3 * vIdx], outPos[3 * vIdx + 1], outPos[3 * vIdx + 2]);
        part.normals.push(outNrm[3 * vIdx], outNrm[3 * vIdx + 1], outNrm[3 * vIdx + 2]);
        part.joints.push(outJ[4 * vIdx], outJ[4 * vIdx + 1], outJ[4 * vIdx + 2], outJ[4 * vIdx + 3]);
        part.weights.push(outW[4 * vIdx], outW[4 * vIdx + 1], outW[4 * vIdx + 2], outW[4 * vIdx + 3]);
        part.dqs.push(outDqs[vIdx]);
        part.regions.push(outReg[vIdx]);
        part.hostVertex.push(outHost[vIdx]);
        part.morphScale.push(outScale[vIdx]);
        part.worldPos.push(outWorld[vIdx]);
      }
      part.indices.push(ni);
    }
    return part;
  };
  return { main: extract(mainIdx), trim: extract(trimIdx) };
}

function makePartFromShell(shell) {
  return {
    positions: [...shell.positions], normals: [...shell.normals],
    joints: [...shell.joints], weights: [...shell.weights],
    dqs: [...shell.dqs], regions: [...shell.regions],
    hostVertex: [...shell.hostVertex], morphScale: [...shell.morphScale],
    worldPos: shell.worldPos.map(v => v.clone()),
    indices: [...shell.indices],
  };
}

// ---------------------------------------------------------------------------
// Nearest-host lookup & procedural 3D sculpting helpers
// ---------------------------------------------------------------------------
function findNearestHost(shell, wPos, filterFn = null) {
  let best = 0, bestD2 = Infinity;
  for (let i = 0; i < shell.worldPos.length; i++) {
    if (filterFn && !filterFn(shell.worldPos[i], i)) continue;
    const d2 = shell.worldPos[i].distanceToSquared(wPos);
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  }
  return best;
}

function addPartVert(part, shell, wPos, wNrm, skin, hostIdx = -1, morphScale = 1.0) {
  const lPos = wPos.clone().applyMatrix4(shell.inv4Full);
  const lNrm = wNrm.clone().applyMatrix3(shell.localNormal).normalize();
  const idx = part.positions.length / 3;
  part.positions.push(lPos.x, lPos.y, lPos.z);
  part.normals.push(lNrm.x, lNrm.y, lNrm.z);
  part.joints.push(...skin.j);
  part.weights.push(...skin.w);
  part.dqs.push(skin.dqs ?? 0);
  part.regions.push(shell.region);
  part.hostVertex.push(hostIdx);
  part.morphScale.push(morphScale);
  part.worldPos.push(wPos.clone());
  return idx;
}

function hostSkinOf(shell, hIdx) {
  return {
    j: [shell.joints[4 * hIdx], shell.joints[4 * hIdx + 1], shell.joints[4 * hIdx + 2], shell.joints[4 * hIdx + 3]],
    w: [shell.weights[4 * hIdx], shell.weights[4 * hIdx + 1], shell.weights[4 * hIdx + 2], shell.weights[4 * hIdx + 3]],
    dqs: shell.dqs[hIdx],
  };
}

function pushOrientedQuad(part, shell, a, b, c, d, outDir) {
  const pa = part.worldPos[a], pb = part.worldPos[b], pc = part.worldPos[c];
  const fn = pb.clone().sub(pa).cross(pc.clone().sub(pa));
  if (fn.dot(outDir) >= 0) part.indices.push(a, b, c, a, c, d);
  else part.indices.push(a, c, b, a, d, c);
}

// 1) Conformal 3D patch pocket (used on hoodie kangaroo pocket & cargo pockets/flaps)
function addProjectedPatch(part, hostShell, { xMin, xMax, yMin, yMax, nx = 14, ny = 10, depth, bevel = 0.008, topFlare = 0, rootDepth = -0.005, zSign = 1, xSideSign = 0 }) {
  // Parametric grid u in [0,1] across width, v in [0,1] height
  // Builds elevated outer face + beveled perimeter walls rooted deeply into host surface!
  const surfAt = (u, v) => {
    const xBase = xMin + (xMax - xMin) * u;
    const y = yMin + (yMax - yMin) * v;
    const edge = Math.min(u, 1 - u, v, 1 - v);
    const bevelF = ease(edge / 0.14);
    let best = 0, bestD2 = Infinity;
    for (let i = 0; i < hostShell.worldPos.length; i++) {
      const hp = hostShell.worldPos[i];
      if (zSign > 0 && hp.z < -0.01) continue;
      if (xSideSign !== 0 && Math.sign(hp.x) !== xSideSign) continue;
      const d2 = (hp.x - xBase) ** 2 + (hp.y - y) ** 2;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    }
    const basePt = hostShell.worldPos[best].clone();
    // Outward push vector: if lateral cargo pocket, push along radial thigh normal; if front kangaroo, push mostly +Z + radial
    const outDir = xSideSign !== 0
      ? new T.Vector3(xSideSign * 0.88, 0, Math.sign(basePt.z) * 0.25).normalize()
      : new T.Vector3(basePt.x * 0.35, 0, 1).normalize();
    const outDist = rootDepth + (depth + topFlare * v + rootDepth * -1) * bevelF + bevel * (1 - bevelF);
    // Keep x/y close to requested rectangle on cargo/pocket front
    const pt = new T.Vector3(
      xSideSign !== 0 ? basePt.x : xBase,
      y,
      xSideSign !== 0 ? (basePt.z * 0.4 + ((xMin + xMax) * 0.5) * 0) : basePt.z
    );
    if (xSideSign !== 0) {
      // On side leg cargo pocket: basePt IS along (x, y) projection -> wrap Z cleanly around thigh outer face!
      // Instead map u in [0,1] to Z range [xMin, xMax]!
      return { basePt, outDir, hIdx: best };
    }
    return { pt: new T.Vector3(xBase, y, basePt.z), outDir, outDist, hIdx: best };
  };

  if (xSideSign !== 0) {
    // Side leg pocket: xMin/xMax act as zMin/zMax relative to local outer thigh center
    const zMin = xMin, zMax = xMax;
    const outerGrid = [], rootGrid = [];
    const centerSum = new T.Vector3();
    for (let iv = 0; iv <= ny; iv++) {
      const v = iv / ny, y = yMin + (yMax - yMin) * v;
      const oRow = [], rRow = [];
      for (let iu = 0; iu <= nx; iu++) {
        const u = iu / nx, z = zMin + (zMax - zMin) * u;
        let best = 0, bestD2 = Infinity;
        for (let i = 0; i < hostShell.worldPos.length; i++) {
          const hp = hostShell.worldPos[i];
          if (hp.x * xSideSign < 0.05) continue;
          const d2 = (hp.y - y) ** 2 + (hp.z - z) ** 2;
          if (d2 < bestD2) { bestD2 = d2; best = i; }
        }
        const hp = hostShell.worldPos[best];
        const edge = Math.min(u, 1 - u, v, 1 - v);
        const prof = ease(edge / 0.16);
        const normal = new T.Vector3(xSideSign, 0, (z - (zMin + zMax) * 0.5) * 2.2).normalize();
        const oPt = new T.Vector3(hp.x + xSideSign * (depth + topFlare * v) * prof, y, z);
        const rPt = new T.Vector3(hp.x + xSideSign * rootDepth, y, z);
        centerSum.add(oPt);
        const skin = hostSkinOf(hostShell, best);
        oRow.push(addPartVert(part, hostShell, oPt, normal, skin, best, 0.85));
        rRow.push(addPartVert(part, hostShell, rPt, normal, skin, best, 0.85));
      }
      outerGrid.push(oRow); rootGrid.push(rRow);
    }
    for (let iv = 0; iv < ny; iv++) {
      for (let iu = 0; iu < nx; iu++) {
        pushOrientedQuad(part, hostShell, outerGrid[iv][iu], outerGrid[iv][iu + 1], outerGrid[iv + 1][iu + 1], outerGrid[iv + 1][iu], new T.Vector3(xSideSign, 0, 0));
      }
    }
    // Perimeter walls connecting outer border to rooted inner border
    for (let iu = 0; iu < nx; iu++) {
      pushOrientedQuad(part, hostShell, rootGrid[0][iu], rootGrid[0][iu + 1], outerGrid[0][iu + 1], outerGrid[0][iu], new T.Vector3(0, -1, 0));
      pushOrientedQuad(part, hostShell, outerGrid[ny][iu], outerGrid[ny][iu + 1], rootGrid[ny][iu + 1], rootGrid[ny][iu], new T.Vector3(0, 1, 0));
    }
    for (let iv = 0; iv < ny; iv++) {
      pushOrientedQuad(part, hostShell, outerGrid[iv][0], rootGrid[iv][0], rootGrid[iv + 1][0], outerGrid[iv + 1][0], new T.Vector3(0, 0, -1));
      pushOrientedQuad(part, hostShell, rootGrid[iv][nx], outerGrid[iv][nx], outerGrid[iv + 1][nx], rootGrid[iv + 1][nx], new T.Vector3(0, 0, 1));
    }
    return;
  }

  // Front kangaroo torso patch: xMin..xMax horizontal, yMin..yMax vertical
  const outerGrid = [], rootGrid = [];
  for (let iv = 0; iv <= ny; iv++) {
    const v = iv / ny;
    // Kangaroo pocket trapezoidal taper at upper slant hand openings
    const taper = xMax * (1 - 0.30 * Math.pow(v, 1.35));
    const oRow = [], rRow = [];
    for (let iu = 0; iu <= nx; iu++) {
      const u = iu / nx;
      const x = -taper + 2 * taper * u;
      const y = yMin + (yMax - yMin) * v;
      const best = findNearestHost(hostShell, new T.Vector3(x, y, 0.14), hp => hp.z > 0.04);
      const hp = hostShell.worldPos[best];
      const edge = Math.min(u, 1 - u, v, 1 - v);
      const prof = ease(edge / 0.18);
      const nrm = new T.Vector3(x * 1.4, 0, 1).normalize();
      const oPt = hp.clone().addScaledVector(nrm, depth * prof);
      const rPt = hp.clone().addScaledVector(nrm, rootDepth);
      const skin = hostSkinOf(hostShell, best);
      oRow.push(addPartVert(part, hostShell, oPt, nrm, skin, best, 0.90));
      rRow.push(addPartVert(part, hostShell, rPt, nrm, skin, best, 0.90));
    }
    outerGrid.push(oRow); rootGrid.push(rRow);
  }
  for (let iv = 0; iv < ny; iv++) {
    for (let iu = 0; iu < nx; iu++) {
      pushOrientedQuad(part, hostShell, outerGrid[iv][iu], outerGrid[iv][iu + 1], outerGrid[iv + 1][iu + 1], outerGrid[iv + 1][iu], new T.Vector3(0, 0, 1));
    }
  }
  for (let iu = 0; iu < nx; iu++) {
    pushOrientedQuad(part, hostShell, rootGrid[0][iu], rootGrid[0][iu + 1], outerGrid[0][iu + 1], outerGrid[0][iu], new T.Vector3(0, -1, 0));
    pushOrientedQuad(part, hostShell, outerGrid[ny][iu], outerGrid[ny][iu + 1], rootGrid[ny][iu + 1], rootGrid[ny][iu], new T.Vector3(0, 1, 0));
  }
  for (let iv = 0; iv < ny; iv++) {
    pushOrientedQuad(part, hostShell, outerGrid[iv][0], rootGrid[iv][0], rootGrid[iv + 1][0], outerGrid[iv + 1][0], new T.Vector3(-1, 0, 0));
    pushOrientedQuad(part, hostShell, rootGrid[iv][nx], outerGrid[iv][nx], outerGrid[iv + 1][nx], rootGrid[iv + 1][nx], new T.Vector3(1, 0, 0));
  }
}

// 2) Sculpted 250-degree bomber / coach stand collar hugging jacket neckline flush to front placket
function addJacketCollar(trimPart, hostShell) {
  const bTorso = boneIndex('torso'), bSpine = boneIndex('spineUpper');
  const collarSkin = { j: [bTorso, bSpine, 0, 0], w: [224, 31, 0, 0], dqs: 0 };
  const nArc = 32;
  const neckCx = 0, neckCz = -0.006;
  const arcPts = [];
  for (let i = 0; i <= nArc; i++) {
    const s = i / nArc;
    const theta = (s - 0.5) * (1.36 * Math.PI); // -0.68*PI .. +0.68*PI
    const rad = new T.Vector3(Math.sin(theta), 0, -Math.cos(theta));
    const probe = new T.Vector3(rad.x * 0.092, 1.428, neckCz + rad.z * 0.092);
    const hIdx = findNearestHost(hostShell, probe, p => p.y > 1.365 && Math.abs(p.x) < 0.128);
    const hp = hostShell.worldPos[hIdx];
    const rx = hp.x - neckCx, rz = hp.z - neckCz;
    const rLen = Math.hypot(rx, rz) || 1e-5;
    const clampedR = Math.max(0.072, Math.min(0.108, rLen));
    const pt = new T.Vector3(neckCx + (rx / rLen) * clampedR, Math.min(1.464, Math.max(1.390, hp.y - 0.005)), neckCz + (rz / rLen) * clampedR);
    arcPts.push({ theta, pt, rad });
  }
  for (let pass = 0; pass < 4; pass++) {
    const prev = arcPts.map(a => a.pt.clone());
    for (let i = 1; i < nArc; i++) {
      arcPts[i].pt.copy(prev[i]).multiplyScalar(0.5).addScaledVector(prev[i - 1], 0.25).addScaledVector(prev[i + 1], 0.25);
    }
  }

  const center = new T.Vector3(neckCx, 1.40, neckCz);
  const prof = [
    { out: 0.0052, dyFrac: -0.020, isFixed: true },
    { out: 0.0052, dyFrac: 1.0, isFixed: false },
    { out: 0.0012, dyFrac: 1.0, extraY: 0.0020, isFixed: false },
    { out: -0.0040, dyFrac: 1.0, isFixed: false },
    { out: -0.0040, dyFrac: -0.020, isFixed: true },
  ];
  const grid = prof.map(pf => {
    const row = [];
    for (let i = 0; i <= nArc; i++) {
      const { theta, pt, rad } = arcPts[i];
      const frontTaper = ease((Math.abs(theta) - 0.45 * Math.PI) / (0.23 * Math.PI));
      const rise = 0.017 * (1 - 0.65 * frontTaper);
      const dy = pf.isFixed ? pf.dyFrac : rise * pf.dyFrac + (pf.extraY || 0);
      const outShift = pf.out * (1 - 0.45 * frontTaper);
      const pos = new T.Vector3(pt.x + rad.x * outShift, pt.y + dy, pt.z + rad.z * outShift);
      const nrm = rad.clone().multiplyScalar(pf.out >= 0 ? 1 : -1);
      if (pf.extraY) nrm.set(0, 1, 0);
      row.push(addPartVert(trimPart, hostShell, pos, nrm.normalize(), collarSkin, -1, 0));
    }
    return row;
  });

  for (let p = 0; p < prof.length; p++) {
    const np = (p + 1) % prof.length;
    for (let i = 0; i < nArc; i++) {
      const a = grid[p][i], b = grid[p][i + 1], c = grid[np][i + 1], d = grid[np][i];
      const mid = trimPart.worldPos[a].clone().add(trimPart.worldPos[b]).add(trimPart.worldPos[c]).add(trimPart.worldPos[d]).multiplyScalar(0.25);
      let outDir;
      if (p === 1 || p === 2) outDir = new T.Vector3(0, 1, 0);
      else if (p === 4) outDir = new T.Vector3(0, -1, 0);
      else if (p === 0) outDir = mid.clone().sub(center).setY(0).normalize();
      else outDir = center.clone().sub(mid).setY(0).normalize();
      pushOrientedQuad(trimPart, hostShell, a, b, c, d, outDir);
    }
  }
  for (const [i, sign] of [[0, -1], [nArc, 1]]) {
    const th = arcPts[i].theta;
    const tan = new T.Vector3(Math.cos(th) * sign, 0, Math.sin(th) * sign).normalize();
    pushOrientedQuad(trimPart, hostShell, grid[0][i], grid[1][i], grid[3][i], grid[4][i], tan);
    {
      const a = grid[1][i], b = grid[2][i], c = grid[3][i];
      const fn = trimPart.worldPos[b].clone().sub(trimPart.worldPos[a]).cross(trimPart.worldPos[c].clone().sub(trimPart.worldPos[a]));
      if (fn.dot(tan) >= 0) trimPart.indices.push(a, b, c);
      else trimPart.indices.push(a, c, b);
    }
  }
}

// 4) Thick rolled denim turn-up ankle cuffs around both legs
function addTurnUpCuff(trimPart, hostShell, side, { yBot = 0.145, yTop = 0.222, thick = 0.0085, nSeg = 32 }) {
  const sgn = side === 'left' ? 1 : -1;
  // Find ring of host leg around yBot..yTop
  const prof = [
    { y: yBot, out: 0.000 },
    { y: yBot + 0.005, out: thick * 0.92 },
    { y: (yBot + yTop) * 0.5, out: thick },
    { y: yTop - 0.005, out: thick * 0.95 },
    { y: yTop, out: -0.002 },
    { y: yTop - 0.015, out: -0.004 },
    { y: yBot + 0.010, out: -0.004 },
  ];
  const centerX = sgn * 0.088, centerZ = -0.012;
  const grid = prof.map(({ y, out }) => {
    const row = [];
    for (let j = 0; j < nSeg; j++) {
      const ang = (j / nSeg) * Math.PI * 2;
      const rx = 0.072, rz = 0.076;
      const probe = new T.Vector3(centerX + Math.cos(ang) * rx, y, centerZ + Math.sin(ang) * rz);
      const hIdx = findNearestHost(hostShell, probe, hp => hp.x * sgn > 0.01 && Math.abs(hp.y - y) < 0.035);
      const hp = hostShell.worldPos[hIdx];
      const rad = new T.Vector3(hp.x - centerX, 0, hp.z - centerZ).normalize();
      const pos = new T.Vector3(hp.x + rad.x * out, y, hp.z + rad.z * out);
      const skin = hostSkinOf(hostShell, hIdx);
      row.push(addPartVert(trimPart, hostShell, pos, out >= 0 ? rad : rad.clone().negate(), skin, hIdx, 1.0));
    }
    return row;
  });

  for (let p = 0; p < prof.length; p++) {
    const np = (p + 1) % prof.length;
    for (let j = 0; j < nSeg; j++) {
      const nj = (j + 1) % nSeg;
      const a = grid[p][j], b = grid[p][nj], c = grid[np][nj], d = grid[np][j];
      const mid = trimPart.worldPos[a].clone().add(trimPart.worldPos[b]).add(trimPart.worldPos[c]).add(trimPart.worldPos[d]).multiplyScalar(0.25);
      let outDir;
      if (p === 0) outDir = new T.Vector3(0, -1, 0);
      else if (p === 4) outDir = new T.Vector3(0, 1, 0);
      else if (p < 4) outDir = new T.Vector3(mid.x - centerX, 0, mid.z - centerZ).normalize();
      else outDir = new T.Vector3(centerX - mid.x, 0, centerZ - mid.z).normalize();
      pushOrientedQuad(trimPart, hostShell, a, b, c, d, outDir);
    }
  }
}

// ---------------------------------------------------------------------------
// Unified multi-primitive glTF exporter (sparse quantized morph targets)
// ---------------------------------------------------------------------------
async function exportMultiPrimGarment({ id, name, slot, sourcePrim, sleeves = false, thickness = 0.003, parts }) {
  // parts: Array<{ matName, doubleSided?, part, shell, extraSquatFn? }>
  const out = {
    asset: { version: '2.0', generator: 'Pose Studio apparel pack builder' },
    scene: source.scene, scenes: source.scenes, nodes: source.nodes,
    skins: structuredClone(source.skins),
    materials: parts.map(p => ({ name: p.matName, doubleSided: p.doubleSided ?? true })),
    meshes: [], accessors: [], bufferViews: [],
    extensionsUsed: ['KHR_mesh_quantization'],
    extensionsRequired: ['KHR_mesh_quantization'],
    extras: {
      wardrobe: {
        id, slot, canonicalPrimitive: sourcePrim, thickness, correctives: {},
      },
    },
  };
  const chunks = [];
  let length = 0;
  function view(values, target) {
    const bytes = Buffer.from(values.buffer, values.byteOffset, values.byteLength);
    const p = Buffer.alloc((-bytes.length) & 3);
    const viewId = out.bufferViews.length;
    out.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, ...(target ? { target } : {}) });
    chunks.push(bytes, p); length += bytes.length + p.length;
    return viewId;
  }
  const accessor = spec => out.accessors.push(spec) - 1;
  const full = (data, componentType, type, target, extra = {}, count) =>
    accessor({ bufferView: view(data, target), componentType, type, count, ...extra });

  out.skins[0].inverseBindMatrices = full(Float32Array.from(inverseBind.array), 5126, 'MAT4', undefined, {}, inverseBind.count);

  // Cache computed shell morph buffers once per shell & morph slot
  const shellCache = new Map();
  const getShellMorph = (shell, kind, k) => {
    let m = shellCache.get(shell);
    if (!m) shellCache.set(shell, m = new Map());
    const key = `${kind}:${k}`;
    if (!m.has(key)) m.set(key, shell.computeMorph(kind, k));
    return m.get(key);
  };

  const primitives = [];
  for (let matIdx = 0; matIdx < parts.length; matIdx++) {
    const { part, shell, extraSquatFn } = parts[matIdx];
    const V = part.positions.length / 3;
    const Index = V > 65535 ? Uint32Array : Uint16Array;
    const indexComponent = Index === Uint32Array ? 5125 : 5123;

    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < part.positions.length; i++) {
      const c = i % 3;
      min[c] = Math.min(min[c], part.positions[i]);
      max[c] = Math.max(max[c], part.positions[i]);
    }
    // Verify skin weights sum to 255
    for (let i = 0; i < V; i++) {
      const s = part.weights[4 * i] + part.weights[4 * i + 1] + part.weights[4 * i + 2] + part.weights[4 * i + 3];
      if (s !== 255) {
        assert.ok(s > 0, `${id} ${parts[matIdx].matName} v=${i} zero weights`);
        part.weights[4 * i] += 255 - s;
      }
    }

    const attrs = {
      POSITION: full(Float32Array.from(part.positions), 5126, 'VEC3', 34962, { min, max }, V),
      NORMAL: full(Float32Array.from(part.normals), 5126, 'VEC3', 34962, {}, V),
      JOINTS_0: full(Uint8Array.from(part.joints), 5121, 'VEC4', 34962, {}, V),
      WEIGHTS_0: full(Uint8Array.from(part.weights), 5121, 'VEC4', 34962, { normalized: true }, V),
      _REGION: full(Float32Array.from(part.regions), 5126, 'SCALAR', 34962, {}, V),
      _DQS: full(Float32Array.from(part.dqs), 5126, 'SCALAR', 34962, {}, V),
    };
    if (part.binding?.some(v => v > 0)) {
      const bindArr = new Float32Array(V);
      for (let i = 0; i < Math.min(V, part.binding.length); i++) bindArr[i] = part.binding[i];
      attrs._BINDING = full(bindArr, 5126, 'SCALAR', 34962, {}, V);
    }
    const idx = full(Index.from(part.indices), indexComponent, 'SCALAR', 34963, {}, part.indices.length);

    const targets = shell.originalTargets.map((origT, k) => {
      const kinds = Object.keys(origT);
      const tObj = {};
      for (const kind of kinds) {
        const descriptor = { componentType: 5126, count: V, type: 'VEC3' };
        if (kind === 'POSITION') { descriptor.min = [0, 0, 0]; descriptor.max = [0, 0, 0]; }
        const baseArr = getShellMorph(shell, kind, k);
        const sqArr = extraSquatFn ? extraSquatFn(kind, k) : null;
        if (baseArr || sqArr) {
          const changed = [], vals = [];
          for (let i = 0; i < V; i++) {
            const hi = part.hostVertex[i];
            const sc = part.morphScale[i];
            if (hi < 0 && !sqArr) continue;
            const a = (hi >= 0 && baseArr ? baseArr[3 * hi] * sc : 0) + (hi >= 0 && sqArr ? sqArr[3 * hi] * sc : 0);
            const b = (hi >= 0 && baseArr ? baseArr[3 * hi + 1] * sc : 0) + (hi >= 0 && sqArr ? sqArr[3 * hi + 1] * sc : 0);
            const c = (hi >= 0 && baseArr ? baseArr[3 * hi + 2] * sc : 0) + (hi >= 0 && sqArr ? sqArr[3 * hi + 2] * sc : 0);
            if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) < 1e-7) continue;
            changed.push(i);
            vals.push(a, b, c);
            if (kind === 'POSITION') {
              descriptor.min[0] = Math.min(descriptor.min[0], a); descriptor.max[0] = Math.max(descriptor.max[0], a);
              descriptor.min[1] = Math.min(descriptor.min[1], b); descriptor.max[1] = Math.max(descriptor.max[1], b);
              descriptor.min[2] = Math.min(descriptor.min[2], c); descriptor.max[2] = Math.max(descriptor.max[2], c);
            }
          }
          if (changed.length) {
            const fits = vals.every(v => Math.abs(v) <= 1);
            const data = fits ? Int16Array.from(vals, v => Math.round(v * 32767)) : Float32Array.from(vals);
            if (fits) {
              descriptor.componentType = 5122;
              descriptor.normalized = true;
              if (kind === 'POSITION') {
                descriptor.min = descriptor.min.map(v => Math.round(v * 32767));
                descriptor.max = descriptor.max.map(v => Math.round(v * 32767));
              }
            }
            descriptor.sparse = {
              count: changed.length,
              indices: { bufferView: view(Index.from(changed)), componentType: indexComponent },
              values: { bufferView: view(data) },
            };
          }
        }
        tObj[kind] = accessor(descriptor);
      }
      return tObj;
    });

    primitives.push({ attributes: attrs, indices: idx, material: matIdx, targets });
    console.log(`  [${id}] ${parts[matIdx].matName}: ${V} verts, ${part.indices.length / 3} tris`);
  }

  out.meshes.push({
    name,
    weights: new Array(shellCache.keys().next().value.originalTargets.length).fill(0),
    extras: source.meshes[0].extras,
    primitives,
  });

  // Wire all matching correctives across primitives belonging to each sourcePrim!
  for (const [cName, correction] of Object.entries(source.extras.jointFix)) {
    if (!Array.isArray(correction?.targets)) continue;
    const matchedPrims = [];
    for (let pi = 0; pi < parts.length; pi++) {
      const sp = parts[pi].shell.sourcePrim;
      const srcs = [sp, ...(parts[pi].shell.sleeves ? [0] : [])];
      if (srcs.some(p => correction?.prim === p || correction?.prims?.includes(p))) matchedPrims.push(pi);
    }
    if (!matchedPrims.length) continue;
    const { prim, prims, ...def } = correction;
    out.extras.wardrobe.correctives[cName] = { ...def, prims: matchedPrims };
  }

  out.buffers = [{ byteLength: length }];
  const json = Buffer.from(JSON.stringify(out));
  const pad = Buffer.alloc((-json.length) & 3, 32);
  const head = Buffer.alloc(20), bin = Buffer.alloc(8);
  head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + pad.length + length, 8);
  head.writeUInt32LE(json.length + pad.length, 12); head.write('JSON', 16);
  bin.writeUInt32LE(length); bin.write('BIN\0', 4);
  const data = Buffer.concat([head, json, pad, bin, ...chunks]);

  // Self-verify parse & skeleton
  const chk = await loader.parseAsync(new Uint8Array(data).buffer, '');
  let meshCount = 0;
  chk.scene.traverse(o => {
    if (!o.isSkinnedMesh) return;
    assert.deepEqual(
      o.skeleton.boneInverses.map(b => b.elements),
      skinMeshRef.skeleton.boneInverses.map(b => b.elements)
    );
    meshCount++;
  });
  assert.equal(meshCount, parts.length);

  const outFile = path.join(OUT_DIR, `${id}.glb`);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(outFile, data);
  console.log(`=> Wrote ${outFile} (${(data.length / 1024).toFixed(1)} KB)`);
}

// ---------------------------------------------------------------------------
// TOPS (Remodeled): tank, sweatshirt, jacket, raglan (all with C1 smooth collars)
// ---------------------------------------------------------------------------

// 1. TANK (Athletic smooth U-scoop neck, clean wide straps, curved armholes, tonal ribbed neck trim)
if (want('tank')) {
  const shell = buildPreparedShell({
    slot: 'top', sourcePrim: 1, sleeves: false, region: 1, thickness: 0.0032, shapeFn: tankEase,
    armholeSmooth: true,
    cut: v => 0.160 + 0.072 * (1 - ease((v.y - 1.245) / 0.135)) - 0.012 * ease((v.z + 0.014) / 0.085) - Math.abs(v.x),
    collarOpts: {
      rx: 0.104, ySide: 1.468, frontDrop: 0.088, backDrop: 0.048,
      rzFront: 0.114, rzBack: 0.088, bandWidth: 0.013,
      pred: p => p.y > 1.35 && Math.abs(p.x) < 0.125,
    },
  });
  const main = makePartFromShell(shell);
  const rib = { positions: [], normals: [], joints: [], weights: [], dqs: [], regions: [], hostVertex: [], morphScale: [], worldPos: [], indices: [], binding: [] };
  appendRolledBand(T, rib, shell, shell.neckEdges, { bandWidth: 0.013, mode: 'collar', lift: 0.0014, riseSlope: 0.36, frontRiseBonus: 0.24 });

  await exportMultiPrimGarment({
    id: 'tank', name: '宽松运动背心', slot: 'top', sourcePrim: 1, sleeves: false, thickness: 0.0032,
    parts: [
      { matName: 'shirt-main', doubleSided: true, part: main, shell },
      { matName: 'shirt-rib', doubleSided: true, part: rib, shell },
    ],
  });
}

// 2. SWEATSHIRT (Heavyweight drop-shoulder crewneck, smooth C1 collar band + tonal ribbed cuffs/hem)
if (want('sweatshirt')) {
  const shell = buildPreparedShell({
    slot: 'top', sourcePrim: 1, sleeves: true, region: 1, thickness: 0.0032, shapeFn: sweatshirtEase,
    collarOpts: {
      rx: 0.104, ySide: 1.468, frontDrop: 0.064, backDrop: 0.020,
      rzFront: 0.106, rzBack: 0.084, bandWidth: 0.018,
    },
  });
  const { main, trim: rib } = splitShellByMask(shell, p =>
    Math.max(1.030 - p.y, Math.abs(p.x) - 0.576)
  );
  appendRolledBand(T, rib, shell, shell.neckEdges, { bandWidth: 0.018, mode: 'collar', lift: 0.0016 });

  await exportMultiPrimGarment({
    id: 'sweatshirt', name: '落肩长袖卫衣', slot: 'top', sourcePrim: 1, sleeves: true, thickness: 0.0032,
    parts: [
      { matName: 'shirt-main', doubleSided: true, part: main, shell },
      { matName: 'shirt-rib', doubleSided: true, part: rib, shell },
    ],
  });
}

// 3. LAYERED JACKET (Natural-shoulder coach jacket + flush stand collar & smooth vertical placket + smooth round inner crew tee)
if (want('jacket')) {
  const isPlacket = p => {
    const slitX = 0.048 + 0.014 * ease((p.y - 1.24) / 0.18);
    return p.z > 0.025 && p.y > 1.030 ? (slitX + 0.032 - Math.abs(p.x)) : -1;
  };
  const outerShell = buildPreparedShell({
    slot: 'top', sourcePrim: 1, sleeves: true, region: 1, thickness: 0.0034, shapeFn: jacketEase,
    cut: v => {
      if (v.z < 0.025) return 1;
      const slit = 0.048 + 0.014 * ease((v.y - 1.24) / 0.18);
      return Math.abs(v.x) - slit;
    },
    collarOpts: {
      rx: 0.106, ySide: 1.466, frontDrop: 0.062, backDrop: 0.020,
      rzFront: 0.108, rzBack: 0.084, bandWidth: 0.015, blendRadius: 0.052,
      pred: p => p.y > 1.35 && Math.abs(p.x) < 0.148 && !(p.z > 0.025 && Math.abs(p.x) < 0.072),
    },
    skipRimPred: (pa, pb) =>
      pa.z > 0.015 && pb.z > 0.015 &&
      Math.abs(pa.x) < 0.115 && Math.abs(pb.x) < 0.115 &&
      pa.y > 1.02 && pb.y > 1.02 && pa.y < 1.46 && pb.y < 1.46,
  });
  const { main: jMain, trim: jTrim } = splitShellByMask(outerShell, p => {
    const hemCuff = Math.max(1.030 - p.y, Math.abs(p.x) - 0.578);
    return Math.max(hemCuff, isPlacket(p));
  });
  addJacketCollar(jTrim, outerShell);

  const innerShell = buildPreparedShell({
    slot: 'top', sourcePrim: 1, sleeves: false, region: 1, thickness: 0.0025, shapeFn: innerTeeEase,
    cut: v => Math.min(v.z - 0.005, 0.148 - Math.abs(v.x)),
    collarOpts: {
      rx: 0.104, ySide: 1.466, frontDrop: 0.066, backDrop: 0.020,
      rzFront: 0.106, rzBack: 0.084, bandWidth: 0.014,
      pred: p => p.y > 1.35 && Math.abs(p.x) < 0.118 && p.z > 0.01,
    },
  });
  const innerPart = makePartFromShell(innerShell);
  appendRolledBand(T, innerPart, innerShell, innerShell.neckEdges, { bandWidth: 0.014, mode: 'collar', lift: 0.0013 });

  await exportMultiPrimGarment({
    id: 'jacket', name: '叠穿夹克', slot: 'top', sourcePrim: 1, sleeves: true, thickness: 0.0034,
    parts: [
      { matName: 'shirt-jacket', doubleSided: true, part: jMain, shell: outerShell },
      { matName: 'shirt-trim', doubleSided: true, part: jTrim, shell: outerShell },
      { matName: 'shirt-inner', doubleSided: true, part: innerPart, shell: innerShell },
    ],
  });
}

// 4. RAGLAN 3/4 BASEBALL SHIRT (Clean smooth contrast crewneck band + diagonal 3/4 sleeves)
if (want('raglan')) {
  const shell = buildPreparedShell({
    slot: 'top', sourcePrim: 1, sleeves: true, sleeveEnd: 0.50, region: 1, thickness: 0.0030, shapeFn: raglanEase,
    collarOpts: {
      rx: 0.104, ySide: 1.466, frontDrop: 0.068, backDrop: 0.020,
      rzFront: 0.106, rzBack: 0.084, bandWidth: 0.016,
    },
  });
  const { main, trim } = splitShellByMask(shell, p => {
    const seamX = 0.082 + 0.100 * (1 - ease((p.y - 1.19) / 0.255));
    return Math.abs(p.x) - seamX;
  });
  appendRolledBand(T, trim, shell, shell.neckEdges, { bandWidth: 0.016, mode: 'collar', lift: 0.0015 });

  await exportMultiPrimGarment({
    id: 'raglan', name: '撞色插肩衫', slot: 'top', sourcePrim: 1, sleeves: true, thickness: 0.0030,
    parts: [
      { matName: 'shirt-main', doubleSided: true, part: main, shell },
      { matName: 'shirt-trim', doubleSided: true, part: trim, shell },
    ],
  });
}

// ---------------------------------------------------------------------------
// BOTTOMS (Remodeled old 4 + Polished 3): shorts, joggers, wide-pants, barrel-pants, cargo-pants, track-pants, denim-pants
// ---------------------------------------------------------------------------

// 5. SHORTS (Clean straight/A-line athletic basketball shorts + waistband & hem piping)
if (want('shorts')) {
  const shell = buildPreparedShell({
    slot: 'bottom', sourcePrim: 2, sleeves: false, region: 2, thickness: 0.0030,
    trouserFit: true, shapeFn: shortsEase,
    cut: v => v.y - 0.545 - 0.008 * ease((Math.abs(v.x) - 0.130) / 0.045) + v.z * 0.012,
  });
  const { main, trim: rib } = splitShellByMask(shell, p => Math.max(p.y - 0.948, 0.562 - p.y));

  await exportMultiPrimGarment({
    id: 'shorts', name: '宽松运动短裤', slot: 'bottom', sourcePrim: 2, thickness: 0.0030,
    parts: [
      { matName: 'pants-main', doubleSided: true, part: main, shell },
      { matName: 'pants-rib', doubleSided: true, part: rib, shell },
    ],
  });
}

// 6. JOGGERS (Heavyweight relaxed fleece joggers + cinched ribbed ankle cuffs & waistband)
if (want('joggers')) {
  const shell = buildPreparedShell({
    slot: 'bottom', sourcePrim: 2, sleeves: false, region: 2, thickness: 0.0028,
    trouserFit: true, shapeFn: joggersEase,
  });
  const { main, trim: rib } = splitShellByMask(shell, p => Math.max(p.y - 0.948, 0.214 - p.y));

  await exportMultiPrimGarment({
    id: 'joggers', name: '运动长裤', slot: 'bottom', sourcePrim: 2, thickness: 0.0028,
    parts: [
      { matName: 'pants-main', doubleSided: true, part: main, shell },
      { matName: 'pants-rib', doubleSided: true, part: rib, shell },
    ],
  });
}

// 7. WIDE PANTS (CityBoy full wide-leg drape down to shoe top + subtle front crease & waistband)
if (want('wide-pants')) {
  const shell = buildPreparedShell({
    slot: 'bottom', sourcePrim: 2, sleeves: false, region: 2, thickness: 0.0030,
    trouserFit: true, shapeFn: widePantsEase,
  });
  const { main, trim: rib } = splitShellByMask(shell, p => p.y - 0.948);

  await exportMultiPrimGarment({
    id: 'wide-pants', name: '全长宽松阔腿裤', slot: 'bottom', sourcePrim: 2, thickness: 0.0030,
    parts: [
      { matName: 'pants-main', doubleSided: true, part: main, shell },
      { matName: 'pants-rib', doubleSided: true, part: rib, shell },
    ],
  });
}

// 8. BARREL PANTS (Architectural outward-bowed horseshoe/scimitar cropped barrel pants + waistband)
if (want('barrel-pants')) {
  const shell = buildPreparedShell({
    slot: 'bottom', sourcePrim: 2, sleeves: false, region: 2, thickness: 0.0030,
    trouserFit: true, cut: v => v.y - 0.188, shapeFn: barrelPantsEase, kneeScaleFn: croppedKneeScale,
  });
  const { main, trim: rib } = splitShellByMask(shell, p => p.y - 0.948);

  await exportMultiPrimGarment({
    id: 'barrel-pants', name: '九分弧形裤', slot: 'bottom', sourcePrim: 2, thickness: 0.0030,
    parts: [
      { matName: 'pants-main', doubleSided: true, part: main, shell },
      { matName: 'pants-rib', doubleSided: true, part: rib, shell },
    ],
  });
}

// 9. CARGO PANTS (Baggy tapered leg + 3D side bellows cargo pockets + contrast flaps & waistband)
if (want('cargo-pants')) {
  const shell = buildPreparedShell({
    slot: 'bottom', sourcePrim: 2, sleeves: false, region: 2, thickness: 0.0030,
    trouserFit: true, shapeFn: cargoPantsEase,
  });
  const { main, trim } = splitShellByMask(shell, p => p.y - 0.946);
  for (const xSideSign of [-1, 1]) {
    addProjectedPatch(main, shell, {
      xMin: -0.058, xMax: 0.070, yMin: 0.520, yMax: 0.692,
      nx: 10, ny: 8, depth: 0.024, rootDepth: -0.006, xSideSign,
    });
    addProjectedPatch(trim, shell, {
      xMin: -0.061, xMax: 0.073, yMin: 0.668, yMax: 0.716,
      nx: 10, ny: 4, depth: 0.029, topFlare: -0.004, rootDepth: -0.002, xSideSign,
    });
  }

  await exportMultiPrimGarment({
    id: 'cargo-pants', name: '多袋工装裤', slot: 'bottom', sourcePrim: 2, thickness: 0.0030,
    parts: [
      { matName: 'pants-main', doubleSided: true, part: main, shell },
      { matName: 'pants-trim', doubleSided: true, part: trim, shell },
    ],
  });
}

// 10. TRACK PANTS (Relaxed athletic silhouette + crisp contrast side racing stripes & waistband)
if (want('track-pants')) {
  const isStripe = p => {
    const legCenterZ = 0.004 + 0.028 * ease((p.y - 0.36) / 0.40);
    const outerFace = Math.abs(p.x) > 0.090 && p.y < 0.955;
    return outerFace ? 0.028 - Math.abs(p.z - legCenterZ) : -1;
  };
  const shell = buildPreparedShell({
    slot: 'bottom', sourcePrim: 2, sleeves: false, region: 2, thickness: 0.0028,
    trouserFit: true, shapeFn: trackPantsEase,
    relieveFn: p => (isStripe(p) > 0 ? 0.0022 * ease(isStripe(p) / 0.006) : 0),
  });
  const { main, trim } = splitShellByMask(shell, p => Math.max(p.y - 0.956, isStripe(p)));

  await exportMultiPrimGarment({
    id: 'track-pants', name: '侧条纹运动裤', slot: 'bottom', sourcePrim: 2, thickness: 0.0028,
    parts: [
      { matName: 'pants-main', doubleSided: true, part: main, shell },
      { matName: 'pants-trim', doubleSided: true, part: trim, shell },
    ],
  });
}

// 11. DENIM PANTS (Wide straight-leg denim + thick sculpted rolled turn-up cuffs & waistband)
if (want('denim-pants')) {
  const shell = buildPreparedShell({
    slot: 'bottom', sourcePrim: 2, sleeves: false, region: 2, thickness: 0.0032,
    trouserFit: true, cut: v => v.y - 0.195, shapeFn: denimPantsEase,
  });
  const { main, trim } = splitShellByMask(shell, p => p.y - 0.956);
  for (const side of ['left', 'right']) {
    addTurnUpCuff(trim, shell, side, { yBot: 0.140, yTop: 0.226, thick: 0.0090, nSeg: 32 });
  }

  await exportMultiPrimGarment({
    id: 'denim-pants', name: '宽版牛仔裤', slot: 'bottom', sourcePrim: 2, thickness: 0.0032,
    parts: [
      { matName: 'pants-main', doubleSided: true, part: main, shell },
      { matName: 'pants-trim', doubleSided: true, part: trim, shell },
    ],
  });
}
