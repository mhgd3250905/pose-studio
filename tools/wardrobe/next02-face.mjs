// Capture the comic face in head-local coordinates before building the rig.
// POSE_BODY=next3 selects Next 03. The default remains Next 02.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { browser, serve } from '../../tests/harness.mjs';

const id = process.env.POSE_BODY || 'next2';
assert.ok(['next2','next3'].includes(id), 'POSE_BODY must be next2 or next3');
const version = Number(id.at(-1));
const path = process.argv[2] || `out/next0${version}-blender/face.json`;
const file = `body-${id}.glb`;
const model = readFileSync('site/model/wardrobe/'+file);
const gltf = JSON.parse(model.subarray(20, 20 + model.readUInt32LE(12)).toString('utf8'));
assert.equal(gltf.extras.nextBody.version, version);
const baked = !!gltf.extras.nextBody.faceSurface;
const headSize = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION].count;
const srv = await serve('site', 0);
let b;
try {
  b = await browser();
  const page = await b.newPage({ viewport: { width: 560, height: 480 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + srv.address().port + '/?body='+id+'&clean=1&anim=base-tpose&tissue=0');
  await page.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 120000 });
  const source = await page.evaluate(async ({headSize,file,version,baked}) => {
    const { FACE_PRESETS } = await import('/face-expr.js');
    const { HAIR_STYLES } = await import('/hair-catalog.js');
    const studio = window.__poseStudio, { bones, THREE } = studio.mob;
    if (studio.wardrobe?.catalog?.body !== file || studio.tissue?.version !== version) throw new Error('Wrong model');
    const root = bones.head.getObjectByName('comic-face'), panels = [];
    root.updateWorldMatrix(true, true);
    const worldToHead = root.matrixWorld.clone().invert();
    const v = new THREE.Vector3();
    for (const group of root.children) {
      const parts = [];
      group.traverse(o => {
        if (!o.isMesh || o.userData.__outline) return;
        const local = worldToHead.clone().multiply(o.matrixWorld);
        const g = o.geometry, p = g.attributes.position;
        const xyz = Array.from({length: p.count}, (_, i) => v.fromBufferAttribute(p, i).applyMatrix4(local).toArray());
        const indices = g.index ? Array.from(g.index.array) : Array.from(xyz.keys());
        parts.push({ rgb: o.material.color.toArray(), xyz, indices });
      });
      if (parts.length) panels.push({ name: group.name, parts });
    }
    // The sculpt is already the Blender basis. Only legacy bodies need a
    // shape key for the browser's nose and philtrum smoothing.
    if (baked) {
      if (!window.__toonInfo.faceFix?.surface) throw Error('Unexpected legacy face correction');
      return {presets: FACE_PRESETS, hairstyles: HAIR_STYLES, panels, facePatch: []};
    }
    let body;
    bones.pelvis.parent.traverse(o => {
      if (o.isSkinnedMesh && !o.userData.__outline && !o.userData.wardrobe &&
          o.geometry.attributes.position.count === headSize) body = o;
    });
    const headInv = body.skeleton.boneInverses[body.skeleton.bones.indexOf(bones.head)];
    const bind = headInv.clone().multiply(body.bindMatrix);
    const pos = body.geometry.attributes.position;
    const facePatch = [];
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(bind);
      if (Math.abs(v.x) < .05 && v.y > -.055 && v.y < .065 && v.z > .055) {
        facePatch.push([i, ...v.toArray()]);
      }
    }
    return { presets: FACE_PRESETS, hairstyles: HAIR_STYLES, panels, facePatch };
  }, {headSize,file,version,baked});
  assert.deepEqual(errors, []);
  assert.equal(source.presets.length, 12);
  assert.ok(source.panels.length >= 26 && (baked ? !source.facePatch.length : source.facePatch.length > 0));
  source.bodySHA256 = createHash('sha256').update(model).digest('hex');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(source));
  console.log(path, source.panels.length, 'face parts,', source.presets.length, 'presets,', source.facePatch.length, 'face vertices');
} finally {
  await b?.close();
  srv.close();
}
