// From the repo root: node tools/joint/build-forefoot.mjs SOURCE.glb OUTPUT.glb
// The source for the first revision is site/model/coach-v6j.glb at a62d903.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [source, output] = process.argv.slice(2);
assert.ok(source && output, 'Provide the original and output GLB paths');
assert.notEqual(path.resolve(source).toLowerCase(), path.resolve(output).toLowerCase(), 'Use a separate output GLB');
const lib = relative => pathToFileURL(path.resolve('site', relative)).href;
const threeUrl = lib('vendor/three.module.min.js');
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'three') return { url: threeUrl, shortCircuit: true };
  return next(specifier, context);
} });
const [T, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
  import(threeUrl), import(lib('vendor/addons/GLTFLoader.js')), import(lib('vendor/addons/meshopt_decoder.module.js')),
]);
await MeshoptDecoder.ready;
const old = fs.readFileSync(source);
assert.equal(old.toString('ascii', 0, 4), 'glTF');
assert.equal(old.readUInt32LE(4), 2);
assert.equal(old.readUInt32LE(8), old.length);
const jsonLength = old.readUInt32LE(12);
assert.equal(old.toString('ascii', 16, 20), 'JSON');
const json = JSON.parse(old.subarray(20, 20 + jsonLength).toString('utf8'));
const binOffset = 28 + jsonLength;
const binLength = old.readUInt32LE(binOffset - 8);
assert.equal(old.toString('ascii', binOffset - 4, binOffset), 'BIN\0');
const binary = old.subarray(binOffset, binOffset + binLength);
assert.equal(binary.length, binLength);
assert.ok(json.buffers[0].byteLength <= binary.length);
assert.equal(json.meshes.length, 1, 'Expected the coach-v6j mesh layout');
assert.equal(json.skins.length, 1, 'Expected the coach-v6j skin layout');
const skin = json.skins[0];
assert.ok(skin.joints.length <= 254);

const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(old).buffer, '');
gltf.scene.updateMatrixWorld(true);
const meshes = new Map();
gltf.scene.traverse(mesh => {
  if (mesh.isSkinnedMesh) meshes.set(gltf.parser.associations.get(mesh).primitives, mesh);
});

function accessorBytes(id, elementSize) {
  const accessor = json.accessors[id];
  assert.ok(!accessor.sparse, 'Unexpected sparse source binding');
  const view = json.bufferViews[accessor.bufferView];
  const opt = view.extensions?.EXT_meshopt_compression;
  let bytes, stride;
  if (opt) {
    assert.equal(opt.buffer, 0);
    bytes = new Uint8Array(view.byteLength);
    stride = opt.byteStride;
    MeshoptDecoder.decodeGltfBuffer(bytes, opt.count, stride,
      binary.subarray(opt.byteOffset, opt.byteOffset + opt.byteLength), opt.mode, opt.filter);
  } else {
    assert.equal(view.buffer, 0);
    bytes = binary.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    stride = view.byteStride ?? elementSize;
  }
  const start = accessor.byteOffset ?? 0;
  assert.ok(start + (accessor.count - 1) * stride + elementSize <= bytes.length);
  const packed = Buffer.alloc(elementSize * accessor.count);
  for (let i = 0; i < accessor.count; i++) packed.set(bytes.subarray(start + i * stride, start + i * stride + elementSize), i * elementSize);
  return packed;
}

const blocks = [binary];
let byteOffset = binary.length;
function allocate(bytes, target) {
  const padding = (4 - byteOffset % 4) % 4;
  if (padding) blocks.push(Buffer.alloc(padding));
  byteOffset += padding;
  const bufferView = json.bufferViews.length;
  json.bufferViews.push({ buffer: 0, byteOffset, byteLength: bytes.length, ...(target ? { target } : {}) });
  byteOffset += bytes.length;
  blocks.push(bytes);
  return bufferView;
}
function newAccessor(bytes, spec, target) {
  json.accessors.push({ ...spec, byteOffset: 0, bufferView: allocate(bytes, target) });
  return json.accessors.length - 1;
}
const matrixBytes = accessorBytes(skin.inverseBindMatrices, 64);
const matrices = Buffer.alloc(matrixBytes.length + 128);
matrices.set(matrixBytes);

// World-space Z band over the ball of the foot, in meters. The same band
// blends the upper, lower edge and sole so they bend together at the hinge.
const bands = { start: 0.100, end: 0.152 };
const localAxis = [1, 0, 0];
const sides = {};
const contact = {};
const temp = new T.Vector3();
const sidesByFoot = new Map();
const sole = meshes.get(7);
assert.equal(sole?.material.name, 'shoe', 'Expected the original sole primitive');

function soleLandmarks(sign) {
  const wanted = new T.Vector3(sign * 0.079, 0.006, 0.17);
  let closest = Infinity, pin, tip;
  for (let i = 0; i < sole.geometry.attributes.position.count; i++) {
    sole.getVertexPosition(i, temp).applyMatrix4(sole.matrixWorld);
    if (sign * temp.x <= 0 || temp.z < 0.16 || temp.y > 0.012) continue;
    if (!tip || temp.z > tip[2]) tip = temp.toArray();
    if (temp.z > 0.188) continue;
    const distance = temp.distanceToSquared(wanted);
    if (distance < closest) { closest = distance; pin = temp.toArray(); }
  }
  assert.ok(pin && tip, 'Could not find the rest forefoot on the original sole');
  return { pin, tip };
}

