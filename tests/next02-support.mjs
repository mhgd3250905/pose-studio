// node tests/next02-support.mjs [site]
// Load individual pads by 2 mm while holding all four support anchors fixed.
import assert from 'node:assert/strict';
import { browser, serve } from './harness.mjs';

async function exercise() {
  const s = window.__poseStudio, { THREE, bones, JOINTS } = s.mob, root = bones.pelvis.parent;
  if (s.tissue?.version !== 2 || s.wardrobeError) throw new Error('Expected Next 02');
  const vec = () => new THREE.Vector3();
  function meshes() {
    const m = [];
    root.traverse(o => {
      if (o.isSkinnedMesh && o.visible && !o.userData.__outline && !o.parent.isSkinnedMesh) m.push(o);
    });
    return m;
  }
  function sync() {
    window.__jointFix.update();
    root.updateMatrixWorld(true);
    for (const m of meshes()) m.skeleton.update();
  }
  const point = (m, i) => m.getVertexPosition(i, vec()).applyMatrix4(m.matrixWorld);
  s.tissue.setEnabled(false);
  await s.agent.applySpec({ base:'base-tpose' });
  sync();
  const [, legs, palms] = meshes().filter(m => !m.userData.wardrobe);
  const ids = (mesh, filter) => {
    const result = [];
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) if (filter(point(mesh, i))) result.push(i);
    return [mesh, result];
  };
  const feet = [ids(legs, p => p.y < .145)], hands = [ids(palms, () => true)];
  const sample = parts => parts.flatMap(([m, set]) => set.map(i => point(m, i)));
  const low = list => list.reduce((y, p) => Math.min(y, p.y), Infinity);
  const joints = () => JOINTS.flatMap(j => bones[j.id].matrixWorld.toArray());
  const diff = (a,b) => a.reduce((max, p, i) => Math.max(max, p.distanceTo(b[i])*1000), 0);
  const footRest = sample(feet), handRest = sample(hands);
  function fingerMin(list) {
    // Independent rest-space probes on the five distal pads of each hand.
    const height = Array(10).fill(Infinity);
    for (let i=0; i<list.length; i++) {
      const {x,z} = handRest[i], d = Math.abs(x);
      const f = d>.751 && z>.037 ? 0 : d>.800 && z>.009 ? 1
        : d>.811 && z>-.022 && z<0 ? 2 : d>.800 && z<-.024 ? 3
        : d>.774 && z<-.046 ? 4 : -1;
      if (f >= 0) {
        const j = x>0 ? f : f+5;
        height[j] = Math.min(height[j],list[i].y*1000);
      }
    }
    return height;
  }
  function handFaces(before, after) {
    const ix = palms.geometry.index.array;
    const normal = (a,b,c) => b.clone().sub(a).cross(c.clone().sub(a));
    let folded = 0, thin = 0, total = 0;
    for (let i=0; i<ix.length; i+=3) {
      const a = ix[i], b = ix[i+1], c = ix[i+2];
      const n = normal(before[a],before[b],before[c]), m = normal(after[a],after[b],after[c]);
      if (n.lengthSq() < 1e-20) continue;
      total++;
      if (n.dot(m) < 0) folded++;
      if (m.lengthSq() < .0625*n.lengthSq()) thin++;
    }
    return { total, folded, thin };
  }
  const cases = [];
  async function check(name, parts) {
    s.tissue.setEnabled(false);
    sync();
    const base = bones.pelvis.position.y;
    bones.pelvis.position.y -= low(sample(parts)) + .002;
    sync();
    const before = sample(parts), rig = joints();
    s.support.setEnabled(true);
    const anchors = s.support.saved().anchors;
    s.tissue.setEnabled(true);
    sync();
    const after = sample(parts), stats = s.tissue.report.support;
    const residual = s.support.residuals().reduce((r, a) => Math.max(r, a.metres), 0);
    const drift = joints().reduce((r, x, i) => Math.max(r, Math.abs(rig[i] - x)), 0);
    sync();
    const cached = diff(after, sample(parts));
    s.tissue.setEnabled(false);
    sync();
    const reset = diff(before, sample(parts));
    s.support.setEnabled(false);
    bones.pelvis.position.y = base + .3;
    sync();
    const airborne = sample(parts);
    s.tissue.setEnabled(true);
    sync();
    const clear = diff(airborne, sample(parts));
    s.tissue.setEnabled(false);
    bones.pelvis.position.y = base;
    sync();
    const detail = {};
    if (name === 'support') {
      detail.beforeTips = fingerMin(before);
      detail.afterTips = fingerMin(after);
      detail.faces = handFaces(before,after);
    }
    if (name === 'leftToe') {
      detail.heelMm = low(after.filter((_,i) => footRest[i].x>0 && footRest[i].z<-.034))*1000;
      detail.beneathToesMm = low(after.filter((_,i) => footRest[i].x>0 && footRest[i].z>.122))*1000;
      detail.freeDrift = diff(before.filter((_,i)=>footRest[i].x<0), after.filter((_,i)=>footRest[i].x<0));
    }
    cases.push({ name, ...detail, anchors: anchors.map(a => a.id), residual, drift, cached, reset, clear,
      beforeMm: low(before)*1000, afterMm: low(after)*1000, displacementMm: diff(before, after),
      spreadMm: Math.max(...after.map((v,i) => Math.hypot(v.x-before[i].x,v.z-before[i].z)*1000)),
      active: stats.activeVertices, padMm: stats.maxCompressionMm, fingerFlexMm: stats.maxFingerFlexMm });
  }
  await check('foot', feet);
  const tilt = deg => new THREE.Quaternion().setFromAxisAngle(vec().set(1,0,0), deg*Math.PI/180).toArray();
  const state = s.getState();
  s.setState({ ...state, q:{ ...state.q, leftFoot:tilt(55), leftToe:tilt(-55) } });
  sync();
  await check('leftToe', feet);
  s.setState({ ...state, q:{ ...state.q, leftFoot:tilt(55), rightFoot:tilt(55), leftToe:tilt(-55), rightToe:tilt(-55) } });
  sync();
  await check('toe', feet);
  await s.wardrobe.setGarment('footwear', 'low-sneakers');
  sync();
  const shoes = meshes().filter(m => m.userData.wardrobe?.slot === 'footwear').map(m => ids(m, () => true));
  if (shoes.length !== 3) throw new Error('Missing low sneakers');
  await check('sneaker', shoes);
  s.tissue.setEnabled(true);
  s.groundNow(true);
  sync();
  const grounded = sample(shoes);
  const heelLift = bones.leftFoot.getWorldPosition(vec()).y - low(grounded);
  await s.wardrobe.setGarment('footwear', 'none');
  sync();
  const removed = Object.keys(s.tissue.report.support.surfaces).filter(k => k.endsWith('Shoe'));
  await s.agent.applySpec({base:'bboy-handstand',hands:{left:'open',right:'open'}});
  await check('palm', hands);
  await s.agent.applySpec({base:'bboy-handstand',hands:{left:'support',right:'support'}});
  await check('support', hands);
  return { cases, removed, heelLift, shoeGroundMm:low(grounded)*1000 };
}
const server = await serve(process.argv[2] || 'site', 0);
let b;
try {
  b = await browser();
  const p = await b.newPage({ viewport:{width:840, height:640} });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto('http://127.0.0.1:' + server.address().port + '/?clean=1&anim=base-tpose&body=next2');
  await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout:120000 });
  const result = await p.evaluate(exercise);
  console.log(JSON.stringify(result));
  assert.deepEqual(errors, []);
  for (const r of result.cases) {
    assert.deepEqual(r.anchors, ['leftHand','rightHand','leftToe','rightToe']);
    assert.ok(r.drift < 1e-7 && r.residual < 1e-7, r.name + ' moved support bones');
    assert.ok(r.cached < .0002 && r.reset < .0002 && r.clear < .0002, r.name + ' rest or airborne drift');
    assert.ok(r.active && Math.abs(r.beforeMm + 2) < .001 && Math.abs(r.afterMm) < .05, r.name + ' did not reach floor');
    assert.ok(r.spreadMm > .03 && r.padMm < 6, r.name + ' unexpected pad response');
    if (r.name === 'support') {
      assert.ok(r.beforeTips.some(h=>h>5) && r.afterTips.every(h=>Math.abs(h)<.3), 'Expected all ten fingers to touch');
      assert.ok(r.fingerFlexMm < 20 && r.displacementMm < 20, 'Excess finger flex');
      assert.ok(r.faces.total > 25000 && !r.faces.folded && !r.faces.thin, 'Support hand collapsed');
    } else {
      assert.ok(r.displacementMm < 6 && r.fingerFlexMm === 0, r.name + ' unexpected finger motion');
    }
    if (r.name === 'leftToe') {
      assert.ok(r.heelMm > 80 && Math.abs(r.beneathToesMm)<.25 && r.freeDrift < .0002, 'Asymmetric forefoot contact failed');
    }
  }
  assert.ok(Math.abs(result.shoeGroundMm)<.5 && result.heelLift>.08, 'Forefoot support failed');
  assert.deepEqual(result.removed, []);
  console.log('PASS Next 02 soft foot, forefoot, sneakers, handstand and four stationary anchors');
} finally {
  await b?.close();
  server.close();
}
