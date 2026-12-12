// From the project root: node tools/wardrobe/build-garments.mjs SOURCE.glb OUTPUT_DIR [GARMENT_ID ...]
import assert from 'node:assert/strict';
import { prepareKnitFinish } from './knit-finish.mjs';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [input, directory, ...only] = process.argv.slice(2);
assert.ok(input && directory, 'Provide the canonical coach GLB and the output directory');
const vendor = name => pathToFileURL(path.resolve('site/vendor', name)).href;
const three = vendor('three.module.min.js');
registerHooks({ resolve(name, context, next) {
  return name === 'three' ? { url: three, shortCircuit: true } : next(name, context);
} });
const [T, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
  import(three), import(vendor('addons/GLTFLoader.js')), import(vendor('addons/meshopt_decoder.module.js')),
]);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const raw = fs.readFileSync(input);
const gltf = await loader.parseAsync(new Uint8Array(raw).buffer, '');
gltf.scene.updateMatrixWorld(true);
const source = gltf.parser.json;
const baked = new Map();
gltf.scene.traverse(mesh => {
  if (mesh.isSkinnedMesh) baked.set(gltf.parser.associations.get(mesh).primitives, mesh);
});
assert.equal(source.skins.length, 1);
const inverseBind = await gltf.parser.getDependency('accessor', source.skins[0].inverseBindMatrices);

const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const options = [
  { id: 'tee', name: '运动短袖', slot: 'top', source: 1, material: 'shirt', region: 1, thickness: .0028 },
  { id: 'tank', name: '宽松运动背心', slot: 'top', source: 1, material: 'shirt', region: 1, thickness: .004,
    shape: tankEase, rimOnly: true,
    cut: v => .146 + .082 * (1 - ease((v.y - 1.27) / .116)) - .009 * ease(Math.abs(v.z + .016) / .085) - Math.abs(v.x) },
  { id: 'sweatshirt', name: '落肩长袖卫衣', slot: 'top', source: 1, material: 'shirt', region: 1, thickness: .0032,
    sleeves: true, rimOnly: true, shape: sweatshirtEase },
  { id: 'joggers', name: '运动长裤', slot: 'bottom', source: 2, material: 'pants', region: 2, thickness: .0024,
    rimOnly: true, shape: joggerEase },
  { id: 'shorts', name: '宽松运动短裤', slot: 'bottom', source: 2, material: 'pants', region: 2, thickness: .003,
    shape: courtShortsEase,
    cut: v => v.y - .595 - .012 * ease((Math.abs(v.x) - .132) / .042) + v.z * .018 },
  { id: 'wide-pants', name: '全长宽松阔腿裤', slot: 'bottom', source: 2, material: 'pants', region: 2, thickness: .0028,
    rimOnly: true, trouserFit: true, shape: widePantsEase },
  { id: 'box-tee', name: '落肩五分袖', slot: 'top', source: 1, material: 'shirt', region: 1, thickness: .0032,
    sleeves: true, sleeveEnd: .411, rimOnly: true, shape: boxTeeEase },
  { id: 'barrel-pants', name: '九分弧形裤', slot: 'bottom', source: 2, material: 'pants', region: 2, thickness: .003,
    rimOnly: true, trouserFit: true, shape: barrelPantsEase, cut: v => v.y - .198 },
];

function topology(mesh, cut) {
  const originalCount = mesh.geometry.attributes.position.count;
  const sourceIndices = mesh.geometry.index.array;
  if (!cut) return { vertices: Array.from({ length: originalCount }, (_, a) => ({ a, b: a, t: 0 })), indices: [...sourceIndices] };
  const p = new T.Vector3();
  const signs = Array.from({ length: originalCount }, (_, i) => cut(mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld), i));
  const vertices = [], indices = [], existing = new Map(), cuts = new Map();
  const original = a => {
    if (!existing.has(a)) { existing.set(a, vertices.length); vertices.push({ a, b: a, t: 0 }); }
    return existing.get(a);
  };
  const intersect = (a, b) => {
    if (b < a) [a, b] = [b, a];
    const t = signs[a] / (signs[a] - signs[b]);
    if (t < 1e-8) return original(a);
    if (t > 1 - 1e-8) return original(b);
    const edge = `${a}:${b}`;
    if (!cuts.has(edge)) { cuts.set(edge, vertices.length); vertices.push({ a, b, t }); }
    return cuts.get(edge);
  };
  for (let i = 0; i < sourceIndices.length; i += 3) {
    const face = [sourceIndices[i], sourceIndices[i + 1], sourceIndices[i + 2]], clipped = [];
    for (let j = 0; j < 3; j++) {
      const a = face[j], b = face[(j + 1) % 3];
      if (signs[a] >= 0) clipped.push(original(a));
      if ((signs[a] >= 0) !== (signs[b] >= 0)) clipped.push(intersect(a, b));
    }
    for (let j = 1; j < clipped.length - 1; j++) {
      const triangle = [clipped[0], clipped[j], clipped[j + 1]];
      if (new Set(triangle).size === 3) indices.push(...triangle);
    }
  }
  return { vertices, indices };
}

const sample = (attr, { a, b, t }, k) => (1 - t) * attr.getComponent(a, k) + t * attr.getComponent(b, k);

const weldKey = p => p.toArray().map(x => Math.round(x * 200000)).join(',');
function cutEdges(world, indices) {
  const keys = world.map(weldKey), counts = new Map();
  for (let i = 0; i < indices.length; i += 3) for (let j = 0; j < 3; j++) {
    const a = indices[i + j], b = indices[i + (j + 1) % 3];
    const key = [keys[a], keys[b]].sort().join(':');
    const edge = counts.get(key) ?? { count: 0, a, b };
    edge.count++;
    counts.set(key, edge);
  }
  return [...counts.values()].filter(edge => edge.count === 1);
}

