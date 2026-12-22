/* face-expr.js：豆豆眼漫画表情系统（12 种眼型 × 12 种嘴型 × 5 种眉型 × 12 套快捷预设）
 * - 在 head 骨局部坐标构建贴合人脸曲面的 3D 立体水密线条/色块，不穿模、不悬空
 * - 与 各画风联动着色（ink / white / inner / tear 四色随画风自动匹配）
 * - 默认经典（dot + none + flat）逐参数延续原版豆豆眼与粗直眉，不改动既有分享码 */
import * as THREE from 'three';

export const FACE_EYES = [
  { id: 'dot',    name: '豆豆眼',   svg: '<ellipse cx="10" cy="8" rx="2.4" ry="3.7" fill="currentColor"/><ellipse cx="26" cy="8" rx="2.4" ry="3.7" fill="currentColor"/>' },
  { id: 'happy',  name: '弯弯笑眼', svg: '<path d="M5.5 10.5 Q10 3.5 14.5 10.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M21.5 10.5 Q26 3.5 30.5 10.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' },
  { id: 'wink',   name: '眨眼',     svg: '<path d="M6 5.2 L13.5 8 L6 10.8" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="26" cy="8" rx="2.4" ry="3.7" fill="currentColor"/>' },
  { id: 'focus',  name: '专注半眯', svg: '<path d="M6 7.2 H14.2 C14.2 11.4 6 11.4 6 7.2 Z" fill="currentColor"/><path d="M21.8 7.2 H30 C30 11.4 21.8 11.4 21.8 7.2 Z" fill="currentColor"/>' },
  { id: 'wide',   name: '大圆眼',   svg: '<circle cx="10" cy="8" r="4.2" fill="currentColor"/><circle cx="11.3" cy="6.6" r="1.35" fill="#fff"/><circle cx="26" cy="8" r="4.2" fill="currentColor"/><circle cx="27.3" cy="6.6" r="1.35" fill="#fff"/>' },
  { id: 'closed', name: '闭眼',     svg: '<path d="M5.5 6.5 Q10 12 14.5 6.5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><path d="M21.5 6.5 Q26 12 30.5 6.5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>' },
  { id: 'fierce', name: '用力紧闭', svg: '<path d="M6 4.8 L14 8 L6 11.2" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 4.8 L22 8 L30 11.2" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>' },
  { id: 'dizzy',  name: '空心呆呆', svg: '<circle cx="10" cy="8" r="4" fill="#fff" stroke="currentColor" stroke-width="2.1"/><circle cx="26" cy="8" r="4" fill="#fff" stroke="currentColor" stroke-width="2.1"/>' },
  { id: 'glare',  name: '怒目斜瞪', svg: '<path d="M5.5 5.2 L14.5 7.8 C14 11.5 6 11.5 5.5 5.2 Z" fill="currentColor"/><path d="M30.5 5.2 L21.5 7.8 C22 11.5 30 11.5 30.5 5.2 Z" fill="currentColor"/>' },
  { id: 'rage',   name: '怒火瞪眼', svg: '<path d="M5.5 5.2 L14.2 7.4 C14.2 11.8 6 11.8 5.5 5.2 Z" fill="#fff" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="10.4" cy="8.8" r="1.7" fill="currentColor"/><path d="M30.5 5.2 L21.8 7.4 C21.8 11.8 30 11.8 30.5 5.2 Z" fill="#fff" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="25.6" cy="8.8" r="1.7" fill="currentColor"/>' },
  { id: 'teary',  name: '泪眼汪汪', svg: '<ellipse cx="10" cy="7.6" rx="3.8" ry="4.2" fill="currentColor"/><path d="M6.5 10.6 Q10 13.4 13.5 10.6" fill="none" stroke="#5cb8ff" stroke-width="2.1" stroke-linecap="round"/><circle cx="11.3" cy="6.1" r="1.3" fill="#fff"/><circle cx="8.6" cy="9.4" r="0.9" fill="#fff"/><ellipse cx="26" cy="7.6" rx="3.8" ry="4.2" fill="currentColor"/><path d="M22.5 10.6 Q26 13.4 29.5 10.6" fill="none" stroke="#5cb8ff" stroke-width="2.1" stroke-linecap="round"/><circle cx="27.3" cy="6.1" r="1.3" fill="#fff"/><circle cx="24.6" cy="9.4" r="0.9" fill="#fff"/>' },
  { id: 'cry',    name: '瀑布飙泪', svg: '<rect x="7.5" y="6.8" width="5" height="9" rx="1.6" fill="#5cb8ff"/><rect x="9.3" y="7.5" width="1.2" height="7" rx="0.6" fill="#fff"/><path d="M5.5 6.8 Q10 4.6 14.5 6.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><rect x="23.5" y="6.8" width="5" height="9" rx="1.6" fill="#5cb8ff"/><rect x="25.3" y="7.5" width="1.2" height="7" rx="0.6" fill="#fff"/><path d="M21.5 6.8 Q26 4.6 30.5 6.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' },
];

export const FACE_MOUTHS = [
  { id: 'none',   name: '无嘴',     svg: '<path d="M13 9 H23" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2 2.2" opacity=".45" stroke-linecap="round"/>' },
  { id: 'smile',  name: '微笑',     svg: '<path d="M11 6.5 Q18 14 25 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' },
  { id: 'grin',   name: '露齿大笑', svg: '<path d="M9.5 5.2 Q18 6.4 26.5 5.2 Q25.8 14.5 18 14.5 Q10.2 14.5 9.5 5.2 Z" fill="#c75e58" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10.4 5.7 Q18 6.7 25.6 5.7 L24.9 8.9 H11.1 Z" fill="#fff"/>' },
  { id: 'smirk',  name: '酷坏笑',   svg: '<path d="M11 10.2 Q18.5 11.4 25.5 6.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' },
  { id: 'open',   name: '惊讶',     svg: '<ellipse cx="18" cy="9.2" rx="3.4" ry="4.4" fill="#c75e58" stroke="currentColor" stroke-width="2"/>' },
  { id: 'flat',   name: '一字无语', svg: '<path d="M12 9.2 H24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' },
  { id: 'grit',   name: '咬牙发力', svg: '<rect x="10" y="5.4" width="16" height="7.4" rx="2.6" fill="#fff" stroke="currentColor" stroke-width="1.9"/><path d="M10.8 9.1 H25.2" stroke="currentColor" stroke-width="1.5"/>' },
  { id: 'cat',    name: '猫嘴',     svg: '<path d="M10.5 7.5 Q14.2 12.2 18 7.8 Q21.8 12.2 25.5 7.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>' },
  { id: 'frown',  name: '生气撇嘴', svg: '<path d="M11 11.8 Q18 5.2 25 11.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' },
  { id: 'shout',  name: '怒吼大喊', svg: '<path d="M11 5.6 Q18 4.8 25 5.6 L26.4 12.6 Q18 14.5 9.6 12.6 Z" fill="#c75e58" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M11.6 6 H24.4 L24.8 8 H11.2 Z" fill="#fff"/>' },
  { id: 'wobble', name: '委屈抖嘴', svg: '<path d="M10.5 10.6 Q13 7.6 15.5 10.4 Q18 12.4 20.5 10.4 Q23 7.6 25.5 10.6" fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"/>' },
  { id: 'wail',   name: '哇哇大哭', svg: '<path d="M9.8 12.6 Q11 4.6 18 4.6 Q25 4.6 26.2 12.6 Q18 14.4 9.8 12.6 Z" fill="#c75e58" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M13 6 Q18 5.2 23 6 L23.5 8 H12.5 Z" fill="#fff"/>' },
];

