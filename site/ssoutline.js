/* ssoutline.js（关节根治 r3 · D，2026-12-04）：屏幕空间描边，替代「反向外壳」描边。
 * 为什么：反向外壳是把网格沿法线外扩再背面渲染，蒙皮在关节折缝处只要有一点翻折/互穿，外壳就从前表面中间钻出来 → 撕裂线。
 *   屏幕空间描边只看最终画面的几何：深度跳变（遮挡轮廓）、物体 ID 边（头发/身体）、强法线折角，连续表面中间不会出线。
 * 管线（每帧，主场景渲染时）：
 *   1) G 缓冲：只画有描边的网格（身体蒙皮网格 + 头发），输出 视空间法线 xy / 部位 id / 该点描边宽度（与外壳同一公式：屏幕比例 frac、距离开方、按部位系数），深度进 DepthTexture；
 *   2) 种子：前景像素 q 若某个 4 邻域像素 n 比「q 的切平面在 n 处的深度」更远超过阈值 thr（= 外壳后推量 olpush·z/4.95，与原描边同阈值），q 是一个轮廓种子；
 *      头发/身体交界阈值 ×0.3；法线夹角 > 95° 的折角也算；
 *   3) Jump Flood：每个像素找最近的种子（log2(最大线宽) 遍，每遍 9 次取样）；
 *   4) 合成：像素 p 离最近种子 s 的距离 ≤ s 的线宽、且 p 在 s 之后（背景或更远的表面）→ 画 s 部位的描边色；外沿 1 px 线性抗锯齿；
 *      gl_FragDepth 写 s 的深度，前面若有别的物体会挡住线（与原外壳一样参与深度测试）。
 * 开销：外壳那一遍蒙皮几何换成 G 缓冲一遍（几何量相同），另加 ~8 遍全屏（每遍 ≤ 9 次取样，RGBA8）。
 *   5) 辅助物（depthTest:false 材质、TransformControls 子树）放到单独图层：G 缓冲和主画面都不画，画完外沿后单独再画一遍叠在最上
 *      （2026-12-06 修旋转圆环与描边交界毛刺：根因是圆环被画进 G 缓冲；无辅助物时跳过、画面不变）。
 * 接口：installSSOutline(...) → { setEnabled(bool), enabled, info }；toon-r6 在 ?ssol=0 时不安装（回原外壳）。 */
import * as THREE from 'three';

