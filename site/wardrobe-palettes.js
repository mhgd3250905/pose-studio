const hex6 = v => /^#?([0-9a-f]{6})$/i.exec(String(v || '').trim());

export const TOP_COLORS = Object.freeze([
  { id: 'cream', name: '奶油白', base: '#f6f2e9', shade: '#cfc7b8', trimBase: '#dfd7c8', trimShade: '#b5ab9a' },
  { id: 'obsidian', name: '炭墨黑', base: '#2c2e38', shade: '#171820', trimBase: '#424554', trimShade: '#262834' },
  { id: 'cobalt', name: '钴蓝潮牌', base: '#3b6bd6', shade: '#233f8e', trimBase: '#edf0f7', trimShade: '#bdc4d6' },
  { id: 'crimson', name: '复古酒红', base: '#b83a44', shade: '#6f1f2a', trimBase: '#f2e7dc', trimShade: '#c6b6a8' },
  { id: 'sage', name: '鼠尾草绿', base: '#6f8f7b', shade: '#445d4f', trimBase: '#e8e4d8', trimShade: '#bcb6a6' },
  { id: 'terracotta', name: '赤陶橘棕', base: '#cf6c47', shade: '#873d26', trimBase: '#f4eadb', trimShade: '#c8baa6' },
  { id: 'heather', name: '燕麦麻灰', base: '#c9c4bc', shade: '#928d85', trimBase: '#535863', trimShade: '#323640' },
  { id: 'navy', name: '深藏青', base: '#2a3b5c', shade: '#172238', trimBase: '#e6dfd2', trimShade: '#b6ae9f' },
  { id: 'mustard', name: '芥末姜黄', base: '#d8a13e', shade: '#926520', trimBase: '#2a2c34', trimShade: '#16171d' },
  { id: 'yellow', name: '功夫明黄', base: '#f2c21a', shade: '#b5840c', trimBase: '#1d1e24', trimShade: '#0e0f14' },
  { id: 'lavender', name: '雾霾紫灰', base: '#8f84ad', shade: '#584e73', trimBase: '#efeaf6', trimShade: '#c2b9cf' },
].map(Object.freeze));

export const BOTTOM_COLORS = Object.freeze([
  { id: 'slate', name: '深石板灰', base: '#343d4e', shade: '#1d2330', trimBase: '#566175', trimShade: '#353d4d' },
  { id: 'denim', name: '复古丹宁蓝', base: '#46648b', shade: '#283d5b', trimBase: '#c9a56b', trimShade: '#8c6d3f' },
  { id: 'jet', name: '机能黑', base: '#252730', shade: '#121319', trimBase: '#464958', trimShade: '#282a35' },
  { id: 'khaki', name: '工装卡其', base: '#9f8b6d', shade: '#685842', trimBase: '#453b2e', trimShade: '#2a231b' },
  { id: 'olive', name: '军绿工装', base: '#53604b', shade: '#323b2c', trimBase: '#2c3128', trimShade: '#191c16' },
  { id: 'stone', name: '暖石浅灰', base: '#a9a399', shade: '#756f66', trimBase: '#494641', trimShade: '#2d2b27' },
  { id: 'indigo', name: '原牛深靛', base: '#2c3c58', shade: '#172236', trimBase: '#c99d5e', trimShade: '#8a6635' },
  { id: 'mocha', name: '复古摩卡棕', base: '#6b5547', shade: '#423229', trimBase: '#c9b8a3', trimShade: '#94836f' },
  { id: 'burgundy', name: '暗红运动', base: '#6e2f3a', shade: '#411921', trimBase: '#ece4d8', trimShade: '#bfb4a5' },
  { id: 'ice', name: '水洗浅蓝', base: '#89a4c2', shade: '#566f8d', trimBase: '#d9d4c7', trimShade: '#aba596' },
].map(Object.freeze));

