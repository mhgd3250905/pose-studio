// From the project root: node tools/wardrobe/build-garments.mjs SOURCE.glb OUTPUT_DIR
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [input, directory] = process.argv.slice(2);
assert.ok(input && directory, 'Provide the canonical coach GLB and the output directory');
const vendor = name => pathToFileURL(path.resolve('site/vendor', name)).href;
const three = vendor('three.module.min.js');
registerHooks({ resolve(name, context, next) {
  return name === 'three' ? { url: three, shortCircuit: true } : next(name, context);
} });
const [T, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
  import(three), import(vendor('addons/GLTFLoader.js')), import(vendor('addons/meshopt_decoder.module.js')),
]);
const raw = fs.readFileSync(input);
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(raw).buffer, '');
gltf.scene.updateMatrixWorld(true);
const source = gltf.parser.json;
const baked = new Map();
gltf.scene.traverse(mesh => {
  if (mesh.isSkinnedMesh) baked.set(gltf.parser.associations.get(mesh).primitives, mesh);
});
assert.equal(source.skins.length, 1);
const inverseBind = await gltf.parser.getDependency('accessor', source.skins[0].inverseBindMatrices);

const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const options = [
  { id: 'tee', name: '运动短袖', slot: 'top', source: 1, material: 'shirt', region: 1, thickness: .0028 },
  { id: 'tank', name: '宽松运动背心', slot: 'top', source: 1, material: 'shirt', region: 1, thickness: .0038,
    cut: v => .135 + .083 * (1 - ease((v.y - 1.208) / .180)) - Math.abs(v.x) },
  { id: 'joggers', name: '运动长裤', slot: 'bottom', source: 2, material: 'pants', region: 2, ease: true },
  { id: 'shorts', name: '宽松运动短裤', slot: 'bottom', source: 2, material: 'pants', region: 2, thickness: .0026,
    cut: v => v.y - .666 + v.z * .018 },
];

function topology(mesh, cut) {
  const originalCount = mesh.geometry.attributes.position.count;
  const sourceIndices = mesh.geometry.index.array;
  if (!cut) return { vertices: Array.from({ length: originalCount }, (_, a) => ({ a, b: a, t: 0 })), indices: [...sourceIndices] };
  const p = new T.Vector3();
  const signs = Array.from({ length: originalCount }, (_, i) => cut(mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld)));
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
      const triangle = [clipped[0], clipped[j], clipped[j + 1]];
      if (new Set(triangle).size === 3) indices.push(...triangle);
    }
  }
  return { vertices, indices };
}

const sample = (attr, { a, b, t }, k) => (1 - t) * attr.getComponent(a, k) + t * attr.getComponent(b, k);

const weldKey = p => p.toArray().map(x => Math.round(x * 200000)).join(',');
function cutEdges(world, indices) {
  const keys = world.map(weldKey), counts = new Map();
  for (let i = 0; i < indices.length; i += 3) for (let j = 0; j < 3; j++) {
    const a = indices[i + j], b = indices[i + (j + 1) % 3];
    const key = [keys[a], keys[b]].sort().join(':');
    const edge = counts.get(key) ?? { count: 0, a, b };
    edge.count++;
    counts.set(key, edge);
  }
  return [...counts.values()].filter(edge => edge.count === 1);
}

function addEase(point, slot) {
  const cap = value => Math.max(-1, Math.min(1, value));
  if (slot === 'top') {
    const slack = 1 - .68 * ease((point.y - 1.295) / .115);
    const hem = 1 - ease((point.y - .994) / .150);
    return new T.Vector3((.012 + .005 * hem) * cap(point.x / .14) * slack,
      .002 * ease((point.y - 1.34) / .1) - .012 * hem,
      (.010 + .005 * hem) * cap((point.z + .022) / .078) * slack);
  }
  const hip = ease((point.y - .78) / .19), side = Math.sign(point.x);
  const thigh = cap((Math.abs(point.x) - .084) / .074) * side * ease(Math.abs(point.x) / .035);
  const bridge = (1 - ease(Math.abs(point.x) / .039)) * (1 - ease(Math.abs(point.y - .846) / .059));
  return new T.Vector3(.010 * (1 - hip) * thigh + .008 * hip * cap(point.x / .158),
    -.014 * bridge, .008 * cap((point.z + .02) / .1));
}

