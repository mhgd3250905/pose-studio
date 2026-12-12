// node tools/wardrobe/next-outfit.mjs
// Rest-space tailoring for Next. Keep base slots, stitches, seam duplicates,
// skinning, material roles and the original angle-driven corrections intact.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Vector3 } from '../../site/vendor/three.module.min.js';

const source = new URL('../../site/model/wardrobe/', import.meta.url);
const dest = new URL('next/', source);
export const ramp = (x, lo, hi) => {
  const u = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return u * u * (3 - 2 * u);
};
export const band = (x, a, b, c, d) => ramp(x, a, b) * (1 - ramp(x, c, d));
export const bell = (x, mean, width) => Math.exp(-(((x - mean) / width) ** 2));

// All lengths below are millimetres in the standing T pose. One continuous
// map across main cloth, seams and bindings keeps their shared edges aligned.
function pattern(id, x, y, z) {
  const side = Math.sign(x), ax = Math.abs(x);
  if (id === 'shorts' || id === 'barrel-pants') {
    const shorts = id === 'shorts';
    const ease = 1 - ramp(y, shorts ? 605 : 620, 766);
    const lower = 1 - ramp(y, 245, 405);
    const waist = ramp(y, 860, 990);
    const center = 83, offset = ax - center;
    const outer = ramp(offset, -20, 35);
    const bow = bell(y, 435, 175);
    const width = shorts ? .065 + .062 * outer : .155 + .10 * lower + .024 * bow + outer * (.066 + .129 * bow);
    // Taper each leg independently, preserving the inside seam at the rise.
    const dx = -offset * width * ease * ramp(ax, 0, 25) - 3.5 * waist * Math.tanh(ax / 100);
    const centerZ = shorts ? 6 : -17 + 29 * ramp(y, 320, 645);
    const depth = shorts ? .143 : .147 + .08 * bell(y, 492, 115) + .086 * lower;
    const dz = -(z - centerZ) * depth * ease - 3.2 * waist * Math.tanh(z / 75);
    const dy = shorts ? (49 + 4 * ramp(ax, 125, 175)) * (1 - ramp(y, 556, 756)) : 0;
    return new Vector3(x + side * dx, y + dy, z + dz);
  }
  const tank = id === 'tank';
  const waist = band(y, 970, 1065, 1140, 1260);
  const front = ramp(z, 35, 100);
  const back = 1 - ramp(z, -78, -15);
  const blade = band(ax, 21, 77, 148, 205) * band(y, 1220, 1330, 1390, 1455) * back;
  const pec = bell(ax, 77, 65) * bell(y, 1300, 65) * front;
  const hem = 1 - ramp(y, 1010, 1180);
  let dx = -(waist * (tank ? 13 : 5) + hem * (tank ? 9 : 2)) * Math.tanh(ax / 96);
  let dy = 0;
  let dz = -(waist * (tank ? 12 : 6) + hem * (tank ? 8 : 1)) * Math.tanh((z - 12) / 67);
  // Back release over the moving scapula, kept off the collar and sleeve.
  dx += blade;
  dz += 6 * pec - (tank ? 10 : 3) * blade;
  dy += (tank ? 3 : 1) * blade;
  if (tank) {
    // Let the centre-back panel fall over the raised, folded waistband.
    dz -= 20 * hem * back * (1 - ramp(ax, 43, 135));
  } else {
    const cuff = ramp(ax, 298, 398);
    const collar = (1 - ramp(ax, 35, 111)) * band(y, 1300, 1360, 1402, 1452) * front;
    // Open the neck slightly, roll the shoulder into the sleeve and keep the
    // cuff's existing sewn finish while reducing its radius around the arm.
    dx += 2.3 * collar * Math.tanh(ax / 44) - 9 * cuff;
    const opening = .048 - .090 * bell(ax, 373, 24);
    dy -= 5 * collar + 3 * bell(ax, 247, 60) * ramp(y, 1350, 1435) + opening * (y - 1352) * cuff;
    dz -= opening * (z + 12) * cuff;
  }
  return new Vector3(x + side * dx, y + dy, z + dz);
}

