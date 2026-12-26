/* photo-scenes.js：舞者专属 3D 物理场景与接触硬化投影引擎（同时支持实时编辑视口 & 高清棚拍导出）
 * - V4 提供阳光练舞室、日落天台、街头球场、聚光舞台和透明导出，经典版另保留画风底图和祖安底城。
 * - 去掉繁杂远景，全部视觉精度聚焦舞者脚下与身旁 2~3.5m 核心区域
 * - 实时编辑模式：固定世界坐标不晕镜头、相机绕到墙后自动隐藏背墙不挡视线、256×256 阴影按需脏标记+节流刷新（转视角 0 开销）
 * - 高清拍照模式：512×512 高度感知接触硬化投影 + 同相机 3D 渲染 + 各画风统一着色器与画纸后期 */
import * as THREE from 'three';
import { isNextStudio } from './studio-state.js';
import { createDisplayStages } from './photo-stages.js';
import { getCypherFloorTexture } from './stage-graffiti.js';

// Classic keeps its original backdrops. The renderer also uses 'none'
// internally to suspend the stage for transparent and multi-view exports.
export function isRetiredScene(id) {
  return isNextStudio && (id === 'none' || id === 'zaun');
}

export const PHOTO_SCENES = [
  {
    id: 'dancehall', name: '阳光练舞室', short: '练舞室', sceneIdx: 0, dark: false,
    sw: 'linear-gradient(145deg,#fff5e2 0%,#e2bc8e 58%,#b88a5d 100%)',
    lightLocal: [-0.60, 0.64, 0.48],
    keyCol: [1.06, 1.01, 0.92],
    ambTint: [0.96, 0.97, 1.03],
    bounceCol: [0.16, 0.115, 0.072],
    rimCol: [0.24, 0.21, 0.16],
    rimDir: [-0.72, 0.54],
    shadowCol: [0.24, 0.19, 0.17],
    shadowStr: 0.45,
    contactStr: 0.62,
    frameBg: 'rgba(254,250,244,0.93)',
    frameInk: '#251e18',
    frameSub: 'rgba(105,88,72,0.74)',
  },
  {
    id: 'rooftop', name: '日落天台', short: '日落天台', sceneIdx: 1, dark: false,
    sw: 'linear-gradient(145deg,#ffdfb6 0%,#f0966c 52%,#5c5b82 100%)',
    lightLocal: [0.54, 0.38, -0.75],
    keyCol: [1.11, 0.94, 0.79],
    ambTint: [0.87, 0.87, 1.07],
    bounceCol: [0.15, 0.10, 0.08],
    rimCol: [0.76, 0.47, 0.26],
    rimDir: [0.68, 0.38],
    shadowCol: [0.22, 0.17, 0.30],
    shadowStr: 0.50,
    contactStr: 0.60,
    frameBg: 'rgba(253,248,243,0.93)',
    frameInk: '#241b1d',
    frameSub: 'rgba(108,84,82,0.75)',
  },
  {
    id: 'court', name: '街头球场', short: '街头球场', sceneIdx: 2, dark: false,
    sw: 'linear-gradient(145deg,#8bc4f4 0%,#d1dde8 46%,#c66b52 100%)',
    lightLocal: [-0.52, 0.74, 0.42],
    keyCol: [1.05, 1.02, 0.96],
    ambTint: [0.90, 0.96, 1.08],
    bounceCol: [0.14, 0.095, 0.08],
    rimCol: [0.26, 0.32, 0.40],
    rimDir: [0.72, 0.52],
    shadowCol: [0.17, 0.22, 0.34],
    shadowStr: 0.48,
    contactStr: 0.60,
    frameBg: 'rgba(249,250,252,0.93)',
    frameInk: '#1b2029',
    frameSub: 'rgba(84,94,108,0.74)',
  },
  {
    id: 'stage', name: '聚光舞台', short: '聚光舞台', sceneIdx: 3, dark: true, smoothStage: true,
    sw: 'linear-gradient(145deg,#38405a 0%,#1a1d2a 55%,#0e1017 100%)',
    lightLocal: [0.14, 0.90, 0.41],
    keyCol: [1.08, 1.02, 0.95],
    ambTint: [0.72, 0.77, 0.98],
    bounceCol: [0.06, 0.075, 0.11],
    rimCol: [0.64, 0.38, 0.22],
    rimDir: [-0.82, 0.32],
    shadowCol: [0.04, 0.05, 0.09],
    shadowStr: 0.68,
    contactStr: 0.78,
    frameBg: 'rgba(15,17,24,0.94)',
    frameInk: '#eef0f6',
    frameSub: 'rgba(205,212,228,0.58)',
  },
  {
    id: 'zaun', name: '祖安底城', short: '祖安', sceneIdx: 4, dark: true,
    sw: 'linear-gradient(135deg,#2ce6c8 0%,#16464f 48%,#b65a34 84%,#111622 100%)',
    lightLocal: [-0.58, 0.56, 0.59],
    keyCol: [0.98, 0.79, 0.62],
    ambTint: [0.54, 0.78, 0.86],
    bounceCol: [0.05, 0.15, 0.14],
    rimCol: [0.22, 0.94, 0.84],
    rimDir: [0.80, 0.34],
    shadowCol: [0.025, 0.06, 0.08],
    shadowStr: 0.72,
    contactStr: 0.84,
    frameBg: 'rgba(13,20,24,0.95)',
    frameInk: '#e8f1ee',
    frameSub: 'rgba(138,210,198,0.68)',
  },
  {
    id: 'battle-stage', name: '街舞决战台', short: '决战台', sceneIdx: 5, dark: true, hideFloor: true, floorY: -0.22, smoothStage: true,
    sw: 'linear-gradient(135deg,#00e5ff 0%,#151b2d 42%,#ff2e7a 72%,#ffb020 100%)',
    lightLocal: [-0.36, 0.80, 0.48],
    keyCol: [1.10, 1.00, 0.86],
    ambTint: [0.68, 0.78, 1.06],
    bounceCol: [0.10, 0.14, 0.22],
    rimCol: [0.22, 0.84, 0.96],
    rimDir: [0.84, 0.34],
    shadowCol: [0.05, 0.07, 0.14],
    shadowStr: 0.64,
    contactStr: 0.82,
    frameBg: 'rgba(13,16,27,0.95)',
    frameInk: '#f2f6ff',
    frameSub: 'rgba(152,216,240,0.68)',
  },
  {
    id: 'graffiti-cypher', name: '嘻哈涂鸦墙', short: '涂鸦墙', sceneIdx: 6, dark: false, smoothStage: true,
    sw: 'linear-gradient(135deg,#e84a27 0%,#d4d0c8 42%,#454a55 76%,#1a1e27 100%)',
    lightLocal: [-0.64, 0.56, 0.52],
    keyCol: [1.08, 1.02, 0.92],
    ambTint: [0.88, 0.93, 1.04],
    bounceCol: [0.16, 0.16, 0.17],
    rimCol: [0.34, 0.58, 0.76],
    rimDir: [0.76, 0.42],
    shadowCol: [0.16, 0.18, 0.24],
    shadowStr: 0.56,
    contactStr: 0.78,
    frameBg: 'rgba(24,26,33,0.94)',
    frameInk: '#f4f2ec',
    frameSub: 'rgba(232,126,96,0.78)',
  },
  {
    id: 'neon-block', name: '霓虹涂鸦台', short: '霓虹台', sceneIdx: 7, dark: true, hideFloor: true, floorY: -0.20, smoothStage: true,
    sw: 'linear-gradient(135deg,#26e6ff 0%,#151924 46%,#eef4fa 76%,#ff3b5c 100%)',
    lightLocal: [-0.48, 0.66, 0.58],
    keyCol: [1.06, 1.03, 0.98],
    ambTint: [0.76, 0.85, 1.08],
    bounceCol: [0.08, 0.12, 0.18],
    rimCol: [0.22, 0.86, 0.98],
    rimDir: [0.82, 0.36],
    shadowCol: [0.05, 0.07, 0.13],
    shadowStr: 0.64,
    contactStr: 0.82,
    frameBg: 'rgba(12,15,24,0.95)',
    frameInk: '#f0f5fc',
    frameSub: 'rgba(130,224,244,0.72)',
  },
  {
    id: 'felt-stage', name: '毛毡小舞台', short: '毛毡台', sceneIdx: 8, dark: true, hideFloor: true, floorY: -0.14, smoothStage: true,
    sw: 'linear-gradient(135deg,#2a2630 0%,#453832 38%,#e5cba8 74%,#d5896c 100%)',
    lightLocal: [-0.44, 0.74, 0.50],
    keyCol: [1.05, 0.97, 0.86],
    ambTint: [0.84, 0.82, 0.92],
    bounceCol: [0.18, 0.135, 0.095],
    rimCol: [0.48, 0.36, 0.22],
    rimDir: [0.66, 0.48],
    shadowCol: [0.18, 0.13, 0.11],
    shadowStr: 0.58,
    contactStr: 0.80,
    frameBg: 'rgba(24,22,28,0.94)',
    frameInk: '#f5efe6',
    frameSub: 'rgba(220,196,170,0.74)',
  },
  {
    id: 'suede-dohyo', name: '国技馆麂皮台', short: '麂皮台', sceneIdx: 9, dark: true, hideFloor: true, floorY: -0.35, smoothStage: true,
    sw: 'linear-gradient(135deg,#172448 0%,#9e242a 42%,#c8b296 74%,#2258b0 100%)',
    lightLocal: [-0.36, 0.80, 0.48],
    keyCol: [1.04, 0.99, 0.91],
    ambTint: [0.80, 0.84, 0.98],
    bounceCol: [0.16, 0.14, 0.11],
    rimCol: [0.56, 0.28, 0.22],
    rimDir: [0.74, 0.44],
    shadowCol: [0.06, 0.08, 0.14],
    shadowStr: 0.62,
    contactStr: 0.82,
    frameBg: 'rgba(16,20,34,0.95)',
    frameInk: '#f4efe6',
    frameSub: 'rgba(208,186,158,0.76)',
  },
  {
    id: 'transparent', name: '纯透明', short: '透明', sceneIdx: -1, dark: false,
    sw: 'conic-gradient(#d8d5cf 25%,#f7f6f3 0 50%,#d8d5cf 0 75%,#f7f6f3 0) 0 0/12px 12px',
  },
  {
    id: 'none', name: '画风底图', short: '底图', sceneIdx: -2, dark: false,
    sw: 'linear-gradient(155deg,#78bce5,#f9f4d4 63%,#91b258 66%)',
  },
].filter(s => !isRetiredScene(s.id));

export const LIVE_SCENES = [
  ...(!isNextStudio ? [{ id: 'none', name: '极简', short: '极简' }] : []),
  ...PHOTO_SCENES.filter(s => s.sceneIdx >= 0),
];

export const PHOTO_SCENE_MAP = Object.fromEntries(PHOTO_SCENES.map(s => [s.id, s]));

const ENV_NOISE_GLSL = /* glsl */`
float sq(float x) { return x * x; }
float eh21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float evn2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(eh21(i), eh21(i + vec2(1.0, 0.0)), f.x),
    mix(eh21(i + vec2(0.0, 1.0)), eh21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
#ifndef ART_STYLE
#define ART_STYLE 0
#endif
float efbm2(vec2 p) {
  return 0.65 * evn2(p) + 0.35 * evn2(p * 2.09 + vec2(11.3, 6.7));
}
#if ART_STYLE > 0
vec3 esat(vec3 c, float k) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return clamp(mix(vec3(l), c, k), 0.0, 1.0);
}
#if ART_STYLE == 3 || ART_STYLE == 4
float ehatch(vec2 sp, float ang, float period, float wob, float fill) {
  float u = (sp.x * cos(ang) + sp.y * sin(ang)) / period + wob;
  float d = abs(fract(u) - 0.5) * 2.0;
  float fw = max(fwidth(u) * 1.4, 0.08);
  return 1.0 - smoothstep(fill - fw, fill + fw, d);
}
#endif
#endif
`;

const SHADOW_COMMON_GLSL = /* glsl */`
uniform float uHasShadow;
uniform sampler2D tShadow;
uniform sampler2D tShadowD;
uniform mat4 uShadowVP;
uniform mat4 uShadowVPInv;

float shadowHeightAt(vec2 uv, vec3 worldPos, float recvD) {
  if (uv.x <= 0.002 || uv.x >= 0.998 || uv.y <= 0.002 || uv.y >= 0.998) return -1.0;
  if (texture2D(tShadow, uv).a < 0.15) return -1.0;
  float d = texture2D(tShadowD, uv).x;
  if (d >= 0.9999 || d > recvD + 0.0008) return -1.0;
  vec4 c = uShadowVPInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec3 wp = c.xyz / max(abs(c.w), 1e-5);
  // Relative receiver height for floors/plinths + 3D blocker distance for curved cyclorama walls.
  return max(max(0.0, wp.y - worldPos.y), length(wp - worldPos) * 0.52);
}

vec2 evalPhysicalShadow(vec3 worldPos) {
  if (uHasShadow < 0.5) return vec2(0.0);
  vec4 sc = uShadowVP * vec4(worldPos, 1.0);
  vec2 uv = (sc.xy / max(abs(sc.w), 1e-5)) * 0.5 + 0.5;
  float recvD = (sc.z / max(abs(sc.w), 1e-5)) * 0.5 + 0.5;
  float edge = smoothstep(0.0, 0.06, uv.x) * smoothstep(1.0, 0.94, uv.x)
             * smoothstep(0.0, 0.06, uv.y) * smoothstep(1.0, 0.94, uv.y);
  if (edge <= 0.0) return vec2(0.0);

  // Interleaved gradient noise breaks up concentric Vogel rings into silky penumbras
  // for broad soft shadows, while tight contact AO uses deterministic symmetric rings
  // so grounded hands/feet never print periodic screen-space dot lattices onto light mats.
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float rotAng = ign * 6.2831853;
  float cR = cos(rotAng), sR = sin(rotAng);
  mat2 rot = mat2(cR, -sR, sR, cR);

  // Prior-weighted continuous blocker height avoids any discontinuous jump when leaving
  // the shadow-map silhouette (which otherwise creates bright halo rings around grounded toes).
  float hSum = 0.14 * 0.65, hCnt = 0.65;
  float proxTight = 0.0, proxMid = 0.0;
  for (int k = 0; k < 12; k++) {
    float ang = float(k) * 0.52359878;
    float rad = k < 6 ? 0.0055 : 0.015;
    vec2 suvK = clamp(uv + vec2(cos(ang), sin(ang)) * rad, 0.002, 0.998);
    float aK = texture2D(tShadow, suvK).a;
    float h = shadowHeightAt(suvK, worldPos, recvD);
    if (h >= 0.0) {
      float rw = (k < 6 ? 1.0 : 0.55) * aK;
      hSum += h * rw; hCnt += rw;
      proxTight += rw * smoothstep(0.095, 0.005, h);
      proxMid   += rw * smoothstep(0.24, 0.02, h);
    }
  }
  float a0 = texture2D(tShadow, uv).a;
  float h0 = shadowHeightAt(uv, worldPos, recvD);
  if (h0 >= 0.0) {
    float rw0 = 1.6 * a0;
    hSum += h0 * rw0; hCnt += rw0;
    proxTight += rw0 * smoothstep(0.095, 0.005, h0);
    proxMid   += rw0 * smoothstep(0.24, 0.02, h0);
  }
  float avgH = hSum / hCnt;
  float tightW = smoothstep(0.05, 0.62, proxTight / 10.5);
  float midW   = smoothstep(0.05, 0.56, proxMid / 10.5);
  float penumbra = mix(0.0062, 0.032, clamp(avgH / 1.05, 0.0, 1.0));

  float acc = 0.0, wSum = 0.0;
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float r = sqrt((fi + 0.5) / 16.0) * penumbra;
    float a = fi * 2.3999632;
    // Attenuate IGN jitter right at tight floor contact so penumbra stays silky smooth.
    vec2 baseO = vec2(cos(a), sin(a)) * r;
    vec2 o = mix(baseO, rot * baseO, smoothstep(0.03, 0.16, avgH));
    vec2 suv = clamp(uv + o, 0.002, 0.998);
    float w = 1.0 - 0.32 * (fi / 16.0);
    float sd = texture2D(tShadowD, suv).x;
    float occ = texture2D(tShadow, suv).a * (1.0 - smoothstep(recvD + 0.0005, recvD + 0.0026, sd));
    acc += occ * w;
    wSum += w;
  }
  float soft = (acc / wSum) * edge * mix(1.0, 0.54, smoothstep(0.08, 1.35, avgH));

  // Dual-scale silky contact AO using 12-tap bilinear-filtered shadow alpha + smooth height field
  // (eliminates both IGN dot lattices and NearestFilter DepthTexture square texel steps).
  float micro = 0.0, midC = 0.0;
  for (int j = 0; j < 12; j++) {
    float a = float(j) * 0.52359878;
    vec2 dir = vec2(cos(a), sin(a));
    vec2 u1 = clamp(uv + dir * 0.0038, 0.002, 0.998);
    vec2 u2 = clamp(uv + dir * 0.0082, 0.002, 0.998);
    float d1 = texture2D(tShadowD, u1).x;
    float d2 = texture2D(tShadowD, u2).x;
    micro += texture2D(tShadow, u1).a * (1.0 - smoothstep(recvD + 0.0005, recvD + 0.0026, d1));
    midC  += texture2D(tShadow, u2).a * (1.0 - smoothstep(recvD + 0.0005, recvD + 0.0026, d2));
  }
  float microAO = (micro / 12.0) * edge * tightW;
  float midAO   = (midC  / 12.0) * edge * midW;
  float contact = clamp(microAO * 0.72 + midAO * 0.44, 0.0, 1.0);
  return vec2(soft, contact);
}
`;