export const FACE_BROWS = [
  { id: 'flat',  name: '平眉' },
  { id: 'up',    name: '挑眉' },
  { id: 'angry', name: '皱眉' },
  { id: 'sad',   name: '八字眉' },
  { id: 'none',  name: '无眉' },
];

export const FACE_PRESETS = [
  { id: 'classic',  name: '经典',   eye: 'dot',    mouth: 'none',   brow: 'flat'  },
  { id: 'smile',    name: '开心',   eye: 'happy',  mouth: 'smile',  brow: 'up'    },
  { id: 'laugh',    name: '大笑',   eye: 'happy',  mouth: 'grin',   brow: 'up'    },
  { id: 'cool',     name: '酷帅',   eye: 'focus',  mouth: 'smirk',  brow: 'angry' },
  { id: 'effort',   name: '发力',   eye: 'fierce', mouth: 'grit',   brow: 'angry' },
  { id: 'wink',     name: '俏皮',   eye: 'wink',   mouth: 'cat',    brow: 'up'    },
  { id: 'surprise', name: '惊讶',   eye: 'wide',   mouth: 'open',   brow: 'up'    },
  { id: 'blank',    name: '呆萌',   eye: 'dizzy',  mouth: 'flat',   brow: 'sad'   },
  { id: 'pout',     name: '气鼓鼓', eye: 'glare',  mouth: 'frown',  brow: 'angry' },
  { id: 'furious',  name: '暴怒',   eye: 'rage',   mouth: 'shout',  brow: 'angry' },
  { id: 'sob',      name: '委屈哭', eye: 'teary',  mouth: 'wobble', brow: 'sad'   },
  { id: 'cry',      name: '大哭',   eye: 'cry',    mouth: 'wail',   brow: 'sad'   },
];

export const DEFAULT_FACE = Object.freeze({ eye: 'dot', mouth: 'none', brow: 'flat' });

const EYE_SET = new Set(FACE_EYES.map(x => x.id));
const MOUTH_SET = new Set(FACE_MOUTHS.map(x => x.id));
const BROW_SET = new Set(FACE_BROWS.map(x => x.id));

export function normalizeFace(v) {
  if (!v || typeof v !== 'object') return { ...DEFAULT_FACE };
  return {
    eye: EYE_SET.has(v.eye) ? v.eye : DEFAULT_FACE.eye,
    mouth: MOUTH_SET.has(v.mouth) ? v.mouth : DEFAULT_FACE.mouth,
    brow: BROW_SET.has(v.brow) ? v.brow : DEFAULT_FACE.brow,
  };
}

export function isDefaultFace(v) {
  const f = normalizeFace(v);
  return f.eye === DEFAULT_FACE.eye && f.mouth === DEFAULT_FACE.mouth && f.brow === DEFAULT_FACE.brow;
}

export function matchFacePreset(v) {
  const f = normalizeFace(v);
  const p = FACE_PRESETS.find(x => x.eye === f.eye && x.mouth === f.mouth && x.brow === f.brow);
  return p ? p.id : null;
}

const MINI_BROWS = {
  flat:  '<path d="M7 7.5 H16.5 M23.5 7.5 H33" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  up:    '<path d="M7 8 Q11.8 4.8 16.5 7.4 M23.5 7.4 Q28.2 4.8 33 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  angry: '<path d="M7 6.2 L16.8 9.2 M33 6.2 L23.2 9.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  sad:   '<path d="M7 9.4 L16.5 6.4 M33 9.4 L23.5 6.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  none:  '',
};

export function faceMiniSvg(v) {
  const f = normalizeFace(v);
  const eyeMarkup = (FACE_EYES.find(x => x.id === f.eye) || FACE_EYES[0]).svg;
  const mouthMarkup = f.mouth === 'none' ? '' : (FACE_MOUTHS.find(x => x.id === f.mouth) || FACE_MOUTHS[0]).svg;
  return `<svg viewBox="0 0 40 36" aria-hidden="true">${MINI_BROWS[f.brow] || ''}<g transform="translate(2,10)">${eyeMarkup}</g>${mouthMarkup ? `<g transform="translate(2,20)">${mouthMarkup}</g>` : ''}</svg>`;
}

export const FACE_PALETTE_BY_ART = {
  cel:           { ink: '#231c26', white: '#fcfaf6', inner: '#c25753', tear: '#5cb8ff' },
  shinkai:       { ink: '#221a38', white: '#fdfbfe', inner: '#be5b64', tear: '#62c2ff' },
  indie:         { ink: '#28201d', white: '#faf5ec', inner: '#bd6d61', tear: '#76aeca' },
  pen:           { ink: '#141419', white: '#fcfbf8', inner: '#64646c', tear: '#8c92a0' },
  sketch:        { ink: '#181617', white: '#efe6d6', inner: '#5a534f', tear: '#98989e' },
  watercolor:    { ink: '#5a4339', white: '#f2efe9', inner: '#a55d53', tear: '#6ea4cb' },
  oil:           { ink: '#1f161d', white: '#f5ede0', inner: '#92413c', tear: '#528eb8' },
  'oil-classic': { ink: '#261d24', white: '#f6efe3', inner: '#9b4844', tear: '#5c95bc' },
  gouache:       { ink: '#281e34', white: '#f6eee0', inner: '#ba4f4c', tear: '#66b2dc' },
  arcane:        { ink: '#1d171a', white: '#e8e2d8', inner: '#8a3c3a', tear: '#58b4b8' },
  ghibli:        { ink: '#34251d', white: '#fff9e5', inner: '#c66348', tear: '#76c6db' },
  'cel-anime':   { ink: '#18142c', white: '#fffef9', inner: '#cf3241', tear: '#2ab3fd' },
  'court-ink':   { ink: '#302126', white: '#f8f1e9', inner: '#964942', tear: '#85a8ba' },
  'pop-noir':    { ink: '#09070f', white: '#fff4d6', inner: '#b83c48', tear: '#959ece' },
  risograph:     { ink: '#12234e', white: '#f4efe4', inner: '#f25c43', tear: '#1f4ea3' },
  'concept-paint': { ink: '#241c1a', white: '#f7f9fa', inner: '#c95a4e', tear: '#8ba7c4' },
  'fashion-ink':   { ink: '#141212', white: '#f7f7f4', inner: '#a86a62', tear: '#8e9496' },
  'wool-felt':     { ink: '#2c211f', white: '#f5efe2', inner: '#b8534c', tear: '#72bce8' },
  'vinyl-toy':     { ink: '#23242a', white: '#f4f3ef', inner: '#c45c56', tear: '#6fbce8' },
};

/* ---------- 3D 贴合人脸曲面的水密几何体构造 ---------- */
const safeZ = (zAt, x, y, fb = 0.101) => {
  const z = zAt(x, y);
  return z != null ? z : fb;
};

function sampleQuadBez(p0, p1, p2, steps) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    pts.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ]);
  }
  return pts;
}

