/* ssoutline.js（关节根治 r3 · D，2026-12-04）：屏幕空间描边，替代「反向外壳」描边。
 * 为什么：反向外壳是把网格沿法线外扩再背面渲染，蒙皮在关节折缝处只要有一点翻折/互穿，外壳就从前表面中间钻出来 → 撕裂线。
 *   屏幕空间描边只看最终画面的几何：深度跳变（遮挡轮廓）、物体 ID 边（头发/身体）、强法线折角，连续表面中间不会出线。
 * 管线（每帧，主场景渲染时）：
 *   1) G 缓冲：只画有描边的网格（身体蒙皮网格 + 头发），输出 视空间法线 xy / 部位 id / 该点描边宽度（与外壳同一公式：屏幕比例 frac、距离开方、按部位系数），深度进 DepthTexture；
 *   2) 种子：前景像素 q 若某个 4 邻域像素 n 比「q 的切平面在 n 处的深度」更远超过阈值 thr（= 外壳后推量 olpush·z/4.95，与原描边同阈值），q 是一个轮廓种子；
 *      头发/身体交界阈值 ×0.3。仅在种子处按 5×5 邻域覆盖量估计亚像素位置。
 *   3) Jump Flood：每个像素找最近的种子（log2(最大线宽) 遍，每遍 9 次取样）；
 *   4) 合成：像素 p 离最近种子 s 的距离 ≤ s 的线宽、且 p 在 s 之后（背景或更远的表面）→ 画 s 部位的描边色；外沿 1 px 线性抗锯齿；
 *      gl_FragDepth 写 s 的深度，前面若有别的物体会挡住线（与原外壳一样参与深度测试）。
 * 开销：外壳那一遍蒙皮几何换成 G 缓冲一遍，Jump Flood 每遍 9 次取样，复用两张 RGBA8。
 *   5) 辅助物（depthTest:false 材质、TransformControls 子树）放到单独图层：G 缓冲和主画面都不画，画完外沿后单独再画一遍叠在最上
 *      （2026-12-06 修旋转圆环与描边交界毛刺：根因是圆环被画进 G 缓冲；无辅助物时跳过、画面不变）。
 * 接口：installSSOutline(...) → { setEnabled(bool), enabled, info }；toon-r6 在 ?ssol=0 时不安装（回原外壳）。 */
