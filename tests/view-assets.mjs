import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import test from 'node:test';
import { footwork } from '../site/footwork.js';
import { encodeFrame, decodeFrame, validFrame } from '../site/view-codec.js';

test('footwork survives playback serialization without renumbering hand presets', () => {
  const hands = 'open relaxed support fist grip point victory like pinch footwork'.split(' ');
  for (const [index, left] of hands.entries()) {
    const row = encodeFrame({
      p: [0,0,0], q: {}, hands: {left, right:'footwork'}, fingers: {left: footwork, right: footwork},
      face: {eye:'dot', mouth:'none', brow:'flat'}, camera: {p:[0,1,4],t:[0,1,0],f:45},
    });
    assert.equal(row[92], index);
    assert.equal(validFrame(row), true);
    const frame = decodeFrame(row);
    assert.deepEqual(frame.hands, {left, right:'footwork'});
    assert.deepEqual(frame.fingers.right, footwork);
  }
});
import { isViewerAsset } from '../online/view-assets.mjs';
import { hairModel } from '../online/view-hair.mjs';
import { HAIR_STYLE_IDS } from '../site/hair-catalog.js';

const site = new URL('../site/', import.meta.url);
const read = path => readFileSync(new URL(path, site), 'utf8');
const publicFiles = readdirSync(site, { recursive: true })
  .map(path => path.replaceAll('\\', '/')).filter(isViewerAsset);

test('each haircut is independently addressable with intact binary ranges',()=>{
  for (const style of [...HAIR_STYLE_IDS,'unknown']) {
    const file=hairModel(style);
    if (style==='none' || style==='unknown') {
      assert.equal(file,null);
      continue;
    }
    assert.equal(file.readUInt32LE(8),file.length);
    const end=20+file.readUInt32LE(12);
    const doc=JSON.parse(file.toString('utf8',20,end));
    assert.deepEqual(doc.nodes.map(n=>n.name),['hair_'+style]);
    assert.equal(doc.meshes.length,1);
    assert.equal(doc.buffers[0].byteLength,file.length-end-8);
    for (const v of doc.bufferViews) {
      assert.equal(v.byteOffset%4,0);
      assert.ok(v.byteOffset+v.byteLength<=doc.buffers[0].byteLength);
    }
  }
});

test('deny private files, editor modules, alternate versions and noncanonical paths', () => {
  for (const path of [
    'index.html', 'app.js', 'studio.js', 'lib.js', 'store.js', 'hub-save.js',
    'online-project.js', 'online-preview.js', 'seed-assets.json', 'anim/base-rest.json',
    'props/example.glb', 'model/hair-v5.glb', 'model/coach-v6j.glb', 'model/wardrobe/body-next4.glb',
    'model/wardrobe/next3/another.glb', 'model/wardrobe/tank.glb', 'vendor/three.module.min.js',
    'vendor/addons/TransformControls.js', 'vendor/addons/CSS2DRenderer.js', 'wardrobe-ui.js',
    'finger-panel.js', 'tissue-next4.js', 'toon-r5.js', 'rom.js', '../online/identity.mjs',
    '/view-stage.js', '../view-stage.js', 'view-stage.js?x', 'view-stage.js/../app.js',
    'view-stage.js\0', 'VIEW-STAGE.JS', 'model\\wardrobe\\index.json', 'model%2Fwardrobe/index.json',
    'constructor', '__proto__', null, undefined, ['view-stage.js'],
  ]) assert.equal(isViewerAsset(path), false, String(path));
});

test('Next 03 catalog selects exactly the public models', () => {
  const index = 'model/wardrobe/index.json';
  const catalog = JSON.parse(read(index));
  const previous = new Set(['tank', 'box-tee', 'shorts', 'barrel-pants', 'low-sneakers']);
  const files = [index, 'model/wardrobe/body-next3.glb'];
  for (const entry of Object.values(catalog.slots).flat()) {
    files.push('model/wardrobe/' + (previous.has(entry.id) ? 'next2/' : '') + entry.file);
  }
  for (const entry of Object.values(catalog.next3).flat()) {
    files.push('model/wardrobe/next3/' + entry.file);
  }
  assert.deepEqual(publicFiles.filter(path => !path.endsWith('.js')).sort(), files.sort());
});

// Check literal imports, including lazy imports and cache-busting queries.
// The import map resolves both spellings of Three to /three.module.min.js.
function dependencies(roots) {
  const paths = new Set(roots);
  for (const path of paths) {
    assert.ok(isViewerAsset(path), path);
    const imports = /(?:^\s*(?:import|export)\s+[^;'"]*?\bfrom\s*|\bimport\s*\(\s*|^\s*import\s*)['"]([^'"]+)['"]/gm;
    for (const [, specifier] of read(path).matchAll(imports)) {
      if (specifier === 'three') continue;
      const name = specifier.split('?')[0];
      const dep = name.startsWith('three/addons/')
        ? name.replace('three/', 'vendor/') : posix.join(posix.dirname(path), name);
      if (dep !== 'vendor/three.module.min.js') paths.add(dep);
    }
  }
  return paths;
}

test('render imports are available without editor or scene files', () => {
  dependencies(['wardrobe.js', 'tissue.js', 'toon-r6.js', 'jointfix.js', 'wristfix-r3.js',
    'finger-rig.js', 'photo-scenes.js', 'agent-world.js', 'vendor/addons/OrbitControls.js']);
});

test('only playback modules are exposed', () => {
  const modules = dependencies(['view-stage.js', 'view-body.js', 'view-codec.js']);
  assert.deepEqual(publicFiles.filter(path => path.endsWith('.js')).sort(), [...modules].sort());
});
