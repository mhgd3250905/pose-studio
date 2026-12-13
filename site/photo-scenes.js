/* photo-scenes.js：舞者专属 3D 物理场景与接触硬化投影引擎（同时支持实时编辑视口 & 高清棚拍导出）
 * - V4 提供阳光练舞室、日落天台、街头球场、聚光舞台和透明导出，经典版另保留画风底图和祖安底城。
 * - 去掉繁杂远景，全部视觉精度聚焦舞者脚下与身旁 2~3.5m 核心区域
 * - 实时编辑模式：固定世界坐标不晕镜头、相机绕到墙后自动隐藏背墙不挡视线、256×256 阴影按需脏标记+节流刷新（转视角 0 开销）
 * - 高清拍照模式：512×512 高度感知接触硬化投影 + 同相机 3D 渲染 + 各画风统一着色器与画纸后期 */
import * as THREE from 'three';
import { isNextStudio } from './studio-state.js';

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
    id: 'stage', name: '聚光舞台', short: '聚光舞台', sceneIdx: 3, dark: true,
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
  #endif
  #endif
}
`;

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
uniform float uScene;     // 0=练舞室, 1=日落天台, 2=街头球场, 3=聚光舞台
uniform float uArt;
uniform float uHasShadow;
uniform float uBackWall;  // 1=显示背墙根部AO（相机未绕到墙后时）
uniform sampler2D tShadow;
uniform sampler2D tShadowD;
uniform mat4 uShadowVP;
uniform mat4 uShadowVPInv;
uniform vec3 uShadowCol;
uniform float uShadowStr;
uniform float uContactStr;
varying vec3 vLocalPos;
varying vec3 vWorldPos;
${ENV_NOISE_GLSL}

float shadowHeightAt(vec2 uv) {
  if (uv.x <= 0.002 || uv.x >= 0.998 || uv.y <= 0.002 || uv.y >= 0.998) return -1.0;
  if (texture2D(tShadow, uv).a < 0.15) return -1.0;
  float d = texture2D(tShadowD, uv).x;
  if (d >= 0.9999) return -1.0;
  vec4 c = uShadowVPInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec3 wp = c.xyz / max(abs(c.w), 1e-5);
  return max(0.0, wp.y);
}

vec2 evalPhysicalShadow(vec3 worldPos) {
  if (uHasShadow < 0.5) return vec2(0.0);
  vec4 sc = uShadowVP * vec4(worldPos, 1.0);
  vec2 uv = (sc.xy / max(abs(sc.w), 1e-5)) * 0.5 + 0.5;
  float edge = smoothstep(0.0, 0.07, uv.x) * smoothstep(1.0, 0.93, uv.x)
             * smoothstep(0.0, 0.07, uv.y) * smoothstep(1.0, 0.93, uv.y);
  if (edge <= 0.0) return vec2(0.0);

  float hSum = 0.0, hCnt = 0.0, hMin = 10.0;
  for (int k = 0; k < 8; k++) {
    float ang = float(k) * 0.785398 + 0.3;
    float rad = k < 4 ? 0.006 : 0.022;
    vec2 o = vec2(cos(ang), sin(ang)) * rad;
    float h = shadowHeightAt(uv + o);
    if (h >= 0.0) { hSum += h; hCnt += 1.0; hMin = min(hMin, h); }
  }
  float h0 = shadowHeightAt(uv);
  if (h0 >= 0.0) { hSum += h0 * 2.0; hCnt += 2.0; hMin = min(hMin, h0); }
  float avgH = hCnt > 0.0 ? (hSum / hCnt) : 0.45;
  float penumbra = mix(0.005, 0.036, clamp(avgH / 1.05, 0.0, 1.0));

  float acc = 0.0, wSum = 0.0;
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float r = sqrt((fi + 0.5) / 16.0) * penumbra;
    float a = fi * 2.3999632;
    vec2 o = vec2(cos(a), sin(a)) * r;
    float w = 1.0 - 0.35 * (fi / 16.0);
    acc += texture2D(tShadow, clamp(uv + o, 0.002, 0.998)).a * w;
    wSum += w;
  }
  float soft = (acc / wSum) * edge * mix(1.0, 0.56, smoothstep(0.08, 1.35, avgH));

  float tight = 0.0;
  for (int j = 0; j < 6; j++) {
    float a = float(j) * 1.047198;
    tight += texture2D(tShadow, clamp(uv + vec2(cos(a), sin(a)) * 0.0045, 0.002, 0.998)).a;
  }
  tight = (tight / 6.0) * edge;
  float contact = tight * smoothstep(0.18, 0.01, hMin);
  return vec2(soft, contact);
}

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
  } else {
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
  }

  // 叠加物理接触硬化阴影（钢笔/炭笔/写意水彩在 stylizeEnv 里直接绘制专属媒介落地影）
  vec2 sh = evalPhysicalShadow(vWorldPos);
  float shAmt = clamp(sh.x * uShadowStr + sh.y * uContactStr * (1.0 - sh.x * 0.35), 0.0, 0.86);
  #if ART_STYLE == 0 || ART_STYLE == 1 || (ART_STYLE >= 6 && ART_STYLE <= 8)
    vec3 shadowed = mix(col * mix(vec3(1.0), uShadowCol * 1.55, 0.75), uShadowCol, isDark > 0.5 ? 0.62 : 0.36);
    col = mix(col, shadowed, shAmt);
  #endif

  // 风格化前将远处地面溶入天穹的地平线色。
  float farFade = uScene > 2.5 ? smoothstep(2.5, 6.8, r) : smoothstep(4.6, 12.5, r);
  vec3 mist = uScene < 0.5 ? vec3(0.93, 0.90, 0.85)
            : uScene < 1.5 ? vec3(0.99, 0.76, 0.54)
            : uScene < 2.5 ? vec3(0.72, 0.86, 0.96)
            : uScene < 3.5 ? vec3(0.068, 0.074, 0.104)
            : vec3(0.052, 0.115, 0.132);
  col = mix(col, mist, farFade);

  // 统一风格化处理
  col = stylizeEnv(col, vec2(lx, lz), distFade, shAmt, isDark);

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
varying vec3 vDir;
${ENV_NOISE_GLSL}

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
  } else {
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
  }

  col = stylizeEnv(col, pUv, isDark > 0.5 ? 0.0 : 0.25, 0.0, isDark);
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
  const shadowVP = new THREE.Matrix4();
  const shadowVPInv = new THREE.Matrix4();
  const shadowColU = { value: new THREE.Vector3(0.22, 0.20, 0.22) };
  const shadowStrU = { value: 0.45 };
  const contactStrU = { value: 0.60 };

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
  const getRT = hi => (hi ? (photoRT ||= mkRT(512)) : (liveRT ||= mkRT(256)));

  const stageGroup = new THREE.Group();
  stageGroup.name = '__photoStage';
  stageGroup.visible = false;
  stageGroup.userData.__photoScene = true;

  const noPick = o => { o.raycast = () => {}; return o; };

  // 1) 3D 纯净天穹
  const envMats = [];
  let envArtKey = '0';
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
  const skyMat = new THREE.ShaderMaterial({
    name: 'photo-sky',
    defines: { ART_STYLE: '0' },
    uniforms: { uScene: sceneU, uArt: artU },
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

  // 2) 3D 舞者周边地面（y = -0.0012）
  const floorMat = new THREE.ShaderMaterial({
    name: 'photo-floor',
    defines: { ART_STYLE: '0' },
    uniforms: {
      uScene: sceneU,
      uArt: artU,
      uHasShadow: hasShadowU,
      uBackWall: backWallU,
      tShadow: { value: null },
      tShadowD: { value: null },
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
    const frameM = mkArchMat('#635a53', '#49423d');
    for (const [w, h, x, y] of [
      [5.32, 0.05, 0, 2.62], [5.32, 0.05, 0, 0.15],
      [0.05, 2.52, -2.63, 1.39], [0.05, 2.52, 2.63, 1.39],
      [0.026, 2.46, -0.88, 1.39], [0.026, 2.46, 0.88, 1.39],
    ]) {
      const bar = noPick(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), frameM));
      bar.position.set(x, y, -3.00);
      g.add(bar);
    }
    const barre = noPick(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 5.2, 12), mkArchMat('#cfa67a', '#a87d55')));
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
    const railM = mkArchMat('#564b5d', '#373041');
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
    const halfS = Math.max(2.3, Math.min(4.2, radius * 1.85));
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

    floorMat.uniforms.tShadow.value = rt.texture;
    floorMat.uniforms.tShadowD.value = rt.depthTexture;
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
    setEnvArt(artIdx);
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
  function begin({ sceneId, artIdx, cam, center, radius = 1.1, shadow = true, keepWorld = false, stageOrigin = null, toonCtrl }) {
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
    const prevShadow = floorMat.uniforms.tShadow.value, prevDepth = floorMat.uniforms.tShadowD.value;

    setEnvArt(artIdx);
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
        renderShadowMap({ worldLight: wLight, center, radius, hiRes: true, toonCtrl });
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
      floorMat.uniforms.tShadow.value = prevShadow;
      floorMat.uniforms.tShadowD.value = prevDepth;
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

  function postFinish(g, w, renH, { sceneId, artStyle }) {
    const cfg = PHOTO_SCENE_MAP[sceneId];
    if (!cfg || cfg.sceneIdx < 0) return;
    if (artStyle === 'shinkai') {
      // 新海诚剧场版空气阳光柔焦光晕（Soft Anime Lens Glow）
      const gx = sceneId === 'rooftop' ? w * 0.72 : w * 0.24;
      const gy = sceneId === 'rooftop' ? renH * 0.22 : renH * 0.18;
      g.save();
      g.globalCompositeOperation = 'screen';
      const flare = g.createRadialGradient(gx, gy, 0, gx, gy, Math.max(w, renH) * 0.65);
      flare.addColorStop(0, sceneId === 'rooftop' ? 'rgba(255,215,155,0.28)' : 'rgba(255,244,218,0.22)');
      flare.addColorStop(0.42, sceneId === 'rooftop' ? 'rgba(255,165,135,0.10)' : 'rgba(175,215,255,0.08)');
      flare.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = flare;
      g.fillRect(0, 0, w, renH);
      g.restore();
    } else if (artStyle !== 'cel' && artStyle !== 'ghibli' && artStyle !== 'cel-anime' && artStyle !== 'court-ink') {
      const tex = getPaperPattern(artStyle, cfg.dark);
      g.save();
      g.globalCompositeOperation = cfg.dark ? 'soft-light' : 'multiply';
      g.fillStyle = g.createPattern(tex, 'repeat');
      g.fillRect(0, 0, w, renH);
      g.restore();
    }
    const vig = g.createRadialGradient(w * 0.5, renH * 0.46, Math.min(w, renH) * 0.40, w * 0.5, renH * 0.5, Math.max(w, renH) * 0.80);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, cfg.dark ? 'rgba(4,8,12,0.36)' : (artStyle === 'arcane' ? 'rgba(20,18,22,0.14)' : artStyle === 'sketch' ? 'rgba(42,32,22,0.18)' : sceneId === 'rooftop' ? 'rgba(42,20,24,0.12)' : 'rgba(28,22,16,0.08)'));
    g.fillStyle = vig;
    g.fillRect(0, 0, w, renH);
  }

  return {
    begin,
    postFinish,
    setLiveScene,
    updateLive,
    markLiveShadowDirty,
    get liveScene() { return liveId; },
    scenes: PHOTO_SCENES,
    liveScenes: LIVE_SCENES,
  };
}
