// High-craft procedural HTML5 Canvas2D architectural street-art & hip-hop stage textures for Pose Studio V4.
// Zero external image/network/font dependencies; 100% deterministic via seeded PRNG.
//
// Exports:
//   - getGraffitiWallTexture(THREE) : 2048x1024 crisp fair-faced architectural concrete + clean vector street mural
//   - getCypherFloorTexture(THREE)  : 2048x2048 honed slate architectural concrete + crisp painted street court lines
//   - getBattleDeckTexture(THREE)   : 1024x1024 scuffed charcoal marley + arena battle deck graphics
//   - getNeonFloorTexture(THREE)    : 2048x2048 matte obsidian basalt street-block deck + crisp geometric night graphics

let _wallTex = null;
let _cypherFloorTex = null;
let _battleDeckTex = null;
let _neonFloorTex = null;

// ---------------------------------------------------------------------------
// Deterministic Seeded PRNG (mulberry32) & Math Helpers
// ---------------------------------------------------------------------------
function makeRng(seed) {
  let s = seed >>> 0;
  return function rng() {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randRange(rng, a, b) {
  return a + (b - a) * rng();
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTexture(THREE, canvas, wrapS, wrapT) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function hexAlpha(hex, a) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${clamp01(a).toFixed(3)})`;
}

// ---------------------------------------------------------------------------
// Shared Vector & Architectural Street-Graphic Primitives (Razor-Sharp, Zero Smudge)
// ---------------------------------------------------------------------------

// Trace an array of polygons (outer contours + optional counter holes) with optional offset.
function tracePolys(ctx, polys, ox = 0, oy = 0) {
  ctx.beginPath();
  for (let p = 0; p < polys.length; p++) {
    const pts = polys[p];
    if (!pts || pts.length < 3) continue;
    ctx.moveTo(pts[0][0] + ox, pts[0][1] + oy);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0] + ox, pts[i][1] + oy);
    }
    ctx.closePath();
  }
}

// Transform normalized glyph polygons into world canvas coords with slant & rotation.
function transformGlyphPolys(glyph, x, y, w, h, slant = -0.10, rot = 0) {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;
  const out = [];
  for (let p = 0; p < glyph.length; p++) {
    const src = glyph[p];
    const dst = [];
    for (let i = 0; i < src.length; i++) {
      const u = src[i][0];
      const v = src[i][1];
      const lx = (u - 0.5) * w + (0.5 - v) * h * slant;
      const ly = (v - 0.5) * h;
      const rx = lx * cos - ly * sin + cx;
      const ry = lx * sin + ly * cos + cy;
      dst.push([rx, ry]);
    }
    out.push(dst);
  }
  return out;
}

// Crisp architectural corner crop bracket (+ alignment styling)
function drawCornerBracket(ctx, x, y, len, dx, dy, lw, color, alpha = 0.85) {
  ctx.save();
  ctx.strokeStyle = hexAlpha(color, alpha);
  ctx.lineWidth = lw;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(x + dx * len, y);
  ctx.lineTo(x, y);
  ctx.lineTo(x, y + dy * len);
  ctx.stroke();
  ctx.restore();
}

// Crisp minimal registration crosshair (+)
function drawCrosshair(ctx, x, y, arm, lw, color, alpha = 0.6) {
  ctx.save();
  ctx.strokeStyle = hexAlpha(color, alpha);
  ctx.lineWidth = lw;
  ctx.lineCap = 'square';
  ctx.beginPath();
  ctx.moveTo(x - arm, y);
  ctx.lineTo(x + arm, y);
  ctx.moveTo(x, y - arm);
  ctx.lineTo(x, y + arm);
  ctx.stroke();
  ctx.restore();
}

// Crisp vector street directional chevron block (>>>)
function drawChevronTrack(ctx, x, y, count, size, step, lw, color, alpha = 0.9, dir = 1) {
  ctx.save();
  ctx.strokeStyle = hexAlpha(color, alpha);
  ctx.lineWidth = lw;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  for (let i = 0; i < count; i++) {
    const ox = x + i * step * dir;
    ctx.beginPath();
    ctx.moveTo(ox - size * 0.55 * dir, y - size * 0.55);
    ctx.lineTo(ox + size * 0.35 * dir, y);
    ctx.lineTo(ox - size * 0.55 * dir, y + size * 0.55);
    ctx.stroke();
  }
  ctx.restore();
}

// Crisp industrial/street barcode graphic block
function drawBarcodeBlock(ctx, x, y, w, h, color, alpha = 0.78) {
  const weights = [2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 2, 1, 3, 1];
  const total = weights.reduce((a, b) => a + b, 0);
  const unit = w / total;
  ctx.save();
  ctx.fillStyle = hexAlpha(color, alpha);
  let cx = x;
  for (let i = 0; i < weights.length; i++) {
    const bw = weights[i] * unit;
    if ((i & 1) === 0) ctx.fillRect(cx, y, Math.max(1.2, bw), h);
    cx += bw;
  }
  ctx.restore();
}

// Crisp minimalist vector 3-point street crown mark
function drawMinimalCrown(ctx, cx, cy, scale, rot, fillCol, strokeCol, alpha = 0.95) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  const pts = [
    [-46, 20], [-54, -18], [-20, 2], [0, -34], [20, 2], [54, -18], [46, 20],
  ];
  tracePolys(ctx, [pts]);
  if (fillCol) {
    ctx.fillStyle = fillCol;
    ctx.fill();
  }
  if (strokeCol) {
    ctx.lineWidth = 4.5;
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = strokeCol;
    ctx.stroke();
  }
  // Crisp clean base bar beneath crown
  ctx.fillStyle = fillCol || strokeCol;
  ctx.fillRect(-46, 27, 92, 6);
  ctx.restore();
}

// Crisp minimalist turntable / vinyl graphic emblem (clean hip-hop icon, zero cartoon clutter)
function drawVinylEmblem(ctx, cx, cy, r, ringCol, accentCol, alpha = 0.9) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = ringCol;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.strokeStyle = hexAlpha(ringCol, 0.55);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, -0.4, 1.3);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, Math.PI - 0.4, Math.PI + 1.3);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0.3, 2.2);
  ctx.stroke();

  ctx.fillStyle = accentCol;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#D0CDC5';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.10, 0, Math.PI * 2);
  ctx.fill();

  // Crisp tonearm geometric line
  ctx.strokeStyle = ringCol;
  ctx.lineWidth = 4;
  ctx.lineCap = 'square';
  ctx.beginPath();
  ctx.moveTo(r * 0.96, -r * 0.72);
  ctx.lineTo(r * 0.86, r * 0.14);
  ctx.lineTo(r * 0.54, r * 0.44);
  ctx.stroke();
  ctx.fillStyle = ringCol;
  ctx.beginPath();
  ctx.arc(r * 0.96, -r * 0.72, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Custom Geometric Street-Block Vector Glyph Architecture (Normalized [0..1]^2)
// Each glyph is an array of polygons: [outer, ...holes] rendered with 'evenodd'.
// ---------------------------------------------------------------------------
const WILDSTYLE_GLYPHS = {
  B: [
    [
      [0.08, 0.04], [0.74, 0.02], [0.92, 0.14], [0.89, 0.38], [0.74, 0.48],
      [0.96, 0.58], [0.95, 0.85], [0.76, 0.98], [0.04, 0.96], [0.10, 0.50], [0.02, 0.14],
    ],
    [[0.34, 0.21], [0.62, 0.21], [0.60, 0.37], [0.34, 0.38]],
    [[0.33, 0.59], [0.66, 0.60], [0.64, 0.79], [0.32, 0.78]],
  ],
  R: [
    [
      [0.06, 0.04], [0.76, 0.02], [0.95, 0.16], [0.90, 0.46], [0.70, 0.57],
      [0.98, 0.95], [0.66, 0.98], [0.44, 0.64], [0.35, 0.64], [0.34, 0.96],
      [0.04, 0.95], [0.09, 0.48], [0.02, 0.14],
    ],
    [[0.34, 0.22], [0.64, 0.21], [0.62, 0.40], [0.34, 0.41]],
  ],
  E: [
    [
      [0.08, 0.04], [0.94, 0.01], [0.90, 0.26], [0.38, 0.27], [0.37, 0.40],
      [0.84, 0.38], [0.78, 0.60], [0.37, 0.61], [0.38, 0.74], [0.95, 0.72],
      [0.92, 0.97], [0.04, 0.96], [0.09, 0.49], [0.03, 0.14],
    ],
  ],
  A: [
    [
      [0.36, 0.02], [0.68, 0.02], [0.98, 0.95], [0.66, 0.97], [0.59, 0.75],
      [0.38, 0.76], [0.32, 0.96], [0.02, 0.95],
    ],
    [[0.49, 0.28], [0.58, 0.56], [0.40, 0.56]],
  ],
  K: [
    [
      [0.06, 0.04], [0.36, 0.03], [0.35, 0.39], [0.67, 0.02], [0.98, 0.06],
      [0.62, 0.48], [0.99, 0.94], [0.66, 0.98], [0.36, 0.61], [0.35, 0.96],
      [0.04, 0.95], [0.09, 0.48],
    ],
  ],
  F: [
    [
      [0.08, 0.04], [0.96, 0.01], [0.90, 0.28], [0.39, 0.29], [0.38, 0.42],
      [0.84, 0.40], [0.78, 0.64], [0.37, 0.65], [0.35, 0.96], [0.04, 0.95],
      [0.09, 0.47], [0.02, 0.14],
    ],
  ],
  L: [
    [
      [0.08, 0.03], [0.40, 0.02], [0.38, 0.70], [0.96, 0.68], [0.92, 0.97],
      [0.04, 0.96], [0.08, 0.46],
    ],
  ],
  O: [
    [
      [0.24, 0.03], [0.78, 0.02], [0.97, 0.24], [0.94, 0.78], [0.74, 0.97],
      [0.20, 0.96], [0.03, 0.74], [0.05, 0.24],
    ],
    [[0.36, 0.26], [0.65, 0.26], [0.64, 0.72], [0.35, 0.72]],
  ],
  W: [
    [
      [0.02, 0.05], [0.28, 0.03], [0.35, 0.56], [0.44, 0.24], [0.60, 0.24],
      [0.68, 0.56], [0.75, 0.03], [0.99, 0.05], [0.86, 0.96], [0.60, 0.96],
      [0.51, 0.62], [0.41, 0.96], [0.14, 0.96],
    ],
  ],
  C: [
    [
      [0.26, 0.03], [0.92, 0.02], [0.88, 0.30], [0.40, 0.29], [0.35, 0.49],
      [0.39, 0.71], [0.90, 0.69], [0.92, 0.96], [0.22, 0.96], [0.03, 0.74],
      [0.04, 0.25],
    ],
  ],
  Y: [
    [
      [0.02, 0.04], [0.34, 0.03], [0.50, 0.38], [0.68, 0.03], [0.98, 0.04],
      [0.65, 0.59], [0.64, 0.96], [0.34, 0.96], [0.35, 0.59],
    ],
  ],
  P: [
    [
      [0.06, 0.04], [0.78, 0.02], [0.96, 0.17], [0.93, 0.50], [0.74, 0.64],
      [0.37, 0.64], [0.36, 0.96], [0.05, 0.95], [0.09, 0.48],
    ],
    [[0.36, 0.22], [0.65, 0.22], [0.64, 0.44], [0.36, 0.45]],
  ],
  H: [
    [
      [0.06, 0.04], [0.36, 0.03], [0.36, 0.38], [0.64, 0.37], [0.64, 0.03],
      [0.95, 0.04], [0.93, 0.96], [0.63, 0.96], [0.63, 0.61], [0.36, 0.62],
      [0.35, 0.96], [0.04, 0.95],
    ],
  ],
};

// Razor-sharp architectural street-graphic block piece renderer (flat crisp fill + hard-edge isometric extrusion + graphic slice, zero drips/spray haze).
function drawCleanBlockPiece(ctx, word, cfg) {
  const {
    cx, cy, letterW, letterH, overlap = 0.08,
    slant = -0.10, tilt = 0,
    extrudeX = 12, extrudeY = 14, extrudeSteps = 14,
    fillCol = '#191D26',
    extrudeCol = '#E84A27',
    outlineCol = '#191D26',
    outlineW = 7,
    innerSliceCol = null,
    keylineCol = null,
    keylineW = 3,
  } = cfg;

  const chars = word.split('');
  const stepX = letterW * (1 - overlap);
  const totalW = stepX * (chars.length - 1) + letterW;

  const letterPolys = [];
  for (let i = 0; i < chars.length; i++) {
    const glyph = WILDSTYLE_GLYPHS[chars[i]];
    if (!glyph) continue;
    const lx = cx - totalW * 0.5 + i * stepX;
    const ly = cy - letterH * 0.5;
    letterPolys.push(transformGlyphPolys(glyph, lx, ly, letterW, letterH, slant, tilt));
  }

  ctx.save();
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'square';

  // 1) Crisp hard-edged stepped isometric block extrusion (zero blurry glow!)
  for (let s = extrudeSteps; s >= 1; s--) {
    const t = s / extrudeSteps;
    const ox = extrudeX * t;
    const oy = extrudeY * t;
    ctx.fillStyle = extrudeCol;
    for (const polys of letterPolys) {
      tracePolys(ctx, polys, ox, oy);
      ctx.fill('evenodd');
    }
  }

  // 2) Crisp solid outline collar around letter faces
  if (outlineW > 0) {
    ctx.strokeStyle = outlineCol;
    ctx.lineWidth = outlineW;
    for (const polys of letterPolys) {
      tracePolys(ctx, polys);
      ctx.stroke();
    }
  }

  // 3) Razor-sharp matte face fill + optional crisp graphic horizontal speed-cut band
  for (const polys of letterPolys) {
    ctx.save();
    tracePolys(ctx, polys);
    ctx.fillStyle = fillCol;
    ctx.fill('evenodd');

    if (innerSliceCol) {
      ctx.clip('evenodd');
      ctx.fillStyle = innerSliceCol;
      ctx.fillRect(cx - totalW * 0.65, cy + letterH * 0.16, totalW * 1.3, letterH * 0.12);
    }
    ctx.restore();

    if (keylineCol) {
      ctx.strokeStyle = keylineCol;
      ctx.lineWidth = keylineW;
      tracePolys(ctx, polys);
      ctx.stroke();
    }
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Custom Geometric Stencil Typography (100% Font-Free, Crisp Arena Stencils!)
// Normalized [0..1]^2 stroke segments with authentic stencil bridge gaps.
// ---------------------------------------------------------------------------
const STENCIL_FONT = {
  '0': [[[0.18, 0.05], [0.82, 0.05], [0.92, 0.2], [0.92, 0.8], [0.82, 0.95], [0.18, 0.95]], [[0.08, 0.8], [0.08, 0.2]]],
  '1': [[[0.26, 0.2], [0.54, 0.05], [0.54, 0.95]], [[0.22, 0.95], [0.84, 0.95]]],
  '2': [[[0.12, 0.22], [0.28, 0.05], [0.78, 0.05], [0.9, 0.22], [0.9, 0.4], [0.14, 0.95], [0.92, 0.95]]],
  '3': [[[0.14, 0.05], [0.80, 0.05], [0.90, 0.18], [0.90, 0.38], [0.76, 0.49], [0.36, 0.49]], [[0.76, 0.49], [0.90, 0.60], [0.90, 0.82], [0.78, 0.95], [0.14, 0.95]]],
  '4': [[[0.72, 0.95], [0.72, 0.05], [0.12, 0.66], [0.92, 0.66]]],
  'A': [[[0.10, 0.95], [0.46, 0.05], [0.54, 0.05], [0.90, 0.95]], [[0.28, 0.66], [0.72, 0.66]]],
  'B': [[[0.14, 0.05], [0.14, 0.95]], [[0.28, 0.05], [0.76, 0.05], [0.88, 0.2], [0.88, 0.38], [0.74, 0.48], [0.28, 0.48]], [[0.28, 0.54], [0.8, 0.54], [0.92, 0.68], [0.92, 0.82], [0.78, 0.95], [0.28, 0.95]]],
  'C': [[[0.88, 0.22], [0.74, 0.05], [0.24, 0.05], [0.1, 0.22], [0.1, 0.78], [0.24, 0.95], [0.74, 0.95], [0.88, 0.78]]],
  'D': [[[0.14, 0.05], [0.14, 0.95]], [[0.28, 0.05], [0.70, 0.05], [0.88, 0.24], [0.88, 0.76], [0.70, 0.95], [0.28, 0.95]]],
  'E': [[[0.16, 0.05], [0.16, 0.95]], [[0.3, 0.05], [0.88, 0.05]], [[0.3, 0.5], [0.78, 0.5]], [[0.3, 0.95], [0.88, 0.95]]],
  'F': [[[0.16, 0.05], [0.16, 0.95]], [[0.30, 0.05], [0.88, 0.05]], [[0.30, 0.50], [0.76, 0.50]]],
  'G': [[[0.88, 0.20], [0.74, 0.05], [0.24, 0.05], [0.10, 0.22], [0.10, 0.78], [0.24, 0.95], [0.76, 0.95], [0.88, 0.80], [0.88, 0.52], [0.54, 0.52]]],
  'H': [[[0.14, 0.05], [0.14, 0.95]], [[0.86, 0.05], [0.86, 0.95]], [[0.26, 0.5], [0.74, 0.5]]],
  'I': [[[0.5, 0.05], [0.5, 0.95]], [[0.26, 0.05], [0.74, 0.05]], [[0.26, 0.95], [0.74, 0.95]]],
  'K': [[[0.14, 0.05], [0.14, 0.95]], [[0.88, 0.05], [0.28, 0.52]], [[0.44, 0.44], [0.90, 0.95]]],
  'L': [[[0.18, 0.05], [0.18, 0.95], [0.88, 0.95]]],
  'N': [[[0.14, 0.95], [0.14, 0.05]], [[0.24, 0.05], [0.76, 0.95]], [[0.86, 0.95], [0.86, 0.05]]],
  'O': [[[0.24, 0.05], [0.76, 0.05], [0.9, 0.22], [0.9, 0.78], [0.76, 0.95], [0.24, 0.95]], [[0.1, 0.78], [0.1, 0.22]]],
  'P': [[[0.14, 0.95], [0.14, 0.05]], [[0.28, 0.05], [0.78, 0.05], [0.9, 0.2], [0.9, 0.42], [0.78, 0.55], [0.28, 0.55]]],
  'R': [[[0.14, 0.95], [0.14, 0.05]], [[0.28, 0.05], [0.78, 0.05], [0.9, 0.2], [0.9, 0.4], [0.76, 0.53], [0.28, 0.53]], [[0.56, 0.58], [0.9, 0.95]]],
  'S': [[[0.88, 0.18], [0.74, 0.05], [0.24, 0.05], [0.12, 0.18], [0.12, 0.36], [0.24, 0.48], [0.76, 0.52], [0.88, 0.64], [0.88, 0.82], [0.74, 0.95], [0.24, 0.95], [0.10, 0.82]]],
  'T': [[[0.08, 0.05], [0.92, 0.05]], [[0.50, 0.16], [0.50, 0.95]]],
  'V': [[[0.1, 0.05], [0.5, 0.95], [0.9, 0.05]]],
  'W': [[[0.06, 0.05], [0.24, 0.95], [0.50, 0.36], [0.76, 0.95], [0.94, 0.05]]],
  'Y': [[[0.08, 0.05], [0.5, 0.5], [0.92, 0.05]], [[0.5, 0.56], [0.5, 0.95]]],
  '/': [[[0.78, 0.05], [0.22, 0.95]]],
  '-': [[[0.2, 0.5], [0.8, 0.5]]],
  '.': [[[0.44, 0.86], [0.56, 0.86], [0.56, 0.95], [0.44, 0.95]]],
  ' ': [],
};

function drawStencilText(ctx, text, cx, cy, charW, charH, gap, strokeW, color, alpha = 0.9, rot = 0) {
  const chars = text.split('');
  const totalW = chars.length * charW + Math.max(0, chars.length - 1) * gap;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = strokeW;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';

  let x0 = -totalW * 0.5;
  const y0 = -charH * 0.5;
  for (let i = 0; i < chars.length; i++) {
    const strokes = STENCIL_FONT[chars[i]] || [];
    for (let s = 0; s < strokes.length; s++) {
      const pts = strokes[s];
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(x0 + pts[0][0] * charW, y0 + pts[0][1] * charH);
      for (let k = 1; k < pts.length; k++) {
        ctx.lineTo(x0 + pts[k][0] * charW, y0 + pts[k][1] * charH);
      }
      ctx.stroke();
    }
    x0 += charW + gap;
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 1) getGraffitiWallTexture(THREE) — 2048x1024 Crisp Architectural Concrete + Clean Street Mural
// ---------------------------------------------------------------------------
// Palette: Pristine fair-faced concrete (#CFCBC3..#C0BCB3) + Matte Charcoal Ink (#1A1E27)
//          + Crisp Off-White (#F4F2EC) + Signal Vermilion Orange (#E84A27).
// Zero spray haze, zero drips, zero torn paper clutter, zero muddy grime!
// UV notes (Three.js flipY=true):
//   u = 0..1 -> cx = 0..2048 (covers -78 deg .. +78 deg cleanly with zero duplicate wrap inside camera!)
//   v = 0..1 -> cy = 1024..0 (y = 0..3.68m; prime visible band y = 0.25..2.35m -> cy = 370..954)
export function getGraffitiWallTexture(THREE) {
  if (_wallTex) return _wallTex;

  const W = 2048;
  const H = 1024;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const rng = makeRng(0x57A6E202);

  // ---- Pass 1: Pristine Fair-Faced Architectural Concrete Panels (清水混凝土) ----
  const baseGrad = ctx.createLinearGradient(0, 0, 0, H);
  baseGrad.addColorStop(0.0, '#C9C5BC');
  baseGrad.addColorStop(0.32, '#D3CFC7');
  baseGrad.addColorStop(0.76, '#CBC7BE');
  baseGrad.addColorStop(1.0, '#BDB9B0');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle modular concrete panel tonal cadence (crisp subtle architectural panel-to-panel value shifts, zero muddy blotches)
  const panelCols = 8;
  const panelW = W / panelCols; // 256px
  const rowBounds = [0, 236, 484, 732, 956, H];
  for (let r = 0; r < rowBounds.length - 1; r++) {
    const ry = rowBounds[r];
    const rh = rowBounds[r + 1] - ry;
    for (let c = 0; c < panelCols; c++) {
      const shift = (((r * 5 + c * 3) % 4) - 1.5) * 0.012;
      ctx.fillStyle = shift > 0
        ? `rgba(255,252,246,${shift.toFixed(3)})`
        : `rgba(24,28,36,${(-shift).toFixed(3)})`;
      ctx.fillRect(c * panelW, ry, panelW, rh);
    }
  }

  // Ultra-fine satin cast-concrete mineral micro-grain (tactile, never dirty!)
  for (let i = 0; i < 3200; i++) {
    const gx = rng() * W;
    const gy = rng() * H;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,253,248,0.06)' : 'rgba(28,32,40,0.05)';
    ctx.fillRect(gx, gy, 1.2, 1.2);
  }

  // Crisp precision formwork horizontal & vertical joints
  for (let i = 1; i < rowBounds.length - 1; i++) {
    const sy = rowBounds[i];
    ctx.fillStyle = 'rgba(26,30,38,0.28)';
    ctx.fillRect(0, sy, W, 2.2);
    ctx.fillStyle = 'rgba(252,250,245,0.42)';
    ctx.fillRect(0, sy + 2.2, W, 1.4);
  }
  for (let cx = 0; cx < W; cx += panelW) {
    ctx.fillStyle = 'rgba(26,30,38,0.22)';
    ctx.fillRect(cx, 0, 2, H);
    ctx.fillStyle = 'rgba(252,250,245,0.34)';
    ctx.fillRect(cx + 2, 0, 1.2, H);
  }

  // Clean recessed architectural tie-rod cones (precision Tadao-Ando concrete detail — ZERO rust/water drips!)
  const tieYs = [118, 360, 608, 844];
  for (const ty of tieYs) {
    for (let c = 0; c < panelCols; c++) {
      for (const off of [64, 192]) {
        const tx = c * panelW + off;
        ctx.beginPath();
        ctx.arc(tx, ty, 5.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(30,34,42,0.34)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(tx - 0.8, ty + 0.8, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(248,246,240,0.38)';
        ctx.fill();
      }
    }
  }

  // ---- Pass 2: Clean Lower Architectural Street Datum Band (y ≈ 0.42..0.72m -> cy = 824..910) ----
  // Crisp matte charcoal architectural rule + razor-thin signal vermilion speed stripe anchoring the entire wall!
  ctx.fillStyle = '#1B1F28';
  ctx.fillRect(0, 882, W, 20);
  ctx.fillStyle = '#E84A27';
  ctx.fillRect(0, 875, W, 5);
  ctx.fillStyle = 'rgba(26,30,38,0.30)';
  ctx.fillRect(0, 868, W, 2);

  // Subtle clean dark architectural diagonal corner hash bars along far outer wing wraps (seamless 360°!)
  for (const baseX of [16, W - 134]) {
    ctx.save();
    ctx.fillStyle = 'rgba(26,30,38,0.78)';
    for (let k = 0; k < 5; k++) {
      const x = baseX + k * 24;
      ctx.beginPath();
      ctx.moveTo(x, 822);
      ctx.lineTo(x + 12, 822);
      ctx.lineTo(x + 2, 858);
      ctx.lineTo(x - 10, 858);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // ---- Pass 3: Clean Center Hero Framing Architecture (u = 0.40..0.60 -> cx = 820..1228) ----
  // Keep directly behind the dancer clean, calm concrete with crisp hairline architectural crop brackets so silhouette POPS!
  drawCornerBracket(ctx, 836, 408, 28,  1,  1, 3.2, '#1A1E27', 0.58);
  drawCornerBracket(ctx, 1212, 408, 28, -1,  1, 3.2, '#1A1E27', 0.58);
  drawCornerBracket(ctx, 836, 838, 28,  1, -1, 3.2, '#E84A27', 0.78);
  drawCornerBracket(ctx, 1212, 838, 28, -1, -1, 3.2, '#E84A27', 0.78);
  drawCrosshair(ctx, 1024, 408, 9, 2.2, '#1A1E27', 0.42);

  // Clean subtle vertical center guide ticks & minimalist stencil footer directly inside lower hero datum
  drawStencilText(ctx, 'STAGE 02 // CYPHER', 1024, 838, 12, 16, 4, 2.6, '#1A1E27', 0.68, 0);

  // ---- Pass 4: Left-Wing Crisp Architectural Street Graphic Piece ("BREAK", u = 0.16..0.39) ----
  // Crisp architectural dark framing rule above & below the graphic piece
  ctx.fillStyle = '#1A1E27';
  ctx.fillRect(292, 448, 488, 4);
  ctx.fillStyle = '#E84A27';
  ctx.fillRect(292, 448, 106, 4);
  ctx.fillStyle = '#1A1E27';
  ctx.fillRect(292, 740, 488, 4);
  ctx.fillStyle = '#E84A27';
  ctx.fillRect(674, 740, 106, 4);

  // Crisp solid vector block piece: matte charcoal ink + crisp vermilion isometric block extrusion!
  drawCleanBlockPiece(ctx, 'BREAK', {
    cx: 538,
    cy: 592,
    letterW: 98,
    letterH: 174,
    overlap: 0.08,
    slant: -0.10,
    tilt: 0,
    extrudeX: 10,
    extrudeY: 12,
    extrudeSteps: 12,
    fillCol: '#191D26',
    extrudeCol: '#E84A27',
    outlineCol: '#191D26',
    outlineW: 4,
    innerSliceCol: '#F4F2EC',
    keylineCol: null,
  });

  // Left-wing supporting crisp street metadata & graphic turntable emblem (tucked cleanly inside 16:9 frame!)
  drawStencilText(ctx, 'B-BOY // BLK-04', 426, 788, 14, 21, 5, 3.3, '#191D26', 0.88, 0);
  drawChevronTrack(ctx, 608, 788, 4, 15, 16, 3.5, '#E84A27', 0.92, 1);
  drawBarcodeBlock(ctx, 684, 774, 92, 28, '#191D26', 0.82);
  drawVinylEmblem(ctx, 232, 604, 44, '#191D26', '#E84A27', 0.90);
  drawStencilText(ctx, '01', 232, 694, 15, 21, 5, 3.3, '#191D26', 0.80, 0);

  // ---- Pass 5: Right-Wing Crisp Architectural Street Graphic Piece ("FLOW", u = 0.61..0.84) ----
  ctx.fillStyle = '#1A1E27';
  ctx.fillRect(1268, 448, 488, 4);
  ctx.fillStyle = '#E84A27';
  ctx.fillRect(1650, 448, 106, 4);
  ctx.fillStyle = '#1A1E27';
  ctx.fillRect(1268, 740, 488, 4);
  ctx.fillStyle = '#E84A27';
  ctx.fillRect(1268, 740, 106, 4);

  // Crisp off-white solid vector block piece + razor-sharp charcoal outline & stepped extrusion + vermilion slice!
  drawCleanBlockPiece(ctx, 'FLOW', {
    cx: 1510,
    cy: 592,
    letterW: 112,
    letterH: 174,
    overlap: 0.06,
    slant: -0.10,
    tilt: 0,
    extrudeX: 11,
    extrudeY: 13,
    extrudeSteps: 13,
    fillCol: '#F4F2EC',
    extrudeCol: '#191D26',
    outlineCol: '#191D26',
    outlineW: 8,
    innerSliceCol: '#E84A27',
    keylineCol: null,
  });

  // Right-wing supporting crisp street metadata + minimalist iconic 3-point vector crown (inside 16:9 frame!)
  drawMinimalCrown(ctx, 1812, 594, 0.70, 0.08, '#E84A27', '#191D26', 0.94);
  drawStencilText(ctx, '02', 1812, 692, 15, 21, 5, 3.3, '#191D26', 0.80, 0);
  drawBarcodeBlock(ctx, 1272, 774, 92, 28, '#191D26', 0.82);
  drawChevronTrack(ctx, 1442, 788, 4, 15, 16, 3.5, '#E84A27', 0.92, -1);
  drawStencilText(ctx, 'STREET // LIVE', 1618, 788, 14, 21, 5, 3.3, '#191D26', 0.88, 0);

  // ---- Pass 6: Upper Architectural Super-Graphic Frieze Band (y ≈ 2.6..3.2m -> cy = 140..300) ----
  // Cleanly frames wide & low-angle standing shots without any visual noise!
  ctx.fillStyle = 'rgba(25,29,38,0.88)';
  ctx.fillRect(460, 224, 1128, 3);
  ctx.fillRect(460, 314, 1128, 3);
  ctx.fillStyle = '#E84A27';
  ctx.fillRect(460, 224, 34, 12);
  ctx.fillRect(1554, 305, 34, 12);

  drawStencilText(ctx, 'STREET CYPHER // SESSION 02', 1024, 270, 22, 34, 9, 4.8, '#191D26', 0.88, 0);
  drawChevronTrack(ctx, 514, 270, 3, 16, 17, 3.5, '#E84A27', 0.90, 1);
  drawChevronTrack(ctx, 1534, 270, 3, 16, 17, 3.5, '#E84A27', 0.90, -1);

  // Clean subtle top architectural soffit drop shadow (very crisp, restrained)
  const topShadow = ctx.createLinearGradient(0, 0, 0, 52);
  topShadow.addColorStop(0, 'rgba(20,24,32,0.34)');
  topShadow.addColorStop(1, 'rgba(20,24,32,0)');
  ctx.fillStyle = topShadow;
  ctx.fillRect(0, 0, W, 52);

  _wallTex = finalizeTexture(THREE, canvas, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping);
  return _wallTex;
}

// ---------------------------------------------------------------------------
// 2) getCypherFloorTexture(THREE) — 2048x2048 Honed Slate Concrete + Razor-Sharp Street Court Lines
// ---------------------------------------------------------------------------
// Mapped across 6.4m x 6.4m in photo-scenes.js (320 px/m!) for ultra-crisp painted street lines.
// Edge color #41454F matches outerConcrete linear (0.0528, 0.0600, 0.0782) seamlessly!
export function getCypherFloorTexture(THREE) {
  if (_cypherFloorTex) return _cypherFloorTex;

  const S = 2048;
  const C = S * 0.5; // 1024
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const rng = makeRng(0xC7FE2026);

  // ---- Pass 1: Clean Honed Architectural Slate Concrete Base ----
  ctx.fillStyle = '#41454F';
  ctx.fillRect(0, 0, S, S);

  // Clean smooth radial daylight lift inside the court fading invisibly back to #41454F by r = 880px
  const radBg = ctx.createRadialGradient(C, C, 40, C, C, 890);
  radBg.addColorStop(0.0, '#4B505C');
  radBg.addColorStop(0.54, '#454A55');
  radBg.addColorStop(0.86, '#424650');
  radBg.addColorStop(1.0, '#41454F');
  ctx.fillStyle = radBg;
  ctx.fillRect(0, 0, S, S);

  // Ultra-fine satin honed-concrete mineral micro-grain (tactile, zero smudges or blotches!)
  for (let i = 0; i < 6000; i++) {
    const x = rng() * S;
    const y = rng() * S;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(220,226,238,0.035)' : 'rgba(18,20,28,0.055)';
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  // ---- Pass 2: Crisp Architectural Concrete Plaza Expansion Joint Grid (1.0m = 320px slabs) ----
  // Fades cleanly to zero near the UV margin so there is never a hard seam against outerConcrete.
  const drawCleanJoint = (x1, y1, x2, y2) => {
    const gDark = ctx.createLinearGradient(x1, y1, x2, y2);
    gDark.addColorStop(0.0, 'rgba(26,29,36,0)');
    gDark.addColorStop(0.14, 'rgba(26,29,36,0.46)');
    gDark.addColorStop(0.86, 'rgba(26,29,36,0.46)');
    gDark.addColorStop(1.0, 'rgba(26,29,36,0)');
    ctx.strokeStyle = gDark;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const dx = y1 === y2 ? 0 : 2.5;
    const dy = y1 === y2 ? 2.5 : 0;
    const gLit = ctx.createLinearGradient(x1 + dx, y1 + dy, x2 + dx, y2 + dy);
    gLit.addColorStop(0.0, 'rgba(165,174,192,0)');
    gLit.addColorStop(0.14, 'rgba(165,174,192,0.14)');
    gLit.addColorStop(0.86, 'rgba(165,174,192,0.14)');
    gLit.addColorStop(1.0, 'rgba(165,174,192,0)');
    ctx.strokeStyle = gLit;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x1 + dx, y1 + dy);
    ctx.lineTo(x2 + dx, y2 + dy);
    ctx.stroke();
  };
  for (const off of [-640, -320, 0, 320, 640]) {
    drawCleanJoint(140, C + off, S - 140, C + off);
    drawCleanJoint(C + off, 140, C + off, S - 140);
  }

  // ---- Pass 3: Razor-Sharp Painted Street Cypher Court Lines (Zero Spray Blur, Zero Speckles!) ----
  ctx.save();
  ctx.translate(C, C);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';

  // Tightened court ring radius (448px = 1.40m) so the complete circle + front CYPHER stencil frame cleanly inside 16:9!
  ctx.strokeStyle = 'rgba(26, 29, 36, 0.42)';
  ctx.lineWidth = 64;
  ctx.beginPath();
  ctx.arc(0, 0, 448, 0, Math.PI * 2);
  ctx.stroke();

  // Primary crisp off-white painted street-court circle (r = 448px = 1.40m) broken cleanly at 4 cardinal gates
  const gateHalf = 0.175;
  ctx.strokeStyle = '#F2F0EA';
  ctx.lineWidth = 10.5;
  for (let i = 0; i < 4; i++) {
    const a0 = i * Math.PI * 0.5 + gateHalf;
    const a1 = (i + 1) * Math.PI * 0.5 - gateHalf;
    ctx.beginPath();
    ctx.arc(0, 0, 448, a0, a1);
    ctx.stroke();
  }

  // Crisp hairline outer technical perimeter ring (r = 478px = 1.49m)
  ctx.strokeStyle = 'rgba(242, 240, 234, 0.36)';
  ctx.lineWidth = 3.0;
  for (let i = 0; i < 4; i++) {
    const a0 = i * Math.PI * 0.5 + 0.24;
    const a1 = (i + 1) * Math.PI * 0.5 - 0.24;
    ctx.beginPath();
    ctx.arc(0, 0, 478, a0, a1);
    ctx.stroke();
  }

  // Crisp signal vermilion inner street accent arcs (r = 416px = 1.30m)
  ctx.strokeStyle = '#E84A27';
  ctx.lineWidth = 6.2;
  for (let i = 0; i < 4; i++) {
    const a0 = i * Math.PI * 0.5 + 0.22;
    const a1 = (i + 1) * Math.PI * 0.5 - 0.22;
    ctx.beginPath();
    ctx.arc(0, 0, 416, a0, a1);
    ctx.stroke();
  }

  // Crisp inner architectural octagonal street court polygon (r = 384px = 1.20m) with crisp square vertex nodes
  const octR = 384;
  ctx.strokeStyle = 'rgba(242, 240, 234, 0.44)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) {
    const a = i * (Math.PI / 4) + Math.PI / 8;
    const px = Math.cos(a) * octR;
    const py = Math.sin(a) * octR;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = i * (Math.PI / 4) + Math.PI / 8;
    const px = Math.cos(a) * octR;
    const py = Math.sin(a) * octR;
    ctx.fillStyle = (i % 2 === 0) ? '#E84A27' : '#F2F0EA';
    ctx.fillRect(px - 5, py - 5, 10, 10);
  }

  // 4 Neat Diagonal Corner Street-Court Hash Tabs (45°, 135°, 225°, 315°, cleanly bounded!)
  const diagAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  for (let q = 0; q < 4; q++) {
    ctx.save();
    ctx.rotate(diagAngles[q]);
    for (let k = -2; k <= 2; k++) {
      const yOff = k * 23;
      ctx.fillStyle = (k === 0) ? '#E84A27' : '#F2F0EA';
      ctx.beginPath();
      ctx.moveTo(460, yOff - 5);
      ctx.lineTo(496, yOff + 6);
      ctx.lineTo(496, yOff + 15);
      ctx.lineTo(460, yOff + 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Crisp fine radial degree ticks along the track (r = 426..438)
  for (let i = 0; i < 64; i++) {
    const a = (i * Math.PI * 2) / 64;
    const nearGate = Math.abs(((a + Math.PI * 0.25) % (Math.PI * 0.5)) - Math.PI * 0.25) < 0.20;
    if (nearGate) continue;
    const major = (i % 4 === 0);
    ctx.strokeStyle = major ? 'rgba(242,240,234,0.46)' : 'rgba(242,240,234,0.20)';
    ctx.lineWidth = major ? 3.0 : 1.8;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 426, Math.sin(a) * 426);
    ctx.lineTo(Math.cos(a) * (major ? 440 : 434), Math.sin(a) * (major ? 440 : 434));
    ctx.stroke();
  }

  // Ultra-clean restrained center court reference ring & hairline compass (keeps center crystal-clear for dancer & shadow!)
  ctx.strokeStyle = 'rgba(242, 240, 234, 0.16)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 206, 0, Math.PI * 2);
  ctx.stroke();

  // 4 subtle inner cardinal court axis ticks
  ctx.strokeStyle = 'rgba(232, 74, 39, 0.42)';
  ctx.lineWidth = 3.5;
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI * 0.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 188, Math.sin(a) * 188);
    ctx.lineTo(Math.cos(a) * 224, Math.sin(a) * 224);
    ctx.stroke();
  }

  // Subtle center crosshair (+)
  ctx.strokeStyle = 'rgba(242, 240, 234, 0.18)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-26, 0); ctx.lineTo(26, 0);
  ctx.moveTo(0, -26); ctx.lineTo(0, 26);
  ctx.stroke();
  ctx.restore();

  // ---- Pass 4: Crisp Stencil Street Court Gate Typography (01, 02, CYPHER, STREET // 02) ----
  drawStencilText(ctx, 'CYPHER', C, C + 448, 22, 32, 8, 5.0, '#F2F0EA', 0.94, 0);
  drawStencilText(ctx, 'STREET // 02', C, C - 448, 17, 24, 6, 4.2, '#F2F0EA', 0.88, Math.PI);
  drawStencilText(ctx, '01', C - 448, C, 26, 36, 8, 5.4, '#E84A27', 0.96, -Math.PI * 0.5);
  drawStencilText(ctx, '02', C + 448, C, 26, 36, 8, 5.4, '#F2F0EA', 0.94, Math.PI * 0.5);

  // Crisp vermilion framing accent bars flanking front CYPHER label
  ctx.fillStyle = '#E84A27';
  ctx.fillRect(C - 164, C + 445, 32, 6);
  ctx.fillRect(C + 132, C + 445, 32, 6);

  _cypherFloorTex = finalizeTexture(THREE, canvas, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  return _cypherFloorTex;
}

// ---------------------------------------------------------------------------
// 3) getBattleDeckTexture(THREE) — 1024x1024 Pro Arena Marley Battle Deck
// ---------------------------------------------------------------------------
export function getBattleDeckTexture(THREE) {
  if (_battleDeckTex) return _battleDeckTex;

  const S = 1024;
  const C = S * 0.5;
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const rng = makeRng(0xBA771E03);

  // Base matte dark-charcoal dance-floor marley (#1C2028)
  ctx.fillStyle = '#1C2028';
  ctx.fillRect(0, 0, S, S);

  const deckGrad = ctx.createRadialGradient(C, C, 24, C, C, S * 0.5);
  deckGrad.addColorStop(0.0, '#242934');
  deckGrad.addColorStop(0.55, '#1D212A');
  deckGrad.addColorStop(0.86, '#181C24');
  deckGrad.addColorStop(1.0, '#12151C');
  ctx.fillStyle = deckGrad;
  ctx.fillRect(0, 0, S, S);

  // Subtle pro dance-floor marley roll panel seams & faint strip sheen alternation
  const panelW = 128;
  for (let i = 0; i < S / panelW; i++) {
    const px = i * panelW;
    if (i & 1) {
      ctx.fillStyle = 'rgba(255,255,255,0.015)';
      ctx.fillRect(px, 0, panelW, S);
    }
    ctx.fillStyle = 'rgba(8,10,14,0.45)';
    ctx.fillRect(px, 0, 2, S);
    ctx.fillStyle = 'rgba(180,196,224,0.05)';
    ctx.fillRect(px + 2, 0, 1, S);
  }

  // Fine matte marley micro-grip grain stipple
  for (let i = 0; i < 4500; i++) {
    const x = rng() * S;
    const y = rng() * S;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(210,224,248,0.038)' : 'rgba(8,10,14,0.09)';
    ctx.fillRect(x, y, 1.3, 1.3);
  }

  // Circular breaking shoe-scuff sheen rings (authentic arena spin wear!)
  ctx.save();
  for (let i = 0; i < 34; i++) {
    const r = randRange(rng, 72, 345);
    const a0 = rng() * Math.PI * 2;
    const sweep = randRange(rng, 0.25, 1.35);
    ctx.strokeStyle = rng() > 0.4 ? 'rgba(180,198,226,0.075)' : 'rgba(255,196,110,0.045)';
    ctx.lineWidth = randRange(rng, 1.8, 6.2);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(C + randRange(rng, -10, 10), C + randRange(rng, -10, 10), r, a0, a0 + sweep);
    ctx.stroke();
  }
  ctx.restore();

  // ---- Central Restrained Low-Contrast Breaking Compass Emblem (r = 0.13..0.28) ----
  // Intentionally restrained under the dancer's feet so shoes & contact shadow stay razor-legible!
  ctx.save();
  ctx.translate(C, C);

  // Subtle low-contrast compass ring
  ctx.strokeStyle = 'rgba(86, 152, 184, 0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 198, 0, Math.PI * 2);
  ctx.stroke();

  // Segmented inner breaking emblem ring (r = 126)
  for (let i = 0; i < 4; i++) {
    const a0 = i * Math.PI * 0.5 + 0.16;
    const a1 = (i + 1) * Math.PI * 0.5 - 0.16;
    ctx.strokeStyle = (i & 1) ? 'rgba(0, 216, 255, 0.24)' : 'rgba(255, 168, 24, 0.24)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 126, a0, a1);
    ctx.stroke();
  }

  // Subtle degree tick graduations around r = 212
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI * 2) / 48;
    const major = (i % 6) === 0;
    const r0 = 204;
    const r1 = major ? 222 : 213;
    ctx.strokeStyle = major ? 'rgba(255, 168, 24, 0.34)' : 'rgba(148, 178, 206, 0.18)';
    ctx.lineWidth = major ? 2.8 : 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();
  }

  // 4 cardinal subtle directional arena battle pointers
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI * 0.5;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = (i === 1 || i === 2) ? 'rgba(255, 168, 24, 0.36)' : 'rgba(0, 216, 255, 0.36)';
    ctx.beginPath();
    ctx.moveTo(246, 0);
    ctx.lineTo(226, -11);
    ctx.lineTo(232, 0);
    ctx.lineTo(226, 11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Subtle geometric center crown watermark (very restrained contrast right under feet!)
  ctx.strokeStyle = 'rgba(180, 198, 220, 0.14)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-42, 22);
  ctx.lineTo(-50, -18);
  ctx.lineTo(-18, 2);
  ctx.lineTo(0, -32);
  ctx.lineTo(18, 2);
  ctx.lineTo(50, -18);
  ctx.lineTo(42, 22);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // ---- Crisp Geometric Octagonal + Circular Perimeter Frame (r = 416..492) ----
  ctx.save();
  ctx.translate(C, C);

  // Recessed dark track band near perimeter edge
  ctx.strokeStyle = '#101319';
  ctx.lineWidth = 54;
  ctx.beginPath();
  ctx.arc(0, 0, 466, 0, Math.PI * 2);
  ctx.stroke();

  // Split-tone glowing perimeter battle rings:
  // Warm amber-gold (#FFA818) front half (0..PI) vs electric cyan (#00D8FF) back half (PI..2*PI),
  // cleanly aligned with the 4 diagonal chevron bands so zero color clashes occur!
  const drawSplitRing = (r, lw, gapRad = 0.08, alpha = 0.95) => {
    // Amber half (front 180°: 0..PI)
    ctx.strokeStyle = hexAlpha('#FFA818', alpha);
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(0, 0, r, gapRad, Math.PI - gapRad);
    ctx.stroke();
    // Cyan half (back 180°: PI..2*PI)
    ctx.strokeStyle = hexAlpha('#00D8FF', alpha);
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI + gapRad, Math.PI * 2 - gapRad);
    ctx.stroke();
  };
  drawSplitRing(482, 11, 0.055, 0.96);
  drawSplitRing(442, 5.5, 0.095, 0.86);
  drawSplitRing(428, 2.2, 0.13, 0.45);

  // Crisp inner geometric octagonal arena frame (r = 414)
  const octR = 414;
  for (let i = 0; i < 8; i++) {
    const a0 = i * (Math.PI / 4) + Math.PI / 8;
    const a1 = (i + 1) * (Math.PI / 4) + Math.PI / 8;
    const midA = (a0 + a1) * 0.5;
    const isAmber = Math.sin(midA) >= 0;
    ctx.strokeStyle = isAmber ? 'rgba(255, 168, 24, 0.80)' : 'rgba(0, 216, 255, 0.80)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a0) * octR, Math.sin(a0) * octR);
    ctx.lineTo(Math.cos(a1) * octR, Math.sin(a1) * octR);
    ctx.stroke();

    // Corner industrial bracket joint dots
    ctx.fillStyle = '#E8EEF8';
    ctx.beginPath();
    ctx.arc(Math.cos(a0) * octR, Math.sin(a0) * octR, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stenciled diagonal corner chevron stripes at the 4 diagonal sectors (45°, 135°, 225°, 315°)
  const diagAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  for (let q = 0; q < 4; q++) {
    const da = diagAngles[q];
    const col = (q === 0 || q === 1) ? '#FFA818' : '#00D8FF';
    ctx.save();
    ctx.rotate(da);
    ctx.fillStyle = hexAlpha(col, 0.94);
    for (let k = -3; k <= 3; k++) {
      const yOff = k * 21;
      ctx.beginPath();
      ctx.moveTo(448, yOff - 6);
      ctx.lineTo(474, yOff + 5);
      ctx.lineTo(474, yOff + 15);
      ctx.lineTo(448, yOff + 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Crisp perimeter degree ticks along the dark track (r = 452..472)
  for (let i = 0; i < 64; i++) {
    const a = (i * Math.PI * 2) / 64;
    // Skip chevron sectors
    const modQ = Math.abs(((a + Math.PI * 0.25) % (Math.PI * 0.5)) - Math.PI * 0.25);
    if (modQ > 0.14) continue;
    ctx.strokeStyle = 'rgba(232, 240, 252, 0.32)';
    ctx.lineWidth = (i % 4 === 0) ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 452, Math.sin(a) * 452);
    ctx.lineTo(Math.cos(a) * 470, Math.sin(a) * 470);
    ctx.stroke();
  }

  ctx.restore();

  // ---- Crisp Stencil Sector Tags (01, 02, CYPHER, // LIVE) ----
  drawStencilText(ctx, 'CYPHER', C, C + 356, 20, 28, 8, 4.4, '#FFA818', 0.90, 0);
  drawStencilText(ctx, '// LIVE', C, C - 356, 18, 26, 7, 4.0, '#00D8FF', 0.90, Math.PI);
  drawStencilText(ctx, '01', C - 348, C, 24, 34, 8, 5.0, '#FFA818', 0.92, -Math.PI * 0.5);
  drawStencilText(ctx, '02', C + 348, C, 24, 34, 8, 5.0, '#00D8FF', 0.92, Math.PI * 0.5);

  // Subtle decorative dual micro-bars beside sector tags
  ctx.fillStyle = 'rgba(255,168,24,0.62)';
  ctx.fillRect(C - 138, C + 353, 36, 5);
  ctx.fillRect(C + 102, C + 353, 36, 5);
  ctx.fillStyle = 'rgba(0,216,255,0.62)';
  ctx.fillRect(C - 144, C - 359, 36, 5);
  ctx.fillRect(C + 108, C - 359, 36, 5);

  _battleDeckTex = finalizeTexture(THREE, canvas, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  return _battleDeckTex;
}

// ---------------------------------------------------------------------------
// 4) getNeonFloorTexture(THREE) — 2048x2048 Sleek Obsidian Basalt Night Street-Block Deck
// ---------------------------------------------------------------------------
// Restrained high-craft palette: Matte Obsidian Slate (#171B24) + Pure White (#EEF4FA)
// + Crisp Ice-Cyan (#26E6FF) + Surgical Street Coral-Red (#FF3B5C).
// ZERO hazard stripes, ZERO spray clouds, ZERO halftone dots, ZERO confetti, ZERO clip-art!
export function getNeonFloorTexture(THREE) {
  if (_neonFloorTex) return _neonFloorTex;

  const S = 2048;
  const C = S * 0.5; // 1024
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const rng = makeRng(0xAE0A2026);

  // ---- Pass 1: Clean Matte Obsidian-Basalt Architectural Deck ----
  ctx.fillStyle = '#151922';
  ctx.fillRect(0, 0, S, S);

  const bgGrad = ctx.createRadialGradient(C, C, 40, C, C, S * 0.5);
  bgGrad.addColorStop(0.0, '#1D222E');
  bgGrad.addColorStop(0.56, '#171B25');
  bgGrad.addColorStop(0.88, '#131720');
  bgGrad.addColorStop(1.0, '#0F1219');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, S, S);

  // Crisp subtle architectural dark-basalt paving tile seams (256px modular grid — tactile, never noisy!)
  const tile = 256;
  for (let i = 0; i < S / tile; i++) {
    const p = i * tile;
    ctx.fillStyle = 'rgba(6,8,13,0.48)';
    ctx.fillRect(p, 0, 2.5, S);
    ctx.fillRect(0, p, S, 2.5);
    ctx.fillStyle = 'rgba(180,204,236,0.042)';
    ctx.fillRect(p + 2.5, 0, 1.2, S);
    ctx.fillRect(0, p + 2.5, S, 1.2);
  }

  // Ultra-fine matte mineral micro-grain (subtle satin basalt feel)
  for (let i = 0; i < 4200; i++) {
    const x = rng() * S;
    const y = rng() * S;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(190,210,240,0.028)' : 'rgba(6,8,12,0.065)';
    ctx.fillRect(x, y, 1.4, 1.4);
  }

  // ---- Pass 2: Precision Night Street-Block Geometric Framing (r = 740..985) ----
  ctx.save();
  ctx.translate(C, C);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';

  // Recessed outer matte dark bezel track (r = 928, width = 92)
  ctx.strokeStyle = '#0D1017';
  ctx.lineWidth = 92;
  ctx.beginPath();
  ctx.arc(0, 0, 928, 0, Math.PI * 2);
  ctx.stroke();

  // Razor-sharp outer & inner white architectural track keylines
  ctx.strokeStyle = 'rgba(238, 244, 250, 0.72)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 972, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(238, 244, 250, 0.28)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 882, 0, Math.PI * 2);
  ctx.stroke();

  // Clean Tokyo/Shibuya-style Urban Crosswalk / Street-Lane Dash Blocks in the 4 diagonal sectors!
  // Crisp solid white rectangular architectural street dashes (zero dirty yellow hazard stripes!).
  const diagAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  for (let q = 0; q < 4; q++) {
    ctx.save();
    ctx.rotate(diagAngles[q]);
    for (let k = -3; k <= 3; k++) {
      const aOff = k * 0.038;
      ctx.save();
      ctx.rotate(aOff);
      ctx.fillStyle = (k === 0) ? '#26E6FF' : 'rgba(238, 244, 250, 0.90)';
      ctx.fillRect(904, -7.5, 48, 15);
      ctx.restore();
    }
    ctx.restore();
  }

  // Primary precision segmented dual-tone night-street neon ring (r = 852):
  // Pure crisp white (#EEF4FA) front/left arcs vs crisp ice-cyan (#26E6FF) back/right arcs!
  const drawBlockArc = (r, a0, a1, lw, col, alpha = 0.96) => {
    ctx.strokeStyle = hexAlpha(col, alpha);
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.stroke();
  };
  // Four balanced arcs cleanly gapped at the 4 cardinal label gates
  const gap = 0.145;
  drawBlockArc(852, gap, Math.PI * 0.5 - gap, 10, '#EEF4FA', 0.95);
  drawBlockArc(852, Math.PI * 0.5 + gap, Math.PI - gap, 10, '#EEF4FA', 0.95);
  drawBlockArc(852, Math.PI + gap, Math.PI * 1.5 - gap, 10, '#26E6FF', 0.96);
  drawBlockArc(852, Math.PI * 1.5 + gap, Math.PI * 2 - gap, 10, '#26E6FF', 0.96);

  // Surgical restrained street coral-red (#FF3B5C) short accent index segments flanking front/back transitions!
  drawBlockArc(852, -0.055, 0.055, 11, '#FF3B5C', 0.96);
  drawBlockArc(852, Math.PI - 0.055, Math.PI + 0.055, 11, '#FF3B5C', 0.96);

  // Clean chamfered architectural square-block inner court frame (distinct from Scene 1's octagon!)
  // Long crisp straight edges with clean 45-deg clipped corners at r ≈ 765
  const sqHalf = 668;
  const cham = 225;
  const blockPts = [
    [-sqHalf + cham, -sqHalf], [ sqHalf - cham, -sqHalf],
    [ sqHalf, -sqHalf + cham], [ sqHalf,  sqHalf - cham],
    [ sqHalf - cham,  sqHalf], [-sqHalf + cham,  sqHalf],
    [-sqHalf,  sqHalf - cham], [-sqHalf, -sqHalf + cham],
  ];
  for (let i = 0; i < blockPts.length; i++) {
    const p0 = blockPts[i];
    const p1 = blockPts[(i + 1) % blockPts.length];
    const isChamfer = (i % 2 === 1);
    ctx.strokeStyle = isChamfer
      ? (i === 1 || i === 5 ? '#FF3B5C' : '#26E6FF')
      : 'rgba(238, 244, 250, 0.42)';
    ctx.lineWidth = isChamfer ? 7 : 3.6;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.stroke();

    // Precision architectural square anchor node at each corner vertex
    ctx.fillStyle = '#EEF4FA';
    ctx.fillRect(p0[0] - 5.5, p0[1] - 5.5, 11, 11);
  }

  // Fine architectural ruler ticks along the dark outer track in cardinal zones
  for (let i = 0; i < 80; i++) {
    const a = (i * Math.PI * 2) / 80;
    const modQ = Math.abs(((a + Math.PI * 0.25) % (Math.PI * 0.5)) - Math.PI * 0.25);
    if (modQ > 0.14) continue;
    const major = (i % 5 === 0);
    ctx.strokeStyle = major ? 'rgba(38, 230, 255, 0.55)' : 'rgba(238, 244, 250, 0.22)';
    ctx.lineWidth = major ? 3.2 : 1.6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 904, Math.sin(a) * 904);
    ctx.lineTo(Math.cos(a) * (major ? 946 : 930), Math.sin(a) * (major ? 946 : 930));
    ctx.stroke();
  }

  // ---- Pass 3: Ultra-Clean Calm Center Reticle (r < 380) ----
  // Keeps center completely clean & legible for dancer silhouette, shoes, and crisp shadows!
  ctx.strokeStyle = 'rgba(38, 230, 255, 0.22)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, 0, 326, 0, Math.PI * 2);
  ctx.stroke();

  // 4 subtle inner street-block axis bracket ticks
  ctx.strokeStyle = 'rgba(238, 244, 250, 0.24)';
  ctx.lineWidth = 3.2;
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI * 0.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 304, Math.sin(a) * 304);
    ctx.lineTo(Math.cos(a) * 348, Math.sin(a) * 348);
    ctx.stroke();
  }

  // Subtle geometric center alignment reticle (+)
  ctx.strokeStyle = 'rgba(238, 244, 250, 0.16)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-34, 0); ctx.lineTo(34, 0);
  ctx.moveTo(0, -34); ctx.lineTo(0, 34);
  ctx.stroke();

  ctx.restore();

  // ---- Pass 4: Crisp Stencil Street-Block Typography ----
  drawStencilText(ctx, 'BLOCK 03', C, C + 744, 28, 40, 10, 5.8, '#EEF4FA', 0.94, 0);
  drawStencilText(ctx, 'NIGHT // 03', C, C - 744, 24, 34, 9, 5.2, '#26E6FF', 0.92, Math.PI);
  drawStencilText(ctx, 'N-01', C - 742, C, 26, 36, 9, 5.4, '#EEF4FA', 0.90, -Math.PI * 0.5);
  drawStencilText(ctx, 'N-02', C + 742, C, 26, 36, 9, 5.4, '#26E6FF', 0.90, Math.PI * 0.5);

  // Crisp micro accent bars beside front & back stencil labels
  ctx.fillStyle = '#26E6FF';
  ctx.fillRect(C - 230, C + 741, 42, 6);
  ctx.fillRect(C + 188, C + 741, 42, 6);
  ctx.fillStyle = '#FF3B5C';
  ctx.fillRect(C - 260, C - 747, 42, 6);
  ctx.fillRect(C + 218, C - 747, 42, 6);

  _neonFloorTex = finalizeTexture(THREE, canvas, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  return _neonFloorTex;
}