function sampleCircle(cx, cy, rx, ry, steps = 28) {
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

// 沿着 2D 折线生成带圆角端点、前后双面及侧壁的水密 3D 贴面线条网格
function makeConformedRibbon(pts, radius, zAt, off = 0.0030, depth = 0.0028, closed = false) {
  let left = [], right = [];
  const dirAt = i => {
    const a = pts[closed ? (i - 1 + pts.length) % pts.length : Math.max(0, i - 1)];
    const b = pts[closed ? (i + 1) % pts.length : Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len];
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], d = dirAt(i);
    const nx = -d[1], ny = d[0];
    left.push([p[0] + nx * radius, p[1] + ny * radius, p[0], p[1]]);
    right.push([p[0] - nx * radius, p[1] - ny * radius, p[0], p[1]]);
  }

  const pos = [], idx = [];
  const pushRingVert = (x, y, cx, cy) => {
    const zs = Math.max(safeZ(zAt, x, y), safeZ(zAt, cx, cy));
    const f = pos.length / 3;
    pos.push(x, y, zs + off);
    const b = pos.length / 3;
    pos.push(x, y, zs + off - depth);
    return [f, b];
  };

  if (closed) {
    const N = pts.length;
    const fL = [], bL = [], fR = [], bR = [];
    for (let i = 0; i < N; i++) {
      const [fl, bl] = pushRingVert(left[i][0], left[i][1], left[i][2], left[i][3]);
      const [fr, br] = pushRingVert(right[i][0], right[i][1], right[i][2], right[i][3]);
      fL.push(fl); bL.push(bl); fR.push(fr); bR.push(br);
    }
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      idx.push(fR[i], fR[j], fL[j], fR[i], fL[j], fL[i]); // 前面
      idx.push(bL[i], bL[j], bR[j], bL[i], bR[j], bR[i]); // 背面
      idx.push(fL[i], fL[j], bL[j], fL[i], bL[j], bL[i]); // 外侧壁
      idx.push(bR[i], bR[j], fR[j], bR[i], fR[j], fR[i]); // 内侧壁
    }
  } else {
    // 顺时针拼出开放描边的外圈，带 6 段圆头端帽，形成闭合多边形边界再拉伸前后厚度
    const capN = 6;
    const peri = [];
    for (let i = 0; i < pts.length; i++) peri.push(left[i]);
    const pEnd = pts[pts.length - 1], dEnd = dirAt(pts.length - 1);
    const aEnd = Math.atan2(-dEnd[0], dEnd[1]);
    for (let k = 1; k < capN; k++) {
      const a = aEnd - (k / capN) * Math.PI;
      peri.push([pEnd[0] + Math.cos(a) * radius, pEnd[1] + Math.sin(a) * radius, pEnd[0], pEnd[1]]);
    }
    for (let i = pts.length - 1; i >= 0; i--) peri.push(right[i]);
    const pStart = pts[0], dStart = dirAt(0);
    const aStart = Math.atan2(dStart[0], -dStart[1]);
    for (let k = 1; k < capN; k++) {
      const a = aStart - (k / capN) * Math.PI;
      peri.push([pStart[0] + Math.cos(a) * radius, pStart[1] + Math.sin(a) * radius, pStart[0], pStart[1]]);
    }

    // 中心骨架线与外圈对应成扇形/条带三角化（无凸多边形假设，弯钩也不会穿刺）
    const fL = [], bL = [], fR = [], bR = [];
    for (let i = 0; i < pts.length; i++) {
      const [fl, bl] = pushRingVert(left[i][0], left[i][1], left[i][2], left[i][3]);
      const [fr, br] = pushRingVert(right[i][0], right[i][1], right[i][2], right[i][3]);
      fL.push(fl); bL.push(bl); fR.push(fr); bR.push(br);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      idx.push(fR[i], fR[i + 1], fL[i + 1], fR[i], fL[i + 1], fL[i]);
      idx.push(bL[i], bL[i + 1], bR[i + 1], bL[i], bR[i + 1], bR[i]);
      idx.push(fL[i], fL[i + 1], bL[i + 1], fL[i], bL[i + 1], bL[i]);
      idx.push(bR[i], bR[i + 1], fR[i + 1], bR[i], fR[i + 1], fR[i]);
    }
    const buildCap = (centerPt, fA, bA, fB, bB, a0) => {
      const [fc, bc] = pushRingVert(centerPt[0], centerPt[1], centerPt[0], centerPt[1]);
      let pF = fA, pB = bA;
      for (let k = 1; k < capN; k++) {
        const a = a0 - (k / capN) * Math.PI;
        const [fk, bk] = pushRingVert(centerPt[0] + Math.cos(a) * radius, centerPt[1] + Math.sin(a) * radius, centerPt[0], centerPt[1]);
        idx.push(fc, pF, fk, bc, bk, pB, pF, pB, bk, pF, bk, fk);
        pF = fk; pB = bk;
      }
      idx.push(fc, pF, fB, bc, bB, pB, pF, pB, bB, pF, bB, fB);
    };
    const eN = pts.length - 1;
    buildCap(pEnd, fL[eN], bL[eN], fR[eN], bR[eN], aEnd);
    buildCap(pStart, fR[0], bR[0], fL[0], bL[0], aStart);
    void peri;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 用 (u, v) ∈ [0,1]² 参数网格构建贴合曲面的立体填充色块（按 2D 有向面积自动保证正面朝 +z）
function makeConformedPatch(gridFn, nu, nv, zAt, off = 0.0024, depth = 0.0024) {
  const pos = [], idx = [], xy = [];
  const fGrid = [], bGrid = [];
  for (let j = 0; j <= nv; j++) {
    const rowF = [], rowB = [], rowXY = [];
    for (let i = 0; i <= nu; i++) {
      const [x, y] = gridFn(i / nu, j / nv);
      const zs = safeZ(zAt, x, y);
      const fi = pos.length / 3; pos.push(x, y, zs + off);
      const bi = pos.length / 3; pos.push(x, y, zs + off - depth);
      rowF.push(fi); rowB.push(bi); rowXY.push([x, y]);
    }
    fGrid.push(rowF); bGrid.push(rowB); xy.push(rowXY);
  }
  const triArea = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const pushOrientedTri = (fa, fb, fc, ba, bb, bc, pa, pb, pc) => {
    const area = triArea(pa, pb, pc);
    if (Math.abs(area) < 1e-11) return;
    if (area > 0) {
      idx.push(fa, fb, fc, ba, bc, bb);
    } else {
      idx.push(fa, fc, fb, ba, bb, bc);
    }
  };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    pushOrientedTri(fGrid[j][i], fGrid[j][i + 1], fGrid[j + 1][i + 1], bGrid[j][i], bGrid[j][i + 1], bGrid[j + 1][i + 1], xy[j][i], xy[j][i + 1], xy[j + 1][i + 1]);
    pushOrientedTri(fGrid[j][i], fGrid[j + 1][i + 1], fGrid[j + 1][i], bGrid[j][i], bGrid[j + 1][i + 1], bGrid[j + 1][i], xy[j][i], xy[j + 1][i + 1], xy[j + 1][i]);
  }
  const addRim = (fa, ba, fb, bb) => { idx.push(fa, fb, bb, fa, bb, ba); };
  for (let i = 0; i < nu; i++) {
    addRim(fGrid[0][i + 1], bGrid[0][i + 1], fGrid[0][i], bGrid[0][i]);
    addRim(fGrid[nv][i], bGrid[nv][i], fGrid[nv][i + 1], bGrid[nv][i + 1]);
  }
  for (let j = 0; j < nv; j++) {
    addRim(fGrid[j][0], bGrid[j][0], fGrid[j + 1][0], bGrid[j + 1][0]);
    addRim(fGrid[j + 1][nu], bGrid[j + 1][nu], fGrid[j][nu], bGrid[j][nu]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function sampleLine(x0, y0, x1, y1, steps = 14) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
  }
  return pts;
}

function tagFaceMesh(m) {
  m.userData.__face = true;
  m.raycast = () => {};
  m.frustumCulled = false;
  return m;
}

/* ---------- 默认原版豆豆眼 & 粗直眉（1:1 保持经典款） ---------- */
// The dot and the open half of a wink keep their original geometry. Paint
// a lower iris and a catchlight in eye-local coordinates for animation cels.
function animationEyeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { vivid: { value: false }, court: { value: false }, felt: { value: false }, vinyl: { value: false } },
    vertexShader: `
      varying vec2 iris;
      varying vec3 vBeadN;
      void main() {
        iris = position.xy;
        vBeadN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 iris;
      varying vec3 vBeadN;
      uniform bool vivid;
      uniform bool court;
      uniform bool felt;
      uniform bool vinyl;
      void main() {
        if (vinyl) {
          // Soft-touch matte-satin painted vinyl figurine eye (restrained softbox dome, zero harsh glare)
          vec3 n = normalize(vBeadN);
          vec3 base = vec3(0.011, 0.0115, 0.014);
          float dome = smoothstep(0.08, 0.92, clamp(n.z, 0.0, 1.0));
          float softKey = smoothstep(0.12, 0.90, dot(n, normalize(vec3(-0.38, 0.72, 0.58))));
          vec3 col = base + vec3(0.024, 0.025, 0.029) * softKey * dome;
          float d1 = length((iris - vec2(-0.24, 0.28)) * vec2(0.95, 1.15));
          float aa1 = clamp(0.65 * fwidth(d1), 0.025, 0.16);
          float softCatch = (1.0 - smoothstep(0.17 - aa1, 0.17 + aa1, d1)) * 0.42;
          col = mix(col, vec3(0.84, 0.85, 0.87), softCatch);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
          return;
        }
        if (felt) {
          // Polished Japanese black glass safety-bead eye tucked into matte wool felt:
          // deep obsidian dome, crisp warm studio-window catchlight & soft lower glass bounce.
          vec3 n = normalize(vBeadN);
          vec3 base = vec3(0.0045, 0.0036, 0.0034);
          float dome = smoothstep(0.05, 0.92, clamp(n.z, 0.0, 1.0));
          float upperEnv = smoothstep(0.15, 0.88, dot(n, normalize(vec3(-0.35, 0.78, 0.52))));
          float lowerRefl = smoothstep(0.52, 0.94, dot(n, normalize(vec3(0.42, -0.62, 0.66))));
          vec3 col = base + vec3(0.032, 0.028, 0.025) * upperEnv * dome + vec3(0.068, 0.052, 0.042) * lowerRefl;
          // Crisp primary studio-window specular bead highlight + tiny secondary pin glint
          float d1 = length((iris - vec2(-0.27, 0.31)) * vec2(0.86, 1.18));
          float aa1 = clamp(0.65 * fwidth(d1), 0.018, 0.14);
          float glint1 = 1.0 - smoothstep(0.22 - aa1, 0.22 + aa1, d1);
          float d2 = length((iris - vec2(0.24, -0.34)) * vec2(1.15, 1.25));
          float aa2 = clamp(0.65 * fwidth(d2), 0.02, 0.16);
          float glint2 = (1.0 - smoothstep(0.11 - aa2, 0.11 + aa2, d2)) * 0.42;
          float fres = pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0) * 0.095;
          col += vec3(0.18, 0.16, 0.14) * fres;
          col = mix(col, vec3(1.0, 0.985, 0.94), clamp(glint1 + glint2, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
          return;
        }
        vec3 ink = vivid ? vec3(.006,.004,.022) : vec3(.036,.017,.009);
        vec3 tint = vivid ? vec3(.058,.33,.56) : vec3(.268,.098,.027);
        float warm = (1.-smoothstep(.68,.86,length(iris))) * (1.-smoothstep(-.54,-.13,iris.y));
        float blink = 1.-smoothstep(.16,.31,length((iris-vec2(-.27,.34))*vec2(.85,1.28)));
        vec3 col = mix(ink,tint,warm);
        if (court) {
          // Keep a dark pupil and a narrow arc of umber below it. The
          // paper glint stays inside the moving eye, even in profile.
          float r = length((iris-vec2(.0,.07))*vec2(.92,1.04));
          float ring = smoothstep(.36,.52,r) * (1.-smoothstep(.71,.82,r));
          col = mix(vec3(.016,.009,.011),vec3(.152,.051,.017),
                    ring * (1.-smoothstep(-.44,.21,iris.y)));
          float d = length((iris-vec2(-.25,.26))*vec2(.83,1.24));
          float aa = clamp(.5*fwidth(d),.014,.13);
          blink = 1.-smoothstep(.15-aa,.15+aa,d);
        }
        gl_FragColor = vec4(mix(col,vec3(1.,.985,.89),blink),1.);
        #include <colorspace_fragment>
      }`,
  });
}

