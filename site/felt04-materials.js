// Seam-Fusing Material Suite for Next 04 independent mannequin.
// Exploits Next 04's shared continuous joint normal field (light04 + hipNap04 + SPLIT_SHOULDER)
// across 4 matte/soft-boundary materials so overlapping 9+30 shells visually fuse into one body:
//   0: wool-felt     (手工毛毡 · 精修版：三平面毛纹 + 均匀洗牌微纤维，保留温暖手作绒晕)
//   1: flocked-suede (麂皮植绒：身体不绘制长绒、细腻短绒肌理 + 柔和丝绒掠射光，浅底层次极稳)
//   2: sculpt-clay   (素烧陶泥：身体不绘制长绒、哑光矿砂微粒 + 包裹漫反射，如手捏融接泥坯)
//   3: soft-wax      (柔雾软蜡：身体不绘制长绒、磨砂半透蜡质 + 次表面暖色透光散射，润泽消缝)

import * as THREE from './vendor/three.module.min.js';

export const FELT04_MATERIALS = Object.freeze([
  { id: 'wool-felt',     mode: 0, name: '手工毛毡', short: '毛毡',   usesPile: true,  color: 0xf5f0e8, sub: '米白原毛多孔针毡与蓬松卷曲飞毛（经典默认）', sw: 'linear-gradient(135deg,#fcfaf6 0%,#efe8dd 58%,#c6bcb0 100%)' },
  { id: 'flocked-suede', mode: 1, name: '麂皮植绒', short: '植绒',   usesPile: false, color: 0xe5cbb0, sub: '细腻短绒与丝绒掠射光，身体不绘制长绒', sw: 'linear-gradient(135deg,#f4e5d4 0%,#d7b593 58%,#8d6a4c 100%)' },
  { id: 'sculpt-clay',   mode: 2, name: '素烧陶泥', short: '陶泥',   usesPile: false, color: 0xddd0be, sub: '哑光矿砂颗粒与包裹漫反射，重叠如手捏泥坯融接', sw: 'linear-gradient(135deg,#eee4d6 0%,#cbbba6 58%,#7c6d5c 100%)' },
  { id: 'soft-wax',      mode: 3, name: '柔雾软蜡', short: '软蜡',   usesPile: false, color: 0xf0e1ce, sub: '次表面暖色散射与亲肤磨砂玉感，柔和吃掉接缝影', sw: 'linear-gradient(135deg,#fff3e4 0%,#ebc7a6 55%,#c47d5a 100%)' },
].map(Object.freeze));

export const FELT04_MAT_IDS = Object.freeze(FELT04_MATERIALS.map(m => m.id));
export const FELT04_MAT_MAP = Object.freeze(Object.fromEntries(FELT04_MATERIALS.map(m => [m.id, m])));

// Coatings and shaped cuts share a material across the mesh and wool strands.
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
  { id: 'mock-neck', mode: 3, name: '无袖半高领针织衫', short: '半高领' },
  { id: 'cropped-jacket', mode: 4, name: '收腰立领短夹克', short: '夹克' },
  { id: 'wrap-top', mode: 5, name: '斜襟长袖上衣', short: '斜襟' },
].map(Object.freeze));
export const FELT04_TOP_IDS = Object.freeze(FELT04_TOPS.map(t => t.id));
export const FELT04_TOP_MAP = Object.freeze(Object.fromEntries(FELT04_TOPS.map(t => [t.id, t])));

export const FELT04_BOTTOMS = Object.freeze([
  { id: 'none',       mode: 0, name: '无下装',   short: '无' },
  { id: 'shorts',     mode: 1, name: '贴身短裤', short: '短裤' },
  { id: 'compression', mode: 6, name: '膝上压缩短裤', short: '压缩裤', defaultColor: '#112f34',
    sub: '加高的纯色宽腰头，裤口在膝盖上方一点，后侧略高。弧线、04 编号和三道斜纹只在大腿上，不跨髋、膝关节。' },
  { id: 'long-pants', mode: 2, name: '贴身长裤', short: '长裤' },
  { id: 'cigarette', mode: 3, name: '九分烟管裤', short: '烟管' },
  { id: 'tailored', mode: 4, name: '高腰中缝直筒裤', short: '直筒' },
  { id: 'bootcut', mode: 5, name: '修身微喇裤', short: '微喇' },
].map(Object.freeze));
export const FELT04_BOTTOM_IDS = Object.freeze(FELT04_BOTTOMS.map(b => b.id));
export const FELT04_BOTTOM_MAP = Object.freeze(Object.fromEntries(FELT04_BOTTOMS.map(b => [b.id, b])));

// One-click coordinated looks. Do not change the user's pose, face or camera.
export const FELT04_LOOKS = Object.freeze([
  { id:'sand', name:'黑茶燕麦', top:'mock-neck', bottom:'tailored', topColor:'#28262a', bottomColor:'#b9a892',
    hair:'curls', hairColor:'#302221', shoeStyle:'shell-toe', shoeColor:'classic-wb', material:'flocked-suede' },
  { id:'chalk', name:'象牙墨蓝', top:'cropped-jacket', bottom:'cigarette', topColor:'#e6e3db', bottomColor:'#252933',
    hair:'quiff', hairColor:'#29222a', shoeStyle:'retro-runner', shoeColor:'stealth-black', material:'sculpt-clay' },
  { id:'berry', name:'酒红乌梅', top:'wrap-top', bottom:'bootcut', topColor:'#77283d', bottomColor:'#302a34',
    hair:'topknot', hairColor:'#271c21', shoeStyle:'puma-suede', shoeColor:'black-white', material:'soft-wax' },
].map(Object.freeze));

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
  { hex: FELT04_BOTTOM_MAP.compression.defaultColor, name: '深青黑' },
  { hex: '#2f598a', name: '牛仔蓝' },
  { hex: '#8c765a', name: '卡其' },
  { hex: '#3f5746', name: '军绿' },
  { hex: '#6c3b38', name: '酒红' },
  { hex: '#5d6570', name: '岩灰' },
  { hex: '#dfd8cc', name: '米灰' },
].map(Object.freeze));

