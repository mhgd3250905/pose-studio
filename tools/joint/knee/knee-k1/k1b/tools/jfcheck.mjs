// jointfix.js 安装逻辑的 Node 检查（不开浏览器）：GLTFLoader.parse 读 glb → installJointFix（假 renderer）→
//   每个几何保留的 morph 段、corrK/corr/corrE 写入 morphTargetInfluences 的位置，并与 CPU rig（lib/rig.mjs）同一姿势的裤子/皮肤顶点比对（three getVertexPosition = 蒙皮+morph）。
import fs from 'node:fs'; import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { installJointFix } from '../site/jointfix.js';
import { loadModel, skinAll, T } from '../lib/rig.mjs';
globalThis.self = globalThis; globalThis.window = globalThis; globalThis.createImageBitmap = undefined; globalThis.document = { createElementNS: () => ({ style: {} }) };
const F = process.argv[2]; const buf = fs.readFileSync(F); const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
const jl = buf.readUInt32LE(12); const json = JSON.parse(buf.subarray(20, 20 + jl));
const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
const gltf = await new Promise((res, rej) => L.parse(ab, '', res, rej));
const skinned = []; const bones = {}; gltf.scene.traverse(o => { if (o.isSkinnedMesh) skinned.push(o); if (o.isBone) bones[o.name] = o; });
const jf = installJointFix({ bones, renderer: { render() {} }, skinned, json });
console.log('info', JSON.stringify(jf.info));
for (const m of skinned) console.log(m.material.name, m.geometry.attributes.position.count, 'morph', m.geometry.morphAttributes.position?.length || 0);
const M = await loadModel(F);
const qE = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ'));
const poses = [{ leftShin: qE(60, 0, 0), rightShin: qE(150, 0, 0) }, { leftShin: qE(0, 0, 0), rightShin: qE(0, 0, 0) }];
for (const P of poses) { for (const b of Object.values(bones)) b.quaternion.copy(M.R.names.includes(b.name) ? b.quaternion : b.quaternion); 
  // 静止姿势复位
  gltf.scene.traverse(o => { if (o.isBone && o.userData.__q0) o.quaternion.copy(o.userData.__q0); else if (o.isBone) o.userData.__q0 = o.quaternion.clone(); });
  for (const [k, q] of Object.entries(P)) bones[k].quaternion.copy(q);
  jf.update(); gltf.scene.updateMatrixWorld(true);
  { const m = skinned.find(s => s.material.name === 'pants'); const inf = m.morphTargetInfluences; console.log('inf', inf.map((x, i) => x ? i + ':' + x.toFixed(3) : null).filter(Boolean).join(' ')); console.log('wK idx', (jf.corrWeightsK() || []).map((x, i) => x ? i + ':' + x.toFixed(3) : null).filter(Boolean).join(' '));
    const v = new THREE.Vector3(); let mx = 0, at = -1; const D = m.geometry.morphAttributes.position; for (let i = 0; i < m.geometry.attributes.position.count; i++) { let s2 = 0; for (let k = 18; k < D.length; k++) s2 += Math.abs(D[k].getX(i)) * inf[k]; if (s2 > mx) { mx = s2; at = i; } } console.log('max morph x contrib', mx, 'at', at); }
  console.log('wK', (jf.corrWeightsK() || []).map(x => +x.toFixed(3)).filter(x => x).length, 'nonzero; wE nonzero', (jf.corrWeightsE() || []).filter(x => x).length);
  const Lq = {}; for (const [k, q] of Object.entries(P)) Lq[k] = new T.Quaternion(q.x, q.y, q.z, q.w);
  const root = bones.pelvis; const pp = new THREE.Vector3(); root.getWorldPosition(pp);
  const { out } = skinAll(M, Lq, pp.toArray(), { mask: M.dqsMask, prims: [0, 2] });
  for (const [pi, mat, cnt] of [[2, 'pants', M.P[2].pos.n], [0, 'skin', M.P[0].pos.n]]) { const m = skinned.find(s => s.material.name === mat && s.geometry.attributes.position.count === cnt); const v = new THREE.Vector3(); let mx = 0;
    const TH = new Float32Array(cnt * 3); for (let i = 0; i < cnt; i++) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); TH[3*i] = v.x; TH[3*i+1] = v.y; TH[3*i+2] = v.z; const d = Math.hypot(v.x - out[pi][3*i], v.y - out[pi][3*i+1], v.z - out[pi][3*i+2]); mx = Math.max(mx, d); }
    if (process.env.DUMP) { fs.writeFileSync(`${process.env.DUMP}-${poses.indexOf(P)}-${mat}-three.bin`, Buffer.from(TH.buffer)); fs.writeFileSync(`${process.env.DUMP}-${poses.indexOf(P)}-${mat}-cpu.bin`, Buffer.from(Float32Array.from(out[pi]).buffer)); }
    console.log(mat, 'three vs CPU rig 最大差 mm', (mx * 1000).toFixed(3)); } }
{ const m = skinned.find(s => s.material.name === 'pants'); const inf = m.morphTargetInfluences; console.log('pants inf len', inf.length, 'nonzero idx', inf.map((x, i) => x ? i + ':' + x.toFixed(3) : null).filter(Boolean).join(' '), 'relative', m.geometry.morphTargetsRelative);
  console.log('wK', (jf.corrWeightsK() || []).map((x, i) => x ? i + ':' + x.toFixed(3) : null).filter(Boolean).join(' '));
  // 只看裤子：three 去掉 morph 的位置差 vs CPU 不加修正
  const v = new THREE.Vector3(); const i0 = 1000; }
{ const m = skinned.find(s => s.material.name === 'pants'); const D = m.geometry.morphAttributes.position; let mx = 0, mxe = 0, at;
  for (let k = 0; k < (M.corrK ? 30 : 0); k++) { const C = M.corrK.D[k]; const A = D[18 + k]; for (let i = 0; i < A.count; i++) for (let c = 0; c < 3; c++) { const d = Math.abs(A.getComponent(i, c) - C[3*i+c]); if (d > mx) { mx = d; at = [k, i, c, A.getComponent(i, c), C[3*i+c]]; } } }
  console.log('knee morph three vs CPU max diff', mx, at);
  let mh = 0; for (let k = 0; k < 18; k++) { const C = M.corr.D[k]; const A = D[k]; for (let i = 0; i < A.count; i += 3) mh = Math.max(mh, Math.abs(A.getX(i) - C[3*i])); } console.log('hip morph diff', mh); }