export const FOOTWEAR_THEMES = Object.freeze([
  { id: 'vintage', name: '复古生胶', upper: ['#eee9dc', '#c0b9aa'], trim: ['#45586d', '#2b3847'], sole: ['#be915e', '#84623e'], swatch: ['#eee9dc', '#45586d', '#be915e'] },
  { id: 'chicago', name: '黑红经典', upper: ['#f3f0ea', '#c5c0b7'], trim: ['#cf323c', '#821c25'], sole: ['#292a32', '#14151a'], swatch: ['#f3f0ea', '#cf323c', '#292a32'] },
  { id: 'stealth', name: '黑武士', upper: ['#2b2d36', '#16171d'], trim: ['#494d5c', '#2a2d38'], sole: ['#1f2027', '#101116'], swatch: ['#2b2d36', '#494d5c', '#1f2027'] },
  { id: 'panda', name: '黑白熊猫', upper: ['#f5f4f1', '#c7c5c0'], trim: ['#25262d', '#121318'], sole: ['#e9e7e1', '#b9b5ac'], swatch: ['#f5f4f1', '#25262d', '#e9e7e1'] },
  { id: 'forest', name: '白绿复古', upper: ['#f2efe7', '#c3bfb5'], trim: ['#316a4f', '#1d4231'], sole: ['#ccb58e', '#947d5a'], swatch: ['#f2efe7', '#316a4f', '#ccb58e'] },
  { id: 'sand', name: '沙色机能', upper: ['#cbb99e', '#958268'], trim: ['#5d4d3e', '#392e25'], sole: ['#e4d9c8', '#b0a28d'], swatch: ['#cbb99e', '#5d4d3e', '#e4d9c8'] },
  { id: 'dragon', name: '黄黑功夫', upper: ['#f2c21a', '#b5840c'], trim: ['#1c1e24', '#0e0f14'], sole: ['#26272e', '#131419'], swatch: ['#f2c21a', '#1c1e24', '#26272e'] },
  { id: 'triple-white', name: '纯白经典', upper: ['#f7f7f5', '#cfd1d6'], trim: ['#ecece8', '#c2c4ca'], sole: ['#e6e6e2', '#b9bbc2'], swatch: ['#f7f7f5', '#e4e4e0', '#d2d3d8'] },
  { id: 'classic-rb', name: '红白蓝复古', upper: ['#f5f3ee', '#cac6be'], trim: ['#cf2e32', '#82181c'], sole: ['#2856a8', '#17346c'], swatch: ['#f5f3ee', '#cf2e32', '#2856a8'] },
].map(t => Object.freeze({
  ...t,
  upper: Object.freeze(t.upper),
  trim: Object.freeze(t.trim),
  sole: Object.freeze(t.sole),
  swatch: Object.freeze(t.swatch),
})));

export const OUTFIT_LOOKS = Object.freeze([
  { id: 'street-hood', name: '街头舞者', sub: '钴蓝卫衣 · 卡其工装', top: 'sweatshirt', bottom: 'cargo-pants', footwear: 'high-tops', colors: { top: 'cobalt', bottom: 'khaki', footwear: 'vintage' } },
  { id: 'city-boy', name: '日系CityBoy', sub: '藏青夹克 · 丹宁卷边', top: 'jacket', bottom: 'denim-pants', footwear: 'chunky-runners', colors: { top: 'navy', bottom: 'denim', footwear: 'panda' } },
  { id: 'dark-tech', name: '暗黑机能', sub: '炭黑夹克 · 黑武士靴', top: 'jacket', bottom: 'cargo-pants', footwear: 'boots', colors: { top: 'obsidian', bottom: 'jet', footwear: 'stealth' } },
  { id: 'retro-sport', name: '复古运动', sub: '酒红插肩 · 条纹运动', top: 'raglan', bottom: 'track-pants', footwear: 'high-tops', colors: { top: 'crimson', bottom: 'slate', footwear: 'chicago' } },
  { id: 'earth-tone', name: '大地工装', sub: '鼠尾草卫衣 · 摩卡阔腿', top: 'sweatshirt', bottom: 'wide-pants', footwear: 'boots', colors: { top: 'sage', bottom: 'mocha', footwear: 'sand' } },
  { id: 'studio-train', name: '训练素服', sub: '奶油背心 · 石板短裤', top: 'tank', bottom: 'shorts', footwear: 'none', colors: { top: 'cream', bottom: 'slate', footwear: 'vintage' } },
].map(l => Object.freeze({ ...l, colors: Object.freeze(l.colors) })));

export const DEFAULT_WARDROBE_COLORS = Object.freeze({
  top: 'cream',
  bottom: 'slate',
  footwear: 'vintage',
});