function addEase(point, slot) {
  const cap = value => Math.max(-1, Math.min(1, value));
  if (slot === 'top') {
    const slack = 1 - .68 * ease((point.y - 1.295) / .115);
    const hem = 1 - ease((point.y - .994) / .150);
    return new T.Vector3((.012 + .005 * hem) * cap(point.x / .14) * slack,
      .002 * ease((point.y - 1.34) / .1) - .012 * hem,
      (.010 + .005 * hem) * cap((point.z + .022) / .078) * slack);
  }
  const hip = ease((point.y - .78) / .19), side = Math.sign(point.x);
  const thigh = cap((Math.abs(point.x) - .084) / .074) * side * ease(Math.abs(point.x) / .035);
  const bridge = (1 - ease(Math.abs(point.x) / .039)) * (1 - ease(Math.abs(point.y - .846) / .059));
  return new T.Vector3(.010 * (1 - hip) * thigh + .008 * hip * cap(point.x / .158),
    -.014 * bridge, .008 * cap((point.z + .02) / .1));
}

function jerseyEase(p) {
  const { x, y, z } = p;
  const v = addEase(p, 'top');
  const trunk = 1 - ease((y - 1.265) / .110);
  const hem = 1 - ease((y - 1.01) / .18);
  v.x += Math.tanh(x / .10) * (.014 + .012 * hem) * trunk;
  v.z += Math.tanh((z + .018) / .065) * (.010 + .006 * hem) * trunk;
  // A longer back and slightly raised sides keep the hem clear of the hip when folded.
  v.y -= hem * (.012 + .013 * (1 - ease((z + .07) / .15)) - .010 * ease((Math.abs(x) - .105) / .054));
  return v;
}

function tankEase(p) {
  const v = jerseyEase(p);
  const cap = ease((p.y - 1.374) / .055) * ease((Math.abs(p.x) - .055) / .045);
  // Settle the upper straps against the deltoid rather than floating a second rim above it.
  v.x -= Math.tanh(p.x / .085) * .003 * cap;
  v.y -= .0028 * cap;
  v.z -= Math.tanh((p.z + .018) / .055) * .0018 * cap;
  return v;
}

function courtShortsEase(p) {
  const { x, y, z } = p;
  const v = addEase(p, 'bottom');
  const width = Math.abs(x), leg = 1 - ease((y - .740) / .108);
  const outer = Math.tanh((width - .083) / .042);
  // Put most of the extra width on the outseam so both legs can flex independently.
  v.x += Math.sign(x) * (.022 * Math.max(0, outer) + .004 * Math.min(0, outer)) * leg * ease(width / .035);
  v.z += Math.tanh((z + .012) / .061) * (.017 * leg + .006 * (1 - ease((y - .87) / .12)));
  return v;
}

function sweatshirtEase({ x, y, z }) {
  const reach = Math.abs(x);
  const hem = 1 - ease((y - .992) / .118);
  const neck = 1 - .76 * ease((y - 1.375) / .066) * (1 - ease((reach - .065) / .074));
  const crew = (.029 + .024 * Math.exp(-((reach / .046) ** 2))) * ease((z - .035) / .048) * (1 - ease((reach - .068) / .052))
    * ease((y - 1.325) / .051) * (1 - ease((y - 1.407) / .039));
  const shoulder = ease((reach - .095) / .055) * (1 - ease((reach - .224) / .067)) * ease((y - 1.319) / .101);
  const torso = new T.Vector3(
    Math.tanh(x / .12) * (.024 + .020 * hem) * neck,
    crew - .020 * hem + .013 * shoulder,
    Math.tanh((z + .013) / .085) * (.025 + .022 * hem) * neck,
  );
  const bodyRib = (1 - ease((y - 1.014) / .017)) * ease((y - .989) / .005);
  torso.x += Math.tanh(x / .1) * bodyRib * .0012 * Math.cos(Math.atan2(z + .013, x) * 58);
  torso.z += Math.tanh((z + .013) / .1) * bodyRib * .0012 * Math.cos(Math.atan2(z + .013, x) * 58);

  const u = Math.max(0, Math.min(1, (reach - .22) / .414));
  const cy = 1.367 - .024 * u, cz = -.006 - .015 * Math.sin(u * Math.PI * .82);
  const yy = y - cy, zz = z - cz, a = Math.atan2(zz, yy);
  const cuff = ease((reach - .591) / .020);
  const drape = .0023 * Math.sin(a * 3 + reach * 18) * (1 - cuff);
  const rib = .0012 * cuff * Math.cos(a * 33);
  const radiusY = .073 - .017 * u - .023 * cuff + drape + rib;
  const radiusZ = .071 - .014 * u - .021 * cuff + drape + rib;
  const arm = new T.Vector3(0, .88 * (Math.cos(a) * radiusY - yy) - .004 * (1 - cuff) + .014 * shoulder,
    .88 * (Math.sin(a) * radiusZ - zz));
  return torso.lerp(arm, ease((reach - .173) / .129));
}

function boxTeeEase(p) {
  const { x, y, z } = p, width = Math.abs(x);
  const atHem = 1 - ease((y - 1.01) / .21);
  const body = jerseyEase(p);
  // Keep a finger's ease over the fitted block. Leave the rear hem roomy so
  // it clears the waistband in a seated or folded pose.
  const trim = 1 - ease((y - 1.24) / .105);
  body.x -= Math.tanh(x / .087) * .015 * trim;
  body.z -= Math.tanh((z + .016) / .075) * (.010 + .003 * atHem) * trim *
    (1 - atHem * (1 - ease((z + .05) / .08)));
  // Give the back of the waistband room without flaring the entire shirt.
  body.z -= .019 * (1 - ease((z + .062) / .056)) *
    (1 - ease((y - 1.015) / .102)) * (1 - ease((width - .035) / .075));
  body.y += .017 * atHem;
  // Ease the front neckline up slightly and drop the underarm into a broad sleeve.
  body.y += .025 * ease((z - .035) / .05) * (1 - ease((width - .055) / .063))
    * ease((y - 1.325) / .055) * (1 - ease((y - 1.408) / .04));
  const u = ease((width - .22) / .195);
  const cy = 1.367 - .013 * u, cz = -.006 - .006 * u;
  const yy = y - cy, zz = z - cz, angle = Math.atan2(zz, yy);
  const sleeve = new T.Vector3(0, Math.cos(angle) * (.059 - .007 * u) - yy - .002 * u,
    Math.sin(angle) * (.064 - .008 * u) - zz);
  const cut = body.lerp(sleeve, ease((width - .172) / .138));
  // Allow the scapula to slide under the back panel in a forward reach.
  // Only release the shoulder blade, leaving the waist and cuff unchanged.
  const blade = ease((width - .024) / .062) * (1 - ease((width - .190) / .096))
    * ease((y - 1.215) / .076) * (1 - ease((y - 1.386) / .055))
    * (1 - ease((z + .071) / .065));
  cut.z -= .017 * blade;
  cut.x += Math.sign(x) * .005 * blade;
  return cut;
}

