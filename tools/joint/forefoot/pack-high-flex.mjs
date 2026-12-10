// node tests/out/forefoot/pack-high-flex.mjs base.glb authored.json candidate.glb
// The JSON is produced by Blender's blender-high-flex.py in swept profile mode.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

const [base, authored, output] = process.argv.slice(2);
assert.ok(base && authored && output, 'Expected base.glb, authored.json, candidate.glb');
assert.notEqual(path.resolve(base).toLowerCase(), path.resolve(output).toLowerCase());
const lib = relative => pathToFileURL(path.resolve('site', relative)).href;
const threeUrl = lib('vendor/three.module.min.js');
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'three') return { url: threeUrl, shortCircuit: true };
  return next(specifier, context);
} });
const [T, { GLTFLoader }, { MeshoptDecoder }, { installJointFix }] = await Promise.all([
  import(threeUrl), import(lib('vendor/addons/GLTFLoader.js')), import(lib('vendor/addons/meshopt_decoder.module.js')),
  import(lib('jointfix.js')),
]);
const old = fs.readFileSync(base);
assert.equal(old.toString('ascii', 0, 4), 'glTF');
const jsonLength = old.readUInt32LE(12);
const json = JSON.parse(old.subarray(20, 20 + jsonLength).toString('utf8'));
const binOffset = 28 + jsonLength;
const binary = old.subarray(binOffset, binOffset + old.readUInt32LE(binOffset - 8));
const definition = json.extras.jointFix;
assert.ok(json.extras.forefoot?.leftToe && json.extras.forefoot.rightToe && !definition.corrToe);
const sculpt = JSON.parse(fs.readFileSync(authored, 'utf8'));
const slots = json.meshes[0].primitives[0].targets.length;
assert.ok(json.meshes[0].primitives.every(p => p.targets.length === slots));
assert.equal(sculpt.angle, -85, 'This shape must use the documented −85° anchor');
const sides = ['left', 'right'];
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(old).buffer, '');
const root = gltf.scene, bones = {}, meshes = [];
root.updateMatrixWorld(true);
root.traverse(obj => {
  if (obj.isBone) bones[obj.name] = obj;
  if (obj.isSkinnedMesh) meshes[gltf.parser.associations.get(obj).primitives] = obj;
});
const hierarchy = fs.readFileSync('site/app.js', 'utf8').match(/const PARENT = (\{[\s\S]*?\});/)[1];
for (const [child, parent] of Object.entries(Function('return (' + hierarchy + ')')())) {
  if (bones[child] && bones[parent] && bones[child].parent !== bones[parent]) bones[parent].attach(bones[child]);
}
for (const bone of Object.values(bones)) bone.quaternion.identity();
root.updateMatrixWorld(true);
const update = installJointFix({ bones, renderer: { render() {} }, skinned: meshes, json: gltf.parser.json }).update;
update();
root.updateMatrixWorld(true);
const prims = json.meshes[0].primitives.map((p, i) => ({ p, i }))
  .filter(({ p }) => json.materials[p.material].name === 'shoe').map(({ i }) => i);
const rest = {};
const world = new T.Vector3();
for (const index of prims) {
  const mesh = meshes[index];
  const count = mesh.geometry.attributes.position.count;
  rest[index] = Array.from({ length: count }, (_, i) => mesh.getVertexPosition(i, world).applyMatrix4(mesh.matrixWorld).toArray());
}

