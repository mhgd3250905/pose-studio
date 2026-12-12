// node tests/r3-next-leg.mjs [site] [report.json]
// Compare the actual wardrobe skin, independent of clothing and of vertex numbering.
// Percentages use each side's own sample; AreaPct weights by rest area across different tessellations.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { browser, serve } from './harness.mjs';

async function scan() {
  const studio = window.__poseStudio, { THREE, bones } = studio.mob;
  if (!studio.wardrobe || studio.wardrobeError) throw new Error('Wardrobe body unavailable');
  const root = bones.pelvis.parent, skin = [];
  root.traverse(m => {
    if (m.isSkinnedMesh && !m.userData.wardrobe && !m.userData.__outline && !m.parent.isSkinnedMesh) skin.push(m);
  });
  const mesh = skin[1], geometry = mesh.geometry, count = geometry.attributes.position.count;
  const index = geometry.index.array;
  if (geometry.drawRange.count < index.length) throw new Error('Skin still masked');
  const vector = () => new THREE.Vector3();
  const point = i => mesh.getVertexPosition(i, vector()).applyMatrix4(mesh.matrixWorld).multiplyScalar(1000);
  const cross = (a, b, c) => b.clone().sub(a).cross(c.clone().sub(a));
  const key = (a, b) => Math.min(a, b) * count + Math.max(a, b);
  const pct = (n, total) => +(100 * n / total).toFixed(4);
  const cases = [0, 30, 60, 90, 105, 120, 135, 140, 150].map(n => [n, 0]);
  for (const n of [90, 120, 150]) cases.push([n, -20], [n, 20]);

  async function knee(side) {
    const sign = side === 'left' ? 1 : -1, shin = side + 'Shin', thigh = side + 'Thigh';
    async function pose(flex, twist) {
      const y = sign * twist;
      const state = await studio.agent.applySpec({ base: 'base-tpose', pose: {
        [thigh]: [-flex / 2, 0, 0], [shin]: [flex, y, 0],
      } });
      if (state.rom.overCount || state.joints[shin][0] !== flex || state.joints[shin][1] !== y ||
          state.joints[thigh][0] !== -flex / 2) throw new Error(`Pose clamped: ${side} ${flex}/${twist}`);
      window.__jointFix.update();
      root.updateMatrixWorld(true);
      mesh.skeleton.update();
      return bones[shin].getWorldPosition(vector()).multiplyScalar(1000);
    }

    // Each topology gets fixed sample IDs in its own T pose, using the same mm windows.
    const origin = await pose(0, 0), rest = new Map(), front = [], mid = new Set(), sphere = new Set();
    for (let i = 0; i < count; i++) {
      const p = point(i);
      if (sign * p.x <= 0) continue;
      const { x, y, z } = p.clone().sub(origin);
      if (Math.abs(y) > 190 || Math.abs(z) > 140) continue;
      rest.set(i, p);
      if (Math.abs(x) <= 16 && Math.abs(y) <= 7 && z > 15) front.push(i);
      if (Math.abs(y) <= 60) mid.add(i);
      if (p.distanceTo(origin) < 85) sphere.add(i);
    }
    const faces = [], edges = new Map(), neighbors = new Map(), pairs = [];
    for (let j = 0; j < index.length; j += 3) {
      const ids = [index[j], index[j + 1], index[j + 2]];
      if (!ids.every(i => rest.has(i))) continue;
      const local = ids.every(i => sphere.has(i));
      const normal = local && cross(...ids.map(i => rest.get(i)));
      if (local && normal.length() < 1e-9) throw new Error('Degenerate rest triangle');
      const face = faces.length;
      if (local) faces.push({ ids, area2: normal.length(), unit: normal.normalize() });
      for (let k = 0; k < 3; k++) {
        const a = ids[k], b = ids[(k + 1) % 3], edge = key(a, b);
        if (mid.has(a) && mid.has(b)) {
          const length = rest.get(a).distanceTo(rest.get(b));
          if (length > .5) edges.set(edge, [a, b, length]);
        }
        if (!local) continue;
        const other = neighbors.get(edge);
        // Same F90 criterion as tools/joint/knee/knee-k3/tools/ascan.mjs.
        if (other === undefined) neighbors.set(edge, face);
        else if (normal.dot(faces[other].unit) > .7) pairs.push([face, other]);
      }
    }
    const sample = { front: front.length, edges: edges.size, faces: faces.length, smoothPairs: pairs.length };
    if (Object.values(sample).some(n => !n)) throw new Error(`Empty knee sample: ${side} ${JSON.stringify(sample)}`);
    const restArea2 = faces.reduce((sum, f) => sum + f.area2, 0);
    const angles = [];
    for (const [flex, twist] of cases) {
      const center = await pose(flex, twist), pos = new Map();
      for (const i of rest.keys()) pos.set(i, point(i));
      const radii = front.map(i => Math.hypot(pos.get(i).y - center.y, pos.get(i).z - center.z)).sort((a, b) => a - b);
      const m = radii.length / 2;
      const frontMm = +((radii[Math.floor(m)] + radii[Math.ceil(m) - 1]) / 2).toFixed(2);
      let strain = 0, stretch = 0, crush = 0, stretchArea = 0, crushArea = 0, f90 = 0;
      for (const [a, b, length] of edges.values()) {
        const ratio = pos.get(a).distanceTo(pos.get(b)) / length;
        if (ratio > 2 || ratio < .5) strain++;
      }
      const normals = faces.map(({ ids, area2 }) => {
        const normal = cross(...ids.map(i => pos.get(i))), ratio = normal.length() / area2;
        if (!Number.isFinite(ratio)) throw new Error('Non-finite knee surface');
        if (ratio > 2) { stretch++; stretchArea += area2; }
        if (ratio < .25) { crush++; crushArea += area2; }
        return normal.normalize();
      });
      for (const [a, b] of pairs) if (normals[a].dot(normals[b]) < 0) f90++;
      angles.push({ flex, twist, frontMm, strain, stretch, crush, f90,
        strainPct: pct(strain, edges.size), stretchPct: pct(stretch, faces.length),
        crushPct: pct(crush, faces.length), f90Pct: pct(f90, pairs.length),
        stretchAreaPct: pct(stretchArea, restArea2), crushAreaPct: pct(crushArea, restArea2) });
    }
    await pose(0, 0);
    let resetMm = 0;
    for (const [i, p] of rest) resetMm = Math.max(resetMm, point(i).distanceTo(p));
    if (!(resetMm <= .0002)) throw new Error(`${side} knee rest drift: ${resetMm} mm`);
    return { sample, resetMm, angles };
  }
  return { vertices: count, left: await knee('left'), right: await knee('right') };
}