for (const [i, side] of ['left', 'right'].entries()) {
  const sign = i === 0 ? 1 : -1;
  const footName = side + 'Foot', toe = side + 'Toe';
  assert.ok(!json.nodes.some(n => n.name === toe), 'A toe joint already exists');
  const footNode = json.nodes.findIndex(n => n.name === footName);
  const parent = gltf.scene.getObjectByName(footName);
  const footJoint = skin.joints.indexOf(footNode);
  assert.ok(parent?.isBone && footJoint >= 0);
  const worldPivot = [sign * 0.083, 0.026, 0.125];
  const pivot = parent.worldToLocal(temp.fromArray(worldPivot)).toArray();
  const node = json.nodes.length, toeJoint = skin.joints.length;
  json.nodes.push({ name: toe, translation: pivot });
  json.nodes[footNode].children = [...(json.nodes[footNode].children ?? []), node];
  skin.joints.push(node);
  const oldInverse = new T.Matrix4().fromArray(Array.from({ length: 16 }, (_, j) => matrixBytes.readFloatLE(64 * footJoint + j * 4)));
  const inverse = new T.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]).multiply(oldInverse);
  inverse.elements.forEach((value, j) => matrices.writeFloatLE(value, 64 * toeJoint + j * 4));
  const { pin, tip } = soleLandmarks(sign);
  const localPoint = point => parent.worldToLocal(temp.fromArray(point)).toArray().map((v, id) => v - pivot[id]);
  contact[toe] = { pin: localPoint(pin), tip: localPoint(tip) };
  sides[side] = { foot: footName, toe, pivot, axis: localAxis, contactWorld: { pin, tip }, ...contact[toe] };
  sidesByFoot.set(footJoint, { toeJoint, side });
}
skin.inverseBindMatrices = newAccessor(matrices, { componentType: 5126, type: 'MAT4', count: skin.joints.length });

const changed = [];
for (const [id, primitive] of json.meshes[0].primitives.entries()) {
  if (json.materials[primitive.material].name !== 'shoe') continue;
  const mesh = meshes.get(id);
  assert.ok(mesh?.isSkinnedMesh);
  const joins = json.accessors[primitive.attributes.JOINTS_0];
  const weights = json.accessors[primitive.attributes.WEIGHTS_0];
  assert.ok(joins.type === 'VEC4' && joins.componentType === 5121 && !joins.normalized);
  assert.ok(weights.type === 'VEC4' && weights.componentType === 5121 && weights.normalized);
  assert.equal(joins.count, weights.count);
  const indices = accessorBytes(primitive.attributes.JOINTS_0, 4);
  const coefficients = accessorBytes(primitive.attributes.WEIGHTS_0, 4);
  const touched = { left: 0, right: 0 };
  let maxInfluences = 0;
  for (let index = 0; index < joins.count; index++) {
    mesh.getVertexPosition(index, temp).applyMatrix4(mesh.matrixWorld);
    const t = Math.max(0, Math.min(1, (temp.z - bands.start) / (bands.end - bands.start)));
    const envelope = t * t * (3 - 2 * t);
    if (!envelope) continue;
    const at = index * 4;
    const sourceIndex = [0, 1, 2, 3].find(k => coefficients[at + k] && sidesByFoot.has(indices[at + k]));
    if (sourceIndex == null) continue;
    const { toeJoint, side } = sidesByFoot.get(indices[at + sourceIndex]);
    const original = coefficients[at + sourceIndex];
    const toeAmount = Math.round(original * envelope);
    if (!toeAmount) continue;
    const targetIndex = toeAmount === original ? sourceIndex : [0, 1, 2, 3].find(k => coefficients[at + k] === 0);
    assert.ok(targetIndex != null, 'A partial split would add a fifth influence');
    coefficients[at + sourceIndex] -= toeAmount;
    indices[at + targetIndex] = toeJoint;
    coefficients[at + targetIndex] = toeAmount;
    assert.equal(coefficients.subarray(at, at + 4).reduce((a, b) => a + b, 0), 255);
    maxInfluences = Math.max(maxInfluences, coefficients.subarray(at, at + 4).filter(w => w > 0).length);
    touched[side]++;
  }
  if (!touched.left && !touched.right) continue;
  primitive.attributes.JOINTS_0 = newAccessor(indices, { componentType: 5121, type: 'VEC4', count: joins.count }, 34962);
  primitive.attributes.WEIGHTS_0 = newAccessor(coefficients, { componentType: 5121, type: 'VEC4', count: joins.count, normalized: true }, 34962);
  changed.push({ primitive: id, ...touched, maxInfluences });
}
assert.ok(changed.some(p => p.primitive === 6 && p.left && p.right));
assert.ok(changed.some(p => p.primitive === 7 && p.left && p.right));
json.extras ??= {};
assert.ok(!json.extras.forefoot, 'An existing forefoot configuration cannot be replaced');
json.extras.forefoot = contact;
const outBin = Buffer.concat(blocks, byteOffset);
assert.ok(outBin.subarray(0, binLength).equals(binary));
json.buffers[0].byteLength = outBin.length;
const jsonRaw = Buffer.from(JSON.stringify(json));
const outJson = Buffer.concat([jsonRaw, Buffer.alloc((4 - jsonRaw.length % 4) % 4, 32)]);
const header = Buffer.alloc(12), jsonHeader = Buffer.alloc(8), binHeader = Buffer.alloc(8);
header.write('glTF'); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + outJson.length + outBin.length, 8);
jsonHeader.writeUInt32LE(outJson.length); jsonHeader.write('JSON', 4);
binHeader.writeUInt32LE(outBin.length); binHeader.write('BIN\0', 4);
const result = Buffer.concat([header, jsonHeader, outJson, binHeader, outBin]);
fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
fs.writeFileSync(output, result);
console.log(JSON.stringify({ file: path.resolve(output), bytes: result.length, extraBytes: result.length - old.length,
  sha256: createHash('sha256').update(result).digest('hex'), sides, changed }, null, 2));
