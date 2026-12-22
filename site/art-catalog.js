// ART_STYLE in the renderer uses these indices. Append new modes at the end.
export const ART_CATALOG = Object.freeze([
  { id: 'cel',         short: '平涂',     name: '原版平涂',   sub: '干净的两阶明暗与色线',     sw: 'linear-gradient(135deg,#f8d8c0 0%,#4874dc 62%,#2b2f45 100%)' },
  { id: 'shinkai',     short: '新海诚',   name: '新海诚日漫', sub: '暖阳冷影与日光泛光',     sw: 'linear-gradient(135deg,#ffe7b3 0%,#63a8f2 52%,#34438c 100%)' },
  { id: 'indie',       short: '日系手绘', name: '日系手绘',   sub: '暖棕细线与轻透色块',   sw: 'linear-gradient(135deg,#ffe1c7 0%,#a5d7e6 55%,#473958 100%)' },
  { id: 'pen',         short: '钢笔画',   name: '钢笔速写',   sub: '留白与疏密交叉排线',   sw: 'repeating-linear-gradient(-45deg,#172039 0 1px,#fcfbf8 1px 5.5px)' },
  { id: 'sketch',      short: '素描',     name: '炭笔素描',   sub: '安格尔色纸炭笔白粉',     sw: 'linear-gradient(135deg,#faf6ed 0%,#bfb29f 52%,#1f1d1d 100%)' },
  { id: 'watercolor',  short: '水彩',     name: '透明水彩',   sub: '铅笔起稿湿画飞白留白',   sw: 'linear-gradient(135deg,#f1efe9 0%,#6089bc 50%,#b86d4b 100%)' },
  { id: 'oil',         short: '厚油画',   name: '厚涂油画',   sub: '无描边刮刀大笔触浮雕',   sw: 'linear-gradient(135deg,#f6c978 0%,#b86544 50%,#2d426c 100%)' },
  { id: 'oil-classic', short: '柔油画',   name: '柔绘油画',   sub: '暖光冷影与柔和笔触',   sw: 'linear-gradient(135deg,#f7dbab 0%,#c69380 46%,#53717a 100%)' },
  { id: 'gouache',     short: '水粉',     name: '复古水粉',   sub: '无描边浓郁海报色块',     sw: 'linear-gradient(135deg,#f8e4be 0%,#df785a 52%,#3c396a 100%)' },
  { id: 'arcane',      short: '双城之战', name: '双城之战',   sub: '琥珀光与青色切面暗影', sw: 'linear-gradient(135deg,#f0c27b 0%,#944f44 38%,#16747e 66%,#191632 100%)' },
  { id: 'ghibli',      short: '吉卜力',   name: '吉卜力',     sub: '蓝天白云、草地与暖色淡彩', sw: 'linear-gradient(160deg,#56aff1 0%,#9be1ff 42%,#fff9de 47% 56%,#a0cf60 62%,#598c50 100%)' },
  { id: 'cel-anime',   short: '赛璐璐',   name: '赛璐璐',     sub: '深色墨线、硬边分色与高光', sw: 'linear-gradient(125deg,#a3e4ff 0% 44%,#192446 44% 51%,#fff 51% 57%,#ffdb35 57% 100%)' },
  { id: 'court-ink',   short: '灌篮手绘', name: '灌篮手绘',   sub: '球馆暖光、清晰块面明暗', sw: 'linear-gradient(128deg,#f3e3c6 0% 37%,#be372e 37% 60%,#242126 60% 72%,#456070 72%)' },
  { id: 'pop-noir',    short: '先锋海报', name: '先锋海报',   sub: '冷紫暗面、珊瑚侧光与胶印纸纹', sw: 'linear-gradient(135deg,#cfd5f5 0% 24%,#f2bc72 24% 42%,#e46166 42% 62%,#34243e 62% 84%,#040d0c 84% 100%)' },
  { id: 'risograph',   short: '孔版印画', name: '孔版印画',   sub: '暖纸留白、双色叠印与轻错版网点', sw: 'linear-gradient(135deg,#f4efe4 0% 28%,#e8b23a 28% 48%,#f25c43 48% 72%,#1f4ea3 72% 100%)' },
  { id: 'concept-paint', short: '概念手绘', name: '概念手绘', sub: '哑光厚涂笔触、自然暖肤冷影与断续炭线', sw: 'linear-gradient(135deg,#d8e0e7 0% 24%,#f0d2b8 24% 44%,#b37d62 44% 62%,#25689e 62% 84%,#15151f 84% 100%)' },
  { id: 'fashion-ink',   short: '潮漫线稿', name: '潮漫线稿', sub: '极细针管线、冷灰平涂与阴影色指线',     sw: 'linear-gradient(135deg,#f7f7f4 0% 24%,#deb69b 24% 44%,#787168 44% 62%,#2d3132 62% 84%,#0a0d0e 84% 100%)' },
  { id: 'wool-felt',     short: '手工毛毡', name: '手工毛毡', sub: '细腻羊毛纤维、逆光绒晕与亮面豆豆眼',   sw: 'linear-gradient(135deg,#f5ede1 0% 24%,#f1ccb0 24% 46%,#c96a56 46% 68%,#4a5f7a 68% 88%,#28201e 88% 100%)' },
  { id: 'vinyl-toy',     short: '潮玩搪胶', name: '潮玩搪胶', sub: '亲肤柔雾磨砂 PVC、柔光塑形与微拼缝影', sw: 'linear-gradient(135deg,#ecebe7 0% 24%,#f2d0ba 24% 48%,#5e7899 48% 72%,#d67d62 72% 88%,#2b2e36 88% 100%)' },
].map(Object.freeze));

