// node tests/next02-contact.mjs [site] [report.json] [next|next2]
// Compare the same skin triangles in the browser, including joints and morphs.
// The optional last argument runs a single build as a diagnostic.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { browser, serve } from './harness.mjs';

async function scan(model) {
  const studio = window.__poseStudio, { THREE, bones, JOINTS } = studio.mob;
  if (studio.wardrobeError || !studio.wardrobe || (studio.tissue?.version === 2) !== (model === 'next2')) {
    throw new Error('Unexpected model or solve path: ' + model);
  }
  const root = bones.pelvis.parent, skin = [];
  root.traverse(m => {
    if (m.isSkinnedMesh && !m.userData.wardrobe && !m.userData.__outline && !m.parent.isSkinnedMesh) skin.push(m);
  });
  const mesh = skin[1], g = mesh.geometry, ix = g.index.array;
  if (g.drawRange.count < ix.length) throw new Error('Skin still masked');
  const vec = () => new THREE.Vector3();
  const vertex = i => mesh.getVertexPosition(i, vec()).applyMatrix4(mesh.matrixWorld).multiplyScalar(1000);
  const frames = [];
  async function pose(side, flex, twist) {
    const shin = side + 'Shin', thigh = side + 'Thigh', y = side === 'left' ? twist : -twist;
    const state = await studio.agent.applySpec({ base: 'base-tpose',
      pose: { [thigh]: [-flex / 2, 0, 0], [shin]: [flex, y, 0] } });
    if (state.rom.overCount || state.joints[shin][0] !== flex || state.joints[shin][1] !== y ||
        state.joints[thigh][0] !== -flex / 2) throw new Error('Pose clamped: ' + side + '/' + flex + '/' + twist);
    window.__jointFix.update();
    root.updateMatrixWorld(true);
    mesh.skeleton.update();
    frames.push(JOINTS.flatMap(({ id }) => bones[id].matrixWorld.toArray()));
  }

  // A strict plane cut excludes resting or coplanar contact. For each triangle
  // find the interval cut by the other plane along their line of intersection.
  // A positive overlap of these intervals is a crossing, in millimetres.
  const n = vec(), m = vec(), tmp = vec(), line = vec();
  function cut(t, a, b, c) {
    const d = [a, b, c], range = [];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      if (d[i] === 0) range.push(line.dot(t[i]));
      else if (d[i] * d[j] < 0) {
        const u = d[i] / (d[i] - d[j]);
        range.push((1 - u) * line.dot(t[i]) + u * line.dot(t[j]));
      }
    }
    return range.sort((a, b) => a - b);
  }
  function crossing(t, v) {
    const eps = 1e-6;
    n.subVectors(t[1], t[0]).cross(tmp.subVectors(t[2], t[0])).normalize();
    const nd = n.dot(t[0]), a = n.dot(v[0]) - nd, b = n.dot(v[1]) - nd, c = n.dot(v[2]) - nd;
    if (Math.min(a,b,c) >= -eps || Math.max(a,b,c) <= eps) return 0;
    m.subVectors(v[1], v[0]).cross(tmp.subVectors(v[2], v[0])).normalize();
    const md = m.dot(v[0]), x = m.dot(t[0]) - md, y = m.dot(t[1]) - md, z = m.dot(t[2]) - md;
    if (Math.min(x,y,z) >= -eps || Math.max(x,y,z) <= eps) return 0;
    line.crossVectors(n, m).normalize();
    const u = cut(v, a,b,c), w = cut(t, x,y,z);
    return Math.max(0, Math.min(u[1], w[1]) - Math.max(u[0], w[0]));
  }

  // Spatial hash only culls disjoint pairs. Each remaining triangle is
  // checked at its actual posed location, independent of the tissue solver.
  function inspect(surfaces, points, rest) {
    const cells = new Map(), lo = vec(), hi = vec(), samples = new Set();
    let pairs = 0, length = 0, outer = 0, maxHeight = 0;
    const tags = new Map(), distribution = {};
    for (const [region, faces] of surfaces.entries()) {
      for (const ids of faces) {
        const t = ids.map(i => points.get(i));
        lo.copy(t[0]).min(t[1]).min(t[2]).divideScalar(8).floor();
        hi.copy(t[0]).max(t[1]).max(t[2]).divideScalar(8).floor();
        const seen = new Set();
        for (let x = lo.x; x <= hi.x; x++) for (let y = lo.y; y <= hi.y; y++) for (let z = lo.z; z <= hi.z; z++) {
          const key = (x * 2048 + y) * 2048 + z;
          let bin = cells.get(key);
          if (!region) {
            if (!bin) cells.set(key, bin = []);
            bin.push(t);
            tags.set(t, ids);
          } else if (bin) for (const other of bin) {
            if (seen.has(other)) continue;
            seen.add(other);
            const size = crossing(t, other);
            if (!(size > .00001)) continue;
            pairs++;
            length += size;
            const thigh = tags.get(other).map(i => rest.get(i)), calf = ids.map(i => rest.get(i));
            const height = Math.max(...[...thigh, ...calf].map(p => Math.abs(p.y)));
            const band = 50 * Math.floor(height / 50);
            const location = distribution[band] ??= { pairs: 0, thigh: {}, calf: {} };
            location.pairs++;
            for (const [part, points] of [['thigh', thigh], ['calf', calf]]) for (const p of points) {
              for (const axis of ['x', 'y', 'z']) {
                const value = Math.round(p[axis]), limits = location[part][axis] ??= [value, value];
                limits[0] = Math.min(limits[0], value);
                limits[1] = Math.max(limits[1], value);
              }
            }
            maxHeight = Math.max(maxHeight, height);
            if (height > 70) outer++;
            samples.add(t);
            samples.add(other);
          }
        }
      }
    }
    return { pairs, hitFaces: samples.size, curveMm: +length.toFixed(3), beyond70mm: outer,
      furthestRestMm: +maxHeight.toFixed(2), distribution };
  }

  async function knee(side) {
    const sign = side === 'left' ? 1 : -1;
    await pose(side, 0, 0);
    const origin = bones[side+'Shin'].getWorldPosition(vec()).multiplyScalar(1000);
    const rest = new Map(), surfaces = [[], []];
    for (let i = 0; i < g.attributes.position.count; i++) {
      const p = vertex(i);
      if (sign*p.x <= 0) continue;
      p.sub(origin);
      // Fixed posterior half of the thigh and calf, omitting the shared fold ring.
      if (Math.abs(p.y) <= 310 && Math.abs(p.y) >= 3 && p.z <= 20) rest.set(i, p);
    }
    for (let i = 0; i < ix.length; i += 3) {
      const ids = [ix[i], ix[i+1], ix[i+2]];
      if (!ids.every(j => rest.has(j))) continue;
      if (ids.every(j => rest.get(j).y > 0)) surfaces[0].push(ids);
      if (ids.every(j => rest.get(j).y < 0)) surfaces[1].push(ids);
    }
    const triangles = surfaces.map(s => s.length);
    if (Math.min(...triangles) < 1000) throw new Error('Insufficient leg sample');
    const poses = [];
    for (const flex of [90,120,135,145,150]) for (const twist of [0,-20,20]) {
      await pose(side, flex, twist);
      const points = new Map();
      for (const i of rest.keys()) {
        const p = vertex(i);
        if (!Number.isFinite(p.lengthSq())) throw new Error('Invalid skin vertex');
        points.set(i, p);
      }
      poses.push({ flex, twist, pressure: studio.tissue?.report.knees[side], ...inspect(surfaces, points, rest) });
    }
    await pose(side, 0, 0);
    let resetMm = 0;
    for (const [i, p] of rest) resetMm = Math.max(resetMm, vertex(i).sub(origin).distanceTo(p));
    if (!(resetMm <= .0002)) throw new Error(side + ' rest drift ' + resetMm + ' mm');
    return { triangles, poses, resetMm };
  }
  return { left: await knee('left'), right: await knee('right'), frames };
}