export function tailor(id, { source, dest, pattern, fit, legY, binding }) {
  const file = id + '.glb';
  const bytes = fs.readFileSync(new URL(file, source));
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  const jsonEnd = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString('utf8', 20, jsonEnd));
  const bin = bytes.subarray(jsonEnd + 8);
  const floats = (index, type = 'VEC3') => {
    const a = doc.accessors[index], v = doc.bufferViews[a.bufferView];
    assert.ok(a.componentType === 5126 && a.type === type && !v.byteStride && !a.sparse && v.buffer === 0);
    return new Float32Array(bin.buffer, bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0), a.count * (type === 'MAT4' ? 16 : type === 'VEC2' ? 2 : 3));
  };
  const skin = doc.skins[0], bind = floats(skin.inverseBindMatrices, 'MAT4');
  const pelvis = doc.nodes[skin.joints[0]];
  assert.equal(pelvis.name, 'pelvis');
  assert.ok(bind[0] > 0 && bind[0] === bind[5] && bind[5] === bind[10]);
  const scale = bind[0] * 1000;
  const origin = new Vector3(...pelvis.translation).add(new Vector3().fromArray(bind, 12)).multiplyScalar(1000);
  for (const { attributes } of doc.meshes[0].primitives) {
    if (binding && attributes._FINISH != null) {
      const edgeDistance = floats(attributes._FINISH, 'VEC2');
      for (let i = 0; i < edgeDistance.length; i++) edgeDistance[i] *= binding[i % 2];
    }
    const pos = floats(attributes.POSITION), normal = floats(attributes.NORMAL);
    const lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
    for (let i = 0; i < pos.length; i += 3) {
      const { x, y, z } = new Vector3().fromArray(pos, i).multiplyScalar(scale).add(origin);
      const q = pattern(id, x, y, z);
      // Transform the authored smooth normal by the cofactor of the local
      // differential instead of introducing a hard edge at every split seam.
      const a = pattern(id, x + .01, y, z).sub(q);
      const b = pattern(id, x, y + .01, z).sub(q);
      const c = pattern(id, x, y, z + .01).sub(q);
      const n = b.clone().cross(c).multiplyScalar(normal[i])
        .addScaledVector(c.clone().cross(a), normal[i + 1])
        .addScaledVector(a.clone().cross(b), normal[i + 2]);
      assert.ok(n.lengthSq() > 1e-14 && a.dot(b.cross(c)) > 0, 'Degenerate or inverted cut');
      n.normalize().toArray(normal, i);
      q.sub(origin).divideScalar(scale).toArray(pos, i);
      q.fromArray(pos, i);
      lo.min(q); hi.max(q);
    }
    Object.assign(doc.accessors[attributes.POSITION], { min: lo.toArray(), max: hi.toArray() });
  }
  const meta = doc.extras.wardrobe;
  assert.equal(meta.id, id);
  meta.fit = fit;
  if (legY != null) meta.legY = legY;
  const json = Buffer.from(JSON.stringify(doc)), padding = Buffer.alloc(-json.length & 3, 32);
  const header = Buffer.from(bytes.subarray(0, 20));
  header.writeUInt32LE(28 + json.length + padding.length + bin.length, 8);
  header.writeUInt32LE(json.length + padding.length, 12);
  const output = new URL(file, dest);
  fs.writeFileSync(output, Buffer.concat([header, json, padding, bytes.subarray(jsonEnd)]));
  console.log(fileURLToPath(output));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  fs.mkdirSync(dest, { recursive: true });
  for (const id of ['tank', 'box-tee', 'shorts', 'barrel-pants']) {
    tailor(id, { source, dest, pattern, fit: 'next', legY: id === 'shorts' ? .632 : undefined });
  }
}
