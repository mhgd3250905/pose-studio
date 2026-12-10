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
    const deepSlots = ['leftDeepCrossbody', 'rightDeepCrossbody'].map(name => shirt.morphTargetDictionary[name]);
    if (deepSlots.some(slot => slot == null)) throw new Error('Deep cross-body morphs are missing from the shirt');
    const weights = () => slots.map(slot => shirt.morphTargetInfluences[slot]);
    const originalPose = studio.getState();
    const applyPose = q => {
      studio.setState({ ...originalPose, q: { ...originalPose.q, ...q } });
      window.__jointFix.update();
      root.updateMatrixWorld(true);
    };
    const pose = (scapula, arm, side = 'left') => {
      const sign = side === 'left' ? -1 : 1;
      const rotation = degrees => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sign * degrees * Math.PI / 180).toArray();
      applyPose({ [side + 'Scapula']: rotation(scapula), [side + 'UpperArm']: rotation(arm) });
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
    applyPose({});
    const neutralVertices = Array.from({ length: pos.count }, (_, i) => shirt.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(shirt.matrixWorld));
    const chestFaces = [];
    const area = (a, b, c) => b.clone().sub(a).cross(c.clone().sub(a)).length();
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = index.subarray(i, i + 3);
      const [A, B, C] = [neutralVertices[a], neutralVertices[b], neutralVertices[c]];
      const center = A.clone().add(B).add(C).multiplyScalar(1 / 3);
      if (Math.abs(center.x) < .13 || Math.abs(center.x) > .26 || center.y < 1.20 || center.y > 1.43 || center.z < .01 || center.z > .16) continue;
      const bindArea = area(A, B, C);
      if (bindArea > 2e-8) chestFaces.push([a, b, c, bindArea]);
    }
    const q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180)).toArray();
    const hug = { leftScapula: q(0, -25, 0), rightScapula: q(0, 25, 0), leftUpperArm: q(0, -130, 0),
      rightUpperArm: q(0, 130, 0), leftForearm: q(0, -20, 0), rightForearm: q(0, 20, 0) };
    applyPose(hug);
    const withoutArch = deepSlots.map(slot => shirt.morphTargetInfluences[slot]);
    applyPose({ ...hug, spineLower: q(5, 0, 0), spineUpper: q(9, 0, 0), torso: q(10, 0, 0) });
    const deep = deepSlots.map(slot => shirt.morphTargetInfluences[slot]);
    const sample = i => shirt.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(shirt.matrixWorld);
    const countCompressed = () => chestFaces.filter(([a, b, c, bind]) => area(sample(a), sample(b), sample(c)) < .25 * bind).length;
    const deepAfter = countCompressed();
    for (const slot of deepSlots) shirt.morphTargetInfluences[slot] = 0;
    const deepBefore = countCompressed();
    return { neutral, scapulaOnly, armOnly, left, right, before, after, withoutArch, deep, deepBefore, deepAfter };
  });

  assert.deepEqual(errors, []);
  for (const inactive of [result.neutral, result.scapulaOnly, result.armOnly]) assert.deepEqual(inactive, [0, 0]);
  assert.ok(result.left[0] > 0.9 && result.left[1] === 0, 'Left reach should only activate the left chest correction');
  assert.ok(result.right[0] === 0 && result.right[1] > 0.9, 'Right reach should only activate the right chest correction');
  assert.ok(result.before > 0 && result.after === 0, `Target shoulder crease: ${result.before} → ${result.after}`);
  assert.deepEqual(result.withoutArch, [0, 0], 'Deep shapes should stay inactive without chest flexion');
  assert.ok(result.deep.every(weight => weight > 0.9), 'Both deep shapes should activate at the Blender anchor');
  assert.ok(result.deepBefore > 200 && result.deepAfter < result.deepBefore / 4, `Deep front-armpit triangles: ${result.deepBefore} → ${result.deepAfter}`);
  console.log('PASS cross-body correction', result);
} finally {
  await chromium.close();
  server.close();
}
