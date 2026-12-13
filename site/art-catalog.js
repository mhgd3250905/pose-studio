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
].map(Object.freeze));

export const ART_MODES = Object.freeze(ART_CATALOG.map(x => x.id));
// Keep shader slots stable when a style is retired from the workbench.
export const artIndex = id => Math.max(0, ART_MODES.indexOf(id));
export const restoreArtId = (id, isNext) => isNext && id === 'sketch' ? 'pen' : id;
export const NEXT_ART_CATALOG = Object.freeze(ART_CATALOG.filter(a => restoreArtId(a.id, true) === a.id));
export const NEXT_ART_MODES = Object.freeze(NEXT_ART_CATALOG.map(a => a.id));