import * as THREE from 'three';
import { summerField } from './art-summer.js';
import { drawCourt } from './art-court.js';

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
uniform bool uPaintFace;
varying vec3 vN; varying vec4 vW; varying float vWid;
void main() {
  float id = uId;
  if (uHasW > 0.5) { int r = 0; float m = vW.x; if (vW.y > m) { m = vW.y; r = 1; } if (vW.z > m) { m = vW.z; r = 2; } if (vW.w > m) { m = vW.w; r = 3; } id = float(r + 1); }
  #ifdef CLOTH_BINDING
  if (vBinding > 0.12) id = id == 3.0 ? 6.0 : 7.0;
  #endif
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  // The blue byte stores IDs 0..7 directly. For this shirt encode a rest-space
  // strip plus the binding flag. Adjacent strips never draw a seam by themselves.
  #ifdef SLEEVE_OVERLAP
  id = 8.0 + 2.0 * floor(clamp(vRestX + 0.5, 0.0, 0.9999) * 124.0) + (id == 7.0 ? 1.0 : 0.0);
  #endif
  gl_FragColor = vec4(n.xy * 0.5 + 0.5, id / 255.0, uPaintFace ? 0.0 : clamp(vWid, 0.0, 1.0));
}`;
const Q_VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
// Tags 6 and 7 mark trouser and shirt bindings. Sleeve tags also store
// the rest-space strip index, with their low bit reserved for the binding.
const REGIONS = /* glsl */`
float region(float t) { return t >= 7. ? 2. : (t == 6. ? 3. : t); }
bool isBinding(float t) { return t == 6. || (t >= 7. && mod(t, 2.) > .5); }
`;
const COMMON = /* glsl */`
${REGIONS}
uniform float uSeedGrid;
const float CLOTH_GAP = .028;
uniform sampler2D tG; uniform sampler2D tD; uniform vec2 uRes; uniform mat4 uPInv; uniform float uPush;
vec3 viewPos(vec2 px, float d) { vec4 c = vec4((px + 0.5) / uRes * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vec4 v = uPInv * c; return v.xyz / v.w; }
vec3 rayPt(vec2 px, float ndcZ) { vec4 v = uPInv * vec4((px + 0.5) / uRes * 2.0 - 1.0, ndcZ, 1.0); return v.xyz / v.w; }
float dAt(vec2 px) { return texture2D(tD, (px + 0.5) / uRes).x; }
vec4 gAt(vec2 px) { return texture2D(tG, (px + 0.5) / uRes); }
float tag(vec4 g) { return floor(g.z * 255.0 + 0.5); }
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
  vec2 n = q + off; if (n.x < 0.0 || n.y < 0.0 || n.x >= uRes.x || n.y >= uRes.y) return false;
  float dn = dAt(n); if (dn >= 1.0) return true;                        // 邻居是背景 → 外轮廓
  vec3 Pn = viewPos(n, dn);
  float thr = uPush * (-Pq.z / 4.95);
  vec4 gn = gAt(n); float tn = tag(gn), idq = region(tq), idn = region(tn);
  if (separatePanels(tq, tn) && Pq.z > Pn.z) return true;
  // A fitted binding often touches the skin without a depth discontinuity.
  if (isBinding(tq) && idn == 1.0) return true;
  bool objEdge = (idq == 5.0) != (idn == 5.0);
  float t2 = thr * (objEdge ? 0.3 : 1.0);
  if (idq == 5. && idn == 5.) t2 = max(t2, .011);
  float direct = Pq.z - Pn.z;
  // At grazing angles a continuous sleeve can generate false seeds one
  // texel behind the real seam. They steal its nearest pixel even when
  // their own ink is rejected later. Keep actual panel crossings above.
  if (idq == idn && (idq == 2. || idq == 3.) && direct < CLOTH_GAP) return false;
  // Continuous surfaces need no ray-plane intersection or opposite sample.
  if (direct <= t2) return false;
  // q 的切平面沿 n 的视线求交，得到「连续表面上 n 应有的深度」
  vec3 A = rayPt(n, -1.0), B = rayPt(n, 1.0), D = B - A; float den = dot(Nq, D);
  float zp = -1e9; if (abs(den) > 1e-6) { float t = dot(Nq, Pq - A) / den; zp = (A + t * D).z; }
  float gap = (abs(den) > 1e-6) ? (zp - Pn.z) : 0.0;                    // >0：n 比切平面预测更远（视空间 z 为负）
  if (Nq.z > 0.35 && gap > t2) return true;
  // 掠射（切平面几乎平行视线）时切平面预测不可靠 → 改用二阶差分：跳变量减去 q 另一侧的坡度
  vec2 o = q - off; float dq2 = 0.0;
  if (o.x >= 0.0 && o.y >= 0.0 && o.x < uRes.x && o.y < uRes.y) { float dO = dAt(o); if (dO < 1.0) dq2 = max(0.0, viewPos(o, dO).z - Pq.z); }
  return direct - dq2 > t2;
}
void main() {
  vec2 q = floor(vUv * uRes); float d = dAt(q);
  if (d >= 1.0) { gl_FragColor = vec4(1.0); return; }
  vec4 g = gAt(q); vec3 Pq = viewPos(q, d); vec3 Nq = vec3(g.xy * 2.0 - 1.0, 0.0); Nq.z = sqrt(max(0.0, 1.0 - dot(Nq.xy, Nq.xy)));
  float tq = tag(g);
  if (tq == 0.) { gl_FragColor = vec4(1.0); return; } // Opaque prop, no ink seed.
  bool s = disc(q, Pq, Nq, tq, vec2(1.0, 0.0)) || disc(q, Pq, Nq, tq, vec2(-1.0, 0.0)) || disc(q, Pq, Nq, tq, vec2(0.0, 1.0)) || disc(q, Pq, Nq, tq, vec2(0.0, -1.0));
  if (!s) { gl_FragColor = vec4(1.0); return; }
  // Reconstruct the contour between pixels from the local foreground area.
  // An axis-aligned edge has ten outside neighbours. Convex stair corners move
  // inward, concave ones outward. Keep the source texel for IDs and depth.
  float count = 0.;
  vec2 normal = vec2(0.);
  for (int y = -2; y <= 2; ++y) for (int x = -2; x <= 2; ++x) {
    if (x == 0 && y == 0) continue;
    vec2 off = vec2(float(x),float(y));
    float t = tag(gAt(q + off));
    if (region(tq) != region(t) || separatePanels(tq, t)) {
      normal += off;
      count += 1.;
    }
  }
  vec2 offset = normal * inversesqrt(max(dot(normal,normal), 1.)) * clamp((10.-count)/5., -.42, .42);
  vec2 pos = floor((q + .5 + offset) * uSeedGrid);
  gl_FragColor = vec4(enc16(pos.x), enc16(pos.y));
}`;
const JFA_FS = /* glsl */`
uniform float uSeedGrid;
uniform sampler2D tS; uniform vec2 uRes; uniform float uStep;
varying vec2 vUv;
float dec16(vec2 e) { return floor(e.x * 255.0 + 0.5) + 256.0 * floor(e.y * 255.0 + 0.5); }
void main() {
  vec2 p = floor(vUv * uRes); vec2 center = (p + .5) * uSeedGrid - .5;
  float best = 1e20; vec4 nearest = vec4(1.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = p + vec2(float(i), float(j)) * uStep; if (o.x < 0.0 || o.y < 0.0 || o.x >= uRes.x || o.y >= uRes.y) continue;
    vec4 e = texelFetch(tS, ivec2(o), 0);
    if (e.y == 1.0) continue; // Empty seed (65535). Valid screen coordinates are below 65280.
    vec2 dd = vec2(dec16(e.xy), dec16(e.zw)) - center;
    float l = dot(dd, dd); if (l < best) { best = l; nearest = e; } }
  gl_FragColor = nearest;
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
  vec2 p = floor(vUv * uRes); vec4 e = texture2D(tS, (p + 0.5) / uRes);
  if (e.y == 1.) discard;
  vec2 pos = (vec2(dec16(e.xy), dec16(e.zw)) + .5) / uSeedGrid;
  vec2 s = floor(pos);
  float ds = dAt(s); vec4 gs = gAt(s); float w = gs.w * uWmax; float l = length(p + .5 - pos);
  float sourceTag = tag(gs), destTag = tag(gAt(p));
  if (destTag == 0. && dAt(p) < ds) discard;
  bool binding = isBinding(sourceTag);
  bool overlap = false;
  if (sourceTag >= 8.0 && destTag >= 8.0 && l < w + 1.0) {
    vec2 edge = vec2(0.0);
    for (int i = 0; i < 4; ++i) {
      vec2 off = i < 2 ? vec2(i == 0 ? 1.0 : -1.0, 0.0) : vec2(0.0, i == 2 ? 1.0 : -1.0);
      if (separatePanels(sourceTag, tag(gAt(s + off))) && ds < dAt(s + off)) edge += off;
    }
    overlap = dot(edge, edge) > 0.0;
    if (overlap) l = length(p + .5 - pos - .5 * normalize(edge));
  }
  #if ART_STYLE > 0
    float nLine = vn2(p * 0.085);
    float nTooth = vn2(p * 0.38) * 0.65 + vn2(p * 0.95) * 0.35;
    vec3 Ns = vec3(gs.xy * 2.0 - 1.0, 0.0); Ns.z = sqrt(max(0.0, 1.0 - dot(Ns.xy, Ns.xy)));
    // The thin folded rim exposes several different normals within a pixel.
    // Keep a single tone along the trim, with each style's own nib and texture.
    float sNl = (binding || overlap) ? .18 : dot(Ns, normalize(uLight));
    float found = 1.0;
    #if ART_STYLE == 1
      // 1: 新海诚日漫 — 极纤细通透的剧场版彩色线稿，受光侧融进阳光泛光
      found = mix(0.88, 0.30, smoothstep(0.14, 0.76, sNl));
      w *= 0.48 * (0.82 + 0.28 * nLine) * (0.72 + 0.32 * found);
    #elif ART_STYLE == 2
      // A continuous, narrow warm outline with more weight in shade.
      found = mix(.99,.79,smoothstep(.12,.85,sNl));
      float nib = max(1.16*clamp(uRes.y/850.,.84,2.5),w*.62);
      w = nib*(.90+.24*nLine)*found;
    #elif ART_STYLE == 3
      found = mix(1.,.71,smoothstep(.10,.74,sNl));
      float nib = max(1.35*clamp(uRes.y/850.,.85,2.5),w*.67);
      w = nib*(.65+.83*nLine)*found;
    #elif ART_STYLE == 4
      // 4: 炭笔素描 — 仅背光侧极轻断续炭粉边，受光白粉面完全无黑线！
      found = mix(0.88, 0.02, smoothstep(-0.04, 0.54, sNl));
      w *= 0.42 * (0.56 + 0.72 * nLine) * (0.28 + 0.76 * found);
    #elif ART_STYLE == 7
      found = mix(.74,.18,smoothstep(-.05,.75,sNl));
      w = max(.95,w*.59)*(.65+.85*nLine);
    #elif ART_STYLE == 9
      found = mix(.98,.51,smoothstep(.10,.72,sNl));
      w = max(1.04,w*.72)*(.77+.49*nLine)*found;
    #elif ART_STYLE == 10
      found = mix(.98,.78,smoothstep(.08,.84,sNl));
      w = max(1.24*clamp(uRes.y/850.,.88,2.8),w*.63)*(.94+.13*nLine)*found;
    #elif ART_STYLE == 11
      found = 1.;
      float pen = max(1.57*clamp(uRes.y/850.,.91,3.),w*.81);
      w = pen*mix(1.08,.87,smoothstep(.1,.73,sNl));
      if (sourceTag == 1. && destTag == 1.) w *= .55;
    #elif ART_STYLE == 12
      found = mix(.98,.63,smoothstep(.08,.87,sNl));
      float nib = max(1.18*clamp(uRes.y/850.,.86,2.5),w*.60);
      w = nib*(.65+.69*nLine)*found;
      if (sourceTag == 1. && destTag == 1.) w *= .62;
    #else
      found = 0.0; w = 0.0;
    #endif
  #endif
  // A sleeve crossing the torso gets one fine internal line. Apply the cap
  // after the style's minimum nib width so it survives at every zoom level.
  if (overlap) w = max(.84, w * .31);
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
  #elif ART_STYLE == 10 || ART_STYLE == 11 || ART_STYLE == 12
    a *= found;
  #elif ART_STYLE > 0
    a = 0.0;
  #endif
  #if ART_STYLE > 0
    if (a <= 0.02) discard;
  #endif
  // Only opaque pixels may write the depth prepass. Blend the fringe once.
  if (uCore > 0.5 && a < 1.0) discard;
  vec3 Ps = viewPos(s, ds); float thr = uPush * (-Ps.z / 4.95); vec4 c4 = uP * vec4(Ps.xy, Ps.z - thr * uPushK, 1.0);
  int id = int(region(sourceTag)); vec3 c = uCol[0];
  if (overlap) {
    float z = viewPos(p, dAt(p)).z;
    c4 = uP * vec4(Ps.xy, max(Ps.z, z) + 0.004, 1.0);
  } else if (id == 2 || id == 3) {
    float dest = region(destTag);
    float destZ = viewPos(p, dAt(p)).z;
    // The same rounded surface can wind up behind its own silhouette.
    // Keep depth breaks between folds and the separate-panel case above.
    bool inner = false;
    #if ART_STYLE == 0
      // With MSAA, part of the first fabric pixel can still show skin.
      // Include that pixel only where the rib actually meets the skin.
      if (binding && all(equal(s, p))) {
        inner = tag(gAt(s+vec2(1.,0.))) == 1. || tag(gAt(s-vec2(1.,0.))) == 1. ||
                tag(gAt(s+vec2(0.,1.))) == 1. || tag(gAt(s-vec2(0.,1.))) == 1.;
      }
    #endif
    if (!inner && dest == float(id) && abs(Ps.z - destZ) < (binding ? .035 : CLOTH_GAP)) discard;
    if (inner || (binding && dest == 1. && abs(Ps.z - destZ) < .006)) {
      c4 = uP * vec4(Ps.xy, max(Ps.z,destZ) + .001, 1.);
    }
  }
  if (id == 2) c = uCol[1]; else if (id == 3) c = uCol[2]; else if (id == 4) c = uCol[3]; else if (id == 5) c = uCol[4];
  #if ART_STYLE == 1
    c = mix(c * 1.12, vec3(0.045, 0.026, 0.11), smoothstep(0.2, 0.8, sNl) * 0.48);
  #elif ART_STYLE == 2
    c = id == 1 ? vec3(.105,.047,.043) : mix(vec3(.043,.027,.042),c,.14);
  #elif ART_STYLE == 3
    c = vec3(0.004, 0.004, 0.007);
  #elif ART_STYLE == 4
    c = vec3(0.014, 0.012, 0.012);
  #elif ART_STYLE == 7
    c = mix(c * 0.86, vec3(0.08, 0.055, 0.06), 0.32);
  #elif ART_STYLE == 9
    c = vec3(0.012, 0.009, 0.012);
  #elif ART_STYLE == 10
    c = id == 1 ? vec3(.127,.047,.026) : mix(vec3(.033,.035,.027),c,.15);
  #elif ART_STYLE == 11
    c = vec3(.007,.005,.027);
  #elif ART_STYLE == 12
    c = id == 1 ? vec3(.050,.021,.017) : vec3(.014,.010,.014);
  #endif
  gl_FragColor = vec4(c, a); gl_FragDepth = clamp((c4.z / c4.w) * 0.5 + 0.5, 0.0, 1.0);
  #include <colorspace_fragment>
}`;
const PAPER_FS = /* glsl */`
#ifndef ART_STYLE
#define ART_STYLE 0
#endif
uniform vec3 uBg; uniform float uArt; uniform vec2 uRes;
#if ART_STYLE == 10 || ART_STYLE == 12
uniform sampler2D uField;
#endif
#if ART_STYLE == 10 || ART_STYLE == 12 || ART_STYLE == 13 || ART_STYLE == 14 || ART_STYLE == 15 || ART_STYLE == 16 || ART_STYLE == 17 || ART_STYLE == 18
uniform vec4 uFeet[2];
#endif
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
    float wash = vn2(vUv*6.)*.08 + vn2(p*.045)*.014;
    float sky = smoothstep(.08,1.08,vUv.y+.25*dv.x+wash);
    c = mix(vec3(1.,.916,.784),vec3(.464,.742,.817),sky);
    c += vec3(.085,.052,.042)*(1.-smoothstep(.07,.64,length(dv+vec2(.23,-.15))));
    if (uBg.r < .2) c = mix(vec3(.042,.057,.104),vec3(.176,.319,.369),sky);
  #elif ART_STYLE == 3
    float grain = (vn2(p*.46)+vn2(p*.85))*.5;
    c = vec3(.976,.961,.918)*(.98+.04*grain)*(1.-dot(dv,dv)*.065);
    if (uBg.r < .2) c *= vec3(.65,.63,.60);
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
    // Underpainting, lighter near the key. Let the canvas show through.
    vec2 q = vec2(dv.x+.55*dv.y,dv.y-.55*dv.x);
    float scuff = vn2(q*vec2(6.,23.))*.48+vn2(q*vec2(16.,88.))*.36+vn2(q*vec2(48.,276.))*.16;
    float wash = .24*vn2(dv*6.)+.26*scuff;
    float pool = smoothstep(.13,.95,length((dv+vec2(.14,-.18))*vec2(1.15,1.))+.58*dv.x+wash);
    c = mix(vec3(.875,.708,.491),vec3(.155,.245,.264),pool);
    c *= (.89+.22*scuff)*vig;
    if (uBg.r < .2) c *= vec3(.37,.45,.48);
  #elif ART_STYLE == 8
    float tooth = vn2(p * 0.40) * 0.58 + vn2(p * 1.05) * 0.42;
    c *= (0.955 + 0.08 * tooth) * vig;
  #elif ART_STYLE == 9
    vec2 q = vec2(dv.x+.62*dv.y,dv.y-.62*dv.x);
    float dry = vn2(q*vec2(9.,87.))*.6+vn2(q*vec2(35.,316.))*.4;
    float slant = q.x+.42*q.y+.12*dry+.05*vn2(q*8.);
    float light = 1.-smoothstep(.10,.62,length((dv-vec2(.09,.13))*vec2(.96,1.12)));
    float beam = 1.-smoothstep(-.33,-.04,slant);
    c = mix(vec3(.009,.014,.035),vec3(.024,.177,.204),light+.13*dry);
    c = mix(c,vec3(.52,.202,.078),beam*(.19+.58*vUv.y));
    c += vec3(.17,.072,.023)*(1.-smoothstep(.0,.036,abs(slant+.22)))*dry;
    c *= (.83+.34*dry)*vig;
  #elif ART_STYLE == 10
    vec2 uv = .5+dv*vec2(min(1.,.5*uRes.x/uRes.y),1.);
    // Uneven dry-brush edges where sky, clouds and foliage meet.
    vec2 texel = vec2(1./2048.,1./1024.);
    vec2 q = uv / texel;
    float water = vn2(q*.087);
    float grain = vn2(q*.54);
    vec2 warp = vec2(grain+water-1.,vn2(q*.19)-.5);
    c = texture2D(uField,uv+texel*warp*2.).rgb;
    c *= .948+.042*water+.062*grain;
    // Two soft strokes on the grass follow the projected soles. Suppress
    // them for raised feet, close-ups and anything above the meadow.
    float shadow = 0.;
    for (int i=0;i<2;i++) {
      vec2 d = (vUv-uFeet[i].xy)*vec2(uRes.x/uRes.y,1.) / max(.001,uFeet[i].z);
      d.x -= .17;
      d.y -= .045;
      float r = length(d*vec2(.84,3.7)) + .17*(water+grain-1.);
      shadow = max(shadow,(1.-smoothstep(.55,1.22,r))*uFeet[i].w);
    }
    c *= 1.-shadow*vec3(.58,.41,.12);
    if (uBg.r < .2) c *= vec3(.77,.82,.88);
  #elif ART_STYLE == 11
    // Cut-paper shapes and a clean sky-blue field for the cel portrait.
    vec2 q = dv*vec2(uRes.x/uRes.y,1.);
    float line = q.y-.42*q.x;
    float aa = 1.45/uRes.y;
    float sun = 1.-smoothstep(.347-aa,.347+aa,length(q-vec2(-.085,.074)));
    c = mix(vec3(.234,.675,.938),vec3(.389,.813,1.),smoothstep(-.20,.52,q.y));
    c = mix(c,vec3(1.,.719,.039),sun);
    float white = 1.-smoothstep(.010-aa,.010+aa,abs(line+.266));
    white += 1.-smoothstep(.003-aa,.003+aa,abs(line+.241));
    c = mix(c,vec3(1.,.986,.86),clamp(white,0.,1.));
    c = mix(c,vec3(.073,.344,.85),1.-smoothstep(-.314-aa,-.314+aa,line));
    if (uBg.r < .2) c = mix(vec3(.029,.071,.221)+c*.21,c,sun*.77+white*.45);
  #elif ART_STYLE == 12
    vec2 uv = .5+dv*vec2(min(1.,.5*uRes.x/uRes.y),1.);
    vec2 q = uv*vec2(2048.,1024.);
    float dry = vn2(q*.47)-.5;
    // Slight separation between the player and the spectator stands.
    c = texture2D(uField,uv+vec2(dry*.00025,(vn2(q*.24)-.5)*.00039),1.06).rgb;
    c = mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),.21)*(1.+dry*.032);
    float shadow = 0.;
    for (int i=0;i<2;i++) {
      vec2 d = (vUv-uFeet[i].xy)*vec2(uRes.x/uRes.y,1.) / max(.001,uFeet[i].z);
      d -= vec2(.12,.025);
      float r = length(d*vec2(.81,4.4))+.11*dry;
      shadow = max(shadow,((1.-smoothstep(.28,1.38,r))*.71+
                         (1.-smoothstep(.13,.83,r))*.29)*uFeet[i].w);
    }
    c *= 1.-shadow*vec3(.61,.58,.47);
    if (uBg.r < .2) c *= vec3(.72,.76,.84);
  #elif ART_STYLE == 13
    // Editorial Pop-Noir: high-key periwinkle-ice studio sweep (#CFD5F5) with
    // a whisper of vertical studio gradient and crisp hard-edged sole shadow (#959ECE).
    vec3 bgBot = vec3(0.5841, 0.6308, 0.8796);
    vec3 bgTop = vec3(0.6584, 0.7011, 0.9387);
    c = mix(bgBot, bgTop, smoothstep(0.05, 0.95, vUv.y));
    c += vec3(0.012, 0.012, 0.016) * (1.0 - smoothstep(0.0, 0.72, length(dv * vec2(1.05, 1.15))));
    if (uBg.r < .2) c = mix(vec3(0.105, 0.118, 0.235), vec3(0.158, 0.180, 0.335), smoothstep(0.05, 0.95, vUv.y));
    float shadow = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 d = (vUv - uFeet[i].xy) * vec2(uRes.x / uRes.y, 1.0) / max(0.001, uFeet[i].z);
      d -= vec2(0.14, 0.02);
      float r = length(d * vec2(0.86, 4.1));
      shadow = max(shadow, (1.0 - smoothstep(0.92, 1.04, r)) * uFeet[i].w);
    }
    vec3 soleSh = uBg.r < .2 ? vec3(0.045, 0.048, 0.110) : vec3(0.3005, 0.3419, 0.6172);
    c = mix(c, soleSh, shadow * 0.92);
  #elif ART_STYLE == 14
    // Japanese indie-zine Risograph: warm uncoated cream paper (#F4EFE4) with
    // delicate paper tooth and crisp flat slate-ochre sole shadow (#C6C0AE).
    float fiber = vn2(p * 0.42) * 0.58 + vn2(p * 1.08) * 0.42;
    vec3 zineBot = vec3(0.8632, 0.8070, 0.6939);
    vec3 zineTop = vec3(0.9047, 0.8632, 0.7758);
    c = mix(zineBot, zineTop, smoothstep(0.0, 0.85, vUv.y)) * (0.986 + 0.026 * fiber);
    if (uBg.r < .2) c *= vec3(0.42, 0.40, 0.38);
    float shadow = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 d = (vUv - uFeet[i].xy) * vec2(uRes.x / uRes.y, 1.0) / max(0.001, uFeet[i].z);
      d -= vec2(0.13, 0.02);
      float r = length(d * vec2(0.84, 4.0));
      shadow = max(shadow, (1.0 - smoothstep(0.88, 1.04, r)) * uFeet[i].w);
    }
    vec3 soleSh = uBg.r < .2 ? vec3(0.18, 0.17, 0.16) : vec3(0.5647, 0.5271, 0.4233);
    c = mix(c, soleSh, shadow * 0.88);
  #elif ART_STYLE == 15
    // Blender NPR Concept Paint: ultra-clean airy cool-mist studio sweep (#D8E0E7)
    // with zero dirty grain and a soft-edged cool-slate contact sole shadow (#B4BFC9).
    vec3 mistBot = vec3(0.6514, 0.7157, 0.7758); // #D3DCE4 linear
    vec3 mistTop = vec3(0.7231, 0.7758, 0.8308); // #DDE4EB linear
    c = mix(mistBot, mistTop, smoothstep(0.05, 0.95, vUv.y));
    if (uBg.r < .2) c = mix(vec3(0.115, 0.132, 0.158), vec3(0.160, 0.182, 0.215), smoothstep(0.05, 0.95, vUv.y));
    float shadow = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 d = (vUv - uFeet[i].xy) * vec2(uRes.x / uRes.y, 1.0) / max(0.001, uFeet[i].z);
      d -= vec2(0.11, 0.02);
      float r = length(d * vec2(0.84, 4.2));
      shadow = max(shadow, (1.0 - smoothstep(0.68, 1.15, r)) * uFeet[i].w);
    }
    vec3 soleSh = uBg.r < .2 ? vec3(0.055, 0.066, 0.088) : vec3(0.4564, 0.5210, 0.5841); // #B4BFC9 linear
    c = mix(c, soleSh, shadow * 0.78);
  #elif ART_STYLE == 16
    // Fashion Ink lookbook sheet: ultra-clean matte warm-ivory editorial paper (#F7F7F4)
    // with zero noise and a crisp flat cool-greige graphic sole shadow (#D6D5CF).
    vec3 ivoryBot = vec3(0.9131, 0.9131, 0.8796); // #F5F5F1 linear
    vec3 ivoryTop = vec3(0.9387, 0.9387, 0.9131); // #F8F8F5 linear
    c = mix(ivoryBot, ivoryTop, smoothstep(0.05, 0.95, vUv.y));
    if (uBg.r < .2) c = mix(vec3(0.085, 0.090, 0.095), vec3(0.115, 0.122, 0.128), smoothstep(0.05, 0.95, vUv.y));
    float shadow = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 d = (vUv - uFeet[i].xy) * vec2(uRes.x / uRes.y, 1.0) / max(0.001, uFeet[i].z);
      d -= vec2(0.12, 0.02);
      float r = length(d * vec2(0.84, 4.1));
      shadow = max(shadow, (1.0 - smoothstep(0.90, 1.03, r)) * uFeet[i].w);
    }
    vec3 soleSh = uBg.r < .2 ? vec3(0.032, 0.035, 0.038) : vec3(0.6724, 0.6654, 0.6240); // #D6D5CF linear
    c = mix(c, soleSh, shadow * 0.90);
  #elif ART_STYLE == 17
    // Japanese miniature craft-studio sweep: warm unbleached linen-cream backdrop (#F1E9DC)
    // with delicate woven linen/felt-mat grain and a cozy soft-feathered warm-taupe contact shadow.
    float weaveX = 0.5 + 0.5 * sin(p.x * 1.15 + (vn2(p * 0.08) - 0.5) * 1.4);
    float weaveY = 0.5 + 0.5 * sin(p.y * 1.15 + (vn2(p * 0.08 + 11.7) - 0.5) * 1.4);
    float linen = (weaveX * 0.5 + weaveY * 0.5) * 0.55 + vn2(p * 0.45) * 0.45;
    vec3 feltBot = vec3(0.7157, 0.6308, 0.5149); // #DDD0BC linear (warm craft-studio oat-linen)
    vec3 feltTop = vec3(0.8148, 0.7454, 0.6376); // #E9DFCF linear
    c = mix(feltBot, feltTop, smoothstep(0.04, 0.92, vUv.y));
    c *= (0.980 + 0.032 * linen) * (0.94 + 0.06 * vig);
    if (uBg.r < .2) c = mix(vec3(0.022, 0.018, 0.015), vec3(0.036, 0.029, 0.025), smoothstep(0.04, 0.92, vUv.y)) * (0.96 + 0.06 * linen);
    float shadow = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 d = (vUv - uFeet[i].xy) * vec2(uRes.x / uRes.y, 1.0) / max(0.001, uFeet[i].z);
      d -= vec2(0.11, 0.02);
      float r = length(d * vec2(0.78, 3.6));
      shadow = max(shadow, (1.0 - smoothstep(0.55, 1.25, r)) * uFeet[i].w);
    }
    vec3 soleSh = uBg.r < .2 ? vec3(0.008, 0.006, 0.005) : vec3(0.4508, 0.3712, 0.2961);
    c = mix(c, soleSh, shadow * 0.74);
  #elif ART_STYLE == 18
    // Minimalist designer-toy lightbox cyclorama: sculpted matte pearl-stone sweep (#E3E2DD)
    // with soft overhead gallery spotlight pool and crisp diffused tabletop contact shadow.
    float fineMat = vn2(p * 0.62) * 0.55 + vn2(p * 1.85) * 0.45;
    float domeGlow = 1.0 - smoothstep(0.04, 0.82, length((vUv - vec2(0.46, 0.64)) * vec2(1.05, 1.18)));
    vec3 cycBot = vec3(0.568, 0.562, 0.548); // grounded matte stone studio floor
    vec3 cycTop = vec3(0.768, 0.766, 0.752); // soft gallery cyclorama upper wall
    c = mix(cycBot, cycTop, smoothstep(0.04, 0.88, vUv.y));
    c += vec3(0.088, 0.087, 0.082) * domeGlow;
    c *= (0.988 + 0.018 * fineMat) * (0.91 + 0.09 * vig);
    if (uBg.r < .2) {
      vec3 dBot = vec3(0.016, 0.017, 0.021);
      vec3 dTop = vec3(0.034, 0.036, 0.044);
      c = (mix(dBot, dTop, smoothstep(0.04, 0.88, vUv.y)) + vec3(0.018, 0.020, 0.026) * domeGlow) * (0.98 + 0.025 * fineMat);
    }
    float shadow = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 d = (vUv - uFeet[i].xy) * vec2(uRes.x / uRes.y, 1.0) / max(0.001, uFeet[i].z);
      d -= vec2(0.09, 0.018);
      float r = length(d * vec2(0.75, 3.4));
      shadow = max(shadow, (1.0 - smoothstep(0.44, 1.20, r)) * uFeet[i].w);
    }
    vec3 soleSh = uBg.r < .2 ? vec3(0.005, 0.005, 0.007) : vec3(0.285, 0.290, 0.308);
    c = mix(c, soleSh, shadow * 0.78);
  #endif
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;
const ART_POST_FS = /* glsl */`
#ifndef ART_STYLE
#define ART_STYLE 1
#endif
#if ART_STYLE == 2 || ART_STYLE == 3 || ART_STYLE == 7 || ART_STYLE == 9 || ART_STYLE == 10 || ART_STYLE == 11 || ART_STYLE == 12 || ART_STYLE == 13 || ART_STYLE == 14 || ART_STYLE == 15 || ART_STYLE == 16 || ART_STYLE == 17 || ART_STYLE == 18
#define INK_POST
#endif
uniform sampler2D tColor;
uniform sampler2D tG;
uniform sampler2D tD;
uniform vec2 uRes;
uniform float uArt;
uniform float uBgKeep;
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
  #ifdef INK_POST
    return s.a > .5 ? s.rgb/s.a : fallback;
  #else
    return s.a > 0.5 ? s.rgb : fallback;
  #endif
}
#if ART_STYLE != 6
vec3 nAt(vec2 uv) {
  vec4 g = texture2D(tG, clamp(uv, 0.0, 1.0));
  #if ART_STYLE == 8
    // Expression pixels contain pigment in place of surface normals.
    if (g.a > .5) return vec3(0., 0., -1.);
  #endif
  vec3 n = vec3(g.xy * 2.0 - 1.0, 0.0);
  n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
  return n;
}
${REGIONS}
float regAt(vec2 uv) {
  float t = floor(texture2D(tG, clamp(uv, 0.0, 1.0)).z * 255.0 + 0.5);
  return region(t);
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
  #if ART_STYLE == 8
    if (min(min(nR.z,nL.z),min(nU.z,nD.z)) < 0.) return vec2(0.);
  #endif
  float nGrad = length(nR - nL) + length(nU - nD);
  float valley = max(0.0, -(nR.x - nL.x) - (nU.y - nD.y));
  float crease = smoothstep(0.28, 0.88, nGrad * 0.76 + valley * 1.25);
  if (regAt(uv) == 5.) crease *= .34;
  return vec2(crease, nGrad);
}
#endif
#ifdef INK_POST
// Use the inside of the silhouette as well as the outer fringe. The
// neighbour test sees through the photo and never mistakes paper for skin.
float outside(vec2 uv) {
  return step(.9995,texture2D(tD,clamp(uv,0.,1.)).x);
}
// Resolve the ink on the inner edge and the seam together. Background has
// tag zero. Counting neighbours gives a partial stroke at a diagonal step.
vec2 inkEdges(vec2 uv, vec2 px) {
  float here = regAt(uv);
  vec2 hits = vec2(0.);
  for (int y = -1; y <= 1; ++y) for (int x = -1; x <= 1; ++x) {
    if (x == 0 && y == 0) continue;
    float other = regAt(uv + vec2(float(x),float(y))*px);
    hits += vec2(other == 0., other != 0. && other != here);
  }
  return smoothstep(vec2(0.), vec2(3.5), hits);
}
// A small, sharply offset shadow joins overlapping forms (chin, hands,
// fringe). Use the depth difference relative to perspective depth.
float castInk(vec2 uv,vec2 px,float here) {
  vec2 delta = vec2(-2.6,4.0)*px;
  float front = texture2D(tD,clamp(uv+delta,0.,1.)).x;
  float depth = (here-front)/max(.0001,1.-here);
  return smoothstep(.009,.018,depth);
}
float border(vec2 uv,vec2 px) {
  return max(max(outside(uv+vec2(px.x,0.)),outside(uv-vec2(px.x,0.))),
             max(outside(uv+vec2(0.,px.y)),outside(uv-vec2(0.,px.y))));
}
#if ART_STYLE == 13 || ART_STYLE == 14 || ART_STYLE == 15 || ART_STYLE == 16 || ART_STYLE == 17 || ART_STYLE == 18
// Strictly 1.0 well inside the silhouette and 0.0 near any outer silhouette edge.
// Guarantees ZERO dark ink or chroma misprint bleeds onto the outer contour or transparent alpha fringe.
float interiorGate(vec2 uv, vec2 stepPx) {
  float outSum =
    outside(uv + vec2( stepPx.x, 0.0)) + outside(uv - vec2( stepPx.x, 0.0)) +
    outside(uv + vec2(0.0,  stepPx.y)) + outside(uv - vec2(0.0,  stepPx.y)) +
    outside(uv + vec2( stepPx.x,  stepPx.y)) + outside(uv + vec2(-stepPx.x,  stepPx.y)) +
    outside(uv + vec2( stepPx.x, -stepPx.y)) + outside(uv + vec2(-stepPx.x, -stepPx.y));
  return 1.0 - step(0.5, outSum);
}
// Selective interior depth-step overlap (chin over neck, collar over chest, arm over torso, ear recess).
// Fires only on the occluded pixel tucked directly behind an overlapping foreground plane,
// suppressing hair-over-skin borders so hairlines remain pure lineless graphic color edges.
float interiorOverlap(vec2 uv, vec2 stepPx, float dHere, float rHere) {
  vec2 uR = clamp(uv + vec2(stepPx.x, 0.0), 0.0, 1.0);
  vec2 uL = clamp(uv - vec2(stepPx.x, 0.0), 0.0, 1.0);
  vec2 uU = clamp(uv + vec2(0.0, stepPx.y), 0.0, 1.0);
  vec2 uD = clamp(uv - vec2(0.0, stepPx.y), 0.0, 1.0);
  float dR = texture2D(tD, uR).x, dL = texture2D(tD, uL).x;
  float dU = texture2D(tD, uU).x, dD = texture2D(tD, uD).x;
  if (rHere == 1.0) {
    if (regAt(uR) == 5.0) dR = 1.0;
    if (regAt(uL) == 5.0) dL = 1.0;
    if (regAt(uU) == 5.0) dU = 1.0;
    if (regAt(uD) == 5.0) dD = 1.0;
  }
  float dMin = min(min(dR, dL), min(dU, dD));
  float stepZ = (dHere - dMin) / max(0.0001, 1.0 - dHere);
  return smoothstep(0.0095, 0.022, stepZ);
}
// Interior garment/body boundary seam strictly excluding hair (reg == 5.0)
// so hair-to-skin hairlines never draw a dark outline.
float clothSeam(vec2 uv, vec2 stepPx) {
  float d0 = texture2D(tD, clamp(uv, 0.0, 1.0)).x;
  if (d0 >= 0.9995) return 0.0;
  float r0 = regAt(uv);
  if (r0 == 5.0 || r0 == 0.0) return 0.0;
  vec2 uR = clamp(uv + vec2(stepPx.x, 0.0), 0.0, 1.0);
  vec2 uL = clamp(uv - vec2(stepPx.x, 0.0), 0.0, 1.0);
  vec2 uU = clamp(uv + vec2(0.0, stepPx.y), 0.0, 1.0);
  vec2 uD = clamp(uv - vec2(0.0, stepPx.y), 0.0, 1.0);
  float rR = regAt(uR), rL = regAt(uL), rU = regAt(uU), rD = regAt(uD);
  float hit = 0.0;
  if (texture2D(tD, uR).x < 0.9995 && rR != 5.0 && rR != 0.0 && abs(r0 - rR) > 0.5) hit = 1.0;
  if (texture2D(tD, uL).x < 0.9995 && rL != 5.0 && rL != 0.0 && abs(r0 - rL) > 0.5) hit = 1.0;
  if (texture2D(tD, uU).x < 0.9995 && rU != 5.0 && rU != 0.0 && abs(r0 - rU) > 0.5) hit = 1.0;
  if (texture2D(tD, uD).x < 0.9995 && rD != 5.0 && rD != 0.0 && abs(r0 - rD) > 0.5) hit = 1.0;
  return hit;
}
// Fine zero-mean analog print micro-grain (tactile magazine/risograph tooth without mud).
float printGrain(vec2 sp) {
  float g1 = ah21(floor(sp) + vec2(17.3, 41.7));
  float g2 = avn2(sp * 0.68 + vec2(5.1, 13.9));
  return (g1 * 0.52 + g2 * 0.48) - 0.5;
}
#endif
#endif
#if ART_STYLE == 7 || ART_STYLE == 9
// Five samples along the brush, rejecting large tonal jumps so a stroke
// won't pull bright clothes into hair or smudge facial features.
vec3 daub(vec3 c,vec2 delta,float tolerance) {
  vec3 paint = c;
  float weight = 1.;
  for(int j=-2;j<=2;j++){
    if(j==0) continue;
    vec3 other = safeCol(vUv+float(j)*delta,c);
    float w = (1.-smoothstep(.03,tolerance,length(other-c)))*(abs(j)==1?.82:.54);
    paint += other*w;
    weight += w;
  }
  return paint/weight;
}
#endif
#if ART_STYLE == 6 || ART_STYLE == 8
// In these two styles the G buffer holds depth-tested pigment wherever
// alpha is set. Large brush strokes see only the uninterrupted base paint.
vec4 faceTap(vec2 uv) {
  vec4 g = texture2D(tG, uv);
  return vec4(sqrt(g.rgb)*g.a, g.a);
}
vec3 paintFeatures(vec2 uv, vec2 px, vec3 paint) {
  vec4 g = texture2D(tG,uv);
  if (g.a == 0. && floor(g.b*255.+.5) != 1.) return paint;
  vec2 dx = vec2(px.x, 0.), dy = vec2(0., px.y);
  vec4 horiz = faceTap(uv+dx)+faceTap(uv-dx);
  vec4 vert = faceTap(uv+dy)+faceTap(uv-dy);
  if (g.a+horiz.a+vert.a == 0.) return paint;
  vec4 pigment = vec4(sqrt(g.rgb)*g.a, g.a);
  // Blend corners more than straight strokes in perceptual space. Keep
  // one-pixel eyelids and the line between the teeth dark in wide shots.
  float bend = min(length(horiz-2.*pigment),length(vert-2.*pigment));
  float aa = mix(.14,.48,smoothstep(.08,.94,bend));
  vec4 brush = mix(pigment, (horiz+vert)*.25, aa);
  vec3 under = sqrt(max(paint,vec3(0.)));
  float grain = avn2(gl_FragCoord.xy*.48);
  float opacity = ART_STYLE == 6 ? .895+.055*grain : .935+.04*grain;
  vec3 result = under*(1.-opacity*brush.a)+brush.rgb*opacity;
  return result*result;
}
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
  #ifdef INK_POST
    // The offscreen buffer contains premultiplied linear RGB.
    vec3 col = base.rgb/max(base.a,.0001);
    float unit = clamp(uRes.y/850.,.84,2.5);
  #else
    vec3 col = base.rgb;
  #endif
  vec3 origCol = col;
  float outAlpha = base.a;
  float d0 = texture2D(tD, vUv).x;
  bool onBody = d0 < 0.9995 && texture2D(tG, vUv).b > 0.;
  // 3D 场景激活时（uBgKeep > 0.5）：画风仅作用于人物，场景背景像素原样保留
  #if ART_STYLE != 17
  if (uBgKeep > 0.5 && !onBody) {
    if (base.a < 0.01) { gl_FragColor = vec4(0.0); return; }
    gl_FragColor = vec4(clamp(origCol, 0.0, 1.0), base.a);
    #include <colorspace_fragment>
    #ifdef INK_POST
      gl_FragColor.rgb *= base.a;
    #endif
    return;
  }
  #endif
  #if defined(INK_POST) && ART_STYLE != 3
    // Subpixel coverage on the high-contrast eyes, mouth and ink details.
    // Combine in perceptual space to preserve dark lines on light pigment.
    if (onBody && base.a>.99) {
      vec2 x = vec2(px.x,0.), y = vec2(0.,px.y);
      vec3 mid = sqrt(col);
      vec3 dx = sqrt(safeCol(vUv+x,col)) + sqrt(safeCol(vUv-x,col)) - 2.*mid;
      vec3 dy = sqrt(safeCol(vUv+y,col)) + sqrt(safeCol(vUv-y,col)) - 2.*mid;
      // Require a corner on both axes to keep straight strokes sharp.
      float corner = min(length(dx),length(dy));
      vec3 aa = mid + (dx+dy)*(.105*smoothstep(.07,.38,corner));
      col = aa*aa;
    }
  #endif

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
    float nib = avn2(sp*.087);
    if(onBody) {
      vec3 ink = regAt(vUv)==1. ? vec3(.122,.043,.044) : vec3(.050,.030,.046);
      vec2 contours = inkEdges(vUv,px*unit*.81);
      float edge = contours.x, seam = contours.y;
      float crease = interiorCrease(vUv,px*unit*.93).x;
      float mark = max(max(.60*crease,.74*seam),edge*.79)*(.88+.15*nib);
      float shadow = castInk(vUv,px*unit,d0);
      col *= 1.-shadow*vec3(.16,.24,.22);
      col = pow(mix(sqrt(col),sqrt(ink),mark),vec3(2.));
    }
    col *= .988+.024*avn2(sp*.65);
  #elif ART_STYLE == 3
    float flow = avn2(sp*.067);
    float tooth = avn2(sp*.54);
    vec3 ink = vec3(.067,.079,.125);
    vec3 page = sqrt(col);
    if(onBody) {
      vec2 contours = inkEdges(vUv,px*unit*(.72+.36*flow));
      float edge = contours.x, seam = contours.y;
      float crease = interiorCrease(vUv,px*unit).x;
      float press = max(.86*edge,max(.89*seam,.91*crease));
      press = max(press,.24*castInk(vUv,px*unit,d0));
      page = mix(page,ink,press*(.76+.18*flow+.1*tooth));
      // A sparse second stroke on the inside, never a duplicate silhouette.
      vec2 offset = px*unit*vec2(-3.7+2.4*flow,1.9+1.3*flow);
      vec2 at = vUv+offset;
      float tick = (1.-outside(at))*border(at,px*.86*unit);
      page = mix(page,ink,tick*smoothstep(.48,.75,flow)*.53);
    }
    col = page*page*(.989+.022*tooth);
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
  #elif ART_STYLE == 7
    vec2 q = vec2(sp.x+.68*sp.y,sp.y-.68*sp.x);
    float turn = afbm(sp*.022);
    float bristle = avn2(q*vec2(.036,.29)+turn*2.);
    float canvas = avn2(sp*vec2(.72,.18)) + avn2(sp*vec2(.16,.78)) - 1.;
    vec2 stroke = vec2(.86,.97*turn+.10)*(1.+.81*bristle);
    col = daub(col,px*unit*stroke,onBody?.39:.56);
    if(onBody){
      vec2 contours = inkEdges(vUv,px*unit);
      float edge = contours.x, seam = contours.y;
      float crease = interiorCrease(vUv,px*unit).x;
      float mark = max(.35*crease,max(.52*seam,.39*edge));
      col = mix(col,col*vec3(.29,.21,.30)+vec3(.028,.014,.022),mark*(.71+.61*turn));
      col *= 1.-castInk(vUv,px*unit,d0)*vec3(.15,.18,.119);
    }
    col *= .955+.09*bristle+.064*canvas;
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
  #elif ART_STYLE == 9
    vec2 q = vec2(sp.x+.56*sp.y,sp.y-.56*sp.x);
    float drag = avn2(q*vec2(.033,.18));
    float nick = smoothstep(.23,.67,avn2(sp*.074)*.6+drag*.4);
    if(onBody){
      col = daub(col,px*unit*vec2(1.,.55)*(.68+drag),.23);
      float seam = inkEdges(vUv,px*unit*.85).y;
      float crease = interiorCrease(vUv,px*unit).x;
      float mark = max(seam*.76,crease*.71)*(.61+.39*nick);
      col = mix(col,vec3(.016,.008,.035),mark);
      col *= 1.-castInk(vUv,px*unit,d0)*vec3(.48,.51,.28);
      vec2 reach = px*unit*(1.25+1.45*nick);
      float gold = outside(vUv+vec2(-reach.x,reach.y*.84));
      float teal = outside(vUv+vec2(reach.x,reach.y*.17))*(1.-gold);
      col = mix(col,vec3(1.,.542,.174),gold*(.41+.50*nick));
      col = mix(col,vec3(.053,.63,.65),teal*(.37+.48*nick));
      col *= .93+.09*drag+.05*avn2(sp*.64);
    } else {
      col *= .988+.024*avn2(sp*.64);
    }
  #elif ART_STYLE == 13
    // Editorial Graphic / Pop-Noir: ZERO outer cartoon silhouette outline.
    // Selective tapered interior ink accents (#09070F) strictly inside the figure,
    // plus crisp graphic cast occlusion and fine risograph/offset print micro-grain.
    if (onBody && base.a > 0.96) {
      float inner = interiorGate(vUv, px * unit * 1.55) * interiorGate(vUv, px * 1.0);
      if (inner > 0.5) {
        float reg = regAt(vUv);
        bool isHair = reg == 5.0;
        bool isSkin = reg == 1.0;
        vec3 nHere = nAt(vUv);
        float nDotL = dot(nHere, normalize(uLight));
        float taper = 0.72 + 0.28 * avn2(sp * 0.095);
        float shWeight = mix(0.52, 1.0, 1.0 - smoothstep(-0.08, 0.58, nDotL));
        // Sharp concave anatomical/cloth creases only (never noisy wireframe fuzz)
        vec2 cr = interiorCrease(vUv, px * unit * 0.92);
        float crease = smoothstep(0.36, 0.82, cr.x) * (isHair ? 0.14 : isSkin ? 0.50 : 0.72) * shWeight;
        // Interior depth-step overlap (chin/neck, collar/chest, arm/torso, ear recess; hair-to-skin excluded)
        float overlap = interiorOverlap(vUv, px * unit * 1.05, d0, reg) * (isHair ? 0.22 : 0.82);
        // Clean interior garment/body boundary seam (collar, cuff, footwear; hair-to-skin excluded)
        float seam = clothSeam(vUv, px * unit * 0.86) * 0.62;
        float inkAmt = clamp(max(max(crease, overlap), seam) * taper, 0.0, 0.86);
        // Subtle directional plum-indigo graphic cast occlusion tucked under chin/fringe/folds
        float occ = castInk(vUv, px * unit * 0.88, d0) * (isHair ? 0.25 : 0.75);
        col *= 1.0 - occ * vec3(0.42, 0.48, 0.26);
        vec3 popInk = vec3(0.0027, 0.0021, 0.0048); // #09070F linear
        vec3 mixP = mix(sqrt(max(col, vec3(0.0))), sqrt(popInk), inkAmt);
        col = mixP * mixP;
      }
    }
    if (base.a > 0.01) {
      float g = printGrain(sp);
      vec3 pCol = sqrt(clamp(col, 0.0, 1.0));
      float lumP = alum(pCol);
      float amp = onBody ? mix(0.006, 0.016, smoothstep(0.08, 0.45, lumP)) : 0.015;
      pCol = clamp(pCol + vec3(g * amp * 1.02, g * amp * 0.98, g * amp * 1.04), 0.0, 1.0);
      col = pCol * pCol;
    }
  #elif ART_STYLE == 14
    // Japanese Indie-Zine Risograph: ZERO outer cartoon hull.
    // Subtle ~0.9px interior ink-drum misregistration + fine cobalt-indigo interior ink (#12234E)
    // + tactile uncoated zine paper micro-grain strictly gated on opaque pixels.
    if (onBody && base.a > 0.96) {
      float inner = interiorGate(vUv, px * unit * 1.65) * interiorGate(vUv, px * 1.0);
      if (inner > 0.5) {
        vec2 offR = vec2(0.90, -0.50) * px * unit;
        vec2 offB = vec2(-0.80, 0.45) * px * unit;
        vec2 uvR = clamp(vUv + offR, 0.0, 1.0);
        vec2 uvB = clamp(vUv + offB, 0.0, 1.0);
        if (outside(uvR) < 0.5 && outside(uvB) < 0.5) {
          vec3 cR = safeCol(uvR, col);
          vec3 cB = safeCol(uvB, col);
          col.r = mix(col.r, cR.r, 0.34);
          col.b = mix(col.b, cB.b, 0.28);
        }
        float reg = regAt(vUv);
        bool isHair = reg == 5.0;
        bool isSkin = reg == 1.0;
        float tooth = avn2(sp * 0.56);
        vec2 cr = interiorCrease(vUv, px * unit * 0.94);
        float crease = smoothstep(0.34, 0.80, cr.x) * (isHair ? 0.16 : isSkin ? 0.44 : 0.64);
        float overlap = interiorOverlap(vUv, px * unit * 1.05, d0, reg) * (isHair ? 0.22 : 0.74);
        float seam = clothSeam(vUv, px * unit * 0.86) * 0.58;
        float inkAmt = clamp(max(max(crease, overlap), seam) * (0.78 + 0.22 * tooth), 0.0, 0.82);
        float occ = castInk(vUv, px * unit * 0.85, d0) * 0.52;
        col *= 1.0 - occ * vec3(0.36, 0.26, 0.08);
        vec3 risoInk = vec3(0.0060, 0.0168, 0.0762); // #12234E linear
        vec3 mixP = mix(sqrt(max(col, vec3(0.0))), sqrt(risoInk), inkAmt);
        col = mixP * mixP;
      }
    }
    if (base.a > 0.01) {
      float g = printGrain(sp);
      vec3 pCol = sqrt(clamp(col, 0.0, 1.0));
      float lumP = alum(pCol);
      float amp = onBody ? mix(0.010, 0.021, smoothstep(0.08, 0.50, lumP)) : 0.020;
      pCol = clamp(pCol + vec3(g * amp * 1.05, g * amp * 1.00, g * amp * 0.92), 0.0, 1.0);
      col = pCol * pCol;
    }
  #elif ART_STYLE == 15
    // Blender NPR Concept Paint: ZERO heavy outer cartoon outline, ZERO screen-space grain boil.
    // Delicate, organically broken charcoal-espresso sketch strokes (#3A2F2C) on interior cloth folds,
    // garment seams (including sleeve-over-torso panel crossings), and depth-step overlaps (hairlines lineless),
    // plus a subtle broken contour whisper strictly on deeply shaded opaque silhouette rims.
    if (onBody && base.a > 0.97) {
      float reg = regAt(vUv);
      bool isHair = reg == 5.0;
      bool isSkin = reg == 1.0;
      bool isCloth = (reg == 2.0 || reg == 3.0 || reg == 4.0);
      // Resolution-independent Grease-Pencil hand-pressure wave (clean strokes tapering into natural micro-gaps)
      vec2 spU = sp / unit;
      float pWave1 = avn2(spU * vec2(0.036, 0.022) + vec2(3.7, 9.1));
      float pWave2 = avn2(spU * vec2(0.018, 0.042) + vec2(17.3, 4.2));
      float pFine  = avn2(spU * 0.18 + vec2(1.9, 6.3));
      float flow = pWave1 * 0.58 + pWave2 * 0.42;
      float pressure = smoothstep(0.20, 0.56, flow) * (0.76 + 0.24 * pFine);
      float seamPress = smoothstep(0.10, 0.42, flow) * (0.82 + 0.18 * pFine);
      float inner = interiorGate(vUv, px * unit * 1.45) * interiorGate(vUv, px * 1.0);
      vec3 inkCol = isSkin ? vec3(0.0640, 0.0380, 0.0310) : vec3(0.0423, 0.0284, 0.0252); // #483731 / #3A2F2C linear
      if (inner > 0.5) {
        vec2 cr = interiorCrease(vUv, px * unit * 1.04);
        // Single-stage crisp cloth fold response (catches tee/denim folds without noisy flat-chest chatter)
        float clothFold = smoothstep(0.24, 0.68, cr.x * 0.75 + max(0.0, cr.y - 0.14) * 1.15);
        float skinFold = smoothstep(0.32, 0.78, cr.x);
        float crease = (isCloth ? clothFold * 0.70 : isSkin ? skinFold * 0.48 : skinFold * 0.14) * pressure;
        // Tighter interior depth-step overlap for thin hems (shirt over waistband, sleeve over arm, chin/neck, fingers)
        vec2 ovPx = px * unit * 1.04;
        vec2 oR = clamp(vUv + vec2(ovPx.x, 0.0), 0.0, 1.0), oL = clamp(vUv - vec2(ovPx.x, 0.0), 0.0, 1.0);
        vec2 oU = clamp(vUv + vec2(0.0, ovPx.y), 0.0, 1.0), oD = clamp(vUv - vec2(0.0, ovPx.y), 0.0, 1.0);
        float dR = texture2D(tD, oR).x, dL = texture2D(tD, oL).x, dU = texture2D(tD, oU).x, dD = texture2D(tD, oD).x;
        if (isSkin) {
          if (regAt(oR) == 5.0) dR = 1.0;
          if (regAt(oL) == 5.0) dL = 1.0;
          if (regAt(oU) == 5.0) dU = 1.0;
          if (regAt(oD) == 5.0) dD = 1.0;
        }
        float dMin = min(min(dR, dL), min(dU, dD));
        float stepZ = (d0 - dMin) / max(0.0001, 1.0 - d0);
        float overlap = smoothstep(0.0055, 0.015, stepZ) * (isHair ? 0.18 : 0.76) * seamPress;
        // Garment seams + sleeve-over-torso panel crossings (strictly excluding hair-vs-skin)
        float t0 = floor(texture2D(tG, vUv).z * 255.0 + 0.5);
        float panelHit = 0.0;
        if (t0 >= 8.0) {
          float tR = floor(texture2D(tG, oR).z * 255.0 + 0.5);
          float tL = floor(texture2D(tG, oL).z * 255.0 + 0.5);
          float tU = floor(texture2D(tG, oU).z * 255.0 + 0.5);
          float tD = floor(texture2D(tG, oD).z * 255.0 + 0.5);
          if ((tR >= 8.0 && abs(floor(t0 * 0.5) - floor(tR * 0.5)) >= 6.0) ||
              (tL >= 8.0 && abs(floor(t0 * 0.5) - floor(tL * 0.5)) >= 6.0) ||
              (tU >= 8.0 && abs(floor(t0 * 0.5) - floor(tU * 0.5)) >= 6.0) ||
              (tD >= 8.0 && abs(floor(t0 * 0.5) - floor(tD * 0.5)) >= 6.0)) panelHit = 1.0;
        }
        float seam = max(clothSeam(vUv, px * unit * 0.96), panelHit) * 0.72 * seamPress;
        float inkAmt = clamp(max(max(crease, overlap), seam), 0.0, 0.78);
        // Restrained cool-warm contact occlusion under chin/collar/arms
        float occ = castInk(vUv, px * unit * 0.80, d0) * (isHair ? 0.16 : 0.34);
        col *= 1.0 - occ * vec3(0.28, 0.30, 0.22);
        vec3 mixP = mix(sqrt(max(col, vec3(0.0))), sqrt(inkCol), inkAmt);
        col = mixP * mixP;
      } else if (base.a > 0.985) {
        // Delicate broken charcoal whisper ONLY on deeply shaded opaque outer rims (sunlit edges stay 100% lineless!)
        float sil = border(vUv, px * unit * 0.92);
        if (sil > 0.5) {
          float nDotL = dot(nAt(vUv), normalize(uLight));
          float shadedEdge = (1.0 - smoothstep(-0.05, 0.32, nDotL)) * (1.0 - smoothstep(0.55, 0.82, plum(col)));
          float whisper = shadedEdge * smoothstep(0.36, 0.72, flow) * (0.72 + 0.28 * pFine) * 0.42;
          vec3 mixP = mix(sqrt(max(col, vec3(0.0))), sqrt(inkCol), whisper);
          col = mixP * mixP;
        }
      }
    }
  #elif ART_STYLE == 16
    // Fashion Ink (Moebius / Editorial Lookbook): razor-thin ~0.9px technical G-pen fine-liner (#141212),
    // clean non-broken interior structure lines, hard-edged comic spotting blacks (#0A0D0E) in deep pockets,
    // zero grain, zero blur, and spotless MSAA transparent cutout edges.
    vec3 penInk = vec3(0.0070, 0.0060, 0.0060);    // #141212 linear
    vec3 spotBlack = vec3(0.0030, 0.0040, 0.0044); // #0A0D0E linear
    if (base.a > 0.15) {
      if (onBody) {
        float reg = regAt(vUv);
        bool isHair = reg == 5.0;
        bool isSkin = reg == 1.0;
        bool isCloth = (reg == 2.0 || reg == 3.0 || reg == 4.0);
        // Ultra-crisp ~0.9px technical outer silhouette pen line (smooth 8-tap subpixel weight)
        vec2 silPx = px * unit * 0.90;
        float outCard =
          outside(vUv + vec2( silPx.x, 0.0)) + outside(vUv - vec2( silPx.x, 0.0)) +
          outside(vUv + vec2(0.0,  silPx.y)) + outside(vUv - vec2(0.0,  silPx.y));
        float outDiag =
          outside(vUv + vec2( silPx.x,  silPx.y)) + outside(vUv + vec2(-silPx.x,  silPx.y)) +
          outside(vUv + vec2( silPx.x, -silPx.y)) + outside(vUv + vec2(-silPx.x, -silPx.y));
        float outerLine = smoothstep(0.0, 2.15, outCard + 0.55 * outDiag) * 0.92;
        float inner = interiorGate(vUv, px * unit * 1.35) * interiorGate(vUv, px * 1.0);
        float inkAmt = outerLine;
        if (inner > 0.5) {
          vec2 cr = interiorCrease(vUv, px * unit * 0.95);
          float clothFold = smoothstep(0.28, 0.72, cr.x * 0.78 + max(0.0, cr.y - 0.16) * 1.12);
          float skinFold = smoothstep(0.36, 0.80, cr.x);
          float crease = isCloth ? clothFold * 0.76 : isSkin ? skinFold * 0.56 : skinFold * 0.22;
          vec2 ovPx = px * unit * 0.94;
          vec2 oR = clamp(vUv + vec2(ovPx.x, 0.0), 0.0, 1.0), oL = clamp(vUv - vec2(ovPx.x, 0.0), 0.0, 1.0);
          vec2 oU = clamp(vUv + vec2(0.0, ovPx.y), 0.0, 1.0), oD = clamp(vUv - vec2(0.0, ovPx.y), 0.0, 1.0);
          float dR = texture2D(tD, oR).x, dL = texture2D(tD, oL).x, dU = texture2D(tD, oU).x, dD = texture2D(tD, oD).x;
          if (isSkin) {
            if (regAt(oR) == 5.0) dR = 1.0;
            if (regAt(oL) == 5.0) dL = 1.0;
            if (regAt(oU) == 5.0) dU = 1.0;
            if (regAt(oD) == 5.0) dD = 1.0;
          }
          float dMin = min(min(dR, dL), min(dU, dD));
          float stepZ = (d0 - dMin) / max(0.0001, 1.0 - d0);
          float overlap = smoothstep(0.0055, 0.015, stepZ) * (isHair ? 0.30 : 0.86);
          float t0 = floor(texture2D(tG, vUv).z * 255.0 + 0.5);
          float panelHit = 0.0;
          if (t0 >= 8.0) {
            float tR = floor(texture2D(tG, oR).z * 255.0 + 0.5);
            float tL = floor(texture2D(tG, oL).z * 255.0 + 0.5);
            float tU = floor(texture2D(tG, oU).z * 255.0 + 0.5);
            float tD = floor(texture2D(tG, oD).z * 255.0 + 0.5);
            if ((tR >= 8.0 && abs(floor(t0 * 0.5) - floor(tR * 0.5)) >= 6.0) ||
                (tL >= 8.0 && abs(floor(t0 * 0.5) - floor(tL * 0.5)) >= 6.0) ||
                (tU >= 8.0 && abs(floor(t0 * 0.5) - floor(tU * 0.5)) >= 6.0) ||
                (tD >= 8.0 && abs(floor(t0 * 0.5) - floor(tD * 0.5)) >= 6.0)) panelHit = 1.0;
          }
          float seam = max(clothSeam(vUv, px * unit * 0.84), panelHit) * 0.84;
          inkAmt = max(inkAmt, max(max(crease, overlap), seam));
          // Hard-edged comic spotting blacks (#0A0D0E) strictly in deep occluded pockets (zero soft grey AO)
          float castPocket = castInk(vUv, px * unit * 1.05, d0);
          float deepFold = smoothstep(0.018, 0.032, stepZ);
          float spotMask = smoothstep(0.52, 0.64, max(castPocket * 0.92, deepFold)) * (isHair ? 0.35 : 0.94);
          col = mix(col, spotBlack, spotMask);
        }
        vec3 mixP = mix(sqrt(max(col, vec3(0.0))), sqrt(penInk), clamp(inkAmt, 0.0, 0.92));
        col = mixP * mixP;
      } else if (base.a < 0.99) {
        // Anti-aliased MSAA outer fringe pixel on transparent/backdrop edge: match crisp pen ink without halo
        float nearBody =
          (1.0 - outside(vUv + vec2( px.x, 0.0))) + (1.0 - outside(vUv - vec2( px.x, 0.0))) +
          (1.0 - outside(vUv + vec2(0.0,  px.y))) + (1.0 - outside(vUv - vec2(0.0,  px.y)));
        if (nearBody > 0.5) {
          vec3 mixP = mix(sqrt(max(col, vec3(0.0))), sqrt(penInk), 0.82);
          col = mixP * mixP;
        }
      }
    }
  #elif ART_STYLE == 17
    // Fine Japanese Miniature Needle-Felted Wool (R5 — R3 elegance + gentle +15% fuzz lift):
    // 1) Zero harsh ink lines; plush warm felt crevice AO strictly at real overlaps/recesses.
    // 2) Crisp delicate outer-silhouette wool nap + fine curved stray merino hairs
    //    inheriting exact shaded wool color & lighting across studio sweep, 3D scenes & PNGs!
    vec2 fp = sp / unit;
    if (onBody && base.a > 0.97) {
      float reg = regAt(vUv);
      bool isHair = reg == 5.0;
      float inner = interiorGate(vUv, px * unit * 1.40) * interiorGate(vUv, px * 1.0);
      if (inner > 0.5) {
        // Warm plush contact shadow strictly at true macro overlaps (chin, collars, arms)
        float occ = castInk(vUv, px * unit * 1.18, d0) * (isHair ? 0.22 : 0.44);
        float ov = smoothstep(0.28, 0.90, interiorOverlap(vUv, px * unit * 1.18, d0, reg)) * (isHair ? 0.10 : 0.22);
        float plushAO = clamp(max(occ, ov), 0.0, 0.46);
        col *= 1.0 - plushAO * vec3(0.24, 0.30, 0.34);
      }
    } else {
      // Find nearest foreground wool silhouette pixel with continuous sub-pixel distance (up to 5.6*unit px).
      float angJit = (avn2(fp * 0.21 + vec2(4.2, 8.7)) - 0.5) * 0.45;
      float bestDist = 99.0;
      vec2 bestUv = vUv;
      vec2 bestDir = vec2(1.0, 0.0);
      for (int rIdx = 0; rIdx < 4; rIdx++) {
        float rad = rIdx == 0 ? 1.18 : (rIdx == 1 ? 2.45 : (rIdx == 2 ? 3.90 : 5.55));
        for (int i = 0; i < 8; i++) {
          float ang = float(i) * 0.78539816 + angJit + float(rIdx) * 0.392699;
          vec2 dir = vec2(cos(ang), sin(ang));
          vec2 suv = clamp(vUv + dir * rad * px * unit, 0.0, 1.0);
          float sd = texture2D(tD, suv).x;
          if (sd < 0.9995 && texture2D(tG, suv).b > 0.0 && rad < bestDist) {
            bestDist = rad;
            bestUv = suv;
            bestDir = dir;
          }
        }
        if (bestDist < 90.0) break;
      }
      if (bestDist < 90.0) {
        // Refine silhouette distance to sub-pixel precision via 2-step binary search
        float lo = max(0.0, bestDist - 1.50);
        float hi = bestDist;
        for (int b = 0; b < 2; b++) {
          float mid = 0.5 * (lo + hi);
          vec2 muv = clamp(vUv + bestDir * mid * px * unit, 0.0, 1.0);
          if (texture2D(tD, muv).x < 0.9995 && texture2D(tG, muv).b > 0.0) {
            hi = mid;
            bestUv = muv;
          } else {
            lo = mid;
          }
        }
        bestDist = hi;

        // Sample 1.1px deeper inside silhouette so hitCol avoids MSAA background mix!
        vec2 inUv = clamp(bestUv + bestDir * 1.1 * px * unit, 0.0, 1.0);
        vec2 colUv = (texture2D(tD, inUv).x < 0.9995 && texture2D(tG, inUv).b > 0.0) ? inUv : bestUv;
        vec4 hitG = texture2D(tG, colUv);
        vec3 hitCol = safeCol(colUv, origCol);
        vec3 hitN = nAt(colUv);
        float hitReg = regAt(colUv);
        // Scale silhouette fuzz cleanly with camera distance & body part
        float distScale = clamp(hitG.a * 2.24, 0.45, 1.24);

        // 3-direction crisp wispy curly wool filaments (~0.95px fine merino hairs sticking out!)
        vec2 curl = vec2(avn2(fp * 0.25 + vec2(3.1, 7.7)), avn2(fp * 0.25 + vec2(15.4, 2.9))) - 0.5;
        vec2 cw = fp + curl * 2.3;
        float fA = 1.0 - smoothstep(0.02, 0.152, abs(avn2(vec2(cw.x * 0.32, cw.y * 1.40)) - 0.5));
        float fB = 1.0 - smoothstep(0.02, 0.152, abs(avn2(vec2((cw.x * 0.5 + cw.y * 0.866) * 0.32, (-cw.x * 0.866 + cw.y * 0.5) * 1.40) + 7.3) - 0.5));
        float fC = 1.0 - smoothstep(0.02, 0.152, abs(avn2(vec2((cw.x * 0.5 - cw.y * 0.866) * 0.32, ( cw.x * 0.866 + cw.y * 0.5) * 1.40) + 14.9) - 0.5));
        float whisker = max(fA, max(fB, fC));
        float clump = avn2(fp * 0.36 + vec2(9.2, 4.1));
        float fineM = avn2(fp * 1.80 + vec2(2.7, 13.3));

        // Layer 1: Tight velvety wool nap border (refined, zero smoky halo!)
        float napReach = (hitReg == 5.0 ? 2.08 : (hitReg == 1.0 ? 1.38 : 1.74)) * distScale * (0.64 + 0.52 * clump);
        float napA = (1.0 - smoothstep(0.18, max(0.48, napReach), bestDist)) * (0.55 + 0.34 * fineM);

        // Layer 2: Crisp individual curly stray merino whiskers poking delicately out along contour!
        float hairReach = (hitReg == 5.0 ? 4.90 : (hitReg == 1.0 ? 2.85 : 3.95)) * distScale * (0.48 + 0.64 * clump);
        float hairFall = 1.0 - smoothstep(0.42, max(0.90, hairReach), bestDist);
        float hairA = whisker * hairFall * (hitReg == 1.0 ? 0.56 : 0.72);

        float fuzzA = clamp(max(napA, hairA), 0.0, 0.86);
        if (fuzzA > 0.005) {
          float edgeLit = smoothstep(-0.25, 0.65, dot(hitN, normalize(uLight)));
          float hitLum = plum(hitCol);
          vec3 litWool = mix(
            hitCol * vec3(1.22, 1.18, 1.12) + vec3(0.088, 0.080, 0.068),
            vec3(0.98, 0.95, 0.88),
            mix(0.19, 0.43, smoothstep(0.18, 0.72, hitLum))
          );
          vec3 shWool = hitCol * vec3(1.04, 1.02, 1.00) + vec3(0.012, 0.010, 0.009);
          float tipGlow = smoothstep(1.2, 4.0, bestDist) * edgeLit * 0.25;
          vec3 fuzzCol = clamp(mix(shWool, litWool, 0.22 + 0.78 * edgeLit) + vec3(0.12, 0.11, 0.09) * tipGlow * hitLum, 0.0, 1.0);
          if (base.a > 0.98) {
            col = mix(col, fuzzCol, fuzzA);
          } else {
            float newA = clamp(base.a + fuzzA * (1.0 - base.a), 0.0, 1.0);
            col = (base.a > 0.001)
              ? (col * base.a + fuzzCol * fuzzA * (1.0 - base.a)) / max(newA, 1e-4)
              : fuzzCol;
            outAlpha = newA;
          }
        }
      }
    }
  #elif ART_STYLE == 18
    // Matte Soft-Touch Designer Vinyl Toy (潮玩搪胶 · R2):
    // Zero 2D ink outline; crisp MSAA silhouette + tactile molded part-socket & assembly-seam AO
    // strictly at real macro part overlaps and region joints (hair/head, neck/collar, cuffs, hem).
    if (onBody && base.a > 0.97) {
      float reg = regAt(vUv);
      bool isHair = reg == 5.0;
      float inner = interiorGate(vUv, px * unit * 1.35) * interiorGate(vUv, px * 1.0);
      if (inner > 0.5) {
        float occ = castInk(vUv, px * unit * 1.18, d0) * (isHair ? 0.34 : 0.56);
        float ov  = smoothstep(0.26, 0.88, interiorOverlap(vUv, px * unit * 1.15, d0, reg)) * (isHair ? 0.22 : 0.38);
        // Subtle 1px molded assembly-joint recess strictly along distinct part region seams
        vec2 step1 = px * unit * 0.95;
        float rDiff =
          step(0.5, abs(regAt(vUv + vec2( step1.x, 0.0)) - reg)) +
          step(0.5, abs(regAt(vUv - vec2( step1.x, 0.0)) - reg)) +
          step(0.5, abs(regAt(vUv + vec2(0.0,  step1.y)) - reg)) +
          step(0.5, abs(regAt(vUv - vec2(0.0,  step1.y)) - reg));
        float partJoint = clamp(rDiff * 0.22, 0.0, 0.36);
        float seamAO = clamp(max(max(occ, ov), partJoint), 0.0, 0.54);
        col *= 1.0 - seamAO * vec3(0.36, 0.38, 0.43);
      }
      // Subtle matte studio film finish
      col *= 0.992 + 0.016 * avn2(sp * 0.75);
    }
  #elif ART_STYLE == 10 || ART_STYLE == 11 || ART_STYLE == 12
    if(onBody) {
      vec2 contours = inkEdges(vUv,px*unit*.88);
      float crease = interiorCrease(vUv,px*unit*.93).x;
      float edge = contours.x, seam = contours.y;
      float shadow = castInk(vUv,px*unit,d0);
      #if ART_STYLE == 10
        vec3 ink = regAt(vUv)==1. ? vec3(.14,.058,.037) : vec3(.031,.029,.027);
        float mark = max(.69*seam,max(.74*edge,.42*crease));
        col *= 1.-vec3(.155,.225,.195)*shadow;
        col *= .985+.030*avn2(sp*.58);
      #elif ART_STYLE == 12
        bool skin = regAt(vUv)==1.;
        vec3 ink = skin ? vec3(.052,.024,.019) : vec3(.018,.012,.014);
        float nib = avn2(sp*.137);
        float mark = max(.85*seam,max(.80*edge,crease*(skin?.18:.44)))*(.84+.16*nib);
        col *= 1.-vec3(.29,.42,.39)*shadow;
        col *= .986+.028*avn2(sp*.64);
      #else
        vec3 ink = vec3(.009,.005,.033);
        float fold = regAt(vUv)==1. ? .47 : .79;
        float mark = max(.82*seam,max(.88*edge,fold*crease));
        col *= 1.-vec3(.34,.38,.21)*shadow;
      #endif
      vec3 pigment = mix(sqrt(col),sqrt(ink),mark);
      col = pigment*pigment;
    }
  #endif

  #if ART_STYLE == 6 || ART_STYLE == 8
    if (onBody) col = paintFeatures(vUv, px, col);
  #endif
  if (outAlpha < 0.01) { gl_FragColor = vec4(0.0); return; }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), outAlpha);
  #include <colorspace_fragment>
  #ifdef INK_POST
    gl_FragColor.rgb *= outAlpha;
  #endif
}`;

