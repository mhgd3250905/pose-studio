/* jointfix.js at1+st1+nt1+sf1+f1+sa1（at1：2026-12-06 twist-fix2：+ 小腿扭转代理骨 limbTwist——足绕小腿轴的自转（滑块「足 Y」，jointtwist-limb.js，关节四元数的连续函数）分一部分给小腿：左右小腿在各 Skeleton 骨骼表里换成同名代理骨（挂真小腿骨下、位置 0、局部 = R(axis, φ)），真骨不动；φ = 0 时代理骨 = 单位，蒙皮逐位同 st1；模型无 limbTwist 时与 st1 逐行为相同）；st1（st1：2026-12-06 spine-twist：+ 躯干扭转代理骨 spineTwist——腰椎/胸椎/胸廓的扭转（滑块 Y，jointtwist-spine.js，关节四元数的连续函数）按 share 沿脊柱链分摊：腰椎 spineLower、胸椎下段 spineUpper 在各 Skeleton 骨骼表里换成同名代理骨（挂真骨下、位置 0、局部 = R(axis, φ)），真骨本身不动；全部扭转 = 0 时代理骨 = 单位，蒙皮逐位同 nt1；模型无 spineTwist 时与 nt1 逐行为相同）；nt1（nt1：2026-12-06 neck-yaw：+ 颈扭转代理骨 neckTwist——转头扭转按 jointtwist-neck.js 的 φ（关节四元数的连续函数）分给颈段：颈骨在各 Skeleton 骨骼表里换成同名代理骨（挂真颈骨下、位置 0、局部 = R(axis, φ)），头骨/颈骨本身不动；φ = 0 时代理骨 = 单位，蒙皮逐位同 sf1；模型无 neckTwist 时与 sf1 逐行为相同）；sf1（sf1：2026-12-06 shoulder-s4 体检 #13 候选：+ 肩交叉前屈截面保持 corrSF——皮肤 prim0 + 衬衫 prim1 共用槽（POSITION only），驱动 = corrWeightsS（自带 th/ph/tw/tw0），GROUPS 末尾按 prims 加、info/return 加；模型无 corrSF 时与 f1+sa1 逐行为相同）；f1+sa1（2026-12-05 merge-a5f1 合并候选：spine-f1 的 corrSL/corrST 与 armpit-a5 a5e 的 corrSA（8bac7914）手工合并——GROUPS 末尾依次 corrSL、corrST、corrSA（按 prims 展开，fn 分别 corrWeightsSP / corrWeightsSP / corrWeightsS）、info/return 三组都加；各组与单独版逐字相同；模型无这些键时与 hs1 逐行为相同）；sa1（体检 #5 候选：+ 腋前褶顶站姿整形 corrSA——衬衫 prim1 两槽（左/右，POSITION + NORMAL），驱动 = corrWeightsS（配置复制 corrS 的 th/ph/tw/tw0/sides，targets 只取站姿结点 12.9°/107.4°））；f1（2026-12-05 spine-f1 候选：+ 脊柱屈伸修正层 corrSL（spineLower 驱动，衬衫 prim1 + 裤 prim2）/ corrST（torso 驱动，衬衫 prim1），见 jointcorr-spine.js；GROUPS 末尾按 prims 加两组、info/return 加；模型无这两组时与 hs1 逐行为相同）；hs1（2026-12-05 SS-A 候选：+ 腰缝修正 corrHS——髋 corr（r3c2，裤子槽 0–17）在衬衫|裤子腰缝同位顶点上的增量复制到衬衫 prim1 的一组新槽，驱动 = 同一 corrWeights、配置逐字段同 corr，权重与 corr 逐位相同；GROUPS 末尾加 corrHS（按 prims 展开）、info/return 加 corrHS；模型无 corrHS 时与 s3r+w2 逐行为相同）；s3r+w2（2026-12-05 合并候选：S3r（下列 s3r/s3）与 waist-w2 dee936f7 的 corrW 改动手工合并——import corrWeightsW、GROUPS 末尾加 corrW（上衣 prim1，带 NORMAL）、info/return 加 corrW；「缺 NORMAL 槽法线换全零」两边逐字相同只保留一份）；s3r（2026-12-05 S3r：corrUpdate 另取 sides[s].scap / sides[s].arm.src 骨的局部旋转（corrS3 肩胛上提渐退、corrP 手臂下垂渐退，见 jointcorr-scap.js；模型无这些键时与 s3 逐行为相同）；s3（2026-12-05 S3：+ corrS3 上臂方向×扭转驱动（θ≥50 前方躯干壁还原）、corrP 肩胛前伸/上提驱动，皮肤 prim0 + 上衣 prim1 共用槽，见 jointcorr-scap.js；+ 肩辅助骨 180° 缝：adapt.unwrap=[LIM,SEEK] 时被分摊旋转 q 沿上一帧连续展开（选与上一帧同半球的 ±q，总转角可过 180°，辅助骨 = 绕同轴转 f·α'；α'>LIM 或一步 >SEEK° 时回主值 w≥0；同 wristfix-r3 的展开规则），主值分支与 s2 逐位相同，CPU lib/rig.mjs driveJoint 同式（无状态时取主值）；模型无这些键时与 s2 逐行为相同）；s2（2026-12-05 S2：+ 肩部修正层 corrS，皮肤 prim0 + 上衣 prim1 共用同一组 morph 槽（每图元各一段，cfg.prims），按上臂方向 (θ, φ) × 扭转 ψ 连续驱动，见 jointcorr-shoulder.js；模型无 corrS 时与 h1 逐行为相同）；h1（2026-12-05 H1：+ 髋外上侧凹陷修正形状 corrA，裤子图元（与髋 corr / 膝 corrK 同一图元、不同 morph 段），按髋 屈/展 × 大腿扭转连续驱动，见 jointcorr-hipabd.js；模型无 corrA 时与 k1 逐行为相同）；k1（2026-12-04 K1：+ 膝部修正形状 corrK，裤子图元（与髋 corr 同一图元、不同 morph 段），按屈膝角 × 小腿扭转连续驱动，见 jointcorr-knee.js；同一图元多组 morph 合并保留）；e1（2026-12-04 E1：+ 肘部修正形状 corrE，皮肤图元，按屈肘角 × 旋前旋后 φ 连续驱动，见 jointcorr.js corrWeightsE；髋 corr 不变）；r3c2（2026-12-04 C2：+ 髋修正形状 PSD，见下方 3)）；r3a（2026-12-04：+ 裆部 src2 辅助骨、髋自适应过渡带 adapt）；r1（2026-12-03，model-joint-r1 候选）：coach-v6j.glb 的肩/髋关节优化运行时。
 *  1) 半跟随辅助骨驱动：xxShoulderBlendK（挂 xxScapula）、xxHipBlendK（挂 pelvis），都在关节枢轴上；
 *     每次 render 前 Blend.quaternion = slerp(I, 被分摊关节的局部旋转, f)（f = k/N，模型 extras.jointFix 里写着）。
 *     关节本身（UpperArm / Thigh）不动 → 分享码、手脚世界位置、撑地落点都不变。
 *  2) 按顶点混合的双四元数蒙皮（DQS）：模型里每个顶点带 _DQS（0..1，只在肩/髋过渡带非 0）。
 *     改写 three 的 skinbase/skinnormal/skinning 三个 shader 片段：结果 = mix(线性蒙皮, DQS, dqsW)；dqsW=0 的顶点与原来逐位相同。
 *     CPU 侧（贴地、重心、支撑面取样用的 getVertexPosition）同样改写 applyBoneTransform，与 GPU 一致。
 *  3) r3c2 修正形状（姿势空间修正形变 PSD）：模型 extras.jointFix.corr + 裤子图元的 morph targets（稀疏，绑定空间位移 + 法线增量）。
 *     每次 render 前按两侧大腿的 (屈, 展) 连续计算各形状权重（jointcorr.js，与 CPU 扫描同一函数），写进 morphTargetInfluences；
 *     屈 ≤ 60° 时权重全 0（常规站姿逐位不变）。自定义 ShaderMaterial（卡通、描边、屏幕空间描边 G 缓冲、拾取）没有 morph 片段 →
 *     把 three 的 morphtarget_pars/morphtarget/morphnormal 片段加上 #ifndef 守卫，并附到 skinning_pars/skinning/skinnormal 片段前：任何带蒙皮的着色器都同样应用一次。
 *     非裤子图元（glTF 规定同一 mesh 各图元 morph 数量相同，写的是全零 accessor）安装时去掉 morph 属性，不占显存。
 * 用法：installJointFix({ bones, renderer, skinned, json }) → null（模型没有 jointFix 时什么都不做）或 { update, info } */
