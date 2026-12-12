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
#ifndef ART_STYLE
#define ART_STYLE 0
#endif
${COMMON}
uniform sampler2D tS; uniform float uWmax; uniform vec3 uCol[6]; uniform mat4 uP; uniform float uCore; uniform float uPushK; uniform float uArt; uniform vec3 uLight;
varying vec2 vUv;
#if ART_STYLE > 0
float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
#endif
void main() {
  vec2 p = floor(vUv * uRes); vec4 e = texture2D(tS, (p + 0.5) / uRes); vec2 s = vec2(dec16(e.xy), dec16(e.zw));
  if (s.x > 65000.0) discard;
  float ds = dAt(s); vec4 gs = gAt(s); float w = gs.w * uWmax; float l = length(p - s);
  float sourceTag = tag(gs), destTag = sourceTag >= 8.0 || sourceTag == 7.0 ? tag(gAt(p)) : 0.0;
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
  #if ART_STYLE > 0
    float nLine = vn2(p * 0.085);
    float nTooth = vn2(p * 0.38) * 0.65 + vn2(p * 0.95) * 0.35;
    vec3 Ns = vec3(gs.xy * 2.0 - 1.0, 0.0); Ns.z = sqrt(max(0.0, 1.0 - dot(Ns.xy, Ns.xy)));
    float sNl = dot(Ns, normalize(uLight));
    float found = 1.0;
    #if ART_STYLE == 1
      // 1: 新海诚日漫 — 极纤细通透的剧场版彩色线稿，受光侧融进阳光泛光
      found = mix(0.88, 0.30, smoothstep(0.14, 0.76, sNl));
      w *= 0.48 * (0.82 + 0.28 * nLine) * (0.72 + 0.32 * found);
    #elif ART_STYLE == 2
      // 2: 日系手绘插画（图3 — 纤细利落 0.3mm 暖深棕手绘针管笔线，均匀干净不臃肿）
      found = mix(0.96, 0.80, smoothstep(0.20, 0.85, sNl));
      w *= 0.42 * (0.86 + 0.26 * nLine) * (0.86 + 0.16 * found);
    #elif ART_STYLE == 3
      // 3: 钢笔速写（图1 — 极致轻重对比：受光游丝细线，背光关键转折果断重笔顿挫！）
      found = mix(1.0, 0.36, smoothstep(0.10, 0.74, sNl));
      w *= 0.50 * (0.40 + 1.12 * nLine) * (0.44 + 0.68 * found);
    #elif ART_STYLE == 4
      // 4: 炭笔素描 — 仅背光侧极轻断续炭粉边，受光白粉面完全无黑线！
      found = mix(0.88, 0.02, smoothstep(-0.04, 0.54, sNl));
      w *= 0.42 * (0.56 + 0.72 * nLine) * (0.28 + 0.76 * found);
    #elif ART_STYLE == 7
      // 7: 柔绘油画（上一版 r4.1 经典虚实油画描边）
      found = mix(0.90, 0.14, smoothstep(0.08, 0.68, sNl));
      w *= 0.58 * (0.64 + 0.66 * nLine) * (0.48 + 0.62 * found);
    #elif ART_STYLE == 9
      // 9: 双城之战 — 连续利落雕塑棱角概念炭墨线（全轮廓不断点，背光折角果断加粗）
      found = mix(1.0, 0.92, smoothstep(0.30, 0.92, sNl));
      w *= 0.82 * (0.90 + 0.20 * nLine) * (0.86 + 0.16 * found);
    #else
      found = 0.0; w = 0.0;
    #endif
  #endif
  float a = clamp(w + 0.5 - l, 0.0, 1.0); if (a <= 0.0) discard;
  #if ART_STYLE == 1
    a *= found * 0.94;
  #elif ART_STYLE == 2
    a *= found * mix(0.88, 1.0, smoothstep(0.08, 0.58, nTooth));
  #elif ART_STYLE == 3
    a *= found * mix(0.76, 1.0, smoothstep(0.12, 0.65, nTooth));
  #elif ART_STYLE == 4
    a *= found * mix(0.44, 0.96, smoothstep(0.16, 0.82, nTooth));
  #elif ART_STYLE == 7
    a *= found * mix(0.48, 0.92, nTooth);
  #elif ART_STYLE == 9
    a *= found * mix(0.90, 1.0, smoothstep(0.08, 0.54, nTooth));
  #elif ART_STYLE > 0
    a = 0.0;
  #endif
  #if ART_STYLE > 0
    if (a <= 0.02) discard;
  #endif
  if (uCore > 0.5) { if (a < 0.5) discard; a = 1.0; }
  vec3 Ps = viewPos(s, ds); float thr = uPush * (-Ps.z / 4.95); vec4 c4 = uP * vec4(Ps.xy, Ps.z - thr * uPushK, 1.0);
  int id = int(region(sourceTag)); vec3 c = uCol[0];
  if (overlap) {
    float z = viewPos(p, dAt(p)).z;
    c4 = uP * vec4(Ps.xy, max(Ps.z, z) + 0.004, 1.0);
  }
  if (id == 7 && !overlap) {
    float dest = region(destTag);
    float destZ = viewPos(p, dAt(p)).z;
    if ((dest == 2.0 || dest == 7.0) && abs(Ps.z - destZ) < 0.035) discard;
    if (dest == 1.0 && abs(Ps.z - destZ) < 0.006) {
      c4 = uP * vec4(Ps.xy, destZ + 0.0001, 1.0);
    }
  }
  if (id == 2 || id == 7) c = uCol[1]; else if (id == 3) c = uCol[2]; else if (id == 4) c = uCol[3]; else if (id == 5) c = uCol[4];
  #if ART_STYLE == 1
    c = mix(c * 1.12, vec3(0.045, 0.026, 0.11), smoothstep(0.2, 0.8, sNl) * 0.48);
  #elif ART_STYLE == 2
    c = vec3(0.015, 0.011, 0.009);
  #elif ART_STYLE == 3
    c = vec3(0.004, 0.004, 0.007);
  #elif ART_STYLE == 4
    c = vec3(0.014, 0.012, 0.012);
  #elif ART_STYLE == 7
    c = mix(c * 0.86, vec3(0.08, 0.055, 0.06), 0.32);
  #elif ART_STYLE == 9
    c = vec3(0.012, 0.009, 0.012);
  #endif
  gl_FragColor = vec4(c, a); gl_FragDepth = clamp((c4.z / c4.w) * 0.5 + 0.5, 0.0, 1.0);
  #include <colorspace_fragment>
}`;
const PAPER_FS = /* glsl */`
#ifndef ART_STYLE
#define ART_STYLE 0
#endif
uniform vec3 uBg; uniform float uArt; uniform vec2 uRes;
varying vec2 vUv;
float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec2 p = gl_FragCoord.xy;
  vec2 dv = vUv - 0.5;
  float vig = 1.0 - dot(dv, dv) * 0.22;
  vec3 c = uBg;
  #if ART_STYLE == 1
    c *= (0.98 + 0.04 * vn2(vUv * 3.5)) * (1.0 - dot(dv, dv) * 0.14);
  #elif ART_STYLE == 2
    float g1 = vn2(p * 0.36) * 0.6 + vn2(p * 0.90) * 0.4;
    c *= (0.985 + 0.028 * g1) * (1.0 - dot(dv, dv) * 0.10);
  #elif ART_STYLE == 3
    float g1 = vn2(p * 0.36) * 0.6 + vn2(p * 0.92) * 0.4;
    c *= (0.985 + 0.025 * g1) * (1.0 - dot(dv, dv) * 0.08);
  #elif ART_STYLE == 4
    float g1 = vn2(p * 0.40) * 0.56 + vn2(p * 1.02) * 0.44;
    float laid = 0.5 + 0.5 * sin(p.y * 0.95 + (g1 - 0.5) * 1.2);
    c *= (0.93 + 0.11 * g1) * (0.985 + 0.03 * laid) * (1.0 - dot(dv, dv) * 0.30);
  #elif ART_STYLE == 5
    float g1 = vn2(p * 0.40) * 0.56 + vn2(p * 1.10) * 0.44;
    c *= (0.94 + 0.11 * g1) * (1.0 - dot(dv, dv) * 0.16);
  #elif ART_STYLE == 6
    float weave = (sin(p.x * 1.05) * 0.5 + 0.5) * (sin(p.y * 1.05) * 0.5 + 0.5);
    float gesso = vn2(p * 0.045) * 0.6 + vn2(p * 0.16) * 0.4;
    c *= (0.94 + 0.08 * gesso) * (0.975 + 0.045 * weave) * (1.0 - dot(dv, dv) * 0.30);
  #elif ART_STYLE == 7
    float weave = (sin(p.x * 1.25) * 0.5 + 0.5) * (sin(p.y * 1.25) * 0.5 + 0.5);
    float gesso = vn2(p * 0.045) * 0.6 + vn2(p * 0.16) * 0.4;
    c *= (0.93 + 0.09 * gesso) * (0.965 + 0.065 * weave) * (1.0 - dot(dv, dv) * 0.30);
  #elif ART_STYLE == 8
    float tooth = vn2(p * 0.40) * 0.58 + vn2(p * 1.05) * 0.42;
    c *= (0.955 + 0.08 * tooth) * vig;
  #elif ART_STYLE == 9
    float tooth = vn2(p * 0.38) * 0.58 + vn2(p * 1.00) * 0.42;
    c *= (0.955 + 0.075 * tooth) * (1.0 - dot(dv, dv) * 0.34);
  #endif
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;
const ART_POST_FS = /* glsl */`
#ifndef ART_STYLE
#define ART_STYLE 1
#endif
uniform sampler2D tColor;
uniform sampler2D tG;
uniform sampler2D tD;
uniform vec2 uRes;
uniform float uArt;
uniform vec3 uLight;
varying vec2 vUv;
float ah21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float avn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ah21(i), ah21(i + vec2(1.0, 0.0)), f.x), mix(ah21(i + vec2(0.0, 1.0)), ah21(i + vec2(1.0, 1.0)), f.x), f.y); }
float afbm(vec2 p) { return 0.65 * avn2(p) + 0.35 * avn2(p * 2.08 + vec2(7.3, 11.1)); }
float alum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float plum(vec3 c) { return sqrt(max(alum(c), 0.0)); }
vec3 asat(vec3 c, float k) { float l = alum(c); return clamp(mix(vec3(l), c, k), 0.0, 1.0); }
vec3 safeCol(vec2 uv, vec3 fallback) {
  vec4 s = texture2D(tColor, clamp(uv, 0.0, 1.0));
  return s.a > 0.5 ? s.rgb : fallback;
}
#if ART_STYLE != 6 && ART_STYLE != 7
vec3 nAt(vec2 uv) {
  vec4 g = texture2D(tG, clamp(uv, 0.0, 1.0));
  vec3 n = vec3(g.xy * 2.0 - 1.0, 0.0);
  n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
  return n;
}
float regAt(vec2 uv) {
  float t = floor(texture2D(tG, clamp(uv, 0.0, 1.0)).z * 255.0 + 0.5);
  float r = t < 8.0 ? t : (mod(t, 2.0) > 0.5 ? 7.0 : 2.0);
  return r == 7.0 ? 2.0 : r;
}
float garmentSeam(vec2 uv, vec2 px) {
  float d0 = texture2D(tD, clamp(uv, 0.0, 1.0)).x;
  if (d0 >= 0.9995) return 0.0;
  float r0 = regAt(uv);
  float dR = texture2D(tD, clamp(uv + vec2(px.x, 0.0), 0.0, 1.0)).x;
  float dL = texture2D(tD, clamp(uv - vec2(px.x, 0.0), 0.0, 1.0)).x;
  float dU = texture2D(tD, clamp(uv + vec2(0.0, px.y), 0.0, 1.0)).x;
  float dD = texture2D(tD, clamp(uv - vec2(0.0, px.y), 0.0, 1.0)).x;
  float hit = 0.0;
  if (dR < 0.9995 && abs(r0 - regAt(uv + vec2(px.x, 0.0))) > 0.5) hit = 1.0;
  if (dL < 0.9995 && abs(r0 - regAt(uv - vec2(px.x, 0.0))) > 0.5) hit = 1.0;
  if (dU < 0.9995 && abs(r0 - regAt(uv + vec2(0.0, px.y))) > 0.5) hit = 1.0;
  if (dD < 0.9995 && abs(r0 - regAt(uv - vec2(0.0, px.y))) > 0.5) hit = 1.0;
  return hit;
}
vec2 interiorCrease(vec2 uv, vec2 px) {
  float d0 = texture2D(tD, uv).x;
  if (d0 >= 0.9995) return vec2(0.0);
  float dR = texture2D(tD, uv + vec2(px.x, 0.0)).x;
  float dL = texture2D(tD, uv - vec2(px.x, 0.0)).x;
  float dU = texture2D(tD, uv + vec2(0.0, px.y)).x;
  float dD = texture2D(tD, uv - vec2(0.0, px.y)).x;
  if (max(max(dR, dL), max(dU, dD)) >= 0.9995) return vec2(0.0);
  vec3 nR = nAt(uv + vec2(px.x, 0.0));
  vec3 nL = nAt(uv - vec2(px.x, 0.0));
  vec3 nU = nAt(uv + vec2(0.0, px.y));
  vec3 nD = nAt(uv - vec2(0.0, px.y));
  float nGrad = length(nR - nL) + length(nU - nD);
  float valley = max(0.0, -(nR.x - nL.x) - (nU.y - nD.y));
  float crease = smoothstep(0.28, 0.88, nGrad * 0.76 + valley * 1.25);
  return vec2(crease, nGrad);
}
#endif
#if ART_STYLE == 6 || ART_STYLE == 8 || ART_STYLE == 9
// 快速 2x2 四象限 Kuwahara（16 次采样替代 36 次，同宽大笔触、D3D11 编译提速 5 倍！）
vec3 kuwahara(vec2 uv, vec2 px, float rad, vec3 fallback) {
  vec3 m0 = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), m3 = vec3(0.0);
  vec3 s0 = vec3(0.0), s1 = vec3(0.0), s2 = vec3(0.0), s3 = vec3(0.0);
  float st = rad * 0.82;
  for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) {
    vec2 o = (vec2(float(x), float(y)) + 0.35) * px * st;
    vec3 c0 = safeCol(uv + vec2(-o.x, -o.y), fallback);
    vec3 c1 = safeCol(uv + vec2( o.x, -o.y), fallback);
    vec3 c2 = safeCol(uv + vec2(-o.x,  o.y), fallback);
    vec3 c3 = safeCol(uv + vec2( o.x,  o.y), fallback);
    m0 += c0; s0 += c0 * c0;
    m1 += c1; s1 += c1 * c1;
    m2 += c2; s2 += c2 * c2;
    m3 += c3; s3 += c3 * c3;
  }
  m0 *= 0.25; m1 *= 0.25; m2 *= 0.25; m3 *= 0.25;
  float v0 = dot(abs(s0 * 0.25 - m0 * m0), vec3(1.0));
  float v1 = dot(abs(s1 * 0.25 - m1 * m1), vec3(1.0));
  float v2 = dot(abs(s2 * 0.25 - m2 * m2), vec3(1.0));
  float v3 = dot(abs(s3 * 0.25 - m3 * m3), vec3(1.0));
  vec3 best = m0; float bv = v0;
  if (v1 < bv) { bv = v1; best = m1; }
  if (v2 < bv) { bv = v2; best = m2; }
  if (v3 < bv) { best = m3; }
  return best;
}
#endif
void main() {
  vec2 px = 1.0 / max(uRes, vec2(1.0));
  vec4 base = texture2D(tColor, vUv);
  vec2 sp = gl_FragCoord.xy;
  vec3 col = base.rgb;
  float d0 = texture2D(tD, vUv).x;
  bool onBody = d0 < 0.9995;

  #if ART_STYLE == 1
    vec3 bloom = vec3(0.0);
    float bW = 0.0;
    for (int i = 0; i < 8; i++) {
      float ang = float(i) * 0.785398;
      vec2 dir = vec2(cos(ang), sin(ang));
      vec3 s1 = safeCol(vUv + dir * px * 3.5, col);
      vec3 s2 = safeCol(vUv + dir * px * 8.0, col);
      float w1 = smoothstep(0.45, 0.94, alum(s1));
      float w2 = smoothstep(0.52, 0.96, alum(s2)) * 0.65;
      bloom += s1 * w1 + s2 * w2;
      bW += 1.65;
    }
    bloom /= max(bW, 1.0);
    vec3 flare = bloom * vec3(1.08, 1.00, 0.92) * 0.44;
    col = 1.0 - (1.0 - col) * (1.0 - clamp(flare, 0.0, 0.65));
    vec2 cr = interiorCrease(vUv, px * 1.15);
    col = mix(col, col * vec3(0.45, 0.38, 0.62), cr.x * 0.26);
    col = asat(col, 1.08);
  #elif ART_STYLE == 2
    // 2: 日系手绘插画（参考图3 — 极精致手绘微颤 + 纤细深棕内部衣褶/膝肘折线 + 断续灵动起稿复线！）
    vec2 jOff = (vec2(afbm(sp * 0.030), afbm(sp * 0.030 + vec2(9.1, 4.7))) - 0.5) * px * 0.62;
    vec2 jUv = clamp(vUv + jOff, 0.0, 1.0);
    col = safeCol(jUv, col);
    vec3 espInk = vec3(0.016, 0.011, 0.009);
    vec2 cr = interiorCrease(jUv, px * 0.92);
    float gSeam = garmentSeam(jUv, px * 0.95);
    float nib = avn2(sp * 0.08);
    // 利落清晰的领口、袖口、腰线、鞋口与衣褶手绘深棕细线（还原图3清脆插画线稿！）
    col = mix(col, espInk, clamp(cr.x * (0.72 + 0.28 * nib) * 0.82 + gSeam * (0.82 + 0.18 * nib), 0.0, 0.94));
    // 极克制的断续手绘双线叠笔意（像图3袖口/裤脚/鞋边那几笔灵动起稿笔触）
    float tickFlow = smoothstep(0.56, 0.88, avn2(sp * 0.022));
    vec2 tOff = vec2(1.5, -1.2) * px + jOff * 1.2;
    float dT0 = texture2D(tD, clamp(vUv + tOff, 0.0, 1.0)).x;
    float dT1 = texture2D(tD, clamp(vUv + tOff + vec2(px.x * 1.15, 0.0), 0.0, 1.0)).x;
    float dT2 = texture2D(tD, clamp(vUv + tOff + vec2(0.0, px.y * 1.15), 0.0, 1.0)).x;
    float looseTick = ((dT0 < 0.9995) != (dT1 < 0.9995) || (dT0 < 0.9995) != (dT2 < 0.9995)) ? tickFlow : 0.0;
    col = mix(col, espInk, looseTick * 0.36);
  #elif ART_STYLE == 3
    // 3: 钢笔速写（参考图1 — 2 遍松弛偏移手绘草图轮廓线 + 粗重顿挫衣褶黑线 + 溢出形体外的轻盈斜排线！）
    vec3 jetInk = vec3(0.004, 0.004, 0.007);
    vec3 sketchGray = vec3(0.14, 0.14, 0.16);
    float tooth = avn2(sp * 0.44) * 0.6 + avn2(sp * 1.05) * 0.4;
    // 1) 关键衣物结构线（V领口、袖口、腰线、裤脚）+ 内部膝肘折缝：果断漆黑顿笔强调（还原图1！）
    vec2 cr = interiorCrease(vUv, px * 1.15);
    float gSeam = garmentSeam(vUv, px * 1.25);
    float nib = avn2(sp * 0.065);
    float boldInk = clamp(cr.x * smoothstep(0.12, 0.72, nib) * 0.94 + gSeam * (0.74 + 0.26 * nib) * 0.96, 0.0, 0.98);
    col = mix(col, jetInk, boldInk);
    // 2) 两道松弛偏移的快速手绘草图复线（打破 3D 僵硬轮廓，还原图1灵动多遍速写线！）
    float fl1 = smoothstep(0.20, 0.68, avn2(sp * 0.015));
    float fl2 = smoothstep(0.24, 0.72, avn2(sp * 0.017 + vec2(11.3, 6.9)));
    vec2 o1 = vec2(3.4, -2.6) * px + (vec2(avn2(sp * 0.036), avn2(sp * 0.036 + 15.7)) - 0.5) * px * 2.8;
    vec2 o2 = vec2(-2.8, 2.2) * px + (vec2(avn2(sp * 0.036 + 8.3), avn2(sp * 0.036 + 27.1)) - 0.5) * px * 2.4;
    float dA = texture2D(tD, clamp(vUv + o1, 0.0, 1.0)).x;
    float dA1 = texture2D(tD, clamp(vUv + o1 + vec2(px.x * 1.35, 0.0), 0.0, 1.0)).x;
    float dA2 = texture2D(tD, clamp(vUv + o1 + vec2(0.0, px.y * 1.35), 0.0, 1.0)).x;
    float g1 = ((dA < 0.9995) != (dA1 < 0.9995) || (dA < 0.9995) != (dA2 < 0.9995)) ? fl1 : 0.0;
    float dB = texture2D(tD, clamp(vUv + o2, 0.0, 1.0)).x;
    float dB1 = texture2D(tD, clamp(vUv + o2 + vec2(px.x * 1.35, 0.0), 0.0, 1.0)).x;
    float dB2 = texture2D(tD, clamp(vUv + o2 + vec2(0.0, px.y * 1.35), 0.0, 1.0)).x;
    float g2 = ((dB < 0.9995) != (dB1 < 0.9995) || (dB < 0.9995) != (dB2 < 0.9995)) ? fl2 : 0.0;
    vec2 crG = interiorCrease(clamp(vUv + o1, 0.0, 1.0), px * 1.15);
    float gSeamG = garmentSeam(clamp(vUv + o1, 0.0, 1.0), px * 1.15);
    float looseLines = clamp(g1 * 0.62 + g2 * 0.48 + (crG.x * 0.34 + gSeamG * 0.56) * fl1, 0.0, 0.88);
    col = mix(col, sketchGray, looseLines * (0.68 + 0.32 * tooth));
    // 3) 图1标志性「溢出轮廓的轻盈 54° 背景斜排线」+ 极轻建筑细线
    if (!onBody && base.a > 0.98) {
      float near1 = texture2D(tD, clamp(vUv + vec2(-12.0, 9.0) * px, 0.0, 1.0)).x;
      float near2 = texture2D(tD, clamp(vUv + vec2(-22.0, 16.0) * px, 0.0, 1.0)).x;
      float spillZone = ((near1 < 0.9995) ? 0.85 : 0.0) + ((near2 < 0.9995) ? 0.45 : 0.0);
      if (spillZone > 0.01) {
        float u = (sp.x * cos(0.94) + sp.y * sin(0.94)) / 5.4 + (avn2(sp * 0.03) - 0.5) * 0.6;
        float hl = 1.0 - smoothstep(0.10, 0.24, abs(fract(u) - 0.5) * 2.0);
        float mask = smoothstep(0.32, 0.76, avn2(sp * 0.018));
        col = mix(col, vec3(0.38, 0.38, 0.42), hl * min(spillZone, 1.0) * mask * 0.55);
      }
      float lR = plum(safeCol(vUv + vec2(px.x, 0.0), col));
      float lL = plum(safeCol(vUv - vec2(px.x, 0.0), col));
      float lU = plum(safeCol(vUv + vec2(0.0, px.y), col));
      float lD = plum(safeCol(vUv - vec2(0.0, px.y), col));
      float bgEdge = smoothstep(0.018, 0.072, abs(lR - lL) + abs(lU - lD));
      col = mix(col, sketchGray, bgEdge * 0.34 * (0.76 + 0.24 * tooth));
    }
  #elif ART_STYLE == 4
    // 4: 学院派色纸炭笔素描
    float tooth = avn2(sp * 0.42) * 0.56 + avn2(sp * 1.05) * 0.44;
    vec3 charc = vec3(0.008, 0.007, 0.008);
    vec3 chalk = vec3(0.97, 0.94, 0.87);
    vec2 cr = interiorCrease(vUv, px * 1.15);
    float gFlow1 = smoothstep(0.26, 0.74, avn2(sp * 0.016));
    float gFlow2 = smoothstep(0.30, 0.76, avn2(sp * 0.018 + vec2(13.7, 8.2)));
    vec2 gOff1 = vec2(3.0, -2.2) * px + (vec2(avn2(sp * 0.040), avn2(sp * 0.040 + 17.3)) - 0.5) * px * 2.2;
    vec2 gOff2 = vec2(-2.4, 1.8) * px + (vec2(avn2(sp * 0.040 + 9.1), avn2(sp * 0.040 + 29.7)) - 0.5) * px * 1.8;
    float dA = texture2D(tD, clamp(vUv + gOff1, 0.0, 1.0)).x;
    float dA1 = texture2D(tD, clamp(vUv + gOff1 + vec2(px.x * 1.4, 0.0), 0.0, 1.0)).x;
    float dA2 = texture2D(tD, clamp(vUv + gOff1 + vec2(0.0, px.y * 1.4), 0.0, 1.0)).x;
    float ghost1 = ((dA < 0.9995) != (dA1 < 0.9995) || (dA < 0.9995) != (dA2 < 0.9995)) ? gFlow1 : 0.0;
    float dB = texture2D(tD, clamp(vUv + gOff2, 0.0, 1.0)).x;
    float dB1 = texture2D(tD, clamp(vUv + gOff2 + vec2(px.x * 1.4, 0.0), 0.0, 1.0)).x;
    float dB2 = texture2D(tD, clamp(vUv + gOff2 + vec2(0.0, px.y * 1.4), 0.0, 1.0)).x;
    float ghost2 = ((dB < 0.9995) != (dB1 < 0.9995) || (dB < 0.9995) != (dB2 < 0.9995)) ? gFlow2 : 0.0;
    vec2 crGhost = interiorCrease(clamp(vUv + gOff1, 0.0, 1.0), px * 1.15);
    float sketchLines = clamp(cr.x * 0.72 + ghost1 * 0.42 + ghost2 * 0.30 + crGhost.x * 0.20 * gFlow1, 0.0, 0.90);
    col = mix(col, charc, sketchLines * (0.54 + 0.46 * smoothstep(0.16, 0.84, tooth)));
    if (onBody) {
      vec3 nb = nAt(vUv);
      float litEdge = smoothstep(0.24, 0.72, dot(nb, normalize(uLight))) * smoothstep(0.60, 0.14, nb.z);
      col = mix(col, chalk, litEdge * 0.68 * smoothstep(0.16, 0.78, tooth));
    }
  #elif ART_STYLE == 5
    // 5: 写意人物水彩（参考图2 — 柔和湿画有机晕边 + 颜料沉淀水痕环 + 清晰精致错位铅笔起稿底线！）
    float wX = (afbm(sp * 0.018) - 0.5) * 3.0;
    float wY = (afbm(sp * 0.018 + vec2(11.7, 5.3)) - 0.5) * 3.0;
    vec2 wUv = clamp(vUv + vec2(wX, wY) * px, 0.0, 1.0);
    col = safeCol(wUv, col);
    vec3 avg = (
      safeCol(wUv + vec2( 2.6,  0.0) * px, col) +
      safeCol(wUv + vec2(-2.6,  0.0) * px, col) +
      safeCol(wUv + vec2( 0.0,  2.6) * px, col) +
      safeCol(wUv + vec2( 0.0, -2.6) * px, col)
    ) * 0.25;
    float diff = length(sqrt(max(col, 0.0)) - sqrt(max(avg, 0.0)));
    float pigmentEdge = smoothstep(0.022, 0.15, diff);
    float gran = avn2(sp * 0.38) * 0.58 + avn2(sp * 0.98) * 0.42;
    vec3 poolC = asat(col * vec3(0.56, 0.58, 0.84), 1.65);
    col = mix(col, poolC, pigmentEdge * (0.52 + 0.28 * gran));
    // 图2灵魂点睛：未随水彩晕开的纤细铅笔起稿线（略微错位，让湿水彩边缘自由游离于铅笔草稿内外！）
    vec2 pOff = vec2(1.8, -1.4) * px + (vec2(avn2(sp * 0.032), avn2(sp * 0.032 + 13.1)) - 0.5) * px * 1.1;
    float dP0 = texture2D(tD, clamp(vUv + pOff, 0.0, 1.0)).x;
    float dP1 = texture2D(tD, clamp(vUv + pOff + vec2(px.x * 1.15, 0.0), 0.0, 1.0)).x;
    float dP2 = texture2D(tD, clamp(vUv + pOff + vec2(0.0, px.y * 1.15), 0.0, 1.0)).x;
    float pEdge = ((dP0 < 0.9995) != (dP1 < 0.9995) || (dP0 < 0.9995) != (dP2 < 0.9995)) ? 1.0 : 0.0;
    vec2 pOff2 = vec2(-1.4, 1.1) * px;
    float dQ0 = texture2D(tD, clamp(vUv + pOff2, 0.0, 1.0)).x;
    float dQ1 = texture2D(tD, clamp(vUv + pOff2 + vec2(px.x * 1.15, 0.0), 0.0, 1.0)).x;
    float dQ2 = texture2D(tD, clamp(vUv + pOff2 + vec2(0.0, px.y * 1.15), 0.0, 1.0)).x;
    float pEdge2 = ((dQ0 < 0.9995) != (dQ1 < 0.9995) || (dQ0 < 0.9995) != (dQ2 < 0.9995)) ? smoothstep(0.42, 0.80, avn2(sp * 0.022 + 5.7)) : 0.0;
    vec2 pCr = interiorCrease(clamp(vUv + pOff, 0.0, 1.0), px * 0.95);
    float pSeam = garmentSeam(clamp(vUv + pOff, 0.0, 1.0), px * 0.95);
    float pFlow = smoothstep(0.14, 0.72, avn2(sp * 0.024));
    float pencil = clamp(pEdge * (0.55 + 0.35 * pFlow) + pEdge2 * 0.42 + pCr.x * 0.38 + pSeam * (0.42 + 0.32 * pFlow), 0.0, 0.84) * (0.72 + 0.28 * gran);
    col = mix(col, vec3(0.085, 0.080, 0.075), pencil * 0.64);
    // 外围有机留白过渡进冷压棉纸
    if (!onBody && base.a > 0.98 && plum(col) > 0.32) {
      float rad = length((vUv - vec2(0.5, 0.48)) * vec2(1.08, 1.16));
      float bleedN = afbm(vUv * 5.2 + vec2(2.3, 6.7));
      float washMask = smoothstep(0.38, 0.68, rad + (bleedN - 0.5) * 0.30);
      vec3 cotton = vec3(0.87, 0.855, 0.815) * (0.95 + 0.085 * gran);
      col = mix(col, cotton, washMask * 0.90);
    }
  #elif ART_STYLE == 6
    // 6: 无描边厚涂油画
    vec3 paint = kuwahara(vUv, px, onBody ? 3.2 : 4.4, col);
    col = mix(col, paint, onBody ? 0.88 : 0.92);
    float l0 = plum(col);
    float lL = plum(safeCol(vUv + vec2(-2.4, 2.4) * px, col));
    float ridge = clamp((l0 - lL) * 2.8, -0.22, 0.44);
    col += vec3(1.0, 0.91, 0.72) * max(0.0, ridge) * 0.30;
    col -= vec3(0.05, 0.04, 0.08) * max(0.0, -ridge) * 0.26;
  #elif ART_STYLE == 8
    // 8: 无描边复古海报水粉
    float bX = (afbm(sp * vec2(0.016, 0.052)) - 0.5) * 2.4;
    float bY = (afbm(sp * vec2(0.016, 0.052) + vec2(8.3, 4.1)) - 0.5) * 1.4;
    vec2 gUv = clamp(vUv + vec2(bX, bY) * px, 0.0, 1.0);
    vec3 flatBlock = kuwahara(gUv, px, onBody ? 2.6 : 3.6, col);
    col = mix(col, flatBlock, 0.92);
    vec2 cr = interiorCrease(gUv, px * 1.1);
    col = mix(col, asat(col * vec3(0.72, 0.68, 0.88), 1.24), cr.x * 0.28);
    float card = avn2(sp * 0.36) * 0.6 + avn2(sp * 0.92) * 0.4;
    col = asat(col, 1.16) * (0.96 + 0.075 * card);
  #else
    // 9: 双城之战 Arcane Fortiche — 雕塑棱角笔触合并 + 锐利炭墨折缝/衣褶结构线 + 电影冷暖分色对比
    vec3 paint = kuwahara(vUv, px, onBody ? 2.15 : 3.2, col);
    col = mix(col, paint, onBody ? 0.66 : 0.86);
    float l0 = plum(col);
    float lL = plum(safeCol(vUv + vec2(-1.8, 1.8) * px, col));
    float ridge = clamp((l0 - lL) * 2.5, -0.18, 0.26);
    col += vec3(1.0, 0.90, 0.72) * max(0.0, ridge) * 0.22;
    col -= vec3(0.05, 0.07, 0.10) * max(0.0, -ridge) * 0.18;
    vec2 cr = interiorCrease(vUv, px * 1.05);
    float gSeam = garmentSeam(vUv, px * 1.00);
    float nib = avn2(sp * 0.075);
    vec3 arcInk = vec3(0.014, 0.011, 0.014);
    col = mix(col, arcInk, clamp(cr.x * (0.72 + 0.24 * nib) * 0.82 + gSeam * (0.82 + 0.18 * nib) * 0.90, 0.0, 0.92));
    float pl2 = plum(col);
    // 轻微电影胶片 S 曲线与暗部冷青 / 亮部暖金分色
    col = clamp(mix(col, col * col * (3.0 - 2.0 * col), 0.16), 0.0, 1.0);
    col *= mix(vec3(0.92, 0.99, 1.05), vec3(1.05, 0.99, 0.92), smoothstep(0.22, 0.76, pl2));
    float grain = avn2(sp * 0.36) * 0.6 + avn2(sp * 0.94) * 0.4;
    col *= (0.978 + 0.044 * grain);
  #endif

  if (base.a < 0.01) { gl_FragColor = vec4(0.0); return; }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), base.a);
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
  let gRT = null, sA = null, sB = null, colorRT = null; const sz = new THREE.Vector2();
  const mk = () => new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
  function ensure(w, h) {
    if (gRT && gRT.width === w && gRT.height === h) return;
    if (!gRT) { gRT = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
      gRT.depthTexture = new THREE.DepthTexture(w, h); gRT.depthTexture.type = THREE.UnsignedIntType; gRT.depthTexture.minFilter = gRT.depthTexture.magFilter = THREE.NearestFilter; sA = mk(); sB = mk(); }
    gRT.setSize(w, h); sA.setSize(w, h); sB.setSize(w, h);
    if (colorRT) colorRT.setSize(w, h);
  }
  function ensureColorRT(w, h) {
    if (!colorRT) {
      colorRT = new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        type: THREE.UnsignedByteType,
        generateMipmaps: false,
      });
    } else if (colorRT.width !== w || colorRT.height !== h) {
      colorRT.setSize(w, h);
    }
    return colorRT;
  }
  const common = { tG: { value: null }, tD: { value: null }, uRes: { value: new THREE.Vector2() }, uPInv: { value: new THREE.Matrix4() }, uPush: { value: OL2.push } };
  const seedMat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: Q_VS, fragmentShader: SEED_FS, depthTest: false, depthWrite: false });
  const jfaMat = new THREE.ShaderMaterial({ uniforms: { tS: { value: null }, uRes: common.uRes, uStep: { value: 1 } }, vertexShader: Q_VS, fragmentShader: JFA_FS, depthTest: false, depthWrite: false });
  const artU = { value: 0 };
  const lightU = { value: new THREE.Vector3(-0.45, 0.75, 0.55) };
  const cu = { ...common, tS: { value: null }, uWmax: { value: 1 }, uCol: { value: cols }, uP: { value: new THREE.Matrix4() }, uPushK: { value: 0.3 }, uArt: artU, uLight: lightU };
  const compMat = new THREE.ShaderMaterial({ defines: { ART_STYLE: '0' }, uniforms: { ...cu, uCore: { value: 1 } }, vertexShader: Q_VS, fragmentShader: COMP_FS,
    depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true });   // 深度测试关掉时 GL 不写深度，所以用 Always
  const fringeMat = new THREE.ShaderMaterial({ defines: { ART_STYLE: '0' }, uniforms: { ...cu, uCore: { value: 0 } }, vertexShader: Q_VS, fragmentShader: COMP_FS,
    transparent: true, depthTest: true, depthFunc: THREE.LessEqualDepth, depthWrite: false });   // 深度测试关掉时 GL 不写深度，所以用 Always
  const paperMat = new THREE.ShaderMaterial({ defines: { ART_STYLE: '0' }, uniforms: { uBg: { value: new THREE.Color(0xf4efe6) }, uArt: artU, uRes: common.uRes }, vertexShader: Q_VS, fragmentShader: PAPER_FS,
    depthTest: false, depthWrite: false });
  const artPostMat = new THREE.ShaderMaterial({
    defines: { ART_STYLE: '1' },
    uniforms: { tColor: { value: null }, tG: common.tG, tD: common.tD, uRes: common.uRes, uArt: artU, uLight: lightU },
    vertexShader: Q_VS, fragmentShader: ART_POST_FS, depthTest: false, depthWrite: false,
  });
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
      const sleeve = binding && ['box-tee', 'fitted-tee', 'fitted-long'].includes(m.userData.wardrobe?.id);
      s.set(m, sleeve ? sleeveG : binding ? bindingG : bodyG);
    }
    for (const m of hairMeshes()) s.set(m, hairG);
    return s;
  }
  renderer.render = function (sc, cam) {
    if (sc !== scene || !st.enabled || sc.overrideMaterial || !cam) return inner(sc, cam);
    const t0 = performance.now();
    const tgt = renderer.getRenderTarget();
    let w, h; if (tgt) { w = tgt.width; h = tgt.height; } else { renderer.getDrawingBufferSize(sz); w = sz.x; h = sz.y; }
    if (!w || !h) return inner(sc, cam);
    const aux = [], hidden = [], swapped = [];
    const cm = cam.layers.mask, bg = sc.background, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear;
    let rendered = false;
    try {
      for (const h of hullMeshes()) h.visible = false;
      ensure(w, h);
      if (st.auxFix !== false) sc.traverse(o => { if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && isAux(o)) { aux.push([o, o.layers.mask]); o.layers.mask = AUX; } });
      if (aux.length) cam.layers.mask = cm & ~AUX;
      // 1) G 缓冲
      const G = gSet();
      sc.traverse(o => { if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && o.visible) { if (G.has(o)) { swapped.push([o, o.material]); o.material = G.get(o); } else { o.visible = false; hidden.push(o); } } });
      sc.background = null; renderer.setClearColor(0, 0); renderer.setRenderTarget(gRT); renderer.clear(); inner(sc, cam);
      for (const [o, m] of swapped) o.material = m; swapped.length = 0;
      for (const o of hidden) o.visible = true; hidden.length = 0;
      sc.background = bg; renderer.setClearColor(cc, ca);
      // 2) 种子 + 3) JFA（无描边纯绘画媒介：5 透明水彩 / 6 厚涂油画 / 8 复古水粉 直接跳过 JFA 与描边！）
      const artInt = Math.round(st.art);
      const useOutline = artInt !== 5 && artInt !== 6 && artInt !== 8;
      const useArtPost = artInt > 0 && artInt !== 7;
      common.tG.value = gRT.texture; common.tD.value = gRT.depthTexture; common.uRes.value.set(w, h); common.uPInv.value.copy(cam.projectionMatrixInverse);
      const wmax = OL2.frac * 3 * h; compMat.uniforms.uWmax.value = wmax;
      renderer.autoClear = false;
      let src = sA, dst = sB;
      if (useOutline) {
        quad.material = seedMat; renderer.setRenderTarget(sA); inner(qScene, qCam);
        let step = 1; while (step * 2 <= wmax + 1) step *= 2;
        const steps = []; if (!st.seedOnly) { for (let s = step; s >= 1; s >>= 1) steps.push(s); steps.push(1); }
        quad.material = jfaMat; for (const s of steps) { jfaMat.uniforms.tS.value = src.texture; jfaMat.uniforms.uStep.value = s; renderer.setRenderTarget(dst); inner(qScene, qCam); [src, dst] = [dst, src]; }
      }
      // 4) 先清屏、（绘画模式画纸纹底）、按媒介决定是否画轮廓线，再画主画面
      const mainTgt = useArtPost ? ensureColorRT(w, h) : tgt;
      renderer.setRenderTarget(mainTgt);
      if (bg && bg.isColor) renderer.setClearColor(bg, 1); renderer.clear(); renderer.setClearColor(cc, ca);
      if (bg && bg.isColor && artInt > 0 && st.paperBg) { paperMat.uniforms.uBg.value.copy(bg); quad.material = paperMat; inner(qScene, qCam); }
      if (useOutline) {
        cu.tS.value = src.texture; cu.uP.value.copy(cam.projectionMatrix);
        if (artInt === 0) { quad.material = compMat; inner(qScene, qCam); }
      }
      const bgKeep = sc.background; if (bgKeep && bgKeep.isColor) sc.background = null;
      inner(sc, cam); sc.background = bgKeep;
      if (useOutline) { quad.material = fringeMat; inner(qScene, qCam); }
      if (useArtPost) {
        renderer.setRenderTarget(tgt);
        renderer.setClearColor(0, 0);
        renderer.clear();
        renderer.setClearColor(cc, ca);
        artPostMat.uniforms.tColor.value = mainTgt.texture;
        quad.material = artPostMat;
        inner(qScene, qCam);
      }
      // 5) 只画辅助物（不清屏、无背景），叠在线外沿之上
      if (aux.length) {
        cam.layers.mask = AUX; const sm = renderer.shadowMap, sa = sm.autoUpdate; sm.autoUpdate = false; sc.background = null;
        inner(sc, cam);
        sc.background = bgKeep; sm.autoUpdate = sa;
      }
      rendered = true;
    } catch (err) {
      if (!st.lastErr) { st.lastErr = err?.message || String(err); console.error('ssoutline fallback to hull:', err); }
      st.enabled = false;
      for (const h of hullMeshes()) h.visible = !h.parent || h.parent.visible;
    } finally {
      for (const [o, m] of swapped) o.material = m;
      for (const o of hidden) o.visible = true;
      for (const [o, m] of aux) o.layers.mask = m;
      cam.layers.mask = cm;
      sc.background = bg;
      renderer.autoClear = ac;
      renderer.setRenderTarget(tgt);
      renderer.setClearColor(cc, ca);
    }
    if (!rendered) return inner(sc, cam);
    if (st.seedOnly) { st.dbg = { w, h, seed: new Uint8Array(w * h * 4) }; renderer.readRenderTargetPixels(sA, 0, 0, w, h, st.dbg.seed); }
    st.frames++; st.ms += performance.now() - t0;
  };
  return {
    setEnabled(v) { st.enabled = !!v; },
    setArtStyle(v) {
      const n = Number(v) || 0;
      const key = String(n);
      st.art = n;
      artU.value = n;
      for (const m of [compMat, fringeMat, paperMat]) {
        if (m.defines?.ART_STYLE !== key) { m.defines = { ...(m.defines || {}), ART_STYLE: key }; m.needsUpdate = true; }
      }
      if (n > 0 && n !== 7 && artPostMat.defines?.ART_STYLE !== key) {
        artPostMat.defines = { ...(artPostMat.defines || {}), ART_STYLE: key };
        artPostMat.needsUpdate = true;
      }
    },
    setLightDir(v) { if (v) lightU.value.copy(v); },
    setPaperBg(v) { st.paperBg = !!v; },
    setRegionShade(idx, hex) {
      if (idx >= 0 && idx < 4 && cols[idx]) cols[idx].copy(inkCol(hex));
    },
    get enabled() { return st.enabled; }, info: st,
  };
}