const server = await serve(process.argv[2] || 'site', 0);
const output = {};
let chromium;
try {
  chromium = await browser();
  for (const model of ['r3', 'next', 'next2']) {
    const page = await chromium.newPage({ viewport: { width: 960, height: 670 } });
    const errors = [], assets = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => {
      const path = new URL(r.url()).pathname;
      if (/\/model\/(wardrobe\/body[^/]*|coach-[^/]+)\.glb$/.test(path)) assets.push([path, r.status()]);
    });
    const query = '?clean=1&anim=base-tpose&bodymask=0' + (model === 'r3' ? '' : '&body=' + model);
    await page.goto(`http://127.0.0.1:${server.address().port}/${query}`);
    await page.waitForFunction(() => window.__poseStudio?.ready || document.getElementById('loading')?.textContent.startsWith('模型加载失败'),
      null, { timeout: 120000 });
    assert.deepEqual(assets, [[`/model/wardrobe/body${model === 'r3' ? '' : '-' + model}.glb`, 200]]);
    output[model] = await page.evaluate(scan);
    assert.deepEqual(errors, []);
    await page.close();
  }
  const report = JSON.stringify(output, null, 2) + '\n';
  if (process.argv[3]) writeFileSync(process.argv[3], report);
  else process.stdout.write(report);
  // Compare proportions, since the two skins have different tessellations.
  for (const model of ['next', 'next2']) for (const side of ['left', 'right']) {
    const baseline = output.r3[side].angles;
    for (const [i, sample] of output[model][side].angles.entries()) {
      const where = model + ' ' + side + ' flex=' + sample.flex + ' twist=' + sample.twist;
      assert.equal(sample.stretch, 0, 'Overstretched knee triangles: ' + where);
      assert.equal(sample.f90, 0, 'Folded smooth edge: ' + where);
      if (sample.flex >= 120) {
        assert.ok(sample.frontMm > baseline[i].frontMm, 'Lost kneecap projection: ' + where);
        assert.ok(sample.strainPct < baseline[i].strainPct, 'Excess edge strain: ' + where);
        assert.ok(sample.crushAreaPct < baseline[i].crushAreaPct, 'Excess surface compression: ' + where);
      }
    }
  }
} finally {
  await chromium?.close();
  server.close();
}