const G_VS = /* glsl */`
attribute float olW; attribute vec4 toonW;
#ifdef SLEEVE_OVERLAP
varying float vRestX;
#endif
#ifdef CLOTH_BINDING
attribute float _binding;
varying float vBinding;
#endif
uniform float uF; uniform float uW0; uniform float uK; uniform float uMult; uniform float uHasW; uniform float uId;
varying vec3 vN; varying vec4 vW; varying float vWid;
#include <common>
#include <skinning_pars_vertex>
void main() {
  #ifdef SLEEVE_OVERLAP
  vRestX = position.x;
  #endif
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
  gl_Position = projectionMatrix * mv;
  vN = normalize(normalMatrix * objectNormal);
  vW = uHasW > 0.5 ? toonW : vec4(0.0);
  #ifdef CLOTH_BINDING
  vBinding = _binding;
  #endif
  float z = max(0.05, -mv.z);
  float wf = uW0 * projectionMatrix[1][1] / (2.0 * z);
  float frac = clamp(uF * pow(wf / uF, uK), uF * 0.4, uF * 3.0) * (uHasW > 0.5 ? olW : uMult);
  vWid = frac / (uF * 3.0);
}`;
const G_FS = /* glsl */`
#ifdef SLEEVE_OVERLAP
varying float vRestX;
#endif
#ifdef CLOTH_BINDING
varying float vBinding;
#endif
uniform float uId; uniform float uHasW;
varying vec3 vN; varying vec4 vW; varying float vWid;
void main() {
  float id = uId;
  if (uHasW > 0.5) { int r = 0; float m = vW.x; if (vW.y > m) { m = vW.y; r = 1; } if (vW.z > m) { m = vW.z; r = 2; } if (vW.w > m) { m = vW.w; r = 3; } id = float(r + 1); }
  #ifdef CLOTH_BINDING
  if (vBinding > 0.12) id = 7.0;
  #endif
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  // The blue byte stores IDs 0..7 directly. For this shirt encode a rest-space
  // strip plus the binding flag. Adjacent strips never draw a seam by themselves.
  #ifdef SLEEVE_OVERLAP
  id = 8.0 + 2.0 * floor(clamp(vRestX + 0.5, 0.0, 0.9999) * 124.0) + (id == 7.0 ? 1.0 : 0.0);
  #endif
  gl_FragColor = vec4(n.xy * 0.5 + 0.5, id / 255.0, clamp(vWid, 0.0, 1.0));
}`;
const Q_VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const COMMON = /* glsl */`
uniform sampler2D tG; uniform sampler2D tD; uniform vec2 uRes; uniform mat4 uPInv; uniform float uPush;
vec3 viewPos(vec2 px, float d) { vec4 c = vec4((px + 0.5) / uRes * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vec4 v = uPInv * c; return v.xyz / v.w; }
vec3 rayPt(vec2 px, float ndcZ) { vec4 v = uPInv * vec4((px + 0.5) / uRes * 2.0 - 1.0, ndcZ, 1.0); return v.xyz / v.w; }
float dAt(vec2 px) { return texture2D(tD, (px + 0.5) / uRes).x; }
vec4 gAt(vec2 px) { return texture2D(tG, (px + 0.5) / uRes); }
float tag(vec4 g) { return floor(g.z * 255.0 + 0.5); }
float region(float t) { return t < 8.0 ? t : (mod(t, 2.0) > 0.5 ? 7.0 : 2.0); }
bool separatePanels(float a, float b) {
  // A jump of six strips (~4 cm of this garment) across a single screen
  // neighbour means different parts of the cloth overlap in this view.
  return min(a, b) >= 8.0 && abs(floor(a * 0.5) - floor(b * 0.5)) >= 6.0;
}
vec2 enc16(float v) { return vec2(mod(v, 256.0), floor(v / 256.0)) / 255.0; }
float dec16(vec2 e) { return floor(e.x * 255.0 + 0.5) + 256.0 * floor(e.y * 255.0 + 0.5); }
`;
const SEED_FS = /* glsl */`
${COMMON}
varying vec2 vUv;
bool disc(vec2 q, vec3 Pq, vec3 Nq, float tq, vec2 off) {
  vec2 n = q + off; if (n.x < 0.0 || n.y < 0.0 || n.x >= uRes.x || n.y >= uRes.y) return true;
  float dn = dAt(n); if (dn >= 1.0) return true;                        // 邻居是背景 → 外轮廓
  vec3 Pn = viewPos(n, dn);
  float thr = uPush * (-Pq.z / 4.95);
  vec4 gn = gAt(n); float tn = tag(gn), idq = region(tq), idn = region(tn);
  if (separatePanels(tq, tn) && Pq.z > Pn.z) return true;
  // A fitted binding often touches the skin without a depth discontinuity.
  if (idq == 7.0 && idn == 1.0) return true;
  bool objEdge = (idq > 4.5 && idq < 6.5) != (idn > 4.5 && idn < 6.5);
  // q 的切平面沿 n 的视线求交，得到「连续表面上 n 应有的深度」
  vec3 A = rayPt(n, -1.0), B = rayPt(n, 1.0), D = B - A; float den = dot(Nq, D);
  float zp = -1e9; if (abs(den) > 1e-6) { float t = dot(Nq, Pq - A) / den; zp = (A + t * D).z; }
  float gap = (abs(den) > 1e-6) ? (zp - Pn.z) : 0.0;                    // >0：n 比切平面预测更远（视空间 z 为负）
  float direct = Pq.z - Pn.z;                                           // >0：n 比 q 本身更远
  // 掠射（切平面几乎平行视线）时切平面预测不可靠 → 改用二阶差分：跳变量减去 q 另一侧的坡度
  vec2 o = q - off; float dq2 = 0.0;
  if (o.x >= 0.0 && o.y >= 0.0 && o.x < uRes.x && o.y < uRes.y) { float dO = dAt(o); if (dO < 1.0) dq2 = max(0.0, viewPos(o, dO).z - Pq.z); }
  float t2 = thr * (objEdge ? 0.3 : 1.0);
  if (direct > t2 && ((Nq.z > 0.35 && gap > t2) || direct - dq2 > t2)) return true;
  return false;
}
void main() {
  vec2 q = floor(vUv * uRes); float d = dAt(q);
  if (d >= 1.0) { gl_FragColor = vec4(1.0); return; }
  vec4 g = gAt(q); vec3 Pq = viewPos(q, d); vec3 Nq = vec3(g.xy * 2.0 - 1.0, 0.0); Nq.z = sqrt(max(0.0, 1.0 - dot(Nq.xy, Nq.xy)));
  float tq = tag(g);
  bool s = disc(q, Pq, Nq, tq, vec2(1.0, 0.0)) || disc(q, Pq, Nq, tq, vec2(-1.0, 0.0)) || disc(q, Pq, Nq, tq, vec2(0.0, 1.0)) || disc(q, Pq, Nq, tq, vec2(0.0, -1.0));
  gl_FragColor = s ? vec4(enc16(q.x), enc16(q.y)) : vec4(1.0);
}`;
const JFA_FS = /* glsl */`
uniform sampler2D tS; uniform vec2 uRes; uniform float uStep;
varying vec2 vUv;
vec2 enc16(float v) { return vec2(mod(v, 256.0), floor(v / 256.0)) / 255.0; }
float dec16(vec2 e) { return floor(e.x * 255.0 + 0.5) + 256.0 * floor(e.y * 255.0 + 0.5); }
void main() {
  vec2 p = floor(vUv * uRes); float best = 1e20; vec2 bs = vec2(65535.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = p + vec2(float(i), float(j)) * uStep; if (o.x < 0.0 || o.y < 0.0 || o.x >= uRes.x || o.y >= uRes.y) continue;
    vec4 e = texture2D(tS, (o + 0.5) / uRes); vec2 s = vec2(dec16(e.xy), dec16(e.zw)); if (s.x > 65000.0) continue;
    vec2 dd = s - p; float l = dot(dd, dd); if (l < best) { best = l; bs = s; } }
  gl_FragColor = bs.x > 65000.0 ? vec4(1.0) : vec4(enc16(bs.x), enc16(bs.y));
}`;
const COMP_FS = /* glsl */`
${COMMON}
uniform sampler2D tS; uniform float uWmax; uniform vec3 uCol[6]; uniform mat4 uP; uniform float uCore; uniform float uPushK; uniform float uArt; uniform vec3 uLight;
varying vec2 vUv;
float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec2 p = floor(vUv * uRes); vec4 e = texture2D(tS, (p + 0.5) / uRes); vec2 s = vec2(dec16(e.xy), dec16(e.zw));
  if (s.x > 65000.0) discard;
  float ds = dAt(s); vec4 gs = gAt(s); float w = gs.w * uWmax; float l = length(p - s);
  float sourceTag = tag(gs), destTag = sourceTag >= 8.0 || sourceTag == 7.0 ? tag(gAt(p)) : 0.0;
  // Center the fine stroke on the actual transition. A purely rear-facing
  // stroke loses most of its MSAA coverage when the sleeve touches the chest.
  bool overlap = false;
  if (sourceTag >= 8.0 && destTag >= 8.0 && l < w + 1.0) {
    vec2 edge = vec2(0.0);
    for (int i = 0; i < 4; ++i) {
      vec2 off = i < 2 ? vec2(i == 0 ? 1.0 : -1.0, 0.0) : vec2(0.0, i == 2 ? 1.0 : -1.0);
      if (separatePanels(sourceTag, tag(gAt(s + off))) && ds < dAt(s + off)) edge += off;
    }
    overlap = dot(edge, edge) > 0.0;
    if (overlap) {
      l = length(p - s - 0.5 * normalize(edge));
      w = max(0.83, w * 0.3);
    }
  }
  float nLine = 0.5, nTooth = 0.5, found = 1.0;
  if (uArt > 0.5) {
    nLine = vn2(p * 0.085);
    nTooth = vn2(p * 0.38) * 0.65 + vn2(p * 0.95) * 0.35;
    vec3 Ns = vec3(gs.xy * 2.0 - 1.0, 0.0); Ns.z = sqrt(max(0.0, 1.0 - dot(Ns.xy, Ns.xy)));
    float sNl = dot(Ns, normalize(uLight));
    if (uArt < 1.5) {
      // 水彩：纤细温润的淡彩铅/蘸水笔勾线，受光侧更轻透
      found = mix(0.84, 0.42, smoothstep(0.15, 0.78, sNl));
      w *= 0.56 * (0.76 + 0.46 * nLine) * (0.72 + 0.34 * found);
    } else if (uArt < 2.5) {
      // 油画：虚实相生（受光融于空气、背光沉稳压住体积）
      found = mix(0.90, 0.14, smoothstep(0.08, 0.68, sNl));
      w *= 0.58 * (0.64 + 0.66 * nLine) * (0.48 + 0.62 * found);
    } else {
      // 水粉：柔和炭精彩铅线，克制温润、带微纸齿呼吸
      found = mix(0.86, 0.54, smoothstep(0.20, 0.80, sNl));
      w *= 0.72 * (0.80 + 0.40 * nLine);
    }
  }
  float a = clamp(w + 0.5 - l, 0.0, 1.0); if (a <= 0.0) discard;
  if (uArt > 0.5) {
    if (uArt < 1.5) a *= found * mix(0.46, 0.82, nTooth);
    else if (uArt < 2.5) a *= found * mix(0.48, 0.92, nTooth);
    else a *= found * mix(0.56, 0.90, smoothstep(0.20, 0.82, nTooth));
    if (a <= 0.02) discard;
  }
  if (uCore > 0.5) { if (a < 0.5) discard; a = 1.0; }   // 前一遍：线芯不透明、写深度；后一遍：带抗锯齿外沿，叠在主画面上
  // 线画在种子表面之后 thr 处（与外壳后推同量）；之后再画身体，比这更近的表面自然盖住线 → 与反向外壳同一遮挡关系，身体轮廓的 MSAA 抗锯齿压在线上
  vec3 Ps = viewPos(s, ds); float thr = uPush * (-Ps.z / 4.95); vec4 c4 = uP * vec4(Ps.xy, Ps.z - thr * uPushK, 1.0);
  int id = int(region(sourceTag)); vec3 c = uCol[0];
  if (overlap) {
    float z = viewPos(p, dAt(p)).z;
    c4 = uP * vec4(Ps.xy, max(Ps.z, z) + 0.004, 1.0);
  }
  // A thin back rim can project flecks onto its own near-coplanar front panel.
  // Keep ink against skin/background and across visibly deeper garment folds.
  if (id == 7 && !overlap) {
    float dest = region(destTag);
    float destZ = viewPos(p, dAt(p)).z;
    if ((dest == 2.0 || dest == 7.0) && abs(Ps.z - destZ) < 0.035) discard;
    if (dest == 1.0 && abs(Ps.z - destZ) < 0.006) {
      c4 = uP * vec4(Ps.xy, destZ + 0.0001, 1.0);
    }
  }
  if (id == 2 || id == 7) c = uCol[1]; else if (id == 3) c = uCol[2]; else if (id == 4) c = uCol[3]; else if (id == 5) c = uCol[4];
  if (uArt > 0.5) {
    if (uArt < 1.5) c = mix(c * 1.18, vec3(0.17, 0.11, 0.12), 0.46);
    else if (uArt < 2.5) c = mix(c * 0.86, vec3(0.08, 0.055, 0.06), 0.32);
    else c = mix(c * 1.10, vec3(0.13, 0.11, 0.15), 0.48);
  }
  gl_FragColor = vec4(c, a); gl_FragDepth = clamp((c4.z / c4.w) * 0.5 + 0.5, 0.0, 1.0);
  #include <colorspace_fragment>
}`;
const PAPER_FS = /* glsl */`
uniform vec3 uBg; uniform float uArt; uniform vec2 uRes;
varying vec2 vUv;
float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec2 p = gl_FragCoord.xy;
  vec2 dv = vUv - 0.5;
  float vig = 1.0 - dot(dv, dv) * 0.22;
  vec3 c = uBg;
  if (uArt < 1.5) {
    // 冷压水彩纸纹 + 极浅纸面水韵
    float g1 = vn2(p * 0.26) * 0.62 + vn2(p * 0.72) * 0.38;
    float w = vn2(vUv * 4.5);
    c *= (0.945 + 0.09 * g1) * (0.98 + 0.04 * w) * vig;
  } else if (uArt < 2.5) {
    // 亚麻油画布十字编织纹 + 底料微笔触
    float weave = (sin(p.x * 1.25) * 0.5 + 0.5) * (sin(p.y * 1.25) * 0.5 + 0.5);
    float gesso = vn2(p * 0.045) * 0.6 + vn2(p * 0.16) * 0.4;
    c *= (0.93 + 0.09 * gesso) * (0.965 + 0.065 * weave) * (1.0 - dot(dv, dv) * 0.30);
  } else {
    // 绘本水粉细磨砂纸板
    float tooth = vn2(p * 0.40) * 0.58 + vn2(p * 1.05) * 0.42;
    c *= (0.955 + 0.08 * tooth) * vig;
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

export function installSSOutline({ renderer, scene, meshes, hairMeshes = () => [], OL2, shade, hullMeshes }) {
  const uni = { uF: { value: OL2.frac }, uW0: { value: OL2.frac / (OL2.refP11 / (2 * OL2.refZ)) }, uK: { value: OL2.k } };
  const gMat = (hasW, id, mult) => new THREE.ShaderMaterial({ name: 'ssol-g', uniforms: { ...uni, uMult: { value: mult }, uHasW: { value: hasW ? 1 : 0 }, uId: { value: id } }, vertexShader: G_VS, fragmentShader: G_FS });
  const bodyG = gMat(true, 1, 1), hairG = gMat(false, 5, OL2.hair);
  const bindingG = gMat(true, 1, 1);
  bindingG.defines = { CLOTH_BINDING: '' };
  const sleeveG = gMat(true, 1, 1);
  sleeveG.defines = { CLOTH_BINDING: '', SLEEVE_OVERLAP: '' };
  const inkCol = c => new THREE.Color(c).multiplyScalar(0.42).lerp(new THREE.Color(OL2.ink), 0.38);
  const cols = [...shade.map(inkCol), new THREE.Color(OL2.hairInk), new THREE.Color(OL2.hairInk)];
  let gRT = null, sA = null, sB = null; const sz = new THREE.Vector2();
  const mk = () => new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
  function ensure(w, h) {
    if (gRT && gRT.width === w && gRT.height === h) return;
    if (!gRT) { gRT = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
      gRT.depthTexture = new THREE.DepthTexture(w, h); gRT.depthTexture.type = THREE.UnsignedIntType; gRT.depthTexture.minFilter = gRT.depthTexture.magFilter = THREE.NearestFilter; sA = mk(); sB = mk(); }
    gRT.setSize(w, h); sA.setSize(w, h); sB.setSize(w, h);
  }
  const common = { tG: { value: null }, tD: { value: null }, uRes: { value: new THREE.Vector2() }, uPInv: { value: new THREE.Matrix4() }, uPush: { value: OL2.push } };
  const seedMat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: Q_VS, fragmentShader: SEED_FS, depthTest: false, depthWrite: false });
  const jfaMat = new THREE.ShaderMaterial({ uniforms: { tS: { value: null }, uRes: common.uRes, uStep: { value: 1 } }, vertexShader: Q_VS, fragmentShader: JFA_FS, depthTest: false, depthWrite: false });
  const artU = { value: 0 };
  const lightU = { value: new THREE.Vector3(-0.45, 0.75, 0.55) };
  const cu = { ...common, tS: { value: null }, uWmax: { value: 1 }, uCol: { value: cols }, uP: { value: new THREE.Matrix4() }, uPushK: { value: 0.3 }, uArt: artU, uLight: lightU };
  const compMat = new THREE.ShaderMaterial({ uniforms: { ...cu, uCore: { value: 1 } }, vertexShader: Q_VS, fragmentShader: COMP_FS,
    depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true });   // 深度测试关掉时 GL 不写深度，所以用 Always
  const fringeMat = new THREE.ShaderMaterial({ uniforms: { ...cu, uCore: { value: 0 } }, vertexShader: Q_VS, fragmentShader: COMP_FS,
    transparent: true, depthTest: true, depthFunc: THREE.LessEqualDepth, depthWrite: false });   // 深度测试关掉时 GL 不写深度，所以用 Always
  const paperMat = new THREE.ShaderMaterial({ uniforms: { uBg: { value: new THREE.Color(0xf4efe6) }, uArt: artU, uRes: common.uRes }, vertexShader: Q_VS, fragmentShader: PAPER_FS,
    depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), seedMat); quad.frustumCulled = false; const qScene = new THREE.Scene(); qScene.add(quad); const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const st = { enabled: true, frames: 0, ms: 0, art: 0, paperBg: true };
  const inner = renderer.render.bind(renderer);
  const AUX = 1 << 31;
  const noDT = m => Array.isArray(m) ? m.length > 0 && m.every(x => x && x.depthTest === false) : !!m && m.depthTest === false;
  function isAux(o) { if (noDT(o.material)) return true; for (let a = o; a; a = a.parent) if (a.isTransformControlsRoot || a.isTransformControlsGizmo || a.isTransformControlsPlane) return true; return false; }
  function gSet() {
    const s = new Map();
    for (const m of meshes) {
      const binding = m.geometry.hasAttribute('_binding');
      const sleeve = binding && m.userData.wardrobe?.id === 'box-tee';
      s.set(m, sleeve ? sleeveG : binding ? bindingG : bodyG);
    }
    for (const m of hairMeshes()) s.set(m, hairG);
    return s;
  }
  renderer.render = function (sc, cam) {
    if (sc !== scene || !st.enabled || sc.overrideMaterial || !cam) return inner(sc, cam);
    const t0 = performance.now();
    for (const h of hullMeshes()) h.visible = false;
    const tgt = renderer.getRenderTarget();
    let w, h; if (tgt) { w = tgt.width; h = tgt.height; } else { renderer.getDrawingBufferSize(sz); w = sz.x; h = sz.y; }
    ensure(w, h);
    // 0) 辅助物（depthTest:false 的标记/圆环/着色提示等 + TransformControls 子树）挪到 AUX 图层：G 缓冲与主画面都不画，最后单独叠画。
    //    用图层而不是 visible：TransformControls 每次 render 的 updateMatrixWorld 会把各 handle 的 visible 重设回 true，
    //    之前圆环因此被画进 G 缓冲（颜色当成法线/部位 id/线宽）→ 圆环压过身体轮廓处生出错误种子与加宽的线 = 交界小黑毛刺。
    const aux = []; if (st.auxFix !== false) sc.traverse(o => { if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && isAux(o)) { aux.push([o, o.layers.mask]); o.layers.mask = AUX; } });
    const cm = cam.layers.mask; if (aux.length) cam.layers.mask = cm & ~AUX;
    // 1) G 缓冲
    const G = gSet(), hidden = [], swapped = [];
    sc.traverse(o => { if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && o.visible) { if (G.has(o)) { swapped.push([o, o.material]); o.material = G.get(o); } else { o.visible = false; hidden.push(o); } } });
    const bg = sc.background, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear;
    sc.background = null; renderer.setClearColor(0, 0); renderer.setRenderTarget(gRT); renderer.clear(); inner(sc, cam);
    for (const [o, m] of swapped) o.material = m; for (const o of hidden) o.visible = true; sc.background = bg; renderer.setClearColor(cc, ca);
    // 2) 种子 + 3) JFA
    common.tG.value = gRT.texture; common.tD.value = gRT.depthTexture; common.uRes.value.set(w, h); common.uPInv.value.copy(cam.projectionMatrixInverse);
    const wmax = OL2.frac * 3 * h; compMat.uniforms.uWmax.value = wmax;
    renderer.autoClear = false;
    quad.material = seedMat; renderer.setRenderTarget(sA); inner(qScene, qCam);
    let src = sA, dst = sB; let step = 1; while (step * 2 <= wmax + 1) step *= 2;
    const steps = []; if (!st.seedOnly) { for (let s = step; s >= 1; s >>= 1) steps.push(s); steps.push(1); }
    quad.material = jfaMat; for (const s of steps) { jfaMat.uniforms.tS.value = src.texture; jfaMat.uniforms.uStep.value = s; renderer.setRenderTarget(dst); inner(qScene, qCam); [src, dst] = [dst, src]; }
    // 4) 先清屏、（绘画模式画纸纹底）、画线（带深度），再画主画面（不再清屏）：身体盖在线上
    renderer.setRenderTarget(tgt);
    if (bg && bg.isColor) renderer.setClearColor(bg, 1); renderer.clear(); renderer.setClearColor(cc, ca);
    if (bg && bg.isColor && st.art > 0.5 && st.paperBg) { paperMat.uniforms.uBg.value.copy(bg); quad.material = paperMat; inner(qScene, qCam); }
    cu.tS.value = src.texture; cu.uP.value.copy(cam.projectionMatrix);
    if (st.art < 0.5) { quad.material = compMat; inner(qScene, qCam); }
    const bgKeep = sc.background; if (bgKeep && bgKeep.isColor) sc.background = null;
    // 辅助物（仍在 AUX 图层）不参与主画面这一遍：外沿抗锯齿 pass 若在它们之后画，会把线的外沿压在圆环上
    inner(sc, cam); sc.background = bgKeep;
    quad.material = fringeMat; inner(qScene, qCam);
    // 5) 只画辅助物（不清屏、无背景），叠在线外沿之上；顺序仍由 three 按 renderOrder 排
    if (aux.length) {
      cam.layers.mask = AUX; const sm = renderer.shadowMap, sa = sm.autoUpdate; sm.autoUpdate = false; sc.background = null;
      inner(sc, cam);
      sc.background = bgKeep; sm.autoUpdate = sa; cam.layers.mask = cm; for (const [o, m] of aux) o.layers.mask = m;
    }
    renderer.autoClear = ac;
    if (st.seedOnly) { st.dbg = { w, h, seed: new Uint8Array(w * h * 4) }; renderer.readRenderTargetPixels(sA, 0, 0, w, h, st.dbg.seed); }
    st.frames++; st.ms += performance.now() - t0;
  };
  return {
    setEnabled(v) { st.enabled = !!v; },
    setArtStyle(v) { st.art = Number(v) || 0; artU.value = st.art; },
    setLightDir(v) { if (v) lightU.value.copy(v); },
    setPaperBg(v) { st.paperBg = !!v; },
    get enabled() { return st.enabled; }, info: st,
  };
}