function makeExactBeanEye(s, zAt, inkMat) {
  const x = s * 0.032, y = 0.069, zs = zAt(x, y);
  const e = tagFaceMesh(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), inkMat));
  e.position.set(x, y, zs != null ? zs + 0.002 : 0.1045);
  e.quaternion.set(-0.020044549351510503, 0, 0, 0.9997990878377991);
  e.scale.set(0.00819, 0.013125, 0.00315);
  return { mesh: e, surf: zs };
}

function makeConformedBrowMesh(x0, y0, x1, y1, arch, zAt, inkMat) {
  const th = 0.0105, L = Math.hypot(x1 - x0, y1 - y0), OFF = 0.004, NX = 8;
  const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, ang = Math.atan2(y1 - y0, x1 - x0);
  const geo = new THREE.CapsuleGeometry(th / 2, Math.max(0.005, L - th), 6, 12);
  geo.rotateZ(Math.PI / 2);
  geo.scale(1, 1, 0.25);
  const gp = geo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const lx = gp.getX(i), ly = gp.getY(i);
    const u = Math.max(-1, Math.min(1, lx / (L * 0.5)));
    const arcY = arch * (1 - u * u);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const wx = cx + lx * ca - (ly + arcY) * sa;
    const wy = cy + lx * sa + (ly + arcY) * ca;
    const zs = Math.max(safeZ(zAt, wx, wy - th * 0.4), safeZ(zAt, wx, wy), safeZ(zAt, wx, wy + th * 0.4));
    gp.setXYZ(i, wx, wy, gp.getZ(i) + zs + OFF);
  }
  void NX;
  gp.needsUpdate = true;
  geo.computeVertexNormals();
  return tagFaceMesh(new THREE.Mesh(geo, inkMat));
}

