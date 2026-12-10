// Run with: node tests/crossbody.mjs site
import assert from 'node:assert/strict';
import { browser, serve } from './harness.mjs';

const port = Number(process.env.PORT || 8972);
const server = await serve(process.argv[2] || 'site', port);
const chromium = await browser();
try {
  const page = await chromium.newPage({ viewport: { width: 960, height: 670 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${port}/?clean=1&body=v6j&anim=base-tpose`);
  await page.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 120000 });

  const result = await page.evaluate(() => {
    const studio = window.__poseStudio;
    const { THREE, bones } = studio.mob;
    const root = bones.pelvis.parent;
    let shirt;
    root.traverse(mesh => {
      if (mesh.isSkinnedMesh && !mesh.userData.__outline && mesh.morphTargetDictionary?.leftCrossbody != null) shirt = mesh;
    });
    if (!shirt) throw new Error('Cross-body morph is missing from the shirt');
    const slots = ['leftCrossbody', 'rightCrossbody'].map(name => shirt.morphTargetDictionary[name]);
    const weights = () => slots.map(slot => shirt.morphTargetInfluences[slot]);
    const originalPose = studio.getState();
    const pose = (scapula, arm, side = 'left') => {
      const sign = side === 'left' ? -1 : 1;
      const rotation = degrees => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sign * degrees * Math.PI / 180).toArray();
      studio.setState({ ...originalPose, q: { ...originalPose.q, [side + 'Scapula']: rotation(scapula), [side + 'UpperArm']: rotation(arm) } });
      window.__jointFix.update();
      root.updateMatrixWorld(true);
      return weights();
    };

    const neutral = pose(0, 0);
    const point = new THREE.Vector3();
    const region = new Set();
    const pos = shirt.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      shirt.getVertexPosition(i, point).applyMatrix4(shirt.matrixWorld);
      if (point.x > 0.10 && point.x < 0.116 && point.y > 1.244 && point.y < 1.26 && point.z > 0.115 && point.z < 0.134) region.add(i);
    }

    const index = shirt.geometry.index.array;
    const edges = new Map();
    const triangles = [];
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = index.subarray(i, i + 3);
      if (!region.has(a) || !region.has(b) || !region.has(c)) continue;
      const triangle = triangles.push([a, b, c]) - 1;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const key = Math.min(u, v) * pos.count + Math.max(u, v);
        if (!edges.has(key)) edges.set(key, []);
        edges.get(key).push(triangle);
      }
    }
    const normals = () => triangles.map(([a, b, c]) => {
      const vertex = id => shirt.getVertexPosition(id, new THREE.Vector3());
      const start = vertex(a);
      return vertex(b).sub(start).cross(vertex(c).sub(start)).normalize();
    });
    const restNormals = normals();
    const smoothEdges = [...edges.values()].filter(pair => pair.length === 2 && restNormals[pair[0]].dot(restNormals[pair[1]]) > 0.7);
    const folds = () => {
      const current = normals();
      return smoothEdges.filter(([i, j]) => current[i].dot(current[j]) < 0).length;
    };

    const scapulaOnly = pose(25, 0);
    const armOnly = pose(0, 100);
    const left = pose(25, 100);
    const after = folds();
    shirt.morphTargetInfluences[slots[0]] = 0;
    const before = folds();
    pose(0, 0);
    const right = pose(25, 100, 'right');
    return { neutral, scapulaOnly, armOnly, left, right, before, after };
  });

  assert.deepEqual(errors, []);
  for (const inactive of [result.neutral, result.scapulaOnly, result.armOnly]) assert.deepEqual(inactive, [0, 0]);
  assert.ok(result.left[0] > 0.9 && result.left[1] === 0, 'Left reach should only activate the left chest correction');
  assert.ok(result.right[0] === 0 && result.right[1] > 0.9, 'Right reach should only activate the right chest correction');
  assert.ok(result.before > 0 && result.after === 0, `Target shoulder crease: ${result.before} → ${result.after}`);
  console.log('PASS cross-body correction', result);
} finally {
  await chromium.close();
  server.close();
}
