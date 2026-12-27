/* SS-B（2026-12-05 seam-shoe 候选）：+ v6j 鞋材质双面、背面暗色（见 applyToon 内 shoeMat）。
 * toon-r6（2026-11-16 腕部修复候选）= toon-r5 + 描边粗细把 WristBend 辅助骨折算回原手权重（模型 coach-v3r3-wristfix.glb）；其余逐字相同。
 toon-r5（v3r7-fx r4 改）：默认身体与头发均无边缘光/菲涅耳/第三阶深影，两阶平涂；?rim=1 回 r3 明暗；?ol=0 回 v3r6b 原样。
 toon-r5：同 toon-r4，仅发型 glb 改为 model/hair-v3r5.glb（v3r5 精修发型）。
 日漫三渲二皮肤 r4（?model=v3r3&skin=toon 时由 app.js 动态加载；r3 的超集）
 * 新增：?hair=spiky|mid|beanie|none（默认 none）发型，独立 glb（model/hair-v3r4.glb）刚性挂在 head 骨骼上，分区 hair/beanie，两阶明暗+描边
 *       ?outfit=default|mono|redblack（默认 default）配色预设，只改已有分区（上衣/裤/袜/鞋）颜色
 *       ?cap=<hex6> 毛线帽颜色、?hairc=black|brown 发色（可选）
 * 不加参数时与 toon-r3 完全一致（同一着色器、同一调色板，不加载发型 glb）。
 * - 硬色阶两段明暗 + 暖色阴影 + 硬边缘光（fwidth 抗锯齿）
 * - 反向外壳描边（#2b2230，沿法线外扩 0.0045 m，背面渲染）
 * - 按部位平涂：皮肤 / 上衣 / 裤 / 鞋（不用 v3 原顶点色）
 * - 脸：豆豆眼 + 等宽粗直眉（挂 head 骨骼），抹平鼻孔与人中 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { buildFaceRig, DEFAULT_FACE } from './face-expr.js';
import { DEFAULT_WARDROBE_COLORS, resolveSlotColor } from './wardrobe-palettes.js?v=next3';
import { panelFunctions, panelFinish } from './wardrobe-finish.js';
import { mediaFunctions, portrait } from './art-media.js';
import { ART_MODES, NEXT_ART_MODES, artIndex as ART_IDX, restoreArtId } from './art-catalog.js';
import { isNextStudio } from './studio-state.js';
import { HAIR_STYLES, HAIR_COLORS, CAP_COLORS, HAIR_STYLE_IDS, HAIRC, CAPC } from './hair-catalog.js';
import { hairFinish } from './hair-finish.js';
import { buzzFinish } from './hair-buzz.js';
import { streetFinish } from './hair-street.js';

const HAIR_ASSET = './model/hair-v5.glb';

const PAL = {
  base: ['#f7d9c4', '#3f6fd8', '#2b2f45', '#f3f1ee'],   // 皮肤 上衣 裤 鞋
  shade: ['#d99a8e', '#2a3f8f', '#1a1c2e', '#b9b3c4'],
};
const QS = new URLSearchParams(globalThis.document?.documentElement.dataset.viewer === 'true' ? '' : location.search);
// 配色预设：[皮肤, 上衣, 裤, 鞋] + 袜（袜原与鞋同色；袜是独立 primitive，单独给材质）+ 帽色
const OUTFITS = {
  default: { base: PAL.base, shade: PAL.shade, sock: null, cap: ['#d8343a', '#8e1d2c'] },
  mono: { base: ['#f7d9c4', '#f2f0ec', '#26242c', '#2a2830'], shade: ['#d99a8e', '#b6b0c2', '#121016', '#141219'], sock: ['#f2f0ec', '#b6b0c2'], cap: ['#2a2830', '#141219'] },
  redblack: { base: ['#f7d9c4', '#d8343a', '#26242c', '#d8343a'], shade: ['#d99a8e', '#8e1d2c', '#121016', '#8e1d2c'], sock: ['#26242c', '#121016'], cap: ['#26242c', '#121016'] },
};
// Solid fabrics for the independent wardrobe. Keep preset outfits unchanged.
const FABRIC = {
  tee: [1, '#fafafa', '#c8c9cb'],
  'box-tee': [1, '#fafafa', '#c8c9cb'],
  tank: [1, '#fafafa', '#c8c9cb'],
  shorts: [2, '#374256', '#242b3a'],
  joggers: [2, '#48576a', '#303b49'],
  'wide-pants': [2, '#706860', '#514a44'],
  'barrel-pants': [2, '#435369', '#2c394a'],
};
const SNEAKER_FABRIC = {
  'sneaker-upper': [3, '#ede9dd', '#c1bbae'],
  'sneaker-trim': [3, '#47586a', '#2e3845'],
  'sneaker-sole': [3, '#bd9364', '#85664c'],
};
const HAIR_PARAM = QS.get('hair');
const HAIR = HAIR_STYLE_IDS.includes(HAIR_PARAM) ? HAIR_PARAM : 'spiky';
const OUTFIT = OUTFITS[QS.get('outfit')] ? QS.get('outfit') : 'default';
const requestedArt = restoreArtId(QS.get('art'), isNextStudio);
const ART_INIT = ART_MODES.includes(requestedArt) ? requestedArt : 'cel';
// r2（v3r7-fx r2）：?ol=0 回到 v3r6b 原描边与原明暗（像素一致）；默认启用粗描边 + 三阶明暗 + 侧逆光边缘高光
const STYLE2 = QS.get('ol') !== '0';
// r4（v3r7-fx r4）：默认去掉身体/头发上所有边缘光、菲涅耳 rim、第三阶背光深影、裤子蓝灰线 → 干净两阶平涂（亮/暗硬边）；?rim=1 找回 r3 的明暗
const RIM = QS.get('rim') === '1';
const TSM = (() => { const v = QS.get('tsm'); return v != null && isFinite(+v) ? Math.max(0, Math.round(+v)) : 48; })();   // 明暗法线额外扩散迭代数（0=关）
const qn = (k, d) => (QS.has(k) && isFinite(+QS.get(k)) ? +QS.get(k) : d);
const OL2 = { frac: qn('olw', 0.0048), k: qn('olk', 0.5), refP11: 1 / Math.tan(15 * Math.PI / 180), refZ: 4.95, push: qn('olpush', 0.012),
  hand: 0.5, head: 0.7, shoe: 0.8, hair: 0.78, ink: '#2a1d33', hairInk: '#1a1430' };
const LINE = '#2b2230', LINE_W = 0.0045, FACE_INK = '#231c26', BG = '#f4efe6';
const SKIN = 0, SHIRT = 1, PANTS = 2, SHOE = 3;

// glb 里各 primitive 的来源（build-v3glb.mjs 的 geo.meshes 顺序）
const PRIM = ['Coach_Body', 'Coach_Shoe_Details', 'Coach_Sneakers', 'Coach_Soles', 'Coach_Training_Shorts', 'Mesh005', 'Mesh005_1', 'V2P_Base_Limbs', 'V3_Head_Neck_Torso_Shared_R26', 'V2P_Base_Hands'];
const SLEEVE_X = 0.305;  // 袖口（世界 |x|，T 字静止姿势）
const WAIST_Y = 1.0;     // 上衣下摆 / 裤腰

/* ---------- 着色器 ---------- */
export { OL2, smoothNormalsDual };
export const ART_NOISE = /* glsl */`
vec3 satBoost(vec3 c, float k) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return clamp(mix(vec3(l), c, k), 0.0, 1.0);
}
#ifndef ART_STYLE
#define ART_STYLE 0
#endif
#if ART_STYLE > 0
float h31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(h31(i), h31(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 0.0)), h31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(h31(i + vec3(0.0, 0.0, 1.0)), h31(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 1.0)), h31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z
  );
}
float fbm3(vec3 p) {
  return 0.65 * vnoise3(p) + 0.35 * vnoise3(p * 2.09 + vec3(13.1, 7.7, 5.3));
}
float h21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
#if ART_STYLE == 3 || ART_STYLE == 4
float hatchLine(vec2 sp, float ang, float period, float wobble, float fill) {
  float ca = cos(ang), sa = sin(ang);
  float u = (sp.x * ca + sp.y * sa) / period + wobble;
  float dist = abs(fract(u) - 0.5) * 2.0;
  float fw = max(fwidth(u) * 1.35, 0.07);
  return 1.0 - smoothstep(fill - fw, fill + fw, dist);
}
float formHatch(float coord, float freq, float wobble, float fill) {
  float u = coord * freq + wobble;
  float dist = abs(fract(u) - 0.5) * 2.0;
  float fw = max(fwidth(u) * 1.35, 0.07);
  return 1.0 - smoothstep(fill - fw, fill + fw, dist);
}
#endif
${mediaFunctions}
vec3 applyArtShading(vec3 alb, vec3 shc, vec3 n, vec3 geoN, vec3 v, float nl, vec3 objPos, vec3 keyCol, vec3 ambTint, vec3 bounceCol, vec3 upDir, vec3 rimCol, vec2 rimDir, int region) {
  float nv = abs(dot(n, v));
  float lum = dot(alb, vec3(0.2126, 0.7152, 0.0722));
  float pLum = sqrt(max(lum, 0.0));
  float downF = clamp(-dot(n, normalize(upDir)), 0.0, 1.0);
  float skyF = clamp(dot(n, normalize(upDir)), 0.0, 1.0);
  vec3 shBase = shc * ambTint;
  vec2 sp = gl_FragCoord.xy;

  #if ART_STYLE == 1
    // 1: 新海诚剧场版日漫
    float aB = max(fwidth(nl), 1e-4);
    float b1 = smoothstep(0.08 - aB, 0.08 + aB, nl);
    float b2 = smoothstep(-0.36 - aB, -0.36 + aB, nl);
    float bSpec = smoothstep(0.68 - aB, 0.68 + aB, nl);
    vec3 sunLit = satBoost(alb * 1.10, 1.24) * mix(vec3(1.06, 1.01, 0.92), keyCol * vec3(1.07, 1.01, 0.93), 0.80);
    sunLit = mix(sunLit, vec3(0.98, 0.94, 0.84), bSpec * 0.16 * smoothstep(0.25, 0.88, pLum));
    vec3 skyShadow = mix(satBoost(shBase, 1.28) * vec3(0.70, 0.82, 1.28), vec3(0.09, 0.15, 0.42) * (0.28 + 0.72 * alb), 0.34);
    skyShadow *= mix(vec3(0.88, 0.92, 1.10), vec3(1.06, 1.02, 1.04), skyF);
    vec3 deepShadow = skyShadow * vec3(0.70, 0.74, 0.96);
    vec3 lit = mix(mix(deepShadow, skyShadow, b2), sunLit, b1);
    float sssT = (nl - 0.075) / 0.068;
    float sss = exp(-(sssT * sssT)) * smoothstep(0.22, 0.75, pLum);
    lit = mix(lit, satBoost(lit * vec3(1.26, 0.90, 0.74), 1.48), sss * 0.48);
    float fr = pow(1.0 - clamp(nv, 0.0, 1.0), 2.5);
    float aR = max(fwidth(fr), 1e-4);
    float rimCut = smoothstep(0.48 - aR, 0.48 + aR, fr);
    float lightSide = smoothstep(-0.18, 0.18, nl);
    vec3 rimTint = mix(vec3(0.55, 0.78, 1.0), vec3(1.0, 0.90, 0.64), lightSide);
    lit = mix(lit, clamp(lit * 0.45 + rimTint * 0.65, 0.0, 1.0), rimCut * mix(0.22, 0.56, lightSide));
    lit += alb * max(bounceCol, vec3(0.05, 0.038, 0.032)) * downF * (0.45 + 0.55 * (1.0 - b1));
    return clamp(lit, 0.0, 1.0);
  #elif defined(PAINT_MEDIA)
    return printColor(alb, shc, n, geoN, v, nl, objPos, keyCol, ambTint, upDir, rimCol, rimDir, region);
  #elif ART_STYLE == 4
    // 4: 学院派色纸炭笔素描（Charcoal & White Chalk on Toned Ingres Paper）
    float tooth = vnoise2(sp * 0.40) * 0.56 + vnoise2(sp * 1.02) * 0.44;
    float laid = 0.5 + 0.5 * sin(sp.y * 0.95 + (tooth - 0.5) * 1.1);
    float smudge = vnoise3(objPos * 3.2) * 0.65 + vnoise3(objPos * 7.4) * 0.35;
    float strokeTex = vnoise3(objPos * vec3(10.0, 4.5, 10.0));
    vec3 tonedPaper = vec3(0.48, 0.41, 0.335) * (0.94 + 0.09 * tooth) * (0.985 + 0.03 * laid);
    vec3 charcoal = vec3(0.008, 0.007, 0.008);
    vec3 whiteChalk = vec3(0.97, 0.94, 0.87);
    float nlS = nl + (smudge - 0.5) * 0.14;
    float coreT = (nlS + 0.02) / 0.24;
    float coreBand = exp(-(coreT * coreT));
    float shadowSide = 1.0 - smoothstep(-0.20, 0.28, nlS);
    float reflLight = smoothstep(-0.36, -0.84, nl) * 0.34 + downF * 0.20 * shadowSide;
    float darkLocal = 1.0 - smoothstep(0.18, 0.58, pLum);
    float charAmt = clamp(
      shadowSide * (0.64 - reflLight * 0.42) +
      coreBand * 0.54 +
      darkLocal * (0.80 - smoothstep(0.42, 0.86, nl) * 0.34),
      0.0, 0.99
    );
    float cCoord = dot(objPos, vec3(0.80, 0.60, 0.30));
    float charStroke = formHatch(cCoord, 19.0, (smudge - 0.5) * 0.7, 0.34) * coreBand * (1.0 - darkLocal * 0.6) * (0.55 + 0.45 * strokeTex);
    float paperBite = smoothstep(0.06, 0.88, tooth * 0.78 + strokeTex * 0.22 + charAmt * 0.48 - 0.18);
    float finalChar = clamp(charAmt * (0.74 + 0.32 * paperBite) + charStroke * 0.26, 0.0, 0.98);
    vec3 lit = mix(tonedPaper, charcoal, finalChar);
    float lightMask = smoothstep(0.20, 0.74, nlS) * smoothstep(0.24, 0.78, pLum);
    float hiPeak = smoothstep(0.50, 0.84, nl) * smoothstep(0.18, 0.70, pLum);
    float chalkGrain = smoothstep(0.12, 0.84, tooth * 0.70 + strokeTex * 0.30 + hiPeak * 0.40);
    float chalkAmt = clamp((lightMask * 0.74 + hiPeak * 0.58) * (0.60 + 0.40 * chalkGrain), 0.0, 0.96);
    float darkChalkRim = smoothstep(0.58, 0.88, nl) * darkLocal * smoothstep(0.32, 0.80, tooth) * 0.40;
    lit = mix(lit, whiteChalk, clamp(max(chalkAmt, darkChalkRim), 0.0, 0.96));
    return clamp(lit, 0.0, 1.0);
  #elif ART_STYLE == 5
    // 5: 写意人物水彩（参考图2 — 温润流畅大笔水彩湿块 + 大块利落干笔飞白（零细碎麻点）+ 赭石暖肤/普蓝暗影！）
    vec3 warp = vec3(
      fbm3(objPos * 1.8),
      fbm3(objPos * 1.8 + vec3(7.4, 3.1, 9.2)),
      fbm3(objPos * 1.8 + vec3(15.2, 11.7, 4.3))
    ) - 0.5;
    float wash = fbm3(objPos * 2.1 + warp * 1.35);
    // 低频宽大干笔飞白遮罩：产生图2牛仔裤/蓝衫上舒展连片的空白留白，绝不产生细碎颗粒噪点！
    float dryBroad = fbm3(objPos * 2.35 - warp * 1.15 + vec3(4.1, 9.3, 2.7));
    float gran = vnoise2(sp * 0.38) * 0.58 + vnoise2(sp * 0.98) * 0.42;
    float wNl = nl + (wash - 0.5) * 0.52 + (dryBroad - 0.5) * 0.16;
    float bLit = smoothstep(-0.14, 0.14, wNl);
    vec3 rawPaper = vec3(0.87, 0.855, 0.815) * (0.95 + 0.085 * gran);

    // 精准还原图2水彩人物设色：暖熟赭赤陶肤色 + 透明普蓝/靛青衣物 + 浓郁暗发 + 纯纸白衣配冷灰水彩影
    float isWhiteCloth = smoothstep(0.86, 0.95, pLum);
    float isHair = 1.0 - smoothstep(0.07, 0.16, pLum);
    float isSkin = smoothstep(0.58, 0.84, pLum) * (1.0 - isWhiteCloth) * smoothstep(0.06, 0.22, alb.r - alb.b);
    vec3 wcAlb = satBoost(alb, 1.28);
    // 皮肤转向图2标志性的透明暖赭石/赤陶水彩（充满阳光温润感）
    wcAlb = mix(wcAlb, wcAlb * vec3(1.04, 0.60, 0.36), isSkin * 0.78);
    // 深色裤装转向浓郁通透的靛蓝灰/普蓝灰水彩，而非发白灰水泥
    float isDarkCloth = (1.0 - smoothstep(0.16, 0.42, pLum)) * (1.0 - isHair);
    wcAlb = mix(wcAlb, wcAlb * vec3(0.76, 0.88, 1.28), isDarkCloth * 0.65);
    vec3 litWash = mix(mix(wcAlb * 1.08, rawPaper, mix(0.16, 0.05, isHair)), rawPaper, isWhiteCloth * 0.92);
    vec3 shWash = mix(
      satBoost(shBase, 1.24) * mix(vec3(0.58, 0.68, 1.18), vec3(0.92, 0.44, 0.26), isSkin * 0.82),
      vec3(0.42, 0.46, 0.55),
      isWhiteCloth * 0.86
    );
    // 细腻温润棉纸微吸色（柔和颗粒，无麻点）
    litWash = mix(rawPaper, litWash, 0.86 + 0.14 * smoothstep(0.10, 0.90, gran));
    shWash = mix(rawPaper * 0.76, shWash, 0.88 + 0.12 * smoothstep(0.10, 0.90, gran));
    vec3 lit = mix(shWash, litWash, bLit);

    // 图2「大块连片干笔飞白留白」：只在受光凸起面形成 1~2 块利落连片的原纸白，头发不发白！
    float sparkle = smoothstep(0.56, 0.67, dryBroad * 0.90 + gran * 0.10) * smoothstep(0.22, 0.64, wNl) * (1.0 - isHair * 0.92);
    lit = mix(lit, rawPaper * 1.03, sparkle * mix(0.84, 0.94, isWhiteCloth));

    // 水彩停笔积色水痕边（Backrun Ring）
    float wetT = (wNl - 0.02) / 0.068;
    float wetRing = exp(-(wetT * wetT)) * (0.72 + 0.28 * gran);
    lit = mix(lit, satBoost(lit * vec3(0.60, 0.62, 0.84), 1.58), wetRing * 0.56);
    lit *= (0.88 + 0.22 * wash);
    return clamp(lit, 0.0, 1.0);
  #elif ART_STYLE == 6
    // 6: 大师级厚涂油画（无描边 Impasto Oil）
    vec3 q = objPos * 5.8;
    vec3 flow = vec3(vnoise3(q * 0.45), vnoise3(q * 0.45 + 11.3), vnoise3(q * 0.45 + 23.7)) - 0.5;
    vec3 bp1 = (q + flow * 1.75) * vec3(1.0, 3.2, 1.0);
    vec3 bp2 = (q - flow * 1.35) * vec3(3.1, 0.92, 2.2) + vec3(4.1, 7.3, 2.9);
    float dab1 = vnoise3(bp1);
    float dab2 = vnoise3(bp2);
    float dab = mix(dab1, dab2, smoothstep(0.26, 0.74, vnoise3(q * 0.72)));
    float knife = floor(dab * 4.0 + 0.5) / 4.0;
    dab = mix(dab, knife, 0.54);
    float bristle = vnoise3(bp1 * vec3(4.5, 0.78, 4.5));
    float oNl = nl + (dab - 0.5) * 0.56 + (bristle - 0.5) * 0.14;
    float p1 = smoothstep(-0.34, -0.22, oNl);
    float p2 = smoothstep(0.02, 0.14, oNl);
    float p3 = smoothstep(0.42, 0.56, oNl);
    vec3 deepOil = satBoost(shBase, 1.34) * vec3(0.42, 0.52, 0.96);
    vec3 midSh = mix(shBase * 0.88, satBoost(shBase * vec3(1.16, 0.88, 0.76), 1.40), 0.62);
    vec3 midLit = satBoost(alb, 1.30) * mix(vec3(1.0), keyCol, 0.86);
    vec3 hiOil = mix(satBoost(alb, 1.18) * 1.24 * keyCol, vec3(1.0, 0.84, 0.52) * keyCol, 0.38);
    vec3 lit = mix(deepOil, midSh, p1);
    lit = mix(lit, midLit, p2);
    lit = mix(lit, hiOil, p3);
    float termT = (oNl - 0.06) / 0.16;
    float termBand = exp(-(termT * termT));
    lit = mix(lit, satBoost(lit * vec3(1.32, 0.86, 0.62), 1.58), termBand * 0.64 * smoothstep(0.14, 0.65, pLum));
    lit *= mix(vec3(0.84, 0.94, 1.18), vec3(1.18, 0.98, 0.79), dab2);
    float ridge = smoothstep(0.50, 0.86, bristle) * (0.35 + 0.65 * p2);
    lit *= 0.85 + 0.30 * dab;
    lit += mix(alb, vec3(1.0, 0.92, 0.72), 0.65) * ridge * 0.22 * (0.35 + 0.65 * p3);
    lit += alb * bounceCol * downF * (0.64 + 0.36 * (1.0 - p2));
    float jx = (vnoise2(sp * 0.09) - 0.5) * 1.8;
    float jy = (vnoise2(sp * 0.09 + 19.3) - 0.5) * 1.8;
    float wx = 0.5 + 0.5 * sin((sp.x + jx) * 1.02);
    float wy = 0.5 + 0.5 * sin((sp.y + jy) * 1.02);
    float weave = mix(wx, wy, 0.5) * 0.55 + (wx * wy) * 0.45;
    lit *= 0.972 + 0.052 * weave;
    return clamp(lit, 0.0, 1.0);
  #elif ART_STYLE == 8
    // 8: 复古海报水粉（无描边 Studio Ghibli / Vintage Poster Gouache）
    vec3 gp = objPos * vec3(3.4, 15.0, 3.4);
    float dry1 = fbm3(gp + vec3(fbm3(objPos * 2.6) * 0.95));
    float dry2 = vnoise3(objPos * vec3(16.0, 3.8, 16.0));
    float brushBand = floor(dry1 * 4.0 + 0.5) / 4.0;
    float card = vnoise2(sp * 0.34) * 0.60 + vnoise2(sp * 0.88) * 0.40;
    float gNl = nl + (mix(dry1, brushBand, 0.45) - 0.5) * 0.46 + (dry2 - 0.5) * 0.22;
    float gShStep = smoothstep(-0.18, -0.02, gNl);
    float gHiStep = smoothstep(0.18, 0.32, gNl);
    vec3 vividAlb = satBoost(alb, 1.38) * vec3(1.06, 0.98, 0.88);
    vec3 gHi = mix(vividAlb * 1.14, vec3(0.99, 0.88, 0.64), 0.24 * smoothstep(0.28, 0.85, pLum)) * mix(vec3(1.0), keyCol, 0.78);
    vec3 gMid = mix(satBoost(shBase, 1.28) * vec3(0.88, 0.84, 1.10), vividAlb, 0.54);
    vec3 gSh = mix(satBoost(shBase, 1.36) * vec3(0.58, 0.52, 1.04), vec3(0.052, 0.024, 0.115), 0.38);
    vec3 lit = mix(gSh, gMid, gShStep);
    lit = mix(lit, gHi, gHiStep);
    float scT1 = (gNl - 0.22) / 0.11;
    float scT2 = (gNl + 0.10) / 0.12;
    float scMask = clamp(exp(-(scT1 * scT1)) + exp(-(scT2 * scT2)) * 0.85, 0.0, 1.0);
    float scStroke = smoothstep(0.28, 0.68, dry2 * 0.78 + card * 0.22);
    lit = mix(lit, mix(gSh, gHi, scStroke), scMask * 0.72);
    float edgeGlow = exp(-((gNl + 0.04) * (gNl + 0.04) / 0.015)) * smoothstep(0.20, 0.78, pLum);
    lit = mix(lit, satBoost(lit * vec3(1.24, 0.88, 0.70), 1.50), edgeGlow * 0.42);
    lit *= (0.91 + 0.17 * brushBand) * (0.95 + 0.095 * card);
    lit += alb * bounceCol * downF * (0.50 + 0.50 * (1.0 - gHiStep));
    return clamp(lit, 0.0, 1.0);
  #else
    return alb;
  #endif
}
#endif
`;
const toonVS = /* glsl */`
attribute vec4 toonW;
attribute float layerAO;
#ifdef FLOW_PANELS
attribute vec3 _tailoring;
varying vec3 vCut;
#endif
#ifdef SEWN_EDGES
attribute vec2 _finish;
varying vec2 vEdgeDistance;
#endif
#ifdef TOONN
attribute vec3 toonN;
#endif
varying vec4 vW;
varying float vLayerAO;
varying vec3 vN;
varying vec3 vGeoN;
varying vec3 vV;
varying vec3 vObjPos;
#include <common>
#include <skinning_pars_vertex>
void main() {
  vW = toonW;
  vLayerAO = layerAO;
  #ifdef FLOW_PANELS
  vCut = _tailoring;
  #endif
  #ifdef SEWN_EDGES
  vEdgeDistance = _finish;
  #endif
  vObjPos = position;
  #include <beginnormal_vertex>
  vec3 geoNormal = objectNormal;
  #ifdef TOONN
  objectNormal = toonN;   // r4：明暗用更平滑的法线（描边仍用原法线）→ 暗部形状干净
  #endif
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  vN = normalize(transformedNormal);
  #ifdef TOONN
  #ifdef USE_SKINNING
  vec3 geoSkinned = (skinMatrix * vec4(geoNormal, 0.0)).xyz;
  #else
  vec3 geoSkinned = geoNormal;
  #endif
  vGeoN = normalize(normalMatrix * geoSkinned);
  #else
  vGeoN = vN;
  #endif
  #include <begin_vertex>
  #include <skinning_vertex>
  #ifdef INFLATE
  transformed += normalize(objectNormal) * INFLATE;   // 领口/袖口罗纹略微外浮，避免与身体共面闪烁
  #endif
  #include <project_vertex>
  vV = -mvPosition.xyz;
}`;
const toonFS = /* glsl */`
uniform bool uInspectBody;
uniform vec3 uBase[4];
uniform mat4 uFaceLocal;
uniform vec3 uShade[4];
uniform vec3 uLight;
uniform vec3 uUpDir;
uniform vec3 uKeyCol;
uniform vec3 uAmbTint;
uniform vec3 uBounceCol;
uniform vec3 uRimCol;
uniform vec2 uRimDir;
uniform float uArt;
uniform float uLayerAO;
#ifdef SEWN_EDGES
varying vec2 vEdgeDistance;
uniform vec2 uBandWidth;
${panelFunctions}
float threadLine(float d, float center, float halfWidth, float aa) {
  return smoothstep(center-halfWidth-aa, center-halfWidth+aa, d)
       - smoothstep(center+halfWidth-aa, center+halfWidth+aa, d);
}
#endif
#ifdef SHOEIN
uniform vec3 uInk;
#endif
varying vec4 vW;
varying float vLayerAO;
varying vec3 vN;
varying vec3 vGeoN;
varying vec3 vV;
varying vec3 vObjPos;
${ART_NOISE}
void main() {
  // 部位：取插值后权重最大的那一项，边界落在三角形中线上，不会糊
  int r = 0; float m = vW.x;
  if (vW.y > m) { m = vW.y; r = 1; }
  if (vW.z > m) { m = vW.z; r = 2; }
  if (vW.w > m) { m = vW.w; r = 3; }
  vec3 alb = uBase[0], shc = uShade[0];
  if (r == 1) { alb = uBase[1]; shc = uShade[1]; }
  else if (r == 2) { alb = uBase[2]; shc = uShade[2]; }
  else if (r == 3) { alb = uBase[3]; shc = uShade[3]; }
  #ifdef SEWN_EDGES
  vec2 aa = max(vec2(0.00035), fwidth(vEdgeDistance) * 0.65);
  vec2 band = 1.0 - smoothstep(uBandWidth-aa, uBandWidth+aa, vEdgeDistance);
  // Binding on the neck, a double-needle finish on the folded sleeve.
  float neckSeam = threadLine(vEdgeDistance.x, uBandWidth.x, 0.0009, aa.x);
  float cuffSeam = threadLine(vEdgeDistance.y, uBandWidth.y-0.0015, 0.00065, aa.y)
                 + threadLine(vEdgeDistance.y, uBandWidth.y-0.0046, 0.00065, aa.y);
  #if ART_STYLE == 17
  // Subtle hand-stitched wool felt rhythm along neckline and cuffs.
  float feltDash = smoothstep(-0.15, 0.25, sin((vObjPos.x + vObjPos.y + vObjPos.z) * 240.0));
  neckSeam *= 0.48 + 0.52 * feltDash;
  cuffSeam *= 0.48 + 0.52 * feltDash;
  #elif ART_STYLE == 18
  // Clean molded designer-toy trim groove (smooth continuous recessed seam, no fabric threads).
  neckSeam *= 0.58;
  cuffSeam *= 0.48;
  #endif
  float fabricTone = 1.0 - 0.105 * band.x - 0.058 * band.y
                         - 0.25 * neckSeam - 0.20 * cuffSeam;
  alb *= fabricTone; shc *= fabricTone;
  ${panelFinish}
  #endif
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  vec3 geoN = normalize(vGeoN); if (!gl_FrontFacing) geoN = -geoN;
  vec3 v = normalize(vV);
  if (uInspectBody) {
    // Neutral sculpt light. Include the posed surface derivative so that
    // the original bind normals cannot hide a collapsed or folded joint.
    vec3 face = normalize(cross(dFdx(vV), dFdy(vV)));
    vec3 N = normalize(mix(n, face, 0.52));
    float key = dot(N, normalize(vec3(-0.54,0.85,0.54)));
    float fill = max(dot(N,normalize(vec3(0.78,0.10,0.59))),0.0);
    vec3 clay = mix(vec3(0.082,0.126,0.17),vec3(0.70,0.81,0.84),smoothstep(-0.72,1.0,key));
    clay += 0.12 * fill + vec3(0.12,0.13,0.13)*pow(1.0-clamp(dot(N,v),0.0,1.0),3.0);
    gl_FragColor = vec4(clay,1.0);
    #include <colorspace_fragment>
    return;
  }
  float nl = dot(n, normalize(uLight));
  float aB = max(fwidth(nl), 1e-4);
  float b = smoothstep(0.10 - aB, 0.10 + aB, nl);          // 硬色阶两段
  shc = mix(shc, alb * vec3(0.78, 0.64, 0.70), 0.55);        // 暖色阴影
  vec3 lit;
  #if ART_STYLE > 0
    lit = applyArtShading(alb, shc, n, geoN, v, nl, vObjPos, uKeyCol, uAmbTint, uBounceCol, uUpDir, uRimCol, uRimDir, r);
    ${portrait}
  #else
  #if defined(STYLE2) && !defined(RIM)
  float lum = dot(alb, vec3(0.2126, 0.7152, 0.0722));
  float downF = clamp(-dot(n, normalize(uUpDir)), 0.0, 1.0);
  float skyF = clamp(dot(n, normalize(uUpDir)), 0.0, 1.0);
  vec3 celSh = shc * uAmbTint * mix(vec3(0.94, 0.95, 1.02), vec3(1.03, 1.01, 0.99), skyF);
  vec3 celHi = alb * 1.04 * uKeyCol;
  lit = mix(celSh, celHi, b);
  // 剧场版精绘平涂：明暗交界极克制的暖透光细边（皮肤与浅色更显气色）
  float sssT = (nl - 0.088) / 0.052;
  float sss = exp(-(sssT * sssT)) * smoothstep(0.16, 0.55, lum);
  lit = mix(lit, satBoost(lit * vec3(1.08, 0.96, 0.89), 1.24), sss * 0.26);
  // 地面微反光（实时编辑时 uBounceCol 为 0；拍照场景时自动把人物融入环境光）
  lit += alb * uBounceCol * downF * (0.42 + 0.58 * (1.0 - b));
  #elif defined(STYLE2)
  float b2 = smoothstep(-0.42 - aB, -0.42 + aB, nl);          // 第三阶：背光深影（冷一点）
  vec3 deep = shc * vec3(0.80, 0.80, 0.93);
  lit = mix(mix(deep, shc, b2), alb * 1.04, b);
  float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.6);
  float aR = max(fwidth(fr), 1e-4);
  lit += mix(alb, vec3(1.0), 0.5) * smoothstep(0.62 - aR, 0.62 + aR, fr) * 0.35 * b;   // 原受光侧硬边缘光
  // 侧逆光 rim：屏幕右侧轮廓一条暖白硬边高光（与左上主光相对），暗面也有
  float rd = dot(normalize(n.xy + 1e-5), normalize(vec2(0.85, 0.35)));
  float rm = smoothstep(0.50 - aR, 0.50 + aR, fr) * smoothstep(0.30, 0.36, rd);
  float lum = dot(alb, vec3(0.2126, 0.7152, 0.0722));
  lit = mix(lit, mix(alb, vec3(1.0, 0.96, 0.90), 0.55), rm * 0.72 * mix(0.28, 1.0, smoothstep(0.03, 0.30, lum)));   // 深色（裤）只留淡蓝灰一线
  #else
  lit = mix(shc, alb * 1.04, b);
  float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.6);   // 与 hub toon 相同的菲涅尔
  float aR = max(fwidth(fr), 1e-4);
  lit += mix(alb, vec3(1.0), 0.5) * smoothstep(0.62 - aR, 0.62 + aR, fr) * 0.35 * b;   // 硬边缘光
  #endif
  #endif
  #ifdef FLOW_PUFFER
  // Preserve crisp stitched down-baffle seams, zipper & pockets across ALL 16 art styles (including dark pop-noir/concept-paint/gouache).
  lit *= 1.0 - 0.58 * pufferSeamLine;
  lit += vec3(0.014, 0.017, 0.022) * pufferCrest * (1.0 - pufferIsLight);
  #endif
  #ifdef FLOW_OVERSIZED
  // Preserve crisp streetwear panel seams, dropped shoulder & twin-needle hem across ALL 16 art styles.
  lit *= 1.0 - 0.34 * oversizedSeam;
  #endif
  #ifdef FLOW_JUMPSUIT
  // Preserve crisp jumpsuit zipper, stand-collar seam, cuff stitch & stripe edges across ALL 16 art styles.
  lit *= 1.0 - 0.36 * jumpsuitSeam;
  #endif
  #ifdef FLOW_DENIM
  // Smooth post-shade denim thigh/seat wash + crisp 5-pocket topstitching, J-fly, back yoke/pockets & rivets across ALL 16 art styles!
  float denimLuma = dot(lit, vec3(0.2126, 0.7152, 0.0722));
  float denimBlue = clamp((alb.b - alb.r) * 5.0, 0.0, 1.0);
  vec3 denimFadeTint = mix(vec3(0.98, 0.98, 1.00), vec3(0.86, 0.96, 1.12), denimBlue);
  vec3 denimWashCol = mix(lit * 1.26, vec3(denimLuma + 0.022 * smoothstep(0.008, 0.045, denimLuma)) * denimFadeTint, 0.34);
  lit = mix(lit, denimWashCol, denimWash);
  lit *= 1.0 - 0.44 * denimGroove;
  lit = mix(lit, denimThreadCol, denimStitch * 0.72);
  lit = mix(lit, vec3(0.76, 0.60, 0.36), denimHardware * 0.88);
  lit = mix(lit, vec3(0.84, 0.18, 0.10), denimRedTab * 0.90);
  #endif
  // Painted media already account for the scene light.
  #ifndef PAINT_MEDIA
  float rimMag = dot(uRimCol, uRimCol);
  if (rimMag > 1e-5) {
    float frS = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.4);
    float rdS = dot(normalize(n.xy + 1e-5), normalize(uRimDir + vec2(1e-5, 0.0)));
    #if ART_STYLE == 0
    float rimSoft = smoothstep(0.46, 0.56, frS);
    #else
    float rimSoft = smoothstep(0.32, 0.80, frS);
    #endif
    float rimSide = smoothstep(0.08, 0.55, rdS);
    #if ART_STYLE == 4
    lit = mix(lit, vec3(0.95, 0.91, 0.84), rimSoft * rimSide * clamp(length(uRimCol) * 0.62, 0.0, 0.68));
    #else
    lit = clamp(lit + uRimCol * rimSoft * rimSide * (ART_STYLE == 0 ? 0.65 : 0.48), 0.0, 1.0);
    #endif
  }
  #endif
  if (uLayerAO > 0.001 && vLayerAO > 0.001) {
    float aoAmt = clamp(vLayerAO * uLayerAO, 0.0, 0.72);
    vec3 aoTint = min(lit, shc * uAmbTint * 0.86);
    lit = mix(lit, aoTint, aoAmt);
  }
  #ifdef SHOEIN
  if (!gl_FrontFacing) lit = mix(alb * 0.32, uInk, 0.4);   // SS-B：鞋内壁（背面）画暗色，鞋口不再看穿到背景
  #endif
  gl_FragColor = vec4(lit, 1.0);
  #include <colorspace_fragment>
}`;
const outlineVS = /* glsl */`
#include <common>
#include <skinning_pars_vertex>
void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  transformed += normalize(objectNormal) * ${LINE_W.toFixed(4)};   // 蒙皮后（米）沿法线外扩
  #include <project_vertex>
}`;
const outlineFS = /* glsl */`
uniform vec3 uColor;
void main() { gl_FragColor = vec4(uColor, 1.0);
  #include <colorspace_fragment>
}`;