function barrelPantsEase(p) {
  const { x, y, z } = p, width = Math.abs(x);
  const hip = widePantsEase(p);
  const calf = ease((y - .20) / .18), thigh = ease((y - .46) / .27);
  const leg = sectionOffset(width, z, .086, -.018 + .031 * ease((y - .32) / .37),
    .043 + .014 * calf + .014 * thigh, .049 + .015 * calf + .012 * thigh,
    .049 + .016 * calf + .031 * thigh, .052 + .017 * calf + .027 * thigh);
  leg.x *= Math.sign(x);
  // Leave room at the calf, keep the knee readable and retain the fitted rise.
  return leg.lerp(hip, ease((y - .60) / .14));
}

function croppedKneeScale(flex) {
  // The source correction rebuilds the volume of a fitted knee. Applied in
  // full on top of the loose shell it creates a second bulge on deep flexion.
  return 1 - .72 * ease((flex - 45) / 75) - .17 * ease((flex - 120) / 45);
}

function sectionOffset(x, z, centerX, centerZ, inner, outer, back, front) {
  const dx = x - centerX, dz = z - centerZ;
  const radiusX = dx < 0 ? inner : outer;
  const radiusZ = dz < 0 ? back : front;
  const scale = 1 / Math.max(.25, Math.hypot(dx / radiusX, dz / radiusZ)) - 1;
  return new T.Vector3(dx * scale, 0, dz * scale);
}

function joggerEase(p) {
  const { x, y, z } = p, side = Math.sign(x);
  const calf = ease((y - .20) / .17), thigh = ease((y - .49) / .26);
  // A short, straight ankle cuff with an easy transition into the tapered leg.
  const cuff = ease((y - .189) / .034);
  const centerZ = -.020 + .032 * ease((y - .36) / .22);
  const leg = sectionOffset(Math.abs(x), z, .084, centerZ,
    .035 + .014 * cuff + .014 * calf + .008 * thigh,
    .037 + .016 * cuff + .012 * calf + .017 * thigh,
    .040 + .014 * cuff + .015 * calf + .018 * thigh,
    .040 + .013 * cuff + .018 * calf + .022 * thigh);
  leg.x *= side;
  leg.y = -.018 * (1 - ease((y - .20) / .19));
  // Keep the original seated fit through the seat and inseam.
  return leg.lerp(addEase(p, 'bottom'), ease((y - .67) / .115));
}

function widePantsEase({ x, y, z }) {
  const side = Math.sign(x), width = Math.abs(x);
  const thigh = ease((y - .49) / .30);
  const centerX = .087 + .003 * thigh;
  const centerZ = -.011 + .028 * ease((y - .36) / .40);
  const ankle = 1 - ease((y - .17) / .16);
  const flare = 1 - ease((y - .19) / .37);
  const leg = sectionOffset(width, z, centerX, centerZ,
    .062 + .017 * thigh + .003 * flare, .074 + .007 * thigh + .010 * flare,
    .069 + .033 * thigh + .006 * flare, .071 + .032 * thigh + .009 * ankle);
  // A shallow pressed front crease runs from the hem to the lower thigh.
  const crease = Math.exp(-(((width - centerX) / .016) ** 2));
  leg.z += .0045 * crease * ease((z - centerZ - .028) / .022) * (1 - ease((y - .64) / .09));

  const waist = ease((y - .86) / .16);
  const seatWidth = .172 - .028 * waist;
  const seatZ = .012 + .011 * waist;
  const seat = sectionOffset(width, z, 0, seatZ, seatWidth, seatWidth, .128 - .008 * waist, .106 - .008 * waist);

  // Keep the joined crotch between the two leg sections from following either tube.
  const bridge = (1 - ease((width - .012) / .043)) * (1 - ease((y - .827) / .052))
    * (1 - ease((Math.abs(z - seatZ) - .037) / .045));
  const joined = ease((y - .760) / .097);
  const offset = leg.lerp(seat, joined).multiplyScalar(.94 * (1 - bridge));
  offset.x *= side;
  offset.y = -.066 * (1 - ease((y - .149) / .240))
    - .011 * bridge * ease((y - .70) / .07);
  return offset;
}

function bentThighEase(point, target, direction) {
  const { x, y, z } = point;
  const band = ease((y - .615) / .046) * (1 - ease((y - .731) / .061));
  const center = Math.abs(x);
  const inseam = ease((center - .012) / .018) * (1 - ease((center - .065) / .032));
  const back = 1 - ease((z + .067) / .050);
  const right = 1 - ease((x + .033) / .066);
  const side = target.side === 'right' ? right : target.side === 'left' ? 1 - right : 1;
  // Ease at the rear inseam as the leg folds, leaving the standing cut unchanged.
  const clearance = band * inseam * back * side;
  return new T.Vector3(-.007 * Math.tanh(x / .023), -.008, -.011).multiplyScalar(clearance).applyMatrix3(direction);
}

function bentKneeEase({ x, y, z }, target, flex, direction) {
  const side = target.side === 'left' ? 1 : -1;
  const band = ease((y - .34) / .12) * (1 - ease((y - .54) / .12));
  const bend = ease((flex - 60) / 60);
  const rear = 1 - ease((z + .054) / .055);
  const lateral = ease((x * side - .10) / .044);
  const leg = ease(x * side / .035);
  return new T.Vector3(side * .019 * lateral, 0, -.027 * rear)
    .multiplyScalar(band * bend * leg).applyMatrix3(direction);
}

function surfaceNeighbors(world, indices) {
  const ids = new Map(), points = [], neighbors = [], representatives = [];
  const welded = world.map((p, i) => {
    const key = weldKey(p);
    if (!ids.has(key)) {
      ids.set(key, points.length);
      points.push(p);
      neighbors.push(new Set());
      representatives.push(i);
    }
    return ids.get(key);
  });
  for (let i = 0; i < indices.length; i += 3) for (let j = 0; j < 3; j++) {
    const a = welded[indices[i + j]], b = welded[indices[i + (j + 1) % 3]];
    if (a !== b) { neighbors[a].add(b); neighbors[b].add(a); }
  }
  return { welded, points, neighbors, representatives };
}