export const FELT04_FACE_IDS = Object.freeze(['none', 'bead']);

// Modes 6+ and buzz share the cropped temple and nape below the 3D crown.
export const FELT04_HAIRS = Object.freeze([
  { id: 'none', mode: 0, name: '光头', short: '光头' },
  { id: 'buzz', mode: 1, name: '圆寸', short: '圆寸' },
  { id: 'spiky', mode: 6, name: '刺猬头 · Next 03 移植', short: '刺猬头' },
  { id: 'dreads', mode: 7, name: '散开脏辫', short: '散开脏辫' },
  { id: 'quiff', mode: 2, name: '偏分短发', short: '偏分' },
  { id: 'curls', mode: 3, name: '蓬松短卷', short: '短卷' },
  { id: 'topknot', mode: 4, name: '高丸子头', short: '丸子' },
  { id: 'twin-buns', mode: 5, name: '双丸子头', short: '双丸' },
].map(Object.freeze));

export const FELT04_HAIR_IDS = Object.freeze(FELT04_HAIRS.map(h => h.id));
export const FELT04_HAIR_MAP = Object.freeze(Object.fromEntries(FELT04_HAIRS.map(h => [h.id, h])));
export const FELT04_DEFAULT_HAIR_COLOR = '#2b2833';

export const FELT04_HAIR_SWATCHES = Object.freeze([
  { id: 'black',    hex: '#2b2833', name: '酷黑' },
  { id: 'brown',    hex: '#593b2c', name: '暖棕' },
  { id: 'blonde',   hex: '#cfa963', name: '亚麻金' },
  { id: 'silver',   hex: '#cfd4de', name: '银白' },
  { id: 'navy',     hex: '#283b61', name: '深蓝' },
  { id: 'wine',     hex: '#6d2c3b', name: '酒红' },
  { id: 'ashgreen', hex: '#49685f', name: '雾灰绿' },
  { id: 'pink',     hex: '#cf7d94', name: '樱花粉' },
].map(Object.freeze));

export function normalizeFelt04Hair(id) {
  const k = String(id || '').toLowerCase().trim();
  if (Object.hasOwn(FELT04_HAIR_MAP, k)) return k;
  if (k === 'buzz' || k === 'crew' || k === 'short' || k === 'on' || k === '1' || k === 'true') return 'buzz';
  return 'none';
}

export function normalizeFelt04HairColor(val, fallback = FELT04_DEFAULT_HAIR_COLOR) {
  const k = String(val || '').trim().toLowerCase();
  const sw = FELT04_HAIR_SWATCHES.find(x => x.id === k);
  if (sw) return sw.hex;
  return normalizeFelt04Hex(k, fallback);
}

// Four articulated Next 04 3D sneaker silhouettes (all synced to active Next 04 material:
// wool-felt + matching 3D wool flyaways / flocked-suede / sculpt-clay / soft-wax!).
export const FELT04_SHOE_STYLES = Object.freeze([
  { id: 'shell-toe',    mode: 1, name: '贝壳头',     short: '贝壳头',   sub: '经典 7 肋立体贝壳头、平底杯底与三条平行斜杠', defaultColor: 'classic-wb' },
  { id: 'aj1-low',      mode: 2, name: 'AJ1 低帮',   short: 'AJ1 低帮', sub: '1985 经典低帮篮球板鞋 · 分色鞋头挡泥板、透气孔与流线侧标', defaultColor: 'chicago' },
  { id: 'puma-suede',   mode: 3, name: 'PUMA Suede', short: 'Suede',    sub: '传奇 B-Boy 翻毛皮板鞋 · 经典流线弯刀条、宽扁街舞大鞋带与厚实硫化底', defaultColor: 'black-white' },
  { id: 'retro-runner', mode: 0, name: '功夫跑鞋',   short: '功夫跑鞋', sub: '复古锯齿大底、楔形中底与交叉侧纹慢跑鞋', defaultColor: 'bruce-yellow' },
].map(Object.freeze));

export const FELT04_SHOE_STYLE_IDS = Object.freeze(FELT04_SHOE_STYLES.map(s => s.id));
export const FELT04_SHOE_STYLE_MAP = Object.freeze(Object.fromEntries(FELT04_SHOE_STYLES.map(s => [s.id, s])));
export const FELT04_DEFAULT_SHOE_STYLE = 'retro-runner';