import * as THREE from 'three';
import { corrWeights, corrWeightsE } from './jointcorr.js';
import { corrWeightsK } from './jointcorr-knee.js';
import { corrWeightsA } from './jointcorr-hipabd.js';
import { corrWeightsS } from './jointcorr-shoulder.js';
import { corrWeightsS3, corrWeightsP } from './jointcorr-scap.js';
import { corrWeightsW } from './jointcorr-waist.js';
import { corrWeightsSP } from './jointcorr-spine.js';
import { neckTwistAngle } from './jointtwist-neck.js';
import { spineTwistAngles } from './jointtwist-spine.js';
import { limbTwistAngle } from './jointtwist-limb.js';
// S3 180° 缝：q 的部分旋转 q^f（q.w 可 < 0，即总转角 α' ∈ (180°, 360°)，绕同一轴转 f·α'）；q.w ≥ 0 时调用方仍用 slerp(I,q,f)（逐位同 s2）
const powQ = (q, f, out) => { const v = Math.hypot(q.x, q.y, q.z); if (v < 1e-12) return out.identity(); const a = 2 * Math.atan2(v, q.w) * f, s = Math.sin(a / 2) / v; return out.set(q.x * s, q.y * s, q.z * s, Math.cos(a / 2)); };

const DQS_PARS = /* glsl */`
#ifdef USE_SKINNING
attribute float dqsW;
vec4 jfQuat(mat3 m) {
  float t = m[0][0] + m[1][1] + m[2][2]; vec4 q;
  if (t > 0.0) { float s = 0.5 / sqrt(t + 1.0); q = vec4((m[1][2] - m[2][1]) * s, (m[2][0] - m[0][2]) * s, (m[0][1] - m[1][0]) * s, 0.25 / s); }
  else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { float s = 2.0 * sqrt(1.0 + m[0][0] - m[1][1] - m[2][2]); q = vec4(0.25 * s, (m[1][0] + m[0][1]) / s, (m[2][0] + m[0][2]) / s, (m[1][2] - m[2][1]) / s); }
  else if (m[1][1] > m[2][2]) { float s = 2.0 * sqrt(1.0 + m[1][1] - m[0][0] - m[2][2]); q = vec4((m[1][0] + m[0][1]) / s, 0.25 * s, (m[2][1] + m[1][2]) / s, (m[2][0] - m[0][2]) / s); }
  else { float s = 2.0 * sqrt(1.0 + m[2][2] - m[0][0] - m[1][1]); q = vec4((m[2][0] + m[0][2]) / s, (m[2][1] + m[1][2]) / s, 0.25 * s, (m[0][1] - m[1][0]) / s); }
  return normalize(q);
}
vec4 jfMul(vec4 a, vec4 b) { return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
void jfDQ(mat4 M, out vec4 r, out vec4 d, out float s) { s = length(M[0].xyz); r = jfQuat(mat3(M) / s); d = 0.5 * jfMul(vec4(M[3].xyz, 0.0), r); }
vec3 jfRot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
#endif
`;
const DQS_BASE = /* glsl */`
#ifdef USE_SKINNING
  float jfK = dqsW; vec4 jfR = vec4(0.0, 0.0, 0.0, 1.0), jfD = vec4(0.0); float jfS = 1.0;
  if (jfK > 0.0) {
    vec4 r0, d0, r1, d1, r2, d2, r3, d3; float s0, s1, s2, s3;
    jfDQ(boneMatX, r0, d0, s0); jfDQ(boneMatY, r1, d1, s1); jfDQ(boneMatZ, r2, d2, s2); jfDQ(boneMatW, r3, d3, s3);
    float w1 = dot(r0, r1) < 0.0 ? -skinWeight.y : skinWeight.y, w2 = dot(r0, r2) < 0.0 ? -skinWeight.z : skinWeight.z, w3 = dot(r0, r3) < 0.0 ? -skinWeight.w : skinWeight.w;
    vec4 br = skinWeight.x * r0 + w1 * r1 + w2 * r2 + w3 * r3, bd = skinWeight.x * d0 + w1 * d1 + w2 * d2 + w3 * d3;
    float bl = length(br); jfR = br / bl; jfD = bd / bl; jfS = s0;
  }
#endif
`;
const DQS_NORMAL_TAIL = /* glsl */`
#ifdef USE_SKINNING
  if (jfK > 0.0) { vec3 nB = normalize((bindMatrix * vec4(jfNrm0, 0.0)).xyz); vec3 nD = (bindMatrixInverse * vec4(jfRot(jfR, nB), 0.0)).xyz; objectNormal = normalize(mix(normalize(objectNormal), normalize(nD), jfK)); }
#endif
`;
const DQS_POS_TAIL = /* glsl */`
#ifdef USE_SKINNING
  if (jfK > 0.0) { vec3 p = skinVertex.xyz * jfS; vec3 pD = jfRot(jfR, p) + 2.0 * (jfR.w * jfD.xyz - jfD.w * jfR.xyz + cross(jfR.xyz, jfD.xyz)); transformed = mix(transformed, (bindMatrixInverse * vec4(pD, 1.0)).xyz, jfK); }
#endif
`;
let mpatched = false;
function patchMorphChunks() { // r3c2：守卫 + 附到蒙皮片段前（标准材质原位置先展开、定义守卫宏；自定义 ShaderMaterial 由蒙皮片段带入）——每个着色器只展开一次
  if (mpatched) return; mpatched = true; const C = THREE.ShaderChunk; const g = (m, b) => `\n#ifndef ${m}\n#define ${m}\n${b}\n#endif\n`;
  C.morphtarget_pars_vertex = g('JF_MORPH_PARS', C.morphtarget_pars_vertex); C.morphtarget_vertex = g('JF_MORPH_POS', C.morphtarget_vertex); C.morphnormal_vertex = g('JF_MORPH_NRM', C.morphnormal_vertex);
  C.skinning_pars_vertex = C.morphtarget_pars_vertex + C.skinning_pars_vertex; C.skinnormal_vertex = C.morphnormal_vertex + C.skinnormal_vertex; C.skinning_vertex = C.morphtarget_vertex + C.skinning_vertex;
}
let patched = false;
function patchChunks() {
  if (patched) return; patched = true; const C = THREE.ShaderChunk;
  C.skinning_pars_vertex = C.skinning_pars_vertex + DQS_PARS;
  C.skinbase_vertex = C.skinbase_vertex + DQS_BASE;
  if (!C.skinnormal_vertex.includes('objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;')) throw Error('three skinnormal_vertex 片段与预期不符');
  C.skinnormal_vertex = C.skinnormal_vertex.replace('#ifdef USE_SKINNING', '#ifdef USE_SKINNING\n\tvec3 jfNrm0 = objectNormal;') + DQS_NORMAL_TAIL;
  C.skinning_vertex = C.skinning_vertex + DQS_POS_TAIL;
}
// ---- CPU：与 shader 同一算法 ----
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _v = new THREE.Vector3(), _l = new THREE.Vector3(), _si = new THREE.Vector4(), _sw = new THREE.Vector4();
const _r = new THREE.Matrix4();
function dqOf(M, out) { const e = M.elements; const s = Math.hypot(e[0], e[1], e[2]); const t = [e[12], e[13], e[14]]; _r.copy(M); const me = _r.elements; for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) me[k] /= s; me[12] = me[13] = me[14] = 0;
  _q.setFromRotationMatrix(_r).normalize();
  out.r = [_q.x, _q.y, _q.z, _q.w]; const [x, y, z, w] = out.r; // d = 0.5 * (t,0) * r
  out.d = [0.5 * (t[0] * w + t[1] * z - t[2] * y), 0.5 * (-t[0] * z + t[1] * w + t[2] * x), 0.5 * (t[0] * y - t[1] * x + t[2] * w), -0.5 * (t[0] * x + t[1] * y + t[2] * z)]; out.s = s; return out; }