/* r2 描边：屏幕空间外扩（反向外壳，背面渲染）。粗细 = 屏幕高度比例 frac 与「世界粗细」的几何平均（k=0.5）：
   近处变粗、远处变细，但只按距离的平方根变化；按部位乘系数（手 0.5、头 0.62、鞋 0.8）；
   外壳在视空间往后推 olpush 米，内部的折角（腋下、裤裆、指缝）不会冒黑块，只留外轮廓 */
const ol2Pars = /* glsl */`
uniform float uF; uniform float uW0; uniform float uK; uniform float uPush;
vec4 ol2Clip(vec4 mv, vec3 nv, float mult) {
  float z = max(0.05, -mv.z);
  float P11 = projectionMatrix[1][1], asp = projectionMatrix[1][1] / projectionMatrix[0][0];
  float wf = uW0 * P11 / (2.0 * z);
  float frac = clamp(uF * pow(wf / uF, uK), uF * 0.4, uF * 3.0) * mult;
  vec2 d = nv.xy; float l = length(d); d = l > 1e-4 ? d / l : vec2(0.0);
  mv.z -= uPush * (z / 4.95);
  vec4 c = projectionMatrix * mv;
  c.xy += d * vec2(1.0 / asp, 1.0) * 2.0 * frac * c.w;
  return c;
}`;
const outline2VS = /* glsl */`
attribute float olW; attribute vec4 toonW; varying vec4 vW;
#include <common>
#include <skinning_pars_vertex>
${ol2Pars}
void main() {
  vW = toonW;
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
  gl_Position = ol2Clip(mv, normalize(normalMatrix * objectNormal), olW);
}`;
const outline2FS = /* glsl */`
uniform vec3 uShade[4]; uniform vec3 uInk; varying vec4 vW;
void main() {
  int r = 0; float m = vW.x;
  if (vW.y > m) { m = vW.y; r = 1; }
  if (vW.z > m) { m = vW.z; r = 2; }
  if (vW.w > m) { m = vW.w; r = 3; }
  vec3 s = uShade[0]; if (r == 1) s = uShade[1]; else if (r == 2) s = uShade[2]; else if (r == 3) s = uShade[3];
  gl_FragColor = vec4(mix(s * 0.42, uInk, 0.38), 1.0);    // 色线：各部位暗色 + 深紫墨（不是纯黑）
  #include <colorspace_fragment>
}`;
const ol2Uniforms = () => ({ uF: { value: OL2.frac }, uW0: { value: OL2.frac / (OL2.refP11 / (2 * OL2.refZ)) }, uK: { value: OL2.k }, uPush: { value: OL2.push } });

