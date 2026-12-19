export const HAIR_STYLES = Object.freeze([
  { id: 'spiky', name: '刺猬头', sub: '上扬短刺 · 短鬓角', featured: true },
  { id: 'buzz', name: '圆寸', sub: '贴颅短发 · 利落收边', featured: true },
  { id: 'mid', name: '中分短发', sub: '弧形中分刘海', featured: true },
  { id: 'wolf', name: '狼尾碎发', sub: '日系层次长尾', featured: true },
  { id: 'slick', name: '微分背头', sub: '利落街头背头', featured: true },
  { id: 'curly', name: '蓬松微卷', sub: '空气感卷短发' },
  { id: 'dreads', name: '散开脏辫', sub: '错落双股短辫', featured: true },
  { id: 'ekko', name: '侧扫脏辫', sub: '侧扫宽辫与发环' },
  { id: 'afro', name: '爆炸头', sub: '圆弧轮廓 · 蓬松短卷', featured: true },
  { id: 'bun', name: '潮流丸子头', sub: '束发顶髻+发圈', featured: true },
  { id: 'cap', name: '街头棒球帽', sub: '弯檐潮帽+碎发' },
  { id: 'beanie', name: '毛线帽', sub: '翻边罗纹与碎发' },
  { id: 'none', name: '无发型', sub: '显示完整头形', featured: true },
].map(Object.freeze));

export const HAIR_COLORS = Object.freeze([
  { id: 'black', name: '酷黑', hex: '#363044', shade: '#18141f', hi: '#6f6c8e' },
  { id: 'brown', name: '暖棕', hex: '#5a3a2c', shade: '#2c1a16', hi: '#a77a5e' },
  { id: 'blonde', name: '亚麻金', hex: '#d6b472', shade: '#8f6d3a', hi: '#f5e2b0' },
  { id: 'silver', name: '银白', hex: '#dce0e8', shade: '#8d94a6', hi: '#ffffff' },
  { id: 'navy', name: '深蓝', hex: '#2b3d63', shade: '#151f38', hi: '#6582bd' },
  { id: 'wine', name: '酒红', hex: '#6e2c3b', shade: '#39141d', hi: '#b46072' },
  { id: 'ashgreen', name: '雾灰绿', hex: '#4b6b63', shade: '#243a35', hi: '#8eb5aa' },
  { id: 'pink', name: '樱花粉', hex: '#d4839a', shade: '#8b465d', hi: '#f7c5d3' },
].map(Object.freeze));

export const CAP_COLORS = Object.freeze([
  { id: 'red', name: '经典红', hex: '#d8343a', shade: '#8e1d2c' },
  { id: 'charcoal', name: '炭黑', hex: '#2a2830', shade: '#141219' },
  { id: 'navy', name: '藏蓝', hex: '#2c446e', shade: '#192845' },
  { id: 'khaki', name: '卡其', hex: '#b59a72', shade: '#786243' },
  { id: 'cream', name: '奶油白', hex: '#ece6da', shade: '#b5ad9f' },
  { id: 'forest', name: '复古绿', hex: '#2f6148', shade: '#193b2a' },
].map(Object.freeze));

export const HAIR_STYLE_IDS = Object.freeze(HAIR_STYLES.map(s => s.id));

export const HAIRC = Object.freeze(
  Object.fromEntries(HAIR_COLORS.map(c => [c.id, [c.hex, c.shade, c.hi]])),
);

export const CAPC = Object.freeze(
  Object.fromEntries(CAP_COLORS.map(c => [c.id, [c.hex, c.shade]])),
);

export const CAP_COLOR_STYLES = new Set(['beanie', 'cap', 'bun', 'dreads', 'ekko']);

export function capColorLabel(style) {
  if (style === 'beanie') return '毛线帽配色';
  if (style === 'cap') return '棒球帽配色';
  if (style === 'bun') return '发圈配色';
  if (style === 'dreads' || style === 'ekko') return '发环配色';
  return '帽饰配色';
}