function softenTorso(world, indices, edges) {
  const { welded, points, neighbors } = surfaceNeighbors(world, indices);
  const rim = new Set(edges.flatMap(({ a, b }) => [welded[a], welded[b]]));
  const radial = points.map(p => new T.Vector3(p.x, 0, p.z + .022));
  const radius = Float32Array.from(radial, p => p.length());
  const mask = points.map(({ y }, i) => rim.has(i) ? 0 : ease((y - .995) / .035) * (1 - ease((y - 1.304) / .068)));
  let r = radius.slice(), next = radius.slice();
  for (let pass = 0; pass < 72; pass++) {
    for (let i = 0; i < r.length; i++) {
      const adj = neighbors[i];
      if (!mask[i] || !adj.size) { next[i] = r[i]; continue; }
      let avg = 0;
      for (const j of adj) avg += r[j];
      next[i] = r[i] + .53 * mask[i] * (avg / adj.size - r[i]);
    }
    [r, next] = [next, r];
  }
  const offset = radial.map((p, i) => p.normalize().multiplyScalar(Math.max(-.007, Math.min(.007, r[i] - radius[i]))));
  return welded.map(i => offset[i]);
}

function relaxationDelta(values, neighbors, mask, passes, limit, strength = .52) {
  const active = mask.map((weight, i) => weight && neighbors[i].size ? i : -1).filter(i => i !== -1);
  let current = values.map(v => v.clone()), next = values.map(v => v.clone());
  const average = new T.Vector3();
  for (let pass = 0; pass < passes; pass++) {
    for (const i of active) {
      average.set(0, 0, 0);
      for (const j of neighbors[i]) average.add(current[j]);
      next[i].copy(current[i]).lerp(average.multiplyScalar(1 / neighbors[i].size), strength * mask[i]);
    }
    [current, next] = [next, current];
  }
  return current.map((v, i) => v.sub(values[i]).clampLength(0, limit));
}

function softenTrouserRise(surface, slack) {
  const { welded, points, neighbors, representatives } = surface;
  const eased = points.map((p, i) => p.clone().add(slack[representatives[i]]));
  const mask = points.map(({ x, y }) => ease((y - .741) / .062) * (1 - ease((y - .877) / .071))
    * (1 - ease((Math.abs(x) - .031) / .074)));
  const adjustment = relaxationDelta(eased, neighbors, mask, 32, .008);
  for (let i = 0; i < slack.length; i++) slack[i].add(adjustment[welded[i]]);
}

function softenTrouserKnee(deltas, surface) {
  const { welded, points, neighbors, representatives } = surface;
  const mask = points.map(({ x, y, z }) => ease((y - .408) / .070) * (1 - ease((y - .552) / .062))
    * (1 - ease((Math.abs(x) - .035) / .036)) * (1 - ease((Math.abs(z + .022) - .031) / .035)));
  const values = representatives.map(i => new T.Vector3().fromArray(deltas, i * 3));
  const adjustment = relaxationDelta(values, neighbors, mask, 52, .020);
  for (let i = 0; i < welded.length; i++) {
    const change = adjustment[welded[i]];
    deltas[i * 3] += change.x;
    deltas[i * 3 + 1] += change.y;
    deltas[i * 3 + 2] += change.z;
  }
}

const squatSlot = target => target?.side === 'pair' && target.fi === 1 && target.ai === 1;

function surfaceNormals(points, indices, welded) {
  const result = points.map(() => new T.Vector3());
  const u = new T.Vector3(), v = new T.Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    const a = welded[indices[i]], b = welded[indices[i + 1]], c = welded[indices[i + 2]];
    const face = u.subVectors(points[b], points[a]).cross(v.subVectors(points[c], points[a]));
    result[a].add(face); result[b].add(face); result[c].add(face);
  }
  return result.map(v => v.normalize());
}

async function bakeTrouserSquat(data) {
  const [{ installJointFix }, { corrWeights }] = await Promise.all([
    import('../../site/jointfix.js'), import('../../site/jointcorr.js'),
  ]);
  const clothing = await loader.parseAsync(new Uint8Array(data).buffer, '');
  const root = clothing.scene, bones = {};
  let mesh;
  root.traverse(node => {
    if (node.isBone) bones[node.name] = node;
    if (node.isSkinnedMesh) mesh = node;
  });
  assert.ok(mesh, 'Trouser corrective requires its skinned shell');
  mesh.userData.wardrobe = { slot: 'bottom', id: clothing.parser.json.extras.wardrobe.id };
  root.updateMatrixWorld(true);
  for (const side of ['left', 'right']) {
    const thigh = bones[`${side}Thigh`], shin = bones[`${side}Shin`];
    bones.pelvis.attach(thigh);
    thigh.attach(shin);
    for (const joint of ['Patella', 'Foot']) shin.attach(bones[side + joint]);
  }
  for (const bone of Object.values(bones)) bone.quaternion.identity();
  root.updateMatrixWorld(true);
  const fix = installJointFix({ bones, skinned: [mesh], json: source, renderer: { render() {} },
    meshCorrectives: new Map([[mesh, { prim: 0, cfg: clothing.parser.json.extras.wardrobe.correctives }]]) });
  const count = mesh.geometry.attributes.position.count, indices = mesh.geometry.index.array;
  const sample = i => mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld);
  const { points, welded, neighbors, representatives } = surfaceNeighbors(Array.from({ length: count }, (_, i) => sample(i)), indices);

  // Bake the inner-thigh drape into the existing paired hip corrective.
  const degrees = Math.PI / 180;
  const squat = { pelvis: [-10, 0, 0], leftThigh: [-110, 0, 18], rightThigh: [-105, 0, -16],
    leftShin: [102, 0, 0], rightShin: [102, 0, 0], leftFoot: [-12, 0, 0], rightFoot: [-12, 0, 0] };
  for (const [name, e] of Object.entries(squat)) bones[name].quaternion.setFromEuler(new T.Euler(...e.map(v => v * degrees), 'XYZ'));
  root.updateMatrixWorld(true);
  fix.update(); root.updateMatrixWorld(true);
  const hip = source.extras.jointFix.corr;
  const strength = corrWeights(hip, Object.fromEntries(Object.values(hip.sides).map(({ src }) => [src, bones[src].quaternion.toArray()])))[hip.targets.findIndex(squatSlot)];
  assert.ok(strength > .5, 'The reference squat must drive the paired hip shape');

  const posed = representatives.map(sample);
  const mask = points.map(({ x, y, z }) => ease((y - .583) / .071) * (1 - ease((y - .813) / .070))
    * (1 - ease((Math.abs(x) - .056) / .052)) * (1 - ease((z + .012) / .057)));
  const shade = surfaceNormals(posed, indices, welded);
  const adjustment = relaxationDelta(posed, neighbors, mask, 60, .014, .58).map((delta, i) => {
    const normal = shade[i], along = delta.dot(normal);
    // Favor displacement across the surface and limit inward travel near the body.
    return delta.multiplyScalar(.32).addScaledVector(normal, .46 * Math.max(along, -.004));
  });
  const softened = posed.map((p, i) => p.clone().add(adjustment[i]));
  const softNormals = surfaceNormals(softened, indices, welded);
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3);
  const inverse = new T.Matrix3();
  for (let i = 0; i < count; i++) {
    const j = welded[i], change = adjustment[j];
    const shadeChange = softNormals[j].clone().sub(shade[j]);
    if (change.lengthSq() < 1e-12 && shadeChange.lengthSq() < 1e-10) continue;
    const world = v => mesh.applyBoneTransform(i, v).applyMatrix4(mesh.matrixWorld);
    const base = world(new T.Vector3());
    const a = world(new T.Vector3(1, 0, 0)).sub(base);
    const b = world(new T.Vector3(0, 1, 0)).sub(base);
    const c = world(new T.Vector3(0, 0, 1)).sub(base);
    inverse.set(a.x, b.x, c.x, a.y, b.y, c.y, a.z, b.z, c.z);
    if (Math.abs(inverse.determinant()) < .001) continue;
    inverse.invert();
    change.clone().applyMatrix3(inverse).multiplyScalar(1 / strength).toArray(position, i * 3);
    shadeChange.applyMatrix3(inverse).multiplyScalar(1 / strength).toArray(normal, i * 3);
  }
  return { POSITION: position, NORMAL: normal };
}