const DEFAULT_LIGHT = new THREE.Vector3(-0.45, 0.75, 0.55);
function createEnvUniforms(artUni) {
  return {
    uLight: { value: DEFAULT_LIGHT.clone() },
    uUpDir: { value: new THREE.Vector3(0, 1, 0) },
    uKeyCol: { value: new THREE.Vector3(1, 1, 1) },
    uAmbTint: { value: new THREE.Vector3(1, 1, 1) },
    uBounceCol: { value: new THREE.Vector3(0, 0, 0) },
    uRimCol: { value: new THREE.Vector3(0, 0, 0) },
    uRimDir: { value: new THREE.Vector2(0.75, 0.45) },
    uArt: artUni,
  };
}
function makeToonMaterial(pal = PAL, envU = createEnvUniforms({ value: ART_IDX(ART_INIT) }), artMats = null) {
  const baseDef = STYLE2 ? (RIM ? { STYLE2: '', RIM: '' } : { STYLE2: '', ...(TSM > 0 ? { TOONN: '' } : {}) }) : {};
  const m = new THREE.ShaderMaterial({
    defines: { ...baseDef, ART_STYLE: String(envU.uArt.value || 0) },
    name: 'toon3r2',
    uniforms: {
      uInspectBody: { value: false },
      uFaceLocal: { value: new THREE.Matrix4() },
      uBase: { value: pal.base.map(c => new THREE.Color(c)) },
      uShade: { value: pal.shade.map(c => new THREE.Color(c)) },
      uLight: envU.uLight,
      uUpDir: envU.uUpDir,
      uKeyCol: envU.uKeyCol,
      uAmbTint: envU.uAmbTint,
      uBounceCol: envU.uBounceCol,
      uRimCol: envU.uRimCol,
      uRimDir: envU.uRimDir,
      uArt: envU.uArt,
      uLayerAO: { value: 0 },
    },
    vertexShader: toonVS, fragmentShader: toonFS,
  });
  if (artMats) artMats.push(m);
  return m;
}

