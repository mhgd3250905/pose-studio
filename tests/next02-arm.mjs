// node tests/next02-arm.mjs site
// Compare the actual posed Next 02 skin with and without tissue response.
import assert from 'node:assert/strict';
import { browser, serve } from './harness.mjs';

const server = await serve(process.argv[2] || 'site', 0);
const chromium = await browser();
try {
  const p = await chromium.newPage({ viewport: { width: 1024, height: 750 } });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto('http://127.0.0.1:' + server.address().port + '/?body=next2&clean=1&inspect=1&anim=base-tpose',
    { timeout: 120000 });
  await p.waitForFunction(() => window.__poseStudio?.ready, null, {timeout:120000});
  const result = await p.evaluate(async () => {
    const S = window.__poseStudio, bones = S.bones, T = S.mob.THREE;
    const root = bones.pelvis.parent;
    const skinned = [];
    function refresh() {
      skinned.length = 0;
      root.traverse(m => {
        if (m.isSkinnedMesh && !m.userData.__outline && !m.parent.isSkinnedMesh) skinned.push(m);
      });
    }
    refresh();
    if (!await S.inspectBody(true)) throw new Error('Cannot inspect the Next 02 skin');
    const rig = () => JSON.stringify([S.getState().q,skinned[0].skeleton.bones.map(b => b.matrixWorld.elements)]);
    const state = async angles => {
      await S.agent.applySpec({base:'base-tpose', pose:angles});
      window.__wristFix.update();
      window.__jointFix.update();
      root.updateMatrixWorld(true);
      return rig();
    };
    await state({});
    const solver = S.tissue;
    if (solver?.version !== 2) throw new Error('Next 02 solver missing');
    const vec = () => new T.Vector3();
    // Fixed triangle membership in the rest pose. Exclude the shared axilla
    // and elbow fold to compare non-adjacent patches on the actual skin.
    const samples = [], surfaces = { left: [], right: [], upper: [], lower: [], chest: [] };
    const body = skinned.filter(m => !m.userData.wardrobe);
    const wrist = [], rim = [];
    for (const mesh of body.slice(0, 2)) {
      const g = mesh.geometry, ix = g.index.array, base = samples.length;
      const ids = { left: [], right: [], upper: [], lower: [], chest: [] };
      for (let i = 0; i < g.attributes.position.count; i++) {
        const p = mesh.getVertexPosition(i, vec()).applyMatrix4(mesh.matrixWorld);
        const x = Math.abs(p.x), arm = x > .2 && x < .66 && p.y > 1.175;
        if (arm && x >= .635) wrist.push([skinned.indexOf(mesh),3*i]);
        ids.left[i] = arm && p.x > 0;
        ids.right[i] = arm && p.x < 0;
        ids.upper[i] = ids.left[i] && x < .39;
        ids.lower[i] = ids.left[i] && x > .5;
        ids.chest[i] = x < .145 && p.y > 1.03 && p.y < 1.40;
        samples.push({mesh, i, p});
      }
      for (let i = 0; i < ix.length; i += 3) {
        const a = ix[i], b = ix[i+1], c = ix[i+2];
        for (const name in ids) if (ids[name][a] && ids[name][b] && ids[name][c]) {
          surfaces[name].push([samples[base+a], samples[base+b], samples[base+c]]);
        }
      }
    }
    // The inherited hand has 33 rim vertices on each side. Match positions,
    // not ordering: the back of the wrist contains a longitudinal step.
    const hand = body[2], palm = [], q = vec(), r = vec();
    for (let i=0;i<hand.geometry.attributes.position.count;i++) {
      const p = hand.getVertexPosition(i,vec()).applyMatrix4(hand.matrixWorld);
      if (Math.abs(p.x) < .645) palm.push({i,p});
    }
    for (const [m,k] of wrist) {
      const p = skinned[m].getVertexPosition(k/3,q).applyMatrix4(skinned[m].matrixWorld);
      const match = palm.find(v=>p.distanceToSquared(v.p) < 1e-10);
      if (match) rim.push([skinned[m],k/3,match.i]);
    }
    if (rim.length !== 66 || Object.values(surfaces).some(a=>!a.length)) throw new Error('Missing wrist seam or skin patch');
    const seamGapMm = () => Math.max(...rim.map(([mesh,i,j]) =>
      mesh.getVertexPosition(i,q).applyMatrix4(mesh.matrixWorld)
        .distanceTo(hand.getVertexPosition(j,r).applyMatrix4(hand.matrixWorld))*1000));
    function crossings(A, B) {
      const lo = vec(), hi = vec(), n = vec(), tmp = vec(), m = vec(), axis = vec();
      const bins = new Map();
      function cut(t, d) {
        const out = [];
        for (let i = 0; i < 3; i++) {
          const j = (i+1)%3;
          if (d[i] === 0) out.push(axis.dot(t[i].p));
          else if (d[i]*d[j] < 0) out.push(axis.dot(tmp.copy(t[i].p).lerp(t[j].p, d[i]/(d[i]-d[j]))));
        }
        return out.sort((a,b) => a-b);
      }
      const plane = (t, q) => q.subVectors(t[1].p,t[0].p).cross(tmp.subVectors(t[2].p,t[0].p)).normalize();
      const span = d => Math.min(...d) < -1e-6 && Math.max(...d) > 1e-6;
      function length(t, v) {
        plane(t,n);
        const a = v.map(({p}) => n.dot(p) - n.dot(t[0].p));
        if (!span(a)) return 0;
        plane(v,m);
        const b = t.map(({p}) => m.dot(p) - m.dot(v[0].p));
        if (!span(b)) return 0;
        axis.crossVectors(n, m).normalize();
        const u = cut(v,a), w = cut(t,b);
        return Math.min(u[1],w[1])-Math.max(u[0],w[0]);
      }
      let pairs = 0, mm = 0;
      for (const side of [A, B]) {
        for (const t of side) {
          for (const v of t) if (!v.done) {
            v.mesh.getVertexPosition(v.i,v.p).applyMatrix4(v.mesh.matrixWorld).multiplyScalar(1000);
            v.done = true;
          }
          lo.copy(t[0].p).min(t[1].p).min(t[2].p).divideScalar(8).floor();
          hi.copy(t[0].p).max(t[1].p).max(t[2].p).divideScalar(8).floor();
          const seen = new Set();
          for (let x=lo.x;x<=hi.x;x++) for (let y=lo.y;y<=hi.y;y++) for (let z=lo.z;z<=hi.z;z++) {
            const key = (x*2048+y)*2048+z;
            let bin = bins.get(key);
            if (side === A) {
              if (!bin) bins.set(key, bin = []);
              bin.push(t);
            } else if (bin) for (const v of bin) {
              if (seen.has(v)) continue;
              seen.add(v);
              const d = length(t,v);
              if (d > .00001) { pairs++; mm += d; }
            }
          }
        }
      }
      for (const v of samples) v.done = false;
      return { pairs, mm: +mm.toFixed(2) };
    }
    const compare = {
      bend: [surfaces.upper, surfaces.lower], cross: [surfaces.left, surfaces.right],
      hug: [surfaces.left.concat(surfaces.right), surfaces.chest],
      hugCross: [surfaces.left,surfaces.right]
    };
    const positions = () => skinned.map(m => m.geometry.attributes.position.array.slice());
    const delta = base => skinned.map((m,i) => {
      const a = m.geometry.attributes.position.array;
      let peak = 0;
      for (let k = 0; k < base[i].length; k+=3) peak = Math.max(peak,
        (a[k]-base[i][k])**2+(a[k+1]-base[i][k+1])**2+(a[k+2]-base[i][k+2])**2);
      return Math.sqrt(peak);
    });
    const snapshots = {};
    async function sample(name, angles) {
      solver.setEnabled(false);
      const q = await state(angles);
      const before = positions(), off = compare[name] && crossings(...compare[name]);
      solver.setEnabled(true);
      const report = window.__poseStudio.tissue.report.arms, first = positions(), peak = delta(before);
      const pinned = wrist.every(([m,i]) => [i,i+1,i+2].every(k=>first[m][k] === before[m][k]))
        && peak[skinned.indexOf(body[2])] === 0;
      const seam = seamGapMm(), on = compare[name] && crossings(...compare[name]);
      if (compare[name] === compare.hug && crossings(...compare.hugCross).pairs) {
        throw new Error('Arm-to-arm constraint lost in ' + name);
      }
      for (let i = 0; i < 12; i++) window.__jointFix.update();
      root.updateMatrixWorld(true);
      const drift = delta(first);
      const unchanged = q === rig();
      solver.setEnabled(false);
      const reset = delta(before);
      solver.setEnabled(true);
      const repeat = delta(first);
      snapshots[name] = { report, peak, drift, unchanged, pinned, seam, reset, repeat, off, on };
    }
    const bend = { leftForearm:[0,-150,0], rightForearm:[0,150,0] };
    const hug = { leftUpperArm:[0,-113,-11],rightUpperArm:[0,113,11],leftScapula:[0,-23,0],
      rightScapula:[0,23,0],leftForearm:[0,-32,0],rightForearm:[0,32,0],
      spineLower:[5,0,0],spineUpper:[9,0,0],torso:[10,0,0] };
    const close = { leftUpperArm:[0,-83,3.25],rightUpperArm:[0,83,3.25],
      leftForearm:[0,-97,0],rightForearm:[0,97,0] };
    await sample('rest', {});
    await sample('bend', bend);
    await sample('near', close);
    await sample('cross', { leftUpperArm:[0,-100,3.25],rightUpperArm:[0,100,3.25],
      leftForearm:[0,-80,0], rightForearm:[0,80,0] });
    await sample('hug', hug);
    await sample('hugCross', hug);
    for (let angle=114;angle<=120;angle++) {
      const name='hug'+angle;
      compare[name]=compare.hug;
      await sample(name,{...hug,leftUpperArm:[0,-angle,-11],rightUpperArm:[0,angle,11]});
    }
    await S.wardrobe.setGarment('top', 'box-tee');
    if (!await S.inspectBody(false)) throw new Error('Cannot restore outfit');
    refresh();
    await sample('shirt', hug);
    await sample('shirtBend', bend);
    await sample('shirtRest', {});
    return snapshots;
  });
  assert.deepEqual(errors, []);
  for (const [key,s] of Object.entries(result)) {
    console.log(key, s.off, s.on, s.peak.map(v=>+v.toFixed(4)));
    assert.ok(s.unchanged, 'Bone change in ' + key);
    assert.ok(s.pinned, 'Wrist or hand moved in ' + key);
    assert.ok(s.seam < .01, key + ' wrist seam gap mm ' + s.seam);
    for (const k of ['drift','reset','repeat']) assert.ok(s[k].every(x => x === 0), k + ' in ' + key);
    const limit = key.startsWith('hug') || key==='shirt' ? .07401 : .05401;
    assert.ok(s.peak.every(v => Number.isFinite(v) && v < limit), key + ' displacement');
    if (s.off) {
      assert.ok(s.off.pairs > 0, 'Missing baseline intersection for ' + key);
      assert.equal(s.on.pairs, 0, 'Contact remains in ' + key);
    }
    if (key.toLowerCase().includes('rest')) assert.ok(s.peak.every(v => v === 0), key);
  }
  assert.ok(result.bend.report.elbow > 0);
  assert.ok(result.cross.report.cross > 0);
  assert.ok(result.hug.report.chest > 0 && result.shirt.peak.slice(3).some(v => v > 0));
  assert.ok(result.hug115.report.chestReliefMm > result.hug.report.chestReliefMm);
  assert.ok(result.hug118.report.chestReliefMm > result.hug115.report.chestReliefMm);
  assert.ok(result.bend.report.maxExpansionMm > 0 && result.bend.report.activeVertices > 0);
  assert.ok(result.shirtBend.peak.slice(3).some(v => v > 0));
} finally {
  await chromium.close();
  server.close();
}