const STYLIZE_ENV_GLSL = /* glsl */`
vec3 stylizeEnv(vec3 col, vec2 paintUv, float distFade, float shAmt, float isDark) {
  #if ART_STYLE == 0
    return clamp(col, 0.0, 1.0);
  #else
  vec2 sp = gl_FragCoord.xy;
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float pLum = sqrt(max(lum, 0.0));

  #if ART_STYLE == 1
    // 1: 新海诚剧场版日漫
    col = esat(col, 1.28);
    vec3 coolLift = mix(vec3(0.78, 0.88, 1.22), vec3(1.10, 1.02, 0.92), smoothstep(0.35, 0.86, pLum));
    return clamp(col * coolLift, 0.0, 1.0);
  #elif ART_STYLE == 2
    // Cool, airy mid-tones and warm light. Leave room for the dark outline.
    float shade = smoothstep(.46,.92,pLum);
    vec3 wash = mix(vec3(.48,.655,.765),vec3(.985,.93,.821),shade);
    vec3 pastel = esat(col,.96)*vec3(1.03,1.01,1.);
    vec3 res = mix(wash,pastel,.67-.32*distFade);
    if(isDark>.5) res = mix(vec3(.039,.043,.11),pastel,.73);
    res *= .979+.038*efbm2(paintUv*vec2(2.,6.));
    if (shAmt > 0.01) {
      float flatSh = smoothstep(0.12, 0.45, shAmt);
      res = mix(res, res * vec3(0.80, 0.78, 0.85), flatSh * 0.48);
      // 脚手落地接触处几根干脆的水平手绘接地细线（呼应图3鞋底手绘线！）
      float contact = smoothstep(0.36, 0.72, shAmt);
      float hLine = 1.0 - smoothstep(0.07, 0.20, abs(fract(sp.y * 0.20 + (evn2(paintUv * 3.2) - 0.5) * 0.45) - 0.5) * 2.0);
      res = mix(res, vec3(0.018, 0.014, 0.012), contact * hLine * 0.72);
    }
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 3
    // Architecture stays lighter than the figure. Broken hatching follows
    // dark surfaces, with small pen accents at colour boundaries.
    float grain = evn2(sp*.54);
    float dry = efbm2(paintUv*2.9);
    float wob = (dry-.5)*.64;
    vec3 paper = vec3(.976,.961,.918)*(.98+.04*grain);
    vec3 ink = vec3(.009,.012,.022);
    vec3 lightStroke = vec3(.092,.096,.14);
    float weight = 1.-smoothstep(.20,.945,pLum);
    float fill = smoothstep(.05,.70,weight);
    float stroke = ehatch(sp,.94,6.2,wob,.175)*fill*smoothstep(.18,.68,dry);
    float crossH = ehatch(sp,-.36,8.5,-wob,.14)*smoothstep(.62,.97,weight);
    float edge = smoothstep(.042,.21,fwidth(pLum));
    float mark = .15*weight+.53*stroke+.37*crossH+.52*edge;
    vec3 res = mix(paper,ink,min(.83,mark*(1.-.45*distFade)));
    if(isDark>.5) res = mix(res,lightStroke,.47*smoothstep(.49,.94,weight+dry*.13));
    if (shAmt > 0.01) {
      float rag = efbm2(paintUv * 2.8 + vec2(4.2, 7.8));
      float breakN = evn2(paintUv * 5.2 + vec2(1.7, 9.3));
      float nearContact = smoothstep(0.16, 0.56, shAmt + (rag - 0.5) * 0.26);
      float h1 = ehatch(sp, 0.42, 5.8, wob * 1.15, 0.14) * nearContact * smoothstep(0.20, 0.68, rag * 0.62 + breakN * 0.38);
      float h2 = ehatch(sp, 0.92, 6.4, -wob * 0.85, 0.13) * smoothstep(0.40, 0.74, shAmt) * smoothstep(0.24, 0.72, breakN);
      res = mix(res, lightStroke, h1 * 0.72);
      res = mix(res, ink, h2 * 0.74);
    }
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 4
    // 4: 学院派色纸炭笔素描
    float tooth = evn2(sp * 0.40) * 0.56 + evn2(sp * 1.02) * 0.44;
    float laid = 0.5 + 0.5 * sin(sp.y * 0.95 + (tooth - 0.5) * 1.1);
    float smudge = efbm2(paintUv * 0.85);
    vec3 tonedPaper = (isDark > 0.5 ? vec3(0.055, 0.050, 0.054) : vec3(0.48, 0.41, 0.335)) * (0.94 + 0.09 * tooth) * (0.985 + 0.03 * laid);
    vec3 charcoal = vec3(0.008, 0.007, 0.008);
    vec3 chalk = vec3(0.88, 0.84, 0.77);
    float toneShift = (pLum - 0.68) * (1.0 - distFade * 0.72) * (isDark > 0.5 ? 0.55 : 0.28);
    vec3 res = toneShift >= 0.0
      ? mix(tonedPaper, chalk, clamp(toneShift * (0.65 + 0.35 * tooth), 0.0, 0.46))
      : mix(tonedPaper, charcoal, clamp(-toneShift * (0.78 + 0.28 * smudge), 0.0, 0.44));
    if (shAmt > 0.01) {
      float st = ehatch(sp, 0.64, 5.4, (smudge - 0.5) * 1.0, 0.28) * smoothstep(0.12, 0.55, shAmt) * 0.22;
      float pig = clamp(pow(shAmt, 0.80) * (0.86 + 0.24 * tooth) + st, 0.0, 0.95);
      res = mix(res, charcoal, pig);
    }
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 5
    // 5: 写意人物水彩（参考图2 — 粗纹冷压棉纸大留白 + 极透气湿画背景 + 一笔潇洒普蓝灰水彩落地影！）
    vec2 wOff = vec2(efbm2(paintUv * 0.52), efbm2(paintUv * 0.52 + vec2(5.2, 8.1))) - 0.5;
    float wash = efbm2(paintUv * 0.85 + wOff * 1.5);
    float gran = evn2(sp * 0.40) * 0.56 + evn2(sp * 1.10) * 0.44;
    vec3 paperW = (isDark > 0.5 ? vec3(0.055, 0.065, 0.115) : vec3(0.86, 0.85, 0.81)) * (0.94 + 0.11 * gran);
    // 浅色背景极度透气：只扫极松弛的一层透明淡彩，大面积露出冷压棉纸，绝不抢人物水彩主体！
    vec3 bgWash = esat(col, 1.10) * (0.88 + 0.24 * wash);
    float bgKeep = isDark > 0.5 ? 0.85 : clamp((1.0 - distFade * 1.05) * smoothstep(0.32, 0.82, wash) * 0.42, 0.0, 0.48);
    vec3 res = mix(paperW, bgWash, bgKeep);
    // 图2灵魂落地影：一笔饱满湿润、近脚深沉且边缘毛糙积色的普蓝灰水彩刷痕！
    if (shAmt > 0.01) {
      float wetSh = clamp(shAmt + (efbm2(paintUv * 3.0 + wOff * 1.1) - 0.5) * 0.22, 0.0, 1.0);
      float shMask = smoothstep(0.10, 0.30, wetSh);
      float shRim = exp(-sq((wetSh - 0.16) / 0.070));
      vec3 payneGray = mix(vec3(0.22, 0.27, 0.36), vec3(0.11, 0.15, 0.23), shRim * 0.65 + smoothstep(0.36, 0.76, shAmt) * 0.55);
      res = mix(res, payneGray * (0.90 + 0.16 * gran), shMask * (0.80 + 0.18 * shRim));
    }
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 6
    // 6: 大师级厚涂油画（无描边）
    vec2 q = paintUv * 1.45;
    vec2 fl = vec2(evn2(q * 0.50), evn2(q * 0.50 + vec2(9.1, 4.3))) - 0.5;
    float d1 = evn2((q + fl * 1.45) * vec2(0.88, 3.2));
    float d2 = evn2((q - fl * 1.15) * vec2(2.9, 0.95) + vec2(3.1, 7.2));
    float dab = mix(d1, d2, 0.48);
    float knife = floor(dab * 4.0 + 0.5) / 4.0;
    dab = mix(dab, knife, 0.48);
    col = esat(col, 1.28);
    col *= mix(vec3(0.84, 0.94, 1.18), vec3(1.18, 0.98, 0.80), d2);
    col *= (0.83 + 0.32 * dab);
    float jx = (evn2(sp * 0.09) - 0.5) * 1.8;
    float jy = (evn2(sp * 0.09 + 19.3) - 0.5) * 1.8;
    float wx = 0.5 + 0.5 * sin((sp.x + jx) * 1.02);
    float wy = 0.5 + 0.5 * sin((sp.y + jy) * 1.02);
    float weave = mix(wx, wy, 0.5) * 0.55 + (wx * wy) * 0.45;
    col *= 0.974 + 0.050 * weave;
    return clamp(col, 0.0, 1.0);
  #elif ART_STYLE == 7
    // Cool the deep tones and bring distant structures into the sky colour.
    vec2 q = vec2(paintUv.x+.48*paintUv.y,paintUv.y-.48*paintUv.x);
    float wash = efbm2(q*vec2(2.4,7.3));
    float dab = evn2(q*vec2(8.5,35.)+wash*2.);
    float value = smoothstep(.13,.9,pLum+.16*(wash-.5));
    vec3 ground = mix(vec3(.165,.188,.256),vec3(.89,.671,.52),value);
    col = esat(col,.82)*mix(vec3(.89,.93,1.08),vec3(.99,.90,.85),value);
    col = mix(col,ground,isDark>.5?.12:.25+.18*distFade);
    col *= .86+.18*wash+.10*dab;
    return clamp(col,0.,1.);
  #elif ART_STYLE == 8
    // 8: 复古海报水粉（无描边）
    float dryH = efbm2(paintUv * vec2(0.95, 5.8));
    float dryV = efbm2(paintUv * vec2(5.4, 1.1) + vec2(4.2, 7.8));
    float brush = floor(dryH * 4.0 + 0.5) / 4.0;
    float card = evn2(sp * 0.34) * 0.60 + evn2(sp * 0.88) * 0.40;
    col = esat(col, 1.32) * vec3(1.06, 0.98, 0.89);
    vec3 plumSh = col * vec3(0.62, 0.54, 1.02);
    col = mix(plumSh, col, smoothstep(0.18, 0.66, pLum));
    if (shAmt > 0.01) {
      float shBlock = smoothstep(0.08, 0.42, shAmt + (dryH - 0.5) * 0.16);
      col = mix(col, col * vec3(0.36, 0.30, 0.66), shBlock * 0.72);
    }
    col *= mix(0.88, 1.12, mix(dryH, brush, 0.50)) * (0.94 + 0.11 * dryV) * (0.95 + 0.095 * card);
    return clamp(col, 0.0, 1.0);
  #elif ART_STYLE == 9
    // Layered angular marks, muted behind the brighter subject.
    vec2 q = vec2(paintUv.x+.64*paintUv.y,paintUv.y-.64*paintUv.x);
    float under = efbm2(q*vec2(1.3,3.6));
    float knife = floor(evn2(q*vec2(3.4,18.)+under)*5.)*.25;
    float tooth = evn2(q*vec2(12.,73.)+under);
    float value = smoothstep(.22,.74,pLum);
    vec3 grade = mix(vec3(.48,.76,.985),vec3(1.07,.91,.75),value);
    col = esat(col,1.06)*grade+vec3(.009,.006,.023);
    if (isDark>.5) col *= vec3(.61,.66,.80);
    if (shAmt > .01) {
      float shadow = smoothstep(.08,.42,shAmt+(under-.5)*.19);
      col *= mix(vec3(1.),vec3(.36,.41,.63),shadow);
    }
    col *= .68+.32*under+.24*knife+.08*tooth;
    return clamp(col,0.,1.0);
  #elif ART_STYLE == 10
    // Thin washes on the scenery, with a cooler contact shadow.
    vec2 q = vec2(paintUv.x+.4*paintUv.y,paintUv.y-.15*paintUv.x);
    float wash = efbm2(q*vec2(3.1,7.2));
    float grain = evn2(sp*.56);
    float sun = smoothstep(.31,.88,pLum+.073*(wash-.5));
    vec3 under = mix(vec3(.115,.21,.25),vec3(.997,.923,.705),sun);
    vec3 paint = esat(col,1.12)*mix(vec3(.79,.94,1.),vec3(1.04,1.,.92),sun);
    paint = mix(paint,under,isDark>.5?.064:.12+.11*distFade);
    float contact = smoothstep(.08,.43,shAmt+.04*(wash-.5));
    paint *= 1.-contact*vec3(.37,.30,.17);
    paint *= .931+.096*wash+.042*grain;
    return clamp(paint,0.,1.);
  #elif ART_STYLE == 12
    // Preserve the perspective lines of the current set. Recede distant
    // surfaces into a warm paper white and mute saturated scenery.
    float grain = evn2(sp*.61)-.5;
    float wash = efbm2(paintUv*vec2(10.,5.))-.5;
    vec3 ground = esat(col,.76)*vec3(1.02,.959,.901);
    ground = mix(ground,vec3(.82,.795,.766),(.054+.22*distFade)*(1.-.81*isDark));
    ground *= 1.-smoothstep(.055,.35,shAmt+.051*wash)*vec3(.48,.41,.32);
    return clamp(ground*(1.+.085*wash+.055*grain),0.,1.);
  #elif ART_STYLE == 11
    // Group broad planes by value while keeping the floor markings and sky.
    float steps = floor(pLum*6.+.5)/6.;
    vec3 paint = esat(col,1.18)*mix(vec3(.63,.73,1.08),vec3(1.10,1.01,.92),smoothstep(.25,.8,pLum));
    paint *= mix(1.,(steps+.06)/(pLum+.06),.52);
    float shadow = .35*smoothstep(.10,.15,shAmt)+.65*smoothstep(.29,.34,shAmt);
    paint *= 1.-shadow*vec3(.64,.57,.31);
    return clamp(paint,0.,1.);
  #elif ART_STYLE == 13
    // Editorial Pop-Noir: simplify noisy architecture into high-key pastel
    // periwinkle/lavender graphic planes with razor-sharp plum-indigo floor shadows.
    float poster = floor(pLum * 4.0 + 0.5) / 4.0;
    float pQ = mix(pLum, poster, 0.58);
    if (isDark > 0.5) {
      vec3 noirBase = mix(vec3(0.018, 0.017, 0.048), vec3(0.115, 0.112, 0.255), smoothstep(0.08, 0.72, pQ));
      vec3 litAccent = mix(noirBase, esat(col, 1.15) * vec3(1.06, 0.74, 0.62), smoothstep(0.46, 0.85, pLum));
      vec3 res = mix(noirBase, litAccent, 0.68);
      if (shAmt > 0.01) {
        float gSh = smoothstep(0.12, 0.21, shAmt);
        res = mix(res, vec3(0.0025, 0.0045, 0.0075), gSh * 0.82);
      }
      return clamp(res, 0.0, 1.0);
    }
    vec3 studioAir = vec3(0.6240, 0.6654, 0.9131); // #CFD5F5 linear
    vec3 coolPlane = vec3(0.385, 0.415, 0.720);
    vec3 warmPlane = vec3(0.865, 0.785, 0.715);
    vec3 graphic = mix(coolPlane, mix(studioAir, warmPlane, smoothstep(0.58, 0.94, pQ)), smoothstep(0.18, 0.82, pQ));
    vec3 muted = esat(col, 0.58) * mix(vec3(0.76, 0.80, 1.08), vec3(1.04, 0.98, 0.94), smoothstep(0.35, 0.85, pQ));
    vec3 res = mix(muted, graphic, 0.44 + 0.30 * distFade);
    res = mix(res, studioAir, 0.16 + 0.22 * distFade);
    if (shAmt > 0.01) {
      float gSh = smoothstep(0.13, 0.22, shAmt);
      float gContact = smoothstep(0.42, 0.56, shAmt);
      vec3 castCol = mix(res * vec3(0.45, 0.47, 0.76), vec3(0.24, 0.25, 0.54), 0.45);
      res = mix(res, castCol, gSh * 0.84);
      res = mix(res, vec3(0.0343, 0.0176, 0.0482), gContact * 0.52);
    }
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 14
    // Japanese Indie-Zine Risograph: warm cream paper architecture with cobalt-blue
    // shadows, subtle coral-ochre lit wash, and halftone-edged graphic floor shadows.
    float pStep = floor(pLum * 4.0 + 0.5) / 4.0;
    float pQ = mix(pLum, pStep, 0.52);
    vec3 cream = vec3(0.9047, 0.8632, 0.7758); // #F4EFE4 linear
    vec3 cobalt = vec3(0.0137, 0.0762, 0.3663); // #1F4EA3 linear
    vec3 coral = vec3(0.8879, 0.1070, 0.0561);  // #F25C43 linear
    vec3 ochre = vec3(0.8070, 0.4452, 0.0423);  // #E8B23A linear
    if (isDark > 0.5) {
      vec3 night = mix(vec3(0.008, 0.020, 0.088), cobalt * 0.85, smoothstep(0.10, 0.68, pQ));
      vec3 glow = mix(coral, ochre, smoothstep(0.48, 0.88, pLum));
      vec3 res = mix(night, glow, smoothstep(0.44, 0.86, pLum) * 0.62);
      if (shAmt > 0.01) {
        float gSh = smoothstep(0.13, 0.24, shAmt);
        res = mix(res, vec3(0.004, 0.010, 0.045), gSh * 0.82);
      }
      return clamp(res, 0.0, 1.0);
    }
    vec3 warmWash = mix(mix(cobalt * 1.45 + vec3(0.12, 0.16, 0.24), ochre * 0.55 + cream * 0.52, smoothstep(0.24, 0.68, pQ)),
                        cream, smoothstep(0.56, 0.94, pQ));
    vec3 muted = esat(col, 0.68) * vec3(1.03, 0.97, 0.88);
    vec3 res = mix(muted, warmWash, 0.48 + 0.26 * distFade);
    res = mix(res, cream, 0.14 + 0.28 * distFade);
    if (shAmt > 0.01) {
      // Crisp cobalt-slate shadow core with a subtle angled halftone dot transition
      vec2 rot = vec2(sp.x * 0.866 - sp.y * 0.5, sp.x * 0.5 + sp.y * 0.866) / 4.2;
      float dotDist = length(fract(rot) - 0.5);
      float dotMask = 1.0 - smoothstep(0.24, 0.34, dotDist);
      float gCore = smoothstep(0.18, 0.28, shAmt);
      float gEdge = smoothstep(0.05, 0.22, shAmt) * dotMask * 0.55;
      float shMix = clamp(max(gCore, gEdge), 0.0, 1.0);
      vec3 shCol = mix(res * vec3(0.42, 0.52, 0.82), cobalt * 0.85 + vec3(0.06, 0.09, 0.18), 0.42);
      res = mix(res, shCol, shMix * 0.78);
    }
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 15
    // Blender NPR Concept Paint: airy matte concept-art daylight environment planes
    // receding into cool studio mist (#D8E0E7) with clean cool lavender-slate floor shadows.
    float pStep = floor(pLum * 5.0 + 0.5) / 5.0;
    float pQ = mix(pLum, pStep, 0.45);
    vec3 mistAir = vec3(0.6867, 0.7454, 0.7991); // #D8E0E7 linear
    if (isDark > 0.5) {
      vec3 stageBase = mix(vec3(0.014, 0.020, 0.036), vec3(0.088, 0.118, 0.175), smoothstep(0.08, 0.78, pQ));
      vec3 litPool = mix(stageBase, esat(col, 0.80) * vec3(0.95, 0.98, 1.06), smoothstep(0.36, 0.86, pLum));
      vec3 res = mix(stageBase, litPool, 0.62);
      if (shAmt > 0.01) {
        float gSh = smoothstep(0.12, 0.28, shAmt);
        res = mix(res, vec3(0.006, 0.009, 0.018), gSh * 0.76);
      }
      return clamp(res, 0.0, 1.0);
    }
    vec3 coolArch = vec3(0.365, 0.415, 0.515);
    vec3 warmDay = vec3(0.8388, 0.8228, 0.7758); // #ECEAE4 linear
    vec3 painted = mix(coolArch, mix(mistAir, warmDay, smoothstep(0.62, 0.94, pQ)), smoothstep(0.18, 0.80, pQ));
    vec3 muted = esat(col, 0.62) * mix(vec3(0.86, 0.90, 1.02), vec3(1.03, 1.00, 0.96), smoothstep(0.35, 0.85, pQ));
    vec3 res = mix(muted, painted, 0.40 + 0.28 * distFade);
    res = mix(res, mistAir, 0.18 + 0.26 * distFade);
    if (shAmt > 0.01) {
      float gSh = smoothstep(0.12, 0.26, shAmt);
      float gContact = smoothstep(0.46, 0.68, shAmt);
      vec3 lavSlate = mix(res * vec3(0.60, 0.62, 0.74), vec3(0.2705, 0.3140, 0.4072), 0.38);
      res = mix(res, lavSlate, gSh * 0.74);
      res = mix(res, vec3(0.18, 0.20, 0.28), gContact * 0.34);
    }
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 16
    // Fashion Ink lookbook environment: ultra-clean desaturated warm-ivory (#F7F7F4)
    // and cool editorial stone-slate flat architectural planes with crisp flat greige cast shadows.
    float pStep = floor(pLum * 4.0 + 0.5) / 4.0;
    float pQ = mix(pLum, pStep, 0.62);
    vec3 ivory = vec3(0.9301, 0.9301, 0.9047); // #F7F7F4 linear
    if (isDark > 0.5) {
      vec3 noir = mix(vec3(0.0080, 0.0097, 0.0110), vec3(0.055, 0.062, 0.068), smoothstep(0.10, 0.78, pQ));
      vec3 muted = esat(col, 0.45) * vec3(0.92, 0.96, 0.98);
      vec3 res = mix(noir, muted, 0.40);
      if (shAmt > 0.01) {
        float gSh = smoothstep(0.13, 0.20, shAmt);
        res = mix(res, vec3(0.0030, 0.0040, 0.0044), gSh * 0.88);
      }
      return clamp(res, 0.0, 1.0);
    }
    vec3 stoneSlate = vec3(0.4793, 0.4969, 0.4678); // #B8BBB6 linear
    vec3 flatArch = mix(stoneSlate, ivory, smoothstep(0.22, 0.86, pQ));
    vec3 muted = esat(col, 0.34) * vec3(1.01, 1.01, 0.98);
    vec3 res = mix(muted, flatArch, 0.56 + 0.28 * distFade);
    res = mix(res, ivory, 0.22 + 0.32 * distFade);
    if (shAmt > 0.01) {
      float gSh = smoothstep(0.14, 0.21, shAmt);
      float gContact = smoothstep(0.52, 0.64, shAmt);
      vec3 greigeSh = mix(res * vec3(0.74, 0.74, 0.71), vec3(0.54, 0.535, 0.50), 0.38);
      res = mix(res, greigeSh, gSh * 0.86);
      res = mix(res, vec3(0.12, 0.12, 0.12), gContact * 0.32);
    }
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 17
    // Japanese miniature wool-felt craft diorama environment: warm soft matte daylight,
    // subtle felted-mat micro-texture and cozy warm-umber cast shadows.
    float matGrain = evn2(sp * 0.56) * 0.55 + evn2(paintUv * 22.0) * 0.45;
    vec3 creamAir = vec3(0.8632, 0.7991, 0.7011); // #F0E6D7 linear
    if (isDark > 0.5) {
      vec3 cozyDark = mix(vec3(0.018, 0.015, 0.014), esat(col, 0.86) * vec3(1.03, 0.97, 0.90), smoothstep(0.06, 0.82, pLum));
      vec3 res = mix(cozyDark, esat(col, 0.96) * vec3(1.02, 0.98, 0.92), 0.42) * (0.97 + 0.055 * matGrain);
      if (shAmt > 0.01) {
        float gSh = smoothstep(0.06, 0.52, shAmt);
        res = mix(res, vec3(0.008, 0.006, 0.006), gSh * 0.80);
      }
      return clamp(res, 0.0, 1.0);
    }
    vec3 warmMatte = esat(col, 0.84) * vec3(1.03, 0.99, 0.92);
    vec3 res = mix(warmMatte, creamAir * (0.76 + 0.28 * pLum), 0.18 + 0.24 * distFade);
    res *= (0.976 + 0.044 * matGrain);
    if (shAmt > 0.01) {
      float gSh = smoothstep(0.05, 0.48, shAmt);
      float gContact = smoothstep(0.40, 0.78, shAmt);
      vec3 umberSh = mix(res * vec3(0.64, 0.58, 0.53), vec3(0.28, 0.22, 0.18), 0.34);
      res = mix(res, umberSh, gSh * 0.76);
      res = mix(res, vec3(0.11, 0.085, 0.072), gContact * 0.34);
    }
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 18
    // Designer-toy matte diorama environment: clean neutral gallery light, soft diffused shadow, zero glare.
    float fineMat = evn2(sp * 0.62) * 0.55 + evn2(paintUv * 24.0) * 0.45;
    vec3 pearlAir = vec3(0.845, 0.842, 0.832);
    if (isDark > 0.5) {
      vec3 matteDark = mix(vec3(0.018, 0.019, 0.023), esat(col, 0.90), smoothstep(0.05, 0.84, pLum));
      vec3 res = mix(matteDark, esat(col, 0.98), 0.48) * (0.985 + 0.024 * fineMat);
      if (shAmt > 0.01) {
        float gSh = smoothstep(0.06, 0.52, shAmt);
        res = mix(res, vec3(0.008, 0.009, 0.012), gSh * 0.78);
      }
      return clamp(res, 0.0, 1.0);
    }
    vec3 softClean = esat(col, 0.88) * vec3(1.005, 1.00, 0.992);
    vec3 res = mix(softClean, pearlAir * (0.78 + 0.25 * pLum), 0.14 + 0.20 * distFade);
    res *= (0.988 + 0.020 * fineMat);
    if (shAmt > 0.01) {
      float gSh = smoothstep(0.05, 0.48, shAmt);
      float gContact = smoothstep(0.40, 0.78, shAmt);
      vec3 coolSh = mix(res * vec3(0.64, 0.65, 0.69), vec3(0.28, 0.29, 0.32), 0.30);
      res = mix(res, coolSh, gSh * 0.72);
      res = mix(res, vec3(0.11, 0.115, 0.13), gContact * 0.30);
    }
    return clamp(res, 0.0, 1.0);
  #endif
  #endif
}

// Silky anti-banding stage stylizer for smooth 3D display stages (studio-cove, plinth, gallery, stage).
// Preserves smooth architectural sweeps & skylight falloff (zero pLum posterization blobs) while
// harmonizing palette & cast shadow tint across all 18 art styles.
vec3 stylizeStage(vec3 col, vec2 paintUv, float distFade, float shAmt, float isDark) {
  float sh = clamp(shAmt, 0.0, 0.92);
  float shTight = smoothstep(0.36, 0.76, sh);
  #if ART_STYLE == 0
    vec3 shCol = isDark > 0.5 ? col * vec3(0.28, 0.30, 0.38) : col * vec3(0.58, 0.59, 0.68);
    return clamp(mix(col, shCol, sh * (isDark > 0.5 ? 0.85 : 0.78)), 0.0, 1.0);
  #else
  vec2 sp = gl_FragCoord.xy;
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float pLum = sqrt(max(lum, 0.0));
  #if ART_STYLE == 1
    vec3 res = esat(col, 1.16) * mix(vec3(0.84, 0.91, 1.14), vec3(1.06, 1.01, 0.94), smoothstep(0.25, 0.88, pLum));
    vec3 shCol = isDark > 0.5 ? res * vec3(0.25, 0.30, 0.48) : res * vec3(0.56, 0.62, 0.82);
    return clamp(mix(res, shCol, sh * 0.80), 0.0, 1.0);
  #elif ART_STYLE == 2
    vec3 res = esat(col, 0.92) * vec3(1.02, 1.00, 0.98);
    if (isDark < 0.5) res = mix(res, vec3(0.88, 0.86, 0.82), 0.14 + 0.14 * distFade);
    vec3 shCol = isDark > 0.5 ? res * vec3(0.32, 0.30, 0.44) : res * vec3(0.64, 0.62, 0.74);
    return clamp(mix(res, shCol, sh * 0.76), 0.0, 1.0);
  #elif ART_STYLE == 3
    float grain = evn2(sp * 0.52);
    vec3 paper = (isDark > 0.5 ? vec3(0.11, 0.12, 0.15) : vec3(0.968, 0.955, 0.918)) * (0.985 + 0.03 * grain);
    vec3 res = mix(paper * (0.58 + 0.42 * pLum), paper, isDark > 0.5 ? 0.15 : 0.42 + 0.24 * distFade);
    if (sh > 0.01) {
      float h1 = ehatch(sp, 0.62, 5.8, (evn2(paintUv * 2.2) - 0.5) * 0.45, 0.15) * smoothstep(0.10, 0.55, sh);
      res = mix(res, res * 0.52, sh * 0.55 + h1 * 0.45);
    }
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 4
    float tooth = evn2(sp * 0.44) * 0.6 + evn2(sp * 1.05) * 0.4;
    vec3 toned = (isDark > 0.5 ? vec3(0.065, 0.062, 0.068) : vec3(0.49, 0.43, 0.36)) * (0.95 + 0.08 * tooth);
    vec3 res = mix(toned * (0.65 + 0.55 * pLum), toned, 0.25 + 0.25 * distFade);
    return clamp(mix(res, vec3(0.012, 0.011, 0.013), sh * 0.82), 0.0, 1.0);
  #elif ART_STYLE == 5
    float gran = evn2(sp * 0.42) * 0.58 + evn2(sp * 1.05) * 0.42;
    vec3 paperW = (isDark > 0.5 ? vec3(0.06, 0.072, 0.12) : vec3(0.88, 0.87, 0.83)) * (0.96 + 0.08 * gran);
    vec3 res = isDark > 0.5 ? mix(paperW, esat(col, 1.06), 0.78) : mix(paperW, esat(col, 1.02), 0.56 - 0.22 * distFade);
    vec3 payne = isDark > 0.5 ? vec3(0.025, 0.032, 0.062) : vec3(0.28, 0.34, 0.46);
    return clamp(mix(res, mix(res * 0.62, payne, 0.48), sh * 0.78), 0.0, 1.0);
  #elif ART_STYLE == 6
    vec3 res = esat(col, 1.18) * mix(vec3(0.88, 0.93, 1.08), vec3(1.06, 0.99, 0.90), smoothstep(0.20, 0.85, pLum));
    float weave = 0.5 + 0.5 * sin(sp.x * 1.0) * sin(sp.y * 1.0);
    res *= 0.985 + 0.03 * weave;
    vec3 shCol = isDark > 0.5 ? res * vec3(0.28, 0.32, 0.46) : res * vec3(0.54, 0.56, 0.72);
    return clamp(mix(res, shCol, sh * 0.80), 0.0, 1.0);
  #elif ART_STYLE == 7
    vec3 res = esat(col, 0.88) * mix(vec3(0.90, 0.93, 1.05), vec3(1.02, 0.96, 0.91), smoothstep(0.20, 0.88, pLum));
    vec3 shCol = isDark > 0.5 ? res * vec3(0.32, 0.35, 0.48) : res * vec3(0.60, 0.62, 0.74);
    return clamp(mix(res, shCol, sh * 0.78), 0.0, 1.0);
  #elif ART_STYLE == 8
    float card = evn2(sp * 0.38) * 0.6 + evn2(sp * 0.92) * 0.4;
    vec3 res = esat(col, 1.16) * vec3(1.03, 0.99, 0.94) * (0.97 + 0.055 * card);
    vec3 shCol = isDark > 0.5 ? res * vec3(0.26, 0.24, 0.44) : res * vec3(0.56, 0.52, 0.76);
    return clamp(mix(res, shCol, sh * 0.80), 0.0, 1.0);
  #elif ART_STYLE == 9
    vec3 grade = mix(vec3(0.62, 0.80, 0.98), vec3(1.06, 0.95, 0.84), smoothstep(0.22, 0.82, pLum));
    vec3 res = esat(col, 1.04) * grade + vec3(0.005, 0.004, 0.012);
    if (isDark > 0.5) res *= vec3(0.76, 0.80, 0.92);
    vec3 shCol = isDark > 0.5 ? res * vec3(0.26, 0.32, 0.46) : res * vec3(0.46, 0.52, 0.68);
    return clamp(mix(res, shCol, sh * 0.82), 0.0, 1.0);
  #elif ART_STYLE == 10
    vec3 res = esat(col, 1.08) * mix(vec3(0.88, 0.95, 1.03), vec3(1.03, 1.00, 0.94), smoothstep(0.28, 0.88, pLum));
    vec3 shCol = isDark > 0.5 ? res * vec3(0.32, 0.38, 0.52) : res * vec3(0.60, 0.66, 0.78);
    return clamp(mix(res, shCol, sh * 0.76), 0.0, 1.0);
  #elif ART_STYLE == 11
    vec3 res = esat(col, 1.14) * mix(vec3(0.78, 0.84, 1.06), vec3(1.06, 1.01, 0.96), smoothstep(0.22, 0.85, pLum));
    vec3 shCol = isDark > 0.5 ? res * vec3(0.24, 0.28, 0.48) : res * vec3(0.50, 0.55, 0.78);
    return clamp(mix(res, shCol, sh * 0.82), 0.0, 1.0);
  #elif ART_STYLE == 12
    float grain = evn2(sp * 0.58) - 0.5;
    vec3 res = esat(col, 0.82) * vec3(1.02, 0.97, 0.92) * (1.0 + 0.03 * grain);
    if (isDark < 0.5) res = mix(res, vec3(0.84, 0.81, 0.77), 0.10 + 0.16 * distFade);
    vec3 shCol = isDark > 0.5 ? res * vec3(0.30, 0.32, 0.40) : res * vec3(0.56, 0.58, 0.66);
    return clamp(mix(res, shCol, sh * 0.78), 0.0, 1.0);
  #elif ART_STYLE == 13
    // Editorial Pop-Noir: harmonize neutral concrete/asphalt into cool periwinkle/noir-indigo
    // while preserving high-chroma wildstyle graffiti murals, LED rims & neon art (zero banding).
    float cMax = max(col.r, max(col.g, col.b));
    float cMin = min(col.r, min(col.g, col.b));
    float vivid = smoothstep(0.24, 0.68, (cMax - cMin) / max(cMax, 0.08));
    if (isDark > 0.5) {
      vec3 noir = mix(vec3(0.012, 0.012, 0.036), col * vec3(0.94, 0.92, 1.12), smoothstep(0.04, 0.78, pLum));
      vec3 res = mix(mix(col * vec3(0.88, 0.86, 1.08), noir, 0.42), esat(col, 1.12), vivid * 0.72);
      vec3 shCol = mix(res * vec3(0.22, 0.20, 0.36), vec3(0.0025, 0.0045, 0.0075), 0.55 + 0.30 * shTight);
      return clamp(mix(res, shCol, sh * 0.86), 0.0, 1.0);
    }
    vec3 periAir = vec3(0.6240, 0.6654, 0.9131); // #CFD5F5 linear
    vec3 tintCol = esat(col, 0.68) * vec3(0.88, 0.91, 1.10);
    vec3 styled = mix(tintCol, periAir * (0.72 + 0.34 * pLum), (0.34 + 0.20 * distFade) * (1.0 - vivid * 0.78));
    vec3 res = mix(styled, esat(col, 1.14) * vec3(1.02, 0.98, 1.04), vivid * 0.68);
    vec3 shBase = mix(res * vec3(0.46, 0.48, 0.76), vec3(0.24, 0.25, 0.54), 0.38);
    vec3 shDeep = vec3(0.0343, 0.0176, 0.0482); // #34243E plum contact
    res = mix(res, shBase, sh * 0.82);
    res = mix(res, shDeep, shTight * 0.36);
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 14
    // Japanese Indie-Zine Risograph: warm cream zine paper on neutrals, punchy overprint on street art
    float cMax = max(col.r, max(col.g, col.b));
    float cMin = min(col.r, min(col.g, col.b));
    float vivid = smoothstep(0.24, 0.68, (cMax - cMin) / max(cMax, 0.08));
    vec3 cream = vec3(0.9047, 0.8632, 0.7758); // #F4EFE4 linear
    vec3 cobalt = vec3(0.0137, 0.0762, 0.3663); // #1F4EA3 linear
    if (isDark > 0.5) {
      vec3 night = mix(vec3(0.007, 0.018, 0.078), col * vec3(0.95, 0.93, 1.08), smoothstep(0.06, 0.82, pLum));
      vec3 res = mix(mix(col * vec3(0.88, 0.90, 1.12), night, 0.40), esat(col, 1.10), vivid * 0.68);
      return clamp(mix(res, vec3(0.004, 0.010, 0.045), sh * 0.84), 0.0, 1.0);
    }
    vec3 warmStage = esat(col, 0.72) * vec3(1.03, 0.98, 0.89);
    vec3 styled = mix(warmStage, cream * (0.74 + 0.28 * pLum), (0.34 + 0.20 * distFade) * (1.0 - vivid * 0.76));
    vec3 res = mix(styled, esat(col, 1.12) * vec3(1.03, 0.98, 0.92), vivid * 0.66);
    if (sh > 0.01) {
      vec2 rot = vec2(sp.x * 0.866 - sp.y * 0.5, sp.x * 0.5 + sp.y * 0.866) / 4.2;
      float dotMask = 1.0 - smoothstep(0.24, 0.34, length(fract(rot) - 0.5));
      float shMix = clamp(sh * 0.85 + smoothstep(0.04, 0.24, sh) * dotMask * 0.28, 0.0, 0.90);
      vec3 shCol = mix(res * vec3(0.46, 0.54, 0.82), cobalt * 0.85 + vec3(0.06, 0.09, 0.18), 0.34);
      res = mix(res, shCol, shMix);
    }
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 15
    // Blender NPR Concept Paint: airy cool-mist on neutral concrete, matte gouache richness on graffiti/neon
    float cMax = max(col.r, max(col.g, col.b));
    float cMin = min(col.r, min(col.g, col.b));
    float vivid = smoothstep(0.24, 0.68, (cMax - cMin) / max(cMax, 0.08));
    vec3 mistAir = vec3(0.6867, 0.7454, 0.7991); // #D8E0E7 linear
    if (isDark > 0.5) {
      vec3 styled = mix(col * vec3(0.92, 0.95, 1.06), mix(vec3(0.012, 0.017, 0.032), col, smoothstep(0.05, 0.75, pLum)), 0.34);
      vec3 res = mix(styled, esat(col, 1.06), vivid * 0.68);
      return clamp(mix(res, vec3(0.005, 0.008, 0.016), sh * 0.82), 0.0, 1.0);
    }
    vec3 softMatte = esat(col, 0.78) * vec3(0.97, 0.99, 1.02);
    vec3 styled = mix(softMatte, mistAir * (0.76 + 0.28 * pLum), (0.26 + 0.20 * distFade) * (1.0 - vivid * 0.76));
    vec3 res = mix(styled, esat(col, 1.06), vivid * 0.66);
    vec3 lavSlate = mix(res * vec3(0.62, 0.64, 0.76), vec3(0.2705, 0.3140, 0.4072), 0.32);
    res = mix(res, lavSlate, sh * 0.78);
    res = mix(res, vec3(0.16, 0.18, 0.26), shTight * 0.28);
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 16
    // Fashion Ink lookbook: crisp editorial neutral paper/slate with selective pop-art street color preservation
    float cMax = max(col.r, max(col.g, col.b));
    float cMin = min(col.r, min(col.g, col.b));
    float vivid = smoothstep(0.26, 0.70, (cMax - cMin) / max(cMax, 0.08));
    vec3 ivory = vec3(0.9301, 0.9301, 0.9047); // #F7F7F4 linear
    if (isDark > 0.5) {
      vec3 res = mix(esat(col, 0.48) * vec3(0.95, 0.97, 0.99), esat(col, 0.88), vivid * 0.65);
      return clamp(mix(res, vec3(0.0030, 0.0040, 0.0044), sh * 0.88), 0.0, 1.0);
    }
    vec3 cleanArch = esat(col, 0.52) * vec3(1.01, 1.01, 0.985);
    vec3 styled = mix(cleanArch, ivory * (0.78 + 0.24 * pLum), (0.28 + 0.24 * distFade) * (1.0 - vivid * 0.75));
    vec3 res = mix(styled, esat(col, 0.86), vivid * 0.60);
    vec3 greige = mix(res * vec3(0.72, 0.72, 0.69), vec3(0.52, 0.515, 0.485), 0.34);
    res = mix(res, greige, sh * 0.84);
    res = mix(res, vec3(0.12, 0.12, 0.12), shTight * 0.28);
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 17
    // Japanese miniature wool-felt diorama stage: warm matte craft lighting while preserving vivid street murals/LEDs
    float cMax = max(col.r, max(col.g, col.b));
    float cMin = min(col.r, min(col.g, col.b));
    float vivid = smoothstep(0.24, 0.68, (cMax - cMin) / max(cMax, 0.08));
    float matGrain = evn2(sp * 0.56) * 0.55 + evn2(paintUv * 18.0) * 0.45;
    vec3 creamAir = vec3(0.8632, 0.7991, 0.7011);
    if (isDark > 0.5) {
      vec3 res = mix(esat(col, 0.86) * vec3(1.03, 0.98, 0.91), esat(col, 1.04) * vec3(1.02, 0.99, 0.94), vivid * 0.68);
      res *= (0.978 + 0.040 * matGrain);
      return clamp(mix(res, vec3(0.008, 0.006, 0.006), sh * 0.80), 0.0, 1.0);
    }
    vec3 warmMatte = esat(col, 0.84) * vec3(1.03, 0.99, 0.92);
    vec3 styled = mix(warmMatte, creamAir * (0.76 + 0.28 * pLum), (0.20 + 0.22 * distFade) * (1.0 - vivid * 0.76));
    vec3 res = mix(styled, esat(col, 1.04) * vec3(1.02, 0.99, 0.93), vivid * 0.62);
    res *= (0.980 + 0.036 * matGrain);
    vec3 umber = mix(res * vec3(0.64, 0.58, 0.53), vec3(0.28, 0.22, 0.18), 0.30);
    res = mix(res, umber, sh * 0.78);
    res = mix(res, vec3(0.11, 0.085, 0.072), shTight * 0.30);
    return clamp(res, 0.0, 1.0);
  #elif ART_STYLE == 18
    // Designer-toy gallery stage: smooth matte tonal cohesion while preserving vivid murals/LEDs
    float cMax = max(col.r, max(col.g, col.b));
    float cMin = min(col.r, min(col.g, col.b));
    float vivid = smoothstep(0.24, 0.68, (cMax - cMin) / max(cMax, 0.08));
    float fineMat = evn2(sp * 0.62) * 0.55 + evn2(paintUv * 20.0) * 0.45;
    vec3 pearlAir = vec3(0.845, 0.842, 0.832);
    if (isDark > 0.5) {
      vec3 res = mix(esat(col, 0.90), esat(col, 1.04), vivid * 0.68);
      res *= (0.988 + 0.020 * fineMat);
      return clamp(mix(res, vec3(0.008, 0.009, 0.012), sh * 0.78), 0.0, 1.0);
    }
    vec3 softClean = esat(col, 0.88) * vec3(1.005, 1.00, 0.992);
    vec3 styled = mix(softClean, pearlAir * (0.78 + 0.25 * pLum), (0.16 + 0.20 * distFade) * (1.0 - vivid * 0.78));
    vec3 res = mix(styled, esat(col, 1.04), vivid * 0.62);
    res *= (0.990 + 0.018 * fineMat);
    vec3 coolSh = mix(res * vec3(0.64, 0.65, 0.69), vec3(0.28, 0.29, 0.32), 0.28);
    res = mix(res, coolSh, sh * 0.74);
    res = mix(res, vec3(0.11, 0.115, 0.13), shTight * 0.28);
    return clamp(res, 0.0, 1.0);
  #endif
  #endif
}
`;