function softenTorso(world, indices, edges) {
  const ids = new Map(), points = [], neighbors = [];
  const welded = world.map(p => {
    const key = weldKey(p);
    if (!ids.has(key)) { ids.set(key, points.length); points.push(p); neighbors.push(new Set()); }
    return ids.get(key);
  });
  const rim = new Set(edges.flatMap(({ a, b }) => [welded[a], welded[b]]));
  for (let i = 0; i < indices.length; i += 3) for (let j = 0; j < 3; j++) {
    const a = welded[indices[i + j]], b = welded[indices[i + (j + 1) % 3]];
    if (a !== b) { neighbors[a].add(b); neighbors[b].add(a); }
  }
  const radial = points.map(p => new T.Vector3(p.x, 0, p.z + .022));
  const radius = Float32Array.from(radial, p => p.length());
  const mask = points.map(({ y }, i) => rim.has(i) ? 0 : ease((y - .995) / .035) * (1 - ease((y - 1.304) / .068)));
  let r = radius.slice(), next = radius.slice();
  for (let pass = 0; pass < 72; pass++) {
    for (let i = 0; i < r.length; i++) {
      const adj = neighbors[i];
      if (!mask[i] || !adj.size) { next[i] = r[i]; continue; }
      let avg = 0;
      for (const j of adj) avg += r[j];
      next[i] = r[i] + .53 * mask[i] * (avg / adj.size - r[i]);
    }
    [r, next] = [next, r];
  }
  const offset = radial.map((p, i) => p.normalize().multiplyScalar(Math.max(-.007, Math.min(.007, r[i] - radius[i]))));
  return welded.map(i => offset[i]);
}

function buildShell(spec, mesh, vertices, indices) {
  if (!spec.thickness && !spec.ease) return 0;
  const pos = mesh.geometry.attributes.position, normal = mesh.geometry.attributes.normal;
  const source = Array.from({ length: pos.count }, (_, i) => mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld));
  const world = vertices.map(({ a, b, t }) => source[a].clone().lerp(source[b], t));
  const edges = cutEdges(world, indices);
  assert.ok(edges.length > 0, `No clothing openings to finish for ${spec.id}`);
  const drape = spec.slot === 'top' ? softenTorso(world, indices, edges) : null;
  const slack = world.map((point, i) => {
    const offset = addEase(point, spec.slot);
    if (drape) offset.add(drape[i]);
    return offset;
  });
  const eased = world.map((point, i) => point.clone().add(slack[i]));
  const map = v => mesh.applyBoneTransform(0, v).applyMatrix4(mesh.matrixWorld);
  const origin = map(new T.Vector3());
  const x = map(new T.Vector3(1, 0, 0)).sub(origin), y = map(new T.Vector3(0, 1, 0)).sub(origin), z = map(new T.Vector3(0, 0, 1)).sub(origin);
  const inv = new T.Matrix3().set(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z).invert();
  const nrm = inv.clone().transpose(), localNormal = nrm.clone().invert();
  const directions = [], welded = new Map();
  for (const [i] of vertices.entries()) {
    const key = weldKey(world[i]);
    const sum = welded.get(key) ?? new T.Vector3();
    welded.set(key, sum); directions.push(sum);
  }
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
    const face = eased[b].clone().sub(eased[a]).cross(eased[c].clone().sub(eased[a]));
    for (const k of [a, b, c]) directions[k].add(face);
  }
  const count = vertices.length, faces = indices.length;
  for (let i = 0; i < count; i++) {
    const extra = slack[i];
    const direction = directions[i].clone();
    if (direction.lengthSq() < 1e-18) direction.set(...[0, 1, 2].map(k => sample(normal, vertices[i], k))).applyMatrix3(nrm);
    direction.normalize();
    const tangentNormal = direction.clone().applyMatrix3(localNormal).normalize().toArray();
    if (!spec.thickness) {
      vertices[i].shift = extra.applyMatrix3(inv).toArray();
      vertices[i].tangentNormal = tangentNormal;
      continue;
    }
    const outer = extra.clone().addScaledVector(direction, spec.thickness);
    const inner = { ...vertices[i], inside: true, shift: extra.applyMatrix3(inv).toArray(), tangentNormal };
    vertices[i].shift = outer.applyMatrix3(inv).toArray();
    vertices[i].tangentNormal = tangentNormal;
    vertices.push(inner);
  }
  if (!spec.thickness) return 0;
  // Join real openings around each hem, excluding coincident UV seams.
  for (let i = 0; i < faces; i += 3) indices.push(indices[i] + count, indices[i + 2] + count, indices[i + 1] + count);
  for (const { a, b } of edges) indices.push(b, a, a + count, b, a + count, b + count);
  return edges.length;
}

