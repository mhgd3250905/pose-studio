// node tests/wrist-contact.mjs [site]
import assert from 'node:assert/strict';
import { browser, serve, open } from './harness.mjs';

const port = Number(process.env.PORT || 8987);
const server = await serve(process.argv[2] || 'site', port);
const chrome = await browser();
try {
  const context = await chrome.newContext();
  // Chrome requests /favicon.ico outside Playwright routing on this static site.
  await context.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const icon = document.createElement('link');
    icon.rel = 'icon';
    icon.href = 'data:,';
    document.head.append(icon);
  }, { once: true }));
  const { p, errs } = await open(chrome,
    'http://127.0.0.1:' + port + '/?clean=1&body=v6j&anim=base-tpose&ssol=0', undefined, context);
  const results = await p.evaluate(() => {
    const { bones, mob: { THREE } } = window.__poseStudio;
    let root = bones.pelvis, mesh;
    while (root.parent) root = root.parent;
    root.traverse(m => {
      if (m.isSkinnedMesh && !m.userData.__outline && 'leftHandSupport' in (m.morphTargetDictionary || {})) mesh = m;
    });
    if (!mesh) throw Error('Missing hand mesh');
    const { geometry: g, skeleton: sk } = mesh;
    const pos = g.attributes.position;
    const v = new THREE.Vector3();
    return ['left', 'right'].map(side => {
      const joint = bones[side + 'Hand'];
      const ix = mesh.morphTargetDictionary[side + 'WristContact'];
      const shape = g.morphAttributes.position[ix];
      const support = mesh.morphTargetDictionary[side + 'HandSupport'];
      if (!shape || shape.count !== pos.count || !Number.isInteger(support)) throw Error('Missing targets for ' + side);
      const toHand = sk.boneInverses[sk.bones.indexOf(joint)].clone().multiply(mesh.bindMatrix);
      const linear = new THREE.Matrix3().setFromMatrix4(toHand);
      let max = 0, peak = -1, touched = 0, escaped = 0;
      for (let i = 0; i < pos.count; i++) {
        const d = v.fromBufferAttribute(shape, i).applyMatrix3(linear).length();
        if (!Number.isFinite(d)) throw Error('Invalid displacement at vertex ' + i);
        if (d === 0) continue;
        if (d > max) { max = d; peak = i; }
        touched++;
        v.fromBufferAttribute(pos, i).applyMatrix4(toHand);
        if (Math.abs(v.x) >= .028 || v.y <= 0) escaped++;
      }
      if (peak < 0) throw Error('Empty wrist corrective for ' + side);
      const axis = joint.position.clone().normalize();
      const swing = axis.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
      const dorsal = swing.clone().cross(axis);
      const before = joint.position.clone();
      mesh.morphTargetInfluences[support] = 1;
      function pose(angle, dir = swing) {
        joint.quaternion.setFromAxisAngle(dir, angle * Math.PI / 180);
        const q = joint.quaternion.clone();
        window.__wristFix.update();
        window.__jointFix.update();
        if (!joint.quaternion.equals(q) || !joint.position.equals(before)) throw Error('Wrist transform changed');
        if (mesh.morphTargetInfluences[support] !== 1) throw Error('Support preset changed');
        return mesh.morphTargetInfluences[ix];
      }
      const idle = [pose(0), pose(-85), pose(100, axis), pose(25), pose(25, dorsal)];
      const ramp = Array.from({ length: 91 }, (_, i) => pose(i));
      const replay = [pose(75), pose(0), pose(75), pose(0)];

      // Measure the actual skinned contour in forearm space, then invert the whole actor.
      function relief() {
        const load = pose(75);
        root.updateMatrixWorld(true);
        const inverse = joint.parent.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
        const point = () => mesh.getVertexPosition(peak, new THREE.Vector3()).applyMatrix4(inverse);
        const raised = point();
        mesh.morphTargetInfluences[ix] = 0;
        const diff = raised.sub(point());
        mesh.morphTargetInfluences[ix] = load;
        return diff;
      }
      const upright = relief(), initial = bones.pelvis.quaternion.clone();
      bones.pelvis.rotateZ(Math.PI);
      const drift = upright.distanceTo(relief());
      bones.pelvis.quaternion.copy(initial);
      const inward = upright.dot(dorsal.clone().applyAxisAngle(swing, 37.5 * Math.PI / 180));
      pose(0);
      mesh.morphTargetInfluences[support] = 0;
      return { side, max, touched, escaped, idle, ramp, replay, inward, drift };
    });
  });
  for (const { side, max, touched, escaped, idle, ramp, replay, inward, drift } of results) {
    assert.ok(max > .004 && max < .010, side + ' displacement ' + max);
    assert.equal(escaped, 0, side + ' palm, fingers or seam changed');
    assert.deepEqual(idle, [0, 0, 0, 0, 0]);
    assert.ok(ramp[75] > .6);
    assert.ok(ramp.every((w, i) => w >= 0 && w <= 1 && (!i || Math.abs(w - ramp[i-1]) < .08)));
    assert.deepEqual(replay, [ramp[75], 0, ramp[75], 0]);
    assert.ok(inward > .003, side + ' failed to fill the crease: ' + inward);
    assert.ok(drift < 1e-6, side + ' contour drift after rotation: ' + drift);
    console.log(side, { touched, maxMm: max * 1000, load75: ramp[75], inwardMm: inward * 1000, drift });
  }
  assert.deepEqual(errs, []);
} finally {
  await chrome.close();
  server.close();
}