export const ART_MODES = Object.freeze(ART_CATALOG.map(x => x.id));
// Keep shader slots stable when a style is retired from the workbench.
export const artIndex = id => Math.max(0, ART_MODES.indexOf(id));
export const restoreArtId = (id, isNext) => isNext && id === 'sketch' ? 'pen' : id;
export const NEXT_ART_CATALOG = Object.freeze(ART_CATALOG.filter(a => restoreArtId(a.id, true) === a.id));
export const NEXT_ART_MODES = Object.freeze(NEXT_ART_CATALOG.map(a => a.id));

// Declarative rendering capabilities per style (keeps ART_CATALOG entries minimal).
export const ART_SPEC = Object.freeze({
  cel:           Object.freeze({ outline: 'jfa',      paperMode: false, illustratedPaper: false, bg: '#f4efe6', floor: 0xe6dccd }),
  shinkai:       Object.freeze({ outline: 'jfa',      paperMode: false, illustratedPaper: false, bg: '#ebf3fc', floor: 0xdce7f5 }),
  indie:         Object.freeze({ outline: 'jfa',      paperMode: true,  illustratedPaper: false, bg: '#fbf6ee', floor: 0xeee6d8 }),
  pen:           Object.freeze({ outline: 'jfa',      paperMode: true,  illustratedPaper: false, bg: '#fdfcf9', floor: 0xf1f0ec }),
  sketch:        Object.freeze({ outline: 'jfa',      paperMode: false, illustratedPaper: false, bg: '#c4b7a4', floor: 0xb2a490 }),
  watercolor:    Object.freeze({ outline: 'none',     paperMode: false, illustratedPaper: false, bg: '#eceae4', floor: 0xe2dfd8 }),
  oil:           Object.freeze({ outline: 'none',     paperMode: false, illustratedPaper: false, bg: '#e8dfd0', floor: 0xd8cdb8 }),
  'oil-classic': Object.freeze({ outline: 'jfa',      paperMode: true,  illustratedPaper: false, bg: '#ede5d6', floor: 0xdccfb9 }),
  gouache:       Object.freeze({ outline: 'none',     paperMode: false, illustratedPaper: false, bg: '#f1e9da', floor: 0xe3d8c4 }),
  arcane:        Object.freeze({ outline: 'jfa',      paperMode: true,  illustratedPaper: false, bg: '#d6d3cd', floor: 0xc2beb6 }),
  ghibli:        Object.freeze({ outline: 'jfa',      paperMode: true,  illustratedPaper: true,  bg: '#cce2d0', floor: 0xacc58c }),
  'cel-anime':   Object.freeze({ outline: 'jfa',      paperMode: true,  illustratedPaper: true,  bg: '#ccebfb', floor: 0xf5d65a }),
  'court-ink':   Object.freeze({ outline: 'jfa',      paperMode: true,  illustratedPaper: true,  bg: '#ede4d8', floor: 0xc18251 }),
  'pop-noir':      Object.freeze({ outline: 'interior', paperMode: true,  illustratedPaper: false, bg: '#cfd5f5', floor: 0x959ece }),
  risograph:       Object.freeze({ outline: 'interior', paperMode: true,  illustratedPaper: false, bg: '#f4efe4', floor: 0xc8c3b4 }),
  'concept-paint': Object.freeze({ outline: 'interior', paperMode: true,  illustratedPaper: false, bg: '#d8e0e7', floor: 0xb4bfc9 }),
  'fashion-ink':   Object.freeze({ outline: 'interior', paperMode: true,  illustratedPaper: false, bg: '#f7f7f4', floor: 0xdad9d3 }),
  'wool-felt':     Object.freeze({ outline: 'interior', paperMode: true,  illustratedPaper: false, bg: '#f1e9dc', floor: 0xd8cbb8 }),
  'vinyl-toy':     Object.freeze({ outline: 'interior', paperMode: true,  illustratedPaper: false, bg: '#e8e7e3', floor: 0xd2d0cb }),
});
export const artSpec = id => ART_SPEC[id] || ART_SPEC.cel;
export const artOutlineMode = id => artSpec(id).outline;
export const isPaperArt = id => artSpec(id).paperMode;
