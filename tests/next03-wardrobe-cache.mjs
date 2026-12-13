// node tests/next03-wardrobe-cache.mjs (Node 22.15+). Use the shipped GLBs and Three.js without WebGL.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const three = new URL('../site/vendor/three.module.min.js', import.meta.url).href;
registerHooks({
  resolve(name, context, next) {
    return name === 'three' ? { url: three, shortCircuit: true } : next(name, context);
  },
});
globalThis.document = { documentElement: { dataset: { studio: 'next' } } };
globalThis.window = new EventTarget();
globalThis.location = { search: '?clean=1' };
const { BufferAttribute } = await import('three');
const { GLTFLoader } = await import('../site/vendor/addons/GLTFLoader.js');
const { MeshoptDecoder } = await import('../site/vendor/addons/meshopt_decoder.module.js');
const { prepareWardrobe } = await import('../site/wardrobe.js');

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const requests = [], parsed = [];
const counts = file => requests.filter(item => item === file).length;
let slow = '', inflate = false;
globalThis.fetch = async (url, { signal } = {}) => {
  const path = new URL(url), file = path.pathname.split('/').pop();
  requests.push(file);
  if (slow === file) return new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  return new Response(readFileSync(path));
};
const loader = {
  async parseAsync(...args) {
    const data = await gltf.parseAsync(...args);
    const id = data.parser.json.extras?.wardrobe?.id;
    if (id) parsed.push(id);
    if (inflate && ['fitted-tee', 'fitted-long'].includes(id)) {
      const bytes = (id === 'fitted-tee' ? 4 : 6) * 1024 * 1024;
      data.scene.traverse(m => {
        if (m.isSkinnedMesh) m.geometry.setAttribute('padding', new BufferAttribute(new Uint8Array(bytes), 1));
      });
    }
    return data;
  },
};

let onLoad;
const options = { nextBody: 'next3', loader, onGarmentLoaded: args => onLoad?.(args) };
const { body, controller: w } = await prepareWardrobe({ ...options, inspectOnLoad: true });
assert.deepEqual(requests, ['index.json', 'body-next3.glb']);
await w.inspectBody(false);
const clothes = () => body.scene.children.filter(m => m.userData.wardrobe);
const top = () => clothes().find(m => m.userData.wardrobe.slot === 'top');
const first = top(), x = first.geometry.attributes.position.getX(0);
let disposed = 0;
for (const resource of [first.geometry, first.material]) resource.addEventListener('dispose', () => disposed++);
first.geometry.attributes.position.setX(0, 99);
first.material.name = 'runtime';
const mask = w.coverageStats;

// The last click wins even when a replacement is waiting on a stalled network response.
slow = 'fitted-tank.glb';
const stalled = w.setGarment('top', 'fitted-tank');
await Promise.resolve();
assert.equal(requests.at(-1), slow);
assert.equal(w.busy, true);
assert.equal(await w.setGarment('top', 'fitted-tee'), true);
assert.equal(await stalled, false);
assert.equal(w.busy, false);
assert.deepEqual(w.failedGarments, []);
slow = '';

const duplicate = Array.from({ length: 12 }, () => w.setGarment('top', 'fitted-tank'));
assert.ok((await Promise.all(duplicate)).every(Boolean));
assert.equal(first.parent, null);
assert.equal(disposed, 2);
for (let i = 0; i < 3; i++) {
  for (const id of ['flow-sprint', 'flow-warmup', 'flow-03']) await w.applyLook(id);
  assert.equal(clothes().length, 5);
  assert.equal(top().skeleton, first.skeleton);
  assert.equal(top().geometry.attributes.position.getX(0), x);
  assert.equal(top().material.name, 'fitted-tee');
  assert.deepEqual(w.coverageStats, mask);
}
const expected = ['fitted-long', 'fitted-tank', 'fitted-tee', 'flow-shoes', 'loose-pants', 'loose-shorts'];
assert.deepEqual(parsed.slice().sort(), expected);
assert.deepEqual(requests.slice(2).sort(), [...expected, 'fitted-tank'].sort().map(id => id + '.glb'));

// A superseded registration must never leave a duplicate in the scene.
let discarded;
onLoad = ({ meshes }) => {
  discarded = meshes[0];
  w.setGarment('top', 'fitted-tee');
};
assert.equal(await w.setGarment('top', 'fitted-long'), false);
onLoad = null;
assert.equal(discarded.parent, null);
assert.equal(clothes().length, 5);
assert.equal(w.selection.top, 'fitted-tee');
assert.equal(w.busy, false);

// A registration failure must leave the current garment intact and retry from source.
const warn = console.warn;
try {
  console.warn = () => {};
  onLoad = () => { throw Error('registration'); };
  await assert.rejects(w.setGarment('top', 'fitted-long'), /registration/);
} finally {
  console.warn = warn;
  onLoad = null;
}
assert.equal(clothes().length, 5);
assert.equal(w.selection.top, 'fitted-tee');
assert.equal(w.failedGarments[0].id, 'fitted-long');
await w.setGarment('top', 'fitted-long');
assert.equal(counts('fitted-long.glb'), 2);
assert.deepEqual(w.failedGarments, []);

// Isolate body instances. A large mesh evicts earlier entries and an oversized one is never cached.
inflate = true;
requests.length = 0;
location.search = '?clean=1&bottom=none&footwear=none';
const { controller: limited } = await prepareWardrobe(options);
for (const id of ['fitted-tank', 'fitted-tee', 'fitted-long', 'none', 'fitted-long', 'tee', 'none', 'tee']) {
  await limited.setGarment('top', id);
}
for (const id of ['fitted-tee', 'fitted-long', 'tee']) {
  assert.equal(counts(id + '.glb'), 2, id);
}
console.log('PASS Next 03 lazy load, cache hits, isolated meshes, supersession, disposal and byte limits');
