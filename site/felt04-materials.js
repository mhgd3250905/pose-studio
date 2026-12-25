// Seam-Fusing Material Suite for Next 04 independent mannequin.
// Exploits Next 04's shared continuous joint normal field (light04 + hipNap04 + SPLIT_SHOULDER)
// across 4 matte/soft-boundary materials so overlapping 9+30 shells visually fuse into one body:
//   0: wool-felt     (手工毛毡 · 精修版：三平面毛纹 + 均匀洗牌微纤维，保留温暖手作绒晕)
//   1: flocked-suede (麂皮植绒：0 毛丝开销、细腻短绒肌理 + 柔和丝绒掠射光，浅底层次极稳)
//   2: sculpt-clay   (素烧陶泥：0 毛丝开销、哑光矿砂微粒 + 包裹漫反射，如手捏融接泥坯)
//   3: soft-wax      (柔雾软蜡：0 毛丝开销、磨砂半透蜡质 + 次表面暖色透光散射，润泽消缝)

import * as THREE from './vendor/three.module.min.js';

export const FELT04_MATERIALS = Object.freeze([
  { id: 'wool-felt',     mode: 0, name: '手工毛毡', short: '毛毡',   usesPile: true,  color: 0xf5f0e8, sub: '米白原毛多孔针毡与蓬松卷曲飞毛（经典默认）', sw: 'linear-gradient(135deg,#fcfaf6 0%,#efe8dd 58%,#c6bcb0 100%)' },
  { id: 'flocked-suede', mode: 1, name: '麂皮植绒', short: '植绒',   usesPile: false, color: 0xe5cbb0, sub: '细腻短绒丝绒掠射光，零长毛丝开销、60fps 丝滑', sw: 'linear-gradient(135deg,#f4e5d4 0%,#d7b593 58%,#8d6a4c 100%)' },
  { id: 'sculpt-clay',   mode: 2, name: '素烧陶泥', short: '陶泥',   usesPile: false, color: 0xddd0be, sub: '哑光矿砂颗粒与包裹漫反射，重叠如手捏泥坯融接', sw: 'linear-gradient(135deg,#eee4d6 0%,#cbbba6 58%,#7c6d5c 100%)' },
  { id: 'soft-wax',      mode: 3, name: '柔雾软蜡', short: '软蜡',   usesPile: false, color: 0xf0e1ce, sub: '次表面暖色散射与亲肤磨砂玉感，柔和吃掉接缝影', sw: 'linear-gradient(135deg,#fff3e4 0%,#ebc7a6 55%,#c47d5a 100%)' },
].map(Object.freeze));

export const FELT04_MAT_IDS = Object.freeze(FELT04_MATERIALS.map(m => m.id));
export const FELT04_MAT_MAP = Object.freeze(Object.fromEntries(FELT04_MATERIALS.map(m => [m.id, m])));

// Extensible tight-suit & mix-and-match solid-color body-surface apparel for Next 04
// (0 ms GPU uniform switching, zero clipping, works across all 4 seam-fusing materials
// including wool-felt's 1.24M 3D curly micro-strands!).
export const FELT04_SUITS = Object.freeze([
  { id: 'bare',      mode: 0, name: '原色素体', short: '素体',   defaultShoes: false, defaultFace: 'none', sub: '纯净无衣极简融接素体', sw: 'linear-gradient(135deg,#fcfaf6 0%,#efe8dd 62%,#c6bcb0 100%)' },
  { id: 'bruce-lee', mode: 1, name: '功夫连体', short: '李小龙', defaultShoes: true,  defaultFace: 'bead', sub: '明黄经典连体功夫服 · 黑侧杠与前中拉链（可配功夫跑鞋与豆豆眼）', sw: 'linear-gradient(135deg,#f6cd2a 0%,#e6b012 58%,#1a1b22 58%,#1a1b22 72%,#f6cd2a 72%)' },
].map(Object.freeze));

export const FELT04_SUIT_IDS = Object.freeze(FELT04_SUITS.map(s => s.id));
export const FELT04_SUIT_MAP = Object.freeze(Object.fromEntries(FELT04_SUITS.map(s => [s.id, s])));

export const FELT04_TOPS = Object.freeze([
  { id: 'none',         mode: 0, name: '无上装',   short: '无' },
  { id: 'short-sleeve', mode: 1, name: '贴身短袖', short: '短袖' },
  { id: 'long-sleeve',  mode: 2, name: '贴身长袖', short: '长袖' },
].map(Object.freeze));
export const FELT04_TOP_IDS = Object.freeze(FELT04_TOPS.map(t => t.id));
export const FELT04_TOP_MAP = Object.freeze(Object.fromEntries(FELT04_TOPS.map(t => [t.id, t])));

export const FELT04_BOTTOMS = Object.freeze([
  { id: 'none',       mode: 0, name: '无下装',   short: '无' },
  { id: 'shorts',     mode: 1, name: '贴身短裤', short: '短裤' },
  { id: 'long-pants', mode: 2, name: '贴身长裤', short: '长裤' },
].map(Object.freeze));
export const FELT04_BOTTOM_IDS = Object.freeze(FELT04_BOTTOMS.map(b => b.id));
export const FELT04_BOTTOM_MAP = Object.freeze(Object.fromEntries(FELT04_BOTTOMS.map(b => [b.id, b])));