// 半分辨率背景散景预处理 Pass：仅采集非主角像素并向外延展填补剪影边缘，
// 紧凑连续预柔化把 2px 舞台点光源（如音箱指示灯）化成平滑实心光盘，
// 让 2-Pass 级联达到 24×32=768 有效采样（4K 零斑点、零重影、零边缘光晕）。
const DOF_PRE_FS = `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tG;
uniform sampler2D tD;
uniform vec2 uRes;
uniform float uLensDof;
uniform float uSrcPremul;
varying vec2 vUv;

vec4 fetchColor(vec2 uv) {
  vec4 s = texture2D(tColor, clamp(uv, 0.0005, 0.9995));
  if (uSrcPremul > 0.5 && s.a > 0.001) s.rgb /= s.a;
  return s;
}

void main() {
  vec2 px = 1.0 / max(uRes, vec2(1.0));
  float minDim = min(uRes.x, uRes.y);
  float d0 = texture2D(tD, vUv).x;
  bool onBody = d0 < 0.9995 && texture2D(tG, vUv).b > 0.0;
  // 紧凑半径保证 24 个采样点在半分辨率缓冲中彼此重叠（间距 <=1.6px），彻底消除 2px 点光源散斑！
  float rad = onBody ? max(0.015 * minDim, 4.0) : clamp(uLensDof, 0.30, 2.2) * 0.0052 * minDim;
  float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  vec3 acc = vec3(0.0);
  float wSum = 0.0;
  if (!onBody) {
    vec4 b = fetchColor(vUv);
    if (b.a > 0.5) {
      float lum0 = dot(b.rgb, vec3(0.2126, 0.7152, 0.0722));
      float pk0 = max(b.r, max(b.g, b.b));
      float hi0 = smoothstep(0.24, 0.90, max(lum0, pk0 * 0.85));
      float w0 = 1.35 * (1.0 + hi0 * hi0 * 5.0);
      acc += b.rgb * w0;
      wSum += w0;
    }
  }
  for (int i = 0; i < 24; i++) {
    float fi = float(i) + 0.5;
    float rn = sqrt(fi / 24.0);
    float r = rn * rad;
    float ang = fi * 2.39996323 + rot;
    vec2 tUv = clamp(vUv + vec2(cos(ang), sin(ang)) * r * px, 0.001, 0.999);
    float td = texture2D(tD, tUv).x;
    bool tapBody = td < 0.9995 && texture2D(tG, tUv).b > 0.0;
    if (tapBody) continue;
    vec4 s = fetchColor(tUv);
    if (s.a < 0.5) continue;
    float lum = dot(s.rgb, vec3(0.2126, 0.7152, 0.0722));
    float pk = max(s.r, max(s.g, s.b));
    float hi = smoothstep(0.24, 0.90, max(lum, pk * 0.85));
    float falloff = 1.0 - rn * 0.35;
    float w = falloff * (1.0 + hi * hi * 5.0);
    acc += s.rgb * w;
    wSum += w;
  }
  if (wSum > 0.0001) {
    gl_FragColor = vec4(acc / wSum, 1.0);
  } else {
    gl_FragColor = vec4(0.0);
  }
}`;