// Relax the armhole and strap after clipping: sliding along the two boundary
// neighbours keeps the opening intact, including where UV vertices are split.
function smoothTankStraps(world, indices, edges, slack) {
  const { points, welded, neighbors } = surfaceNeighbors(world, indices);
  const rim = new Map();
  for (const { a, b } of edges) for (const [from, to] of [[a, b], [b, a]]) {
    const i = welded[from];
    if (!rim.has(i)) rim.set(i, new Set());
    rim.get(i).add(welded[to]);
  }
  const rings = neighbors.map((n, i) => rim.get(i) || n);
  const mask = points.map(p => ease((p.y - 1.275) / .075) * ease((Math.abs(p.x) - .062) / .044));
  const delta = relaxationDelta(points, rings, mask, 25, .006);
  for (let i = 0; i < slack.length; i++) slack[i].add(delta[welded[i]]);
  // Mark only the narrow fabric strip next to the collar and armholes.
  const binding = new Float32Array(points.length);
  const distance = new Float32Array(points.length).fill(Infinity), queue = [];
  for (const i of rim.keys()) if (points[i].y > 1.245) { distance[i] = 0; queue.push(i); }
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h];
    for (const j of neighbors[i]) {
      const d = distance[i] + points[i].distanceTo(points[j]);
      if (d < .014 && d + 1e-6 < distance[j]) { distance[j] = d; queue.push(j); }
    }
    binding[i] = 1 - ease(distance[i] / .014);
  }
  return welded.map(i => binding[i]);
}

function buildShell(spec, mesh, vertices, indices) {
  if (!spec.thickness && !spec.ease && !spec.shape) return 0;
  const pos = mesh.geometry.attributes.position, normal = mesh.geometry.attributes.normal;
  const source = Array.from({ length: pos.count }, (_, i) => mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld));
  const world = vertices.map(({ a, b, t }) => source[a].clone().lerp(source[b], t));
  const edges = cutEdges(world, indices);
  assert.ok(edges.length > 0, `No clothing openings to finish for ${spec.id}`);
  const drape = spec.slot === 'top' ? softenTorso(world, indices, edges) : null;
  const slack = world.map((point, i) => {
    const offset = spec.shape ? spec.shape(point) : addEase(point, spec.slot);
    if (drape) offset.add(drape[i]);
    return offset;
  });
  if (spec.id === 'tank') {
    const binding = smoothTankStraps(world, indices, edges, slack);
    for (let i = 0; i < vertices.length; i++) vertices[i].binding = binding[i];
  }
  const knit = ['tee', 'box-tee'].includes(spec.id) ? prepareKnitFinish(T, spec, world, edges, slack) : null;
  // The sleeve uses both shirt and arm correctives. Smooth their displacement
  // across the welded seam, propagating the same delta to both sides of a hem.
  let sleeveFit = null;
  if (spec.id === 'box-tee') {
    sleeveFit = surfaceNeighbors(world, indices);
    sleeveFit.mask = sleeveFit.points.map(({x, y}) =>
      ease((Math.abs(x) - .08) / .075) * ease((y - 1.14) / .12) *
      (1 - ease((Math.abs(x) - .34) / .06)));
    vertices.forEach((v, i) => { v.sleeveNode = sleeveFit.welded[i]; });
  }
  const fitSurface = spec.trouserFit ? surfaceNeighbors(world, indices) : null;
  if (fitSurface) softenTrouserRise(fitSurface, slack);
  const eased = world.map((point, i) => point.clone().add(slack[i]));
  const map = v => mesh.applyBoneTransform(0, v).applyMatrix4(mesh.matrixWorld);
  const origin = map(new T.Vector3());
  const x = map(new T.Vector3(1, 0, 0)).sub(origin), y = map(new T.Vector3(0, 1, 0)).sub(origin), z = map(new T.Vector3(0, 0, 1)).sub(origin);
  const inv = new T.Matrix3().set(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z).invert();
  const nrm = inv.clone().transpose(), localNormal = nrm.clone().invert();
  const directions = [], welded = new Map();
  for (const [i] of vertices.entries()) {
    const key = weldKey(world[i]);
    const sum = welded.get(key) ?? new T.Vector3();
    welded.set(key, sum); directions.push(sum);
  }
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
    const face = eased[b].clone().sub(eased[a]).cross(eased[c].clone().sub(eased[a]));
    for (const k of [a, b, c]) directions[k].add(face);
  }
  const count = vertices.length, faces = indices.length;
  const rim = new Map(edges.flatMap(({ a, b }) => [[a, null], [b, null]]));
  for (let i = 0; i < count; i++) {
    const extra = slack[i];
    const direction = directions[i].clone();
    if (direction.lengthSq() < 1e-18) direction.set(...[0, 1, 2].map(k => sample(normal, vertices[i], k))).applyMatrix3(nrm);
    direction.normalize();
    const tangentNormal = direction.clone().applyMatrix3(localNormal).normalize().toArray();
    if (spec.trouserFit) vertices[i].fitPoint = world[i];
    if (!spec.thickness) {
      vertices[i].shift = extra.applyMatrix3(inv).toArray();
      vertices[i].tangentNormal = tangentNormal;
      continue;
    }
    const gauge = spec.id === 'tank' ? spec.thickness * (1 - .60 * ease((world[i].y - 1.32) / .09)) : spec.thickness;
    const outer = extra.clone().addScaledVector(direction, gauge);
    const inner = { ...vertices[i], inside: true, shift: extra.applyMatrix3(inv).toArray(), tangentNormal };
    vertices[i].shift = outer.applyMatrix3(inv).toArray();
    vertices[i].tangentNormal = tangentNormal;
    if (spec.rimOnly && !rim.has(i)) continue;
    rim.set(i, vertices.length);
    vertices.push(inner);
  }
  if (!spec.thickness) return 0;
  // Join real openings around each hem, excluding coincident UV seams.
  if (!spec.rimOnly) for (let i = 0; i < faces; i += 3) indices.push(indices[i] + count, indices[i + 2] + count, indices[i + 1] + count);
  for (const edge of edges) {
    if (knit?.trim.has(edge)) continue;
    const { a, b } = edge;
    indices.push(b, a, rim.get(a), b, rim.get(a), rim.get(b));
  }
  knit?.extend(vertices, indices, rim, eased, inv, localNormal);
  return { hems: edges.length, inverse: inv, fitSurface, sleeveFit };
}