export const FELT04_DEFAULT_TOP_COLOR = '#355c87';
export const FELT04_DEFAULT_BOTTOM_COLOR = '#282e38';

export const FELT04_TOP_SWATCHES = Object.freeze([
  { hex: '#2d333d', name: '炭黑' },
  { hex: '#355c87', name: '海蓝' },
  { hex: '#c2483c', name: '砖红' },
  { hex: '#396a52', name: '墨绿' },
  { hex: '#d89b28', name: '姜黄' },
  { hex: '#7a5b8c', name: '雾紫' },
  { hex: '#ebe6dd', name: '奶白' },
].map(Object.freeze));

export const FELT04_BOTTOM_SWATCHES = Object.freeze([
  { hex: '#282e38', name: '炭黑' },
  { hex: '#2f598a', name: '牛仔蓝' },
  { hex: '#8c765a', name: '卡其' },
  { hex: '#3f5746', name: '军绿' },
  { hex: '#6c3b38', name: '酒红' },
  { hex: '#5d6570', name: '岩灰' },
  { hex: '#dfd8cc', name: '米灰' },
].map(Object.freeze));

export const FELT04_FACE_IDS = Object.freeze(['none', 'bead']);

export function normalizeFelt04Suit(id) {
  const k = String(id || '').toLowerCase().trim();
  if (FELT04_SUIT_MAP[k]) return k;
  if (k === 'none' || k === 'naked' || k === 'nude' || k === 'default') return 'bare';
  if (k === 'dragon' || k === 'jumpsuit' || k === 'kungfu' || k === 'flow-dragon' || k === 'yellow') return 'bruce-lee';
  return 'bare';
}

export function normalizeFelt04Top(id) {
  const k = String(id || '').toLowerCase().trim();
  if (FELT04_TOP_MAP[k]) return k;
  if (k === 'short' || k === 'tee' || k === 'tshirt' || k === 't-shirt' || k === 'ss') return 'short-sleeve';
  if (k === 'long' || k === 'ls' || k === 'longsleeve' || k === 'sweater') return 'long-sleeve';
  return 'none';
}

export function normalizeFelt04Bottom(id) {
  const k = String(id || '').toLowerCase().trim();
  if (FELT04_BOTTOM_MAP[k]) return k;
  if (k === 'short' || k === 'knee-shorts' || k === 'half') return 'shorts';
  if (k === 'long' || k === 'pants' || k === 'trousers' || k === 'leggings' || k === 'tights') return 'long-pants';
  return 'none';
}

export function normalizeFelt04Hex(hex, fallback = '#355c87') {
  const raw = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return '#' + raw.toLowerCase();
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return '#' + raw.toLowerCase().split('').map(c => c + c).join('');
  }
  return fallback;
}

export function normalizeFelt04Face(id) {
  if (id === true) return 'bead';
  if (id === false || id === null || id === undefined) return 'none';
  const k = String(id).toLowerCase().trim();
  if (k === 'bead' || k === 'dot' || k === 'eyes' || k === 'simple' || k === 'on' || k === '1' || k === 'true') return 'bead';
  return 'none';
}