/* ---------- 部位划分（按骨骼权重 + 静止姿势位置） ---------- */
function collarProfile(P) {   // 领口罗纹（Mesh005）：按绕颈角度分 24 格，取上沿高度与外半径，格间线性插值
  const N = 24, ymax = new Array(N).fill(-9), rmax = new Array(N).fill(0);
  let zc = 0; for (const p of P) zc += p.z; zc /= P.length;
  for (const p of P) {
    const k = Math.floor(((Math.atan2(p.x, p.z - zc) / Math.PI + 1) / 2) * N) % N, r = Math.hypot(p.x, p.z - zc);
    ymax[k] = Math.max(ymax[k], p.y); rmax[k] = Math.max(rmax[k], r);
  }
  const at = (arr, p) => { const u = ((Math.atan2(p.x, p.z - zc) / Math.PI + 1) / 2) * N - 0.5, k0 = Math.floor(u), f = u - k0, a = ((k0 % N) + N) % N, b = (a + 1) % N; return arr[a] * (1 - f) + arr[b] * f; };
  return { zc, top: p => at(ymax, p), rad: p => at(rmax, p) };
}
const one = r => { const w = [0, 0, 0, 0]; w[r] = 1; return w; };
// 软分界：s>0 偏向 b。权重在 ±1 cm 内线性，片元里取插值后的最大项 → 分界线是平滑等值线而不是三角形锯齿
const soft = (a, b, s) => { const t = Math.min(1, Math.max(0, 0.5 + s / 0.02)), w = [0, 0, 0, 0]; w[a] += 1 - t; w[b] += t; return w; };
function regionOf(prim, bone, p, collar) {
  if (prim === 1 || prim === 2 || prim === 3) return one(SHOE);
  if (prim === 5 || prim === 6) return one(SHIRT);             // 领口罗纹、袖口
  if (prim === 9) return one(SKIN);                            // 手
  if (/Foot/.test(bone)) return one(SHOE);
  if (/Hand|Forearm/.test(bone)) return one(SKIN);
  if (/Thigh|Shin|Patella/.test(bone)) return one(PANTS);
  if (prim === 4) return soft(SHIRT, PANTS, WAIST_Y - p.y);    // 短裤网格露出腰上的一圈算上衣下摆
  if (bone === 'head') return one(SKIN);
  // 颈 / 躯干一族：在领口罗纹圈内、且高过罗纹上沿的是皮肤；罗纹底下和外面都算上衣
  if (collar) {
    const inside = Math.hypot(p.x, p.z - collar.zc) < collar.rad(p) + 0.005;
    if (inside) return soft(SHIRT, SKIN, p.y - collar.top(p) - 0.002);
    if (bone === 'neck') return one(SKIN);
  } else if (bone === 'neck') return one(SKIN);
  if (/UpperArm|Scapula/.test(bone)) return soft(SHIRT, SKIN, Math.abs(p.x) - SLEEVE_X);
  return soft(SHIRT, PANTS, WAIST_Y - p.y);                    // pelvis / spine / torso
}

/* 静止姿势下把几何顶点变到世界（本模型骨骼静止旋转为单位，boneWorld*boneInverse 对所有骨骼相同） */
function restMatrix(mesh, boneName) {
  const sk = mesh.skeleton, i = sk.bones.findIndex(b => b.name === boneName);
  return new THREE.Matrix4().multiplyMatrices(sk.bones[i].matrixWorld, sk.boneInverses[i]).multiply(mesh.bindMatrix);
}


/* glb 法线噪声很大（三渲二会把它放大成碎斑、描边也会被顶穿）：按位置焊接后重算平滑法线（单次建图、双阶段输出 normal + toonN） */
function smoothNormalsDual(g, baseIters = 12, extraIters = 0) {
  const P = g.attributes.position, n = P.count;
  const idx = g.index ? g.index.array : null, tc = idx ? idx.length : n;
  const id = new Map(), rep = new Int32Array(n);
  let fallback = null;
  for (let i = 0; i < n; i++) {
    const px = P.getX(i), py = P.getY(i), pz = P.getZ(i);
    const qx = Math.round(px * 2e4) + 65536, qy = Math.round(py * 2e4) + 65536, qz = Math.round(pz * 2e4) + 65536;
    if (qx >= 0 && qx < 131072 && qy >= 0 && qy < 131072 && qz >= 0 && qz < 131072) {
      const k = (qx * 131072 + qy) * 131072 + qz;
      let u = id.get(k);
      if (u === undefined) { u = id.size + (fallback?.size || 0); id.set(k, u); }
      rep[i] = u;
    } else {
      if (!fallback) fallback = new Map();
      const k = qx + ',' + qy + ',' + qz;
      let u = fallback.get(k);
      if (u === undefined) { u = id.size + fallback.size; fallback.set(k, u); }
      rep[i] = u;
    }
  }
  const U = id.size + (fallback ? fallback.size : 0);
  const acc = new Float32Array(U * 3);
  const deg = new Int32Array(U);
  // Count the neighbours while accumulating face normals. The triangle
  // indices already contain the edges, so don't duplicate them in two 6T arrays.
  for (let t = 0; t < tc; t += 3) {
    const i0 = idx ? idx[t] : t, i1 = idx ? idx[t + 1] : t + 1, i2 = idx ? idx[t + 2] : t + 2;
    const bx = P.getX(i1), by = P.getY(i1), bz = P.getZ(i1);
    const abx = P.getX(i0) - bx, aby = P.getY(i0) - by, abz = P.getZ(i0) - bz;
    const cbx = P.getX(i2) - bx, cby = P.getY(i2) - by, cbz = P.getZ(i2) - bz;
    const nx = cby * abz - cbz * aby, ny = cbz * abx - cbx * abz, nz = cbx * aby - cby * abx;
    const r0 = rep[i0], r1 = rep[i1], r2 = rep[i2];
    acc[r0 * 3] += nx; acc[r0 * 3 + 1] += ny; acc[r0 * 3 + 2] += nz;
    acc[r1 * 3] += nx; acc[r1 * 3 + 1] += ny; acc[r1 * 3 + 2] += nz;
    acc[r2 * 3] += nx; acc[r2 * 3 + 1] += ny; acc[r2 * 3 + 2] += nz;
    if (r0 !== r1) { deg[r0]++; deg[r1]++; }
    if (r1 !== r2) { deg[r1]++; deg[r2]++; }
    if (r2 !== r0) { deg[r2]++; deg[r0]++; }
  }
  const off = new Int32Array(U + 1);
  for (let u = 0; u < U; u++) off[u + 1] = off[u] + deg[u];
  const nbS = new Int32Array(off[U]), ptr = deg;
  ptr.set(off.subarray(0, U));
  for (let t = 0; t < tc; t += 3) {
    const a = rep[idx ? idx[t] : t], b = rep[idx ? idx[t + 1] : t + 1], c = rep[idx ? idx[t + 2] : t + 2];
    if (a !== b) { nbS[ptr[a]++] = b; nbS[ptr[b]++] = a; }
    if (b !== c) { nbS[ptr[b]++] = c; nbS[ptr[c]++] = b; }
    if (c !== a) { nbS[ptr[c]++] = a; nbS[ptr[a]++] = c; }
  }
  const nbC = new Int32Array(U + 1);
  let writePos = 0;
  for (let u = 0; u < U; u++) {
    const s = off[u], e = off[u + 1];
    for (let a = s + 1; a < e; a++) {
      const key = nbS[a]; let b = a - 1;
      while (b >= s && nbS[b] > key) { nbS[b + 1] = nbS[b]; b--; }
      nbS[b + 1] = key;
    }
    let prev = -1;
    for (let a = s; a < e; a++) { const v = nbS[a]; if (v !== prev) { nbS[writePos++] = v; prev = v; } }
    nbC[u + 1] = writePos;
  }
  let cur = acc, nxt = new Float32Array(U * 3);
  for (let u = 0; u < U; u++) {
    const o = u * 3, l = Math.hypot(cur[o], cur[o + 1], cur[o + 2]) || 1;
    cur[o] /= l; cur[o + 1] /= l; cur[o + 2] /= l;
  }
  const stepOnce = () => {
    for (let u = 0; u < U; u++) {
      const o = u * 3;
      let x = cur[o], y = cur[o + 1], z = cur[o + 2];
      for (let j = nbC[u], je = nbC[u + 1]; j < je; j++) {
        const ko = nbS[j] * 3;
        x += cur[ko]; y += cur[ko + 1]; z += cur[ko + 2];
      }
      // Sums of unit normals have bounded length, even at high-valence vertices.
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      nxt[o] = x / l; nxt[o + 1] = y / l; nxt[o + 2] = z / l;
    }
    const tmp = cur; cur = nxt; nxt = tmp;
  };
  for (let it = 0; it < baseIters; it++) stepOnce();
  const N = g.attributes.normal;
  for (let i = 0; i < n; i++) { const r = rep[i] * 3; N.setXYZ(i, cur[r], cur[r + 1], cur[r + 2]); }
  N.needsUpdate = true;
  if (extraIters > 0) {
    for (let it = 0; it < extraIters; it++) stepOnce();
    const tn = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = rep[i] * 3, o = i * 3;
      tn[o] = cur[r]; tn[o + 1] = cur[r + 1]; tn[o + 2] = cur[r + 2];
    }
    return tn;
  }
  return null;
}

// The face and hand morphs need separate primitives. Shade the welded
// rest surface just once so each side of a neck / wrist has the same normal.
function skinNormals(meshes, extra) {
  const n = meshes.reduce((k,m) => k+m.geometry.attributes.position.count,0);
  const xyz = new THREE.BufferAttribute(new Float32Array(3*n),3);
  const normals = new THREE.BufferAttribute(new Float32Array(3*n),3);
  const indices = new Uint32Array(meshes.reduce((k,m) => k+m.geometry.index.count,0));
  let v = 0, k = 0;
  for (const {geometry:g} of meshes) {
    const p = g.attributes.position;
    for (let i=0;i<p.count;i++) xyz.setXYZ(v+i,p.getX(i),p.getY(i),p.getZ(i));
    for (const i of g.index.array) indices[k++] = i+v;
    v += p.count;
  }
  const toon = smoothNormalsDual({ attributes:{position:xyz,normal:normals}, index:{array:indices} },12,extra);
  v = 0;
  for (const {geometry:g} of meshes) {
    const end = v+3*g.attributes.position.count;
    g.setAttribute('normal',new THREE.BufferAttribute(normals.array.subarray(v,end),3));
    if (toon) g.setAttribute('toonN',new THREE.BufferAttribute(toon.subarray(v,end),3));
    v = end;
  }
}