function attributes(mesh, vertices) {
  const sg = mesh.geometry.attributes;
  const joints = new Uint8Array(vertices.length * 4), weights = new Uint8Array(joints.length);
  for (const [i, { a, b, t }] of vertices.entries()) {
    const combined = new Map();
    for (const [index, fraction] of [[a, 1 - t], [b, t]]) for (let j = 0; j < 4; j++) {
      const bone = sg.skinIndex.getComponent(index, j);
      const value = fraction * sg.skinWeight.getComponent(index, j);
      if (value) combined.set(bone, (combined.get(bone) || 0) + value);
    }
    const used = [...combined].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = used.reduce((total, [, value]) => total + value, 0);
    const packed = used.map(([, value]) => Math.round(value * 255 / sum));
    packed[0] += 255 - packed.reduce((total, value) => total + value, 0);
    for (const [j, [bone]] of used.entries()) { joints[i * 4 + j] = bone; weights[i * 4 + j] = packed[j]; }
  }
  return { joints, weights };
}

function packageGarment(spec, mesh) {
  const { vertices, indices } = topology(mesh, spec.cut);
  const hems = buildShell(spec, mesh, vertices, indices);
  assert.ok(vertices.length < 65536 && indices.length > 1000, `Invalid ${spec.id} topology`);
  const original = source.meshes[0].primitives[spec.source];
  const out = {
    asset: { version: '2.0', generator: 'Pose Studio wardrobe authoring' },
    scene: source.scene, scenes: source.scenes, nodes: source.nodes, skins: structuredClone(source.skins),
    materials: [{ name: spec.material, doubleSided: !spec.thickness }], meshes: [], accessors: [], bufferViews: [],
    extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'],
    extras: { wardrobe: { id: spec.id, slot: spec.slot, canonicalPrimitive: spec.source, correctives: {},
      ...(spec.thickness ? { thickness: spec.thickness, hemEdges: hems } : {}) } },
  };
  const chunks = [];
  let length = 0;
  function view(values, target) {
    const bytes = Buffer.from(values.buffer, values.byteOffset, values.byteLength);
    const p = Buffer.alloc((-bytes.length) & 3);
    const id = out.bufferViews.length;
    out.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, ...(target ? { target } : {}) });
    chunks.push(bytes, p); length += bytes.length + p.length;
    return id;
  }
  function accessor(spec) { return out.accessors.push(spec) - 1; }
  const full = (data, componentType, type, target, extra = {}, count = vertices.length) => accessor({
    bufferView: view(data, target), componentType, type, count, ...extra,
  });
  const floats = (attr, width) => Float32Array.from({ length: vertices.length * width }, (_, i) => sample(attr, vertices[Math.floor(i / width)], i % width));
  const positions = floats(mesh.geometry.attributes.position, 3), normals = floats(mesh.geometry.attributes.normal, 3);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const vertex = vertices[Math.floor(i / 3)];
    if (vertex.shift) positions[i] += vertex.shift[i % 3];
    if (vertex.tangentNormal) normals[i] = vertex.tangentNormal[i % 3];
    if (vertex.inside) normals[i] = -normals[i];
    min[i % 3] = Math.min(min[i % 3], positions[i]); max[i % 3] = Math.max(max[i % 3], positions[i]);
  }
  const n = new T.Vector3();
  for (let i = 0; i < normals.length; i += 3) n.fromArray(normals, i).normalize().toArray(normals, i);
  const { joints, weights } = attributes(mesh, vertices);
  const attrs = {
    POSITION: full(positions, 5126, 'VEC3', 34962, { min, max }),
    NORMAL: full(normals, 5126, 'VEC3', 34962),
    JOINTS_0: full(joints, 5121, 'VEC4', 34962),
    WEIGHTS_0: full(weights, 5121, 'VEC4', 34962, { normalized: true }),
    _REGION: full(new Float32Array(vertices.length).fill(spec.region), 5126, 'SCALAR', 34962),
  };
  const sourceDqs = mesh.geometry.getAttribute('_dqs');
  if (sourceDqs) attrs._DQS = full(floats(sourceDqs, 1), 5126, 'SCALAR', 34962);
  const idx = full(Uint16Array.from(indices), 5123, 'SCALAR', 34963, {}, indices.length);
  out.skins[0].inverseBindMatrices = full(Float32Array.from(inverseBind.array), 5126, 'MAT4', undefined, {}, inverseBind.count);

  const deltaIds = new Map();
  const morphAccess = (kind, k, sourceId) => {
    if (deltaIds.has(sourceId)) return deltaIds.get(sourceId);
    const sourceAccessor = source.accessors[sourceId];
    const descriptor = { componentType: 5126, count: vertices.length, type: 'VEC3' };
    if (kind === 'POSITION') { descriptor.min = [0, 0, 0]; descriptor.max = [0, 0, 0]; }
    if (sourceAccessor.bufferView != null || sourceAccessor.sparse) {
      const deltas = floats(mesh.geometry.morphAttributes[kind.toLowerCase()][k], 3);
      const changed = [], sampleValues = [];
      for (let i = 0; i < deltas.length; i += 3) {
        const sign = kind === 'NORMAL' && vertices[i / 3].inside ? -1 : 1;
        const a = deltas[i] * sign, b = deltas[i + 1] * sign, c = deltas[i + 2] * sign;
        if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) < 1e-7) continue;
        changed.push(i / 3); sampleValues.push(a, b, c);
        if (kind === 'POSITION') for (const [k, v] of [a, b, c].entries()) {
          descriptor.min[k] = Math.min(descriptor.min[k], v); descriptor.max[k] = Math.max(descriptor.max[k], v);
        }
      }
      if (changed.length) {
        const fits = sampleValues.every(value => Math.abs(value) <= 1);
        const data = fits ? Int16Array.from(sampleValues, value => Math.round(value * 32767)) : Float32Array.from(sampleValues);
        if (fits) {
          descriptor.componentType = 5122;
          descriptor.normalized = true;
          if (kind === 'POSITION') {
            descriptor.min = descriptor.min.map(value => Math.round(value * 32767));
            descriptor.max = descriptor.max.map(value => Math.round(value * 32767));
          }
        }
        descriptor.sparse = { count: changed.length,
          indices: { bufferView: view(Uint16Array.from(changed)), componentType: 5123 },
          values: { bufferView: view(data) },
        };
      }
    }
    const id = accessor(descriptor); deltaIds.set(sourceId, id); return id;
  };
  const targets = original.targets.map((target, k) => Object.fromEntries(Object.entries(target).map(([kind, i]) => [kind, morphAccess(kind, k, i)])));
  out.meshes.push({ name: spec.name, weights: new Array(targets.length).fill(0), extras: source.meshes[0].extras,
    primitives: [{ attributes: attrs, indices: idx, material: 0, targets }],
  });
  for (const [name, correction] of Object.entries(source.extras.jointFix)) {
    if (!Array.isArray(correction?.targets) || (correction.prim !== spec.source && !correction.prims?.includes(spec.source))) continue;
    const { prims, ...definition } = correction;
    out.extras.wardrobe.correctives[name] = { ...definition, prim: 0 };
  }

  out.buffers = [{ byteLength: length }];
  const json = Buffer.from(JSON.stringify(out));
  const pad = Buffer.alloc((-json.length) & 3, 32);
  const head = Buffer.alloc(20), bin = Buffer.alloc(8);
  head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + pad.length + length, 8);
  head.writeUInt32LE(json.length + pad.length, 12); head.write('JSON', 16);
  bin.writeUInt32LE(length); bin.write('BIN\0', 4);
  const file = path.join(directory, spec.id + '.glb');
  fs.writeFileSync(file, Buffer.concat([head, json, pad, bin, ...chunks]));
  return { file, vertices: vertices.length, triangles: indices.length / 3, hems, bytes: fs.statSync(file).size };
}

fs.mkdirSync(directory, { recursive: true });
for (const spec of options) {
  const mesh = baked.get(spec.source);
  assert.equal(mesh?.material.name, spec.material);
  console.log(JSON.stringify(packageGarment(spec, mesh)));
}
const slots = Object.fromEntries(['top', 'bottom'].map(slot => [slot, options.filter(x => x.slot === slot)
  .map(({ id, name }) => ({ id, name, file: id + '.glb' }))]));
fs.writeFileSync(path.join(directory, 'index.json'), JSON.stringify({ body: 'body.glb', slots, defaults: { top: 'tank', bottom: 'shorts' } }, null, 2) + '\n');