function softenSleeveMotion(deltas, vertices, { representatives, neighbors, mask }) {
  const field = representatives.map(i => new T.Vector3().fromArray(deltas, 3 * i));
  if (!field.some((v, i) => mask[i] && v.lengthSq() > 1e-12)) return;
  const changes = relaxationDelta(field, neighbors, mask, 56, .025);
  vertices.forEach(({sleeveNode}, i) => {
    const d = changes[sleeveNode];
    deltas[i*3] += d.x;
    deltas[i*3 + 1] += d.y;
    deltas[i*3 + 2] += d.z;
  });
}

function blendSleeveWeights(vertices, { representatives, neighbors, mask }, joints, weights) {
  // Avoid a hard change in joint ownership where the original shirt meets the
  // arm extension. Diffuse across welded vertices, then restore four weights.
  const bones = [...new Set(joints)];
  const blended = representatives.map(() => []);
  for (const bone of bones) {
    let a = Float64Array.from(representatives, i => {
      let sum = 0;
      for (let k = i * 4; k < i * 4 + 4; k++) if (joints[k] === bone) sum += weights[k];
      return sum;
    });
    let b = a.slice();
    for (let pass = 0; pass < 18; pass++) {
      for (let i = 0; i < mask.length; i++) {
        if (!mask[i] || !neighbors[i].size) continue;
        let sum = 0;
        for (const j of neighbors[i]) sum += a[j];
        b[i] = a[i] + .52 * mask[i] * (sum / neighbors[i].size - a[i]);
      }
      [a, b] = [b, a];
    }
    a.forEach((weight, i) => { if (weight > 0) blended[i].push([bone, weight]); });
  }
  const packed = blended.map(row => {
    const used = row.sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = used.reduce((s, p) => s + p[1], 0);
    for (const p of used) p[1] = Math.round(255 * p[1] / sum);
    used[0][1] += 255 - used.reduce((s, p) => s + p[1], 0);
    return used;
  });
  vertices.forEach(({ sleeveNode }, i) => {
    if (!mask[sleeveNode]) return;
    const row = packed[sleeveNode];
    for (let k = 0; k < 4; k++) {
      joints[4*i+k] = row[k]?.[0] ?? 0;
      weights[4*i+k] = row[k]?.[1] ?? 0;
    }
  });
}

function attributes(mesh, vertices) {
  const sg = mesh.geometry.attributes;
  const joints = new Uint8Array(vertices.length * 4), weights = new Uint8Array(joints.length);
  for (const [i, { a, b, t }] of vertices.entries()) {
    const combined = new Map();
    for (const [index, fraction] of [[a, 1 - t], [b, t]]) for (let j = 0; j < 4; j++) {
      const bone = sg.skinIndex.getComponent(index, j);
      const value = fraction * sg.skinWeight.getComponent(index, j);
      if (value) combined.set(bone, (combined.get(bone) || 0) + value);
    }
    const used = [...combined].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = used.reduce((total, [, value]) => total + value, 0);
    const packed = used.map(([, value]) => Math.round(value * 255 / sum));
    packed[0] += 255 - packed.reduce((total, value) => total + value, 0);
    for (const [j, [bone]] of used.entries()) { joints[i * 4 + j] = bone; weights[i * 4 + j] = packed[j]; }
  }
  return { joints, weights };
}

function makeSleeveSource(shirt, arms) {
  const count = shirt.geometry.attributes.position.count;
  const length = count + arms.geometry.attributes.position.count;
  const join = (a, b) => ({ count: length, getComponent(i, k) {
    return (i < count ? a?.getComponent(i, k) : b?.getComponent(i - count, k)) ?? 0;
  } });
  const geometry = {
    attributes: Object.fromEntries(Object.keys(shirt.geometry.attributes).map(name => [
      name, join(shirt.geometry.attributes[name], arms.geometry.attributes[name]),
    ])),
    getAttribute(name) { return this.attributes[name]; },
    index: { array: [...shirt.geometry.index.array, ...arms.geometry.index.array.map(i => i + count)] },
    morphAttributes: Object.fromEntries(['position', 'normal'].map(name => [
      name, source.meshes[0].primitives[1].targets.map((_, i) => join(shirt.geometry.morphAttributes[name]?.[i], arms.geometry.morphAttributes[name]?.[i])),
    ])),
  };
  return {
    geometry, matrixWorld: shirt.matrixWorld, shirtCount: count,
    getVertexPosition: (i, v) => i < count ? shirt.getVertexPosition(i, v) : arms.getVertexPosition(i - count, v),
    applyBoneTransform: (i, v) => shirt.applyBoneTransform(i, v),
  };
}

