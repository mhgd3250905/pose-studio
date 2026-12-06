// GLB 读写（解 EXT_meshopt_compression）+ CPU 线性蒙皮工具
import fs from 'node:fs';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export async function readGlb(file) {
  await MeshoptDecoder.ready;
  const b = fs.readFileSync(file);
  const jl = b.readUInt32LE(12); const json = JSON.parse(b.subarray(20, 20 + jl).toString());
  const bin = b.subarray(20 + jl + 8);   // BIN chunk (buffer 0)
  // 解压每个 bufferView 到独立 Uint8Array
  const views = json.bufferViews.map(bv => {
    const ext = bv.extensions?.EXT_meshopt_compression;
    if (ext) {
      const src = bin.subarray(ext.byteOffset || 0, (ext.byteOffset || 0) + ext.byteLength);
      const out = new Uint8Array(ext.count * ext.byteStride);
      MeshoptDecoder.decodeGltfBuffer(out, ext.count, ext.byteStride, new Uint8Array(src), ext.mode, ext.filter || 'NONE');
      return out;
    }
    if (bv.buffer !== 0) throw Error('fallback buffer view w/o meshopt');
    return new Uint8Array(bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength));
  });
  return { json, views };
}

// 读 accessor → {arr(Float32 归一化后), n, k, raw}
export function acc(g, i) {
  const a = g.json.accessors[i], bv = g.json.bufferViews[a.bufferView], v = g.views[a.bufferView];
  const T = CT[a.componentType], k = NC[a.type], es = T.BYTES_PER_ELEMENT, stride = bv.byteStride || k * es, off = a.byteOffset || 0;
  const dv = new DataView(v.buffer, v.byteOffset, v.byteLength);
  const out = new Float64Array(a.count * k);
  const rd = { 5120: (o) => dv.getInt8(o), 5121: (o) => dv.getUint8(o), 5122: (o) => dv.getInt16(o, true), 5123: (o) => dv.getUint16(o, true), 5125: (o) => dv.getUint32(o, true), 5126: (o) => dv.getFloat32(o, true) }[a.componentType];
  const nm = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] : 1;
  for (let i2 = 0; i2 < a.count; i2++) for (let c = 0; c < k; c++) { let x = rd(off + i2 * stride + c * es) / nm; if (a.normalized && x < -1) x = -1; out[i2 * k + c] = x; }
  return { arr: out, n: a.count, k, a };
}

// 按 GLB 写出：所有 bufferView 不压缩，放进同一个 buffer；保留 KHR_mesh_quantization
export function writeGlb(file, json, views) {
  const parts = []; let off = 0;
  const j = structuredClone(json);
  j.bufferViews = j.bufferViews.map((bv, i) => { const v = views[i]; const pad = (4 - (off % 4)) % 4; if (pad) { parts.push(new Uint8Array(pad)); off += pad; }
    const nb = { buffer: 0, byteOffset: off, byteLength: v.byteLength }; if (bv.byteStride) nb.byteStride = bv.byteStride; if (bv.target) nb.target = bv.target; parts.push(v); off += v.byteLength; return nb; });
  const pad = (4 - (off % 4)) % 4; if (pad) { parts.push(new Uint8Array(pad)); off += pad; }
  j.buffers = [{ byteLength: off }];
  j.extensionsUsed = (j.extensionsUsed || []).filter(e => e !== 'EXT_meshopt_compression');
  j.extensionsRequired = (j.extensionsRequired || []).filter(e => e !== 'EXT_meshopt_compression');
  if (!j.extensionsUsed.length) delete j.extensionsUsed; if (!j.extensionsRequired.length) delete j.extensionsRequired;
  let js = Buffer.from(JSON.stringify(j)); const jp = (4 - (js.length % 4)) % 4; js = Buffer.concat([js, Buffer.alloc(jp, 0x20)]);
  const bin = Buffer.concat(parts.map(p => Buffer.from(p.buffer, p.byteOffset, p.byteLength)));
  const total = 12 + 8 + js.length + 8 + bin.length; const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(bin.length, 0); c2.write('BIN\0', 4);
  fs.writeFileSync(file, Buffer.concat([h, c1, js, c2, bin]));
}

// 把 skin mesh 读成 CPU 结构：每个 primitive {pos, nrm, J, W, idx}
export function meshData(g) {
  const m = g.json.meshes[0];
  return m.primitives.map((p, pi) => ({ pi, mat: g.json.materials[p.material]?.name, pos: acc(g, p.attributes.POSITION), J: acc(g, p.attributes.JOINTS_0), W: acc(g, p.attributes.WEIGHTS_0), idx: acc(g, p.indices), reg: p.attributes._REGION != null ? acc(g, p.attributes._REGION) : null }));
}

// 骨骼名、IBM、静止位置（世界）
export function rig(g) {
  const sk = g.json.skins[0]; const names = sk.joints.map(i => g.json.nodes[i].name);
  const ibm = acc(g, sk.inverseBindMatrices).arr;
  // E2：上臂扭转辅助骨是 xxUpperArm 节点的子节点（translation = 相对父节点，无旋转）；其余节点都在场景根、translation = 世界位置。静止世界位置 = 沿父链累加平移。
  const par = new Map(); g.json.nodes.forEach((nd, i) => (nd.children || []).forEach(c => par.set(c, i)));
  const wpos = i => { const t = (g.json.nodes[i].translation || [0, 0, 0]).slice(); let p = par.get(i); while (p != null) { const tp = g.json.nodes[p].translation || [0, 0, 0]; t[0] += tp[0]; t[1] += tp[1]; t[2] += tp[2]; p = par.get(p); } return t; };
  const rest = sk.joints.map(wpos);
  return { names, ibm, rest };
}
// v_world_rest = Rest_b * IBM_b * v   (Rest_b = 平移)
export function restPos(R, p) {
  const n = p.pos.n, out = new Float64Array(n * 3), M = R.ibm, t = R.rest[0];
  for (let i = 0; i < n; i++) { const x = p.pos.arr[3 * i], y = p.pos.arr[3 * i + 1], z = p.pos.arr[3 * i + 2];
    out[3 * i] = M[0] * x + M[4] * y + M[8] * z + M[12] + t[0]; out[3 * i + 1] = M[1] * x + M[5] * y + M[9] * z + M[13] + t[1]; out[3 * i + 2] = M[2] * x + M[6] * y + M[10] * z + M[14] + t[2]; }
  return out;
}