export const NEXT3_LOOKS = Object.freeze([
  Object.freeze({ id: 'flow-03', name: '律动训练', sub: '修身短袖 · 宽松长裤 · 律动板鞋',
    top: 'fitted-tee', bottom: 'loose-pants', footwear: 'flow-shoes', colors: DEFAULT_WARDROBE_COLORS }),
  Object.freeze({ id: 'flow-sprint', name: '轻跑训练', sub: '贴身背心 · 宽松短裤 · 律动板鞋',
    top: 'fitted-tank', bottom: 'loose-shorts', footwear: 'flow-shoes',
    colors: Object.freeze({ top: 'sage', bottom: 'slate', footwear: 'vintage' }) }),
  Object.freeze({ id: 'flow-warmup', name: '热身训练', sub: '贴身长袖 · 宽松长裤 · 律动板鞋',
    top: 'fitted-long', bottom: 'loose-pants', footwear: 'flow-shoes',
    colors: Object.freeze({ top: 'navy', bottom: 'stone', footwear: 'vintage' }) }),
  Object.freeze({ id: 'flow-dragon', name: '功夫连体', sub: '明黄连体服 · 黄黑阿甘跑鞋',
    top: 'jumpsuit', bottom: 'none', footwear: 'retro-runner',
    colors: Object.freeze({ top: 'yellow', bottom: 'jet', footwear: 'dragon' }) }),
  ...OUTFIT_LOOKS,
]);

const MAPS = {
  top: new Map(TOP_COLORS.map(c => [c.id, c])),
  bottom: new Map(BOTTOM_COLORS.map(c => [c.id, c])),
  footwear: new Map(FOOTWEAR_THEMES.map(c => [c.id, c])),
};

function rgbFromHex(hex) {
  const m = hex6(hex);
  const v = m ? m[1] : '808080';
  return [
    parseInt(v.slice(0, 2), 16),
    parseInt(v.slice(2, 4), 16),
    parseInt(v.slice(4, 6), 16),
  ];
}

function toHex(rgb) {
  return '#' + rgb.map(c => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('');
}

function shadePairFromHex(hex) {
  const m = hex6(hex);
  const norm = '#' + (m ? m[1].toLowerCase() : 'fafafa');
  const [r, g, b] = rgbFromHex(norm);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const shade = toHex([r * 0.62, g * 0.60, b * 0.66]);
  const trimBase = lum > 0.55 ? toHex([r * 0.82, g * 0.82, b * 0.82]) : toHex([r + (242 - r) * 0.84, g + (238 - g) * 0.84, b + (230 - b) * 0.84]);
  const [tr, tg, tb] = rgbFromHex(trimBase);
  const trimShade = toHex([tr * 0.66, tg * 0.64, tb * 0.68]);
  return { id: norm, base: norm, shade, trimBase, trimShade };
}

export function isValidSlotColor(slot, value) {
  if (typeof value !== 'string' || !MAPS[slot]) return false;
  if (MAPS[slot].has(value)) return true;
  if (slot !== 'footwear' && hex6(value)) return true;
  return false;
}

export function normalizeSlotColor(slot, value) {
  if (!MAPS[slot]) return DEFAULT_WARDROBE_COLORS.top;
  if (typeof value === 'string' && MAPS[slot].has(value)) return value;
  if (slot !== 'footwear') {
    const m = hex6(value);
    if (m) return '#' + m[1].toLowerCase();
  }
  return DEFAULT_WARDROBE_COLORS[slot];
}

export function resolveSlotColor(slot, value) {
  const norm = normalizeSlotColor(slot, value);
  if (slot === 'footwear') {
    return MAPS.footwear.get(norm) || FOOTWEAR_THEMES[0];
  }
  const preset = MAPS[slot].get(norm);
  if (preset) return preset;
  return shadePairFromHex(norm);
}

export function matchOutfitLook(selection, colors, looks = OUTFIT_LOOKS) {
  if (!selection || !colors) return null;
  for (const look of looks) {
    if (
      selection.top === look.top
      && selection.bottom === look.bottom
      && selection.footwear === look.footwear
      && normalizeSlotColor('top', colors.top) === look.colors.top
      && normalizeSlotColor('bottom', colors.bottom) === look.colors.bottom
      && normalizeSlotColor('footwear', colors.footwear) === look.colors.footwear
    ) {
      return look.id;
    }
  }
  return null;
}