function packageGarment(spec, originalMesh, squatFit = null) {
  const mesh = spec.sleeves ? makeSleeveSource(originalMesh, baked.get(0)) : originalMesh;
  const cut = spec.sleeves ? (v, i) => i < mesh.shirtCount ? 1 : Math.min(Math.abs(v.x) - .23, (spec.sleeveEnd ?? .632) - Math.abs(v.x)) : spec.cut;
  const { vertices, indices } = topology(mesh, cut);
  const shell = buildShell(spec, mesh, vertices, indices);
  const hems = shell?.hems ?? 0;
  assert.ok(indices.length > 1000, `Invalid ${spec.id} topology`);
  const Index = vertices.length > 65535 ? Uint32Array : Uint16Array;
  const indexComponent = Index === Uint32Array ? 5125 : 5123;
  const original = source.meshes[0].primitives[spec.source];
  const out = {
    asset: { version: '2.0', generator: 'Pose Studio wardrobe authoring' },
    scene: source.scene, scenes: source.scenes, nodes: source.nodes, skins: structuredClone(source.skins),
    materials: [{ name: spec.material, doubleSided: !spec.thickness || !!spec.rimOnly }], meshes: [], accessors: [], bufferViews: [],
    extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'],
    extras: { wardrobe: { id: spec.id, slot: spec.slot, canonicalPrimitive: spec.source, correctives: {},
      ...(spec.thickness ? { thickness: spec.thickness, hemEdges: hems } : {}) } },
  };
  const chunks = [];
  let length = 0;
  function view(values, target) {
    const bytes = Buffer.from(values.buffer, values.byteOffset, values.byteLength);
    const p = Buffer.alloc((-bytes.length) & 3);
    const id = out.bufferViews.length;
    out.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, ...(target ? { target } : {}) });
    chunks.push(bytes, p); length += bytes.length + p.length;
    return id;
  }
  function accessor(spec) { return out.accessors.push(spec) - 1; }
  const full = (data, componentType, type, target, extra = {}, count = vertices.length) => accessor({
    bufferView: view(data, target), componentType, type, count, ...extra,
  });
  const floats = (attr, width) => Float32Array.from({ length: vertices.length * width }, (_, i) => sample(attr, vertices[Math.floor(i / width)], i % width));
  const positions = floats(mesh.geometry.attributes.position, 3), normals = floats(mesh.geometry.attributes.normal, 3);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const vertex = vertices[Math.floor(i / 3)];
    if (vertex.shift) positions[i] += vertex.shift[i % 3];
    if (vertex.tangentNormal) normals[i] = vertex.tangentNormal[i % 3];
    if (vertex.inside) normals[i] = -normals[i];
    min[i % 3] = Math.min(min[i % 3], positions[i]); max[i % 3] = Math.max(max[i % 3], positions[i]);
  }
  const n = new T.Vector3();
  for (let i = 0; i < normals.length; i += 3) n.fromArray(normals, i).normalize().toArray(normals, i);
  const { joints, weights } = attributes(mesh, vertices);
  if (shell.sleeveFit) blendSleeveWeights(vertices, shell.sleeveFit, joints, weights);
  const attrs = {
    POSITION: full(positions, 5126, 'VEC3', 34962, { min, max }),
    NORMAL: full(normals, 5126, 'VEC3', 34962),
    JOINTS_0: full(joints, 5121, 'VEC4', 34962),
    WEIGHTS_0: full(weights, 5121, 'VEC4', 34962, { normalized: true }),
    _REGION: full(new Float32Array(vertices.length).fill(spec.region), 5126, 'SCALAR', 34962),
  };
  if (spec.id === 'tank') attrs._BINDING = full(Float32Array.from(vertices, v => v.binding), 5126, 'SCALAR', 34962);
  if (['tee', 'box-tee'].includes(spec.id)) {
    attrs._FINISH = full(Float32Array.from(vertices.flatMap(v => v.finish ?? [1, 1])), 5126, 'VEC2', 34962);
    // Restrict contact outlines to the rolled edge. The flat side of each band
    // already has its own stitch line, which stays visible on the white fabric.
    attrs._BINDING = full(Float32Array.from(vertices, v =>
      v.finish ? 1 - ease(Math.min(...v.finish) / .008) : 0), 5126, 'SCALAR', 34962);
  }
  const sourceDqs = mesh.geometry.getAttribute('_dqs');
  if (sourceDqs) attrs._DQS = full(floats(sourceDqs, 1), 5126, 'SCALAR', 34962);
  const idx = full(Index.from(indices), indexComponent, 'SCALAR', 34963, {}, indices.length);
  out.skins[0].inverseBindMatrices = full(Float32Array.from(inverseBind.array), 5126, 'MAT4', undefined, {}, inverseBind.count);

  const deltaIds = new Map();
  const morphAccess = (kind, k, sourceIds) => {
    const { corr: hips, corrK: knees } = source.extras.jointFix;
    const pantsFit = spec.trouserFit && kind === 'POSITION';
    const hipTarget = pantsFit ? hips.targets[k - (hips.offset ?? 0)] : null;
    const kneeTarget = pantsFit ? knees.targets[k - knees.offset] : null;
    const sculpt = squatFit && squatSlot(hips.targets[k - (hips.offset ?? 0)]) ? squatFit[kind] : null;
    const fit = hipTarget || kneeTarget;
    const key = fit || sculpt ? `pants:${kind}:${k}` : spec.sleeves ? `${kind}:${sourceIds.join(':')}` : sourceIds[0];
    if (deltaIds.has(key)) return deltaIds.get(key);
    const descriptor = { componentType: 5126, count: vertices.length, type: 'VEC3' };
    if (kind === 'POSITION') { descriptor.min = [0, 0, 0]; descriptor.max = [0, 0, 0]; }
    const hasSource = sourceIds.some(id => source.accessors[id]?.bufferView != null || source.accessors[id]?.sparse);
    if (fit || sculpt || hasSource) {
      const deltas = fit || hasSource ? floats(mesh.geometry.morphAttributes[kind.toLowerCase()][k], 3) : new Float32Array(vertices.length * 3);
      if (kneeTarget) softenTrouserKnee(deltas, shell.fitSurface);
      if (kind === 'POSITION' && shell.sleeveFit) softenSleeveMotion(deltas, vertices, shell.sleeveFit);
      const croppedBend = kneeTarget && spec.id === 'barrel-pants'
        ? croppedKneeScale(knees.flex[kneeTarget.fi]) : 1;
      const changed = [], sampleValues = [];
      for (let i = 0; i < deltas.length; i += 3) {
        const vertex = vertices[i / 3];
        const sign = kind === 'NORMAL' && vertex.inside ? -1 : 1;
        const adjust = hipTarget ? bentThighEase(vertex.fitPoint, hipTarget, shell.inverse)
          : kneeTarget ? bentKneeEase(vertex.fitPoint, kneeTarget, knees.flex[kneeTarget.fi], shell.inverse) : null;
        const a = ((deltas[i] + (sculpt?.[i] ?? 0)) * sign + (adjust?.x ?? 0)) * croppedBend;
        const b = ((deltas[i + 1] + (sculpt?.[i + 1] ?? 0)) * sign + (adjust?.y ?? 0)) * croppedBend;
        const c = ((deltas[i + 2] + (sculpt?.[i + 2] ?? 0)) * sign + (adjust?.z ?? 0)) * croppedBend;
        if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) < 1e-7) continue;
        changed.push(i / 3); sampleValues.push(a, b, c);
        if (kind === 'POSITION') for (const [k, v] of [a, b, c].entries()) {
          descriptor.min[k] = Math.min(descriptor.min[k], v); descriptor.max[k] = Math.max(descriptor.max[k], v);
        }
      }
      if (changed.length) {
        const fits = sampleValues.every(value => Math.abs(value) <= 1);
        const data = fits ? Int16Array.from(sampleValues, value => Math.round(value * 32767)) : Float32Array.from(sampleValues);
        if (fits) {
          descriptor.componentType = 5122;
          descriptor.normalized = true;
          if (kind === 'POSITION') {
            descriptor.min = descriptor.min.map(value => Math.round(value * 32767));
            descriptor.max = descriptor.max.map(value => Math.round(value * 32767));
          }
        }
        descriptor.sparse = { count: changed.length,
          indices: { bufferView: view(Index.from(changed)), componentType: indexComponent },
          values: { bufferView: view(data) },
        };
      }
    }
    const id = accessor(descriptor); deltaIds.set(key, id); return id;
  };
  const targets = original.targets.map((target, k) => {
    const sleeve = spec.sleeves ? source.meshes[0].primitives[0].targets[k] : null;
    const kinds = new Set([...Object.keys(target), ...Object.keys(sleeve || {})]);
    if (squatFit && squatSlot(source.extras.jointFix.corr.targets[k])) kinds.add('NORMAL');
    return Object.fromEntries([...kinds].map(kind => [kind, morphAccess(kind, k, sleeve ? [target[kind], sleeve[kind]] : [target[kind]])]));
  });
  out.meshes.push({ name: spec.name, weights: new Array(targets.length).fill(0), extras: source.meshes[0].extras,
    primitives: [{ attributes: attrs, indices: idx, material: 0, targets }],
  });
  for (const [name, correction] of Object.entries(source.extras.jointFix)) {
    const relevant = [spec.source, ...(spec.sleeves ? [0] : [])].some(p => correction?.prim === p || correction?.prims?.includes(p));
    if (!Array.isArray(correction?.targets) || !relevant) continue;
    const { prims, ...definition } = correction;
    out.extras.wardrobe.correctives[name] = { ...definition, prim: 0 };
  }

  out.buffers = [{ byteLength: length }];
  const json = Buffer.from(JSON.stringify(out));
  const pad = Buffer.alloc((-json.length) & 3, 32);
  const head = Buffer.alloc(20), bin = Buffer.alloc(8);
  head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + pad.length + length, 8);
  head.writeUInt32LE(json.length + pad.length, 12); head.write('JSON', 16);
  bin.writeUInt32LE(length); bin.write('BIN\0', 4);
  const file = path.join(directory, spec.id + '.glb');
  const data = Buffer.concat([head, json, pad, bin, ...chunks]);
  return { file, vertices: vertices.length, triangles: indices.length / 3, hems, bytes: data.length, data };
}