/* ---------- 脸（局部 ROI 快速平滑 + 2D 网格人脸高度查找） ---------- */
function faceFix(mesh, head, opt) {   // 抹平鼻孔与人中：head 局部 |x|<hx、y0~y1 拉普拉斯平滑
  const sk = mesh.skeleton, hi = sk.bones.indexOf(head);
  const M = new THREE.Matrix4().multiplyMatrices(sk.boneInverses[hi], mesh.bindMatrix), Mi = M.clone().invert();
  const me = M.elements, m00 = me[0], m01 = me[4], m02 = me[8], m03 = me[12];
  const m10 = me[1], m11 = me[5], m12 = me[9], m13 = me[13];
  const m20 = me[2], m21 = me[6], m22 = me[10], m23 = me[14];
  const g = mesh.geometry, P = g.attributes.position, n = P.count;
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const rxLim = opt.hx + opt.f + 0.025, ryLo = opt.y0 - opt.f - 0.025, ryHi = opt.y1 + opt.f + 0.025;
  const roiVerts = [];
  const roiMap = new Int32Array(n).fill(-1);
  const localPos = [];
  const localW = [];
  for (let i = 0; i < n; i++) {
    const px = P.getX(i), py = P.getY(i), pz = P.getZ(i);
    const hx = m00 * px + m01 * py + m02 * pz + m03;
    if (hx < -rxLim || hx > rxLim) continue;
    const hy = m10 * px + m11 * py + m12 * pz + m13;
    if (hy < ryLo || hy > ryHi) continue;
    const hz = m20 * px + m21 * py + m22 * pz + m23;
    if (hz < 0.03) continue;
    roiMap[i] = roiVerts.length;
    roiVerts.push(i);
    localPos.push(hx, hy, hz);
    const w = hz < 0.06 ? 0 : (1 - sm(opt.hx, opt.hx + opt.f, Math.abs(hx))) * sm(opt.y0 - opt.f, opt.y0, hy) * (1 - sm(opt.y1, opt.y1 + opt.f, hy));
    localW.push(w);
  }
  const id = new Map(), rep = new Int32Array(roiVerts.length);
  for (let r = 0; r < roiVerts.length; r++) {
    const k = Math.round(localPos[r * 3] * 1e5) + ',' + Math.round(localPos[r * 3 + 1] * 1e5) + ',' + Math.round(localPos[r * 3 + 2] * 1e5);
    let u = id.get(k);
    if (u === undefined) { u = id.size; id.set(k, u); }
    rep[r] = u;
  }
  const U = id.size;
  let cur = new Float32Array(U * 3), nxt = new Float32Array(U * 3);
  const W = new Float32Array(U), nb = Array.from({ length: U }, () => new Set());
  for (let r = 0; r < roiVerts.length; r++) {
    const u = rep[r], o = u * 3, ro = r * 3;
    cur[o] = localPos[ro]; cur[o + 1] = localPos[ro + 1]; cur[o + 2] = localPos[ro + 2];
    if (localW[r] > W[u]) W[u] = localW[r];
  }
  const idx = g.index ? g.index.array : null, tc = idx ? idx.length : n;
  for (let t = 0; t < tc; t += 3) {
    const r0 = roiMap[idx ? idx[t] : t], r1 = roiMap[idx ? idx[t + 1] : t + 1], r2 = roiMap[idx ? idx[t + 2] : t + 2];
    if (r0 < 0 || r1 < 0 || r2 < 0) continue;
    const a = rep[r0], b = rep[r1], c = rep[r2];
    if (a !== b) { nb[a].add(b); nb[b].add(a); }
    if (b !== c) { nb[b].add(c); nb[c].add(b); }
    if (c !== a) { nb[c].add(a); nb[a].add(c); }
  }
  const nbArr = nb.map(s => Int32Array.from(s));
  let act = 0; for (let u = 0; u < U; u++) if (W[u] > 0) act++;
  for (let it = 0; it < opt.iters; it++) {
    nxt.set(cur);
    for (let u = 0; u < U; u++) {
      const wu = W[u]; if (!(wu > 0)) continue;
      const list = nbArr[u], len = list.length; if (!len) continue;
      let sx = 0, sy = 0, sz = 0;
      for (let j = 0; j < len; j++) { const ko = list[j] * 3; sx += cur[ko]; sy += cur[ko + 1]; sz += cur[ko + 2]; }
      const inv = 1 / len, o = u * 3, alpha = 0.6 * wu;
      nxt[o] = cur[o] + (sx * inv - cur[o]) * alpha;
      nxt[o + 1] = cur[o + 1] + (sy * inv - cur[o + 1]) * alpha;
      nxt[o + 2] = cur[o + 2] + (sz * inv - cur[o + 2]) * alpha;
    }
    const tmp = cur; cur = nxt; nxt = tmp;
  }
  const v3 = new THREE.Vector3();
  for (let r = 0; r < roiVerts.length; r++) {
    const u = rep[r];
    if (W[u] > 0) {
      const o = u * 3;
      v3.set(cur[o], cur[o + 1], cur[o + 2]).applyMatrix4(Mi);
      P.setXYZ(roiVerts[r], v3.x, v3.y, v3.z);
    }
  }
  P.needsUpdate = true;
  return { verts: n, welded: U, active: act };
}

function headLocalProxy(mesh, head) {   // 静止姿势、head 局部坐标的 2D 网格加速器，毫秒级求脸面 Z 深度
  const sk = mesh.skeleton, hi = sk.bones.indexOf(head);
  const M = new THREE.Matrix4().multiplyMatrices(sk.boneInverses[hi], mesh.bindMatrix);
  const me = M.elements, m00 = me[0], m01 = me[4], m02 = me[8], m03 = me[12];
  const m10 = me[1], m11 = me[5], m12 = me[9], m13 = me[13];
  const m20 = me[2], m21 = me[6], m22 = me[10], m23 = me[14];
  const P = mesh.geometry.attributes.position, n = P.count;
  const idx = mesh.geometry.index ? mesh.geometry.index.array : null, tc = idx ? idx.length : n;
  const X0 = -0.14, X1 = 0.14, Y0 = -0.12, Y1 = 0.22;
  const GW = 32, GH = 40;
  const invW = GW / (X1 - X0), invH = GH / (Y1 - Y0);
  const cells = Array.from({ length: GW * GH }, () => []);
  const tris = [];
  const lx = new Float32Array(n), ly = new Float32Array(n), lz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const px = P.getX(i), py = P.getY(i), pz = P.getZ(i);
    lx[i] = m00 * px + m01 * py + m02 * pz + m03;
    ly[i] = m10 * px + m11 * py + m12 * pz + m13;
    lz[i] = m20 * px + m21 * py + m22 * pz + m23;
  }
  for (let t = 0; t < tc; t += 3) {
    const i0 = idx ? idx[t] : t, i1 = idx ? idx[t + 1] : t + 1, i2 = idx ? idx[t + 2] : t + 2;
    const az = lz[i0], bz = lz[i1], cz = lz[i2];
    if (az < -0.02 && bz < -0.02 && cz < -0.02) continue;
    const ax = lx[i0], ay = ly[i0], bx = lx[i1], by = ly[i1], cx = lx[i2], cy = ly[i2];
    const maxX = Math.max(ax, bx, cx), minX = Math.min(ax, bx, cx);
    if (maxX < X0 || minX > X1) continue;
    const maxY = Math.max(ay, by, cy), minY = Math.min(ay, by, cy);
    if (maxY < Y0 || minY > Y1) continue;
    const denom = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(denom) < 1e-14) continue;
    const ti = tris.length;
    tris.push(ax, ay, az, bx - ax, by - ay, cx - ax, cy - ay, bz, cz, 1 / denom);
    const c0 = Math.max(0, Math.floor((minX - X0) * invW)), c1 = Math.min(GW - 1, Math.floor((maxX - X0) * invW));
    const r0 = Math.max(0, Math.floor((minY - Y0) * invH)), r1 = Math.min(GH - 1, Math.floor((maxY - Y0) * invH));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells[r * GW + c].push(ti);
  }
  return (x, y) => {
    const c = Math.floor((x - X0) * invW), r = Math.floor((y - Y0) * invH);
    if (c < 0 || c >= GW || r < 0 || r >= GH) return null;
    const list = cells[r * GW + c];
    let bestZ = -Infinity, hit = false;
    for (let k = 0; k < list.length; k++) {
      const o = list[k];
      const v2x = x - tris[o], v2y = y - tris[o + 1];
      const v0x = tris[o + 3], v0y = tris[o + 4], v1x = tris[o + 5], v1y = tris[o + 6];
      const invD = tris[o + 9];
      const beta = (v2x * v1y - v2y * v1x) * invD;
      if (beta < -1e-6) continue;
      const gamma = (v0x * v2y - v0y * v2x) * invD;
      if (gamma < -1e-6) continue;
      const alpha = 1 - beta - gamma;
      if (alpha < -1e-6) continue;
      const z = alpha * tris[o + 2] + beta * tris[o + 7] + gamma * tris[o + 8];
      if (z <= 0.4 && z > bestZ) { bestZ = z; hit = true; }
    }
    return hit ? bestZ : null;
  };
}