function pointFields(side) {
  const map = new Map();
  const data = sculpt[side];
  const cellSize = 1e-5;
  let originalMax = 0;
  for (const [i, [x, y, z]] of data.anchors.entries()) {
    const w = [x, z, -y], [dx, dy, dz] = data.delta[i], d = [dx, dz, -dy];
    const bucket = w.map(v => Math.floor(v / cellSize)).join(',');
    if (!map.has(bucket)) map.set(bucket, []);
    map.get(bucket).push({ w, d, n: i });
    originalMax = Math.max(originalMax, Math.hypot(...d));
  }
  const used = new Set();
  function nearest(p) {
    const base = p.map(v => Math.floor(v / cellSize));
    let best, distance = 2e-6;
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
      for (const candidate of map.get([base[0] + x, base[1] + y, base[2] + z].join(',')) ?? []) {
        const d = Math.hypot(...p.map((v, i) => v - candidate.w[i]));
        if (d <= distance) { best = candidate; distance = d; }
      }
    }
    return best;
  }
  const axis = new T.Vector3(1, 0, 0);
  bones[side + 'Toe'].quaternion.setFromAxisAngle(axis, sculpt.angle * Math.PI / 180);
  update();
  root.updateMatrixWorld(true);
  const origin = new T.Vector3(), x = new T.Vector3(), y = new T.Vector3(), z = new T.Vector3(), value = new T.Vector3();
  const linear = new T.Matrix3();
  const fields = {};
  for (const index of prims) {
    const mesh = meshes[index], ids = [], values = [];
    const pose = (i, target) => mesh.applyBoneTransform(i, target).applyMatrix4(mesh.matrixWorld);
    for (const [i, point] of rest[index].entries()) {
      const sample = nearest(point);
      if (!sample) continue;
      used.add(sample.n);
      pose(i, origin.set(0, 0, 0));
      pose(i, x.set(1, 0, 0)).sub(origin);
      pose(i, y.set(0, 1, 0)).sub(origin);
      pose(i, z.set(0, 0, 1)).sub(origin);
      linear.set(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z);
      assert.ok(Math.abs(linear.determinant()) > 1e-7, 'Singular pre-skin morph transport');
      value.fromArray(sample.d).applyMatrix3(linear.invert());
      ids.push(i);
      values.push(value.x, value.y, value.z);
    }
    fields[index] = { ids, values };
  }
  bones[side + 'Toe'].quaternion.identity();
  update();
  root.updateMatrixWorld(true);
  assert.ok(used.size > data.anchors.length * .95, 'Too few Blender-authored vertices mapped onto the original mesh');
  return { fields, used: used.size, original: data.anchors.length, originalMax };
}
const shapes = sides.map(pointFields);
const blocks = [binary];
let position = binary.length;
function view(data) {
  const padding = (4 - position % 4) % 4;
  blocks.push(Buffer.alloc(padding), data);
  position += padding;
  json.bufferViews.push({ buffer: 0, byteOffset: position, byteLength: data.length });
  position += data.length;
  return json.bufferViews.length - 1;
}
function accessor(n, field) {
  const data = { componentType: 5126, count: n, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] };
  if (field?.ids.length) {
    assert.ok(n < 65536);
    const ids = Buffer.alloc(field.ids.length * 2);
    const vecs = Buffer.alloc(field.values.length * 4);
    field.ids.forEach((v, i) => ids.writeUInt16LE(v, i * 2));
    field.values.forEach((v, i) => {
      const rounded = Math.fround(v);
      vecs.writeFloatLE(rounded, i * 4);
      data.min[i % 3] = Math.min(data.min[i % 3], rounded);
      data.max[i % 3] = Math.max(data.max[i % 3], rounded);
    });
    data.sparse = { count: field.ids.length, indices: { bufferView: view(ids), componentType: 5123 }, values: { bufferView: view(vecs) } };
  }
  json.accessors.push(data);
  return json.accessors.length - 1;
}
const mesh = json.meshes[0];
const targets = sides.map(side => ({ side, name: side + 'ForefootHighFlex' }));
for (const [i, p] of mesh.primitives.entries()) {
  const count = json.accessors[p.attributes.POSITION].count;
  for (const shape of shapes) p.targets.push({ POSITION: accessor(count, shape.fields[i]) });
}
mesh.weights = [...(mesh.weights ?? Array(slots).fill(0)), ...targets.map(() => 0)];
mesh.extras.targetNames.push(...targets.map(o => o.name));
definition.corrToe = { prims, offset: slots, sides: Object.fromEntries(sides.map(side => [side, { src: side + 'Toe' }])),
  targets, authoring: 'Blender 4.5.15 LTS evaluated profile at -85 degrees', fadeStart: 54, fullAngle: 85 };
const padding = (4 - position % 4) % 4;
blocks.push(Buffer.alloc(padding));
position += padding;
const buffer = Buffer.concat(blocks, position);
assert.ok(buffer.subarray(0, binary.length).equals(binary));
json.buffers[0].byteLength = buffer.length;
const jsonRaw = Buffer.from(JSON.stringify(json));
const outJson = Buffer.concat([jsonRaw, Buffer.alloc((4 - jsonRaw.length % 4) % 4, 32)]);
const header = Buffer.alloc(12), jsonHeader = Buffer.alloc(8), binHeader = Buffer.alloc(8);
header.write('glTF'); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + outJson.length + buffer.length, 8);
jsonHeader.writeUInt32LE(outJson.length); jsonHeader.write('JSON', 4);
binHeader.writeUInt32LE(buffer.length); binHeader.write('BIN\0', 4);
const result = Buffer.concat([header, jsonHeader, outJson, binHeader, buffer]);
fs.writeFileSync(output, result);
console.log(JSON.stringify({ file: output, addedBytes: result.length - old.length, slot: slots,
  sides: shapes.map((s, i) => ({ side: sides[i], matchedUnique: s.used, fromBlender: s.original,
    maxMm: s.originalMax * 1000, perPrimitive: Object.fromEntries(Object.entries(s.fields).map(([key, v]) => [key, v.ids.length])) })),
  sha256: createHash('sha256').update(result).digest('hex') }, null, 2));