// Shared rest-mm GLSL body-surface apparel evaluator used identically by BOTH the 39 body
// surface meshes and wool-felt's 3D curly micro-strands (so dyed tops & bottoms grow
// matching colored wool fibers with zero clipping and 0 ms real-time color updates!).
export const FELT04_SUIT_GLSL = /* glsl */`
uniform float uFeltSuit;
uniform float uFeltTop;
uniform float uFeltBottom;
uniform vec3 uFeltTopCol;
uniform vec3 uFeltBottomCol;
uniform float uFeltPart;
uniform float uFeltShoes;
uniform float uFeltFace;
uniform float uFeltHasMouth;
uniform float uFeltCry;

float feltHash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float feltNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(feltHash3(i), feltHash3(i + vec3(1,0,0)), f.x),
        mix(feltHash3(i + vec3(0,1,0)), feltHash3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(feltHash3(i + vec3(0,0,1)), feltHash3(i + vec3(1,0,1)), f.x),
        mix(feltHash3(i + vec3(0,1,1)), feltHash3(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

vec3 evalFelt04Suit(vec3 pMm, vec3 nRest, vec3 skinCol, out float suitSeam, float feltFuzzEdge) {
  suitSeam = 0.0;
  // Fingers (uFeltPart == 4) always remain bare skin across all outfits!
  if (uFeltPart > 3.5) return skinCol;

  float edgeJitter = feltFuzzEdge > 0.5
    ? ((feltNoise3(pMm * 0.22) - 0.5) * 4.4 + (feltNoise3(pMm * 0.58) - 0.5) * 2.2)
    : 0.0;

  float ax = abs(pMm.x), y = pMm.y, z = pMm.z;
  float sx = pMm.x >= 0.0 ? 1.0 : -1.0;
  float yE = y + edgeJitter * 0.75;
  float zE = z + edgeJitter;
  float ankleCut = uFeltShoes > 0.5 ? 76.0 : 88.0;

  // Mode A: Custom Mix-and-Match Pure Solid-Color Fitted Apparel (Top x Bottom)
  if (uFeltSuit < 0.5) {
    if (uFeltTop < 0.5 && uFeltBottom < 0.5) return skinCol;

    float waistY = 978.0;
    float inTop = 0.0;
    float inBottom = 0.0;
    float seam = 0.0;

    // 1) Fitted Top: crew-neck short-sleeve (mid-upper-arm) or long-sleeve (wrist)
    if (uFeltTop > 0.5) {
      if (uFeltPart < 0.5) {
        // Core (torso/chest/back/shoulder socket): smooth curved U crew-neck -> beltline hem
        float frontDrop = smoothstep(-24.0, 55.0, z) * exp(-pow(ax / 72.0, 2.0));
        float crewY = 1478.0 - 34.0 * frontDrop;
        float underCrew = 1.0 - smoothstep(crewY - 2.2, crewY + 2.2, yE);
        float aboveWaist = smoothstep(waistY - 2.2, waistY + 2.2, yE);
        inTop = underCrew * aboveWaist;
        float collarRim = (1.0 - smoothstep(0.9, 3.0, abs(yE - crewY))) * 0.55;
        float collarRib = (1.0 - smoothstep(0.9, 2.8, abs(yE - (crewY - 9.5)))) * 0.28;
        float hemCrease = (1.0 - smoothstep(0.9, 3.2, abs(yE - waistY))) * 0.58;
        seam += (collarRim + collarRib + hemCrease) * inTop;
      } else if (uFeltPart < 1.5) {
        // Arm (UpperArm + Forearm): perpendicular sleeve cuff
        if (uFeltTop < 1.5) {
          // Short-sleeve: ends cleanly mid-upper-arm (alongArm = 148 mm, 117 mm above elbow)
          float alongArm = dot(vec3(ax - 180.0, y - 1396.0, z + 8.0), vec3(0.151, -0.988, -0.041));
          float alongE = alongArm - edgeJitter * 0.75;
          inTop = 1.0 - smoothstep(145.5, 150.5, alongE);
          float cuffCrease = (1.0 - smoothstep(0.9, 3.2, abs(alongE - 148.0))) * 0.50;
          seam += cuffCrease * inTop;
        } else {
          // Long-sleeve: ends cleanly at wrist (y = 892 mm), leaving palms & fingers bare
          inTop = smoothstep(890.0, 895.0, yE);
          float cuffCrease = (1.0 - smoothstep(0.9, 3.2, abs(yE - 906.0))) * 0.42;
          seam += cuffCrease * inTop;
        }
      }
    }

    // 2) Fitted Bottom: knee-length shorts (right above kneecap) or ankle-length long pants
    if (uFeltBottom > 0.5) {
      if (uFeltPart < 0.5) {
        // Core pelvis below beltline (y < 978)
        inBottom = 1.0 - smoothstep(waistY - 2.2, waistY + 2.2, yE);
        float waistCrease = (1.0 - smoothstep(0.9, 3.2, abs(yE - waistY))) * 0.58;
        seam += waistCrease * inBottom;
      } else if (uFeltPart > 1.5 && uFeltPart < 2.5) {
        // Thigh: shorts end perpendicular right above kneecap (~y=541 mm); long pants cover full thigh
        if (uFeltBottom < 1.5) {
          float alongLeg = dot(vec3(ax - 85.0, y - 910.0, z + 8.0), vec3(0.0456, -0.9980, 0.0432));
          float legE = alongLeg - edgeJitter * 0.75;
          inBottom = 1.0 - smoothstep(365.5, 370.5, legE);
          float hemCrease = (1.0 - smoothstep(0.9, 3.2, abs(legE - 368.0))) * 0.50;
          seam += hemCrease * inBottom;
        } else {
          inBottom = 1.0;
        }
      } else if (uFeltPart > 2.5 && uFeltPart < 3.5) {
        // Shin: completely bare in shorts mode (0 bleed on 135 deg squats!); ankle-cut in long pants
        if (uFeltBottom > 1.5) {
          inBottom = smoothstep(ankleCut - 2.4, ankleCut + 2.4, yE);
          float ankleCrease = (1.0 - smoothstep(0.9, 3.2, abs(yE - (ankleCut + 14.0)))) * 0.40;
          seam += ankleCrease * inBottom;
        }
      }
    }

    if (inTop < 0.002 && inBottom < 0.002) return skinCol;
    suitSeam = clamp(seam, 0.0, 1.0);
    // In wool-felt mode, gently lift dead-zero blacks to natural dyed charcoal wool so pore detail stays alive
    vec3 topCol = feltFuzzEdge > 0.5 ? max(uFeltTopCol, vec3(0.024, 0.023, 0.025)) : max(uFeltTopCol, vec3(0.014));
    vec3 botCol = feltFuzzEdge > 0.5 ? max(uFeltBottomCol, vec3(0.024, 0.023, 0.025)) : max(uFeltBottomCol, vec3(0.014));
    vec3 col = skinCol;
    col = mix(col, botCol, inBottom);
    col = mix(col, topCol, inTop);
    return col * (1.0 - 0.14 * suitSeam);
  }

  // Mode B: Classic Bruce Lee Kung Fu Jumpsuit (uFeltSuit == 1)
  if (uFeltSuit > 1.5) return skinCol;

  // Stand collar cut at mid-neck (dips slightly at front throat, slightly higher at nape)
  float collarY = 1502.0 - 9.0 * smoothstep(-18.0, 42.0, z);
  float underCollar = 1.0 - smoothstep(collarY - 2.4, collarY + 2.4, yE);

  // Clean sleeve cut at wrist (y = 892 mm) so BOTH palms AND all 30 fingers remain bare skin!
  float isArmZone = smoothstep(172.0, 188.0, ax) * smoothstep(600.0, 630.0, y) * (1.0 - smoothstep(1455.0, 1485.0, y));
  float aboveWrist = smoothstep(890.0, 895.0, yE);
  float armKeep = mix(1.0, aboveWrist, isArmZone);

  // Clean ankle cut (tucks slightly lower to y = 76 when wearing sneakers so zero bare sliver shows)
  float aboveAnkle = smoothstep(ankleCut - 2.5, ankleCut + 2.5, yE);

  // Exclude detached finger shells and head/neck above collar
  float inSuit = underCollar * armKeep * aboveAnkle;
  if (inSuit < 0.002) return skinCol;

  // In wool-felt mode, shift bright yellow slightly toward warm dyed merino ochre-gold so it
  // reads as real dyed wool rather than neon digital plastic!
  vec3 suitYellow = feltFuzzEdge > 0.5 ? vec3(0.76, 0.45, 0.036) : vec3(0.885, 0.525, 0.014);
  vec3 suitBlack  = feltFuzzEdge > 0.5 ? vec3(0.032, 0.030, 0.033) : vec3(0.020, 0.021, 0.026);

  // 1) Continuous unbroken shoulder-top -> rounded deltoid cap -> outer upper-arm -> full outer forearm stripe!
  float armZ = y >= 1134.0
    ? mix(-19.5, -6.5, smoothstep(1134.0, 1340.0, y))
    : (-19.0 + 38.0 * clamp((1134.0 - y) / 254.0, 0.0, 1.0));
  float outUp = max(0.0, nRest.x * sx) + max(0.0, nRest.y);
  float onShoulderCap = smoothstep(1345.0, 1380.0, y) * smoothstep(64.0, 80.0, ax) * smoothstep(0.28, 0.52, outUp);
  float onOuterArm = smoothstep(176.0, 192.0, ax) * smoothstep(0.22, 0.44, nRest.x * sx) * (1.0 - smoothstep(1455.0, 1480.0, y));
  float armRidge = clamp(onShoulderCap + onOuterArm, 0.0, 1.0) * smoothstep(892.0, 900.0, y);
  float armHalfW = mix(10.5, 12.2, smoothstep(900.0, 1380.0, y));
  float armStripe = (1.0 - smoothstep(armHalfW - 1.4, armHalfW + 1.4, abs(zE - armZ))) * armRidge;

  // 2) Continuous armpit -> outer torso/waist -> outer hip/thigh -> outer calf/ankle black stripe
  float flankZ = y >= 920.0
    ? (mix(-4.5, 6.0, smoothstep(920.0, 1120.0, y)) - 8.0 * smoothstep(1150.0, 1270.0, y))
    : (y >= 500.0
      ? mix(12.5, -4.5, smoothstep(500.0, 920.0, y))
      : (mix(1.0, 11.5, smoothstep(380.0, 500.0, y)) - 10.5 * exp(-pow((y - 300.0) / 95.0, 2.0))));
  float sideLat = smoothstep(0.34, 0.56, nRest.x * sx) * (1.0 - smoothstep(176.0, 190.0, ax));
  float sideMask = sideLat * (1.0 - smoothstep(1265.0, 1285.0, y)) * smoothstep(ankleCut, ankleCut + 10.0, y);
  float sideHalfW = mix(10.5, 13.0, smoothstep(150.0, 520.0, y));
  float sideStripe = (1.0 - smoothstep(sideHalfW - 1.4, sideHalfW + 1.4, abs(zE - flankZ))) * sideMask;

  // 3) Center-front full zipper + placket stitch lines + collar pull tab
  float onFront = smoothstep(0.36, 0.62, nRest.z) * smoothstep(18.0, 42.0, z);
  float zipSpan = smoothstep(940.0, 955.0, y) * (1.0 - smoothstep(collarY - 2.0, collarY + 1.0, y));
  float zipTrack = (1.0 - smoothstep(2.2, 3.4, ax)) * onFront * zipSpan;
  float zipPull = (1.0 - smoothstep(3.8, 5.2, ax)) * smoothstep(1456.0, 1460.0, y) * (1.0 - smoothstep(1472.0, 1476.0, y)) * onFront;
  float zipPlacket = (1.0 - smoothstep(0.8, 2.0, abs(ax - 9.0))) * onFront * zipSpan;

  // Subtle tailored collar hem, cuff hems & stripe borders
  float collarEdge = (1.0 - smoothstep(1.0, 3.5, abs(yE - collarY))) * 0.65;
  float collarBase = (1.0 - smoothstep(1.2, 3.8, abs(yE - (collarY - 26.0)))) * (1.0 - smoothstep(75.0, 105.0, ax)) * 0.45;
  float wristCuff = (1.0 - smoothstep(1.0, 3.5, abs(yE - 912.0))) * isArmZone * 0.45;
  float ankleHem = (1.0 - smoothstep(1.0, 3.5, abs(yE - (ankleCut + 16.0)))) * (1.0 - smoothstep(200.0, 240.0, y)) * 0.42;
  suitSeam = clamp(collarEdge + collarBase + wristCuff + ankleHem + zipPlacket * 0.42, 0.0, 1.0) * inSuit;

  float blackAmt = clamp(armStripe + sideStripe + zipTrack * 0.92 + zipPull, 0.0, 1.0);
  vec3 suitCol = mix(suitYellow, suitBlack, blackAmt) * (1.0 - 0.16 * suitSeam);
  return mix(skinCol, suitCol, inSuit);
}
`;