export const PHOTO_STAGE_GLSL = Object.freeze({
  envNoise: ENV_NOISE_GLSL,
  shadowCommon: SHADOW_COMMON_GLSL,
  stylizeEnv: STYLIZE_ENV_GLSL,
});

/* ---------- 1. 3D 舞者周边地面着色器（含高度感知接触硬化投影） ---------- */
const FLOOR_VS = /* glsl */`
varying vec3 vLocalPos;
varying vec3 vWorldPos;
void main() {
  vLocalPos = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FLOOR_FS = /* glsl */`
uniform float uScene;     // 0=练舞室, 1=日落天台, 2=街头球场, 3=聚光舞台, 4=祖安, 5=决战台, 6=涂鸦墙, 7=霓虹台
uniform float uArt;
uniform float uBackWall;  // 1=显示背墙根部AO（相机未绕到墙后时）
uniform float uSmoothStage;
uniform sampler2D tCypherFloor;
uniform float uHasCypherFloor;
uniform vec3 uShadowCol;
uniform float uShadowStr;
uniform float uContactStr;
varying vec3 vLocalPos;
varying vec3 vWorldPos;
${ENV_NOISE_GLSL}
${SHADOW_COMMON_GLSL}
${STYLIZE_ENV_GLSL}

void main() {
  float lx = vLocalPos.x;
  float lz = -vLocalPos.y;
  float r = length(vec2(lx, lz));
  float distFade = smoothstep(2.4, 9.5, r);
  vec3 col = vec3(0.90);
  float isDark = 0.0;

  if (uScene < 0.5) {
    // 0: 阳光练舞室 — 温润浅橡木长条舞房地板 + 柔和打蜡反光 + 左侧大窗斜射窗格日光斑
    float boardW = 0.165;
    float row = floor(lz / boardW);
    float rowOff = fract(sin(row * 127.1) * 43758.5453) * 1.20;
    float bx = (lx + rowOff) / 1.20;
    float colId = floor(bx);
    float fx = fract(bx);
    float fz = fract(lz / boardW);
    float seed = eh21(vec2(colId, row));
    float woodGrain = efbm2(vec2(lx * 1.8 + seed * 5.0, lz * 24.0 + seed * 3.0));
    float tone = mix(0.90, 1.07, seed);
    vec3 oakA = vec3(0.84, 0.70, 0.54);
    vec3 oakB = vec3(0.76, 0.60, 0.44);
    col = mix(oakB, oakA, 0.35 + 0.55 * woodGrain) * tone;
    // 细微舞房地板光泽中心区
    col += vec3(0.032, 0.028, 0.020) * exp(-sq(r / 2.6));
    float az = max(fwidth(lz / boardW), 0.012);
    float ax = max(fwidth(bx), 0.005);
    float seamZ = 1.0 - smoothstep(0.0, az * 1.5, min(fz, 1.0 - fz));
    float seamX = 1.0 - smoothstep(0.0, ax * 1.8, min(fx, 1.0 - fx));
    col *= 1.0 - max(seamZ * 0.22, seamX * 0.16) * (1.0 - distFade * 0.65);
    // 左侧大落地窗斜射窗格日光斑
    vec2 wp = vec2(lx * 0.92 - lz * 0.38, lz * 0.92 + lx * 0.38);
    float winIn = smoothstep(-2.4, -1.95, wp.x) * (1.0 - smoothstep(1.9, 2.35, wp.x))
                * smoothstep(-2.1, -1.70, wp.y) * (1.0 - smoothstep(1.65, 2.05, wp.y));
    float mullionX = smoothstep(0.052, 0.095, abs(fract((wp.x + 2.2) / 1.42) - 0.5) * 1.42);
    float mullionY = smoothstep(0.045, 0.085, abs(fract((wp.y + 1.85) / 1.72) - 0.5) * 1.72);
    float sunPatch = winIn * mullionX * mullionY;
    col = mix(col * vec3(0.92, 0.93, 0.97), col * vec3(1.16, 1.11, 1.01) + vec3(0.052, 0.042, 0.022), sunPatch * 0.86);
    if (uBackWall > 0.5) col *= mix(0.78, 1.0, smoothstep(-3.05, -2.25, lz));
  } else if (uScene < 1.5) {
    // 1: 日落天台 — 专注舞者脚下水泥伸缩缝地砖 + 暖金晚霞漫反射（女儿墙 z=-2.95m 物理截断，墙外纯粹晚霞）
    if (uBackWall > 0.5 && lz < -2.95) discard;
    float tile = 1.10;
    vec2 g = vec2(lx, lz) / tile;
    vec2 fg = fract(g);
    vec2 ag = max(fwidth(g), vec2(0.008));
    float sx = 1.0 - smoothstep(0.0, ag.x * 1.7, min(fg.x, 1.0 - fg.x));
    float sz = 1.0 - smoothstep(0.0, ag.y * 1.7, min(fg.y, 1.0 - fg.y));
    float seam = max(sx, sz);
    float weather = efbm2(vec2(lx, lz) * 1.45);
    float fine = evn2(vec2(lx, lz) * 10.0);
    vec3 conc = mix(vec3(0.60, 0.55, 0.57), vec3(0.77, 0.67, 0.61), weather);
    conc *= (0.94 + 0.11 * fine);
    // 舞者周边地面微颗粒磨损与夕阳暖金漫洒
    float sunWash = smoothstep(-1.8, 3.0, lx * 0.55 - lz * 0.82);
    conc = mix(conc * vec3(0.86, 0.87, 0.99), conc * vec3(1.14, 0.98, 0.84) + vec3(0.075, 0.036, 0.012), sunWash * 0.78);
    conc *= 1.0 - seam * 0.24 * (1.0 - distFade * 0.55);
    if (uBackWall > 0.5) conc *= mix(0.70, 1.0, smoothstep(-2.98, -2.05, lz));
    col = conc;
  } else if (uScene < 2.5) {
    // 2: 街头球场 — 专注舞者脚下的复古涂装室外球场（赤陶红禁区 + 复古海岩蓝外场 + 细腻磨损白线，无杂乱远景）
    float asph = efbm2(vec2(lx, lz) * 3.6) * 0.58 + evn2(vec2(lx, lz) * 16.0) * 0.42;
    float wear = efbm2(vec2(lx, lz) * 1.2 + vec2(4.2, 1.7));
    vec3 outerC = mix(vec3(0.32, 0.45, 0.55), vec3(0.38, 0.51, 0.60), wear);
    vec3 keyC = mix(vec3(0.73, 0.39, 0.31), vec3(0.81, 0.46, 0.36), wear);
    float inKey = smoothstep(-1.58, -1.53, lx) * (1.0 - smoothstep(1.53, 1.58, lx))
                * smoothstep(-3.15, -3.10, lz) * (1.0 - smoothstep(0.98, 1.03, lz));
    col = mix(outerC, keyC, inKey);
    col *= (0.90 + 0.17 * asph);
    // 清晰抗锯齿球场白线（罚球半圆 + 禁区双边 + 罚球线 + 三分弧 + 淡淡磨损）
    float dCirc = abs(length(vec2(lx, lz - 1.0)) - 1.22);
    float lineC = 1.0 - smoothstep(0.022, 0.022 + max(fwidth(dCirc), 0.008) * 1.4, dCirc);
    float dBoxX = min(abs(lx - 1.55), abs(lx + 1.55));
    float inBoxZ = step(-3.15, lz) * step(lz, 1.02);
    float lineBX = (1.0 - smoothstep(0.022, 0.022 + max(fwidth(lx), 0.008) * 1.4, dBoxX)) * inBoxZ;
    float dBoxZ = abs(lz - 1.0);
    float inBoxX = step(-1.57, lx) * step(lx, 1.57);
    float lineBZ = (1.0 - smoothstep(0.022, 0.022 + max(fwidth(lz), 0.008) * 1.4, dBoxZ)) * inBoxX;
    float dThree = abs(length(vec2(lx, lz + 2.55)) - 4.35);
    float line3 = (1.0 - smoothstep(0.026, 0.026 + max(fwidth(dThree), 0.01) * 1.4, dThree)) * step(-2.55, lz);
    // 舞者站位中心一点细腻涂装斑驳（更真实有街头感）
    float lines = clamp(max(max(lineC, line3), max(lineBX, lineBZ)), 0.0, 1.0);
    float scuff = smoothstep(0.22, 0.78, asph * 0.7 + wear * 0.3);
    vec3 paintWhite = vec3(0.96, 0.94, 0.90) * (0.92 + 0.12 * asph);
    col = mix(col, paintWhite, lines * mix(0.76, 0.94, scuff) * (1.0 - distFade * 0.55));
  } else if (uScene < 3.5) {
    // 3: 聚光舞台 — 专注舞者脚下 Cypher 舞台地板 + 发光双环标线 + 顶聚光光池
    isDark = 1.0;
    float sheen = efbm2(vec2(lx * 1.4, lz * 3.8));
    float spot = exp(-sq(r / 1.95));
    vec3 baseFloor = vec3(0.068, 0.074, 0.104);
    vec3 litFloor = vec3(0.24, 0.25, 0.31);
    col = mix(baseFloor, litFloor, spot * 0.90) * (0.90 + 0.18 * sheen);
    // 舞者两侧微妙的暖橙 / 冷靛舞台灯光反射
    col += vec3(0.12, 0.058, 0.026) * smoothstep(0.4, -3.0, lx) * spot * 0.62;
    col += vec3(0.032, 0.064, 0.14) * smoothstep(-0.4, 3.0, lx) * spot * 0.62;
    // Cypher 圆形主光环 + 外圈细刻度环
    float dR1 = abs(r - 1.18);
    float dR2 = abs(r - 1.36);
    float ring1 = 1.0 - smoothstep(0.012, 0.012 + max(fwidth(r), 0.006) * 1.6, dR1);
    float ring2 = 1.0 - smoothstep(0.005, 0.005 + max(fwidth(r), 0.005) * 1.6, dR2);
    float ang = atan(lz, lx);
    float tick = smoothstep(0.65, 0.85, cos(ang * 24.0));
    float glow = exp(-sq(dR1 / 0.12));
    col += vec3(0.96, 0.64, 0.35) * (ring1 * 0.58 + glow * 0.17);
    col += vec3(0.64, 0.74, 0.95) * ring2 * (0.14 + 0.22 * tick);
  } else if (uScene < 4.5) {
    // 4: 祖安底城 — 潮湿铆接工业铁桥与裂纹水泥地面 + 磨损野火帮青绿/锈红街头涂鸦环 + 双色工业雾光反照
    if (uBackWall > 0.5 && lz < -2.96) discard;
    isDark = 1.0;
    vec2 plate = vec2(lx, lz) / 1.15;
    vec2 fp = fract(plate);
    vec2 ap = max(fwidth(plate), vec2(0.008));
    float seam = max(1.0 - smoothstep(0.0, ap.x * 1.7, min(fp.x, 1.0 - fp.x)),
                     1.0 - smoothstep(0.0, ap.y * 1.7, min(fp.y, 1.0 - fp.y)));
    float damp = efbm2(vec2(lx * 1.25, lz * 1.25) + vec2(2.4, 5.1));
    float grit = evn2(vec2(lx, lz) * 11.0);
    float spot = exp(-sq(r / 2.35));
    vec3 darkMetal = vec3(0.056, 0.088, 0.102);
    vec3 litDeck = vec3(0.165, 0.205, 0.218);
    col = mix(darkMetal, litDeck, spot * 0.88) * (0.86 + 0.26 * damp) * (0.94 + 0.12 * grit);
    col *= 1.0 - seam * 0.34 * (1.0 - distFade * 0.55);
    // 潮湿桥面冷暖双色反照（左侧暖琥珀炉火光 + 右侧祖安青绿化学迷雾光）
    float puddle = smoothstep(0.46, 0.76, damp);
    col += vec3(0.24, 0.115, 0.045) * smoothstep(0.6, -2.8, lx) * (0.35 + 0.65 * puddle) * spot * 0.72;
    col += vec3(0.042, 0.24, 0.21) * smoothstep(-0.6, 2.8, lx) * (0.35 + 0.65 * puddle) * spot * 0.80;
    // 舞者脚下风化磨损的街头涂鸦环 + 斜向沙漏/交叉喷漆印记
    float scuff = smoothstep(0.26, 0.78, efbm2(vec2(lx, lz) * 3.8 + vec2(1.1, 7.3)));
    float sprayWob = (efbm2(vec2(lx, lz) * 2.8) - 0.5) * 0.08;
    float dRing = abs(r - 1.24 + sprayWob);
    float grafRing = (1.0 - smoothstep(0.022, 0.060, dRing)) * smoothstep(0.24, 0.72, sin(atan(lz, lx) * 3.0 + 0.6) * 0.5 + 0.68);
    float dSlashA = abs((lx - 0.15) * 0.78 + (lz + 0.10) * 0.62) * step(r, 1.38);
    float dSlashB = abs((lx - 0.15) * 0.62 - (lz + 0.10) * 0.78) * step(r, 1.38);
    float slash = max(1.0 - smoothstep(0.014, 0.042, dSlashA), 1.0 - smoothstep(0.014, 0.042, dSlashB)) * smoothstep(0.42, 0.92, r) * step(r, 1.36);
    vec3 zaunTeal = vec3(0.16, 0.84, 0.72);
    vec3 zaunRust = vec3(0.82, 0.25, 0.18);
    col = mix(col, zaunTeal * (0.75 + 0.35 * grit), grafRing * scuff * 0.62);
    col += zaunTeal * exp(-sq(dRing / 0.14)) * 0.12 * scuff;
    col = mix(col, zaunRust * (0.78 + 0.30 * grit), slash * scuff * 0.52);
    if (uBackWall > 0.5) col *= mix(0.62, 1.0, smoothstep(-2.98, -2.00, lz));
  } else if (uScene > 5.5 && uScene < 6.5) {
    // 6: 嘻哈涂鸦墙 — 清水混凝土街头广场地面 + 锐利街头竞技标线（线性基色精确对齐 #41454F）
    float asph = efbm2(vec2(lx, lz) * 2.2) * 0.55 + evn2(vec2(lx, lz) * 14.0) * 0.45;
    vec3 outerConcrete = vec3(0.0528, 0.0600, 0.0782) * (0.95 + 0.10 * asph);
    vec2 cUv = vec2(0.5 + lx / 6.4, 0.5 - lz / 6.4);
    float inTex = smoothstep(0.0, 0.06, cUv.x) * smoothstep(1.0, 0.94, cUv.x)
                * smoothstep(0.0, 0.06, cUv.y) * smoothstep(1.0, 0.94, cUv.y);
    if (uHasCypherFloor > 0.5 && inTex > 0.001) {
      vec3 texCol = texture2D(tCypherFloor, clamp(cUv, 0.002, 0.998)).rgb;
      col = mix(outerConcrete, texCol, inTex);
    } else {
      col = outerConcrete;
    }
    // Clean architectural daylight diagonal sunbeam wash aligned with lightLocal (-0.64, 0.56, 0.52)
    float uSun = lx * 0.63 + lz * 0.78;
    float sunSlash = (1.0 - smoothstep(1.3, 2.8, abs(uSun + 0.15))) * smoothstep(4.8, 1.4, r);
    col = mix(col * vec3(0.92, 0.95, 1.02), col * vec3(1.08, 1.04, 0.97) + vec3(0.012, 0.011, 0.009), sunSlash * 0.65);
    // Crisp subtle contact AO immediately along the curved concrete wall baseboard (r = 4.07m)
    float wallRing = exp(-sq((r - 4.08) / 0.24)) * smoothstep(0.35, -0.45, lz / max(r, 0.01));
    col *= 1.0 - wallRing * 0.24;
  } else if (uScene > 8.5) {
    // 9 fallback (suede-dohyo hides floorMesh and renders velvety indigo cyclorama + Blender GLB stage in stage-suede-dohyo.js)
    isDark = 1.0;
    col = vec3(0.017, 0.022, 0.040);
  } else if (uScene > 7.5) {
    // 8 fallback (felt-stage hides floorMesh and renders seamless dark wool-felt cyclorama in stage-felt.js)
    isDark = 1.0;
    col = vec3(0.025, 0.021, 0.024);
  } else {
    // 5/7 fallback (battle-stage & neon-block hide floorMesh and render seamless bowls in photo-stages.js)
    isDark = 1.0;
    col = uScene < 5.5 ? vec3(0.004, 0.006, 0.013) : vec3(0.0052, 0.0070, 0.0132);
  }

  // 叠加物理接触硬化阴影（平滑展台统一在 stylizeStage 内完成全 17 画风阴影着色）
  vec2 sh = evalPhysicalShadow(vWorldPos);
  float shAmt = clamp(sh.x * uShadowStr + sh.y * uContactStr * (1.0 - sh.x * 0.35), 0.0, 0.88);
  #if ART_STYLE == 0 || ART_STYLE == 1 || (ART_STYLE >= 6 && ART_STYLE <= 8)
    if (uSmoothStage < 0.5) {
      vec3 shadowed = mix(col * mix(vec3(1.0), uShadowCol * 1.55, 0.75), uShadowCol, isDark > 0.5 ? 0.62 : 0.36);
      col = mix(col, shadowed, shAmt);
    }
  #endif

  // 风格化前将远处地面溶入天穹的地平线色。
  float farFade = uScene > 5.5 && uScene < 6.5 ? smoothstep(5.6, 12.4, r)
                : uScene > 2.5 ? smoothstep(2.6, 7.2, r) : smoothstep(4.6, 12.5, r);
  vec3 mist = uScene < 0.5 ? vec3(0.93, 0.90, 0.85)
            : uScene < 1.5 ? vec3(0.99, 0.76, 0.54)
            : uScene < 2.5 ? vec3(0.72, 0.86, 0.96)
            : uScene < 3.5 ? vec3(0.068, 0.074, 0.104)
            : uScene < 4.5 ? vec3(0.052, 0.115, 0.132)
            : uScene < 5.5 ? vec3(0.0030, 0.0045, 0.0110)
            : uScene < 6.5 ? vec3(0.62, 0.66, 0.72)
            : uScene < 7.5 ? vec3(0.0055, 0.0075, 0.0155)
            : uScene < 8.5 ? vec3(0.012, 0.011, 0.016)
            : vec3(0.008, 0.011, 0.024);
  col = mix(col, mist, farFade);

  // 统一风格化处理
  col = uSmoothStage > 0.5
    ? stylizeStage(col, vec2(lx, lz), distFade, shAmt, isDark)
    : stylizeEnv(col, vec2(lx, lz), distFade, shAmt, isDark);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/* ---------- 2. 3D 极简纯净天穹着色器（无远景杂物，衬托舞者主体） ---------- */
const SKY_VS = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FS = /* glsl */`
uniform float uScene;
uniform float uArt;
uniform float uSmoothStage;
varying vec3 vDir;
${ENV_NOISE_GLSL}
${STYLIZE_ENV_GLSL}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.25, 1.0);
  float az = atan(d.x, -d.z);
  vec2 pUv = vec2(az * 2.2, h * 4.5);
  vec3 col = vec3(0.94, 0.91, 0.86);
  float isDark = 0.0;

  if (uScene < 0.5) {
    // 0: 阳光练舞室 — 明亮温暖的室内浅暖白空气光
    col = mix(vec3(0.93, 0.90, 0.85), vec3(0.985, 0.968, 0.935), smoothstep(-0.05, 0.60, h));
    col += vec3(0.05, 0.04, 0.02) * smoothstep(0.2, -0.8, d.x);
  } else if (uScene < 1.5) {
    // 1: 日落天台 — 纯粹绝美的晚霞天穹（无远景大楼干扰，暖橙金→桃粉→静谧暮蓝 + 柔和薄云）
    vec3 horiz = vec3(1.00, 0.76, 0.52);
    vec3 midSky = vec3(0.92, 0.54, 0.52);
    vec3 topSky = vec3(0.30, 0.34, 0.58);
    col = mix(horiz, midSky, smoothstep(-0.10, 0.14, h));
    col = mix(col, topSky, smoothstep(0.10, 0.54, h));
    vec3 sunDir = normalize(vec3(0.36, 0.08, -0.93));
    float sd = max(0.0, dot(d, sunDir));
    col += vec3(1.0, 0.84, 0.54) * pow(sd, 5.5) * 0.65;
    col += vec3(1.0, 0.96, 0.85) * smoothstep(0.988, 0.997, sd) * 0.80;
    if (h > -0.05) {
      float cl = efbm2(vec2(az * 1.8 + 0.6, h * 9.0));
      float cm = smoothstep(0.42, 0.72, cl) * smoothstep(-0.03, 0.10, h) * (1.0 - smoothstep(0.40, 0.70, h));
      vec3 clCol = mix(vec3(0.99, 0.70, 0.52), vec3(1.0, 0.92, 0.75), pow(sd, 2.0));
      col = mix(col, clCol, cm * 0.58);
    }
  } else if (uScene < 2.5) {
    // 2: 街头球场 — 纯净清透夏日蓝天 + 柔白云团（无围栏无远景杂物）
    vec3 horiz = vec3(0.72, 0.86, 0.96);
    vec3 midSky = vec3(0.44, 0.69, 0.91);
    vec3 topSky = vec3(0.25, 0.51, 0.82);
    col = mix(horiz, midSky, smoothstep(-0.10, 0.18, h));
    col = mix(col, topSky, smoothstep(0.14, 0.62, h));
    if (h > -0.03) {
      float cl = efbm2(vec2(az * 1.9 + 1.5, h * 6.0));
      float cl2 = efbm2(vec2(az * 3.4 - 0.8, h * 9.2));
      float cm = smoothstep(0.46, 0.70, cl * 0.72 + cl2 * 0.28) * smoothstep(-0.01, 0.11, h) * (1.0 - smoothstep(0.46, 0.76, h));
      vec3 clTop = vec3(0.99, 0.985, 0.97);
      vec3 clSh = vec3(0.72, 0.82, 0.92);
      col = mix(col, mix(clSh, clTop, smoothstep(0.44, 0.70, cl2)), cm * 0.82);
    }
  } else if (uScene < 3.5) {
    // 3: 聚光舞台 — 深邃干净的剧场黑蓝背景 + 柔和冷暖双侧氛围晕光
    isDark = 1.0;
    col = mix(vec3(0.068, 0.074, 0.104), vec3(0.032, 0.037, 0.060), smoothstep(-0.05, 0.65, h));
    float leftGlow = exp(-sq((d.x + 0.50) * 1.9) - sq((h - 0.16) * 2.2));
    float rightGlow = exp(-sq((d.x - 0.52) * 1.9) - sq((h - 0.20) * 2.2));
    col += vec3(0.28, 0.13, 0.065) * leftGlow * 0.82;
    col += vec3(0.085, 0.155, 0.32) * rightGlow * 0.86;
  } else if (uScene < 4.5) {
    // 4: 祖安底城 — 石油青绿底城迷雾 + 左侧暖铜琥珀工业火光 + 右侧微光青绿蒸汽霞层
    isDark = 1.0;
    vec3 lowMist = vec3(0.052, 0.115, 0.132);
    vec3 midHaze = vec3(0.044, 0.078, 0.104);
    vec3 topNight = vec3(0.028, 0.038, 0.064);
    col = mix(lowMist, midHaze, smoothstep(-0.08, 0.22, h));
    col = mix(col, topNight, smoothstep(0.18, 0.68, h));
    float amberGlow = exp(-sq((d.x + 0.52) * 1.75) - sq((h - 0.14) * 2.1));
    float tealGlow = exp(-sq((d.x - 0.48) * 1.65) - sq((h - 0.18) * 1.95));
    col += vec3(0.36, 0.165, 0.068) * amberGlow * 0.90;
    col += vec3(0.055, 0.36, 0.32) * tealGlow * 0.95;
    float steam = efbm2(vec2(az * 2.1 + 0.8, h * 6.2 - 0.4));
    float steamMask = smoothstep(0.38, 0.74, steam) * smoothstep(-0.06, 0.16, h) * (1.0 - smoothstep(0.34, 0.66, h));
    vec3 steamCol = mix(vec3(0.12, 0.34, 0.33), vec3(0.42, 0.24, 0.14), smoothstep(0.3, -0.5, d.x));
    col = mix(col, steamCol, steamMask * 0.38);
  } else if (uScene < 5.5) {
    // 5: 街舞决战台 — 深邃午夜靛蓝地下赛场穹顶 + 两侧电光青/热洋红仓库灯光氛围晕
    isDark = 1.0;
    col = mix(vec3(0.0065, 0.0095, 0.0220), vec3(0.0030, 0.0040, 0.0092), smoothstep(-0.05, 0.72, h));
    float cyanHaze = exp(-sq((d.x + 0.55) * 1.8) - sq((h - 0.16) * 2.2));
    float magHaze  = exp(-sq((d.x - 0.55) * 1.8) - sq((h - 0.18) * 2.2));
    col += vec3(0.010, 0.078, 0.115) * cyanHaze;
    col += vec3(0.095, 0.014, 0.052) * magHaze;
  } else if (uScene < 6.5) {
    // 6: 嘻哈涂鸦墙 — 清透通透的建筑日光都市晴空（浅雾暖灰蓝 → 澄净晴蓝）
    vec3 horiz   = vec3(0.76, 0.78, 0.82);
    vec3 midSky  = vec3(0.50, 0.64, 0.82);
    vec3 topSky  = vec3(0.24, 0.42, 0.68);
    col = mix(horiz, midSky, smoothstep(-0.08, 0.24, h));
    col = mix(col, topSky, smoothstep(0.18, 0.72, h));
    vec3 sunDir = normalize(vec3(-0.64, 0.42, 0.64));
    float sd = max(0.0, dot(d, sunDir));
    col += vec3(0.98, 0.92, 0.82) * pow(sd, 5.0) * 0.22;
  } else if (uScene < 7.5) {
    // 7: 霓虹涂鸦台 — 克制深邃的午夜黑岩靛夜空 + 柔克制冰青/冷白都市雾光
    isDark = 1.0;
    col = mix(vec3(0.0068, 0.0098, 0.0200), vec3(0.0028, 0.0038, 0.0088), smoothstep(-0.05, 0.72, h));
    float cyanGlow  = exp(-sq((d.x + 0.52) * 1.7) - sq((h - 0.16) * 2.1));
    float whiteGlow = exp(-sq((d.x - 0.50) * 1.7) - sq((h - 0.18) * 2.1));
    col += vec3(0.010, 0.072, 0.105) * cyanGlow;
    col += vec3(0.044, 0.056, 0.082) * whiteGlow;
  } else if (uScene < 8.5) {
    // 8: 毛毡小舞台 — 深邃暖炭灰羊毛微缩棚穹顶（与 feltBowl 穹顶平滑无缝衔接）
    isDark = 1.0;
    col = mix(vec3(0.020, 0.018, 0.025), vec3(0.012, 0.011, 0.016), smoothstep(-0.05, 0.68, h));
    float warmHaze = exp(-sq(d.x * 1.65) - sq((h - 0.14) * 2.1));
    col += vec3(0.036, 0.024, 0.014) * warmHaze;
  } else {
    // 9: 国技馆麂皮台 — 深邃午夜靛蓝丝绒穹顶（与 suedeBowl 无缝衔接）
    isDark = 1.0;
    col = mix(vec3(0.017, 0.022, 0.040), vec3(0.008, 0.011, 0.024), smoothstep(-0.05, 0.68, h));
    float redGlow  = exp(-sq((d.x + 0.54) * 1.8) - sq((h - 0.14) * 2.2));
    float blueGlow = exp(-sq((d.x - 0.54) * 1.8) - sq((h - 0.14) * 2.2));
    col += vec3(0.030, 0.008, 0.012) * redGlow;
    col += vec3(0.008, 0.020, 0.048) * blueGlow;
  }

  col = uSmoothStage > 0.5
    ? stylizeStage(col, pUv, isDark > 0.5 ? 0.0 : 0.20, 0.0, isDark)
    : stylizeEnv(col, pUv, isDark > 0.5 ? 0.0 : 0.25, 0.0, isDark);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/* ---------- 3. 舞者近景周边道具着色器（练舞室镜壁/把杆、天台矮栏、舞台聚光锥） ---------- */
const ARCH_VS = /* glsl */`
varying vec3 vN;
varying vec2 vUv;
void main() {
  vUv = uv;
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ARCH_FS = /* glsl */`
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uLight;
uniform float uArt;
uniform float uKind;   // 0=近景实体构件, 1=练舞室窗光墙裙, 2=练舞室柔和镜壁, 3=舞台柔和体积聚光锥
uniform float uDark;
varying vec3 vN;
varying vec2 vUv;
${ENV_NOISE_GLSL}
${STYLIZE_ENV_GLSL}

void main() {
  if (uKind > 4.5) {
    // 5: 祖安做旧涂鸦水泥矮墙（裂纹水渍 + 磨损青绿/锈红野火帮斜向喷漆笔触）
    vec3 n = normalize(vN);
    float lit = smoothstep(-0.15, 0.35, dot(n, normalize(uLight)));
    vec3 col = mix(uColB, uColA, lit);
    float grime = efbm2(vUv * vec2(14.0, 3.5));
    float drip = efbm2(vec2(vUv.x * 26.0, vUv.y * 2.2));
    col *= (0.78 + 0.36 * grime) * (0.88 + 0.20 * drip);
    // 矮墙中段手喷磨损斜向涂鸦
    float centerBand = smoothstep(0.32, 0.42, vUv.x) * (1.0 - smoothstep(0.58, 0.68, vUv.x));
    float slash1 = 1.0 - smoothstep(0.018, 0.048, abs((vUv.x - 0.50) * 3.8 + (vUv.y - 0.52) * 0.55));
    float slash2 = 1.0 - smoothstep(0.018, 0.048, abs((vUv.x - 0.50) * 3.8 - (vUv.y - 0.52) * 0.55));
    float slash3 = 1.0 - smoothstep(0.022, 0.055, abs((vUv.x - 0.41) * 5.2 - (vUv.y - 0.48) * 0.72));
    float spray = smoothstep(0.32, 0.74, efbm2(vUv * vec2(28.0, 10.0) + vec2(3.1, 7.2)));
    col = mix(col, vec3(0.16, 0.78, 0.68), max(slash1, slash2) * centerBand * spray * 0.72);
    col = mix(col, vec3(0.76, 0.24, 0.16), slash3 * centerBand * spray * 0.68);
    col *= mix(0.68, 1.0, smoothstep(0.0, 0.25, vUv.y));
    col = stylizeEnv(col, vUv * vec2(12.0, 2.4), 0.14, 0.0, uDark);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
    return;
  }
  if (uKind > 3.5) {
    // 4: 祖安蒸汽朋克笼式工业玻璃灯芯（带微光衰减与手绘笔触颗粒）
    float grit = efbm2(vUv * vec2(5.0, 10.0));
    float core = smoothstep(0.0, 0.55, 1.0 - abs(vUv.y - 0.5) * 2.0);
    vec3 em = mix(uColB, uColA, clamp((0.55 + 0.45 * core) * (0.84 + 0.24 * grit), 0.0, 1.0));
    gl_FragColor = vec4(em, 1.0);
    #include <colorspace_fragment>
    return;
  }
  if (uKind > 2.5) {
    // 3: 舞台柔和体积聚光锥（无硬边缘）
    float edge = pow(max(0.0, abs(dot(normalize(vN), vec3(0.0, 0.0, 1.0)))), 1.65);
    float vert = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
    float beam = edge * vert * 0.16;
    if (beam < 0.004) discard;
    gl_FragColor = vec4(uColA, beam);
    #include <colorspace_fragment>
    return;
  }
  vec3 n = normalize(vN);
  float nl = dot(n, normalize(uLight));
  float lit = smoothstep(-0.15, 0.35, nl);
  vec3 col = mix(uColB, uColA, lit);
  if (uKind > 0.5 && uKind < 1.5) {
    // 1: 练舞室后墙 — 暖灰泥 + 斜射窗格日光
    float plaster = efbm2(vUv * vec2(7.0, 3.0));
    col *= (0.96 + 0.07 * plaster);
    vec2 wp = vec2(vUv.x - vUv.y * 0.28, vUv.y);
    float winBand = smoothstep(0.20, 0.24, wp.x) * (1.0 - smoothstep(0.76, 0.80, wp.x))
                  * smoothstep(0.14, 0.20, wp.y) * (1.0 - smoothstep(0.84, 0.88, wp.y));
    float barX = smoothstep(0.025, 0.045, abs(fract((wp.x - 0.22) * 3.4) - 0.5));
    float barY = smoothstep(0.03, 0.055, abs(fract((wp.y - 0.16) * 2.2) - 0.5));
    col = mix(col, col * vec3(1.10, 1.07, 1.00) + vec3(0.042, 0.036, 0.02), winBand * barX * barY * 0.84);
    col *= mix(0.84, 1.0, smoothstep(0.0, 0.18, vUv.y));
  } else if (uKind > 1.5 && uKind < 2.5) {
    // 2: 练舞室柔光镜面玻璃
    col = mix(uColB, uColA, vUv.y * 0.72 + 0.18);
    float diag = vUv.x * 1.35 + vUv.y * 0.65;
    float sheen = smoothstep(0.68, 0.74, diag) * (1.0 - smoothstep(0.84, 0.90, diag))
                + smoothstep(0.96, 1.00, diag) * (1.0 - smoothstep(1.04, 1.08, diag)) * 0.65;
    col = mix(col, vec3(0.99, 0.98, 0.95), sheen * 0.42);
    col *= mix(0.88, 1.0, smoothstep(0.0, 0.14, vUv.y));
  }
  col = stylizeEnv(col, vUv * 4.0, 0.14, 0.0, uDark);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export function createPhotoSceneEngine({ renderer, scene }) {
  const artU = { value: 0 };
  const sceneU = { value: 0 };
  const lightU = { value: new THREE.Vector3(-0.45, 0.75, 0.55) };
  const hasShadowU = { value: 0 };
  const backWallU = { value: 1 };
  const smoothStageU = { value: 0 };
  const shadowVP = new THREE.Matrix4();
  const shadowVPInv = new THREE.Matrix4();
  const shadowHalfU = { value: 2.0 };
  const tShadowU = { value: null };
  const tShadowDU = { value: null };
  const shadowColU = { value: new THREE.Vector3(0.22, 0.20, 0.22) };
  const shadowStrU = { value: 0.45 };
  const contactStrU = { value: 0.60 };
  const keyColU = { value: new THREE.Vector3(1, 1, 1) };
  const ambTintU = { value: new THREE.Vector3(1, 1, 1) };
  const bounceColU = { value: new THREE.Vector3(0, 0, 0) };
  const rimColU = { value: new THREE.Vector3(0, 0, 0) };
  const resU = { value: new THREE.Vector2(1024, 1024) };

  const mkRT = size => {
    const rt = new THREE.WebGLRenderTarget(size, size, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
    rt.depthTexture = new THREE.DepthTexture(size, size);
    rt.depthTexture.type = THREE.UnsignedIntType;
    rt.depthTexture.minFilter = THREE.NearestFilter;
    rt.depthTexture.magFilter = THREE.NearestFilter;
    return rt;
  };
  let photoRT = null, liveRT = null;
  const getRT = hi => (hi ? (photoRT ||= mkRT(1024)) : (liveRT ||= mkRT(512)));

  const stageGroup = new THREE.Group();
  stageGroup.name = '__photoStage';
  stageGroup.visible = false;
  stageGroup.userData.__photoScene = true;

  const noPick = o => { o.raycast = () => {}; return o; };

  // 1) 3D 纯净天穹
  const envMats = [];
  let envArtKey = '0';
  const registerMat = m => {
    if (!m) return m;
    m.defines = { ...(m.defines || {}), ART_STYLE: envArtKey };
    m.needsUpdate = true;
    envMats.push(m);
    return m;
  };
  const setEnvArt = idx => {
    const n = Number(idx) || 0;
    const key = String(n);
    artU.value = n;
    if (key === envArtKey) return;
    envArtKey = key;
    for (const m of envMats) {
      m.defines = { ...(m.defines || {}), ART_STYLE: key };
      m.needsUpdate = true;
    }
  };
  const sharedUniforms = {
    uScene: sceneU,
    uArt: artU,
    uArtStyle: artU,
    uHasShadow: hasShadowU,
    tShadow: tShadowU,
    tShadowD: tShadowDU,
    uShadowVP: { value: shadowVP },
    uShadowVPInv: { value: shadowVPInv },
    uShadowMap: tShadowU,
    uShadowDepth: tShadowDU,
    uShadowMat: { value: shadowVP },
    uShadowInvMat: { value: shadowVPInv },
    uShadowHalf: shadowHalfU,
    uLight: lightU,
    uLightDir: lightU,
    uShadowCol: shadowColU,
    uShadowStr: shadowStrU,
    uContactStr: contactStrU,
    uKeyCol: keyColU,
    uAmbTint: ambTintU,
    uBounceCol: bounceColU,
    uRimCol: rimColU,
    uRes: resU,
  };
  const skyMat = new THREE.ShaderMaterial({
    name: 'photo-sky',
    defines: { ART_STYLE: '0' },
    uniforms: { uScene: sceneU, uArt: artU, uSmoothStage: smoothStageU },
    vertexShader: SKY_VS,
    fragmentShader: SKY_FS,
    side: THREE.BackSide,
    depthWrite: false,
  });
  envMats.push(skyMat);
  const skyDome = noPick(new THREE.Mesh(new THREE.SphereGeometry(22, 32, 20), skyMat));
  skyDome.renderOrder = -20;
  skyDome.frustumCulled = false;
  stageGroup.add(skyDome);

  // 2) 3D 舞者周边地面（默认 y = -0.0012，街舞决战台/霓虹涂鸦台自动隐藏由弧面舞台碗接管）
  const fallbackTex = new THREE.DataTexture(new Uint8Array([36, 38, 44, 255]), 1, 1);
  fallbackTex.needsUpdate = true;
  const cypherFloorU = { value: fallbackTex };
  const hasCypherFloorU = { value: 0 };
  let cypherFloorTex = null;
  const floorMat = new THREE.ShaderMaterial({
    name: 'photo-floor',
    defines: { ART_STYLE: '0' },
    uniforms: {
      uScene: sceneU,
      uArt: artU,
      uHasShadow: hasShadowU,
      uBackWall: backWallU,
      uSmoothStage: smoothStageU,
      tCypherFloor: cypherFloorU,
      uHasCypherFloor: hasCypherFloorU,
      tShadow: tShadowU,
      tShadowD: tShadowDU,
      uShadowVP: { value: shadowVP },
      uShadowVPInv: { value: shadowVPInv },
      uShadowCol: shadowColU,
      uShadowStr: shadowStrU,
      uContactStr: contactStrU,
    },
    vertexShader: FLOOR_VS,
    fragmentShader: FLOOR_FS,
    side: THREE.FrontSide,
  });
  envMats.push(floorMat);
  const floorMesh = noPick(new THREE.Mesh(new THREE.PlaneGeometry(32, 32), floorMat));
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -0.0012;
  floorMesh.renderOrder = -10;
  stageGroup.add(floorMesh);

  const mkArchMat = (colA, colB, { kind = 0, dark = 0, transparent = false, side = THREE.FrontSide, depthWrite = true, additive = false } = {}) => {
    const m = new THREE.ShaderMaterial({
      name: 'photo-arch',
      defines: { ART_STYLE: '0' },
      uniforms: {
        uColA: { value: new THREE.Color(colA) },
        uColB: { value: new THREE.Color(colB) },
        uLight: lightU,
        uArt: artU,
        uKind: { value: kind },
        uDark: { value: dark },
      },
      vertexShader: ARCH_VS,
      fragmentShader: ARCH_FS,
      transparent,
      side,
      depthWrite,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    envMats.push(m);
    return m;
  };

  const groups = {};
  const backWalls = {};
  const addPropGroup = id => (groups[id] = new THREE.Group());
  // A hidden group would still update all of its matrices on every scene pass.
  let activeProps = null;
  function showProps(next) {
    if (activeProps === next) return;
    if (activeProps) stageGroup.remove(activeProps);
    if (next) stageGroup.add(next);
    activeProps = next;
  }

  // A. 阳光练舞室（舞者身后 3.0m 处的近景落地镜壁 + 木质踢脚线 + 练舞把杆；无远景杂物）
  {
    const g = addPropGroup('dancehall');
    const wall = noPick(new THREE.Mesh(new THREE.PlaneGeometry(16, 4.8), mkArchMat('#f5efe6', '#dfd6c8', { kind: 1 })));
    wall.position.set(0, 2.4, -3.05);
    g.add(wall);
    const baseBoard = noPick(new THREE.Mesh(new THREE.BoxGeometry(16, 0.13, 0.04), mkArchMat('#d2b08a', '#b38e68')));
    baseBoard.position.set(0, 0.065, -3.02);
    g.add(baseBoard);
    const mirror = noPick(new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.45), mkArchMat('#e6eef3', '#cdd8e0', { kind: 2 })));
    mirror.position.set(0, 1.38, -3.01);
    g.add(mirror);
    const frameM = mkArchMat('#857c74', '#6a625c');
    for (const [w, h, x, y] of [
      [5.32, 0.05, 0, 2.62], [5.32, 0.05, 0, 0.15],
      [0.05, 2.52, -2.63, 1.39], [0.05, 2.52, 2.63, 1.39],
      [0.026, 2.46, -0.88, 1.39], [0.026, 2.46, 0.88, 1.39],
    ]) {
      const bar = noPick(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), frameM));
      bar.position.set(x, y, -3.00);
      g.add(bar);
    }
    const barre = noPick(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 5.2, 12), mkArchMat('#d6b692', '#b79573')));
    barre.rotation.z = Math.PI / 2;
    barre.position.set(0, 0.94, -2.86);
    g.add(barre);
    for (const bx of [-2.0, 0, 2.0]) {
      const br = noPick(new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.15), frameM));
      br.position.set(bx, 0.94, -2.94);
      g.add(br);
    }
    backWalls.dancehall = { group: g, zLimit: -2.65 };
  }

  // B. 日落天台（专注舞者脚下水泥天台 + 低矮女儿墙与极简栏杆，去掉所有远景高楼，彻底凸显纯粹晚霞）
  {
    const g = addPropGroup('rooftop');
    const wallM = mkArchMat('#ba9d95', '#82707a');
    const capM = mkArchMat('#d3b2a6', '#988186');
    const railM = mkArchMat('#6e6376', '#50475a');
    const parapet = noPick(new THREE.Mesh(new THREE.BoxGeometry(16, 0.56, 0.22), wallM));
    parapet.position.set(0, 0.28, -2.95);
    g.add(parapet);
    const coping = noPick(new THREE.Mesh(new THREE.BoxGeometry(16.1, 0.055, 0.28), capM));
    coping.position.set(0, 0.59, -2.95);
    g.add(coping);
    for (const ry of [0.82, 1.02]) {
      const rail = noPick(new THREE.Mesh(new THREE.BoxGeometry(16, 0.024, 0.028), railM));
      rail.position.set(0, ry, -2.95);
      g.add(rail);
    }
    for (let x = -7.2; x <= 7.21; x += 1.8) {
      const post = noPick(new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.42, 0.030), railM));
      post.position.set(x, 0.81, -2.95);
      g.add(post);
    }
    backWalls.rooftop = { group: g, zLimit: -2.55 };
  }

  // C. 街头球场（纯净聚焦舞者脚下的涂装街头球场地面 + 晴空，无远景篮板与杂乱围栏）
  addPropGroup('court');

  // D. 聚光舞台（专注舞者脚下的 Cypher 双环光池 + 顶部柔和体积聚光锥，无后方生硬立柱）
  {
    const g = addPropGroup('stage');
    const cone = noPick(new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 2.05, 4.5, 32, 1, true),
      mkArchMat('#ffe4c4', '#ffe4c4', { kind: 3, dark: 1, transparent: true, depthWrite: false, side: THREE.DoubleSide, additive: true }),
    ));
    cone.position.set(0.22, 2.25, 0.52);
    cone.rotation.z = -0.07;
    cone.rotation.x = -0.17;
    cone.renderOrder = 6;
    g.add(cone);
  }

  // E. 祖安底城（专注舞者身后 2.95m 处的涂鸦水泥铁桥矮墙 + 铆接钢架 + 笼式海克斯/暖琥珀工业灯柱与双色迷雾光束）
  if (PHOTO_SCENE_MAP.zaun) {
    const g = addPropGroup('zaun');
    const concM = mkArchMat('#2c3a40', '#121b20', { kind: 5, dark: 1 });
    const ironM = mkArchMat('#463c37', '#1e1a1a', { dark: 1 });
    const bronzeM = mkArchMat('#635041', '#2c231e', { dark: 1 });
    const tealLampM = mkArchMat('#48f2d8', '#15746b', { kind: 4, dark: 1 });
    const amberLampM = mkArchMat('#f49e4c', '#823f18', { kind: 4, dark: 1 });

    const parapet = noPick(new THREE.Mesh(new THREE.BoxGeometry(16, 0.64, 0.24), concM));
    parapet.position.set(0, 0.32, -2.95);
    g.add(parapet);
    const coping = noPick(new THREE.Mesh(new THREE.BoxGeometry(16.1, 0.07, 0.30), ironM));
    coping.position.set(0, 0.66, -2.95);
    g.add(coping);
    for (const ry of [0.96, 1.24]) {
      const rail = noPick(new THREE.Mesh(new THREE.BoxGeometry(16, 0.040, 0.044), ironM));
      rail.position.set(0, ry, -2.95);
      g.add(rail);
    }
    for (const px of [-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4]) {
      const hPost = Math.abs(px) === 1.8 ? 1.82 : 1.36;
      const post = noPick(new THREE.Mesh(new THREE.BoxGeometry(0.095, hPost, 0.095), ironM));
      post.position.set(px, hPost * 0.5, -2.95);
      g.add(post);
    }
    for (const bx of [-2.7, -0.9, 0.9, 2.7]) {
      const strut = noPick(new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.028, 0.028), ironM));
      strut.position.set(bx, 0.96, -2.94);
      strut.rotation.z = bx < 0 ? 0.34 : -0.34;
      g.add(strut);
    }
    // 左右对称的祖安笼式蒸汽工业灯（金属顶盖+底座+铁箍，替换生硬 LED 竖条）
    for (const [lx, lampM] of [[1.80, tealLampM], [-1.80, amberLampM]]) {
      const bulb = noPick(new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.38, 12), lampM));
      bulb.position.set(lx, 2.02, -2.95);
      g.add(bulb);
      const capTop = noPick(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.135, 0.11, 10), bronzeM));
      capTop.position.set(lx, 2.25, -2.95);
      g.add(capTop);
      const capBot = noPick(new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.085, 0.08, 10), bronzeM));
      capBot.position.set(lx, 1.80, -2.95);
      g.add(capBot);
      for (const cy of [1.91, 2.02, 2.13]) {
        const ring = noPick(new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.018, 12), ironM));
        ring.position.set(lx, cy, -2.95);
        g.add(ring);
      }
    }

    const tealCone = noPick(new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 2.15, 4.4, 28, 1, true),
      mkArchMat('#46f0d6', '#46f0d6', { kind: 3, dark: 1, transparent: true, depthWrite: false, side: THREE.DoubleSide, additive: true }),
    ));
    tealCone.position.set(1.35, 2.15, -0.55);
    tealCone.rotation.z = 0.28;
    tealCone.rotation.x = 0.10;
    tealCone.renderOrder = 6;
    g.add(tealCone);

    const amberCone = noPick(new THREE.Mesh(
      new THREE.CylinderGeometry(0.50, 2.05, 4.4, 28, 1, true),
      mkArchMat('#f2a55e', '#f2a55e', { kind: 3, dark: 1, transparent: true, depthWrite: false, side: THREE.DoubleSide, additive: true }),
    ));
    amberCone.position.set(-1.25, 2.15, 0.45);
    amberCone.rotation.z = -0.26;
    amberCone.rotation.x = -0.14;
    amberCone.renderOrder = 6;
    g.add(amberCone);

    backWalls.zaun = { group: g, zLimit: -2.55 };
  }

  // F. 360° 旗舰级展台场景（无影摄影棚 / 雕塑展台 / 美术馆光厅）
  const displayStages = createDisplayStages({ THREE, sharedUniforms, glsl: PHOTO_STAGE_GLSL, registerMat });
  for (const [id, grp] of Object.entries(displayStages || {})) {
    if (!grp) continue;
    grp.traverse(o => { if (o.isMesh) noPick(o); });
    groups[id] = grp;
  }

  const paperCache = new Map();
  function getPaperPattern(artStyle, dark) {
    const key = `${artStyle}:${dark ? 1 : 0}`;
    if (paperCache.has(key)) return paperCache.get(key);
    const sz = 192, c = document.createElement('canvas'); c.width = sz; c.height = sz;
    const g = c.getContext('2d'), img = g.createImageData(sz, sz), d = img.data;
    const hash = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
    const vn = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = hash(ix, iy), b = hash(ix + 1, iy), c1 = hash(ix, iy + 1), d1 = hash(ix + 1, iy + 1);
      return (a + (b - a) * ux) + ((c1 + (d1 - c1) * ux) - (a + (b - a) * ux)) * uy;
    };
    for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
      const i = (y * sz + x) * 4;
      let r = 248, gr = 246, bl = 242, a = 0;
      if (artStyle === 'indie') {
        const n1 = vn(x * 0.25, y * 0.25) * 0.55 + hash(x, y) * 0.45;
        const v = 250 + (n1 - 0.5) * 10;
        r = v + 1; gr = v; bl = v - 2; a = dark ? 10 : 22;
      } else if (artStyle === 'pen') {
        const n1 = vn(x * 0.22, y * 0.22) * 0.55 + hash(x, y) * 0.45;
        const v = 252 + (n1 - 0.5) * 8;
        r = v; gr = v; bl = v - 1; a = dark ? 10 : 18;
      } else if (artStyle === 'sketch') {
        const n1 = vn(x * 0.32, y * 0.32) * 0.50 + hash(x, y) * 0.50;
        const v = 242 + (n1 - 0.5) * 24;
        r = v + 1; gr = v; bl = v - 2; a = dark ? 18 : 44;
      } else if (artStyle === 'watercolor') {
        const n1 = vn(x * 0.14, y * 0.14) * 0.58 + vn(x * 0.36, y * 0.36) * 0.42;
        const v = 244 + (n1 - 0.5) * 20;
        r = v + 2; gr = v; bl = v - 3; a = dark ? 18 : 48;
      } else if (artStyle === 'oil-classic') {
        const v = 243 + (vn(x*.16,y*.72)+vn(x*.63,y*.18)-1)*13;
        r = v + 2; gr = v; bl = v - 3; a = dark ? 10 : 20;
      } else if (artStyle === 'oil') {
        const jx = (vn(x * 0.08, y * 0.08) - 0.5) * 1.8;
        const jy = (vn(x * 0.08 + 13, y * 0.08 + 7) - 0.5) * 1.8;
        const wx = 0.5 + 0.5 * Math.sin((x + jx) * 1.05);
        const wy = 0.5 + 0.5 * Math.sin((y + jy) * 1.05);
        const wv = (wx + wy) * 0.28 + (wx * wy) * 0.44;
        const v = 242 + (wv - 0.5) * 16 + (hash(x, y) - 0.5) * 6;
        r = v + 2; gr = v; bl = v - 3; a = dark ? 20 : 42;
      } else if (artStyle === 'gouache') {
        const n1 = vn(x * 0.24, y * 0.24) * 0.55 + hash(x, y) * 0.45;
        const v = 246 + (n1 - 0.5) * 18;
        r = v + 1; gr = v; bl = v - 2; a = dark ? 16 : 36;
      } else if (artStyle === 'arcane') {
        const n1 = vn(x * 0.26, y * 0.26) * 0.54 + hash(x, y) * 0.46;
        const v = 244 + (n1 - 0.5) * 20;
        r = v + 1; gr = v; bl = v - 1; a = dark ? 18 : 30;
      }
      d[i] = Math.max(200, Math.min(255, r));
      d[i + 1] = Math.max(200, Math.min(255, gr));
      d[i + 2] = Math.max(200, Math.min(255, bl));
      d[i + 3] = a;
    }
    g.putImageData(img, 0, 0);
    paperCache.set(key, c);
    return c;
  }

  // 共用工具：将世界主光同步到相机视空间并驱动人物材质
  const _wLight = new THREE.Vector3(), _vLight = new THREE.Vector3(), _vUp = new THREE.Vector3();
  const _rotInv = new THREE.Matrix3(), _yAxis = new THREE.Vector3(0, 1, 0);
  const _sCam = new THREE.OrthographicCamera(-2.5, 2.5, 2.5, -2.5, 0.2, 18.0);
  const _prevCC = new THREE.Color(), _sLight = new THREE.Vector3();

  function syncLighting(cfg, yaw, cam, toonCtrl) {
    _wLight.set(...cfg.lightLocal).normalize().applyAxisAngle(_yAxis, yaw);
    _rotInv.setFromMatrix4(cam.matrixWorldInverse);
    _vLight.copy(_wLight).applyMatrix3(_rotInv).normalize();
    _vUp.set(0, 1, 0).applyMatrix3(_rotInv).normalize();
    lightU.value.copy(_vLight);
    if (cfg.keyCol) keyColU.value.set(...cfg.keyCol);
    if (cfg.ambTint) ambTintU.value.set(...cfg.ambTint);
    if (cfg.bounceCol) bounceColU.value.set(...cfg.bounceCol);
    if (cfg.rimCol) rimColU.value.set(...cfg.rimCol);
    renderer.getDrawingBufferSize(resU.value);
    toonCtrl?.setSceneLighting?.({
      light: _vLight,
      upDir: _vUp,
      keyCol: cfg.keyCol,
      ambTint: cfg.ambTint,
      bounceCol: cfg.bounceCol,
      rimCol: cfg.rimCol,
      rimDir: cfg.rimDir,
      paperBg: false,
    });
    return _wLight;
  }

  function renderShadowMap({ worldLight, center, radius, hiRes, toonCtrl, hideAux }) {
    const rt = getRT(hiRes);
    const halfS = Math.max(1.55, Math.min(2.8, radius * 1.35));
    shadowHalfU.value = halfS;
    _sCam.left = -halfS; _sCam.right = halfS; _sCam.top = halfS; _sCam.bottom = -halfS;
    _sCam.updateProjectionMatrix();
    const sLight = _sLight.copy(worldLight);
    if (sLight.y < 0.34) { sLight.y = 0.34; sLight.normalize(); }
    const focusY = Math.max(0.35, center.y * 0.7);
    _sCam.position.set(center.x + sLight.x * 7.5, focusY + sLight.y * 7.5, center.z + sLight.z * 7.5);
    _sCam.lookAt(center.x, focusY, center.z);
    _sCam.updateMatrixWorld(true);
    shadowVP.multiplyMatrices(_sCam.projectionMatrix, _sCam.matrixWorldInverse);
    shadowVPInv.copy(shadowVP).invert();

    const prevBg = scene.background;
    const prevTgt = renderer.getRenderTarget();
    renderer.getClearColor(_prevCC);
    const prevCA = renderer.getClearAlpha();
    const prevAutoClear = renderer.autoClear;
    const prevVis = stageGroup.visible;
    const prevOL = toonCtrl?.outlineMode?.() === 'ss' ? window.__ssOutline?.enabled : null;
    const restoreAux = hideAux ? hideAux() : null;
    try {
      if (prevOL) toonCtrl?.setOutline?.(false);
      stageGroup.visible = false;
      scene.background = null;
      renderer.setClearColor(0, 0);
      renderer.setRenderTarget(rt);
      renderer.autoClear = false;
      renderer.clear();
      renderer.render(scene, _sCam);
    } finally {
      renderer.autoClear = prevAutoClear;
      renderer.setRenderTarget(prevTgt);
      renderer.setClearColor(_prevCC, prevCA);
      scene.background = prevBg;
      stageGroup.visible = prevVis;
      if (prevOL) toonCtrl?.setOutline?.(true);
      restoreAux?.();
    }

    tShadowU.value = rt.texture;
    tShadowDU.value = rt.depthTexture;
    hasShadowU.value = 1;
  }

  /* ---------- 实时编辑视口模式（零负担按需刷新阴影 + 360° 固定世界防挡墙） ---------- */
  let liveId = 'none';
  let liveShadowDirty = true;
  let liveLastShadowMs = -Infinity;
  let stageConfig = null;

  function configureStage(cfg) {
    if (stageConfig === cfg) return;
    stageConfig = cfg;
    sceneU.value = cfg.sceneIdx;
    smoothStageU.value = cfg.smoothStage ? 1 : 0;
    floorMesh.visible = !cfg.hideFloor;
    floorMesh.position.y = cfg.floorY ?? -0.0012;
    if (cfg.id === 'graffiti-cypher' && !cypherFloorTex) {
      cypherFloorTex = getCypherFloorTexture(THREE);
      cypherFloorU.value = cypherFloorTex;
      hasCypherFloorU.value = 1;
    }
    shadowColU.value.set(...cfg.shadowCol);
    shadowStrU.value = cfg.shadowStr;
    contactStrU.value = cfg.contactStr;
  }

  function setLiveScene(id, { toonCtrl } = {}) {
    const next = (id && PHOTO_SCENE_MAP[id] && PHOTO_SCENE_MAP[id].sceneIdx >= 0) ? id : 'none';
    liveId = next;
    markLiveShadowDirty(true);
    if (liveId === 'none') {
      stageGroup.visible = false;
      if (stageGroup.parent === scene) scene.remove(stageGroup);
      toonCtrl?.setSceneLighting?.(null);
      return liveId;
    }
    configureStage(PHOTO_SCENE_MAP[liveId]);
    if (stageGroup.parent !== scene) scene.add(stageGroup);
    stageGroup.visible = true;
    return liveId;
  }

  function markLiveShadowDirty(immediate = false) {
    liveShadowDirty = true;
    if (immediate) liveLastShadowMs = -Infinity;
  }

  /**
   * 每帧在主编辑渲染前调用（仅在 liveId !== 'none' 时有极轻计算）：
   * - 新版固定场景原点，人物包围盒只控制阴影取景
   * - 相机绕到近景背墙后方时自动隐藏背墙（360° 自由观察永不遮挡）
   * - 人物静止只转镜头时 0 次阴影重算；编辑拖动时节流 110ms 刷新 256×256 轻量阴影
   */
  function updateLive({ cam, artIdx, center, radius = 1.1, stageOrigin, toonCtrl, hideAux, supressed = false }) {
    if (liveId === 'none' || supressed) {
      if (stageGroup.visible) {
        stageGroup.visible = false;
        toonCtrl?.setSceneLighting?.(null);
      }
      return false;
    }
    const cfg = PHOTO_SCENE_MAP[liveId];
    if (!cfg) return false;
    // 画风仅作用于人物：3D 场景始终保持原生干净色彩与清晰投影（ART_STYLE == 0）
    setEnvArt(0);
    configureStage(cfg);

    if (stageGroup.parent !== scene) scene.add(stageGroup);
    stageGroup.visible = true;
    stageGroup.position.set(stageOrigin?.[0] ?? center.x, 0, stageOrigin?.[2] ?? center.z);
    stageGroup.rotation.set(0, 0, 0);

    // 相机绕到近景背墙后面时自动隐去背墙与地板截断，360° 永不挡镜头
    const relCamZ = cam.position.z - stageGroup.position.z;
    const bw = backWalls[liveId];
    const showWall = !bw || relCamZ > bw.zLimit;
    backWallU.value = showWall ? 1 : 0;
    showProps(showWall ? groups[liveId] : null);

    const wLight = syncLighting(cfg, 0, cam, toonCtrl);
    const now = performance.now();
    if (liveShadowDirty && (now - liveLastShadowMs >= 110)) {
      renderShadowMap({ worldLight: wLight, center, radius, hiRes: false, toonCtrl, hideAux });
      liveShadowDirty = false;
      liveLastShadowMs = now;
    }
    return true;
  }

  /* ---------- 高清棚拍模式（512×512 阴影 + 拍照构图 + 完好还原实时编辑态） ---------- */
  function begin({ sceneId, artIdx, cam, center, radius = 1.1, shadow = true, keepWorld = false, stageOrigin = null, toonCtrl, hideAux = null }) {
    const cfg = PHOTO_SCENE_MAP[sceneId];
    if (!cfg || cfg.sceneIdx < 0) return null;

    const prevLiveId = liveId;
    const prevStageVis = stageGroup.visible;
    const prevPos = stageGroup.position.clone();
    const prevRotY = stageGroup.rotation.y;
    const prevBW = backWallU.value;
    const prevHasShadow = hasShadowU.value;
    const prevArtIdx = artU.value;
    const prevProps = activeProps;
    const prevConfig = stageConfig;
    const prevVP = shadowVP.clone(), prevInv = shadowVPInv.clone();
    const prevHalf = shadowHalfU.value;
    const prevShadow = tShadowU.value, prevDepth = tShadowDU.value;

    // 画风仅作用于人物：棚拍 3D 场景保持原生干净质感，不被水彩/素描/海报底色染脏
    setEnvArt(0);
    configureStage(cfg);

    // 拍照时若选择「当前机位」且正处于该实时场景，保留编辑世界朝向；否则自动朝向相机呈现最佳构图
    let yaw = 0;
    const ox = Array.isArray(stageOrigin) ? (+stageOrigin[0] || 0) : center.x;
    const oz = Array.isArray(stageOrigin) ? (+stageOrigin[2] || 0) : center.z;
    if (!keepWorld) {
      const dx = cam.position.x - ox, dz = cam.position.z - oz;
      yaw = (dx * dx + dz * dz) > 1e-5 ? Math.atan2(dx, dz) : 0;
    }
    stageGroup.position.set(ox, 0, oz);
    stageGroup.rotation.set(0, yaw, 0);
    stageGroup.visible = true;

    // 相机若在当前机位且绕到了世界墙后方，同样自动隐去挡路墙体
    const bw = backWalls[sceneId];
    const relCamZ = keepWorld ? (cam.position.z - oz) : 10;
    const showWall = !bw || relCamZ > bw.zLimit;
    backWallU.value = showWall ? 1 : 0;
    showProps(showWall ? groups[sceneId] : null);
    try {
      const wLight = syncLighting(cfg, yaw, cam, toonCtrl);
      if (shadow) {
        renderShadowMap({ worldLight: wLight, center, radius, hiRes: true, toonCtrl, hideAux });
      } else {
        hasShadowU.value = 0;
      }
      if (stageGroup.parent !== scene) scene.add(stageGroup);
      return restore;
    } catch (error) {
      restore();
      throw error;
    }

    function restore() {
      setEnvArt(prevArtIdx);
      if (prevConfig) configureStage(prevConfig);
      showProps(prevProps);
      shadowVP.copy(prevVP);
      shadowVPInv.copy(prevInv);
      shadowHalfU.value = prevHalf;
      tShadowU.value = prevShadow;
      tShadowDU.value = prevDepth;
      stageGroup.position.copy(prevPos);
      stageGroup.rotation.set(0, prevRotY, 0);
      backWallU.value = prevBW;
      hasShadowU.value = prevHasShadow;
      if (prevLiveId === 'none') {
        stageGroup.visible = false;
        if (stageGroup.parent === scene) scene.remove(stageGroup);
        toonCtrl?.setSceneLighting?.(null);
      } else {
        stageGroup.visible = prevStageVis;
        markLiveShadowDirty(true);
      }
    }
  }

  function postFinish(g, w, renH, { sceneId, fx = 'none', focusUv = [0.5, 0.5], rollDeg = 0 } = {}) {
    const cfg = PHOTO_SCENE_MAP[sceneId];
    if (!cfg || cfg.sceneIdx < 0) return;
    const isDark = !!cfg.dark;
    const isCyber = sceneId === 'battle-stage' || sceneId === 'neon-block' || sceneId === 'stage';
    const mode = (fx === 'cinema' || fx === 'poster' || fx === 'neon') ? fx : 'none';

    if (mode !== 'none' && w >= 64 && renH >= 64) {
      const fxX = Math.max(0.15, Math.min(0.85, focusUv?.[0] ?? 0.5)) * w;
      const fxY = Math.max(0.15, Math.min(0.85, 1 - (focusUv?.[1] ?? 0.5))) * renH;
      const diag = Math.hypot(w, renH);
      const minD = Math.min(w, renH);
      const rollRad = -(Number(rollDeg) || 0) * Math.PI / 180;

      // 1) 三阶高饱和 HDR 高光泛光（Bloom）+ 峰值变形宽银幕拉丝炫光（Anamorphic Flare）
      try {
        const bw = Math.max(64, Math.min(480, Math.round(w * 0.25)));
        const bh = Math.max(48, Math.min(480, Math.round(renH * 0.25)));
        const bright = document.createElement('canvas');
        bright.width = bw; bright.height = bh;
        const bg = bright.getContext('2d', { willReadFrequently: true });
        bg.drawImage(g.canvas, 0, 0, w, renH, 0, 0, bw, bh);
        const img = bg.getImageData(0, 0, bw, bh);
        const d = img.data;
        const peakCanvas = document.createElement('canvas');
        peakCanvas.width = bw; peakCanvas.height = bh;
        const pg = peakCanvas.getContext('2d');
        const pImg = pg.createImageData(bw, bh);
        const pd = pImg.data;
        const thr = isDark ? (mode === 'neon' ? 96 : 108) : 182;
        const invSpan = 1 / Math.max(1, 255 - thr);
        const boost = mode === 'neon' ? 1.85 : (mode === 'poster' ? 1.58 : 1.48);
        const pThr = isDark ? 164 : 214;
        const pInv = 1 / Math.max(1, 255 - pThr);
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], gr = d[i + 1], b = d[i + 2];
          const peak = Math.max(r, gr, b);
          const minC = Math.min(r, gr, b);
          const sat = (peak - minC) / Math.max(1, peak);
          const lum = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
          const m = Math.max(lum, peak * 0.90);
          // 色度加权泛光门控：彩色射灯/霓虹灯带饱满发光，而主角白衣、白球鞋与面部高光克制不发雾、不冲毁赛璐珞描边！
          const satRamp = Math.min(1, Math.max(0, (sat - 0.16) / 0.36));
          const chromaGate = isDark ? (0.14 + 0.86 * satRamp) : (0.24 + 0.76 * satRamp);
          if (m <= thr) {
            d[i] = d[i + 1] = d[i + 2] = 0;
          } else {
            const k = Math.pow((m - thr) * invSpan, 1.38) * boost * chromaGate;
            const sr = Math.max(0, r + (r - lum) * 0.42);
            const sg = Math.max(0, gr + (gr - lum) * 0.42);
            const sb = Math.max(0, b + (b - lum) * 0.42);
            d[i] = Math.min(255, Math.round(sr * k));
            d[i + 1] = Math.min(255, Math.round(sg * k));
            d[i + 2] = Math.min(255, Math.round(sb * k));
          }
          if (m > pThr && (sat > 0.22 || m > 246)) {
            const flareGate = sat > 0.22 ? (0.35 + 0.65 * satRamp) : 0.25;
            const pk = Math.pow((m - pThr) * pInv, 1.30) * 1.85 * flareGate;
            // 变形镜头镀膜偏色：暗舞台冷青拉丝，暖舞台琥珀拉丝
            const tr = isCyber ? 0.76 : 1.08;
            const tg = isCyber ? 0.98 : 0.96;
            const tb = isCyber ? 1.18 : 0.80;
            pd[i] = Math.min(255, Math.round(r * pk * tr));
            pd[i + 1] = Math.min(255, Math.round(gr * pk * tg));
            pd[i + 2] = Math.min(255, Math.round(b * pk * tb));
            pd[i + 3] = 255;
          }
        }
        bg.putImageData(img, 0, 0);
        pg.putImageData(pImg, 0, 0);

        const blurPass = (src, tw, th, px) => {
          const c2 = document.createElement('canvas'); c2.width = tw; c2.height = th;
          const x2 = c2.getContext('2d');
          x2.filter = `blur(${Math.max(1, px).toFixed(1)}px)`;
          x2.drawImage(src, 0, 0, tw, th);
          x2.filter = 'none';
          return c2;
        };
        const tight = blurPass(bright, bw, bh, Math.max(2, bw * 0.016));
        const mid = blurPass(tight, Math.max(48, Math.round(bw * 0.55)), Math.max(36, Math.round(bh * 0.55)), Math.max(3, bw * 0.032));
        const wide = blurPass(mid, Math.max(32, Math.round(bw * 0.32)), Math.max(24, Math.round(bh * 0.32)), Math.max(4, bw * 0.052));

        g.save();
        g.globalCompositeOperation = 'screen';
        g.globalAlpha = isDark ? (mode === 'neon' ? 0.78 : mode === 'poster' ? 0.66 : 0.62) : 0.40;
        g.drawImage(tight, 0, 0, w, renH);
        g.globalAlpha = isDark ? (mode === 'neon' ? 0.58 : mode === 'poster' ? 0.46 : 0.44) : 0.28;
        g.drawImage(mid, 0, 0, w, renH);
        g.globalAlpha = isDark ? (mode === 'neon' ? 0.42 : 0.30) : 0.18;
        g.drawImage(wide, 0, 0, w, renH);

        // 变形宽银幕横拉炫光（仅针对最亮灯珠/高光点拉出精致横向镜头丝带，随荷式斜拍同步旋转）
        const sw = Math.max(64, Math.round(bw * 0.75));
        const sh = Math.max(10, Math.round(bh * 0.10));
        const streak = blurPass(peakCanvas, sw, sh, Math.max(3, sw * 0.055));
        g.save();
        g.translate(w * 0.5, renH * 0.5);
        g.rotate(rollRad * 0.85);
        g.globalAlpha = isDark ? (mode === 'neon' ? 0.52 : 0.38) : 0.22;
        g.drawImage(streak, -w * 0.68, -renH * 0.52, w * 1.36, renH * 1.04);
        g.restore();

        bright.width = bright.height = 1;
        peakCanvas.width = peakCanvas.height = 1;
        tight.width = tight.height = 1;
        mid.width = mid.height = 1;
        wide.width = wide.height = 1;
        streak.width = streak.height = 1;
        g.restore();
      } catch {}

      // 2) 柔化高斯羽化体积光束（完全无生硬折线边，保持深邃暗部立体层次）
      if (mode === 'poster' || mode === 'neon') {
        try {
          const rw = Math.max(96, Math.min(320, Math.round(w * 0.18)));
          const rh = Math.max(64, Math.min(320, Math.round(renH * 0.18)));
          const rayCv = document.createElement('canvas');
          rayCv.width = rw; rayCv.height = rh;
          const rg = rayCv.getContext('2d');
          const beams = isCyber
            ? [
                { x0: rw * 0.16, y0: -rh * 0.12, x1: rw * 0.44, y1: rh * 0.92, spread: rw * 0.20, col: mode === 'neon' ? 'rgba(48,226,255,0.28)' : 'rgba(84,205,255,0.20)' },
                { x0: rw * 0.86, y0: -rh * 0.10, x1: rw * 0.54, y1: rh * 0.94, spread: rw * 0.22, col: mode === 'neon' ? 'rgba(255,62,165,0.26)' : 'rgba(255,108,168,0.18)' },
              ]
            : [
                { x0: rw * 0.18, y0: -rh * 0.12, x1: rw * 0.56, y1: rh * 0.96, spread: rw * 0.24, col: 'rgba(255,228,168,0.20)' },
                { x0: rw * 0.78, y0: -rh * 0.10, x1: rw * 0.52, y1: rh * 0.94, spread: rw * 0.18, col: 'rgba(255,204,136,0.14)' },
              ];
          rg.filter = `blur(${Math.max(8, Math.round(Math.min(rw, rh) * 0.085))}px)`;
          for (const b of beams) {
            const grad = rg.createLinearGradient(b.x0, b.y0, b.x1, b.y1);
            grad.addColorStop(0, b.col);
            grad.addColorStop(0.50, b.col.replace(/[\d.]+\)$/, '0.07)'));
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            rg.fillStyle = grad;
            rg.beginPath();
            rg.moveTo(b.x0 - b.spread * 0.16, b.y0);
            rg.lineTo(b.x0 + b.spread * 0.16, b.y0);
            rg.lineTo(b.x1 + b.spread * 1.05, b.y1);
            rg.lineTo(b.x1 - b.spread * 0.95, b.y1);
            rg.closePath();
            rg.fill();
          }
          rg.filter = 'none';
          g.save();
          g.globalCompositeOperation = 'screen';
          g.globalAlpha = 0.85;
          g.drawImage(rayCv, 0, 0, w, renH);
          g.restore();
          rayCv.width = rayCv.height = 1;
        } catch {}

        // 3) 街头动漫聚簇锥形冲击楔线（不规则成簇、外宽内锐、严格避开人物椭圆安全区与底边舞台中线）
        g.save();
        g.globalCompositeOperation = 'screen';
        const clusterCenters = mode === 'neon'
          ? [-2.68, -2.18, -0.82, -0.34, 0.36, 0.86, 2.38, 2.86]
          : [-2.62, -0.58, 0.42, 2.54];
        const perCluster = mode === 'neon' ? 5 : 4;
        const safeRx = w * 0.43;
        const safeRy = renH * 0.45;
        const outerR = diag * 0.72;
        let idx = 0;
        for (const cAng of clusterCenters) {
          for (let j = 0; j < perCluster; j++) {
            idx++;
            const h1 = Math.sin(idx * 127.1 + 31.7) * 43758.5453;
            const h2 = Math.sin(idx * 269.5 + 17.3) * 43758.5453;
            const r1 = h1 - Math.floor(h1);
            const r2 = h2 - Math.floor(h2);
            const ang = cAng + (j - (perCluster - 1) * 0.5) * 0.068 + (r1 - 0.5) * 0.042;
            const ca = Math.cos(ang), sa = Math.sin(ang);
            // 按人物椭圆安全区计算每条楔线的安全起点，确保绝不扫到人物及正下方地面
            const ellR = 1 / Math.hypot(ca / safeRx, sa / safeRy);
            const r0 = ellR * (0.98 + r2 * 0.24);
            // 外框处粗锐（6~16px @1080p），向内尖锐收至 0px
            const halfW = (0.0042 + r1 * 0.0085) * (mode === 'neon' ? 1.25 : 0.92);
            const alpha = (isDark ? (mode === 'neon' ? 0.28 : 0.18) : 0.11) * (0.50 + 0.50 * r2);
            const tint = mode === 'neon'
              ? (idx % 3 === 0 ? `rgba(66,238,255,${alpha.toFixed(3)})` : idx % 3 === 1 ? `rgba(255,74,174,${alpha.toFixed(3)})` : `rgba(255,248,238,${(alpha * 1.1).toFixed(3)})`)
              : (idx % 4 === 0 && isCyber ? `rgba(110,225,255,${alpha.toFixed(3)})` : `rgba(252,248,242,${alpha.toFixed(3)})`);
            const gr = g.createLinearGradient(
              fxX + ca * r0, fxY + sa * r0,
              fxX + ca * outerR, fxY + sa * outerR,
            );
            gr.addColorStop(0, 'rgba(255,255,255,0)');
            gr.addColorStop(0.28, tint);
            gr.addColorStop(1, tint);
            g.fillStyle = gr;
            g.beginPath();
            g.moveTo(fxX + ca * r0, fxY + sa * r0);
            g.lineTo(fxX + Math.cos(ang - halfW) * outerR, fxY + Math.sin(ang - halfW) * outerR);
            g.lineTo(fxX + Math.cos(ang + halfW) * outerR, fxY + Math.sin(ang + halfW) * outerR);
            g.closePath();
            g.fill();
          }
        }

        // 4) 边缘漂浮高光微粒与前景虚化光斑（亮白炽芯 + 饱和色晕，仅落在外围四角）
        const palettes = isCyber
          ? [[72, 232, 255], [255, 76, 168], [255, 206, 98], [156, 128, 255]]
          : [[255, 234, 182], [255, 204, 142], [255, 248, 228]];
        const orbCount = mode === 'neon' ? 20 : 14;
        for (let i = 0; i < orbCount; i++) {
          const s1 = Math.sin(i * 91.7 + 13.3) * 43758.5453;
          const s2 = Math.sin(i * 211.3 + 47.9) * 43758.5453;
          const s3 = Math.sin(i * 337.9 + 7.1) * 43758.5453;
          const u1 = s1 - Math.floor(s1), u2 = s2 - Math.floor(s2), u3 = s3 - Math.floor(s3);
          const ang = u1 * Math.PI * 2;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const ellR = 1 / Math.hypot(ca / (w * 0.44), sa / (renH * 0.44));
          const dist = ellR * (0.96 + u2 * 0.34);
          const ox = fxX + ca * dist;
          const oy = fxY + sa * dist;
          if (ox < -minD * 0.04 || ox > w + minD * 0.04 || oy < -minD * 0.04 || oy > renH + minD * 0.04) continue;
          const rad = minD * (0.005 + u3 * 0.020);
          const [cr, cg, cb] = palettes[i % palettes.length];
          const oa = (isDark ? (mode === 'neon' ? 0.48 : 0.34) : 0.22) * (0.50 + 0.50 * (1 - u3));
          const og = g.createRadialGradient(ox, oy, 0, ox, oy, rad);
          og.addColorStop(0, `rgba(255,255,255,${Math.min(0.85, oa * 1.45).toFixed(3)})`);
          og.addColorStop(0.26, `rgba(${cr},${cg},${cb},${oa.toFixed(3)})`);
          og.addColorStop(0.68, `rgba(${cr},${cg},${cb},${(oa * 0.32).toFixed(3)})`);
          og.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
          g.fillStyle = og;
          g.beginPath();
          g.arc(ox, oy, rad, 0, Math.PI * 2);
          g.fill();
        }

        // 5) 霓虹冲击专属双色柔角漏光（左上电青 / 右下品红轻度氛围压边）
        if (mode === 'neon') {
          const leakL = g.createRadialGradient(w * 0.04, renH * 0.10, 0, w * 0.04, renH * 0.10, diag * 0.44);
          leakL.addColorStop(0, 'rgba(38,228,255,0.26)');
          leakL.addColorStop(0.45, 'rgba(38,228,255,0.07)');
          leakL.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = leakL;
          g.fillRect(0, 0, w, renH);

          const leakR = g.createRadialGradient(w * 0.96, renH * 0.86, 0, w * 0.96, renH * 0.86, diag * 0.46);
          leakR.addColorStop(0, 'rgba(255,56,158,0.28)');
          leakR.addColorStop(0.45, 'rgba(255,56,158,0.07)');
          leakR.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = leakR;
          g.fillRect(0, 0, w, renH);
        }
        g.restore();
      }

      // 6) 克制电影级 S 曲线对比微调（压实暗部层次，保留白衣与高光细节绝不过曝）
      g.save();
      g.globalCompositeOperation = 'soft-light';
      g.globalAlpha = isDark ? (mode === 'neon' ? 0.16 : 0.11) : 0.08;
      g.drawImage(g.canvas, 0, 0, w, renH, 0, 0, w, renH);
      g.restore();
    }

    // 克制光学暗角（纯净/特效通用）
    const vig = g.createRadialGradient(w * 0.5, renH * 0.46, Math.min(w, renH) * 0.40, w * 0.5, renH * 0.5, Math.max(w, renH) * 0.82);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    const darkAlpha = mode === 'neon' ? 0.36 : mode === 'poster' ? 0.32 : (sceneId === 'battle-stage' || sceneId === 'neon-block' ? 0.22 : 0.28);
    vig.addColorStop(1, isDark ? `rgba(5,7,14,${darkAlpha})` : (sceneId === 'rooftop' ? 'rgba(42,20,24,0.11)' : 'rgba(28,22,16,0.07)'));
    g.fillStyle = vig;
    g.fillRect(0, 0, w, renH);
  }

  function ensureStageReady(sceneId, onLoaded) {
    const grp = groups[sceneId];
    if (grp?.userData?.ensureReady) return grp.userData.ensureReady(onLoaded);
    return Promise.resolve(false);
  }

  return {
    begin,
    postFinish,
    setLiveScene,
    updateLive,
    markLiveShadowDirty,
    ensureStageReady,
    get liveScene() { return liveId; },
    scenes: PHOTO_SCENES,
    liveScenes: LIVE_SCENES,
  };
}