// 光学镜头后处理：真实径向桶形鱼眼畸变（各画幅自适应无黑边）、极边缘轻微色散、
// 以及基于角色 G-Buffer + 2-Pass 线性 HDR 奶油散景 / 径向冲击虚化（人物与脚下接触面始终锐利）
const LENS_FS = `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tDof;
uniform sampler2D tG;
uniform sampler2D tD;
uniform vec2 uRes;
uniform float uLensDistort;
uniform float uLensDof;
uniform float uLensZoom;
uniform float uLensVig;
uniform float uLensCA;
uniform float uFocusDist;
uniform vec2 uFocusUv;
uniform float uSrcPremul;
uniform float uUseDofPre;
uniform vec3 uCamPos;
uniform mat4 uInvVP;
varying vec2 vUv;

vec2 lensWarp(vec2 uv, float k, out float rn2) {
  vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  vec2 p = (uv - 0.5) * 2.0 * aspect;
  float r2 = dot(p, p);
  float cornerR2 = max(dot(aspect, aspect), 0.0001);
  rn2 = r2 / cornerR2;
  if (k <= 0.0001) return uv;
  float warp = (1.0 + k * rn2 + 0.35 * k * rn2 * rn2) / (1.0 + 1.35 * k);
  return 0.5 + (uv - 0.5) * warp;
}

vec4 fetchColor(vec2 uv) {
  vec4 s = texture2D(tColor, clamp(uv, 0.0005, 0.9995));
  if (uSrcPremul > 0.5 && s.a > 0.001) s.rgb /= s.a;
  return s;
}

void main() {
  float rn2 = 0.0;
  vec2 uv = lensWarp(vUv, uLensDistort, rn2);
  vec4 base = fetchColor(uv);
  if (base.a < 0.01) { gl_FragColor = vec4(0.0); return; }
  vec3 col = base.rgb;

  if (uLensCA > 0.0001 && rn2 > 0.14) {
    vec2 dir = vUv - 0.5;
    float ca = uLensCA * smoothstep(0.14, 1.0, rn2);
    float dummy = 0.0;
    vec2 uvR = lensWarp(vUv + dir * ca, uLensDistort, dummy);
    vec2 uvB = lensWarp(vUv - dir * ca, uLensDistort, dummy);
    vec4 sR = fetchColor(uvR);
    vec4 sB = fetchColor(uvB);
    if (sR.a > 0.5) col.r = mix(col.r, sR.r, 0.72);
    if (sB.a > 0.5) col.b = mix(col.b, sB.b, 0.72);
  }

  float d0 = texture2D(tD, uv).x;
  bool onBody = d0 < 0.9995 && texture2D(tG, uv).b > 0.0;

  // 背景景深系数（人物脚/手接触地平面为 0，远景桁架/音箱/射灯与前景近地面为 1）
  float bgCoc = 0.0;
  if (!onBody && base.a > 0.5 && (uLensDof > 0.01 || uLensZoom > 0.01)) {
    vec4 clip = vec4(uv * 2.0 - 1.0, 1.0, 1.0);
    vec4 worldFar = uInvVP * clip;
    vec3 rayDir = normalize(worldFar.xyz / max(abs(worldFar.w), 1e-5) - uCamPos);
    bgCoc = 1.0;
    if (rayDir.y < -0.008 && uCamPos.y > 0.01) {
      float tFloor = clamp(uCamPos.y / (-rayDir.y), 0.05, 18.0);
      float nearB = smoothstep(0.28, max(0.75, uFocusDist * 0.62), uFocusDist - tFloor) * 0.78;
      float farB  = smoothstep(0.22, 1.45, tFloor - uFocusDist);
      bgCoc = clamp(max(nearB, farB), 0.0, 1.0);
    }
  }

  if (uLensDof > 0.01 && base.a > 0.5 && !onBody) {
    float coc = bgCoc * uLensDof;
    if (coc > 0.02) {
      vec2 px = 1.0 / max(uRes, vec2(1.0));
      float minDim = min(uRes.x, uRes.y);
      float rad = coc * 0.0138 * minDim;
      float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
      vec3 acc = vec3(0.0);
      float wSum = 0.0;
      if (uUseDofPre > 0.5) {
        vec4 cPre = texture2D(tDof, clamp(uv, 0.001, 0.999));
        if (cPre.a > 0.5) { acc += cPre.rgb; wSum += 1.0; }
      } else {
        acc += col; wSum += 1.0;
      }
      for (int i = 0; i < 32; i++) {
        float fi = float(i) + 0.5;
        float rn = sqrt(fi / 32.0);
        float r = rn * rad;
        float ang = fi * 2.39996323 + rot;
        vec2 tUv = clamp(uv + vec2(cos(ang), sin(ang)) * r * px, 0.001, 0.999);
        vec3 sRgb;
        if (uUseDofPre > 0.5) {
          vec4 sp = texture2D(tDof, tUv);
          if (sp.a < 0.5) continue;
          sRgb = sp.rgb;
        } else {
          float td = texture2D(tD, tUv).x;
          if (td < 0.9995 && texture2D(tG, tUv).b > 0.0) continue;
          vec4 sc = fetchColor(tUv);
          if (sc.a < 0.5) continue;
          sRgb = sc.rgb;
        }
        float lum = dot(sRgb, vec3(0.2126, 0.7152, 0.0722));
        float pk = max(sRgb.r, max(sRgb.g, sRgb.b));
        float hi = smoothstep(0.24, 0.90, max(lum, pk * 0.85));
        float w = (1.0 - rn * 0.18) * (1.0 + hi * hi * 4.5);
        acc += sRgb * w;
        wSum += w;
      }
      vec3 bokehCol = wSum > 0.0001 ? acc / wSum : col;
      col = mix(col, bokehCol, smoothstep(0.02, 0.24, coc));
    }
  }

  if (uLensZoom > 0.01 && base.a > 0.5 && !onBody) {
    vec2 fromC = uv - uFocusUv;
    vec2 aspVec = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
    float dist = length(fromC * aspVec);
    // 同时由画面边缘距离与背景景深驱动：中景桁架、舞台灯与音箱都会强烈径向爆发拉丝，人物与手下支点地面稳如泰山！
    float edgeRamp = smoothstep(0.06, 0.54, dist);
    float depthRamp = bgCoc * (0.48 + 0.52 * smoothstep(0.04, 0.36, dist));
    float burst = max(edgeRamp, depthRamp) * uLensZoom;
    if (burst > 0.015) {
      vec2 radDir = fromC / max(length(fromC), 0.001);
      float pullSpan = (0.055 + 0.155 * min(1.1, dist)) * burst;
      float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
      vec3 acc = col;
      float wSum = 1.0;
      for (int i = 1; i <= 28; i++) {
        float fi = (float(i) + jitter * 0.65) / 28.0;
        float w = 1.0 - fi * 0.52;
        vec2 tUv = clamp(uv - radDir * (fi * pullSpan), 0.001, 0.999);
        vec3 sRgb;
        if (uUseDofPre > 0.5 && fi > 0.18) {
          vec4 sp = texture2D(tDof, tUv);
          if (sp.a < 0.5) continue;
          sRgb = sp.rgb;
        } else {
          float td = texture2D(tD, tUv).x;
          if (td < 0.9995 && texture2D(tG, tUv).b > 0.0) continue;
          vec4 sc = fetchColor(tUv);
          if (sc.a < 0.5) continue;
          sRgb = sc.rgb;
        }
        float lum = dot(sRgb, vec3(0.2126, 0.7152, 0.0722));
        float pk = max(sRgb.r, max(sRgb.g, sRgb.b));
        float hw = w * (1.0 + smoothstep(0.28, 0.92, max(lum, pk * 0.85)) * 2.2);
        acc += sRgb * hw;
        wSum += hw;
      }
      vec3 zoomCol = acc / max(wSum, 0.0001);
      if (burst > 0.18) {
        vec2 caOff = radDir * (0.011 * min(1.4, burst) * (0.4 + 0.8 * dist));
        vec2 uvR = clamp(uv + caOff, 0.001, 0.999);
        vec2 uvB = clamp(uv - caOff, 0.001, 0.999);
        if (!(texture2D(tD, uvR).x < 0.9995 && texture2D(tG, uvR).b > 0.0)) {
          vec4 sR = fetchColor(uvR);
          if (sR.a > 0.5) zoomCol.r = mix(zoomCol.r, sR.r, 0.58 * min(1.0, burst));
        }
        if (!(texture2D(tD, uvB).x < 0.9995 && texture2D(tG, uvB).b > 0.0)) {
          vec4 sB = fetchColor(uvB);
          if (sB.a > 0.5) zoomCol.b = mix(zoomCol.b, sB.b, 0.58 * min(1.0, burst));
        }
      }
      col = mix(col, zoomCol, smoothstep(0.015, 0.16, burst));
    }
  }

  if (uLensVig > 0.001 && base.a > 0.5) {
    float vig = 1.0 - uLensVig * smoothstep(0.30, 1.12, rn2);
    col *= clamp(vig, 0.55, 1.0);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), base.a);
  #include <colorspace_fragment>
  if (uSrcPremul > 0.5) gl_FragColor.rgb *= base.a;
}`;