function cpuPatch(mesh) {
  const g = mesh.geometry, A = g.attributes.dqsW; if (!A || mesh.__jfCpu) return; mesh.__jfCpu = true;
  const orig = mesh.applyBoneTransform.bind(mesh); const tmp = [{}, {}, {}, {}];
  mesh.applyBoneTransform = function (index, vector) {
    const k = A.getX(index); if (!(k > 0)) return orig(index, vector);
    _p.copy(vector).applyMatrix4(this.bindMatrix); orig(index, _l.copy(vector));
    _si.fromBufferAttribute(g.attributes.skinIndex, index); _sw.fromBufferAttribute(g.attributes.skinWeight, index);
    const br = [0, 0, 0, 0], bd = [0, 0, 0, 0]; let r0 = null, s = 1;
    for (let i = 0; i < 4; i++) { const w = _sw.getComponent(i); const b = _si.getComponent(i); _m.multiplyMatrices(this.skeleton.bones[b].matrixWorld, this.skeleton.boneInverses[b]); const Q = dqOf(_m, tmp[i]);
      if (!r0) { r0 = Q.r; s = Q.s; } const sg = (r0[0] * Q.r[0] + r0[1] * Q.r[1] + r0[2] * Q.r[2] + r0[3] * Q.r[3]) < 0 ? -w : w; for (let e = 0; e < 4; e++) { br[e] += sg * Q.r[e]; bd[e] += sg * Q.d[e]; } }
    const bl = Math.hypot(...br); for (let e = 0; e < 4; e++) { br[e] /= bl; bd[e] /= bl; }
    _p.multiplyScalar(s).applyQuaternion(_q.set(br[0], br[1], br[2], br[3]));
    const [qx, qy, qz, qw] = br, [ex, ey, ez, ew] = bd;
    _p.x += 2 * (qw * ex - ew * qx + (qy * ez - qz * ey)); _p.y += 2 * (qw * ey - ew * qy + (qz * ex - qx * ez)); _p.z += 2 * (qw * ez - ew * qz + (qx * ey - qy * ex));
    _p.applyMatrix4(this.bindMatrixInverse); return vector.copy(_l).lerp(_p, k);
  };
}
export function installJointFix({ bones, renderer, skinned, json }) {
  const cfg = json?.extras?.jointFix; if (!cfg) return null;
  const H = cfg.helpers.filter(h => bones[h.name] && bones[h.src] && bones[h.parent] && (!h.src2 || bones[h.src2]));
  for (const h of H) if (bones[h.name].parent !== bones[h.parent]) bones[h.parent].attach(bones[h.name]);
  const I = new THREE.Quaternion(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  // r3a 自适应过渡带：摆角 θ（大腿轴静止方向 d0 与当前方向夹角，不含扭转）→ β = clamp(c·θ/span, bmin, 1)，第 k 节份额 f = clamp((x_k − (1−β))/β, 0, 1)。
  //   凹侧雅可比 1 − θ/(β·span) > 0 ⇔ β > θ/span：小角度过渡带贴近大腿（小腹不跟动），深屈/大外展时展开到全角宽（不翻折）。连续、不按姿势开关。
  const AD = cfg.adapt ? Object.entries(cfg.adapt).filter(([, a]) => bones[a.src]).map(([k, a]) => ({ k, a, d0: new THREE.Vector3(...a.d0) })) : []; const beta = {}, dv = new THREE.Vector3(), ADK = Object.fromEntries(AD.map(A => [A.k, A])), sw = new THREE.Quaternion(), tw = new THREE.Quaternion(), tw2 = new THREE.Quaternion();
  // S3 连续展开状态：每个带 unwrap 的 adapt 源骨记上一帧所用的 ±q；UQ[src] = 本帧展开后的 q（w 可 < 0）
  const UW = {}, UQ = {}, uq = new THREE.Quaternion();
  // nt1 颈扭转代理骨（同 wristfix-r3 W-A 代理骨写法）：同名、挂真颈骨下、静止局部 = 单位（boneInverse 不用改），替换各 Skeleton 里的颈骨
  const NT = cfg.neckTwist && bones[cfg.neckTwist.src] && bones[cfg.neckTwist.dst] ? cfg.neckTwist : null; let ntPx = null, ntSk = 0; const ntAx = NT ? new THREE.Vector3(...NT.axis) : null, ntQ = [[0, 0, 0, 1], [0, 0, 0, 1]];
  if (NT) { const nb = bones[NT.dst]; ntPx = new THREE.Bone(); ntPx.name = nb.name; ntPx.userData.neckTwistProxy = true; nb.add(ntPx); ntPx.updateMatrixWorld(true);
    const sks = new Set(skinned.map(m => m.skeleton).filter(Boolean)); for (const sk of sks) { const i = sk.bones.indexOf(nb); if (i >= 0) { sk.bones[i] = ntPx; ntSk++; } } }
  let ntPhi = 0;
  // st1 躯干扭转代理骨（同 nt1 写法）：cfg.spineTwist.bones = [腰椎, 胸椎下段, 胸廓]，前两根各换一个同名代理骨（挂真骨下、静止局部 = 单位）
  const STC = cfg.spineTwist && cfg.spineTwist.bones.every(n => bones[n]) ? cfg.spineTwist : null; const stPx = [], stQ = {}, stAx = STC ? new THREE.Vector3(...STC.axis) : null; let stPhi = [0, 0], stSk = 0;
  if (STC) { const sks = new Set(skinned.map(m => m.skeleton).filter(Boolean)); for (const n of STC.bones.slice(0, 2)) { const rb = bones[n], px = new THREE.Bone(); px.name = rb.name; px.userData.spineTwistProxy = true; rb.add(px); px.updateMatrixWorld(true); stPx.push(px);
      for (const sk of sks) { const i = sk.bones.indexOf(rb); if (i >= 0) { sk.bones[i] = px; stSk++; } } } for (const n of STC.bones) stQ[n] = [0, 0, 0, 1]; }
  // at1 小腿扭转代理骨（同 nt1/st1 写法）：cfg.limbTwist.pairs = [{ src: 足, dst: 小腿, axis }]，每根小腿换一个同名代理骨（挂真骨下、静止局部 = 单位）
  const LTC = cfg.limbTwist ? { ...cfg.limbTwist, pairs: cfg.limbTwist.pairs.filter(p => bones[p.src] && bones[p.dst]) } : null; const ltPx = [], ltAx = [], ltPhi = [], ltQ = [[0, 0, 0, 1], [0, 0, 0, 1]]; let ltSk = 0;
  if (LTC) { const sks = new Set(skinned.map(m => m.skeleton).filter(Boolean)); for (const pr of LTC.pairs) { const rb = bones[pr.dst], px = new THREE.Bone(); px.name = rb.name; px.userData.limbTwistProxy = true; rb.add(px); px.updateMatrixWorld(true); ltPx.push(px); ltAx.push(new THREE.Vector3(...pr.axis)); ltPhi.push(0);
      for (const sk of sks) { const i = sk.bones.indexOf(rb); if (i >= 0) { sk.bones[i] = px; ltSk++; } } } }
  function update() {
    if (LTC) LTC.pairs.forEach((pr, k) => { const a = bones[pr.dst].quaternion, b = bones[pr.src].quaternion; ltQ[0][0] = a.x; ltQ[0][1] = a.y; ltQ[0][2] = a.z; ltQ[0][3] = a.w; ltQ[1][0] = b.x; ltQ[1][1] = b.y; ltQ[1][2] = b.z; ltQ[1][3] = b.w;
      const f = limbTwistAngle(LTC, pr, ltQ[0], ltQ[1]); ltPhi[k] = f; const px = ltPx[k]; if (f === 0) px.quaternion.identity(); else px.quaternion.setFromAxisAngle(ltAx[k], f); px.updateMatrixWorld(true); });
    if (ntPx) { const a = bones[NT.src].quaternion, b = bones[NT.dst].quaternion; ntQ[0][0] = a.x; ntQ[0][1] = a.y; ntQ[0][2] = a.z; ntQ[0][3] = a.w; ntQ[1][0] = b.x; ntQ[1][1] = b.y; ntQ[1][2] = b.z; ntQ[1][3] = b.w;
      ntPhi = neckTwistAngle(NT, ntQ[0], ntQ[1]); if (ntPhi === 0) ntPx.quaternion.identity(); else ntPx.quaternion.setFromAxisAngle(ntAx, ntPhi); ntPx.updateMatrixWorld(true); }
    if (STC) { for (const n of STC.bones) { const b = bones[n].quaternion, o = stQ[n]; o[0] = b.x; o[1] = b.y; o[2] = b.z; o[3] = b.w; } stPhi = spineTwistAngles(STC, stQ);
      stPx.forEach((px, k) => { if (stPhi[k] === 0) px.quaternion.identity(); else px.quaternion.setFromAxisAngle(stAx, stPhi[k]); px.updateMatrixWorld(true); }); }
    for (const A of AD) { if (!A.a.unwrap) continue; const src = A.a.src; uq.copy(bones[src].quaternion).normalize(); const P = UW[src];
      if (P) { if (uq.dot(P) < 0) uq.set(-uq.x, -uq.y, -uq.z, -uq.w); const step = 2 * Math.acos(Math.min(1, Math.abs(uq.dot(P)))) * 180 / Math.PI, al = 2 * Math.acos(Math.max(-1, Math.min(1, uq.w))) * 180 / Math.PI;
        if (step > A.a.unwrap[1] || al > A.a.unwrap[0]) { if (uq.w < 0) uq.set(-uq.x, -uq.y, -uq.z, -uq.w); } }
      else if (uq.w < 0) uq.set(-uq.x, -uq.y, -uq.z, -uq.w);
      UW[src] = (P || new THREE.Quaternion()).copy(uq); UQ[src] = UW[src]; }
    for (const A of AD) { dv.copy(A.d0).applyQuaternion(bones[A.a.src].quaternion); const th = Math.acos(Math.max(-1, Math.min(1, dv.dot(A.d0)))) * 180 / Math.PI; beta[A.k] = A.a.bmin >= 1 ? 1 : Math.min(1, Math.max(A.a.bmin, A.a.c * th / A.a.span)); }
    for (const h of H) { q.copy(bones[h.src].quaternion).normalize(); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      if (h.ad && beta[h.ad] != null) { const A = ADK[h.ad], b = beta[h.ad]; let f = b >= 1 ? h.f : Math.min(1, Math.max(0, (h.x - (1 - b)) / b));
        if (A.a.crease) { // 折缝集中：θ > k·span 时过渡带大部分保持斜率 κ = k·span/θ（不翻折），多出的转角集中到 x_c 一节（腹股沟折缝）；θ 小时 κ=1 = 线性分摊
          const th = 2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180 / Math.PI, kap = Math.min(1, A.a.k * A.a.span / Math.max(th, 1e-6)); f = kap * h.x + (1 - kap) * (h.x >= A.a.xc ? 1 : 0); }
        if (A.a.swing) { // 摆动/扭转拆分：q = swing·twist（twist 绕静止骨轴 d0），链上 swing^f·twist^f —— 摆动走最短弧，扭转只剪切不压缩
          const p = q.x * A.d0.x + q.y * A.d0.y + q.z * A.d0.z; tw.set(A.d0.x * p, A.d0.y * p, A.d0.z * p, q.w); const l = tw.length();
          if (l < 1e-8) tw.identity(); else tw.normalize(); if (tw.w < 0) tw.set(-tw.x, -tw.y, -tw.z, -tw.w);
          sw.copy(q).multiply(tw2.copy(tw).invert()); if (sw.w < 0) sw.set(-sw.x, -sw.y, -sw.z, -sw.w);
          bones[h.name].quaternion.copy(I).slerp(sw, f).multiply(tw2.copy(I).slerp(tw, f)); }
        else if (UQ[h.src] && UQ[h.src].w < 0) powQ(UQ[h.src], f, bones[h.name].quaternion); // S3：展开分支（α' > 180°）
        else bones[h.name].quaternion.copy(I).slerp(q, f); continue; }
      if (h.src2) { q2.copy(bones[h.src2].quaternion).normalize(); if (q.dot(q2) < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w); q.slerp(q2, 0.5); } // r3 裆部辅助骨：两腿平均
      bones[h.name].quaternion.copy(I).slerp(q, h.f); }
    for (const h of H) bones[h.name].updateMatrixWorld(true);
  }
  // r3c2 修正形状（髋 corr，裤子）+ E1 肘部修正形状（corrE，皮肤图元 prim0）。glTF 要求同一 mesh 各图元 morph 数相同（模型里写的是全零 accessor）：
  //   安装时每组只给自己的图元几何保留自己那一段 morph（[offset, offset+n)，按材质名 + 顶点数认图元：两个皮肤图元同名，顶点数不同），其余图元的 morph 全部去掉，不占显存。
  //   K1：同一图元可有多组（髋 corr + 膝 corrK 都在裤子上）→ 每个几何保留属于它的所有组的段，按组顺序拼接；g.base = 该组在拼接后 morph 列表里的起点。
  const GROUPS = [cfg.corr && { C: cfg.corr, fn: corrWeights }, cfg.corrE && { C: cfg.corrE, fn: corrWeightsE }, cfg.corrK && { C: cfg.corrK, fn: corrWeightsK }, cfg.corrA && { C: cfg.corrA, fn: corrWeightsA }, ...(cfg.corrS ? cfg.corrS.prims.map(pi => ({ C: cfg.corrS, fn: corrWeightsS, pi })) : []), ...(cfg.corrS3 ? cfg.corrS3.prims.map(pi => ({ C: cfg.corrS3, fn: corrWeightsS3, pi })) : []), ...(cfg.corrP ? cfg.corrP.prims.map(pi => ({ C: cfg.corrP, fn: corrWeightsP, pi })) : []), ...(cfg.corrW ? cfg.corrW.prims.map(pi => ({ C: cfg.corrW, fn: corrWeightsW, pi })) : []), ...(cfg.corrHS ? cfg.corrHS.prims.map(pi => ({ C: cfg.corrHS, fn: corrWeights, pi })) : []), ...(cfg.corrSL ? cfg.corrSL.prims.map(pi => ({ C: cfg.corrSL, fn: corrWeightsSP, pi })) : []), ...(cfg.corrST ? cfg.corrST.prims.map(pi => ({ C: cfg.corrST, fn: corrWeightsSP, pi })) : []), ...(cfg.corrSA ? cfg.corrSA.prims.map(pi => ({ C: cfg.corrSA, fn: corrWeightsS, pi })) : []), ...(cfg.corrSF ? cfg.corrSF.prims.map(pi => ({ C: cfg.corrSF, fn: corrWeightsS, pi })) : [])].filter(Boolean).map(g => { const pr = json.meshes[0].primitives[g.pi ?? g.C.prim];
    return { ...g, off: g.C.offset || 0, n: g.C.targets.length, mat: json.materials[pr.material]?.name, cnt: json.accessors[pr.attributes.POSITION].count, geom: null, base: 0, meshes: new Set(), w: new Array(g.C.targets.length).fill(0), Q: {} }; });
  const kept = new Set();
  for (const m of skinned) { const G = m.geometry; const MA = G.morphAttributes; if (!MA?.position?.length || kept.has(G)) continue;
    const gs = GROUPS.filter(g => !g.geom && m.material?.name === g.mat && G.attributes.position.count === g.cnt && MA.position.length >= g.off + g.n);
    if (gs.length) { kept.add(G); let b = 0; for (const g of gs) { g.geom = G; g.base = b; b += g.n; g.meshes.add(m); }
      const keep = gs.length === 1 && !gs[0].off && MA.position.length === gs[0].n; if (!keep) { for (const k of Object.keys(MA)) MA[k] = gs.flatMap(g => MA[k].slice(g.off, g.off + g.n)); m.updateMorphTargets(); }
      // W2：GLTFLoader 对缺 NORMAL 的槽用底法线 attribute 本身充当（相对）法线增量 → 换成全零（只在该图元有任一槽带 NORMAL 时出现；位置不变）
      if (MA.normal) { let z = null; MA.normal = MA.normal.map(a => a === G.attributes.normal ? (z ??= new THREE.BufferAttribute(new Float32Array(a.count * a.itemSize), a.itemSize)) : a); } }
    else { delete G.morphAttributes.position; delete G.morphAttributes.normal; G.morphTargetsRelative = false; m.morphTargetInfluences = undefined; m.morphTargetDictionary = undefined; } }
  for (const g of GROUPS) for (const m of skinned) if (m.geometry === g.geom) g.meshes.add(m);
  const CG = GROUPS.filter(g => g.geom); if (CG.length) patchMorphChunks();
  const CORR = CG.find(g => g.C === cfg.corr) || null;
  function corrUpdate(scene) { for (const g of CG) { for (const S of Object.values(g.C.sides)) for (const src of [S.src, S.scap, S.arm?.src]) { const b = src && bones[src]; if (b) { const q = b.quaternion; g.Q[src] = [q.x, q.y, q.z, q.w]; } } // S3r：corrS3 读本侧肩胛（scap）、corrP 读本侧上臂（arm.src），见 jointcorr-scap.js ③④
      g.w = g.fn(g.C, g.Q); if (scene) scene.traverse(o => { if (o.geometry === g.geom && o.morphTargetInfluences) g.meshes.add(o); });
      const nTot = g.geom.morphAttributes.position.length; for (const m of g.meshes) { let inf = m.morphTargetInfluences; if (inf && inf.length !== nTot) { m.updateMorphTargets(); inf = m.morphTargetInfluences; } if (inf) for (let k = 0; k < g.n; k++) inf[g.base + k] = g.w[k]; } } }
  let nDq = 0;
  if (cfg.dqsAttr) { patchChunks();
    for (const m of skinned) { const a = m.geometry.getAttribute(cfg.dqsAttr.toLowerCase()); if (!a) continue; m.geometry.setAttribute('dqsW', a); for (let i = 0; i < a.count; i++) if (a.getX(i) > 0) nDq++; cpuPatch(m); } }
  const render = renderer.render.bind(renderer);
  renderer.render = function (scene, camera) { update(); corrUpdate(scene); return render(scene, camera); };
  update(); corrUpdate(null);
  const info = { version: cfg.version, limbTwist: LTC ? { skeletons: ltSk, share: LTC.share, rho: LTC.rho, phiDeg: () => Object.fromEntries(LTC.pairs.map((p, k) => [p.dst, +(ltPhi[k] * 180 / Math.PI).toFixed(2)])) } : null, spineTwist: STC ? { skeletons: stSk, share: STC.share, phiDeg: () => stPhi.map(v => +(v * 180 / Math.PI).toFixed(2)) } : null, neckTwist: NT ? { skeletons: ntSk, share: NT.share, mode: NT.mode || 'lin', phiDeg: () => +(ntPhi * 180 / Math.PI).toFixed(2) } : null, helpers: H.length, dqsVerts: nDq, segments: cfg.segments, corr: CORR ? { targets: CORR.n, meshes: CORR.meshes.size } : null, corrE: (g => g ? { targets: g.n, meshes: g.meshes.size } : null)(CG.find(g => g.C === cfg.corrE)), corrK: (g => g ? { targets: g.n, meshes: g.meshes.size, base: g.base } : null)(CG.find(g => g.C === cfg.corrK)), corrA: (g => g ? { targets: g.n, meshes: g.meshes.size, base: g.base } : null)(CG.find(g => g.C === cfg.corrA)), corrS: (gs => gs.length ? { targets: gs[0].n, prims: gs.map(g => g.pi), meshes: gs.reduce((a, g) => a + g.meshes.size, 0), base: gs.map(g => g.base) } : null)(CG.filter(g => g.C === cfg.corrS)), corrS3: (gs => gs.length ? { targets: gs[0].n, prims: gs.map(g => g.pi), base: gs.map(g => g.base) } : null)(CG.filter(g => g.C === cfg.corrS3)), corrP: (gs => gs.length ? { targets: gs[0].n, prims: gs.map(g => g.pi), base: gs.map(g => g.base) } : null)(CG.filter(g => g.C === cfg.corrP)), corrW: (gs => gs.length ? { targets: gs[0].n, prims: gs.map(g => g.pi), meshes: gs.reduce((a, g) => a + g.meshes.size, 0), base: gs.map(g => g.base) } : null)(CG.filter(g => g.C === cfg.corrW)), corrHS: (gs => gs.length ? { targets: gs[0].n, prims: gs.map(g => g.pi), meshes: gs.reduce((a, g) => a + g.meshes.size, 0), base: gs.map(g => g.base) } : null)(CG.filter(g => g.C === cfg.corrHS)), corrSL: (gs => gs.length ? { targets: gs[0].n, prims: gs.map(g => g.pi), meshes: gs.reduce((a, g) => a + g.meshes.size, 0), base: gs.map(g => g.base) } : null)(CG.filter(g => g.C === cfg.corrSL)), corrST: (gs => gs.length ? { targets: gs[0].n, prims: gs.map(g => g.pi), meshes: gs.reduce((a, g) => a + g.meshes.size, 0), base: gs.map(g => g.base) } : null)(CG.filter(g => g.C === cfg.corrST)), corrSA: (gs => gs.length ? { targets: gs[0].n, prims: gs.map(g => g.pi), meshes: gs.reduce((a, g) => a + g.meshes.size, 0), base: gs.map(g => g.base) } : null)(CG.filter(g => g.C === cfg.corrSA)), corrSF: (gs => gs.length ? { targets: gs[0].n, prims: gs.map(g => g.pi), meshes: gs.reduce((a, g) => a + g.meshes.size, 0), base: gs.map(g => g.base) } : null)(CG.filter(g => g.C === cfg.corrSF)) };
  const upd = () => { update(); corrUpdate(null); }; // preSkin（CPU 取样前）同样更新修正形状权重
  return { update: upd, info, cpuPatch, corrWeights: () => CORR ? CORR.w.slice() : null, corrWeightsE: () => (g => g ? g.w.slice() : null)(CG.find(g => g.C === cfg.corrE)), corrWeightsK: () => (g => g ? g.w.slice() : null)(CG.find(g => g.C === cfg.corrK)), corrWeightsA: () => (g => g ? g.w.slice() : null)(CG.find(g => g.C === cfg.corrA)), corrWeightsS: () => (g => g ? g.w.slice() : null)(CG.find(g => g.C === cfg.corrS)), corrWeightsS3: () => (g => g ? g.w.slice() : null)(CG.find(g => g.C === cfg.corrS3)), corrWeightsP: () => (g => g ? g.w.slice() : null)(CG.find(g => g.C === cfg.corrP)), corrWeightsW: () => (g => g ? g.w.slice() : null)(CG.find(g => g.C === cfg.corrW)), corrWeightsHS: () => (g => g ? g.w.slice() : null)(CG.find(g => g.C === cfg.corrHS)), corrWeightsSL: () => (g => g ? g.w.slice() : null)(CG.find(g => g.C === cfg.corrSL)), corrWeightsST: () => (g => g ? g.w.slice() : null)(CG.find(g => g.C === cfg.corrST)), corrWeightsSA: () => (g => g ? g.w.slice() : null)(CG.find(g => g.C === cfg.corrSA)), corrWeightsSF: () => (g => g ? g.w.slice() : null)(CG.find(g => g.C === cfg.corrSF)) };
}