function makeExactFlatBrow(s, zAt, inkMat) {
  const th = 0.0105, L = 0.046, Y = 0.104, X = 0.034, OFF = 0.004, NX = 6;
  const xc = s * X;
  const geo = new THREE.CapsuleGeometry(th / 2, L - th, 6, 12);
  geo.rotateZ(Math.PI / 2);
  geo.scale(1, 1, 0.25);
  const G = [-th / 2, 0, th / 2].map(dy => Array.from({ length: NX + 1 }, (_, k) => zAt(xc - L / 2 - 0.002 + (L + 0.004) * k / NX, Y + dy)));
  const gz = (x, y) => {
    const u = Math.min(NX, Math.max(0, (x + L / 2 + 0.002) / (L + 0.004) * NX)), k = Math.min(NX - 1, Math.floor(u)), f = u - k;
    const vv = Math.min(2, Math.max(0, (y + th / 2) / (th / 2))), j = Math.min(1, Math.floor(vv)), g = vv - j;
    const r = jj => (G[jj][k] ?? 0.1) * (1 - f) + (G[jj][k + 1] ?? 0.1) * f;
    return r(j) * (1 - g) + r(j + 1) * g;
  };
  const gp = geo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i);
    const zs = Math.max(gz(x, -th / 2), gz(x, 0), gz(x, th / 2));
    gp.setZ(i, gp.getZ(i) + zs + OFF);
  }
  gp.needsUpdate = true;
  geo.computeVertexNormals();
  const b = tagFaceMesh(new THREE.Mesh(geo, inkMat));
  b.position.set(xc, Y, 0);
  return { mesh: b, xc, z: G[1].map(z => z == null ? null : +z.toFixed(4)) };
}

/* ---------- 单眼 / 嘴 / 眉 3D 构件工厂 ---------- */
function buildEyeSide(type, s, zAt, mats) {
  const cx = s * 0.032, cy = 0.069;
  const grp = new THREE.Group();
  if (type === 'dot') {
    const { mesh } = makeExactBeanEye(s, zAt, mats.ink);
    grp.add(mesh);
  } else if (type === 'happy') {
    const pts = sampleQuadBez([cx - 0.0115, cy - 0.0045], [cx, cy + 0.0095], [cx + 0.0115, cy - 0.0045], 12);
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(pts, 0.0031, zAt, 0.0030), mats.ink)));
  } else if (type === 'closed') {
    const pts = sampleQuadBez([cx - 0.0115, cy + 0.0030], [cx, cy - 0.0095], [cx + 0.0115, cy + 0.0030], 12);
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(pts, 0.0029, zAt, 0.0030), mats.ink)));
  } else if (type === 'wink') {
    if (s > 0) {
      const { mesh } = makeExactBeanEye(s, zAt, mats.ink);
      grp.add(mesh);
    } else {
      // 模型右侧眼睛眨出活泼 `>` 弧线（开口朝外）
      const pts = [
        [cx - 0.0095, cy + 0.0080],
        [cx + 0.0085, cy],
        [cx - 0.0095, cy - 0.0080],
      ];
      grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(pts, 0.0030, zAt, 0.0032), mats.ink)));
    }
  } else if (type === 'fierce') {
    // 左眼 `<`、右眼 `>`，朝鼻梁方向挤压的漫画发力紧闭眼
    const pts = [
      [cx + s * 0.0095, cy + 0.0082],
      [cx - s * 0.0085, cy],
      [cx + s * 0.0095, cy - 0.0082],
    ];
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(pts, 0.0030, zAt, 0.0032), mats.ink)));
  } else if (type === 'focus') {
    // 专注半眯豆豆眼：平直上眼睑 + 圆润下半眼黑
    const rx = 0.0106, ry = 0.0114, yTop = cy + 0.0030;
    const g = makeConformedPatch((u, v) => {
      const a = Math.PI + u * Math.PI;
      const bx = cx + Math.cos(a) * rx, by = yTop + Math.sin(a) * ry;
      return [cx + (bx - cx) * v, yTop + (by - yTop) * v];
    }, 16, 4, zAt, 0.0030, 0.0030);
    grp.add(tagFaceMesh(new THREE.Mesh(g, mats.ink)));
    const lidPts = sampleLine(cx - rx - 0.0012, yTop, cx + rx + 0.0012, yTop, 10);
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(lidPts, 0.0018, zAt, 0.0036, 0.0028), mats.ink)));
  } else if (type === 'wide') {
    const zs = safeZ(zAt, cx, cy, 0.1045);
    const e = tagFaceMesh(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mats.ink));
    e.position.set(cx, cy, zs + 0.0024);
    e.quaternion.set(-0.020044549351510503, 0, 0, 0.9997990878377991);
    e.scale.set(0.0112, 0.0138, 0.0035);
    grp.add(e);
    const hi = tagFaceMesh(new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mats.white));
    hi.position.set(cx + 0.0036, cy + 0.0046, zs + 0.0052);
    hi.scale.set(0.0034, 0.0038, 0.0016);
    grp.add(hi);
  } else if (type === 'dizzy') {
    const ringPts = sampleCircle(cx, cy, 0.0098, 0.0108, 24);
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(ringPts, 0.0025, zAt, 0.0036, 0.0028, true), mats.ink)));
    const fill = makeConformedPatch((u, v) => {
      const a = u * Math.PI * 2;
      return [cx + Math.cos(a) * 0.0092 * v, cy + Math.sin(a) * 0.0102 * v];
    }, 18, 4, zAt, 0.0026, 0.0024);
    grp.add(tagFaceMesh(new THREE.Mesh(fill, mats.white)));
  } else if (type === 'glare') {
    // 怒目斜瞪：向鼻梁方向斜压的锐利上眼睑 + 下半沉实眼黑
    const xOut = cx + s * 0.0112, yOut = cy + 0.0068;
    const xIn = cx - s * 0.0102, yIn = cy + 0.0008;
    const rx = 0.0104, ry = 0.0108;
    const g = makeConformedPatch((u, v) => {
      const topX = xOut + (xIn - xOut) * u;
      const topY = yOut + (yIn - yOut) * u;
      const a = Math.PI + (s > 0 ? (1 - u) : u) * Math.PI;
      const bx = cx + Math.cos(a) * rx, by = cy + 0.0022 + Math.sin(a) * ry;
      return [topX + (bx - topX) * v, topY + (by - topY) * v];
    }, 16, 4, zAt, 0.0030, 0.0028);
    grp.add(tagFaceMesh(new THREE.Mesh(g, mats.ink)));
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(sampleLine(xOut, yOut, xIn, yIn, 10), 0.0019, zAt, 0.0036, 0.0028), mats.ink)));
  } else if (type === 'rage') {
    // 怒火瞪眼：斜凛白眼仁框 + 居中略偏内的凝视黑瞳孔
    const xOut = cx + s * 0.0114, yOut = cy + 0.0072;
    const xIn = cx - s * 0.0104, yIn = cy + 0.0006;
    const rx = 0.0108, ry = 0.0116;
    const whiteG = makeConformedPatch((u, v) => {
      const topX = xOut + (xIn - xOut) * u;
      const topY = yOut + (yIn - yOut) * u;
      const a = Math.PI + (s > 0 ? (1 - u) : u) * Math.PI;
      const bx = cx + Math.cos(a) * rx, by = cy + 0.0022 + Math.sin(a) * ry;
      return [topX + (bx - topX) * v, topY + (by - topY) * v];
    }, 16, 4, zAt, 0.0027, 0.0026);
    grp.add(tagFaceMesh(new THREE.Mesh(whiteG, mats.white)));
    const lowPts = [];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14, a = Math.PI + (s > 0 ? (1 - u) : u) * Math.PI;
      lowPts.push([cx + Math.cos(a) * rx, cy + 0.0022 + Math.sin(a) * ry]);
    }
    const rimPts = [...sampleLine(xOut, yOut, xIn, yIn, 8), ...lowPts.reverse().slice(1, -1)];
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(rimPts, 0.0020, zAt, 0.0036, 0.0028, true), mats.ink)));
    const px = cx - s * 0.0012, py = cy - 0.0014;
    const pz = safeZ(zAt, px, py, 0.1045);
    const pupil = tagFaceMesh(new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mats.ink));
    pupil.position.set(px, py, pz + 0.0032);
    pupil.scale.set(0.0048, 0.0054, 0.0024);
    grp.add(pupil);
  } else if (type === 'teary') {
    // 泪眼汪汪：亮晶晶圆眼 + 下眼睑清透水蓝泪泡 + 双高光星点
    const zs = safeZ(zAt, cx, cy, 0.1045);
    const e = tagFaceMesh(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mats.ink));
    e.position.set(cx, cy + 0.001, zs + 0.0024);
    e.quaternion.set(-0.020044549351510503, 0, 0, 0.9997990878377991);
    e.scale.set(0.0108, 0.0132, 0.0034);
    grp.add(e);
    const hi1 = tagFaceMesh(new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mats.white));
    hi1.position.set(cx + 0.0036, cy + 0.0056, zs + 0.0053);
    hi1.scale.set(0.0033, 0.0037, 0.0016);
    grp.add(hi1);
    const hi2 = tagFaceMesh(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), mats.white));
    hi2.position.set(cx - 0.0034, cy - 0.0046, zs + 0.0050);
    hi2.scale.set(0.0021, 0.0022, 0.0014);
    grp.add(hi2);
    const tearArc = sampleQuadBez([cx - 0.0110, cy - 0.0072], [cx, cy - 0.0165], [cx + 0.0110, cy - 0.0072], 14);
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(tearArc, 0.0026, zAt, 0.0038, 0.0026), mats.tear)));
  } else if (type === 'cry') {
    // 瀑布飙泪：委屈微拱闭眼线 + 顺脸颊滑落的水波纹宽泪瀑 + 高光水柱丝
    const yTop = cy + 0.0015, yBot = 0.0075, hw = 0.0068;
    const stream = makeConformedPatch((u, v) => {
      const y = yBot + (yTop - yBot) * v;
      const taper = 0.90 + 0.14 * Math.sin(v * Math.PI);
      const wave = 0.0011 * Math.sin(v * Math.PI * 3.0);
      const x = cx + (-1 + 2 * u) * hw * taper + wave;
      return [x, y];
    }, 6, 14, zAt, 0.0026, 0.0025);
    grp.add(tagFaceMesh(new THREE.Mesh(stream, mats.tear)));
    const shinePts = [];
    for (let k = 0; k <= 12; k++) {
      const v = k / 12, y = (yBot + 0.004) + ((yTop - 0.004) - (yBot + 0.004)) * v;
      shinePts.push([cx - s * 0.0018 + 0.0008 * Math.sin(v * Math.PI * 3.0), y]);
    }
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(shinePts, 0.0013, zAt, 0.0032, 0.0022), mats.white)));
    const lidPts = sampleQuadBez([cx - 0.0124, cy - 0.0010], [cx, cy + 0.0068], [cx + 0.0124, cy - 0.0010], 14);
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(lidPts, 0.0029, zAt, 0.0037, 0.0028), mats.ink)));
  }
  return grp;
}