/* ---------- 入口 ---------- */
export function applyToon({ scene, root, bones, skinned, grid, floor, renderer, camera, hairAsset = HAIR_ASSET, hairByStyle = false, onHairLoaded }) {
  root.updateMatrixWorld(true);
  const info = { prims: [], counts: [0, 0, 0, 0] };
  scene.background = new THREE.Color(BG);
  if (grid) grid.removeFromParent();
  if (floor) floor.material = new THREE.MeshBasicMaterial({ color: 0xe6dccd, transparent: true, opacity: .6 });
  const head = bones.head;
  const hairGlbP = head && !hairByStyle && hairAsset ? new GLTFLoader().loadAsync(hairAsset) : null;
  // primitive 编号按 glb 顺序（three 拆成同名多网格，按遍历顺序）
  const meshes = skinned.slice();
  const pIdx = new Map(meshes.map((m, i) => [m, i]));
  // 领口轮廓
  let collar = null;
  { const m = meshes[5]; if (m && meshes.some(o => !o.geometry.attributes._region)) { const R = restMatrix(m, 'torso'), P = m.geometry.attributes.position, v = new THREE.Vector3(), pts = [];
    for (let i = 0; i < P.count; i++) pts.push(v.fromBufferAttribute(P, i).applyMatrix4(R).clone()); collar = collarProfile(pts); } }
const OF = OUTFITS[OUTFIT];
const outlineShade = OUTFIT === 'default' && meshes.some(m => m.userData.wardrobe)
  ? [OF.shade[0], '#68686a', '#40434a', OF.shade[3]] : [...OF.shade];
const REGION_BY_SLOT = { top: 1, bottom: 2, footwear: 3 };
let curColors = { ...DEFAULT_WARDROBE_COLORS };
const garmentMats = [];
function materialRole(srcName, slot) {
  if (slot === 'footwear') {
    if (srcName === 'sneaker-trim') return 'trim';
    if (srcName === 'sneaker-sole') return 'sole';
    return 'upper';
  }
  if (/-trim$/i.test(srcName || '')) return 'trim';
  if (/-rib$/i.test(srcName || '')) return 'rib';
  if (/-accent$/i.test(srcName || '')) return 'accent';
  if (/-inner$/i.test(srcName || '')) return 'inner';
  return 'main';
}
function pairFor(slot, role, colors) {
  if (slot === 'footwear') {
    const th = resolveSlotColor('footwear', colors.footwear);
    return th[role] || th.upper;
  }
  const c = resolveSlotColor(slot, colors[slot]);
  if (role === 'trim' || role === 'accent') return [c.trimBase, c.trimShade];
  if (role === 'rib') {
    const shiftHex = (hex, fn) => {
      const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
      if (!m) return hex;
      const rgb = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
      return '#' + fn(rgb).map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
    };
    const m = /^#?([0-9a-f]{6})$/i.exec(String(c.base || '').trim());
    if (m) {
      const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      if (lum < 0.25) {
        return [
          shiftHex(c.base, ([r0, g0, b0]) => [r0 + (0x3a - r0) * 0.28, g0 + (0x3d - g0) * 0.28, b0 + (0x49 - b0) * 0.28]),
          shiftHex(c.shade, ([r0, g0, b0]) => [r0 + (0x2a - r0) * 0.24, g0 + (0x2d - g0) * 0.24, b0 + (0x38 - b0) * 0.24]),
        ];
      }
      return [
        shiftHex(c.base, rgb => rgb.map(v => v * 0.89)),
        shiftHex(c.shade, rgb => rgb.map(v => v * 0.90)),
      ];
    }
    return [c.base, c.shade];
  }
  if (role === 'inner') {
    const hex = String(c.base || '#808080').replace(/^#/, '');
    const r = parseInt(hex.slice(0, 2), 16) || 128;
    const g = parseInt(hex.slice(2, 4), 16) || 128;
    const b = parseInt(hex.slice(4, 6), 16) || 128;
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return lum > 0.62 ? ['#2d303a', '#181a22'] : ['#f5f2ea', '#cbc4b6'];
  }
  return [c.base, c.shade];
}
function applyColorToEntry(entry) {
  if (OUTFIT !== 'default' && entry.slot !== 'footwear') return;
  const [light, shadow] = pairFor(entry.slot, entry.role, curColors);
  entry.mat.uniforms.uBase.value[entry.region].set(light);
  entry.mat.uniforms.uShade.value[entry.region].set(shadow);
}
function syncOutlineColors() {
  if (OUTFIT !== 'default' || !meshes.some(m => m.userData.wardrobe)) return;
  const topC = resolveSlotColor('top', curColors.top);
  const botC = resolveSlotColor('bottom', curColors.bottom);
  const shoeC = resolveSlotColor('footwear', curColors.footwear);
  outlineShade[1] = topC.shade;
  outlineShade[2] = botC.shade;
  outlineShade[3] = shoeC.upper[1];
  for (const r of [1, 2, 3]) {
    if (STYLE2 && olMat?.uniforms?.uShade?.value?.[r]) olMat.uniforms.uShade.value[r].set(outlineShade[r]);
    ss?.setRegionShade?.(r, outlineShade[r]);
  }
}
  const artUni = { value: ART_IDX(ART_INIT) };
  const envU = createEnvUniforms(artUni);
  const artMats = [];
  let curArt = ART_INIT;
  const toonMat = makeToonMaterial(OF, envU, artMats), ribMat = makeToonMaterial(OF, envU, artMats); ribMat.defines = { ...(ribMat.defines || {}), INFLATE: '0.0015' };
  let sockMat = null;
  if (OF.sock) { sockMat = makeToonMaterial({ base: OF.base.map((c, i) => i === 3 ? OF.sock[0] : c), shade: OF.shade.map((c, i) => i === 3 ? OF.sock[1] : c) }, envU, artMats); }
  // SS-B（2026-12-05，audit-a1 #10）：v6j 的鞋是单层开口壳，跖屈时鞋口朝前上、内壁是背面被剔除 → 看穿到背景。
  //   只给鞋帮单独一份材质：双面渲染、背面画暗色（SHOEIN 分支）；其他材质、几何、描边（G 缓冲 / 外壳）不动。?shoein=0 关。V5/v3r3 不变。
  const BODYQ = ['v6j', 'v5', 'v3r3'].includes(QS.get('body')) ? QS.get('body') : (QS.get('model') === 'v5' ? 'v5' : 'v6j');
  //   只用在鞋帮（材质名 shoe 的图元里静止最高的那个 = 含鞋口的鞋面壳；鞋带/装饰、鞋底不改）：试验里只鞋帮双面即可让鞋口透空像素归零，鞋带/鞋底双面只增加轮廓抗锯齿处的像素差。
  let shoeMat = null, shoeUpper = null;
  { let my = -Infinity; for (const m of meshes) { if (m.material?.name !== 'shoe') continue; const A = m.geometry.attributes.position; let y = -Infinity; for (let i = 0; i < A.count; i++) y = Math.max(y, A.getY(i)); if (y > my) { my = y; shoeUpper = m; } } }   // 不写 geometry.boundingBox（不影响其他逻辑）
  if (BODYQ === 'v6j' && QS.get('shoein') !== '0') { shoeMat = makeToonMaterial(OF, envU, artMats); shoeMat.name = 'toon3r2-shoe'; shoeMat.side = THREE.DoubleSide; shoeMat.defines = { ...(shoeMat.defines || {}), SHOEIN: '' }; shoeMat.uniforms.uInk = { value: new THREE.Color(OL2.ink) }; }
  info.outfit = OUTFIT; info.hair = HAIR; info.shoeIn = shoeMat && shoeUpper ? { verts: shoeUpper.geometry.attributes.position.count } : null;
  const hm = meshes.find(m => m.userData.bodyHead) || meshes.find(m => m.geometry.attributes._region && m.name.includes('skin')) || meshes.find(m => m.geometry.attributes._region && Math.round(m.geometry.attributes._region.getX(0)) === 0 && m.geometry.attributes.position.count > 20000) || meshes[8];
  if (hm && head) {
    // A remeshed face already has its final profile before expressions attach.
    info.faceFix = hm.userData.faceSurface ? { surface: hm.userData.faceSurface, active: 0 } : faceFix(hm, head, { hx: 0.026, y0: -0.036, y1: 0.045, f: 0.012, iters: 60 });
    const headBind = hm.skeleton.boneInverses[hm.skeleton.bones.indexOf(head)];
    if (headBind) toonMat.uniforms.uFaceLocal.value.multiplyMatrices(headBind, hm.bindMatrix);
    info.face = buildFaceRig(head, headLocalProxy(hm, head));
    info.face.setArtStyle(curArt);
  }
  const extraNormalIters = STYLE2 && !RIM && TSM > 0 ? TSM : 0;
  const sharedSkin = hm?.userData.bodyHead ? meshes.filter(m => !m.userData.wardrobe) : [];
  if (sharedSkin.length) skinNormals(sharedSkin,extraNormalIters);
  const pendingSmooth = new Set();
  const runNormalsFor = m => {
    if (sharedSkin.includes(m)) return;
    const g = m.geometry;
    // On the lower density cloth, the skin's 60 passes erase all creases.
    const cloth = g.hasAttribute('_tailoring');
    const tn = cloth ? smoothNormalsDual(g, 2, Math.min(g.hasAttribute('_stitch') ? 12 : 4, extraNormalIters))
                     : smoothNormalsDual(g, 12, extraNormalIters);
    if (tn) g.setAttribute('toonN', new THREE.BufferAttribute(tn, 3));
  };
  const ensureMeshNormals = target => {
    if (!pendingSmooth.size) return;
    const list = Array.isArray(target) ? target : [target];
    for (const m of list) {
      if (pendingSmooth.delete(m)) runNormalsFor(m);
    }
  };
  const warmIdleNormals = () => {
    const step = () => {
      const it = pendingSmooth.values().next();
      if (it.done) return;
      const m = it.value;
      pendingSmooth.delete(m);
      runNormalsFor(m);
      if (pendingSmooth.size) setTimeout(step, 40);
    };
    if (pendingSmooth.size) setTimeout(step, 80);
  };
  // 描边：每个蒙皮网格挂一个反向外壳
  let ss = null, olOn = true;
  const outlines = new Set();
  const regionCounts = new WeakMap();
  const olMat = STYLE2
    ? new THREE.ShaderMaterial({ name: 'toon-outline-r2', uniforms: { ...ol2Uniforms(), uShade: { value: outlineShade.map(c => new THREE.Color(c)) }, uInk: { value: new THREE.Color(OL2.ink) } }, vertexShader: outline2VS, fragmentShader: outline2FS, side: THREE.BackSide })
    : new THREE.ShaderMaterial({ name: 'toon3r2-outline', uniforms: { uColor: { value: new THREE.Color(LINE) } }, vertexShader: outlineVS, fragmentShader: outlineFS, side: THREE.BackSide });
  const tN0 = performance.now();
  function setupMesh(m, { deferNormals = false } = {}) {
    const prim = pIdx.get(m), g = m.geometry, P = g.attributes.position, J = g.attributes.skinIndex, Wt = g.attributes.skinWeight;
    const RA = g.attributes._region, tw = new Float32Array(P.count * 4);
    const counts = [0, 0, 0, 0];
    if (RA) {
      for (let i = 0; i < P.count; i++) {
        const r = Math.min(3, Math.max(0, Math.round(RA.getX(i))));
        tw[4 * i + r] = 1;
        counts[r]++;
      }
    } else {
      const R = restMatrix(m, 'pelvis'), v = new THREE.Vector3(), names = m.skeleton.bones.map(b => b.name);
      for (let i = 0; i < P.count; i++) {
        let bi = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = Wt.getComponent(i, k); if (w > bw) { bw = w; bi = J.getComponent(i, k); } }
        v.fromBufferAttribute(P, i).applyMatrix4(R);
        const w = regionOf(prim, names[bi], v, collar); tw.set(w, 4 * i); counts[w.indexOf(Math.max(...w))]++;
      }
    }
    g.setAttribute('toonW', new THREE.BufferAttribute(tw, 4));
    if (!g.attributes.layerAO) g.setAttribute('layerAO', new THREE.BufferAttribute(new Float32Array(P.count), 1));
    if (!deferNormals || m.visible !== false) runNormalsFor(m);
    else {
      pendingSmooth.add(m);
      if (extraNormalIters > 0) g.setAttribute('toonN', g.attributes.normal);
    }
    const srcName = m.material && m.material.name;
    const lined = ['next','next2','next3'].includes(m.userData.wardrobe?.fit) && m.material?.side === THREE.DoubleSide;
    m.material = (!RA && (prim === 5 || prim === 6)) ? ribMat : (sockMat && srcName === 'sock') ? sockMat : (shoeMat && m === shoeUpper) ? shoeMat : toonMat;
    const wd = m.userData.wardrobe;
    if (wd) {
      const slot = wd.slot, garment = wd.id;
      const region = REGION_BY_SLOT[slot] ?? 1;
      const role = materialRole(srcName, slot);
      const base = [...OF.base], shade = [...OF.shade];
      m.material = makeToonMaterial({ base, shade }, envU, artMats);
      const artKey = String(ART_IDX(curArt));
      if (m.material.defines?.ART_STYLE !== artKey) {
        m.material.defines = { ...(m.material.defines || {}), ART_STYLE: artKey };
        m.material.needsUpdate = true;
      }
      if (g.hasAttribute('_finish') && (garment === 'tee' || garment === 'box-tee' || wd.fit === 'next3')) {
        m.material.defines = { ...m.material.defines, SEWN_EDGES: '' };
        if (g.hasAttribute('_tailoring')) m.material.defines.FLOW_PANELS = region;
        if (garment === 'fitted-tank') m.material.defines.FLOW_TANK = 1;
        if (garment === 'fitted-long') m.material.defines.FLOW_LONG = 1;
        if (garment === 'puffer-jacket') m.material.defines.FLOW_PUFFER = 1;
        if (garment === 'oversized-long') m.material.defines.FLOW_OVERSIZED = 1;
        if (garment === 'jumpsuit') m.material.defines.FLOW_JUMPSUIT = 1;
        if (garment === 'parachute-pants') m.material.defines.FLOW_PARACHUTE = 1;
        if (garment === 'baggy-denim') m.material.defines.FLOW_DENIM = 1;
        m.material.uniforms.uBandWidth = { value: garment === 'tee' || (wd.fit === 'next3' && wd.slot === 'top')
          ? new THREE.Vector2(0.014, garment === 'fitted-long' || garment === 'oversized-long' ? 0.028 : garment === 'puffer-jacket' || garment === 'jumpsuit' ? 0.022 : 0.021)
          : new THREE.Vector2(0.018, 0.030) };
      }
      // Keep the authored inner fabric visible through the hems in bent poses.
      if (lined || srcName === 'sneaker-upper' || srcName === 'shirt-jacket' || srcName === 'shirt-trim') m.material.side = THREE.DoubleSide;
      m.material.name = 'fabric-' + garment;
      const entry = { mesh: m, slot, garment, region, role, mat: m.material };
      garmentMats.push(entry);
      applyColorToEntry(entry);
    }
    if (STYLE2) {   // 每顶点粗细系数：手 / 头 / 鞋按骨骼权重插值（按骨名表一次预计算）
      const n = J.count, w = new Float32Array(n), names = m.skeleton.bones.map(b => b.name);
      const NBEND = names.filter(nm => /^leftWristBend\d+$/.test(nm)).length + 1;
      const boneHand = new Float32Array(names.length), boneHead = new Uint8Array(names.length);
      for (let bi = 0; bi < names.length; bi++) {
        const nm = names[bi];
        let wb;
        if (/Hand$/.test(nm)) boneHand[bi] = 1;
        else if ((wb = /WristBend(\d+)$/.exec(nm))) boneHand[bi] = (+wb[1]) / NBEND;
        else if (nm === 'head') boneHead[bi] = 1;
      }
      for (let i = 0; i < n; i++) {
        let hand = 0, hd = 0;
        for (let k = 0; k < 4; k++) {
          const bi = J.getComponent(i, k), x = Wt.getComponent(i, k);
          hand += x * boneHand[bi];
          if (boneHead[bi]) hd += x;
        }
        const shoe = RA ? Math.round(RA.getX(i)) === 3 : false;
        w[i] = Math.min(shoe ? OL2.shoe : 1, 1 + (OL2.hand - 1) * Math.min(1, hand * 1.2), 1 + (OL2.head - 1) * Math.min(1, hd * 1.2));
      }
      g.setAttribute('olW', new THREE.BufferAttribute(w, 1));
    }
    const ol = new THREE.SkinnedMesh(m.geometry, olMat); ol.bind(m.skeleton, m.bindMatrix);
    ol.userData.__outline = true; ol.frustumCulled = false; ol.renderOrder = -1; ol.raycast = () => { };
    ol.visible = !ss && olOn && m.visible !== false;
    m.add(ol);
    outlines.add(ol);
    regionCounts.set(m, counts);
    for (let i = 0; i < counts.length; i++) info.counts[i] += counts[i];
    info.prims.push({ prim, name: PRIM[prim], verts: P.count });
  }
  for (const m of meshes) setupMesh(m, { deferNormals: true });
  info.inspectBody = on => { toonMat.uniforms.uInspectBody.value = !!on; };
  info.toonN = { iters: extraNormalIters, ms: +(performance.now() - tN0).toFixed(0), deferred: pendingSmooth.size };
  info.outlines = meshes.length;
  // 测试用：脸部特写（head 骨骼前方取景）
  info.faceSnap = (dx = 0, w = 500, h = 500, hideUi) => {
    root.updateMatrixWorld(true);
    const hp = head.getWorldPosition(new THREE.Vector3()), q = head.getWorldQuaternion(new THREE.Quaternion());
    const tgt = new THREE.Vector3(0, 0.07, 0.03).applyQuaternion(q).add(hp);
    const dir = new THREE.Vector3(dx, 0.05, 1).applyQuaternion(q).normalize(), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const cam = new THREE.PerspectiveCamera(12, w / h, 0.05, 50); cam.up.copy(up); cam.position.copy(tgt).addScaledVector(dir, 1.6); cam.lookAt(tgt); cam.updateMatrixWorld();
    const size = renderer.getSize(new THREE.Vector2()), pr = renderer.getPixelRatio();
    try {
      renderer.setDrawingBufferSize(w, h, 1);
      hideUi?.(true);
      renderer.render(scene, cam);
      return renderer.domElement.toDataURL('image/png');
    } finally {
      renderer.setDrawingBufferSize(size.x, size.y, pr);
      hideUi?.(false);
    }
  };
  let curHair = {
    style: HAIR,
    color: HAIRC[QS.get('hairc')] ? QS.get('hairc') : 'black',
    cap: /^[0-9a-f]{6}$/i.test(QS.get('cap') || '') ? '#' + QS.get('cap') : (CAPC[QS.get('cap')] ? QS.get('cap') : 'red'),
  };
  let hairRuntime = null;
  const makeHair = () => createHair(head, info, OF, envU, artMats, curHair, () => olOn, () => ss, outlines);
  if (hairGlbP) info.hairReady = hairGlbP.then(gltf => {
    hairRuntime = makeHair();
    hairRuntime.add(gltf);
    hairRuntime.apply(curHair);
    return hairRuntime.out;
  });
  // Only the static editor fetches one GLB at a time. All cuts reuse one
  // material set and one head group, just like the offline bundle.
  const cuts = new Map();
  let supersedeHair;
  function selectHair() {
    const { style } = curHair;
    info.hairFailed = false;
    supersedeHair?.();
    supersedeHair = null;
    hairRuntime ??= makeHair();
    if (style === 'none' || hairRuntime.has(style)) {
      hairRuntime.apply(curHair);
      info.hairReady = Promise.resolve(hairRuntime.out);
      return;
    }
    if (!cuts.has(style)) {
      const load = new GLTFLoader().loadAsync('./hair/' + style + '.glb').then(gltf => {
        hairRuntime.add(gltf);
        if (!hairRuntime.has(style)) throw new Error('Missing hair mesh');
      }).finally(() => cuts.delete(style));
      cuts.set(style, load);
    }
    // Wake an existing waiter immediately when a slower request is superseded.
    const changed = new Promise(resolve => { supersedeHair = resolve; });
    const pending = Promise.race([cuts.get(style), changed]).then(() => {
      if (pending !== info.hairReady) return;
      hairRuntime.apply(curHair);
      onHairLoaded?.();
      return hairRuntime.out;
    }, cause => {
      if (pending === info.hairReady) info.hairFailed = true;
      throw new Error('发型资源未完整载入，请重新选择或刷新重试', { cause });
    });
    info.hairReady = pending;
    // UI selection is synchronous. Readiness checks report the failure.
    pending.catch(() => {});
  }
  // r3 · D：屏幕空间描边（默认）；?ssol=0 回反向外壳。setOutline(false) = 完全不画描边（扫描用），true = 按当前模式画
  const hulls = () => outlines;
  const hairMeshes = () => hairRuntime?.grp.children || [];
  const BG_BY_ART = {
    cel: BG, shinkai: '#ebf3fc', indie: '#fbf6ee', pen: '#fdfcf9', sketch: '#c4b7a4',
    watercolor: '#eceae4', oil: '#e8dfd0', 'oil-classic': '#ede5d6', gouache: '#f1e9da', arcane: '#d6d3cd',
    ghibli: '#cce2d0', 'cel-anime': '#ccebfb', 'court-ink': '#ede4d8',
    'pop-noir': '#cfd5f5', risograph: '#f4efe4', 'concept-paint': '#d8e0e7', 'fashion-ink': '#f7f7f4', 'wool-felt': '#f1e9dc', 'vinyl-toy': '#e8e7e3',
  };
  const FLOOR_BY_ART = {
    cel: 0xe6dccd, shinkai: 0xdce7f5, indie: 0xeee6d8, pen: 0xf1f0ec, sketch: 0xb2a490,
    watercolor: 0xe2dfd8, oil: 0xd8cdb8, 'oil-classic': 0xdccfb9, gouache: 0xe3d8c4, arcane: 0xc2beb6,
    ghibli: 0xacc58c, 'cel-anime': 0xf5d65a, 'court-ink': 0xc18251,
    'pop-noir': 0x959ece, risograph: 0xc8c3b4, 'concept-paint': 0xb4bfc9, 'fashion-ink': 0xdad9d3, 'wool-felt': 0xd8cbb8, 'vinyl-toy': 0xd2d0cb,
  };
  const applyArt = mode => {
    curArt = ART_MODES.includes(mode) ? restoreArtId(mode, isNextStudio) : 'cel';
    const idx = ART_IDX(curArt);
    const key = String(idx);
    artUni.value = idx;
    for (const m of artMats) {
      if (!m) continue;
      if (m.defines?.ART_STYLE !== key) {
        m.defines = { ...(m.defines || {}), ART_STYLE: key };
        m.needsUpdate = true;
      }
    }
    if (ss?.setArtStyle) ss.setArtStyle(idx);
    if (info.face?.setArtStyle) info.face.setArtStyle(curArt);
    else if (info.face?.inkMat) info.face.inkMat.color.set(FACE_INK);
    if (scene.background && scene.background.isColor) scene.background.set(BG_BY_ART[curArt] || BG);
    if (floor && floor.userData?.light) {
      floor.userData.light[0] = FLOOR_BY_ART[curArt] ?? 0xe6dccd;
      floor.userData.light[1] = idx > 0 ? 0.34 : 0.6;
      if (document.documentElement.dataset.theme !== 'dark') {
        floor.material.color.setHex(floor.userData.light[0]);
        floor.material.opacity = floor.userData.light[1];
      }
    }
    return curArt;
  };
  const setSceneLighting = opt => {
    if (!opt) {
      envU.uLight.value.copy(DEFAULT_LIGHT);
      envU.uUpDir.value.set(0, 1, 0);
      envU.uKeyCol.value.set(1, 1, 1);
      envU.uAmbTint.value.set(1, 1, 1);
      envU.uBounceCol.value.set(0, 0, 0);
      envU.uRimCol.value.set(0, 0, 0);
      envU.uRimDir.value.set(0.75, 0.45);
      ss?.setLightDir?.(DEFAULT_LIGHT);
      ss?.setPaperBg?.(true);
      return;
    }
    if (opt.light) { envU.uLight.value.copy(opt.light); ss?.setLightDir?.(opt.light); }
    if (opt.upDir) envU.uUpDir.value.copy(opt.upDir);
    if (opt.keyCol) envU.uKeyCol.value.set(...opt.keyCol);
    if (opt.ambTint) envU.uAmbTint.value.set(...opt.ambTint);
    if (opt.bounceCol) envU.uBounceCol.value.set(...opt.bounceCol);
    if (opt.rimCol) envU.uRimCol.value.set(...opt.rimCol);
    if (opt.rimDir) envU.uRimDir.value.set(opt.rimDir[0], opt.rimDir[1]);
    if (typeof opt.paperBg === 'boolean') ss?.setPaperBg?.(opt.paperBg);
  };
  info.outlineReady = (STYLE2 && QS.get('ssol') !== '0') ? import('./ssoutline.js').then(({ installSSOutline }) => {
    ss = installSSOutline({ renderer, scene, bones, meshes, hairMeshes, OL2, shade: outlineShade, hullMeshes: hulls });
    info.ss = window.__ssOutline = ss.info; ss.setEnabled(olOn); if (ss.setArtStyle) ss.setArtStyle(artUni.value); syncOutlineColors(); for (const h of hulls()) h.visible = false; return 'ss';
  }).catch(e => { console.error('ssoutline failed', e); return 'hull'; }) : Promise.resolve('hull');
  info.setOutline = v => { olOn = !!v; if (ss) { ss.setEnabled(olOn); for (const h of hulls()) h.visible = false; } else for (const h of hulls()) h.visible = olOn && (!h.parent || h.parent.visible); };
  info.outlineMode = () => (ss ? 'ss' : 'hull');
  // An imported character may borrow the existing outline buffers while
  // the native body is hidden. Do not wrap renderer.render a second time.
  info.setGuestOutline = guest => {
    if (!ss) return;
    ss.setGuestMeshes(guest?.meshes || null);
    ss.setEnabled(guest ? true : olOn);
    ss.setArtStyle(guest?.art ?? artUni.value);
    ss.setLightDir(guest?.light ?? envU.uLight.value);
    ss.setPaperBg(!guest);
    (guest?.shade ?? outlineShade).forEach((color, i) => ss.setRegionShade(i, color));
  };
  info.setArtStyle = applyArt;
  info.getArtStyle = () => curArt;
  info.setSceneLighting = setSceneLighting;
  info.setFaceExpr = expr => info.face ? info.face.set(expr) : { ...DEFAULT_FACE };
  info.getFaceExpr = () => info.face ? { ...info.face.state } : { ...DEFAULT_FACE };
  info.setHair = patch => {
    curHair = {
      style: HAIR_STYLE_IDS.includes(patch?.style) ? patch.style : curHair.style,
      color: HAIRC[patch?.color] ? patch.color : curHair.color,
      cap: patch?.cap ? patch.cap : curHair.cap,
    };
    if (hairByStyle) selectHair();
    else hairRuntime?.apply(curHair);
    info.hair = curHair.style;
    return { ...curHair };
  };
  info.getHair = () => ({ ...curHair });
  info.hairCatalog = { styles: HAIR_STYLES, colors: HAIR_COLORS, caps: CAP_COLORS };
  Object.defineProperty(info, 'hairGroup', { get() { return hairRuntime?.grp || null; } });
  Object.defineProperty(info, 'faceGroup', { get() { return info.face?.root || null; } });
  info.ensureMeshNormals = ensureMeshNormals;
  info.warmIdleNormals = warmIdleNormals;
  info.registerMeshes = newMeshes => {
    for (const m of newMeshes || []) {
      if (meshes.includes(m)) continue;
      pIdx.set(m, meshes.length);
      meshes.push(m);
      setupMesh(m, { deferNormals: false });
    }
    info.outlines = meshes.length;
    syncOutlineColors();
  };
  info.unregisterMeshes = oldMeshes => {
    if (!oldMeshes?.length) return;
    const set = new Set(oldMeshes);
    for (let i = meshes.length - 1; i >= 0; i--) {
      if (!set.has(meshes[i])) continue;
      const counts = regionCounts.get(meshes[i]);
      if (counts) for (let r = 0; r < counts.length; r++) info.counts[r] -= counts[r];
      info.prims.splice(i, 1);
      meshes.splice(i, 1);
    }
    pIdx.clear();
    for (let i = 0; i < meshes.length; i++) {
      pIdx.set(meshes[i], i);
      info.prims[i].prim = i;
    }
    for (const m of oldMeshes) {
      pendingSmooth.delete(m);
      for (const child of m.children.slice()) {
        if (child.userData?.__outline) { outlines.delete(child); m.remove(child); }
      }
    }
    for (let i = garmentMats.length - 1; i >= 0; i--) {
      if (!set.has(garmentMats[i].mesh)) continue;
      const mat = garmentMats[i].mat;
      garmentMats.splice(i, 1);
      if (mat) {
        const ai = artMats.indexOf(mat);
        if (ai >= 0) artMats.splice(ai, 1);
        mat.dispose?.();
      }
    }
    for (const m of oldMeshes) {
      const g = m.geometry;
      if (g) {
        if (g.morphAttributes) {
          delete g.morphAttributes.position;
          delete g.morphAttributes.normal;
        }
        g.morphTargetsRelative = false;
        g.dispose?.();
      }
    }
    info.outlines = meshes.length;
  };
  info.setWardrobeColors = nextColors => {
    if (nextColors && typeof nextColors === 'object') curColors = { ...curColors, ...nextColors };
    for (const entry of garmentMats) applyColorToEntry(entry);
    syncOutlineColors();
    return { ...curColors };
  };
  info.getWardrobeColors = () => ({ ...curColors });
  info.artModes = isNextStudio ? NEXT_ART_MODES : ART_MODES;
  return info;
}

