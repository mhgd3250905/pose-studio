// Run from the repository root with Node 24: node tools/joint/finger/export-hand-basis.mjs INPUT.glb HAND.json
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [input, output] = process.argv.slice(2);
assert.ok(input && output, 'Provide an input GLB and output snapshot');
const lib = p => pathToFileURL(path.resolve('site', p)).href;
const three = lib('vendor/three.module.min.js');
registerHooks({ resolve(name, context, next) {
  if (name === 'three') return { url: three, shortCircuit: true };
  return next(name, context);
} });
const [T, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
  import(three), import(lib('vendor/addons/GLTFLoader.js')), import(lib('vendor/addons/meshopt_decoder.module.js')),
]);
const source = fs.readFileSync(input);
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(source).buffer, '');
gltf.scene.updateMatrixWorld(true);
const candidates = [];
gltf.scene.traverse(mesh => {
  if (mesh.isSkinnedMesh && mesh.material.name === 'skin' && mesh.geometry.attributes.position.count === 13398) candidates.push(mesh);
});
assert.equal(candidates.length, 1, 'Expected one v6j hand primitive');
const mesh = candidates[0], geometry = mesh.geometry;
const primitive = gltf.parser.associations.get(mesh).primitives;
const { position, normal } = geometry.attributes;
const count = position.count;
const positions = [], bindPositions = [], normals = [], bindFromWorld = [];
const v = new T.Vector3(), o = new T.Vector3(), x = new T.Vector3(), y = new T.Vector3(), z = new T.Vector3();
const matrix = new T.Matrix3();
const toWorld = (i, v) => mesh.applyBoneTransform(i, v).applyMatrix4(mesh.matrixWorld);
for (let i = 0; i < count; i++) {
  mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray(positions, 3 * i);
  v.fromBufferAttribute(position, i).toArray(bindPositions, 3 * i);
  v.fromBufferAttribute(normal, i).toArray(normals, 3 * i);
  toWorld(i, o.set(0, 0, 0));
  toWorld(i, x.set(1, 0, 0)).sub(o);
  toWorld(i, y.set(0, 1, 0)).sub(o);
  toWorld(i, z.set(0, 0, 1)).sub(o);
  matrix.set(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z);
  assert.ok(Math.abs(matrix.determinant()) > 1e-8, `Singular bind transform at vertex ${i}`);
  matrix.invert();
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) bindFromWorld.push(matrix.elements[col * 3 + row]);
}
const hash = createHash('sha256').update(source).digest('hex');
fs.writeFileSync(output, JSON.stringify({ hash, primitive, count, positions, bindPositions, normals, bindFromWorld, triangles: Array.from(geometry.index.array) }));