function buildMouthGroup(type, zAt, mats) {
  const grp = new THREE.Group();
  // 按 coach-v6j.glb 实测脸面轮廓校准：鼻尖峰值 y=0.030、下巴底 y≈-0.045，嘴巴自然中线定在 Y=-0.003
  const Y = -0.003;
  if (type === 'none') return grp;

  if (type === 'smile') {
    const pts = sampleQuadBez([-0.0185, Y + 0.0038], [0, Y - 0.0092], [0.0185, Y + 0.0038], 16);
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(pts, 0.0024, zAt, 0.0030), mats.ink)));
  } else if (type === 'flat') {
    const pts = sampleLine(-0.0145, Y, 0.0145, Y, 14);
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(pts, 0.0024, zAt, 0.0032), mats.ink)));
  } else if (type === 'smirk') {
    const pts = sampleQuadBez([-0.0145, Y - 0.0018], [0.0035, Y - 0.0042], [0.0195, Y + 0.0062], 16);
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(pts, 0.0024, zAt, 0.0030), mats.ink)));
  } else if (type === 'cat') {
    const pL = sampleQuadBez([-0.0190, Y + 0.0028], [-0.0095, Y - 0.0075], [0, Y + 0.0012], 10);
    const pR = sampleQuadBez([0, Y + 0.0012], [0.0095, Y - 0.0075], [0.0190, Y + 0.0028], 10);
    const pts = [...pL, ...pR.slice(1)];
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(pts, 0.0022, zAt, 0.0030), mats.ink)));
  } else if (type === 'open') {
    const rim = sampleCircle(0, Y - 0.001, 0.0086, 0.0110, 24);
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(rim, 0.0022, zAt, 0.0032, 0.0024, true), mats.ink)));
    const fill = makeConformedPatch((u, v) => {
      const a = u * Math.PI * 2;
      return [Math.cos(a) * 0.0084 * v, Y - 0.001 + Math.sin(a) * 0.0108 * v];
    }, 18, 4, zAt, 0.0028, 0.0025);
    grp.add(tagFaceMesh(new THREE.Mesh(fill, mats.inner)));
  } else if (type === 'grin') {
    const w = 0.0225, yTop = Y + 0.0072, yBot = Y - 0.0135;
    const topArc = sampleQuadBez([-w, yTop], [0, yTop - 0.0032], [w, yTop], 12);
    const lowArc = sampleQuadBez([w, yTop], [0, yBot - 0.009], [-w, yTop], 18);
    const rimPts = [...topArc, ...lowArc.slice(1, -1)];
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(rimPts, 0.0020, zAt, 0.0037, 0.0028, true), mats.ink)));
    const inner = makeConformedPatch((u, v) => {
      const x = (-1 + 2 * u) * w * 0.96;
      const t = 1 - Math.abs(-1 + 2 * u);
      const yt = yTop - 0.0016 * t;
      const yb = yt - (yTop - yBot) * Math.sqrt(Math.max(0.02, 1 - (x / w) * (x / w)));
      return [x, yb + (yt - yb) * v];
    }, 16, 6, zAt, 0.0026, 0.0024);
    grp.add(tagFaceMesh(new THREE.Mesh(inner, mats.inner)));
    const teeth = makeConformedPatch((u, v) => {
      const x = (-1 + 2 * u) * w * 0.90;
      const t = 1 - Math.abs(-1 + 2 * u);
      const yt = yTop - 0.0016 * t;
      const yb = yt - 0.0068 * Math.sqrt(Math.max(0.18, 1 - 0.72 * (x / w) * (x / w)));
      return [x, yb + (yt - yb) * v];
    }, 14, 3, zAt, 0.0031, 0.0024);
    grp.add(tagFaceMesh(new THREE.Mesh(teeth, mats.white)));
  } else if (type === 'grit') {
    const w = 0.0215, h = 0.0085, rx = 0.0052;
    const rounded = [];
    const corners = [
      [w - rx, h - rx, 0, Math.PI * 0.5],
      [-(w - rx), h - rx, Math.PI * 0.5, Math.PI],
      [-(w - rx), -(h - rx), Math.PI, Math.PI * 1.5],
      [w - rx, -(h - rx), Math.PI * 1.5, Math.PI * 2],
    ];
    for (const [cx, cy, a0, a1] of corners) {
      for (let k = 0; k <= 4; k++) {
        const a = a0 + ((a1 - a0) * k) / 4;
        rounded.push([cx + Math.cos(a) * rx, Y + cy + Math.sin(a) * rx]);
      }
    }
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(rounded, 0.0019, zAt, 0.0033, 0.0024, true), mats.ink)));
    const teeth = makeConformedPatch((u, v) => [(-1 + 2 * u) * (w - 0.001), Y + (-1 + 2 * v) * (h - 0.001)], 14, 6, zAt, 0.0025, 0.0022);
    grp.add(tagFaceMesh(new THREE.Mesh(teeth, mats.white)));
    const bitePts = sampleLine(-w + 0.0012, Y, w - 0.0012, Y, 14);
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(bitePts, 0.0015, zAt, 0.0038, 0.0030), mats.ink)));
  } else if (type === 'frown') {
    const pts = sampleQuadBez([-0.0175, Y - 0.0040], [0, Y + 0.0080], [0.0175, Y - 0.0040], 16);
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(pts, 0.0024, zAt, 0.0032), mats.ink)));
  } else if (type === 'wobble') {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, x = (-1 + 2 * t) * 0.0185;
      const arch = -0.0022 * Math.sin(t * Math.PI);
      const wave = 0.0032 * Math.sin(t * Math.PI * 3.0);
      pts.push([x, Y + 0.0012 + arch + wave]);
    }
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(pts, 0.0022, zAt, 0.0032), mats.ink)));
  } else if (type === 'shout') {
    // 怒吼大喊：上窄下宽圆角梯形吼叫大嘴 + 口腔深红 + 上下微露白牙
    const wTop = 0.0165, wBot = 0.0225, yTop = Y + 0.0082, yBot = Y - 0.0102;
    const outlineFn = u => {
      const s = -1 + 2 * u;
      return {
        xTop: s * wTop, xBot: s * wBot,
        yt: yTop + 0.0018 * (1 - s * s),
        yb: yBot - 0.0020 * (1 - s * s),
      };
    };
    const inner = makeConformedPatch((u, v) => {
      const o = outlineFn(u);
      return [o.xBot + (o.xTop - o.xBot) * v, o.yb + (o.yt - o.yb) * v];
    }, 16, 8, zAt, 0.0026, 0.0024);
    grp.add(tagFaceMesh(new THREE.Mesh(inner, mats.inner)));
    const teethTop = makeConformedPatch((u, v) => {
      const o = outlineFn(0.08 + u * 0.84);
      const x = o.xBot * 0.16 + o.xTop * 0.84;
      return [x, o.yt - 0.0044 * (1 - v)];
    }, 12, 3, zAt, 0.0031, 0.0024);
    grp.add(tagFaceMesh(new THREE.Mesh(teethTop, mats.white)));
    const teethBot = makeConformedPatch((u, v) => {
      const o = outlineFn(0.10 + u * 0.80);
      const x = o.xBot * 0.88 + o.xTop * 0.12;
      return [x, o.yb + 0.0038 * v];
    }, 12, 3, zAt, 0.0031, 0.0024);
    grp.add(tagFaceMesh(new THREE.Mesh(teethBot, mats.white)));
    const topPts = sampleQuadBez([-wTop, yTop], [0, yTop + 0.0024], [wTop, yTop], 12);
    const rightPts = sampleQuadBez([wTop, yTop], [wBot + 0.0035, Y], [wBot, yBot], 8);
    const botPts = sampleQuadBez([wBot, yBot], [0, yBot - 0.0026], [-wBot, yBot], 14);
    const leftPts = sampleQuadBez([-wBot, yBot], [-wBot - 0.0035, Y], [-wTop, yTop], 8);
    const rimPts = [...topPts, ...rightPts.slice(1), ...botPts.slice(1), ...leftPts.slice(1, -1)];
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(rimPts, 0.0021, zAt, 0.0037, 0.0028, true), mats.ink)));
  } else if (type === 'wail') {
    // 哇哇大哭：高拱圆顶 + 微弯底边大张哭嘴
    const w = 0.0218, yTop = Y + 0.0092, yBot = Y - 0.0095;
    const inner = makeConformedPatch((u, v) => {
      const s = -1 + 2 * u, x = s * w;
      const yt = yBot + (yTop - yBot) * Math.sqrt(Math.max(0.03, 1 - s * s * 0.92));
      const yb = yBot + 0.0018 * (1 - s * s);
      return [x, yb + (yt - yb) * v];
    }, 18, 8, zAt, 0.0026, 0.0024);
    grp.add(tagFaceMesh(new THREE.Mesh(inner, mats.inner)));
    const teeth = makeConformedPatch((u, v) => {
      const s = -0.66 + 1.32 * u, x = s * w;
      const yt = yBot + (yTop - yBot) * Math.sqrt(Math.max(0.03, 1 - s * s * 0.92)) - 0.0008;
      const yb = Math.max(yBot + 0.003, yt - 0.0046);
      return [x, yb + (yt - yb) * v];
    }, 10, 3, zAt, 0.0031, 0.0024);
    grp.add(tagFaceMesh(new THREE.Mesh(teeth, mats.white)));
    const topArc = [];
    for (let i = 0; i <= 16; i++) {
      const s = -1 + (2 * i) / 16;
      topArc.push([s * w, yBot + (yTop - yBot) * Math.sqrt(Math.max(0.03, 1 - s * s * 0.92))]);
    }
    const botArc = sampleQuadBez([w, yBot], [0, yBot + 0.0032], [-w, yBot], 14);
    const rimPts = [...topArc, ...botArc.slice(1, -1)];
    grp.add(tagFaceMesh(new THREE.Mesh(makeConformedRibbon(rimPts, 0.0021, zAt, 0.0037, 0.0028, true), mats.ink)));
  }
  return grp;
}