/* ---------- 发型（刚性挂 head 骨骼 = 100% 权重绑头骨） ---------- */
const hairVS = /* glsl */`
attribute vec3 _oln;
attribute vec4 _groom;
varying vec4 vGroom;
varying vec3 vHairAxis;
uniform float uRib;
varying vec3 vN;
varying vec3 vGeoN;
varying vec3 vV;
varying vec3 vL;
varying vec3 vNL;
void main() {
  // Group the cel shadow across nearby locks. Keep a sharper turn on the fabric.
  #ifdef BUZZ_CUT
    vNL = normalize(_oln);
  #else
    vNL = normalize(mix(normal, _oln, uRib == 0.0 ? .76 : .18));
  #endif
  vN = normalize(normalMatrix * vNL);
  vGeoN = normalize(normalMatrix * normal);
  vGroom = _groom;
  #ifdef CLOUD_CUT
    vHairAxis = normalMatrix * (position-vec3(0.,.158,-.012));
  #else
    vHairAxis = normalMatrix * (position-vec3(0.,.105,.003));
  #endif
  vL = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const hairFS = /* glsl */`
uniform vec3 uScalp;
uniform vec3 uScalpShade;
varying vec4 vGroom;
varying vec3 vHairAxis;
uniform vec3 uBase;
uniform vec3 uShade;
uniform vec3 uHi;
uniform vec3 uLight;
uniform vec3 uUpDir;
uniform vec3 uKeyCol;
uniform vec3 uAmbTint;
uniform vec3 uBounceCol;
uniform vec3 uRimCol;
uniform vec2 uRimDir;
uniform float uRib;
uniform float uArt;
varying vec3 vN;
varying vec3 vGeoN;
varying vec3 vV;
varying vec3 vL;
varying vec3 vNL;
${ART_NOISE}
${hairFinish}
#if defined(BUZZ_CUT) || defined(STREET_CUT) || defined(CLOUD_CUT)
${buzzFinish}
${streetFinish}
#endif
void main() {
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  vec3 geoN = normalize(vGeoN); if (!gl_FrontFacing) geoN = -geoN;
  vec3 v = normalize(vV), l = normalize(uLight);
  float nl = dot(n, l);
  float aB = max(fwidth(nl), 1e-4);
  float b = smoothstep(0.10 - aB, 0.10 + aB, nl);           // 两阶明暗（与身体同阈值）
  #if defined(BUZZ_CUT) || defined(STREET_CUT) || defined(CLOUD_CUT)
    vec3 roundN = normalize(vHairAxis);
    float light = dot(roundN, l);
    #if ART_STYLE >= 13
      vec3 lit = applyArtShading(uBase, uShade, roundN, geoN, v, light, vL * 2.2, uKeyCol, uAmbTint, uBounceCol, uUpDir, uRimCol, uRimDir, 4);
    #elif ART_STYLE > 0
      vec3 lit = applyArtShading(uBase, uShade, n, geoN, v, nl, vL * 2.2, uKeyCol, uAmbTint, uBounceCol, uUpDir, uRimCol, uRimDir, 4);
    #else
      vec3 lit = mix(uShade * uAmbTint, uBase * uKeyCol, b);
    #endif
    #if ART_STYLE == 0 || ART_STYLE == 10 || ART_STYLE == 11 || ART_STYLE == 12
      float aa = max(.015,fwidth(light)*.71);
      float key = smoothstep(.13-aa,.13+aa,light);
      vec3 dye = uBase;
      #if ART_STYLE == 10 || ART_STYLE == 12
        dye = mix(dye,vec3(dot(dye,vec3(.3,.59,.11))),.36)*vec3(1.07,.94,.82);
      #endif
      lit = mix(mix(uShade,dye,.13)*uAmbTint,dye*uKeyCol,key);
    #endif
    lit = animeHair(lit,light);
    #ifdef BUZZ_CUT
      #if ART_STYLE > 0
        vec3 skin = applyArtShading(uScalp, uScalpShade, n, geoN, v, nl, vL, uKeyCol, uAmbTint, uBounceCol, uUpDir, uRimCol, uRimDir, 0);
      #else
        vec3 skin = mix(uScalpShade*uAmbTint, uScalp*uKeyCol*1.04, b);
      #endif
      #if ART_STYLE >= 13
        // Lineless graphic hairline & tapered side fade for editorial/print styles
        // (avoids hair-buzz.js's dark cartoon forehead & temple border lines).
        float bEdge = (vGroom.y - 0.5) * 24.0;
        float bx = vL.x * 1000.0 + 0.51 * bEdge;
        float bFringe = max(0.0, max(2.65 - 0.52 * abs(bx - 21.0), 1.96 - 0.67 * abs(bx + 14.0)));
        bEdge += bFringe * vGroom.w * smoothstep(0.04, 0.08, vL.z);
        float bCut = (vGroom.z - 0.5) * 72.0;
        float bAa = clamp(0.55 * fwidth(bEdge), 0.11, 2.3);
        float bAc = clamp(0.55 * fwidth(bCut), 0.12, 2.3);
        float bSide = 1.0 - smoothstep(-bAc, bAc, bCut);
        vec3 bCrop = mix(lit, skin, 0.22 * bSide);
        lit = mix(skin, bCrop, smoothstep(-bAa, bAa, bEdge));
        #if ART_STYLE == 16
          // Whisper-fine 0.7px technical pen hairline for Fashion Ink.
          float bLine = 1.0 - smoothstep(max(0.28, bAa * 0.45), max(0.55, bAa * 0.95), abs(bEdge));
          lit = mix(lit, vec3(0.011, 0.009, 0.009), bLine * 0.52);
        #endif
      #else
        lit = buzzHair(lit,skin);
      #endif
    #endif
  #else
    #if ART_STYLE > 0
      vec3 lit = applyArtShading(uBase, uShade, n, geoN, v, nl, vL * 2.2, uKeyCol, uAmbTint, uBounceCol, uUpDir, uRimCol, uRimDir, 4);
    #else
      vec3 lit = mix(uShade * uAmbTint, uBase * uKeyCol, b);
    #endif
    if (uRib > 0.0) {                                           // 毛线帽竖向罗纹：细的暗条
      float a = atan(vL.x, vL.z) * uRib / 6.2831853;
      float fr = abs(fract(a) - 0.5); float aw = max(fwidth(a), 1e-4);
      lit *= 1.0 - 0.10 * smoothstep(0.36 - aw, 0.36 + aw, fr);
    } else if (uRib >= -0.5) {
      lit = brushedHair(lit, nl, l, v);
    }
  #endif
  #ifndef PAINT_MEDIA
  float rimMag = dot(uRimCol, uRimCol);
  if (rimMag > 1e-5) {
    float frS = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.5);
    float rdS = dot(normalize(n.xy + 1e-5), normalize(uRimDir + vec2(1e-5, 0.0)));
    #if ART_STYLE == 4
    lit = mix(lit, vec3(0.95, 0.91, 0.84), smoothstep(0.40, 0.78, frS) * smoothstep(0.10, 0.55, rdS) * clamp(length(uRimCol) * 0.55, 0.0, 0.62));
    #else
    lit = clamp(lit + uRimCol * smoothstep(0.38, 0.78, frS) * smoothstep(0.10, 0.55, rdS) * 0.42, 0.0, 1.0);
    #endif
  }
  #endif
  #ifndef NORIM
  #if ART_STYLE == 0
    float fr2 = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.6); float aR = max(fwidth(fr2), 1e-4);
    lit += mix(uBase, vec3(1.0), 0.5) * smoothstep(0.62 - aR, 0.62 + aR, fr2) * 0.25 * b;   // 硬边缘光（弱于身体）
  #endif
  #endif
  gl_FragColor = vec4(lit, 1.0);
  #include <colorspace_fragment>
}`;
const HAIR_LINE_W = 0.0035;
const hairOl2VS = /* glsl */`
attribute vec3 _oln;
${ol2Pars}
void main() { gl_Position = ol2Clip(modelViewMatrix * vec4(position, 1.0), normalize(normalMatrix * _oln), ${OL2.hair.toFixed(3)}); }`;
const hairOlVS = /* glsl */`
attribute vec3 _oln;
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normalize(_oln) * ${HAIR_LINE_W.toFixed(4)}, 1.0); }`;
function createHair(head, info, OF, envU, artMats, init, isOlOn, getSS, outlines) {
  const resolveCap = cap => {
    if (CAPC[cap]) return CAPC[cap];
    const h = String(cap || '').replace(/^#/, '');
    if (/^[0-9a-f]{6}$/i.test(h)) return ['#' + h, '#' + new THREE.Color('#' + h).multiplyScalar(0.55).getHexString()];
    return OF.cap || CAPC.red;
  };
  const hc = HAIRC[init.color] || HAIRC.black;
  const capC = resolveCap(init.cap);
  const resolveFade = c => {
    const b = new THREE.Color(c[0]).lerp(new THREE.Color(c[1]), 0.36);
    const s = new THREE.Color(c[1]).multiplyScalar(0.88);
    return ['#' + b.getHexString(), '#' + s.getHexString()];
  };
  const fadeC = resolveFade(hc);
  const mk = (base, shade, hi, rib) => {
    const m = new THREE.ShaderMaterial({ name: 'toon-hair', defines: { ...(STYLE2 && !RIM ? { NORIM: '' } : {}), ART_STYLE: String(envU.uArt.value || 0) }, uniforms: { uBase: { value: new THREE.Color(base) }, uShade: { value: new THREE.Color(shade) }, uHi: { value: new THREE.Color(hi) }, uLight: envU.uLight, uUpDir: envU.uUpDir, uKeyCol: envU.uKeyCol, uAmbTint: envU.uAmbTint, uBounceCol: envU.uBounceCol, uRimCol: envU.uRimCol, uRimDir: envU.uRimDir, uRib: { value: rib }, uArt: envU.uArt }, vertexShader: hairVS, fragmentShader: hairFS });
    if (artMats) artMats.push(m);
    return m;
  };
  const mats = {
    hair: mk(hc[0], hc[1], hc[2], 0),
    beanie: mk(capC[0], capC[1], capC[0], 58),
    cap: mk(capC[0], capC[1], capC[0], -1),
    fade: mk(fadeC[0], fadeC[1], fadeC[0], -1),
    trim: mk(capC[1], capC[1], capC[0], -1),
    patch: mk('#fff3db', '#cebaa4', '#fff3db', -1),
  };
  // Match the underlying skin at the edge, including custom lighting and
  // the current art palette. Keep the dye shared across all hair materials.
  const skin = new THREE.Color(OF.base[0]);
  mats.hair.uniforms.uScalp = { value: skin };
  mats.hair.uniforms.uScalpShade = { value: new THREE.Color(OF.shade[0]).lerp(
    skin.clone().multiply(new THREE.Color(.78,.64,.70)),.55) };
  for (const [region, define] of [['buzz','BUZZ_CUT'],['street','STREET_CUT'],['cloud','CLOUD_CUT']]) {
    const mat = mats[region] = mk(hc[0],hc[1],hc[2],0);
    mat.defines[define] = 1;
    mat.uniforms = mats.hair.uniforms;
  }
  const olMat = STYLE2
    ? new THREE.ShaderMaterial({ name: 'toon-hair-outline-r2', uniforms: { ...ol2Uniforms(), uColor: { value: new THREE.Color(OL2.hairInk) } }, vertexShader: hairOl2VS, fragmentShader: outlineFS, side: THREE.BackSide })
    : new THREE.ShaderMaterial({ name: 'toon-hair-outline', uniforms: { uColor: { value: new THREE.Color(LINE) } }, vertexShader: hairOlVS, fragmentShader: outlineFS, side: THREE.BackSide });
  const grp = new THREE.Group(); grp.name = 'hair-root'; grp.userData.__hair = true;
  const groups = Object.fromEntries(HAIR_STYLES.filter(s => s.id !== 'none').map(s => [s.id, []]));
  const out = { style: init.style, meshes: [] };
  const add = gltf => gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const style = (o.parent && o.parent.name.startsWith('hair_') ? o.parent.name : o.name).replace(/^hair_/, '').replace(/_\d+$/, '');
    if (!groups[style]) return;
    const region = (o.material.userData && o.material.userData.region) || o.material.name;
    const m = new THREE.Mesh(o.geometry, mats[region] || mats.hair);
    m.name = o.name; m.userData.region = region; m.userData.hairStyle = style; m.frustumCulled = false; m.raycast = () => { };
    const ol = new THREE.Mesh(o.geometry, olMat);
    ol.userData.__outline = true; ol.frustumCulled = false; ol.renderOrder = -1; ol.raycast = () => { };
    m.visible = ol.visible = false;
    outlines.add(ol);
    m.add(ol); grp.add(m);
    groups[style].push({ mesh: m, ol, region, meta: { name: o.name, region, style, verts: o.geometry.attributes.position.count, tris: o.geometry.index.count / 3 } });
  });
  const apply = st => {
    const s = st?.style && (groups[st.style] || st.style === 'none') ? st.style : 'spiky';
    const c = HAIRC[st?.color] || HAIRC.black;
    const cp = resolveCap(st?.cap);
    mats.hair.uniforms.uBase.value.set(c[0]);
    mats.hair.uniforms.uShade.value.set(c[1]);
    mats.hair.uniforms.uHi.value.set(c[2]);
    const fc = resolveFade(c);
    mats.fade.uniforms.uBase.value.set(fc[0]);
    mats.fade.uniforms.uShade.value.set(fc[1]);
    mats.fade.uniforms.uHi.value.set(fc[0]);
    mats.beanie.uniforms.uBase.value.set(cp[0]);
    mats.beanie.uniforms.uShade.value.set(cp[1]);
    mats.beanie.uniforms.uHi.value.set(cp[0]);
    mats.cap.uniforms.uBase.value.set(cp[0]);
    mats.cap.uniforms.uShade.value.set(cp[1]);
    mats.cap.uniforms.uHi.value.set(cp[0]);
    mats.trim.uniforms.uBase.value.set(cp[1]);
    mats.trim.uniforms.uShade.value.set(cp[1]).multiplyScalar(.58);
    const ssActive = !!getSS?.();
    const olActive = isOlOn ? !!isOlOn() : true;
    out.style = s;
    out.meshes = [];
    for (const [k, items] of Object.entries(groups)) {
      const vis = k === s;
      for (const it of items) {
        it.mesh.visible = vis;
        it.ol.visible = vis && olActive && !ssActive;
        if (vis) out.meshes.push(it.meta);
      }
    }
    grp.name = 'hair-' + s;
    info.hair = s;
  };
  head.add(grp);   // 几何已是 head 局部坐标（静止时 head 无旋转），随头骨刚性运动
  info.hairInfo = out;
  return { out, apply, grp, mats, add, has: style => !!groups[style]?.length };
}
