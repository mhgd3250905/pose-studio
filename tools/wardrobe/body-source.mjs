// Node 24+: node tools/wardrobe/body-source.mjs CANONICAL.glb LEGACY.glb STUDY.json
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

const [canonical, legacy, output] = process.argv.slice(2);
assert.ok(canonical && legacy && output, 'Provide canonical GLB, legacy GLB and Blender study snapshot paths');
const vendor = new URL('../../site/vendor/', import.meta.url);
const three = new URL('three.module.min.js', vendor).href;
registerHooks({ resolve(name, context, next) {
  if (name === 'three') return { url: three, shortCircuit: true };
  return next(name, context);
} });
const [T, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
  import(three), import(new URL('addons/GLTFLoader.js', vendor)), import(new URL('addons/meshopt_decoder.module.js', vendor)),
]);

async function snapshot(filename, selected) {
  const source = fs.readFileSync(filename);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene, parser } = await loader.parseAsync(new Uint8Array(source).buffer, '');
  scene.updateMatrixWorld(true);
  const meshes = {};
  let rig;
  scene.traverse(mesh => {
    const primitive = parser.associations.get(mesh)?.primitives;
    if (!mesh.isSkinnedMesh || !selected.includes(primitive)) return;
    const { position, normal, skinIndex, skinWeight, _dqs: dqs, _region: region, color } = mesh.geometry.attributes;
    const m = new T.Matrix4();
    const skeleton = mesh.skeleton;
    const bind = m.multiplyMatrices(skeleton.bones[0].matrixWorld, skeleton.boneInverses[0]).multiply(mesh.bindMatrix);
    rig = { names: skeleton.bones.map(bone => bone.name), bind: bind.toArray(),
      joints: skeleton.bones.map(bone => new T.Vector3().setFromMatrixPosition(bone.matrixWorld).toArray()) };
    const geo = { world: [], position: [], normal: [], joints: [], weights: [], dqs: [], region: [], color: [],
      triangles: Array.from(mesh.geometry.index.array) };
    const p = new T.Vector3(), v = new T.Vector4();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).toArray(geo.position, 3 * i);
      mesh.applyBoneTransform(i, p).applyMatrix4(mesh.matrixWorld).toArray(geo.world, 3 * i);
      p.fromBufferAttribute(normal, i).toArray(geo.normal, 3 * i);
      v.fromBufferAttribute(skinIndex, i).toArray(geo.joints, 4 * i);
      v.fromBufferAttribute(skinWeight, i).toArray(geo.weights, 4 * i);
      if (color) v.fromBufferAttribute(color, i).toArray(geo.color, 4 * i);
      geo.region.push(region ? region.getX(i) : 0);
      geo.dqs.push(dqs ? dqs.getX(i) : 0);
    }
    meshes[primitive] = geo;
  });
  assert.equal(Object.keys(meshes).length, selected.length, `Missing skinned mesh primitives from ${filename}`);
  return { hash: createHash('sha256').update(source).digest('hex'), ...rig, meshes };
}

const [current, previous] = await Promise.all([snapshot(canonical, [0, 1, 2, 3, 4, 5, 6, 7]), snapshot(legacy, [7, 8])]);
fs.writeFileSync(output, JSON.stringify({ canonical: current, legacy: previous }));