function buildBrowGroup(type, zAt, mats) {
  const grp = new THREE.Group();
  const records = [];
  if (type === 'none') return { grp, records };
  for (const s of [-1, 1]) {
    if (type === 'flat') {
      const { mesh, xc, z } = makeExactFlatBrow(s, zAt, mats.ink);
      grp.add(mesh);
      records.push({ xc, z });
    } else if (type === 'up') {
      const xIn = s * 0.0125, xOut = s * 0.0545;
      grp.add(makeConformedBrowMesh(xIn, 0.111, xOut, 0.107, 0.0042, zAt, mats.ink));
    } else if (type === 'angry') {
      const xIn = s * 0.0125, xOut = s * 0.0555;
      grp.add(makeConformedBrowMesh(xIn, 0.095, xOut, 0.111, 0, zAt, mats.ink));
    } else if (type === 'sad') {
      const xIn = s * 0.0125, xOut = s * 0.0555;
      grp.add(makeConformedBrowMesh(xIn, 0.110, xOut, 0.095, 0, zAt, mats.ink));
    }
  }
  return { grp, records };
}

// Court-ink alternate strokes live in the expression panels. Switching a
// preset therefore hides the matching crease and lip with the eye and mouth.
function buildCourtStrokes(eyes, brows, mouths, zAt, ink) {
  const brush = new THREE.MeshBasicMaterial({ vertexColors: true });
  const pigment = new THREE.Color(FACE_PALETTE_BY_ART['court-ink'].ink);
  const crease = new THREE.MeshBasicMaterial({ color: '#784d40' });
  const plain = [], painted = [];
  // Head-local millimetres. Draw a quadratic centre line from the inner
  // corner to the tail, changing the pressure along the stroke.
  function stroke(panel, [x0, y0, bend, x1, y1], width, mat, original) {
    const brow = mat === brush, colors = [];
    const geo = makeConformedPatch((u, v) => {
      const t = x1 < x0 ? 1 - u : u;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t + 4 * t * (1 - t) * bend;
      const pressure = brow ? (.61 + .47 * Math.sin(4.4 * t)) * (1 - .85 * t * t)
                            : .08 + .92 * Math.sin(Math.PI * t);
      if (brow) {
        // Fine oblique dry-brush breaks follow the brow on both sides.
        const grain = .5 + .5 * Math.sin(110 * t + 5 * v + Math.sin(37 * t));
        const k = .69 + .52 * grain * grain + .32 * v;
        const { r, g, b } = pigment;
        colors.push(r * k, g * k, b * k, r * k, g * k, b * k);
      }
      return [x * .001, (y + (v - .5) * width * pressure) * .001];
    }, brow ? 54 : 14, brow ? 5 : 2, zAt, .0022, .0023);
    if (brow) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const m = tagFaceMesh(new THREE.Mesh(geo, mat));
    m.visible = false;
    panel.add(m);
    painted.push(m);
    if (original) plain.push(original);
  }
  for (const [type, [inner, bend, outer]] of Object.entries({
    flat: [99, 3.1, 103], up: [108, 6.2, 105], angry: [93, 3.3, 110], sad: [109, 1.3, 94],
  })) {
    const panel = brows[type];
    for (const [i, s] of [-1, 1].entries()) {
      stroke(panel, [s * 11, inner, bend, s * 56, outer], 7.8, brush, panel.children[i]);
    }
  }
  for (const type of ['dot', 'wink', 'focus', 'glare']) {
    const low = type === 'dot' || type === 'wink' ? 53 : 57;
    for (const [i, s] of [-1, 1].entries()) {
      if (type === 'wink' && s < 0) continue;
      stroke(eyes[type].children[i], [s * 32, low, -.85, s * 44, low + 4], 1.25, crease);
    }
  }
  for (const [type, path] of Object.entries({
    smile: [-19, .4, -6, 19, 1], flat: [-15, -3, -.35, 15, -3],
    smirk: [-15, -5, -2.1, 20, 3], frown: [-18, -7, 5.7, 18, -7],
  })) {
    stroke(mouths[type], path, 3.3, ink, mouths[type].children[0]);
  }
  return enabled => {
    for (const m of plain) m.visible = !enabled;
    for (const m of painted) m.visible = enabled;
  };
}

