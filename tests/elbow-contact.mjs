// node tests/elbow-contact.mjs [path/to/body-next3.glb]
// A checkout without Next 03 still checks the legacy rig and the version gate.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { browser, serve } from './harness.mjs';

const next = process.argv[2] || 'site/model/wardrobe/body-next3.glb';
const port = Number(process.env.PORT || 8988);
const origin = 'http://127.0.0.1:' + port;
const server = await serve('site', port);
let chrome;
try {
  chrome = await browser();
  const page = await chrome.newPage();
  await page.route(origin + '/', route => route.fulfill({
    contentType: 'text/html',
    body: '<link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/vendor/three.module.min.js"}}</script>'
  }));
  await page.goto(origin);
  const files = ['site/model/coach-v6j.glb'];
  if (process.argv[2] || existsSync(next)) files.push(next);
  for (const [index, file] of files.entries()) {
    const url = origin + '/fixture-' + index + '.glb';
    const body = readFileSync(file);
    await page.route(url, route => route.fulfill({ body, contentType: 'model/gltf-binary' }));
    const results = await page.evaluate(async url => {
      const { GLTFLoader } = await import('/vendor/addons/GLTFLoader.js');
      const { MeshoptDecoder } = await import('/vendor/addons/meshopt_decoder.module.js');
      const { installJointFix } = await import('/jointfix.js');
      const { installWristFix } = await import('/wristfix-r3.js');
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
      const bones = {}, skinned = [], renderer = { render() {} };
      gltf.scene.traverse(o => {
        if (o.isBone) bones[o.name] = o;
        if (o.isSkinnedMesh) skinned.push(o);
      });
      gltf.scene.updateMatrixWorld(true);
      // The GLB stores siblings. Rebuild the arm chains in bind space as Studio does.
      for (const side of ['left', 'right']) {
        const arm = bones[side + 'UpperArm'], fore = bones[side + 'Forearm'];
        arm.attach(fore);
        fore.attach(bones[side + 'Hand']);
        for (const prefix of ['ForearmTwist', 'WristBend']) {
          for (let k = 1; bones[side + prefix + k]; k++) fore.attach(bones[side + prefix + k]);
        }
      }
      gltf.scene.updateMatrixWorld(true);
      const wrist = installWristFix({ bones, renderer });
      const fix = installJointFix({ bones, renderer, skinned, json: gltf.parser.json });
      fix.update();
      return ['left', 'right'].map(side => {
        const key = side + 'ElbowContact';
        const mesh = skinned.find(m => key in (m.morphTargetDictionary || {}));
        if (!mesh) return null;
        const slot = mesh.morphTargetDictionary[key];
        const shape = mesh.geometry.morphAttributes.position[slot];
        const elbow = bones[side + 'Forearm'], hand = bones[side + 'Hand'];
        const sign = side === 'right' ? 1 : -1;
        const point = elbow.position.clone();
        let peak = -1, max = 0, count = 0;
        for (let i = 0; i < shape.count; i++) {
          const length = point.fromBufferAttribute(shape, i).length();
          if (!Number.isFinite(length)) throw Error('Invalid elbow displacement');
          if (length > 0) count++;
          if (length > max) { max = length; peak = i; }
        }
        if (peak < 0) throw Error('Empty corrective');
        function pose(deg) {
          elbow.rotation.set(0, sign * deg * Math.PI / 180, 0);
          const q = elbow.quaternion.clone();
          const before = hand.getWorldPosition(point.clone());
          wrist.update();
          fix.update();
          if (!elbow.quaternion.equals(q) || before.distanceTo(hand.getWorldPosition(point)) > 1e-7)
            throw Error('Joint transform changed');
          return mesh.morphTargetInfluences[slot];
        }
        const ramp = Array.from({ length: 151 }, (_, deg) => pose(deg));
        const replay = [pose(65), pose(0), pose(-60), pose(65)];
        gltf.scene.updateMatrixWorld(true);
        const raised = mesh.getVertexPosition(peak, point.clone());
        mesh.morphTargetInfluences[slot] = 0;
        const delta = raised.distanceTo(mesh.getVertexPosition(peak, point));
        pose(0);
        return { count, ramp, replay, delta };
      });
    }, url);
    if (!index) {
      assert.deepEqual(results, [null, null]);
      console.log('Legacy body unchanged (no elbow targets)');
      continue;
    }
    for (const r of results) {
      assert.ok(r && r.count > 100 && r.count < 4000);
      assert.ok(r.ramp[65] > .8 && r.ramp[125] === 0 && r.ramp[150] === 0);
      assert.ok(r.ramp.every((w, i) => w >= 0 && w <= 1 && (!i || Math.abs(w - r.ramp[i - 1]) < .1)));
      assert.deepEqual(r.replay, [r.ramp[65], 0, 0, r.ramp[65]]);
      assert.ok(r.delta > .002 && r.delta < .015);
      console.log({ vertices: r.count, load65: r.ramp[65], displacementMm: r.delta * 1000 });
    }
  }
  if (files.length === 1) console.log('Next 03 not present. Pass its GLB path for the bilateral sweep.');
} finally {
  await chrome?.close();
  server.close();
}