export function normalizeFelt04Material(id) {
  const k = String(id || '').toLowerCase().trim();
  if (FELT04_MAT_MAP[k]) return k;
  if (k === 'felt' || k === 'wool') return 'wool-felt';
  if (k === 'suede' || k === 'velvet' || k === 'flocked') return 'flocked-suede';
  if (k === 'clay' || k === 'bisque' || k === 'plaster') return 'sculpt-clay';
  if (k === 'wax' || k === 'silicone' || k === 'sss') return 'soft-wax';
  return 'wool-felt';
}

// Seamless 512x512 multi-channel hand-carded needle-felt micro-structure atlas:
//   R: coarse tangled wool-batt clumps & criss-cross matted yarn tufts (bump + texture)
//   G: needle-felting micro-dimples (hand-poked air cavities) & coarse porous hollows
//   B: fine raw-wool neps & contrasting heathered melange flecks
let sharedNapTex = null;
function getNapTexture() {
  if (sharedNapTex) return sharedNapTex;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  let seed = 12371;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  const bytes = new Uint8Array(512 * 512 * 4).fill(255);

  const wrapDraw = (x, y, margin, fn) => {
    for (const ox of [0, x < margin ? 512 : -512]) {
      for (const oy of [0, y < margin ? 512 : -512]) {
        if ((ox && x >= margin && x < 512 - margin) || (oy && y >= margin && y < 512 - margin)) continue;
        fn(x + ox, y + oy);
      }
    }
  };

  // Band 0 (R): Soft pillowy wool-batt cloud lumps + plush criss-cross carded yarn tufts
  g.fillStyle = '#7e7e7e'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 520; i++) {
    const x = rand() * 512, y = rand() * 512, r = 14 + rand() * 28;
    const bright = rand() < 0.55;
    wrapDraw(x, y, 44, (u, v) => {
      const grad = g.createRadialGradient(u, v, 0, u, v, r);
      grad.addColorStop(0, bright ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.20)');
      grad.addColorStop(1, 'rgba(128,128,128,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(u, v, r, 0, Math.PI * 2); g.fill();
    });
  }
  g.lineCap = 'round';
  for (let i = 0; i < 24000; i++) {
    const x = rand() * 512, y = rand() * 512, a = rand() * Math.PI * 2;
    const l = 7 + rand() * 22, dx = l * Math.cos(a), dy = l * Math.sin(a), k = (rand() - 0.5) * 1.3;
    g.lineWidth = 1.1 + rand() * 2.8;
    g.strokeStyle = rand() < 0.54 ? 'rgba(255,255,255,0.36)' : 'rgba(0,0,0,0.34)';
    wrapDraw(x, y, 40, (u, v) => {
      g.beginPath(); g.moveTo(u, v);
      g.quadraticCurveTo(u + dx * 0.5 + dy * k, v + dy * 0.5 - dx * k, u + dx, v + dy);
      g.stroke();
    });
  }
  let px = g.getImageData(0, 0, 512, 512).data;
  for (let i = 0; i < bytes.length; i += 4) bytes[i] = px[i];

  // Band 1 (G): Soft needle-felting hand-poked dimples & plush porous wool pockets
  g.fillStyle = '#929292'; g.fillRect(0, 0, 512, 512);
  // Medium tangled wool loops
  for (let i = 0; i < 6500; i++) {
    const x = rand() * 512, y = rand() * 512, a = rand() * Math.PI * 2;
    const l = 10 + rand() * 26, dx = l * Math.cos(a), dy = l * Math.sin(a), k = (rand() - 0.5) * 1.4;
    g.lineWidth = 1.6 + rand() * 3.4;
    g.strokeStyle = rand() < 0.58 ? 'rgba(255,255,255,0.30)' : 'rgba(0,0,0,0.26)';
    wrapDraw(x, y, 44, (u, v) => {
      g.beginPath(); g.moveTo(u, v);
      g.quadraticCurveTo(u + dx * 0.5 + dy * k, v + dy * 0.5 - dx * k, u + dx, v + dy);
      g.stroke();
    });
  }
  // Scattered soft needle-poke dimples (gentle porous pockets with puffed warm rims)
  for (let i = 0; i < 3000; i++) {
    const x = rand() * 512, y = rand() * 512, r = 2.2 + rand() * 5.0;
    wrapDraw(x, y, 14, (u, v) => {
      const grad = g.createRadialGradient(u, v, 0, u, v, r);
      grad.addColorStop(0.0, 'rgba(38,38,38,0.46)');
      grad.addColorStop(0.55, 'rgba(65,65,65,0.20)');
      grad.addColorStop(0.84, 'rgba(235,235,235,0.14)');
      grad.addColorStop(1.0, 'rgba(146,146,146,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(u, v, r, 0, Math.PI * 2); g.fill();
    });
  }
  px = g.getImageData(0, 0, 512, 512).data;
  for (let i = 0; i < bytes.length; i += 4) bytes[i + 1] = px[i];

  // Band 2 (B): Fine raw-wool neps & contrasting heathered melange flecks
  g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 42000; i++) {
    const x = rand() * 512, y = rand() * 512, a = rand() * Math.PI * 2;
    const l = 3 + rand() * 9, dx = l * Math.cos(a), dy = l * Math.sin(a), k = rand() - 0.5;
    g.lineWidth = 0.6 + rand() * 1.4;
    g.strokeStyle = rand() < 0.55 ? 'rgba(255,255,255,0.46)' : 'rgba(0,0,0,0.42)';
    wrapDraw(x, y, 18, (u, v) => {
      g.beginPath(); g.moveTo(u, v);
      g.quadraticCurveTo(u + dx * 0.5 + dy * k, v + dy * 0.5 - dx * k, u + dx, v + dy);
      g.stroke();
    });
  }
  // Tiny raw wool nep flecks (oatmeal & flax highlights)
  for (let i = 0; i < 2400; i++) {
    const x = rand() * 512, y = rand() * 512, r = 0.9 + rand() * 2.1;
    const col = rand() < 0.52 ? 'rgba(255,255,255,0.75)' : 'rgba(15,15,15,0.68)';
    wrapDraw(x, y, 8, (u, v) => {
      g.fillStyle = col;
      g.beginPath(); g.arc(u, v, r, 0, Math.PI * 2); g.fill();
    });
  }
  px = g.getImageData(0, 0, 512, 512).data;
  for (let i = 0; i < bytes.length; i += 4) bytes[i + 2] = px[i];

  const tile = new THREE.DataTexture(bytes, 512, 512);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.generateMipmaps = true;
  tile.magFilter = THREE.LinearFilter;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.needsUpdate = true;
  sharedNapTex = tile;
  return tile;
}