export const FELT04_SHOE_COLORWAYS = Object.freeze({
  'shell-toe': Object.freeze([
    { id: 'classic-wb',   name: '经典白黑',   sw: ['#f1eee8', '#1b1d24', '#e8e3d8'], primary: '#f1eee8', secondary: '#ece8de', accent: '#1b1d24', quarter: '#f1eee8', sole: '#e6e1d6', lace: '#f3f1ec' },
    { id: 'white-red',    name: '白红复古',   sw: ['#f1eee8', '#c4282e', '#e8e3d8'], primary: '#f1eee8', secondary: '#ece8de', accent: '#c4282e', quarter: '#f1eee8', sole: '#e6e1d6', lace: '#f3f1ec' },
    { id: 'black-gold',   name: '黑金酷黑',   sw: ['#1e2028', '#efeae0', '#d4a63e'], primary: '#1e2028', secondary: '#1a1c22', accent: '#efeae0', quarter: '#1e2028', sole: '#181a20', lace: '#1f2128' },
    { id: 'cream-green',  name: '奶白复古绿', sw: ['#ebe4d6', '#245c3e', '#dfd7c6'], primary: '#ebe4d6', secondary: '#e6dfd0', accent: '#245c3e', quarter: '#ebe4d6', sole: '#ddd5c5', lace: '#f0eadc' },
    { id: 'white-royal',  name: '白蓝清爽',   sw: ['#f1eee8', '#2456b2', '#e8e3d8'], primary: '#f1eee8', secondary: '#ece8de', accent: '#2456b2', quarter: '#f1eee8', sole: '#e6e1d6', lace: '#f3f1ec' },
    { id: 'triple-white', name: '纯白经典',   sw: ['#f4f2ed', '#e4e0d8', '#dcd7ce'], primary: '#f3f1ec', secondary: '#ece9e2', accent: '#ddd8ce', quarter: '#f3f1ec', sole: '#e8e4dc', lace: '#f6f4ef' },
  ].map(Object.freeze)),
  'aj1-low': Object.freeze([
    { id: 'chicago', name: '芝加哥红白黑', sw: ['#c8242b', '#f1eee8', '#1a1c22'], primary: '#c8242b', secondary: '#efeae2', accent: '#1a1c22', quarter: '#f1eee8', sole: '#c8242b', lace: '#1a1c22', vamp: '#f1eee8' },
    { id: 'panda',   name: '熊猫黑白',     sw: ['#1c1e24', '#f1eee8', '#dcd8cf'], primary: '#1c1e24', secondary: '#efeae2', accent: '#1c1e24', quarter: '#f1eee8', sole: '#1c1e24', lace: '#1c1e24', vamp: '#f1eee8' },
    { id: 'unc',     name: '北卡蓝白',     sw: ['#5ea6d8', '#f1eee8', '#1c2230'], primary: '#5ea6d8', secondary: '#efeae2', accent: '#1c2230', quarter: '#f1eee8', sole: '#5ea6d8', lace: '#1c2230', vamp: '#f1eee8' },
    { id: 'bred',    name: '黑红禁穿',     sw: ['#1a1c22', '#c8242b', '#efeae2'], primary: '#1a1c22', secondary: '#efeae2', accent: '#c8242b', quarter: '#1a1c22', sole: '#c8242b', lace: '#1a1c22', vamp: '#c8242b' },
    { id: 'shadow',  name: '影子灰黑',     sw: ['#1e2026', '#8a8f99', '#efeae2'], primary: '#1e2026', secondary: '#efeae2', accent: '#8a8f99', quarter: '#1e2026', sole: '#1e2026', lace: '#1e2026', vamp: '#8a8f99' },
    { id: 'mocha',   name: '倒钩摩卡棕',   sw: ['#6d4c38', '#ede7da', '#1d1e24'], primary: '#6d4c38', secondary: '#ece5d6', accent: '#1d1e24', quarter: '#ede7da', sole: '#5d3f2e', lace: '#1d1e24', vamp: '#ede7da' },
  ].map(Object.freeze)),
  'puma-suede': Object.freeze([
    { id: 'black-white',   name: '经典黑白金', sw: ['#1c1e24', '#f0ece3', '#d4a63e'], primary: '#1c1e24', secondary: '#eae4d6', accent: '#f0ece3', quarter: '#1c1e24', sole: '#ddd6c6', lace: '#f2eee6' },
    { id: 'crimson-white', name: '热血红白',   sw: ['#be262e', '#f2eee6', '#e6dfd0'], primary: '#be262e', secondary: '#ece6d8', accent: '#f2eee6', quarter: '#be262e', sole: '#dfd8c8', lace: '#f2eee6' },
    { id: 'royal-white',   name: '皇家蓝白',   sw: ['#224fa6', '#f2eee6', '#e6dfd0'], primary: '#224fa6', secondary: '#ece6d8', accent: '#f2eee6', quarter: '#224fa6', sole: '#dfd8c8', lace: '#f2eee6' },
    { id: 'forest-white',  name: '祖母绿白',   sw: ['#216144', '#f2eee6', '#e6dfd0'], primary: '#216144', secondary: '#ece6d8', accent: '#f2eee6', quarter: '#216144', sole: '#dfd8c8', lace: '#f2eee6' },
    { id: 'mocha-gum',     name: '焦糖生胶',   sw: ['#9e6b43', '#efe8da', '#a87442'], primary: '#9e6b43', secondary: '#b07b48', accent: '#efe8da', quarter: '#9e6b43', sole: '#966436', lace: '#efe8da' },
    { id: 'sakura-cream',  name: '樱粉奶白',   sw: ['#d88c9a', '#f3ede2', '#e8e0d2'], primary: '#d88c9a', secondary: '#eee8dc', accent: '#f3ede2', quarter: '#d88c9a', sole: '#e2dacb', lace: '#f3ede2' },
  ].map(Object.freeze)),
  'retro-runner': Object.freeze([
    { id: 'bruce-yellow',  name: '功夫黄黑', sw: ['#f2c21a', '#18191e', '#ece4d2'], primary: '#f2c21a', secondary: '#ece4d2', accent: '#18191e', quarter: '#e4b315', sole: '#1d1e24', lace: '#1b1c22' },
    { id: 'classic-wr',    name: '白红复古', sw: ['#f0ece4', '#c6282e', '#233352'], primary: '#f0ece4', secondary: '#eae3d6', accent: '#c6282e', quarter: '#dfd8cb', sole: '#1f222a', lace: '#f0ece4' },
    { id: 'navy-cream',    name: '藏青米白', sw: ['#233352', '#eee7d8', '#c69a45'], primary: '#233352', secondary: '#eee7d8', accent: '#eee7d8', quarter: '#1c2944', sole: '#1a1d26', lace: '#eee7d8' },
    { id: 'stealth-black', name: '武士酷黑', sw: ['#1f222a', '#484e5c', '#dcd6ca'], primary: '#1f222a', secondary: '#ded8cc', accent: '#484e5c', quarter: '#181a21', sole: '#14161c', lace: '#1c1e24' },
  ].map(Object.freeze)),
});