export function buildFaceRig(head, zAt) {
  const pal = FACE_PALETTE_BY_ART.cel;
  const inkMat = new THREE.MeshBasicMaterial({ color: pal.ink });
  const whiteMat = new THREE.MeshBasicMaterial({ color: pal.white });
  const innerMat = new THREE.MeshBasicMaterial({ color: pal.inner });
  const tearMat = new THREE.MeshBasicMaterial({ color: pal.tear });
  const mats = { ink: inkMat, white: whiteMat, inner: innerMat, tear: tearMat };

  const faceRoot = new THREE.Group();
  faceRoot.name = 'comic-face';
  head.add(faceRoot);

  const eyeGroups = {}, mouthGroups = {}, browGroups = {};
  const classicEyes = [], classicBrows = [];
  const highlights = [], dotEyes = [];
  const animatedEye = animationEyeMaterial();

  for (const e of FACE_EYES) {
    const g = new THREE.Group();
    g.name = 'eye-' + e.id;
    for (const s of [-1, 1]) {
      const side = buildEyeSide(e.id, s, zAt, mats);
      g.add(side);
      // Keep the original dot silhouette. A small painted catchlight follows
      // the open eye, including the one on the right during a wink.
      if (e.id === 'dot' || (e.id === 'wink' && s > 0)) {
        const spot = tagFaceMesh(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), whiteMat));
        spot.position.copy(side.children[0].position);
        spot.position.x -= .0024;
        spot.position.y += .0041;
        spot.position.z += .003;
        spot.scale.set(.00235, .00250, .0009);
        spot.visible = false;
        highlights.push(spot);
        dotEyes.push(side.children[0]);
        side.add(spot);
      }
      if (e.id === 'dot' && side.children[0]) {
        const mesh = side.children[0];
        classicEyes.push({ p: mesh.position.toArray().map(v => +v.toFixed(4)), surf: zAt(s * 0.032, 0.069) });
      }
    }
    g.visible = e.id === DEFAULT_FACE.eye;
    faceRoot.add(g);
    eyeGroups[e.id] = g;
  }

  for (const m of FACE_MOUTHS) {
    const g = buildMouthGroup(m.id, zAt, mats);
    g.name = 'mouth-' + m.id;
    g.visible = m.id === DEFAULT_FACE.mouth;
    faceRoot.add(g);
    mouthGroups[m.id] = g;
  }

  for (const b of FACE_BROWS) {
    const { grp, records } = buildBrowGroup(b.id, zAt, mats);
    grp.name = 'brow-' + b.id;
    grp.visible = b.id === DEFAULT_FACE.brow;
    faceRoot.add(grp);
    browGroups[b.id] = grp;
    if (b.id === 'flat') classicBrows.push(...records);
  }

  // Finish fitting the strokes now so the rig needn't retain the head's
  // triangle lookup table after construction.
  const courtStrokes = buildCourtStrokes(eyeGroups, browGroups, mouthGroups, zAt, inkMat);
  let state = { ...DEFAULT_FACE };
  const set = next => {
    state = normalizeFace(next);
    for (const [id, g] of Object.entries(eyeGroups)) g.visible = id === state.eye;
    for (const [id, g] of Object.entries(mouthGroups)) g.visible = id === state.mouth;
    for (const [id, g] of Object.entries(browGroups)) g.visible = id === state.brow;
    return { ...state };
  };
  const setArtStyle = artId => {
    const p = FACE_PALETTE_BY_ART[artId] || FACE_PALETTE_BY_ART.cel;
    inkMat.color.set(p.ink);
    whiteMat.color.set(p.white);
    innerMat.color.set(p.inner);
    tearMat.color.set(p.tear);
    for (const spot of highlights) spot.visible = artId === 'indie' || artId === 'oil-classic' || artId === 'arcane' || artId === 'pop-noir' || artId === 'risograph' || artId === 'concept-paint' || artId === 'fashion-ink';
    animatedEye.uniforms.vivid.value = artId === 'cel-anime';
    const court = artId === 'court-ink';
    const felt = artId === 'wool-felt';
    const vinyl = artId === 'vinyl-toy';
    animatedEye.uniforms.court.value = court;
    animatedEye.uniforms.felt.value = felt;
    animatedEye.uniforms.vinyl.value = vinyl;
    courtStrokes(court);
    const usePaintedEye = artId === 'ghibli' || artId === 'cel-anime' || court || felt || vinyl;
    for (const eye of dotEyes) eye.material = usePaintedEye ? animatedEye : inkMat;
  };

  return {
    root: faceRoot,
    eyes: classicEyes,
    brows: classicBrows,
    inkMat,
    whiteMat,
    innerMat,
    tearMat,
    get state() { return { ...state }; },
    set,
    setArtStyle,
  };
}