/**
 * Create a unified seam-fusing MeshStandardMaterial driven by shared uniforms
 * (`uFeltMode`, `uFeltBaseCol`) so switching between all 4 materials is instant (0 ms,
 * zero shader recompile) while keeping binding.js's vertex deformation & normal fusion intact.
 */
export function createSeamFusingMaterial(sharedUniforms, fuzz = 0.8, partId = 0) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  mat.vertexColors = true;
  const woolTex = getNapTexture();

  mat.onBeforeCompile = shader => {
    shader.uniforms.woolTex = { value: woolTex };
    shader.uniforms.amount = { value: fuzz };
    shader.uniforms.uFeltMode = sharedUniforms.uFeltMode;
    shader.uniforms.uFeltBaseCol = sharedUniforms.uFeltBaseCol;
    shader.uniforms.uFeltSuit = sharedUniforms.uFeltSuit;
    shader.uniforms.uFeltTop = sharedUniforms.uFeltTop;
    shader.uniforms.uFeltBottom = sharedUniforms.uFeltBottom;
    shader.uniforms.uFeltTopCol = sharedUniforms.uFeltTopCol;
    shader.uniforms.uFeltBottomCol = sharedUniforms.uFeltBottomCol;
    shader.uniforms.uFeltPart = { value: partId };
    shader.uniforms.uFeltShoes = sharedUniforms.uFeltShoes;
    shader.uniforms.uFeltFace = sharedUniforms.uFeltFace;

    shader.vertexShader = `varying vec3 woolP, woolN;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      woolP = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
      woolN = normal;
    `);

    shader.fragmentShader = `varying vec3 woolP, woolN;
      uniform sampler2D woolTex;
      uniform float amount;
      uniform float uFeltMode;
      uniform vec3 uFeltBaseCol;
      ${FELT04_SUIT_GLSL}
    ` + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 pRestMm = woolP * 1000.0;
        if (uFeltShoes > 0.5 && pRestMm.y < 76.0) discard;
        float isWoolMode = uFeltMode < 0.5 ? 1.0 : 0.0;
        float suitSeam = 0.0;
        vec3 baseTone = evalFelt04Suit(pRestMm, normalize(woolN), uFeltBaseCol, suitSeam, isWoolMode);
        diffuseColor.rgb *= baseTone;

        vec3 mixW = pow(abs(woolN), vec3(5.0));
        mixW /= max(dot(mixW, vec3(1.0)), 0.00001);

        float texScale = uFeltMode < 0.5 ? 2.65 : (uFeltMode < 1.5 ? 4.85 : (uFeltMode < 2.5 ? 6.6 : 8.2));
        vec3 u = woolP * texScale;
        vec3 nap = mixW.x * texture2D(woolTex, u.yz, -0.55).rgb +
                   mixW.y * texture2D(woolTex, u.xz, -0.55).rgb +
                   mixW.z * texture2D(woolTex, u.xy, -0.55).rgb;
        vec3 uMac = woolP * 1.12;
        vec3 napMac = mixW.x * texture2D(woolTex, uMac.yz, -0.25).rgb +
                      mixW.y * texture2D(woolTex, uMac.xz, -0.25).rgb +
                      mixW.z * texture2D(woolTex, uMac.xy, -0.25).rgb;

        float pile = dot(nap - 0.5, vec3(0.45, 0.26, 0.29));
        float woolBatt = napMac.r - 0.5;
        // Medium-scale (1.5-3.5 cm) carded wool-batt melange clouds break up uniform CG cylinder shading!
        float macroCloud = (feltNoise3(pRestMm * 0.042) - 0.5) * 0.65 + (feltNoise3(pRestMm * 0.095) - 0.5) * 0.35;
        float woolTangle = nap.r - 0.5;
        float woolPore = smoothstep(0.46, 0.14, nap.g);
        float woolNep = nap.b - 0.5;
        // Plush pillowy wool-batt height field (favors soft cloud lumps over sharp stony micro-ridges!)
        float woolHeight = 0.42 * macroCloud + 0.50 * woolBatt + 0.38 * woolTangle - 0.34 * woolPore + 0.16 * woolNep;

        if (uFeltMode < 0.5) {
          // 0: Plush Hand-Needle-Felted Raw Ivory Wool — clean milky off-white melange & soft pores
          float tuftVal = 1.0 + amount * (woolTangle * 0.25 + woolBatt * 0.16 + macroCloud * 0.11 + woolNep * 0.18);
          // Natural undyed milk-ivory to pale oatmeal melange (clean off-white, zero yellow straw cast!)
          vec3 melangeTint = mix(
            vec3(0.935, 0.910, 0.880),
            vec3(1.045, 1.038, 1.022),
            clamp(0.5 + woolNep * 1.15 + woolBatt * 0.55 + macroCloud * 0.85, 0.0, 1.0)
          );
          diffuseColor.rgb *= tuftVal * melangeTint * (1.0 - 0.14 * woolPore);
        } else if (uFeltMode < 1.5) {
          // 1: Flocked Suede (fine dense tactile micro-nap)
          diffuseColor.rgb *= 1.0 + pile * 0.20;
        } else if (uFeltMode < 2.5) {
          // 2: Matte Sculpting Clay / Bisque stoneware (subtle warm mineral micro-speckle)
          float grain = (nap.b - 0.5) * 0.16 + (nap.r - 0.5) * 0.06;
          diffuseColor.rgb *= 1.0 + grain;
        } else {
          // 3: Soft Matte Wax / Frosted Silicone (ultra-fine silk micro-tooth)
          diffuseColor.rgb *= 1.0 + (nap.b - 0.5) * 0.055;
        }

        // Subtle handmade warmth when expressions are shown: rosy speckled hand-felted wool cheeks
        // & cozy warm nose-tip blush (no static brow/mouth ghost shadows since 03 brows & mouths are dynamic!)
        if (uFeltFace > 0.5 && pRestMm.y > 1555.0 && pRestMm.z > 62.0) {
          // Warm, unmistakable hand-felted speckled dusty-peach/terracotta rosy wool cheeks!
          float cheekD = length(vec2((abs(pRestMm.x) - 36.5) / 17.0, (pRestMm.y - 1622.0) / 12.5));
          float cheekMask = pow(clamp(1.0 - cheekD, 0.0, 1.0), 1.45) * smoothstep(70.0, 84.0, pRestMm.z);
          float tuftSpeck = uFeltMode < 0.5
            ? clamp(0.74 + (nap.r - 0.5) * 1.05 + (nap.b - 0.5) * 0.72 - 0.16 * woolPore, 0.30, 1.28)
            : 0.80;
          vec3 rosyWool = vec3(0.84, 0.30, 0.24);
          diffuseColor.rgb = mix(diffuseColor.rgb, rosyWool, clamp(cheekMask * tuftSpeck * (uFeltMode < 0.5 ? 0.44 : 0.18), 0.0, 0.48));

          // Cozy warm hand-felted blush on the sculpted nose tip
          float noseD = length(vec3(pRestMm.x / 10.5, (pRestMm.y - 1628.0) / 9.2, (pRestMm.z - 107.0) / 10.0));
          float noseBlush = pow(clamp(1.0 - noseD, 0.0, 1.0), 1.8) * (uFeltMode < 0.5 ? 0.18 : 0.08);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.37, 0.28), noseBlush);
        }
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uFeltMode < 0.5) {
          // Mikkelsen unparametrized bump-from-height: physically breaks up smooth CG normals
          // across every coarse wool clump, tangled yarn ridge & needle-poke dimple!
          vec3 dPosX = dFdx(-vViewPosition);
          vec3 dPosY = dFdy(-vViewPosition);
          vec3 r1 = cross(dPosY, normal);
          vec3 r2 = cross(normal, dPosX);
          float det = dot(dPosX, r1);
          float dHx = dFdx(woolHeight);
          float dHy = dFdy(woolHeight);
          vec3 surfGrad = sign(det) * (dHx * r1 + dHy * r2);
          float absDet = abs(det);
          if (absDet > 1e-10) {
            float gLen = length(surfGrad);
            // Soft pillowy wool-batt relief (breaks smooth CG curvature WITHOUT dry cork/stucco ridges!)
            vec3 bumpStep = surfGrad * 0.0020;
            float maxStep = absDet * 0.34;
            if (gLen * 0.0020 > maxStep) bumpStep *= maxStep / (gLen * 0.0020);
            normal = normalize(absDet * normal - bumpStep);
          }
        }
      `)
      .replace('#include <opaque_fragment>', `
        vec3 nView = normalize(normal);
        vec3 vDir = normalize(vViewPosition);
        float ndv = clamp(dot(nView, vDir), 0.0, 1.0);
        float rimSoft = pow(1.0 - ndv, 2.45);

        if (uFeltMode < 0.5) {
          // 0: Plush Translucent Hand-Needle-Felted Ivory Wool — clean milky-ivory internal fleece
          // multi-scattering lifts bump valleys gently without adding yellow straw cast or rim fog!
          vec3 fleeceBounce = diffuseColor.rgb * vec3(0.215, 0.208, 0.198) * (1.0 - 0.13 * woolPore);
          vec3 warmSss = mix(diffuseColor.rgb, vec3(0.985, 0.965, 0.940), 0.25) * 0.042;
          outgoingLight = outgoingLight * 0.79 + fleeceBounce + warmSss;
          float clumpEdge = clamp(0.45 + 0.75 * woolTangle + 0.55 * woolBatt + 0.35 * macroCloud, 0.20, 1.35);
          vec3 matteEdgeCol = mix(diffuseColor.rgb * 0.94, vec3(0.98, 0.965, 0.945), 0.08);
          outgoingLight += amount * matteEdgeCol * rimSoft * clumpEdge * 0.08;
          outgoingLight += amount * max(woolTangle * 0.65 + woolNep * 0.35, 0.0) * 0.018;
        } else if (uFeltMode < 1.5) {
          // 1: Flocked Suede — strong velvety sheen melts overlapping shells without needing 3D strands
          float sheen = pow(1.0 - ndv, 2.05);
          vec3 sheenCol = mix(diffuseColor.rgb * 1.15, vec3(0.99, 0.93, 0.86), 0.42);
          outgoingLight = mix(outgoingLight, outgoingLight * 0.94 + diffuseColor.rgb * 0.08, 0.45);
          outgoingLight += sheenCol * sheen * (0.34 + 0.14 * pile);
          outgoingLight += max(pile, 0.0) * 0.018;
        } else if (uFeltMode < 2.5) {
          // 2: Sculpting Clay / Bisque — wrapped matte diffuse + gentle dusty chalky grazing edge
          float chalkRim = pow(1.0 - ndv, 3.0);
          vec3 clayBounce = diffuseColor.rgb * vec3(0.96, 0.92, 0.88);
          outgoingLight = outgoingLight * 0.93 + clayBounce * 0.11;
          outgoingLight += vec3(0.94, 0.90, 0.84) * chalkRim * 0.16;
        } else {
          // 3: Soft Wax / Frosted Silicone — analytic subsurface scattering (warm apricot terminator glow)
          vec3 keyDir = normalize(vec3(-0.52, 0.62, 0.58));
          float ndl = dot(nView, keyDir);
          // Warm subsurface bleed peaking right across the light-shadow terminator
          float termBand = exp(-4.8 * ndl * ndl);
          float backScatter = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.35) * (0.45 + 0.55 * smoothstep(-0.6, 0.4, -ndl));
          vec3 sssTint = vec3(0.96, 0.50, 0.31);
          outgoingLight = outgoingLight * 0.92 + diffuseColor.rgb * vec3(0.11, 0.085, 0.072);
          outgoingLight += diffuseColor.rgb * sssTint * termBand * 0.24;
          outgoingLight += mix(diffuseColor.rgb, vec3(1.0, 0.84, 0.72), 0.55) * backScatter * 0.30;
        }
        #include <opaque_fragment>
      `);
  };

  return mat;
}
