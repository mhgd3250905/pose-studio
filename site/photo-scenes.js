/* photo-scenes.js：棚拍物理 3D 场景与接触硬化真实投影系统
 * - 6 套 3D 实景环境（暖光影棚 / 阳光练舞室 / 日落天台 / 街头球场 / 聚光舞台 / 静谧画室）+ 纯透明模式
 * - 同相机 3D 渲染：地面 y=0、透视墙体/栏杆/天际线/天穹与人物 100% 物理透视对齐，360° 自动朝向相机永不挡镜头
 * - 高度感知接触硬化投影（Height-Aware Projected Shadow）：从主光方向正交采集人物真实蒙皮+DQS+换装+头发剪影与离地高度，
 *   触地部位（手掌/鞋底）紧实清晰，悬空部位（抬腿/躯干）按高度自然柔化淡出
 * - 全场景着色器原生响应 4 种美术风格（平涂 / 水彩 / 油画 / 水粉），人物光照与环境反光同步联动 */
import * as THREE from 'three';

export const PHOTO_SCENES = [
  {
    id: 'studio', name: '暖光影棚', sceneIdx: 0, dark: false,
    sw: 'linear-gradient(145deg,#fcf8f1,#e6dac7)',
    lightLocal: [-0.42, 0.80, 0.42],
    keyCol: [1.03, 1.00, 0.96],
    ambTint: [0.99, 0.97, 0.98],
    bounceCol: [0.10, 0.085, 0.068],
    rimCol: [0.22, 0.20, 0.17],
    rimDir: [0.78, 0.42],
    shadowCol: [0.24, 0.21, 0.23],
    shadowStr: 0.42,
    contactStr: 0.56,
    frameBg: 'rgba(255,253,249,0.92)',
    frameInk: '#1d1b18',
    frameSub: 'rgba(92,84,74,0.72)',
  },
  {
    id: 'dancehall', name: '阳光练舞室', sceneIdx: 1, dark: false,
    sw: 'linear-gradient(145deg,#fff4df 0%,#e2bc8e 58%,#b88a5d 100%)',
    lightLocal: [-0.62, 0.62, 0.48],
    keyCol: [1.07, 1.01, 0.91],
    ambTint: [0.96, 0.97, 1.03],
    bounceCol: [0.16, 0.115, 0.072],
    rimCol: [0.26, 0.23, 0.18],
    rimDir: [-0.72, 0.55],
    shadowCol: [0.24, 0.19, 0.17],
    shadowStr: 0.46,
    contactStr: 0.62,
    frameBg: 'rgba(254,250,244,0.93)',
    frameInk: '#251e18',
    frameSub: 'rgba(105,88,72,0.74)',
  },
  {
    id: 'rooftop', name: '日落天台', sceneIdx: 2, dark: false,
    sw: 'linear-gradient(145deg,#ffdfb6 0%,#f0966c 52%,#5c5b82 100%)',
    lightLocal: [0.54, 0.36, -0.76],
    keyCol: [1.12, 0.94, 0.78],
    ambTint: [0.87, 0.87, 1.07],
    bounceCol: [0.15, 0.10, 0.08],
    rimCol: [0.78, 0.48, 0.26],
    rimDir: [0.68, 0.38],
    shadowCol: [0.22, 0.17, 0.30],
    shadowStr: 0.50,
    contactStr: 0.60,
    frameBg: 'rgba(253,248,243,0.93)',
    frameInk: '#241b1d',
    frameSub: 'rgba(108,84,82,0.75)',
  },
  {
    id: 'court', name: '街头球场', sceneIdx: 3, dark: false,
    sw: 'linear-gradient(145deg,#8fc6f5 0%,#c9d9e6 46%,#c76d55 100%)',
    lightLocal: [-0.54, 0.72, 0.43],
    keyCol: [1.05, 1.02, 0.96],
    ambTint: [0.90, 0.96, 1.08],
    bounceCol: [0.14, 0.095, 0.08],
    rimCol: [0.28, 0.34, 0.42],
    rimDir: [0.72, 0.52],
    shadowCol: [0.17, 0.22, 0.34],
    shadowStr: 0.48,
    contactStr: 0.60,
    frameBg: 'rgba(249,250,252,0.93)',
    frameInk: '#1b2029',
    frameSub: 'rgba(84,94,108,0.74)',
  },
  {
    id: 'stage', name: '聚光舞台', sceneIdx: 4, dark: true,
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
    id: 'gallery', name: '静谧画室', sceneIdx: 5, dark: false,
    sw: 'linear-gradient(145deg,#f4f2ec 0%,#d9d5cb 58%,#b7b3a8 100%)',
    lightLocal: [-0.56, 0.74, 0.37],
    keyCol: [1.02, 1.01, 0.98],
    ambTint: [0.95, 0.97, 1.03],
    bounceCol: [0.11, 0.105, 0.095],
    rimCol: [0.22, 0.24, 0.26],
    rimDir: [0.74, 0.48],
    shadowCol: [0.22, 0.23, 0.28],
    shadowStr: 0.40,
    contactStr: 0.56,
    frameBg: 'rgba(252,251,248,0.93)',
    frameInk: '#1f1f1d',
    frameSub: 'rgba(94,92,86,0.72)',
  },
  {
    id: 'transparent', name: '纯透明', sceneIdx: -1, dark: false,
    sw: 'conic-gradient(#d8d5cf 25%,#f7f6f3 0 50%,#d8d5cf 0 75%,#f7f6f3 0) 0 0/12px 12px',
  },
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
float efbm2(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * evn2(p);
    p = p * 2.07 + vec2(11.3, 6.7);
    a *= 0.5;
  }
  return s;
}
vec3 esat(vec3 c, float k) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return clamp(mix(vec3(l), c, k), 0.0, 1.0);
}
// 将场景色块统一融入 4 种美术风格，保证人物与环境属于同一幅画
vec3 stylizeEnv(vec3 col, vec2 paintUv, float distFade, float art, float isDark) {
  vec2 sp = gl_FragCoord.xy;
  if (art < 0.5) {
    // 0: 精绘平涂 — 干净透亮动画背景，微弱色阶整理
    return clamp(col, 0.0, 1.0);
  }
  if (art < 1.5) {
    // 1: 透明水彩 — 明显的水彩湿画晕染 + 纸面渗色 + 远处优雅留白
    vec2 wOff = vec2(efbm2(paintUv * 0.55), efbm2(paintUv * 0.55 + vec2(5.2, 8.1))) - 0.5;
    float wash = efbm2(paintUv * 0.85 + wOff * 1.25);
    float temp = efbm2(paintUv * 0.68 - wOff * 0.9 + vec2(3.7, 9.4));
    float paper = evn2(sp * 0.24) * 0.65 + evn2(sp * 0.58) * 0.35;
    vec3 paperW = isDark > 0.5 ? vec3(0.14, 0.15, 0.22) : vec3(0.985, 0.958, 0.905);
    col = mix(col, esat(col, 0.88), 0.18);
    col *= mix(vec3(0.93, 0.97, 1.06), vec3(1.06, 0.97, 0.92), temp);
    col *= (0.91 + 0.18 * wash);
    if (isDark < 0.5) col = mix(col, paperW, clamp(distFade * 0.56 + (1.0 - wash) * 0.16, 0.0, 0.76));
    col *= (0.945 + 0.105 * paper);
    return clamp(col, 0.0, 1.0);
  }
  if (art < 2.5) {
    // 2: 厚涂油画 — 更鲜明的油画宽笔触块面 + 印象派冷暖色温振动 + 克制画布纹（无摩尔纹）
    vec2 q = paintUv * 1.9;
    vec2 fl = vec2(evn2(q * 0.52), evn2(q * 0.52 + vec2(9.1, 4.3))) - 0.5;
    float d1 = evn2((q + fl * 1.2) * vec2(0.95, 3.3));
    float d2 = evn2((q - fl * 0.95) * vec2(2.9, 1.05) + vec2(3.1, 7.2));
    float dab = mix(d1, d2, 0.48);
    col = esat(col, 1.12);
    col *= mix(vec3(0.92, 0.96, 1.07), vec3(1.08, 1.00, 0.90), d2);
    col *= (0.90 + 0.20 * dab);
    float jx = (evn2(sp * 0.09) - 0.5) * 1.8;
    float jy = (evn2(sp * 0.09 + 19.3) - 0.5) * 1.8;
    float wx = 0.5 + 0.5 * sin((sp.x + jx) * 1.05);
    float wy = 0.5 + 0.5 * sin((sp.y + jy) * 1.05);
    float weave = mix(wx, wy, 0.5) * 0.55 + (wx * wy) * 0.45;
    col *= 0.980 + 0.038 * weave;
    return clamp(col, 0.0, 1.0);
  }
  // 3: 绘本水粉 — 哑光莫兰迪加白柔调 + 鲜明横向干笔刷痕
  float dry = efbm2(paintUv * vec2(1.2, 5.2));
  float card = evn2(sp * 0.34) * 0.62 + evn2(sp * 0.86) * 0.38;
  vec3 chalk = isDark > 0.5 ? vec3(0.20, 0.21, 0.29) : vec3(0.962, 0.930, 0.878);
  col = mix(esat(col, 0.88), chalk, isDark > 0.5 ? 0.12 : 0.18 + distFade * 0.20);
  col *= (0.935 + 0.13 * dry) * (0.955 + 0.085 * card);
  return clamp(col, 0.0, 1.0);
}
`;

/* ---------- 1. 3D 风格化地板着色器（含高度感知接触硬化投影） ---------- */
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
uniform float uScene;
uniform float uArt;
uniform float uHasShadow;
uniform sampler2D tShadow;
uniform sampler2D tShadowD;
uniform mat4 uShadowVP;
uniform mat4 uShadowVPInv;
uniform vec3 uShadowCol;
uniform float uShadowStr;
uniform float uContactStr;
uniform float uShadowRes;
varying vec3 vLocalPos;
varying vec3 vWorldPos;
${ENV_NOISE_GLSL}

float shadowHeightAt(vec2 uv) {
  if (uv.x <= 0.002 || uv.x >= 0.998 || uv.y <= 0.002 || uv.y >= 0.998) return -1.0;
  float a = texture2D(tShadow, uv).a;
  if (a < 0.15) return -1.0;
  float d = texture2D(tShadowD, uv).x;
  if (d >= 0.9999) return -1.0;
  vec4 c = uShadowVPInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec3 wp = c.xyz / max(abs(c.w), 1e-5);
  return max(0.0, wp.y);
}

// 16 点黄金角泊松软影 + 物理接触硬化（触地清晰、高空柔化）
vec2 evalPhysicalShadow(vec3 worldPos) {
  if (uHasShadow < 0.5) return vec2(0.0);
  vec4 sc = uShadowVP * vec4(worldPos, 1.0);
  vec2 uv = (sc.xy / max(abs(sc.w), 1e-5)) * 0.5 + 0.5;
  float edge = smoothstep(0.0, 0.07, uv.x) * smoothstep(1.0, 0.93, uv.x)
             * smoothstep(0.0, 0.07, uv.y) * smoothstep(1.0, 0.93, uv.y);
  if (edge <= 0.001) return vec2(0.0);

  // 1) 探测局部挡光高度，驱动物理半影半径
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

  // 2) 按半影半径多点柔化投影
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
  float soft = (acc / wSum) * edge;
  // 高度衰减：越高的肢体影子越轻透
  float hFade = mix(1.0, 0.56, smoothstep(0.08, 1.35, avgH));
  soft *= hFade;

  // 3) 短距物理接触 AO（针对手掌/脚掌真正贴地部位，稳固接地感）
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
  // 局部平面坐标：PlaneGeometry(36, 36) 绕 X 转 -90° 后，vLocalPos.x = X，vLocalPos.y = -Z
  float lx = vLocalPos.x;
  float lz = -vLocalPos.y;
  float r = length(vec2(lx, lz));
  float distFade = smoothstep(2.4, 10.5, r);
  vec3 col = vec3(0.92, 0.89, 0.84);
  float isDark = 0.0;

  if (uScene < 0.5) {
    // 0: 暖光影棚 — 无缝磨砂地坪，与弧形无影墙自然融接
    float pool = exp(-(r * r) / 7.5);
    float grain = efbm2(vec2(lx, lz) * 2.2);
    col = mix(vec3(0.875, 0.835, 0.775), vec3(0.975, 0.955, 0.918), pool * 0.85);
    col *= (0.985 + 0.03 * grain);
  } else if (uScene < 1.5) {
    // 1: 阳光练舞室 — 真实 3D 透视浅橡木长条木地板 + 左侧落地窗斜射日光格斑
    float boardW = 0.175;
    float row = floor(lz / boardW);
    float rowOff = fract(sin(row * 127.1) * 43758.5453) * 1.25;
    float bx = (lx + rowOff) / 1.25;
    float colId = floor(bx);
    float fx = fract(bx);
    float fz = fract(lz / boardW);
    float seed = eh21(vec2(colId, row));
    float woodGrain = efbm2(vec2(lx * 1.6 + seed * 5.0, lz * 22.0 + seed * 3.0));
    float tone = mix(0.89, 1.07, seed);
    vec3 oakA = vec3(0.83, 0.69, 0.53);
    vec3 oakB = vec3(0.75, 0.59, 0.43);
    col = mix(oakB, oakA, 0.35 + 0.55 * woodGrain) * tone;
    // 抗锯齿木板拼接缝
    float az = max(fwidth(lz / boardW), 0.012);
    float ax = max(fwidth(bx), 0.005);
    float seamZ = 1.0 - smoothstep(0.0, az * 1.5, min(fz, 1.0 - fz));
    float seamX = 1.0 - smoothstep(0.0, ax * 1.8, min(fx, 1.0 - fx));
    col *= 1.0 - max(seamZ * 0.24, seamX * 0.18) * (1.0 - distFade * 0.65);
    // 左侧大窗斜射日光斑（与光照方向 [-0.62, 0.62, 0.48] 完全一致）
    vec2 wp = vec2(lx * 0.92 - lz * 0.38, lz * 0.92 + lx * 0.38);
    float winIn = smoothstep(-2.4, -2.0, wp.x) * (1.0 - smoothstep(1.9, 2.35, wp.x))
                * smoothstep(-2.0, -1.65, wp.y) * (1.0 - smoothstep(1.6, 2.0, wp.y));
    float mullionX = smoothstep(0.055, 0.095, abs(fract((wp.x + 2.2) / 1.45) - 0.5) * 1.45);
    float mullionY = smoothstep(0.045, 0.085, abs(fract((wp.y + 1.8) / 1.75) - 0.5) * 1.75);
    float sunPatch = winIn * mullionX * mullionY;
    col = mix(col * vec3(0.92, 0.93, 0.97), col * vec3(1.16, 1.11, 1.01) + vec3(0.05, 0.04, 0.02), sunPatch * 0.85);
    // 墙根柔和环境遮蔽（z = -3.4m）
    float wallAO = smoothstep(-3.45, -2.55, lz);
    col *= mix(0.76, 1.0, wallAO);
  } else if (uScene < 2.5) {
    // 2: 日落天台 — 地板在女儿墙（z = -3.25m）处物理截断，墙外彻底露出悬空晚霞与城市天际线
    if (lz < -3.25) discard;
    float tile = 1.15;
    vec2 g = vec2(lx, lz) / tile;
    vec2 fg = fract(g);
    vec2 ag = max(fwidth(g), vec2(0.008));
    float sx = 1.0 - smoothstep(0.0, ag.x * 1.8, min(fg.x, 1.0 - fg.x));
    float sz = 1.0 - smoothstep(0.0, ag.y * 1.8, min(fg.y, 1.0 - fg.y));
    float seam = max(sx, sz);
    float weather = efbm2(vec2(lx, lz) * 1.35);
    float fine = evn2(vec2(lx, lz) * 9.5);
    vec3 conc = mix(vec3(0.62, 0.56, 0.56), vec3(0.76, 0.67, 0.61), weather);
    conc *= (0.94 + 0.10 * fine);
    // 右后方夕阳洒在天台地面的暖金余晖
    float sunWash = smoothstep(-1.5, 3.2, lx * 0.55 - lz * 0.82);
    conc = mix(conc * vec3(0.88, 0.88, 0.98), conc * vec3(1.12, 0.98, 0.86) + vec3(0.06, 0.03, 0.01), sunWash * 0.72);
    conc *= 1.0 - seam * 0.22 * (1.0 - distFade * 0.6);
    // 女儿墙脚阴暗过渡（z = -3.2m）
    conc *= mix(0.68, 1.0, smoothstep(-3.25, -2.25, lz));
    col = conc;
  } else if (uScene < 3.5) {
    // 3: 街头球场 — 复古室外涂装球场（陶土红禁区 + 海灰外场 + 抗锯齿白线）
    float asph = efbm2(vec2(lx, lz) * 3.8) * 0.6 + evn2(vec2(lx, lz) * 16.0) * 0.4;
    vec3 outerC = vec3(0.36, 0.48, 0.58);
    vec3 keyC = vec3(0.76, 0.42, 0.34);
    float inKey = smoothstep(-1.55, -1.50, lx) * (1.0 - smoothstep(1.50, 1.55, lx))
                * smoothstep(-3.2, -3.15, lz) * (1.0 - smoothstep(0.95, 1.0, lz));
    col = mix(outerC, keyC, inKey);
    col *= (0.91 + 0.16 * asph);
    // 抗锯齿球场白线：中圈弧线 + 禁区边线 + 罚球线
    float dCirc = abs(length(vec2(lx, lz - 1.0)) - 1.25);
    float lineC = 1.0 - smoothstep(0.022, 0.022 + max(fwidth(dCirc), 0.008) * 1.4, dCirc);
    float dBoxX = min(abs(lx - 1.52), abs(lx + 1.52));
    float inBoxZ = step(-3.2, lz) * step(lz, 1.02);
    float lineBX = (1.0 - smoothstep(0.022, 0.022 + max(fwidth(lx), 0.008) * 1.4, dBoxX)) * inBoxZ;
    float dBoxZ = abs(lz - 1.0);
    float inBoxX = step(-1.54, lx) * step(lx, 1.54);
    float lineBZ = (1.0 - smoothstep(0.022, 0.022 + max(fwidth(lz), 0.008) * 1.4, dBoxZ)) * inBoxX;
    float dThree = abs(length(vec2(lx, lz + 2.6)) - 4.4);
    float line3 = (1.0 - smoothstep(0.025, 0.025 + max(fwidth(dThree), 0.01) * 1.4, dThree)) * step(-2.6, lz);
    float lines = clamp(max(max(lineC, line3), max(lineBX, lineBZ)), 0.0, 1.0);
    vec3 paintWhite = vec3(0.95, 0.93, 0.89) * (0.93 + 0.12 * asph);
    col = mix(col, paintWhite, lines * 0.90 * (1.0 - distFade * 0.55));
    // 远处与围栏衔接柔化
    col = mix(col, vec3(0.64, 0.72, 0.80), smoothstep(4.2, 11.5, r) * 0.55);
  } else if (uScene < 4.5) {
    // 4: 聚光舞台 — 深炭灰微反光舞台地板 + 发光 Cypher 圆环 + 顶聚光光池
    isDark = 1.0;
    float sheen = efbm2(vec2(lx * 1.2, lz * 3.6));
    float spot = exp(-(r * r) / 3.8);
    vec3 baseFloor = vec3(0.075, 0.082, 0.112);
    vec3 litFloor = vec3(0.24, 0.25, 0.31);
    col = mix(baseFloor, litFloor, spot * 0.88) * (0.90 + 0.18 * sheen);
    // 舞台冷暖微氛围反光
    col += vec3(0.11, 0.055, 0.025) * smoothstep(0.5, -3.5, lx) * spot * 0.55;
    col += vec3(0.03, 0.06, 0.13) * smoothstep(-0.5, 3.5, lx) * spot * 0.55;
    // Cypher 圆形舞台标线（双环）
    float dR1 = abs(r - 1.22);
    float dR2 = abs(r - 1.38);
    float ring1 = 1.0 - smoothstep(0.012, 0.012 + max(fwidth(r), 0.006) * 1.6, dR1);
    float ring2 = 1.0 - smoothstep(0.006, 0.006 + max(fwidth(r), 0.005) * 1.6, dR2);
    float glow = exp(-sq(dR1 / 0.11));
    col += vec3(0.95, 0.62, 0.34) * (ring1 * 0.52 + glow * 0.15);
    col += vec3(0.62, 0.72, 0.92) * ring2 * 0.22;
  } else {
    // 5: 静谧画室 — 温润大块微水泥/石膏展厅地砖 + 高天窗斜向柔光
    float tile = 1.45;
    vec2 g = vec2(lx, lz) / tile;
    vec2 fg = fract(g);
    vec2 ag = max(fwidth(g), vec2(0.006));
    float seam = max(
      1.0 - smoothstep(0.0, ag.x * 1.5, min(fg.x, 1.0 - fg.x)),
      1.0 - smoothstep(0.0, ag.y * 1.5, min(fg.y, 1.0 - fg.y))
    );
    float stone = efbm2(vec2(lx, lz) * 1.4);
    col = mix(vec3(0.84, 0.825, 0.795), vec3(0.925, 0.912, 0.888), stone);
    // 左上天窗柔光束落在画室中央地面
    float skylight = exp(-sq((lx * 0.75 + lz * 0.35 + 0.15) / 1.9)) * smoothstep(-3.8, -0.5, lz);
    col = mix(col * vec3(0.94, 0.95, 0.98), col * vec3(1.06, 1.04, 1.00), skylight * 0.8);
    col *= 1.0 - seam * 0.13 * (1.0 - distFade * 0.7);
    col *= mix(0.80, 1.0, smoothstep(-3.85, -2.85, lz));
  }

  // 叠加物理接触硬化阴影（在画风纹理之前融合，让影子也拥有水彩/油画/水粉质感）
  vec2 sh = evalPhysicalShadow(vWorldPos);
  float shAmt = clamp(sh.x * uShadowStr + sh.y * uContactStr * (1.0 - sh.x * 0.35), 0.0, 0.86);
  // 阴影与地面色正片叠底 + 染色，避免死黑
  vec3 shadowed = mix(col * mix(vec3(1.0), uShadowCol * 1.55, 0.75), uShadowCol, isDark > 0.5 ? 0.62 : 0.36);
  col = mix(col, shadowed, shAmt);

  // 统一风格化处理
  col = stylizeEnv(col, vec2(lx, lz), distFade, uArt, isDark);

  // 极远地平线完全平滑溶入天穹地平线色（彻底消除地板远处接缝线）
  float farFade = uScene > 3.5 && uScene < 4.5 ? smoothstep(2.6, 7.2, r) : smoothstep(5.5, 14.5, r);
  vec3 mist = uScene < 0.5 ? vec3(0.91, 0.87, 0.81)
            : uScene < 1.5 ? vec3(0.92, 0.89, 0.84)
            : uScene < 2.5 ? vec3(0.96, 0.74, 0.57)
            : uScene < 3.5 ? vec3(0.70, 0.84, 0.94)
            : uScene < 4.5 ? vec3(0.075, 0.085, 0.125)
            : vec3(0.86, 0.85, 0.825);
  col = mix(col, mist, farFade);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/* ---------- 2. 3D 天穹 / 影棚弧形无影背景着色器 ---------- */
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
    // 0: 暖光影棚无影弧墙
    float glow = exp(-sq((d.x + 0.15) * 1.4) - sq((h - 0.35) * 1.7));
    col = mix(vec3(0.89, 0.85, 0.79), vec3(0.985, 0.968, 0.938), smoothstep(-0.08, 0.55, h) * 0.7 + glow * 0.45);
  } else if (uScene < 1.5) {
    // 1: 练舞室室内高墙与柔光天花
    col = mix(vec3(0.92, 0.89, 0.84), vec3(0.98, 0.96, 0.92), smoothstep(0.0, 0.65, h));
    col += vec3(0.05, 0.04, 0.02) * smoothstep(0.2, -0.8, d.x);
  } else if (uScene < 2.5) {
    // 2: 日落天台晚霞天穹 + 落日光晕 + 柔云（即使微俯拍也能欣赏绚丽晚霞）
    vec3 horiz = vec3(1.00, 0.77, 0.54);
    vec3 midSky = vec3(0.92, 0.55, 0.52);
    vec3 topSky = vec3(0.32, 0.35, 0.60);
    col = mix(horiz, midSky, smoothstep(-0.08, 0.14, h));
    col = mix(col, topSky, smoothstep(0.10, 0.55, h));
    vec3 sunDir = normalize(vec3(0.34, 0.07, -0.94));
    float sd = max(0.0, dot(d, sunDir));
    col += vec3(1.0, 0.84, 0.54) * pow(sd, 6.0) * 0.65;
    col += vec3(1.0, 0.96, 0.84) * smoothstep(0.988, 0.997, sd) * 0.82;
    if (h > -0.04) {
      vec2 cu = vec2(az * 1.9, h * 9.5);
      float cl = efbm2(cu + vec2(0.8, 0.0));
      float cm = smoothstep(0.42, 0.72, cl) * smoothstep(-0.02, 0.10, h) * (1.0 - smoothstep(0.38, 0.68, h));
      vec3 clCol = mix(vec3(0.99, 0.70, 0.52), vec3(1.0, 0.92, 0.74), pow(sd, 2.0));
      col = mix(col, clCol, cm * 0.62);
    }
  } else if (uScene < 3.5) {
    // 3: 街头球场晴朗夏日蓝天 + 积云（地平线低处即现清爽蔚蓝）
    vec3 horiz = vec3(0.72, 0.86, 0.96);
    vec3 midSky = vec3(0.45, 0.70, 0.91);
    vec3 topSky = vec3(0.26, 0.52, 0.82);
    col = mix(horiz, midSky, smoothstep(-0.08, 0.18, h));
    col = mix(col, topSky, smoothstep(0.14, 0.62, h));
    if (h > -0.02) {
      float cl = efbm2(vec2(az * 2.0 + 1.5, h * 6.5));
      float cl2 = efbm2(vec2(az * 3.5 - 0.8, h * 9.8));
      float cm = smoothstep(0.47, 0.71, cl * 0.72 + cl2 * 0.28) * smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.45, 0.76, h));
      vec3 clTop = vec3(0.99, 0.985, 0.97);
      vec3 clSh = vec3(0.72, 0.82, 0.92);
      col = mix(col, mix(clSh, clTop, smoothstep(0.44, 0.70, cl2)), cm * 0.82);
    }
  } else if (uScene < 4.5) {
    // 4: 聚光舞台深邃剧场氛围
    isDark = 1.0;
    col = mix(vec3(0.075, 0.085, 0.125), vec3(0.035, 0.040, 0.065), smoothstep(-0.05, 0.65, h));
    float leftGlow = exp(-sq((d.x + 0.52) * 1.9) - sq((h - 0.18) * 2.2));
    float rightGlow = exp(-sq((d.x - 0.54) * 1.9) - sq((h - 0.22) * 2.2));
    col += vec3(0.30, 0.14, 0.07) * leftGlow * 0.85;
    col += vec3(0.09, 0.16, 0.34) * rightGlow * 0.90;
  } else {
    // 5: 静谧画室柔光高墙穹顶
    float glow = exp(-sq((d.x + 0.35) * 1.5) - sq((h - 0.45) * 1.6));
    col = mix(vec3(0.86, 0.85, 0.825), vec3(0.96, 0.955, 0.94), smoothstep(-0.05, 0.65, h) * 0.65 + glow * 0.42);
  }

  col = stylizeEnv(col, pUv, isDark > 0.5 ? 0.0 : 0.22, uArt, isDark);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/* ---------- 3. 3D 建筑/背景构件统一风格化着色器 ---------- */
const ARCH_VS = /* glsl */`
varying vec3 vN;
varying vec3 vLocal;
varying vec2 vUv;
void main() {
  vUv = uv;
  vLocal = position;
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ARCH_FS = /* glsl */`
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uLight;
uniform float uArt;
uniform float uKind;   // 0=普通建筑, 1=练舞室窗光墙, 2=练舞室镜面, 3=球场铁丝网, 4=城市远景剪影, 5=舞台聚光锥
uniform float uDark;
varying vec3 vN;
varying vec3 vLocal;
varying vec2 vUv;
${ENV_NOISE_GLSL}

void main() {
  if (uKind > 2.5 && uKind < 3.5) {
    // 3: 抗锯齿半透明球场铁丝网围栏
    vec2 g = vUv * vec2(88.0, 26.0);
    vec2 dg = vec2(g.x + g.y, g.x - g.y);
    vec2 fg = abs(fract(dg) - 0.5);
    float wire = 1.0 - smoothstep(0.04, 0.14, min(fg.x, fg.y));
    float fade = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.y));
    float a = wire * fade * 0.42;
    if (a < 0.02) discard;
    gl_FragColor = vec4(uColA, a);
    #include <colorspace_fragment>
    return;
  }
  if (uKind > 4.5) {
    // 5: 舞台柔和体积聚光锥（无硬边缘）
    float edge = pow(max(0.0, abs(dot(normalize(vN), vec3(0.0, 0.0, 1.0)))), 1.6);
    float vert = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
    float beam = edge * vert * 0.17;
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
    // 1: 练舞室后墙 — 暖灰泥 + 左侧大窗斜射在墙上的明亮窗格日光
    float plaster = efbm2(vUv * vec2(7.0, 3.2));
    col *= (0.96 + 0.07 * plaster);
    vec2 wp = vec2(vUv.x * 1.0 - vUv.y * 0.28, vUv.y);
    float winBand = smoothstep(0.20, 0.24, wp.x) * (1.0 - smoothstep(0.76, 0.80, wp.x))
                  * smoothstep(0.16, 0.22, wp.y) * (1.0 - smoothstep(0.84, 0.88, wp.y));
    float barX = smoothstep(0.025, 0.045, abs(fract((wp.x - 0.22) * 3.5) - 0.5));
    float barY = smoothstep(0.03, 0.055, abs(fract((wp.y - 0.18) * 2.2) - 0.5));
    col = mix(col, col * vec3(1.11, 1.08, 1.01) + vec3(0.045, 0.038, 0.02), winBand * barX * barY * 0.85);
    // 墙脚轻柔 AO
    col *= mix(0.82, 1.0, smoothstep(0.0, 0.18, vUv.y));
  } else if (uKind > 1.5 && uKind < 2.5) {
    // 2: 练舞室镜面玻璃 — 清透浅灰蓝渐变 + 柔和斜向玻璃反光带
    col = mix(uColB, uColA, vUv.y * 0.75 + 0.15);
    float diag = vUv.x * 1.35 + vUv.y * 0.65;
    float sheen = smoothstep(0.68, 0.74, diag) * (1.0 - smoothstep(0.84, 0.90, diag))
                + smoothstep(0.96, 1.00, diag) * (1.0 - smoothstep(1.04, 1.08, diag)) * 0.65;
    col = mix(col, vec3(0.99, 0.98, 0.95), sheen * 0.42);
    col *= mix(0.86, 1.0, smoothstep(0.0, 0.15, vUv.y));
  } else if (uKind > 3.5 && uKind < 4.5) {
    // 4: 远景低矮柔和城市天际线（空气透视融入夕阳薄雾，不抢主体也不挡晚霞）
    col = mix(uColB, uColA, smoothstep(0.0, 0.92, vUv.y));
    vec2 wg = vUv * vec2(8.0, 16.0);
    float cell = eh21(floor(wg) + floor(vLocal.x * 5.0));
    vec2 f = abs(fract(wg) - 0.5);
    float wBox = step(f.x, 0.18) * step(f.y, 0.16) * step(0.91, cell) * smoothstep(0.22, 0.40, vUv.y) * step(vUv.y, 0.85);
    col = mix(col, vec3(1.0, 0.86, 0.62), wBox * 0.32);
    // 顶部与空气透视薄雾柔和融合
    col = mix(col, vec3(0.96, 0.73, 0.58), smoothstep(0.35, 1.0, vUv.y) * 0.28);
  }
  col = stylizeEnv(col, vUv * 4.2, uKind > 3.5 ? 0.55 : 0.18, uArt, uDark);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export function createPhotoSceneEngine({ renderer, scene }) {
  const artU = { value: 0 };
  const sceneU = { value: 0 };
  const lightU = { value: new THREE.Vector3(-0.45, 0.75, 0.55) };
  const hasShadowU = { value: 0 };
  const shadowVP = new THREE.Matrix4();
  const shadowVPInv = new THREE.Matrix4();
  const shadowColU = { value: new THREE.Vector3(0.22, 0.20, 0.22) };
  const shadowStrU = { value: 0.44 };
  const contactStrU = { value: 0.58 };

  const SHADOW_RES = 512;
  let shadowRT = null;
  function ensureShadowRT() {
    if (shadowRT) return shadowRT;
    shadowRT = new THREE.WebGLRenderTarget(SHADOW_RES, SHADOW_RES, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
    shadowRT.depthTexture = new THREE.DepthTexture(SHADOW_RES, SHADOW_RES);
    shadowRT.depthTexture.type = THREE.UnsignedIntType;
    shadowRT.depthTexture.minFilter = THREE.NearestFilter;
    shadowRT.depthTexture.magFilter = THREE.NearestFilter;
    return shadowRT;
  }

  const stageGroup = new THREE.Group();
  stageGroup.name = '__photoStage';
  stageGroup.visible = false;
  stageGroup.userData.__photoScene = true;

  // 1) 3D 天穹
  const skyMat = new THREE.ShaderMaterial({
    name: 'photo-sky',
    uniforms: { uScene: sceneU, uArt: artU },
    vertexShader: SKY_VS,
    fragmentShader: SKY_FS,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(22, 32, 20), skyMat);
  skyDome.renderOrder = -20;
  skyDome.frustumCulled = false;
  stageGroup.add(skyDome);

  // 2) 3D 物理地板（y = -0.0012）
  const floorMat = new THREE.ShaderMaterial({
    name: 'photo-floor',
    uniforms: {
      uScene: sceneU,
      uArt: artU,
      uHasShadow: hasShadowU,
      tShadow: { value: null },
      tShadowD: { value: null },
      uShadowVP: { value: shadowVP },
      uShadowVPInv: { value: shadowVPInv },
      uShadowCol: shadowColU,
      uShadowStr: shadowStrU,
      uContactStr: contactStrU,
      uShadowRes: { value: SHADOW_RES },
    },
    vertexShader: FLOOR_VS,
    fragmentShader: FLOOR_FS,
    side: THREE.FrontSide,
  });
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -0.0012;
  floorMesh.renderOrder = -10;
  stageGroup.add(floorMesh);

  const mkArchMat = (colA, colB, { kind = 0, dark = 0, transparent = false, side = THREE.FrontSide, depthWrite = true, additive = false } = {}) => new THREE.ShaderMaterial({
    name: 'photo-arch',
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

  // 各场景 3D 空间道具组
  const groups = {};
  const addPropGroup = id => { const g = new THREE.Group(); g.visible = false; stageGroup.add(g); groups[id] = g; return g; };

  // A. 暖光影棚（studio）：极简无缝弧形背景，留白纯澈
  addPropGroup('studio');

  // B. 阳光练舞室（dancehall）：后墙 + 落地大镜墙 + 金属镜框 + 木质把杆 + 踢脚线
  {
    const g = addPropGroup('dancehall');
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(18, 5.2), mkArchMat('#f5efe6', '#dfd6c8', { kind: 1 }));
    wall.position.set(0, 2.6, -3.45);
    g.add(wall);
    // 踢脚线
    const baseBoard = new THREE.Mesh(new THREE.BoxGeometry(18, 0.14, 0.04), mkArchMat('#d2b08a', '#b38e68'));
    baseBoard.position.set(0, 0.07, -3.42);
    g.add(baseBoard);
    // 落地镜面 + 极简深灰铝框
    const mirror = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.55), mkArchMat('#e5edf2', '#cbd6df', { kind: 2 }));
    mirror.position.set(0, 1.44, -3.41);
    g.add(mirror);
    const frameM = mkArchMat('#635a53', '#49423d');
    for (const [w, h, x, y] of [
      [5.72, 0.055, 0, 2.74], [5.72, 0.055, 0, 0.16],
      [0.055, 2.62, -2.83, 1.45], [0.055, 2.62, 2.83, 1.45],
      [0.028, 2.56, -0.94, 1.45], [0.028, 2.56, 0.94, 1.45],
    ]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.045), frameM);
      bar.position.set(x, y, -3.40);
      g.add(bar);
    }
    // 练习木把杆
    const barreMat = mkArchMat('#cfa67a', '#a87d55');
    const barre = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 5.6, 12), barreMat);
    barre.rotation.z = Math.PI / 2;
    barre.position.set(0, 0.96, -3.26);
    g.add(barre);
    for (const bx of [-2.2, 0, 2.2]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.16), frameM);
      br.position.set(bx, 0.96, -3.34);
      g.add(br);
    }
  }

  // C. 日落天台（rooftop）：女儿墙 + 顶沿石板 + 双横杠金属栏杆 + 远景城市天际线剪影
  {
    const g = addPropGroup('rooftop');
    const wallM = mkArchMat('#b79b93', '#7f6e78');
    const capM = mkArchMat('#cfaea3', '#947d82');
    const railM = mkArchMat('#564b5d', '#373041');
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(16, 0.68, 0.24), wallM);
    parapet.position.set(0, 0.34, -3.25);
    g.add(parapet);
    const coping = new THREE.Mesh(new THREE.BoxGeometry(16.1, 0.06, 0.30), capM);
    coping.position.set(0, 0.71, -3.25);
    g.add(coping);
    // 金属安全栏杆（高至 1.15m）
    for (const ry of [0.95, 1.15]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(16, 0.028, 0.032), railM);
      rail.position.set(0, ry, -3.25);
      g.add(rail);
    }
    for (let x = -7.2; x <= 7.21; x += 1.8) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.44, 0.034), railM);
      post.position.set(x, 0.94, -3.25);
      g.add(post);
    }
    // 远景城市天际线剪影（低矮远景，在女儿墙外衬托绚丽晚霞与夕阳，不遮挡天空）
    const cityM1 = mkArchMat('#947486', '#695572', { kind: 4 });
    const cityM2 = mkArchMat('#b08389', '#7f6277', { kind: 4 });
    const towers = [
      [-12.0, 2.4, 2.2, -16.2, 0], [-9.4, 3.1, 1.8, -16.8, 1], [-7.2, 2.0, 1.7, -15.6, 0],
      [-5.1, 2.8, 1.6, -17.0, 1], [-3.1, 1.9, 1.6, -15.8, 0], [-1.0, 2.5, 1.9, -16.6, 1],
      [1.3, 1.8, 1.7, -15.9, 0], [3.4, 2.9, 1.6, -17.1, 1], [5.5, 2.2, 1.8, -16.0, 0],
      [7.8, 3.2, 1.9, -16.7, 1], [10.3, 2.3, 2.1, -15.8, 0],
    ];
    for (const [tx, th, tw, tz, layer] of towers) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(tw, th, 1.2), layer ? cityM2 : cityM1);
      b.position.set(tx, th * 0.5 - 1.55, tz);
      g.add(b);
    }
  }

  // D. 街头球场（court）：球场金属立柱 + 轻透铁丝网围栏 + 右侧远景极简篮板剪影
  {
    const g = addPropGroup('court');
    const poleM = mkArchMat('#637382', '#424e5b');
    const fence = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.8), mkArchMat('#5e6d7a', '#485562', { kind: 3, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    fence.position.set(0, 1.4, -4.2);
    g.add(fence);
    const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 16, 8), poleM);
    topRail.rotation.z = Math.PI / 2;
    topRail.position.set(0, 2.8, -4.2);
    g.add(topRail);
    for (let x = -7.5; x <= 7.51; x += 2.5) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.85, 8), poleM);
      post.position.set(x, 1.425, -4.2);
      g.add(post);
    }
    // 远景右侧极简篮球架点题（偏离中心，不压人物）
    const hoopStand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.1, 0.14), poleM);
    hoopStand.position.set(2.85, 1.55, -4.45);
    g.add(hoopStand);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.88, 0.05), mkArchMat('#f4f2ee', '#d8dde3'));
    board.position.set(2.85, 2.95, -4.18);
    g.add(board);
    const innerSq = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.36, 0.056), mkArchMat('#d86048', '#b54a36'));
    innerSq.position.set(2.85, 2.83, -4.18);
    g.add(innerSq);
  }

  // E. 聚光舞台（stage）：顶部柔和体积聚光锥 + 远处深邃剧场幕布垂褶
  {
    const g = addPropGroup('stage');
    const cone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 2.15, 4.6, 32, 1, true),
      mkArchMat('#ffe4c4', '#ffe4c4', { kind: 5, dark: 1, transparent: true, depthWrite: false, side: THREE.DoubleSide, additive: true }),
    );
    cone.position.set(0.25, 2.3, 0.55);
    cone.rotation.z = -0.08;
    cone.rotation.x = -0.18;
    cone.renderOrder = 6;
    g.add(cone);
    // 后方极暗舞台立柱/幕布剪影
    const drMat = mkArchMat('#1c2030', '#10131e', { dark: 1 });
    for (const dx of [-5.2, -3.9, 3.9, 5.2]) {
      const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 6.2, 12), drMat);
      drape.position.set(dx, 3.1, -4.6);
      g.add(drape);
    }
  }

  // F. 静谧画室（gallery）：极简建筑圆拱门展墙 + 内景深壁龛 + 柔光墙面（拱顶清晰入画）
  {
    const g = addPropGroup('gallery');
    const wallM = mkArchMat('#f4f2ec', '#ddd9d0');
    const innerM = mkArchMat('#e7e3da', '#cbc6bc');
    const archW = 2.05, archH = 1.28;
    const shape = new THREE.Shape();
    shape.moveTo(-10, 0); shape.lineTo(10, 0); shape.lineTo(10, 5.6); shape.lineTo(-10, 5.6); shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-archW / 2, 0);
    hole.lineTo(-archW / 2, archH);
    hole.absarc(0, archH, archW / 2, Math.PI, 0, true);
    hole.lineTo(archW / 2, 0);
    hole.closePath();
    shape.holes.push(hole);
    const wallGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.38, bevelEnabled: false, curveSegments: 32 });
    const archWall = new THREE.Mesh(wallGeo, wallM);
    archWall.position.set(0, 0, -4.45);
    g.add(archWall);
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(8, 5.6), innerM);
    backWall.position.set(0, 2.8, -6.1);
    g.add(backWall);
  }

  // 缓存画纸/画布精细纹理（用于 2D 合成层统一画面媒材感，避免每次拍照重新像素循环）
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
      if (artStyle === 'watercolor') {
        // 冷压水彩棉纸微凹凸（低频云团 + 细腻纤维）
        const n1 = vn(x * 0.14, y * 0.14) * 0.58 + vn(x * 0.36, y * 0.36) * 0.42;
        const v = 240 + (n1 - 0.5) * 26;
        r = v + 2; gr = v; bl = v - 4; a = dark ? 24 : 74;
      } else if (artStyle === 'oil') {
        // 细腻有机亚麻帆布编织纹（克制不抢画面）
        const jx = (vn(x * 0.08, y * 0.08) - 0.5) * 1.8;
        const jy = (vn(x * 0.08 + 13, y * 0.08 + 7) - 0.5) * 1.8;
        const wx = 0.5 + 0.5 * Math.sin((x + jx) * 1.05);
        const wy = 0.5 + 0.5 * Math.sin((y + jy) * 1.05);
        const wv = (wx + wy) * 0.28 + (wx * wy) * 0.44;
        const v = 240 + (wv - 0.5) * 16 + (hash(x, y) - 0.5) * 6;
        r = v + 2; gr = v; bl = v - 3; a = dark ? 22 : 48;
      } else if (artStyle === 'gouache') {
        // 细腻哑光水粉卡纸粉感
        const n1 = vn(x * 0.24, y * 0.24) * 0.55 + hash(x, y) * 0.45;
        const v = 242 + (n1 - 0.5) * 24;
        r = v + 1; gr = v; bl = v - 2; a = dark ? 22 : 66;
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

  /**
   * 准备一次 3D 物理场景拍摄：
   * 1) 按相机水平朝向对齐 3D 舞台（永不挡镜头）
   * 2) 计算真实世界主光方向 -> 同步到人物着色器（光照、地反光、轮廓背光）
   * 3) 若开启物理投影，用正交阴影相机采集人物精确剪影+高度
   * 4) 挂载 3D 场景组到主场景，返回 restore() 钩子在渲染结束后还原一切
   */
  function begin({ sceneId, artIdx, cam, center, radius = 1.1, shadow = true, toonCtrl }) {
    const cfg = PHOTO_SCENE_MAP[sceneId];
    if (!cfg || cfg.sceneIdx < 0) return null;

    artU.value = artIdx;
    sceneU.value = cfg.sceneIdx;
    shadowColU.value.set(...cfg.shadowCol);
    shadowStrU.value = cfg.shadowStr;
    contactStrU.value = cfg.contactStr;

    // 1) 相机水平朝向：让舞台 +Z 指向相机，-Z 指向背景（360° 永不穿帮）
    const dx = cam.position.x - center.x;
    const dz = cam.position.z - center.z;
    const yaw = (dx * dx + dz * dz) > 1e-5 ? Math.atan2(dx, dz) : 0;

    stageGroup.position.set(center.x, 0, center.z);
    stageGroup.rotation.set(0, yaw, 0);
    stageGroup.visible = true;
    for (const [id, grp] of Object.entries(groups)) grp.visible = (id === sceneId);
    stageGroup.updateMatrixWorld(true);

    // 2) 计算世界空间主光方向，并同步到当前导出相机视空间（确保人物受光与投影 100% 物理一致）
    const worldLight = new THREE.Vector3(...cfg.lightLocal).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const camRotInv = new THREE.Matrix3().setFromMatrix4(cam.matrixWorldInverse);
    const viewLight = worldLight.clone().applyMatrix3(camRotInv).normalize();
    const viewUp = new THREE.Vector3(0, 1, 0).applyMatrix3(camRotInv).normalize();
    lightU.value.copy(viewLight);

    toonCtrl?.setSceneLighting?.({
      light: viewLight,
      upDir: viewUp,
      keyCol: cfg.keyCol,
      ambTint: cfg.ambTint,
      bounceCol: cfg.bounceCol,
      rimCol: cfg.rimCol,
      rimDir: cfg.rimDir,
      paperBg: false,
    });

    // 3) 采集人物真实物理投影（隐藏舞台本身，暂停描边 pass，只拍人物真实蒙皮+DQS+换装+头发）
    if (shadow) {
      const rt = ensureShadowRT();
      const halfS = Math.max(2.35, Math.min(4.2, radius * 1.85));
      const sCam = new THREE.OrthographicCamera(-halfS, halfS, halfS, -halfS, 0.2, 18.0);
      const sLight = worldLight.clone();
      if (sLight.y < 0.34) { sLight.y = 0.34; sLight.normalize(); }
      const focusY = Math.max(0.35, center.y * 0.7);
      sCam.position.set(center.x + sLight.x * 7.5, focusY + sLight.y * 7.5, center.z + sLight.z * 7.5);
      sCam.lookAt(center.x, focusY, center.z);
      sCam.updateMatrixWorld(true);
      sCam.updateProjectionMatrix();
      shadowVP.multiplyMatrices(sCam.projectionMatrix, sCam.matrixWorldInverse);
      shadowVPInv.copy(shadowVP).invert();

      const prevBg = scene.background;
      const prevTgt = renderer.getRenderTarget();
      const prevCC = renderer.getClearColor(new THREE.Color());
      const prevCA = renderer.getClearAlpha();
      const prevOL = toonCtrl?.outlineMode?.() === 'ss' ? window.__ssOutline?.enabled : null;
      if (prevOL) toonCtrl?.setOutline?.(false);

      stageGroup.visible = false;
      scene.background = null;
      renderer.setClearColor(0, 0);
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, sCam);

      renderer.setRenderTarget(prevTgt);
      renderer.setClearColor(prevCC, prevCA);
      scene.background = prevBg;
      if (prevOL) toonCtrl?.setOutline?.(true);

      floorMat.uniforms.tShadow.value = rt.texture;
      floorMat.uniforms.tShadowD.value = rt.depthTexture;
      hasShadowU.value = 1;
      stageGroup.visible = true;
    } else {
      hasShadowU.value = 0;
    }

    if (stageGroup.parent !== scene) scene.add(stageGroup);

    return function restore() {
      stageGroup.visible = false;
      if (stageGroup.parent === scene) scene.remove(stageGroup);
      toonCtrl?.setSceneLighting?.(null);
    };
  }

  /**
   * 2D 后期润色：叠合画材纸纹/画布肌理 + 柔和电影级暗角
   */
  function postFinish(g, w, renH, { sceneId, artStyle }) {
    const cfg = PHOTO_SCENE_MAP[sceneId];
    if (!cfg || cfg.sceneIdx < 0) return;
    if (artStyle !== 'cel') {
      const tex = getPaperPattern(artStyle, cfg.dark);
      g.save();
      g.globalCompositeOperation = cfg.dark ? 'soft-light' : 'multiply';
      g.fillStyle = g.createPattern(tex, 'repeat');
      g.fillRect(0, 0, w, renH);
      g.restore();
    }
    // 极克制的画廊氛围暗角
    const vig = g.createRadialGradient(w * 0.5, renH * 0.46, Math.min(w, renH) * 0.40, w * 0.5, renH * 0.5, Math.max(w, renH) * 0.80);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, cfg.dark ? 'rgba(4,6,12,0.36)' : (sceneId === 'rooftop' ? 'rgba(42,20,24,0.12)' : 'rgba(28,22,16,0.09)'));
    g.fillStyle = vig;
    g.fillRect(0, 0, w, renH);
  }

  return { begin, postFinish, scenes: PHOTO_SCENES };
}