export function normalizeFelt04ShoeStyle(id) {
  const k = String(id || '').toLowerCase().trim();
  if (FELT04_SHOE_STYLE_MAP[k]) return k;
  if (k === 'superstar' || k === 'adidas' || k === 'shell' || k === 'shelltoe') return 'shell-toe';
  if (k === 'aj1' || k === 'jordan' || k === 'jordan1' || k === 'aj1low' || k === 'dunk') return 'aj1-low';
  if (k === 'puma' || k === 'suede' || k === 'pumasuede' || k === 'studio' || k === 'bboy') return 'puma-suede';
  if (k === 'runner' || k === 'bruce' || k === 'bruce-lee' || k === 'onitsuka' || k === 'kungfu') return 'retro-runner';
  return FELT04_DEFAULT_SHOE_STYLE;
}

export function resolveFelt04ShoePalette(styleId, colorId) {
  const style = normalizeFelt04ShoeStyle(styleId);
  const list = FELT04_SHOE_COLORWAYS[style] || FELT04_SHOE_COLORWAYS['retro-runner'];
  const raw = String(colorId || '').trim().toLowerCase();
  const preset = list.find(c => c.id === raw);
  if (preset) return { id: preset.id, ...preset, vamp: preset.vamp || preset.primary };
  const hexMatch = raw.replace(/^#/, '');
  if (/^[0-9a-f]{6}$/.test(hexMatch) || /^[0-9a-f]{3}$/.test(hexMatch)) {
    const hex = '#' + (hexMatch.length === 3 ? hexMatch.split('').map(c => c + c).join('') : hexMatch);
    const col = new THREE.Color(hex);
    const luma = col.r * 0.299 + col.g * 0.587 + col.b * 0.114;
    const dark = luma < 0.34;
    const lightInk = '#f1ede4', darkInk = '#1b1d24', creamSole = '#ebe5d8';
    if (style === 'aj1-low') {
      return {
        id: hex, name: hex,
        primary: hex, secondary: creamSole, accent: dark ? '#242730' : darkInk,
        quarter: lightInk, vamp: lightInk, sole: hex, lace: darkInk,
      };
    }
    if (style === 'shell-toe') {
      return {
        id: hex, name: hex,
        primary: dark ? hex : lightInk, secondary: dark ? '#1a1c22' : creamSole,
        accent: dark ? lightInk : hex, quarter: dark ? hex : lightInk,
        vamp: dark ? hex : lightInk, sole: dark ? '#181a20' : '#e4dfd4', lace: dark ? '#1f2128' : lightInk,
      };
    }
    if (style === 'puma-suede') {
      return {
        id: hex, name: hex,
        primary: hex, secondary: creamSole, accent: dark ? lightInk : (luma > 0.72 ? darkInk : lightInk),
        quarter: hex, vamp: hex, sole: '#ded8ca', lace: dark ? lightInk : (luma > 0.72 ? darkInk : lightInk),
      };
    }
    return {
      id: hex, name: hex,
      primary: hex, secondary: creamSole, accent: dark ? lightInk : darkInk,
      quarter: hex, vamp: hex, sole: darkInk, lace: dark ? lightInk : darkInk,
    };
  }
  const def = list[0];
  return { id: def.id, ...def, vamp: def.vamp || def.primary };
}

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
// matching colored wool fibers using the same color uniforms.).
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
uniform float uFeltHair;
uniform vec3 uFeltHairCol;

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

// Shared by the solid surface and the dyed strands. All measurements in mm.
float band04(float d, float halfWidth) {
  return 1.0-smoothstep(halfWidth-1.1,halfWidth+1.1,abs(d));
}
float box04(vec2 p,vec2 size,float r) {
  vec2 q=abs(p)-size+r;
  return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r;
}
// A quiet leading edge under the locks, with the original temple and nape.
// Shared in head-local space by the solid dye and the fibre roots.
float croppedEdge04(float a) {
  float brow = uFeltHair == 6. ? 1718.5 : 1723.;
  return mix(brow, 1693., smoothstep(40., 46., a))
               - 30. * smoothstep(48., 68., a)
               + 20. * smoothstep(68., 82., a)
               - 54. * smoothstep(94., 153., a);
}
// Compression shorts. Draft on the rest surface so the flatlock seams,
// hem and marks follow the same deformation as the underlying thigh.
float compressionHem04(vec3 p) {
  // Raise the back edge clear of the knee crease.
  return 553. + .05*(abs(p.x)-102.) + 12.*(1.-smoothstep(-44.,54.,p.z));
}
vec3 compression04(vec3 p, float waist, float hem, vec3 dye) {
  vec3 base=max(dye,vec3(.004));
  // The pelvis only carries the solid elastic band. No design crosses
  // the boundary between the two independently rotating surfaces.
  if (uFeltPart<.5) return base*mix(.59,1.,smoothstep(36.,39.,waist-p.y));
  if (p.y>=806.) return base;

  float x=abs(p.x), y=p.y, h=y-hem;
  float front=smoothstep(8.,53.,p.z);
  float light=dot(base,vec3(.213,.715,.072));
  vec3 silver=mix(vec3(.32,.39,.45),base*.27,smoothstep(.15,.55,light));
  // One tapered stripe per thigh, ending well below the hip pivot.
  float t=clamp(h/250.,0.,1.);
  float cx=104.-.049*(y-494.);
  float arc=x-cx+6.-13.*t-38.*t*t;
  float stop=1.-smoothstep(759.,806.,y);
  float side=mix(smoothstep(cx+8.,cx+50.,x),smoothstep(-1.,1.,arc),front)*stop;
  vec3 cloth=base*mix(vec3(1.),vec3(.52,.61,.72),side);
  float piping=band04(arc,2.4)*stop*front*smoothstep(10.,16.,h);
  cloth=mix(cloth,silver,.64*piping);
  cloth=mix(cloth,base*.46,1.-smoothstep(10.,13.,h));
  cloth*=1.-.38*band04(h-14.,1.2);
  // A small slanted 04 number and a matching three-stroke insignia.
  float printMask=0.;
  if (uFeltPart<.5) return cloth;
  if (p.x<0. && h<62.) {
    vec2 q=vec2(p.x+123.-.16*(h-36.),h-36.)*1.1;
    float zero=abs(box04(q+vec2(10.,0.),vec2(6.7,12.),3.))-2.3;
    float four=min(box04(q-vec2(14.,0.),vec2(2.2,14.),.5),
                   box04(q-vec2(10.,-3.),vec2(9.,2.),.5));
    four=min(four,box04(vec2(q.x-4.-.32*q.y,q.y-5.),vec2(2.2,9.),.5));
    printMask=1.-smoothstep(-.8,.8,min(zero,four));
  } else if (p.x>0. && y>720.) {
    vec2 q=vec2(x-79.,y-764.);
    q=vec2(.86*q.x-.51*q.y,.51*q.x+.86*q.y);
    float mark=min(box04(q-vec2(0.,11.),vec2(21.,3.2),1.2),
                   box04(q-vec2(4.,0.),vec2(17.,3.2),1.2));
    mark=min(mark,box04(q-vec2(8.,-11.),vec2(13.,3.2),1.2));
    printMask=1.-smoothstep(-1.,1.,mark);
  }
  return mix(cloth,silver,.92*front*printMask);
}

vec3 evalFelt04Suit(vec3 pMm, vec3 nRest, vec3 skinCol, out float suitSeam, float feltFuzzEdge, out float hairMask) {
  suitSeam = 0.0;
  hairMask = step(4.5,uFeltPart);
  if (uFeltPart > 4.5) return uFeltHairCol;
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

  // The 03 crest has cropped sides. Trace the temple point and ear arch
  // on the 04 skin instead of layering the differently shaped 03 scalp.
  if ((uFeltHair > 5.5 || uFeltHair == 1.) && uFeltPart < 0.5 && y > 1600.) {
    float a = degrees(atan(max(ax, .001), z));
    // Retain a fine felt edge across the brow and full texture at the nape.
    float d = y - croppedEdge04(a) + edgeJitter*mix(.34,.75,smoothstep(44.,72.,a));
    if (d > -1.5) {
      float undercut = smoothstep(35., 54., a);
      float fade = undercut * (1. - smoothstep(0., 55., d));
      float blend = .09*fade + .025*undercut;
      vec3 crop = mix(uFeltHairCol, skinCol, blend);
      hairMask = smoothstep(-1.5, 1.5, d);
      return mix(skinCol, crop, hairMask);
    }
    return skinCol;
  }

  // Scalp backing below the longer swept styles.
  if (uFeltHair > 1.5 && uFeltPart < 0.5 && y > 1700.) {
    // 1) Upper crown + forehead hairline (clean gentle arc at y=1711 mm, ~25 mm above brow ridge)
    float browY = 1711.0 + 3.0 * smoothstep(26.0, 56.0, ax);
    // 2) Neat short buzz temple right in front of upper ear (tucked cleanly at z < 34 mm, down to y=1678 mm)
    float sideburnX = smoothstep(50.0, 64.0, ax);
    float sideburnFront = 1.0 - smoothstep(25.0, 35.0, zE - (yE - 1678.0) * 0.16);
    float sideburnY = mix(browY, 1678.0, sideburnX * sideburnFront);
    // 3) Clean rounded occipital nape behind the ears (y=1628 mm at rear center, clear of neck)
    float napeY = 1628.0 + 18.0 * smoothstep(30.0, 66.0, ax);
    float frontW = smoothstep(-22.0, 14.0, zE);
    float hairLineY = mix(napeY, sideburnY, frontW);
    float aboveLine = smoothstep(hairLineY - 1.5, hairLineY + 1.5, yE);

    // 4) Tight analytical ear exclusion hugging actual sculpted ear rim (0% ear stain, no tall gap!)
    float earY = (yE - 1666.0) / 28.5;
    float earZ = (zE - (4.0 - (yE - 1666.0) * 0.22)) / 18.5;
    float earClear = mix(1.0, smoothstep(0.96, 1.08, length(vec2(earY, earZ))), smoothstep(52.0, 64.0, ax));

    float inBuzz = aboveLine * earClear;
    if (inBuzz > 0.002) {
      vec3 buzzCol = feltFuzzEdge > 0.5 ? uFeltHairCol * 1.04 : uFeltHairCol;
      hairMask = inBuzz;
      return mix(skinCol, buzzCol, inBuzz);
    }
  }

  // Mode A: Custom Mix-and-Match Pure Solid-Color Fitted Apparel (Top x Bottom)
  if (uFeltSuit < 0.5) {
    if (uFeltTop < 0.5 && uFeltBottom < 0.5) return skinCol;

    bool tank = uFeltTop==3.;
    bool jacket = uFeltTop==4.;
    bool wrap = uFeltTop==5.;
    bool compression = uFeltBottom==6.;
    bool pressed = uFeltBottom>2.5 && !compression;
    float waistY = pressed ? 1026. : 978.;
    float front = smoothstep(0.,53.,z);
    if (compression) waistY=1022.-10.*front+6.*smoothstep(35.,132.,ax);
    float crewCut = 1478.-34.*smoothstep(-24.,55.,z)*exp(-pow(ax/72.,2.));
    if (tank) crewCut=1519.-4.*front;
    if (jacket) crewCut=1509.-12.*front;
    if (wrap) crewCut=mix(1474.,min(1474.,1331.+1.48*ax),front);
    float inTop = 0.0;
    float inBottom = 0.0;
    float seam = 0.0;

    // 1) Fitted Top: crew-neck short-sleeve (mid-upper-arm) or long-sleeve (wrist)
    if (uFeltTop > 0.5) {
      if (uFeltPart < 0.5) {
        // Core (torso/chest/back/shoulder socket): smooth curved U crew-neck -> beltline hem
        float crewY = crewCut;
        float underCrew = 1.0 - smoothstep(crewY - 2.2, crewY + 2.2, yE);
        float aboveWaist = smoothstep(waistY - 2.2, waistY + 2.2, yE);
        inTop = underCrew * aboveWaist;
        if (tank) {
          float armhole=177.-45.*smoothstep(1258.,1410.,yE)-22.*smoothstep(1410.,1470.,yE);
          float edge=armhole-ax;
          inTop*=smoothstep(-2.,2.,edge);
          seam+=.55*inTop*band04(edge-7.,2.);
        }
        float collarRim = (1.0 - smoothstep(0.9, 3.0, abs(yE - crewY))) * 0.55;
        float collarRib = (1.0 - smoothstep(0.9, 2.8, abs(yE - (crewY - 9.5)))) * 0.28;
        float hemCrease = (1.0 - smoothstep(0.9, 3.2, abs(yE - waistY))) * 0.58;
        seam += (collarRim + collarRib + hemCrease) * inTop;
      } else if (uFeltPart < 1.5) {
        // Arm (UpperArm + Forearm): perpendicular sleeve cuff
        if (tank) {
          inTop = 0.;
        } else if (uFeltTop < 1.5) {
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
        if (compression) {
          inBottom = smoothstep(-1.6,1.6,yE-compressionHem04(pMm));
        } else if (uFeltBottom < 1.5) {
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
        if (pressed) {
          float hem=uFeltBottom==3. ? 123. : (uFeltBottom==4. ? 95. : 80.);
          inBottom=smoothstep(hem-1.,hem+2.,yE);
        } else if (!compression && uFeltBottom > 1.5) {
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
    if (uFeltTop>2.5 && inTop>0.) {
      float neck=crewCut-yE;
      vec3 ink=vec3(.016,.019,.024);
      if (uFeltPart<.5) {
        if (tank) {
          // A narrow rib at the neck and subtle vertical knit channels.
          float rib=cos(pMm.x*1.52+z*.05);
          topCol*=1.+.038*rib-.17*band04(neck-17.,17.);
          topCol*=1.-.26*band04(neck-35.,1.5);
        } else if (jacket) {
          float hem=yE-1031.;
          float yoke=yE-1362.+.24*ax;
          float line=ax-91.-.15*(yE-1155.);
          float welt=band04(ax-106.-.33*(yE-1132.),4.)*band04(yE-1132.,50.);
          topCol*=1.-.23*band04(yoke,1.8)-.22*band04(line,1.5)*smoothstep(15.,70.,hem)*(1.-smoothstep(1330.,1365.,yE));
          topCol*=1.-.56*front*welt;
          topCol=mix(topCol,ink,1.-smoothstep(0.,2.,hem));
          topCol=mix(topCol,ink,max(band04(hem-6.,4.),band04(neck-5.,3.)));
          float zip=front*band04(ax,5.);
          topCol=mix(topCol,ink,zip);
          topCol=mix(topCol,vec3(.54,.51,.44),zip*band04(ax,1.4));
          topCol=mix(topCol,vec3(.56,.51,.42),front*band04(ax,5.)*band04(neck-23.,13.));
        } else {
          float fold=yE-1331.+1.48*pMm.x;
          float wrapEdge=min(neck,abs(fold)*.56);
          float panel=smoothstep(-1.,1.,fold);
          topCol*=1.-.18*front*(1.-panel)-.18*band04(wrapEdge-14.,14.)*front;
          topCol*=1.-.32*band04(wrapEdge-28.,1.5)*front;
        }
      } else {
        float cuff=yE-892.;
        topCol*=1.-.15*band04(cuff-21.,20.);
        if (jacket) {
          float up=clamp((y-1134.)/262.,0.,1.);
          float line=z+19.-11.*up-38.*clamp((1134.-y)/254.,0.,1.);
          float outer=smoothstep(222.-40.*up,246.-40.*up,ax);
          topCol=mix(topCol,ink,outer*band04(line,3.8)*smoothstep(9.,13.,cuff));
          topCol=mix(topCol,ink,band04(cuff-6.,4.));
        }
      }
    }
    if (compression && inBottom>0.) {
      botCol=compression04(pMm,waistY,compressionHem04(pMm),uFeltBottomCol);
    }
    if (pressed && inBottom>0.) {
      if (uFeltPart<.5) {
        float level=yE-1005.;
        vec3 belt=botCol*.49;
        if (uFeltBottom==4.) belt=vec3(.047,.031,.023);
        if (uFeltBottom==5.) belt=botCol*.82;
        botCol=mix(botCol,belt,band04(level,16.));
        float loop=band04(ax-75.,6.)*band04(level,20.)*front;
        if (uFeltBottom==4.) botCol=mix(botCol,uFeltBottomCol*.84,loop);
        vec2 q=vec2(ax,level);
        float clasp=max(box04(q,vec2(23.,14.),3.),-box04(q,vec2(18.,9.),2.));
        if (uFeltBottom==4.) botCol=mix(botCol,vec3(.67,.52,.32),front*(1.-smoothstep(-1.,1.,clasp)));
        if (uFeltBottom==5.) {
          vec2 offset=vec2(pMm.x-81.,level);
          float tab=box04(offset,vec2(16.,4.),2.);
          botCol=mix(botCol,vec3(.56,.39,.24),front*(1.-smoothstep(-1.,1.,tab)));
        }
      } else {
        float crease=ax-104.-(494.-y)*(y>494. ? .049 : .061);
        float longitudinal=1.-smoothstep(741.,843.,y);
        botCol*=1.+.085*band04(crease,2.)*longitudinal;
        float hem=uFeltBottom==3. ? 123. : (uFeltBottom==4. ? 95. : 80.);
        botCol*=1.-.20*band04(yE-hem-11.,1.3);
      }
    }
    vec3 col = skinCol;
    if (uFeltPart<.5 && uFeltTop>.5 && uFeltBottom>.5 && yE<waistY+2.2) inBottom=1.;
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
export function getNapTexture() {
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
 * (`uFeltMode`, `uFeltBaseCol`) so switching between all 4 materials uses the same shader while keeping binding.js's vertex deformation & normal fusion intact.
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
    shader.uniforms.uFeltHair = sharedUniforms.uFeltHair;
    shader.uniforms.uFeltHairCol = sharedUniforms.uFeltHairCol;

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
        // Use the same irregular hairline on the scalp and its wool fibres.
        float woolEdge = (uFeltMode < .5 || (uFeltHair > .5 && pRestMm.y > 1600.)) ? 1. : 0.;
        float suitSeam = 0.0, hairMask;
        vec3 baseTone = evalFelt04Suit(pRestMm, normalize(woolN), uFeltBaseCol, suitSeam, woolEdge, hairMask);
        diffuseColor.rgb *= baseTone;
        // Dark dyes hide small variations in the common nap texture, while a
        // pale grazing highlight outlines every lock. Balance both in linear RGB.
        // Both the cropped scalp and the separate locks always use wool.
        float surfaceMode = hairMask > .5 ? 0. : uFeltMode;
        float darkDye = hairMask * (1.-smoothstep(.03,.65,dot(baseTone,vec3(.213,.715,.072))));

        vec3 mixW = pow(abs(woolN), vec3(5.0));
        mixW /= max(dot(mixW, vec3(1.0)), 0.00001);

        float texScale = surfaceMode < 0.5 ? 2.65 : (surfaceMode < 1.5 ? 4.85 : (surfaceMode < 2.5 ? 6.6 : 8.2));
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

        if (surfaceMode < 0.5) {
          // 0: Plush Hand-Needle-Felted Raw Ivory Wool — clean milky off-white melange & soft pores
          float tuftVal = 1.0 + amount * (woolTangle * 0.25 + woolBatt * 0.16 + macroCloud * 0.11 + woolNep * 0.18);
          // Natural undyed milk-ivory to pale oatmeal melange (clean off-white, zero yellow straw cast!)
          vec3 melangeTint = mix(
            vec3(0.935, 0.910, 0.880),
            vec3(1.045, 1.038, 1.022),
            clamp(0.5 + woolNep * 1.15 + woolBatt * 0.55 + macroCloud * 0.85, 0.0, 1.0)
          );
          tuftVal += darkDye * (.23*woolTangle + .20*woolBatt + .18*woolNep);
          diffuseColor.rgb *= tuftVal * melangeTint * (1.0 - 0.14 * woolPore);
        } else if (surfaceMode < 1.5) {
          // 1: Flocked Suede (fine dense tactile micro-nap)
          diffuseColor.rgb *= 1.0 + pile * (0.20 + .24 * darkDye);
        } else if (surfaceMode < 2.5) {
          // 2: Matte Sculpting Clay / Bisque stoneware (subtle warm mineral micro-speckle)
          float grain = (nap.b - 0.5) * 0.16 + (nap.r - 0.5) * 0.06;
          diffuseColor.rgb *= 1.0 + grain * (1.0 + 1.65 * darkDye);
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
          float tuftSpeck = surfaceMode < 0.5
            ? clamp(0.74 + (nap.r - 0.5) * 1.05 + (nap.b - 0.5) * 0.72 - 0.16 * woolPore, 0.30, 1.28)
            : 0.80;
          vec3 rosyWool = vec3(0.84, 0.30, 0.24);
          diffuseColor.rgb = mix(diffuseColor.rgb, rosyWool, clamp(cheekMask * tuftSpeck * (surfaceMode < 0.5 ? 0.44 : 0.18), 0.0, 0.48));

          // Cozy warm hand-felted blush on the sculpted nose tip
          float noseD = length(vec3(pRestMm.x / 10.5, (pRestMm.y - 1628.0) / 9.2, (pRestMm.z - 107.0) / 10.0));
          float noseBlush = pow(clamp(1.0 - noseD, 0.0, 1.0), 1.8) * (surfaceMode < 0.5 ? 0.18 : 0.08);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.37, 0.28), noseBlush);
        }
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (surfaceMode < 0.5) {
          // Mikkelsen unparametrized bump-from-height: physically breaks up smooth CG normals
          // across every coarse wool clump, tangled yarn ridge & needle-poke dimple!
          vec3 dPosX = dFdx(-vViewPosition);
          vec3 dPosY = dFdy(-vViewPosition);
          vec3 r1 = cross(dPosY, normal);
          vec3 r2 = cross(normal, dPosX);
          float det = dot(dPosX, r1);
          float relief = woolHeight;
          float dHx = dFdx(relief);
          float dHy = dFdy(relief);
          vec3 surfGrad = sign(det) * (dHx * r1 + dHy * r2);
          float absDet = abs(det);
          if (absDet > 1e-10) {
            float gLen = length(surfGrad);
            // Soft pillowy wool-batt relief (breaks smooth CG curvature WITHOUT dry cork/stucco ridges!)
            float height = .002;
            vec3 bumpStep = surfGrad * height;
            float maxStep = absDet * .34;
            if (gLen * height > maxStep) bumpStep *= maxStep / (gLen * height);
            normal = normalize(absDet * normal - bumpStep);
          }
        }
      `)
      .replace('#include <opaque_fragment>', `
        vec3 nView = normalize(normal);
        vec3 vDir = normalize(vViewPosition);
        float ndv = clamp(dot(nView, vDir), 0.0, 1.0);
        float rimSoft = pow(1.0 - ndv, 2.45);

        if (surfaceMode < 0.5) {
          // 0: Plush Translucent Hand-Needle-Felted Ivory Wool — clean milky-ivory internal fleece
          // multi-scattering lifts bump valleys gently without adding yellow straw cast or rim fog!
          vec3 fleeceBounce = diffuseColor.rgb * vec3(0.215, 0.208, 0.198) * (1.0 - 0.13 * woolPore);
          vec3 warmSss = mix(diffuseColor.rgb, vec3(0.985, 0.965, 0.940), 0.25) * 0.042;
          outgoingLight = outgoingLight * 0.79 + fleeceBounce + warmSss;
          float clumpEdge = clamp(0.45 + 0.75 * woolTangle + 0.55 * woolBatt + 0.35 * macroCloud, 0.20, 1.35);
          vec3 matteEdgeCol = mix(diffuseColor.rgb * 0.94, vec3(0.98, 0.965, 0.945), 0.08);
          outgoingLight += amount * matteEdgeCol * rimSoft * clumpEdge * 0.08;
          outgoingLight += amount * max(woolTangle * 0.65 + woolNep * 0.35, 0.0) * 0.018;
        } else if (surfaceMode < 1.5) {
          // 1: Flocked Suede — strong velvety sheen melts overlapping shells without needing 3D strands
          float sheen = pow(1.0 - ndv, 2.05);
          vec3 sheenCol = mix(diffuseColor.rgb * 1.15, vec3(0.99, 0.93, 0.86), 0.42);
          outgoingLight = mix(outgoingLight, outgoingLight * 0.94 + diffuseColor.rgb * 0.08, 0.45);
          outgoingLight += sheenCol * sheen * (0.34 + 0.14 * pile);
          outgoingLight += max(pile, 0.0) * 0.018;
        } else if (surfaceMode < 2.5) {
          // 2: Sculpting Clay / Bisque — wrapped matte diffuse + gentle dusty chalky grazing edge
          float chalkRim = pow(1.0 - ndv, 3.0);
          vec3 clayBounce = diffuseColor.rgb * vec3(0.96, 0.92, 0.88);
          outgoingLight = outgoingLight * 0.93 + clayBounce * 0.11;
          vec3 chalk = mix(vec3(.94,.90,.84), sqrt(diffuseColor.rgb), .90*darkDye);
          outgoingLight += chalk * chalkRim * .16;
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
          vec3 waxLight = mix(diffuseColor.rgb, vec3(1.0, .84, .72), .55);
          // Avoid a pale ring on the dark compression panels at a bent hip.
          if (uFeltSuit<.5 && uFeltBottom==6. && uFeltPart==2. && pRestMm.y>compressionHem04(pRestMm)) {
            waxLight=mix(waxLight,sqrt(diffuseColor.rgb),.8*(1.-smoothstep(770.,852.,pRestMm.y)));
          }
          outgoingLight += waxLight * backScatter * .30;
        }
        #include <opaque_fragment>
      `);
  };

  return mat;
}