const models = process.argv[4] ? [process.argv[4]] : ['next', 'next2'];
assert.ok(models.every(m => ['next','next2'].includes(m)));
const server = await serve(process.argv[2] || 'site', 0), report = {};
let b, frames;
try {
  b = await browser();
  for (const model of models) {
    const p = await b.newPage({ viewport: { width: 820, height: 620 } });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.goto('http://127.0.0.1:' + server.address().port + '/?clean=1&anim=base-tpose&bodymask=0&armVolume=0&body=' + model);
    await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 120000 });
    const result = await p.evaluate(scan, model);
    assert.deepEqual(errors, []);
    if (frames) assert.deepEqual(result.frames, frames, 'World joint transforms changed');
    frames = result.frames;
    delete result.frames;
    report[model] = result;
    console.log(model, 'flex, twist, left crossings, right crossings, left intersection length mm');
    result.left.poses.forEach((pose, i) => console.log(pose.flex, pose.twist, pose.pairs, result.right.poses[i].pairs, pose.curveMm));
    await p.close();
  }
  const path = process.argv[3] || 'out/next02-contact/result.json';
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(report, null, 2) + '\n');
  if (report.next2) for (const side of ['left', 'right']) {
    for (const p of report.next2[side].poses) {
      const where = side + ' flex=' + p.flex + ' twist=' + p.twist;
      assert.equal(p.pairs, 0, 'Posterior contact crossing: ' + where);
      assert.ok(p.pressure.spreadMm >= 0 && p.pressure.spreadMm < 8, 'Unbounded expansion: '+where);
      if (p.flex === 150) {
        const {contacts, volumeLossMl, restoredMl} = p.pressure;
        assert.ok(contacts > 0 && volumeLossMl > 0, 'No tissue compression: '+where);
        assert.ok(Math.abs(restoredMl / volumeLossMl - 1) < .10, 'Local volume drift: '+where);
      }
    }
  }
} finally {
  await b?.close();
  server.close();
}