export function installSSOutline({ renderer, scene, bones, meshes, hairMeshes = () => [], OL2, shade, hullMeshes }) {
  // Oil and gouache have no contour pass. Their spare G-buffer width
  // channel records coverage of the visible expression meshes instead.
  const paintFace = { value: false };
  const uni = { uPaintFace: paintFace, uF: { value: OL2.frac }, uW0: { value: OL2.frac / (OL2.refP11 / (2 * OL2.refZ)) }, uK: { value: OL2.k } };
  const gMat = (hasW, id, mult) => new THREE.ShaderMaterial({ name: 'ssol-g', uniforms: { ...uni, uMult: { value: mult }, uHasW: { value: hasW ? 1 : 0 }, uId: { value: id } }, vertexShader: G_VS, fragmentShader: G_FS });
  const bodyG = gMat(true, 1, 1), hairG = gMat(false, 5, OL2.hair);
  // Opaque props must cover the figure in the contour pass too. Write
  // zero RGBA (no region or ink) while keeping the real prop depth.
  const propG = [THREE.FrontSide,THREE.BackSide,THREE.DoubleSide].map(side=>
    new THREE.MeshBasicMaterial({side,color:0,opacity:0,transparent:true,blending:THREE.NoBlending,depthWrite:true}));
  const scalpG = gMat(false, 1, OL2.hair);
  const bindingG = gMat(true, 1, 1);
  bindingG.defines = { CLOTH_BINDING: '' };
  const sleeveG = gMat(true, 1, 1);
  sleeveG.defines = { CLOTH_BINDING: '', SLEEVE_OVERLAP: '' };
  // Match the visible material, including the inside of rolled cuffs and hems.
  const linedBindingG = gMat(true, 1, 1), linedSleeveG = gMat(true, 1, 1);
  linedBindingG.defines = bindingG.defines;
  linedSleeveG.defines = sleeveG.defines;
  linedBindingG.side = linedSleeveG.side = THREE.DoubleSide;
  const inkCol = c => new THREE.Color(c).multiplyScalar(0.42).lerp(new THREE.Color(OL2.ink), 0.38);
  const cols = [...shade.map(inkCol), new THREE.Color(OL2.hairInk), new THREE.Color(OL2.hairInk)];
  let gRT = null, sA = null, sB = null, colorRT = null, lensRT = null, dofRT = null; const sz = new THREE.Vector2();
  const isWebGL2 = !!renderer.capabilities?.isWebGL2;
  const canHalfFloat = (() => {
    const ext = renderer.extensions;
    if (!ext) return false;
    if (isWebGL2) return !!(ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'));
    return !!(ext.has('EXT_color_buffer_half_float') && ext.has('OES_texture_half_float_linear'));
  })();
  const colorType = canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const graphicSamples = (() => {
    if (!isWebGL2) return 0;
    try {
      const gl = renderer.getContext?.();
      if (!gl || !gl.getInternalformatParameter) return 0;
      const fmt = canHalfFloat ? gl.RGBA16F : gl.RGBA8;
      const counts = gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES);
      return counts && counts.length ? Math.min(4, counts[0]) : 0;
    } catch { return 0; }
  })();
  const mk = (w, h) => new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
  function ensure(w, h, useOutline, useColor, useLensRT = false, useDofRT = false) {
    if (!gRT) { gRT = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
      gRT.depthTexture = new THREE.DepthTexture(w, h); gRT.depthTexture.type = THREE.UnsignedIntType; gRT.depthTexture.minFilter = gRT.depthTexture.magFilter = THREE.NearestFilter;
    } else if (gRT.width !== w || gRT.height !== h) gRT.setSize(w, h);
    // An unused seed pair or colour + depth costs another 8 bytes per pixel.
    // Drop them before allocating the replacements, including after a resize.
    if (!useColor && colorRT) {
      artPostMat.uniforms.tColor.value = null;
      lensMat.uniforms.tColor.value = null;
      dofPreMat.uniforms.tColor.value = null;
      colorRT.dispose();
      colorRT = null;
    }
    if (!useLensRT && lensRT) {
      lensMat.uniforms.tColor.value = null;
      dofPreMat.uniforms.tColor.value = null;
      lensRT.dispose();
      lensRT = null;
    }
    if (!useDofRT && dofRT) {
      lensMat.uniforms.tDof.value = null;
      dofRT.dispose();
      dofRT = null;
    }
    if (!useOutline && sA) {
      cu.tS.value = jfaMat.uniforms.tS.value = null;
      sA.dispose(); sB.dispose();
      sA = sB = null;
    } else if (useOutline) {
      if (!sA) { sA = mk(w, h); sB = mk(w, h); }
      else if (sA.width !== w || sA.height !== h) { sA.setSize(w, h); sB.setSize(w, h); }
    }
    if (colorRT && (colorRT.width !== w || colorRT.height !== h)) colorRT.setSize(w, h);
    if (lensRT && (lensRT.width !== w || lensRT.height !== h)) lensRT.setSize(w, h);
  }
  function ensureColorRT(w, h, samples = 0) {
    if (colorRT && colorRT.samples !== samples) {
      artPostMat.uniforms.tColor.value = null;
      lensMat.uniforms.tColor.value = null;
      dofPreMat.uniforms.tColor.value = null;
      colorRT.dispose();
      colorRT = null;
    }
    if (!colorRT) {
      colorRT = new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        type: colorType,
        samples,
        generateMipmaps: false,
      });
    } else if (colorRT.width !== w || colorRT.height !== h) {
      colorRT.setSize(w, h);
    }
    return colorRT;
  }
  function ensureLensRT(w, h) {
    if (!lensRT) {
      lensRT = new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        type: colorType,
        depthBuffer: false,
        generateMipmaps: false,
      });
    } else if (lensRT.width !== w || lensRT.height !== h) {
      lensRT.setSize(w, h);
    }
    return lensRT;
  }
  function ensureDofRT(w, h) {
    const dw = Math.max(1, Math.round(w * 0.5));
    const dh = Math.max(1, Math.round(h * 0.5));
    if (!dofRT) {
      dofRT = new THREE.WebGLRenderTarget(dw, dh, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        type: colorType,
        depthBuffer: false,
        generateMipmaps: false,
      });
    } else if (dofRT.width !== dw || dofRT.height !== dh) {
      dofRT.setSize(dw, dh);
    }
    return dofRT;
  }
  const common = { uSeedGrid: { value: 1 }, tG: { value: null }, tD: { value: null }, uRes: { value: new THREE.Vector2() }, uPInv: { value: new THREE.Matrix4() }, uPush: { value: OL2.push } };
  const seedMat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: Q_VS, fragmentShader: SEED_FS, depthTest: false, depthWrite: false });
  const jfaMat = new THREE.ShaderMaterial({ uniforms: { tS: { value: null }, uRes: common.uRes, uSeedGrid: common.uSeedGrid, uStep: { value: 1 } }, vertexShader: Q_VS, fragmentShader: JFA_FS, depthTest: false, depthWrite: false });
  const artU = { value: 0 };
  const lightU = { value: new THREE.Vector3(-0.45, 0.75, 0.55) };
  const cu = { ...common, tS: { value: null }, uWmax: { value: 1 }, uCol: { value: cols }, uP: { value: new THREE.Matrix4() }, uPushK: { value: 0.3 }, uArt: artU, uLight: lightU };
  const compMat = new THREE.ShaderMaterial({ defines: { ART_STYLE: '0' }, uniforms: { ...cu, uCore: { value: 1 } }, vertexShader: Q_VS, fragmentShader: COMP_FS,
    depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true });   // 深度测试关掉时 GL 不写深度，所以用 Always
  const fringeMat = new THREE.ShaderMaterial({ defines: { ART_STYLE: '0' }, uniforms: { ...cu, uCore: { value: 0 } }, vertexShader: Q_VS, fragmentShader: COMP_FS,
    transparent: true, depthTest: true, depthFunc: THREE.LessEqualDepth, depthWrite: false });   // 深度测试关掉时 GL 不写深度，所以用 Always
  const feet = [new THREE.Vector4(), new THREE.Vector4()];
  const sole = new THREE.Vector3();
  function projectSole(out, bone, cam) {
    out.w = 0;
    if (!bone) return;
    sole.set(0,-.07,.05).applyMatrix4(bone.matrixWorld);
    const lift = Math.max(0,sole.y);
    if (lift > .11) return;
    sole.y = 0;
    sole.applyMatrix4(cam.matrixWorldInverse);
    if (sole.z >= -.001) return;
    const radius = .075*cam.projectionMatrix.elements[5]/(cam.isOrthographicCamera ? 1 : -sole.z);
    sole.applyMatrix4(cam.projectionMatrix);
    if (sole.y > -.36 || sole.y < -1.12) return;
    out.set(sole.x*.5+.5,sole.y*.5+.5,radius,1.-lift/.11);
  }
  const fields = new Map();
  const paperMat = new THREE.ShaderMaterial({ defines: { ART_STYLE: '0' }, uniforms: { uFeet: { value: feet }, uField: { value: null }, uBg: { value: new THREE.Color(0xf4efe6) }, uArt: artU, uRes: common.uRes }, vertexShader: Q_VS, fragmentShader: PAPER_FS,
    depthTest: false, depthWrite: false });
  const bgKeepU = { value: 0 };
  const artPostMat = new THREE.ShaderMaterial({
    defines: { ART_STYLE: '1' },
    uniforms: { tColor: { value: null }, tG: common.tG, tD: common.tD, uRes: common.uRes, uArt: artU, uBgKeep: bgKeepU, uLight: lightU },
    vertexShader: Q_VS, fragmentShader: ART_POST_FS, depthTest: false, depthWrite: false,
  });
  const INK_POST_STYLES = new Set([2, 3, 7, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
  const lensCfg = { distort: 0, dof: 0, zoomBlur: 0, vignette: 0, ca: 0, focusDist: 3.2, focusUv: [0.5, 0.5] };
  const dofPreMat = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: null },
      tG: common.tG,
      tD: common.tD,
      uRes: common.uRes,
      uLensDof: { value: 0 },
      uSrcPremul: { value: 0 },
    },
    vertexShader: Q_VS,
    fragmentShader: DOF_PRE_FS,
    depthTest: false,
    depthWrite: false,
  });
  const lensMat = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: null },
      tDof: { value: null },
      tG: common.tG,
      tD: common.tD,
      uRes: common.uRes,
      uLensDistort: { value: 0 },
      uLensDof: { value: 0 },
      uLensZoom: { value: 0 },
      uLensVig: { value: 0 },
      uLensCA: { value: 0 },
      uFocusDist: { value: 3.2 },
      uFocusUv: { value: new THREE.Vector2(0.5, 0.5) },
      uSrcPremul: { value: 0 },
      uUseDofPre: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uInvVP: { value: new THREE.Matrix4() },
    },
    vertexShader: Q_VS,
    fragmentShader: LENS_FS,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), seedMat); quad.frustumCulled = false; const qScene = new THREE.Scene(); qScene.add(quad); const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  qScene.userData.__ssPost = true;
  const st = {
    enabled: true, frames: 0, ms: 0, art: 0, paperBg: true,
    lens: lensCfg,
    setLens(cfg) {
      if (!cfg) { lensCfg.distort = lensCfg.dof = lensCfg.zoomBlur = lensCfg.vignette = lensCfg.ca = 0; return; }
      if (cfg.distort != null) lensCfg.distort = Math.max(0, Number(cfg.distort) || 0);
      if (cfg.dof != null) lensCfg.dof = Math.max(0, Math.min(2.4, Number(cfg.dof) || 0));
      if (cfg.zoomBlur != null) lensCfg.zoomBlur = Math.max(0, Math.min(2.0, Number(cfg.zoomBlur) || 0));
      if (cfg.vignette != null) lensCfg.vignette = Math.max(0, Math.min(0.6, Number(cfg.vignette) || 0));
      if (cfg.ca != null) lensCfg.ca = Math.max(0, Math.min(0.025, Number(cfg.ca) || 0));
      if (cfg.focusDist != null && Number.isFinite(+cfg.focusDist)) lensCfg.focusDist = Math.max(0.25, +cfg.focusDist);
      if (Array.isArray(cfg.focusUv) && cfg.focusUv.length >= 2) {
        lensCfg.focusUv = [Math.max(0.12, Math.min(0.88, +cfg.focusUv[0] || 0.5)), Math.max(0.12, Math.min(0.88, +cfg.focusUv[1] || 0.5))];
      }
    },
  };
  const inner = renderer.render.bind(renderer);
  const AUX = 1 << 31;
  const noDT = m => Array.isArray(m) ? m.length > 0 && m.every(x => x && x.depthTest === false) : !!m && m.depthTest === false;
  const clearColor = new THREE.Color();
  const G = new Map();
  const aux = [], hidden = [], swapped = [], expression = [];
  const preparedStyles = new Set();
  function prepareStyle(cam, art, outline, paper, mainTgt, tgt, jobs) {
    if (preparedStyles.has(art) || !renderer.compile) return;
    // Submit the selected style's programs together, before the first draw
    // waits for link results. Never compile hidden garments, hair or other styles.
    const batch = new THREE.Group();
    scene.traverseVisible(o => {
      if (!o.isMesh || !o.material?.visible || !o.layers.test(cam.layers)) return;
      if (o.material.defines?.ART_STYLE == null && !o.userData.__face) return;
      const Mesh = o.isSkinnedMesh ? THREE.SkinnedMesh : THREE.Mesh;
      batch.add(new Mesh(o.geometry, o.material));
    });
    if (!batch.children.length) return;
    if (outline) {
      batch.add(new THREE.Mesh(quad.geometry, fringeMat));
      if (!art) batch.add(new THREE.Mesh(quad.geometry, compMat));
    }
    if (paper) batch.add(new THREE.Mesh(quad.geometry, paperMat));
    renderer.setRenderTarget(mainTgt);
    if (jobs) jobs.push(renderer.compileAsync(batch, cam, scene));
    else renderer.compile(batch, cam, scene);
    if (art) {
      renderer.setRenderTarget(tgt);
      quad.material = artPostMat;
      if (jobs) jobs.push(renderer.compileAsync(qScene, qCam));
      else renderer.compile(qScene, qCam);
    }
    // On cold start, submit the depth/outline shaders before any of their
    // uniforms are queried. Compile just one visible mesh per material.
    if (!preparedStyles.size && !jobs) {
      const depth = new THREE.Group(), distinct = new Set();
      for (const [object, material] of G) {
        if (distinct.has(material)) continue;
        distinct.add(material);
        const Mesh = object.isSkinnedMesh ? THREE.SkinnedMesh : THREE.Mesh;
        depth.add(new Mesh(object.geometry, material));
      }
      if (outline) for (const m of [seedMat, jfaMat]) depth.add(new THREE.Mesh(quad.geometry, m));
      renderer.setRenderTarget(gRT);
      renderer.compile(depth, cam, scene);
    }
    preparedStyles.add(art);
  }
  // The UI may keep the previous frame visible during the first link of a
  // selected style. Still renders and non-interactive calls stay synchronous.
  st.prepareViewport = (cam, paper) => {
    const art = Math.round(st.art);
    if (!st.enabled || !st.frames || preparedStyles.has(art) || !renderer.compileAsync ||
        !renderer.extensions?.has('KHR_parallel_shader_compile')) return null;
    const target = renderer.getRenderTarget(), jobs = [];
    if (target) return null;
    renderer.getDrawingBufferSize(sz);
    try {
      const samples = (art === 13 || art === 14 || art === 15 || art === 16 || art === 17 || art === 18) ? graphicSamples : 0;
      const color = art ? ensureColorRT(sz.x, sz.y, samples) : target;
      prepareStyle(cam, art, ![5,6,8,13,14,15,16,17,18].includes(art), art && paper && st.paperBg, color, target, jobs);
      // Never expose the compilation groups (which can reference the whole rig).
      return jobs.length ? Promise.all(jobs).then(() => undefined) : null;
    } finally {
      renderer.setRenderTarget(target);
    }
  };
  let guestMeshes=null;
  function prepareG() {
    for (const m of guestMeshes || meshes) {
      if (!m.visible) continue;
      if (!m.geometry.hasAttribute('_binding')) { G.set(m, bodyG); continue; }
      const sleeve = ['box-tee', 'fitted-tee', 'fitted-long'].includes(m.userData.wardrobe?.id);
      const lined = m.material?.side === THREE.DoubleSide;
      if (sleeve) G.set(m, lined ? linedSleeveG : sleeveG);
      else G.set(m, lined ? linedBindingG : bindingG);
    }
    if (guestMeshes) return;
    for (const m of hairMeshes()) {
      if (!m.visible) continue;
      const r = m.userData.region;
      // Only the short crop fades into skin. Longer locks and curls need
      // the hair ink and the higher threshold for internal contours.
      G.set(m, r === 'buzz' ? scalpG : hairG);
    }
  }
  function prepareObject(o, inControls) {
    // TransformControls can make hidden handles visible during updateMatrixWorld.
    // When its root is shown, isolate the entire subtree before that update.
    if (!o.visible && !inControls) return;
    const controls = inControls || o.isTransformControlsRoot || o.isTransformControlsGizmo || o.isTransformControlsPlane;
    if (o.isMesh || o.isLine || o.isPoints || o.isSprite) {
      if (st.auxFix !== false && (controls || noDT(o.material))) {
        aux.push(o, o.layers.mask);
        o.layers.mask = AUX;
      } else if (paintFace.value && o.userData.__face) {
        // Keep the actual eye, brow and mouth materials for depth-tested RGB.
        expression.push(o);
      } else if (o.visible) {
        const material = o.userData.__propOccluder ? propG[o.material.side] : G.get(o);
        if (material) {
          swapped.push(o, o.material);
          o.material = material;
        } else {
          hidden.push(o);
          o.visible = false;
        }
      }
    }
    for (const child of o.children) prepareObject(child, controls);
  }
  function restoreG() {
    for (let i = 0; i < swapped.length; i += 2) swapped[i].material = swapped[i + 1];
    for (const o of hidden) o.visible = true;
    swapped.length = hidden.length = 0;
    G.clear();
  }
  renderer.render = function (sc, cam) {
    if (sc !== scene || !st.enabled || sc.overrideMaterial || !cam) return inner(sc, cam);
    const t0 = performance.now();
    const tgt = renderer.getRenderTarget();
    let w, h; if (tgt) { w = tgt.width; h = tgt.height; } else { renderer.getDrawingBufferSize(sz); w = sz.x; h = sz.y; }
    if (!w || !h) return inner(sc, cam);
    const cm = cam.layers.mask, bg = sc.background, cc = renderer.getClearColor(clearColor), ca = renderer.getClearAlpha(), ac = renderer.autoClear;
    const artInt = Math.round(st.art);
    const useOutline = artInt !== 5 && artInt !== 6 && artInt !== 8 && artInt !== 13 && artInt !== 14 && artInt !== 15 && artInt !== 16 && artInt !== 17 && artInt !== 18;
    const useArtPost = artInt > 0;
    const isTransparentPass = ca < 0.01 && !bg;
    const lensActive = !cam.isOrthographicCamera && (lensCfg.distort > 0.001 || lensCfg.dof > 0.001 || lensCfg.zoomBlur > 0.001 || lensCfg.vignette > 0.001);
    const useLens = lensActive && (!isTransparentPass || lensCfg.distort > 0.001);
    const useDofPre = useLens && !isTransparentPass && (lensCfg.dof > 0.01 || lensCfg.zoomBlur > 0.01);
    paintFace.value = artInt === 6 || artInt === 8;
    bgKeepU.value = st.paperBg ? 0.0 : 1.0;
    let rendered = false;
    try {
      for (const h of hullMeshes()) h.visible = false;
      ensure(w, h, useOutline, useArtPost || useLens, useArtPost && useLens, useDofPre);
      const samples = (artInt === 13 || artInt === 14 || artInt === 15 || artInt === 16 || artInt === 17 || artInt === 18 || useLens) ? graphicSamples : 0;
      const mainTgt = (useArtPost || useLens) ? ensureColorRT(w, h, samples) : tgt;
      const usePaper = bg?.isColor && useArtPost && st.paperBg;
      prepareG();
      prepareStyle(cam, artInt, useOutline, usePaper, mainTgt, tgt);
      prepareObject(sc, false);
      if (aux.length) cam.layers.mask = cm & ~AUX;
      // 1) G 缓冲
      sc.background = null; renderer.setClearColor(0, 0); renderer.setRenderTarget(gRT);
      renderer.autoClear = false;
      renderer.clear(); inner(sc, cam);
      restoreG();
      // Paint the underlying skin without spreading the ink into the brush
      // strokes. The finally block restores visibility even on draw errors.
      for (const o of expression) o.visible = false;
      sc.background = bg; renderer.setClearColor(cc, ca);
      // 2) 种子 + 3) JFA（无描边纯绘画媒介：5 透明水彩 / 6 厚涂油画 / 8 复古水粉 直接跳过 JFA 与描边！）
      common.tG.value = gRT.texture; common.tD.value = gRT.depthTexture; common.uRes.value.set(w, h); common.uPInv.value.copy(cam.projectionMatrixInverse);
      const wmax = OL2.frac * 3 * h; compMat.uniforms.uWmax.value = wmax;
      let src = sA, dst = sB;
      if (useOutline) {
        // Odd steps keep texel centres exact. Each axis fits in 16 bits
        // in the existing RGBA8 pair, reserving high byte 0xff for empty.
        const steps = Math.floor(0xff00 / Math.max(w, h));
        common.uSeedGrid.value = Math.max(1, steps % 2 ? steps : steps - 1);
        quad.material = seedMat; renderer.setRenderTarget(sA); inner(qScene, qCam);
        let step = 1; while (step * 2 <= wmax + 1) step *= 2;
        quad.material = jfaMat;
        // The extra step at distance 1 fixes small holes in the nearest seed field.
        if (!st.seedOnly) for (let s = step; s >= 0; s = s > 0 ? s >> 1 : -1) {
          jfaMat.uniforms.tS.value = src.texture;
          jfaMat.uniforms.uStep.value = s || 1;
          renderer.setRenderTarget(dst); inner(qScene, qCam);
          const temp = src; src = dst; dst = temp;
        }
      }
      // 4) 先清屏、（绘画模式画纸纹底）、按媒介决定是否画轮廓线，再画主画面
      renderer.setRenderTarget(mainTgt);
      if (bg && bg.isColor) renderer.setClearColor(bg, 1); renderer.clear(); renderer.setClearColor(cc, ca);
      if (usePaper) {
        if (artInt === 10 || artInt === 12) {
          let field = fields.get(artInt);
          if (!field) {
            const canvas = artInt === 10 ? summerField() : document.createElement('canvas');
            if (artInt === 12) {
              canvas.width = 2048;
              canvas.height = 1024;
              drawCourt(canvas.getContext('2d', { alpha: false }), canvas.width, canvas.height);
            }
            field = new THREE.CanvasTexture(canvas);
            field.colorSpace = THREE.SRGBColorSpace;
            fields.set(artInt, field);
          }
          paperMat.uniforms.uField.value = field;
        }
        if (artInt === 10 || artInt === 12 || artInt === 13 || artInt === 14 || artInt === 15 || artInt === 16 || artInt === 17 || artInt === 18) {
          projectSole(feet[0], bones?.leftFoot, cam);
          projectSole(feet[1], bones?.rightFoot, cam);
        }
        paperMat.uniforms.uBg.value.copy(bg);
        quad.material = paperMat;
        inner(qScene, qCam);
      }
      if (useOutline) {
        cu.tS.value = src.texture; cu.uP.value.copy(cam.projectionMatrix);
        if (artInt === 0) { quad.material = compMat; inner(qScene, qCam); }
      }
      const bgKeep = sc.background; if (bgKeep && bgKeep.isColor) sc.background = null;
      inner(sc, cam); sc.background = bgKeep;
      if (useOutline) { quad.material = fringeMat; inner(qScene, qCam); }
      if (useArtPost) {
        const artTgt = useLens ? ensureLensRT(w, h) : tgt;
        renderer.setRenderTarget(artTgt);
        renderer.setClearColor(0, 0);
        renderer.clear();
        renderer.setClearColor(cc, ca);
        artPostMat.uniforms.tColor.value = mainTgt.texture;
        quad.material = artPostMat;
        inner(qScene, qCam);
      }
      if (useLens) {
        const srcTex = useArtPost ? lensRT.texture : mainTgt.texture;
        const srcPremul = (useArtPost && INK_POST_STYLES.has(artInt)) ? 1.0 : 0.0;
        if (useDofPre) {
          const dRT = ensureDofRT(w, h);
          renderer.setRenderTarget(dRT);
          renderer.setClearColor(0, 0);
          renderer.clear();
          renderer.setClearColor(cc, ca);
          const du = dofPreMat.uniforms;
          du.tColor.value = srcTex;
          du.uLensDof.value = Math.max(lensCfg.dof, lensCfg.zoomBlur * 0.45);
          du.uSrcPremul.value = srcPremul;
          quad.material = dofPreMat;
          inner(qScene, qCam);
        }
        renderer.setRenderTarget(tgt);
        renderer.setClearColor(0, 0);
        renderer.clear();
        renderer.setClearColor(cc, ca);
        const lu = lensMat.uniforms;
        lu.tColor.value = srcTex;
        lu.tDof.value = useDofPre ? dofRT.texture : srcTex;
        lu.uUseDofPre.value = useDofPre ? 1.0 : 0.0;
        lu.uSrcPremul.value = srcPremul;
        lu.uLensDistort.value = lensCfg.distort;
        lu.uLensDof.value = isTransparentPass ? 0.0 : lensCfg.dof;
        lu.uLensZoom.value = isTransparentPass ? 0.0 : lensCfg.zoomBlur;
        lu.uLensVig.value = isTransparentPass ? 0.0 : lensCfg.vignette;
        lu.uLensCA.value = isTransparentPass ? 0.0 : lensCfg.ca;
        lu.uFocusDist.value = Math.max(0.25, lensCfg.focusDist || 3.2);
        lu.uFocusUv.value.set(lensCfg.focusUv[0], lensCfg.focusUv[1]);
        lu.uCamPos.value.copy(cam.position);
        lu.uInvVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
        quad.material = lensMat;
        inner(qScene, qCam);
      }
      // 5) 只画辅助物（不清屏、无背景），叠在线外沿之上
      if (aux.length) {
        cam.layers.mask = AUX; const sm = renderer.shadowMap, sa = sm.autoUpdate; sm.autoUpdate = false; sc.background = null;
        try { inner(sc, cam); }
        finally { sc.background = bgKeep; sm.autoUpdate = sa; }
      }
      rendered = true;
    } catch (err) {
      if (!st.lastErr) { st.lastErr = err?.message || String(err); console.error('ssoutline fallback to hull:', err); }
      st.enabled = false;
      for (const h of hullMeshes()) h.visible = !h.parent || h.parent.visible;
    } finally {
      for (const o of expression) o.visible = true;
      expression.length = 0;
      restoreG();
      for (let i = 0; i < aux.length; i += 2) aux[i].layers.mask = aux[i + 1];
      aux.length = 0;
      cam.layers.mask = cm;
      sc.background = bg;
      renderer.autoClear = ac;
      renderer.setRenderTarget(tgt);
      renderer.setClearColor(cc, ca);
    }
    if (!rendered) return inner(sc, cam);
    if (st.seedOnly && useOutline) {
      if (st.dbg?.w !== w || st.dbg.h !== h) st.dbg = { w, h, seed: new Uint8Array(w * h * 4) };
      renderer.readRenderTargetPixels(sA, 0, 0, w, h, st.dbg.seed);
    } else if (st.dbg) st.dbg = null;
    st.frames++; st.ms += performance.now() - t0;
  };
  return {
    setGuestMeshes(value) { guestMeshes=value; },
    setEnabled(v) { st.enabled = !!v; },
    setArtStyle(v) {
      const n = Number(v) || 0;
      const key = String(n);
      st.art = n;
      artU.value = n;
      for (const m of [compMat, fringeMat, paperMat]) {
        if (m.defines?.ART_STYLE !== key) { m.defines = { ...(m.defines || {}), ART_STYLE: key }; m.needsUpdate = true; }
      }
      if (n > 0 && artPostMat.defines?.ART_STYLE !== key) {
        artPostMat.defines = { ...(artPostMat.defines || {}), ART_STYLE: key };
        artPostMat.needsUpdate = true;
      }
    },
    setLightDir(v) { if (v) lightU.value.copy(v); },
    setPaperBg(v) { st.paperBg = !!v; },
    setLens(cfg) { st.setLens(cfg); },
    setRegionShade(idx, hex) {
      if (idx >= 0 && idx < 4 && cols[idx]) cols[idx].copy(inkCol(hex));
    },
    get enabled() { return st.enabled; }, info: st,
  };
}