fs.mkdirSync(directory, { recursive: true });
for (const id of only) assert.ok(options.some(spec => spec.id === id), `Unknown garment: ${id}`);
for (const spec of options.filter(spec => !only.length || only.includes(spec.id))) {
  const mesh = baked.get(spec.source);
  assert.equal(mesh?.material.name, spec.material);
  const first = packageGarment(spec, mesh);
  const result = spec.trouserFit ? packageGarment(spec, mesh, await bakeTrouserSquat(first.data)) : first;
  const { data, ...report } = result;
  fs.writeFileSync(report.file, data);
  console.log(JSON.stringify(report));
}
const indexPath = path.join(directory, 'index.json');
const existing = fs.existsSync(indexPath) ? JSON.parse(fs.readFileSync(indexPath, 'utf8')) : null;
const slots = Object.fromEntries(['top', 'bottom'].map(slot => {
  const base = options.filter(x => x.slot === slot).map(({ id, name }) => ({ id, name, file: id + '.glb' }));
  const seen = new Set(base.map(x => x.id));
  const extra = (existing?.slots?.[slot] || []).filter(x => x?.id && !seen.has(x.id));
  return [slot, [...base, ...extra]];
}));
slots.footwear = existing?.slots?.footwear?.length ? existing.slots.footwear : [{ id: 'low-sneakers', name: '复古低帮运动鞋', file: 'low-sneakers.glb' }];
fs.writeFileSync(indexPath, JSON.stringify({
  body: 'body.glb', next3: existing?.next3, slots,
  defaults: { top: 'tank', bottom: 'shorts', footwear: 'none' },
}, null, 2) + '\n');
