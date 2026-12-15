// High-craft procedural HTML5 Canvas2D street-art & hip-hop stage textures for Pose Studio V4.
// Zero external image/network/font dependencies; 100% deterministic via seeded PRNG.
//
// Exports:
//   - getGraffitiWallTexture(THREE) : 2048x1024 weathered underpass concrete + wildstyle mural
//   - getCypherFloorTexture(THREE)  : 1024x1024 weathered urban asphalt + hand-sprayed cypher ring
//   - getBattleDeckTexture(THREE)   : 1024x1024 scuffed charcoal marley + arena battle deck graphics
//   - getNeonFloorTexture(THREE)    : 1024x1024 Spider-Verse / Cyberfunk neon pop-art street floor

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

// ---------------------------------------------------------------------------
// Shared Vector & Street-Art Primitives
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
function transformGlyphPolys(glyph, x, y, w, h, slant = -0.14, rot = 0) {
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

// Atomized spray-paint mist burst (radial soft aura + micro-droplet stipple).
function drawSprayCloud(ctx, x, y, rx, ry, colorHex, alpha, droplets, rng) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / Math.max(1, rx));
  const g = ctx.createRadialGradient(0, 0, rx * 0.04, 0, 0, rx);
  g.addColorStop(0, hexAlpha(colorHex, alpha));
  g.addColorStop(0.45, hexAlpha(colorHex, alpha * 0.52));
  g.addColorStop(0.78, hexAlpha(colorHex, alpha * 0.16));
  g.addColorStop(1, hexAlpha(colorHex, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Atomized spray speckles biased toward core with soft falloff.
  ctx.save();
  ctx.fillStyle = colorHex;
  for (let i = 0; i < droplets; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = Math.pow(rng(), 0.72);
    const px = x + Math.cos(ang) * rx * dist;
    const py = y + Math.sin(ang) * ry * dist;
    const rad = randRange(rng, 0.7, 2.3) * (1.15 - dist * 0.55);
    ctx.globalAlpha = alpha * randRange(rng, 0.25, 0.92) * (1 - dist * 0.65);
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Spider-Verse / pop-art radial halftone Ben-Day dot burst.
function drawHalftoneBurst(ctx, cx, cy, radius, spacing, maxDotR, angleRad, colorHex, alpha) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad);
  ctx.fillStyle = colorHex;
  const n = Math.ceil(radius / spacing);
  for (let iy = -n; iy <= n; iy++) {
    for (let ix = -n; ix <= n; ix++) {
      const px = ix * spacing + ((iy & 1) ? spacing * 0.5 : 0);
      const py = iy * spacing;
      const d = Math.hypot(px, py);
      if (d > radius) continue;
      const t = 1 - d / radius;
      const r = maxDotR * Math.pow(t, 0.85);
      if (r < 0.65) continue;
      ctx.globalAlpha = alpha * (0.35 + 0.65 * t);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Gravity paint drip (tapered vertical stem + bulbous teardrop bead + specular dot).
function drawPaintDrip(ctx, x, y, len, width, colorHex, outlineHex = null, alpha = 1) {
  const hw = width * 0.5;
  const tipY = y + len;
  const beadR = width * 0.64;
  ctx.save();
  ctx.globalAlpha = alpha;

  const traceDrip = () => {
    ctx.beginPath();
    ctx.moveTo(x - hw * 1.15, y);
    ctx.quadraticCurveTo(x - hw * 0.72, y + len * 0.45, x - hw * 0.58, tipY - beadR * 0.6);
    ctx.arc(x, tipY, beadR, Math.PI * 1.05, Math.PI * -0.05, true);
    ctx.quadraticCurveTo(x + hw * 0.72, y + len * 0.45, x + hw * 1.15, y);
    ctx.closePath();
  };

  if (outlineHex) {
    traceDrip();
    ctx.lineWidth = Math.max(1.8, width * 0.34);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = outlineHex;
    ctx.stroke();
  }
  traceDrip();
  ctx.fillStyle = colorHex;
  ctx.fill();

  // Tiny glossy specular bead highlight.
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.beginPath();
  ctx.arc(x - beadR * 0.28, tipY + beadR * 0.08, Math.max(0.9, beadR * 0.28), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Crisp 4-point graffiti sparkle / comic glint star.
function drawSparkle(ctx, x, y, rOuter, rInner, colorHex = '#FFFFFF', rot = 0, alpha = 0.95) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = colorHex;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = (i & 1) ? rInner : rOuter;
    const a = (i * Math.PI) / 4;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function hexAlpha(hex, a) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${clamp01(a).toFixed(3)})`;
}

// ---------------------------------------------------------------------------
// Custom Wildstyle Graffiti Vector Glyph Architecture (Normalized [0..1]^2)
// Each glyph is an array of polygons: [outer, ...holes] rendered with 'evenodd'.
// Designed with chunky beveled hip-hop slabs, kicked serifs, and sharp counters.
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

// Multi-pass layered wildstyle piece renderer:
//   1) Forcefield outer spray glow & crisp electric keyline
//   2) Deep stepped 3D block extrusion with dark-indigo shading
//   3) Heavy black outline + interlocking letter fills (multi-stop gradient + horizon cut + halftone + bubbles)
//   4) Glossy white specular dashes + 4-point sparkles + gravity paint drips
function drawWildstylePiece(ctx, word, cfg, rng) {
  const {
    cx, cy, letterW, letterH, overlap = 0.16,
    tilt = -0.07, slant = -0.15,
    extrudeX = 22, extrudeY = 26, extrudeSteps = 22,
    gradStops, forcefieldCol, extrudeTopCol = '#191334', extrudeBotCol = '#090910',
    outlineW = 14, forcefieldW = 26, dripColor,
    scaleYWave = 0.06,
  } = cfg;

  const chars = word.split('');
  const stepX = letterW * (1 - overlap);
  const totalW = stepX * (chars.length - 1) + letterW;

  // Build transformed polygons per letter with dynamic hip-hop bounce & alternating tilt.
  const letterPolys = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const glyph = WILDSTYLE_GLYPHS[ch];
    if (!glyph) continue;
    const frac = chars.length > 1 ? i / (chars.length - 1) - 0.5 : 0;
    const bounceY = Math.sin(i * 1.45 + 0.5) * letterH * scaleYWave + frac * totalW * Math.sin(tilt);
    const localRot = tilt + ((i & 1) ? 0.055 : -0.055);
    const lx = cx - totalW * 0.5 + i * stepX;
    const ly = cy - letterH * 0.5 + bounceY;
    const hScale = 1 + ((i === 0 || i === chars.length - 1) ? 0.08 : 0);
    const polys = transformGlyphPolys(glyph, lx, ly - letterH * (hScale - 1) * 0.5, letterW, letterH * hScale, slant, localRot);
    letterPolys.push({ ch, polys, lx, ly, w: letterW, h: letterH * hScale });
  }

  // Pass 1: Forcefield outer spray glow + bold electric keyline wrapping the whole piece.
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexAlpha(forcefieldCol, 0.24);
  ctx.lineWidth = forcefieldW + 22;
  for (const item of letterPolys) {
    tracePolys(ctx, [item.polys[0]], extrudeX * 0.35, extrudeY * 0.35);
    ctx.stroke();
  }
  ctx.strokeStyle = forcefieldCol;
  ctx.lineWidth = forcefieldW;
  for (const item of letterPolys) {
    tracePolys(ctx, [item.polys[0]], 0, 0);
    ctx.stroke();
  }
  // Thin dark separator inside forcefield so outline reads super crisp.
  ctx.strokeStyle = '#0B0C12';
  ctx.lineWidth = outlineW + 5;
  for (const item of letterPolys) {
    tracePolys(ctx, [item.polys[0]], 0, 0);
    ctx.stroke();
  }
  ctx.restore();

  // Pass 2: Deep 3D block extrusion (back-to-front stepped projection).
  ctx.save();
  for (let s = extrudeSteps; s >= 1; s--) {
    const t = s / extrudeSteps;
    const ox = extrudeX * t;
    const oy = extrudeY * t;
    const isBack = s === extrudeSteps;
    ctx.fillStyle = isBack ? extrudeBotCol : (s > extrudeSteps * 0.55 ? '#100E1E' : extrudeTopCol);
    for (const item of letterPolys) {
      tracePolys(ctx, item.polys, ox, oy);
      ctx.fill('evenodd');
      if (isBack) {
        ctx.strokeStyle = '#07070C';
        ctx.lineWidth = outlineW * 0.75;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
    }
  }
  // Subtle colored 3D extrusion bevel highlights on the stepped edge.
  ctx.strokeStyle = hexAlpha(forcefieldCol, 0.28);
  ctx.lineWidth = 3;
  for (const item of letterPolys) {
    tracePolys(ctx, [item.polys[0]], extrudeX * 0.72, extrudeY * 0.72);
    ctx.stroke();
  }
  ctx.restore();

  // Pass 3: Individual interlocking letter faces with layered fill, horizon-cut, halftone & bubbles.
  for (let idx = 0; idx < letterPolys.length; idx++) {
    const item = letterPolys[idx];
    const { polys, lx, ly, w, h } = item;

    // 3a) Heavy black contour around each letter so overlapping edges separate crisply.
    ctx.save();
    tracePolys(ctx, polys);
    ctx.lineJoin = 'round';
    ctx.lineWidth = outlineW;
    ctx.strokeStyle = '#0D0E14';
    ctx.stroke();

    // 3b) Multi-stop electric gradient fill.
    const g = ctx.createLinearGradient(lx, ly - h * 0.05, lx + w * 0.25, ly + h * 1.05);
    for (let k = 0; k < gradStops.length; k++) {
      g.addColorStop(gradStops[k][0], gradStops[k][1]);
    }
    ctx.fillStyle = g;
    ctx.fill('evenodd');

    // 3c) Clipped interior street-art detailing.
    ctx.clip('evenodd');

    // Diagonal classic wildstyle "horizon shine cut" across upper-mid face.
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(lx - 40, ly + h * 0.42);
    ctx.lineTo(lx + w + 40, ly + h * 0.26);
    ctx.lineTo(lx + w + 40, ly + h * 0.36);
    ctx.lineTo(lx - 40, ly + h * 0.52);
    ctx.closePath();
    ctx.fill();

    // Lower internal shadow band + pop-art halftone dot shading inside the letter.
    const lowShade = ctx.createLinearGradient(lx, ly + h * 0.52, lx, ly + h);
    lowShade.addColorStop(0, 'rgba(13,10,28,0)');
    lowShade.addColorStop(1, 'rgba(13,10,28,0.42)');
    ctx.fillStyle = lowShade;
    ctx.fillRect(lx - 30, ly + h * 0.5, w + 60, h * 0.6);

    drawHalftoneBurst(ctx, lx + w * 0.55, ly + h * 0.92, h * 0.52, 9.5, 3.2, 0.35, '#0D0E14', 0.34);

    // Graffiti bubble spots inside upper letter body.
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    for (let b = 0; b < 4; b++) {
      const bx = lx + randRange(rng, 0.18, 0.82) * w;
      const by = ly + randRange(rng, 0.14, 0.52) * h;
      const br = randRange(rng, 4, 10.5);
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp inner top-left specular bevel highlight.
    tracePolys(ctx, polys, 4.5, 4.5);
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.stroke();

    ctx.restore();

    // 3d) Crisp dark re-stroke on top of inner bevel so black line stays razor sharp.
    ctx.save();
    tracePolys(ctx, polys);
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4.5, outlineW * 0.42);
    ctx.strokeStyle = '#0D0E14';
    ctx.stroke();
    ctx.restore();

    // 3e) Bold glossy white specular glint slashes on top-left shoulders.
    const pts = polys[0];
    if (pts.length >= 2) {
      const p0 = pts[0];
      const p1 = pts[1];
      ctx.save();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(4, outlineW * 0.34);
      ctx.beginPath();
      ctx.moveTo(p0[0] + (p1[0] - p0[0]) * 0.18 + 6, p0[1] + (p1[1] - p0[1]) * 0.18 + 13);
      ctx.lineTo(p0[0] + (p1[0] - p0[0]) * 0.56 + 6, p0[1] + (p1[1] - p0[1]) * 0.56 + 13);
      ctx.stroke();
      ctx.restore();
    }
    if (idx === 0 || idx === letterPolys.length - 1 || idx === Math.floor(letterPolys.length / 2)) {
      drawSparkle(ctx, lx + w * 0.24, ly + h * 0.16, 15, 3.2, '#FFFFFF', 0.12, 0.94);
    }
  }

  // Pass 4: Vertical gravity paint drips hanging from the lower edges of the piece.
  const dripCol = dripColor || gradStops[gradStops.length - 1][1];
  for (let i = 0; i < letterPolys.length; i++) {
    const item = letterPolys[i];
    const count = rng() < 0.65 ? 2 : 1;
    for (let d = 0; d < count; d++) {
      const dx = item.lx + randRange(rng, 0.16, 0.84) * item.w;
      const dy = item.ly + item.h * randRange(rng, 0.88, 0.98);
      const len = randRange(rng, 22, 74);
      const w = randRange(rng, 4.5, 9.5);
      drawPaintDrip(ctx, dx, dy, len, w, d === 0 ? dripCol : forcefieldCol, '#0D0E14', 0.95);
    }
  }
}

// Wildstyle 3D-extruded curved piercing arrow with barb & specular glint.
function drawWildstyleArrow(ctx, x0, y0, cx1, cy1, x1, y1, width, fillCol, outlineCol = '#0D0E14', extrude = 10) {
  const dx = x1 - cx1;
  const dy = y1 - cy1;
  const ang = Math.atan2(dy, dx);
  const headLen = width * 2.55;
  const headW = width * 1.48;

  const traceArrow = (ox, oy) => {
    const nx = -Math.sin(ang);
    const ny = Math.cos(ang);
    const bx = x1 - Math.cos(ang) * headLen;
    const by = y1 - Math.sin(ang) * headLen;

    // Sample curve normal offset for thick tapered ribbon body.
    const steps = 12;
    const leftPts = [];
    const rightPts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const px = mt * mt * x0 + 2 * mt * t * cx1 + t * t * bx;
      const py = mt * mt * y0 + 2 * mt * t * cy1 + t * t * by;
      const tx = 2 * mt * (cx1 - x0) + 2 * t * (bx - cx1);
      const ty = 2 * mt * (cy1 - y0) + 2 * t * (by - cy1);
      const len = Math.hypot(tx, ty) || 1;
      const pnx = -ty / len;
      const pny = tx / len;
      const halfW = width * (0.28 + 0.34 * t);
      leftPts.push([px + pnx * halfW + ox, py + pny * halfW + oy]);
      rightPts.push([px - pnx * halfW + ox, py - pny * halfW + oy]);
    }

    ctx.beginPath();
    ctx.moveTo(leftPts[0][0], leftPts[0][1]);
    for (let i = 1; i < leftPts.length; i++) ctx.lineTo(leftPts[i][0], leftPts[i][1]);
    // Arrowhead outer wing -> tip -> opposite wing
    ctx.lineTo(bx + nx * headW + ox, by + ny * headW + oy);
    ctx.lineTo(x1 + ox, y1 + oy);
    ctx.lineTo(bx - nx * headW + ox, by - ny * headW + oy);
    for (let i = rightPts.length - 1; i >= 0; i--) ctx.lineTo(rightPts[i][0], rightPts[i][1]);
    ctx.closePath();
  };

  ctx.save();
  ctx.lineJoin = 'round';
  // 3D drop extrusion
  for (let s = extrude; s >= 1; s--) {
    traceArrow(s * 0.9, s * 1.05);
    ctx.fillStyle = s === extrude ? '#090A10' : '#191433';
    ctx.fill();
  }
  traceArrow(0, 0);
  ctx.lineWidth = 7;
  ctx.strokeStyle = outlineCol;
  ctx.stroke();
  ctx.fillStyle = fillCol;
  ctx.fill();

  // Inner specular highlight stripe along arrow tip.
  ctx.strokeStyle = 'rgba(255,255,255,0.78)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1 - Math.cos(ang) * headLen * 0.72, y1 - Math.sin(ang) * headLen * 0.72);
  ctx.lineTo(x1 - Math.cos(ang) * headLen * 0.22, y1 - Math.sin(ang) * headLen * 0.22);
  ctx.stroke();
  ctx.restore();
}

// Iconic tilted 3-point golden-amber hip-hop graffiti crown with jewels, 3D shadow & drips.
function drawGraffitiCrown(ctx, cx, cy, scale, rot, fillTop = '#FFE02E', fillBot = '#FF7A18') {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(scale, scale);

  const body = [
    [-76, 40], [-94, -36], [-36, 4], [0, -58], [36, 4], [94, -36], [76, 40],
  ];
  const band = [
    [-78, 46], [78, 46], [72, 66], [-72, 66],
  ];
  const tips = [
    [-98, -56, 11], [0, -80, 13], [98, -56, 11],
  ];

  // 3D extrusion
  for (let s = 12; s >= 1; s--) {
    tracePolys(ctx, [body, band], s * 1.1, s * 1.25);
    ctx.fillStyle = s === 12 ? '#0A0B12' : '#1F1536';
    ctx.fill();
  }

  // Thick black outline
  ctx.lineJoin = 'round';
  ctx.lineWidth = 11;
  ctx.strokeStyle = '#0D0E14';
  tracePolys(ctx, [body, band]);
  ctx.stroke();

  // Golden-amber gradient fill
  const g = ctx.createLinearGradient(0, -64, 0, 68);
  g.addColorStop(0, fillTop);
  g.addColorStop(0.55, '#FFA818');
  g.addColorStop(1, fillBot);
  ctx.fillStyle = g;
  tracePolys(ctx, [body, band]);
  ctx.fill();

  // Floating jewel orbs above the 3 crown points
  for (const [tx, ty, tr] of tips) {
    ctx.beginPath();
    ctx.arc(tx + 7, ty + 8, tr + 2, 0, Math.PI * 2);
    ctx.fillStyle = '#0D0E14';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(tx, ty, tr, 0, Math.PI * 2);
    ctx.fillStyle = fillTop;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#0D0E14';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(tx - tr * 0.28, ty - tr * 0.28, tr * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
  }

  // Specular highlights & center gem diamond
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-64, -10);
  ctx.lineTo(-54, 24);
  ctx.moveTo(-4, -36);
  ctx.lineTo(-14, 16);
  ctx.stroke();

  ctx.fillStyle = '#00D8FF';
  ctx.strokeStyle = '#0D0E14';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.lineTo(12, 26);
  ctx.lineTo(0, 38);
  ctx.lineTo(-12, 26);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  drawPaintDrip(ctx, -56, 65, 34, 7, '#FF7A18', '#0D0E14', 0.94);
  drawPaintDrip(ctx, 48, 65, 46, 8, '#FFA818', '#0D0E14', 0.94);
  ctx.restore();
}

// Retro boombox street-art stencil silhouette with glowing cyan/amber highlights.
function drawBoomboxStencil(ctx, cx, cy, scale, rot) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(scale, scale);

  // Subtle cyan spray shadow behind stencil
  ctx.fillStyle = 'rgba(0, 216, 255, 0.28)';
  ctx.fillRect(-118, -56, 248, 128);

  // Top carry handle
  ctx.strokeStyle = '#11131B';
  ctx.lineWidth = 14;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-76, -56);
  ctx.lineTo(-68, -88);
  ctx.lineTo(68, -88);
  ctx.lineTo(76, -56);
  ctx.stroke();

  // Main boombox chassis
  ctx.fillStyle = '#12151E';
  ctx.strokeStyle = '#ECEAF2';
  ctx.lineWidth = 4;
  ctx.fillRect(-124, -56, 248, 122);
  ctx.strokeRect(-124, -56, 248, 122);

  // Top control strip & glowing equalizer bars
  ctx.fillStyle = '#252B3B';
  ctx.fillRect(-114, -46, 228, 22);
  const eqCols = ['#00D8FF', '#00D8FF', '#E8FF2A', '#FFA818', '#FF2E63', '#FF2E63'];
  for (let i = 0; i < 6; i++) {
    const h = 6 + ((i * 7 + 5) % 13);
    ctx.fillStyle = eqCols[i];
    ctx.fillRect(-34 + i * 11.5, -28 - h, 8, h);
  }

  // Twin recessed circular woofer cones
  for (const sx of [-72, 72]) {
    ctx.beginPath();
    ctx.arc(sx, 18, 38, 0, Math.PI * 2);
    ctx.fillStyle = '#090B10';
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#00D8FF';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(sx, 18, 25, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(sx, 18, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#FF2E63';
    ctx.fill();
  }

  // Center cassette deck window with tape reels
  ctx.fillStyle = '#1B202C';
  ctx.strokeStyle = '#E8FF2A';
  ctx.lineWidth = 3;
  ctx.fillRect(-26, -6, 52, 42);
  ctx.strokeRect(-26, -6, 52, 42);

  for (const rx of [-11, 11]) {
    ctx.beginPath();
    ctx.arc(rx, 15, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#ECEAF2';
    ctx.fill();
  }
  ctx.fillStyle = '#0B0D14';
  ctx.fillRect(-14, 12, 28, 6);

  ctx.restore();
}

// Torn wheatpaste street poster patch with diagonal graphic stripes.
function drawWheatpastePoster(ctx, x, y, w, h, rot, accentHex, rng) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  // Organic torn paper polygon
  ctx.beginPath();
  const pts = [];
  const segs = 10;
  for (let i = 0; i <= segs; i++) pts.push([(i / segs - 0.5) * w, -h * 0.5 + randRange(rng, -5, 5)]);
  for (let i = 1; i <= segs; i++) pts.push([w * 0.5 + randRange(rng, -5, 5), (i / segs - 0.5) * h]);
  for (let i = segs - 1; i >= 0; i--) pts.push([(i / segs - 0.5) * w, h * 0.5 + randRange(rng, -6, 6)]);
  for (let i = segs - 1; i >= 1; i--) pts.push([-w * 0.5 + randRange(rng, -5, 5), (i / segs - 0.5) * h]);
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();

  // Slight glue drop shadow
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = '#D9D3C4';
  ctx.fill();
  ctx.shadowColor = 'transparent';

  ctx.clip();
  // Diagonal bold poster print stripes
  ctx.fillStyle = '#181B24';
  ctx.fillRect(-w * 0.5, -h * 0.5, w, h * 0.34);
  ctx.fillStyle = accentHex;
  for (let s = -w; s < w * 1.4; s += 24) {
    ctx.beginPath();
    ctx.moveTo(s, -h * 0.12);
    ctx.lineTo(s + 11, -h * 0.12);
    ctx.lineTo(s - 16, h * 0.52);
    ctx.lineTo(s - 27, h * 0.52);
    ctx.closePath();
    ctx.fill();
  }
  // Paper aging & paste grime
  const grime = ctx.createLinearGradient(0, -h * 0.5, 0, h * 0.5);
  grime.addColorStop(0, 'rgba(30,28,24,0.12)');
  grime.addColorStop(0.6, 'rgba(30,28,24,0.04)');
  grime.addColorStop(1, 'rgba(20,18,16,0.34)');
  ctx.fillStyle = grime;
  ctx.fillRect(-w * 0.6, -h * 0.6, w * 1.2, h * 1.2);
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
  'C': [[[0.88, 0.22], [0.74, 0.05], [0.24, 0.05], [0.1, 0.22], [0.1, 0.78], [0.24, 0.95], [0.74, 0.95], [0.88, 0.78]]],
  'Y': [[[0.08, 0.05], [0.5, 0.5], [0.92, 0.05]], [[0.5, 0.56], [0.5, 0.95]]],
  'P': [[[0.14, 0.95], [0.14, 0.05]], [[0.28, 0.05], [0.78, 0.05], [0.9, 0.2], [0.9, 0.42], [0.78, 0.55], [0.28, 0.55]]],
  'H': [[[0.14, 0.05], [0.14, 0.95]], [[0.86, 0.05], [0.86, 0.95]], [[0.26, 0.5], [0.74, 0.5]]],
  'E': [[[0.16, 0.05], [0.16, 0.95]], [[0.3, 0.05], [0.88, 0.05]], [[0.3, 0.5], [0.78, 0.5]], [[0.3, 0.95], [0.88, 0.95]]],
  'R': [[[0.14, 0.95], [0.14, 0.05]], [[0.28, 0.05], [0.78, 0.05], [0.9, 0.2], [0.9, 0.4], [0.76, 0.53], [0.28, 0.53]], [[0.56, 0.58], [0.9, 0.95]]],
  'L': [[[0.18, 0.05], [0.18, 0.95], [0.88, 0.95]]],
  'I': [[[0.5, 0.05], [0.5, 0.95]], [[0.26, 0.05], [0.74, 0.05]], [[0.26, 0.95], [0.74, 0.95]]],
  'V': [[[0.1, 0.05], [0.5, 0.95], [0.9, 0.05]]],
  'B': [[[0.14, 0.05], [0.14, 0.95]], [[0.28, 0.05], [0.76, 0.05], [0.88, 0.2], [0.88, 0.38], [0.74, 0.48], [0.28, 0.48]], [[0.28, 0.54], [0.8, 0.54], [0.92, 0.68], [0.92, 0.82], [0.78, 0.95], [0.28, 0.95]]],
  'O': [[[0.24, 0.05], [0.76, 0.05], [0.9, 0.22], [0.9, 0.78], [0.76, 0.95], [0.24, 0.95]], [[0.1, 0.78], [0.1, 0.22]]],
  '/': [[[0.78, 0.05], [0.22, 0.95]]],
  '-': [[[0.2, 0.5], [0.8, 0.5]]],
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
// 1) getGraffitiWallTexture(THREE) — 2048x1024 Urban Concrete + Wildstyle Mural
// ---------------------------------------------------------------------------
// UV notes (Three.js flipY=true):
//   u = 0..1 -> cx = 0..2048  (left wing 0.08..0.40, dead-center hero zone 0.43..0.57, right wing 0.60..0.92)
//   v = 0..1 -> cy = 1024..0  (bottom grime v=0 -> cy=1024; upper frieze v=0.55..0.85 -> cy=154..460)
export function getGraffitiWallTexture(THREE) {
  if (_wallTex) return _wallTex;

  const W = 2048;
  const H = 1024;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const rng = makeRng(0x57A6E001);

  // ---- Pass 1: Weathered Urban Concrete Underpass Wall ----
  const baseGrad = ctx.createLinearGradient(0, 0, 0, H);
  baseGrad.addColorStop(0.0, '#464C58');
  baseGrad.addColorStop(0.28, '#4D535F');
  baseGrad.addColorStop(0.62, '#3E434E');
  baseGrad.addColorStop(0.84, '#2E323B');
  baseGrad.addColorStop(1.0, '#1D2027');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // Soft concrete tonal variation clouds (seamless wrap on X by mirroring near edges).
  for (let i = 0; i < 72; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const r = randRange(rng, 70, 230);
    const bright = rng() > 0.52;
    const col = bright ? 'rgba(138,146,162,0.065)' : 'rgba(18,21,28,0.095)';
    const drawPatch = (px) => {
      const g = ctx.createRadialGradient(px, y, r * 0.1, px, y, r);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    drawPatch(x);
    if (x < r) drawPatch(x + W);
    if (x > W - r) drawPatch(x - W);
  }

  // Architectural concrete pour-seam horizontal formwork grooves & vertical joints.
  const horizSeams = [196, 444, 692, 902];
  for (const sy of horizSeams) {
    ctx.fillStyle = 'rgba(12,14,20,0.42)';
    ctx.fillRect(0, sy, W, 3);
    ctx.fillStyle = 'rgba(195,204,220,0.14)';
    ctx.fillRect(0, sy + 3, W, 2);
  }
  const colStep = 256;
  for (let cx = 0; cx < W; cx += colStep) {
    ctx.fillStyle = 'rgba(14,16,22,0.28)';
    ctx.fillRect(cx, 0, 2, H);
    ctx.fillStyle = 'rgba(190,198,214,0.09)';
    ctx.fillRect(cx + 2, 0, 1.5, H);
  }

  // Concrete formwork tie-rod recess dots + subtle rust/water weep streaks.
  const tieRows = [108, 324, 568, 800];
  for (const ty of tieRows) {
    for (let tx = 64; tx < W; tx += 128) {
      // Water drip streak below tie rod
      const streakLen = randRange(rng, 22, 68);
      const sg = ctx.createLinearGradient(tx, ty, tx, ty + streakLen);
      sg.addColorStop(0, 'rgba(20,18,16,0.34)');
      sg.addColorStop(1, 'rgba(20,18,16,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(tx - 2.5, ty, 5, streakLen);

      ctx.beginPath();
      ctx.arc(tx, ty, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(16,18,24,0.58)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(tx - 1, ty + 1, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(170,178,192,0.16)';
      ctx.fill();
    }
  }

  // Fine urban concrete aggregate grain stipple.
  for (let i = 0; i < 4200; i++) {
    const gx = rng() * W;
    const gy = rng() * H;
    const gr = randRange(rng, 0.6, 1.9);
    ctx.fillStyle = rng() > 0.5 ? 'rgba(210,218,232,0.06)' : 'rgba(12,14,19,0.11)';
    ctx.fillRect(gx, gy, gr, gr);
  }

  // ---- Hero-Pop Center Framing (u = 0.43..0.57, v = 0.20..0.68 -> cx = 880..1168, cy = 328..820) ----
  // Darker moody recessed concrete tone + subtle low-contrast atmospheric spray halo so 3D dancer POPS!
  const heroBg = ctx.createRadialGradient(W * 0.5, H * 0.56, 40, W * 0.5, H * 0.56, 310);
  heroBg.addColorStop(0, 'rgba(20,23,33,0.58)');
  heroBg.addColorStop(0.55, 'rgba(26,29,42,0.34)');
  heroBg.addColorStop(1, 'rgba(26,29,42,0)');
  ctx.fillStyle = heroBg;
  ctx.fillRect(W * 0.34, H * 0.22, W * 0.32, H * 0.72);

  // Subtle low-contrast cyan/violet mist halo behind dancer torso (non-competing depth!).
  drawSprayCloud(ctx, W * 0.5, H * 0.54, 195, 225, '#4A368A', 0.17, 160, rng);
  drawSprayCloud(ctx, W * 0.5, H * 0.51, 145, 165, '#00B8E6', 0.11, 110, rng);

  // ---- Pass 2: Torn Wheatpaste Posters & Underpainting Spray Clouds ----
  drawWheatpastePoster(ctx, 214, 770, 146, 184, -0.09, '#FF2E63', rng);
  drawWheatpastePoster(ctx, 1825, 760, 152, 186, 0.08, '#E8FF2A', rng);
  drawWheatpastePoster(ctx, 814, 818, 114, 134, 0.06, '#00D8FF', rng);

  // Far outer-wing subtle weathered background tags/halftones (seamless wrap continuity on wide 230° wall)
  drawSprayCloud(ctx, 72, 430, 115, 165, '#00D8FF', 0.22, 90, rng);
  drawSprayCloud(ctx, W - 72, 430, 115, 165, '#7B3CFF', 0.22, 90, rng);
  drawHalftoneBurst(ctx, 64, 745, 92, 11, 3.3, 0.2, '#FF7A18', 0.48);
  drawHalftoneBurst(ctx, W - 64, 745, 92, 11, 3.3, -0.2, '#00D8FF', 0.48);
  drawStencilText(ctx, '01', 64, 290, 22, 30, 6, 4, '#E8FF2A', 0.44, -0.06);
  drawStencilText(ctx, '02', W - 64, 290, 22, 30, 6, 4, '#00D8FF', 0.44, 0.06);

  // Left-wing spray clouds & halftone pop bursts (u = 0.08..0.40)
  drawSprayCloud(ctx, 480, 560, 390, 235, '#7B3CFF', 0.42, 420, rng);
  drawSprayCloud(ctx, 315, 495, 260, 190, '#00D8FF', 0.36, 300, rng);
  drawSprayCloud(ctx, 680, 625, 240, 175, '#FF2E63', 0.34, 280, rng);
  drawHalftoneBurst(ctx, 245, 430, 175, 13, 4.9, -0.25, '#00D8FF', 0.78);
  drawHalftoneBurst(ctx, 745, 680, 148, 12, 4.4, 0.32, '#E8FF2A', 0.72);

  // Right-wing spray clouds & halftone pop bursts (u = 0.60..0.92)
  drawSprayCloud(ctx, 1565, 565, 390, 235, '#FF2E63', 0.42, 420, rng);
  drawSprayCloud(ctx, 1740, 485, 260, 190, '#E8FF2A', 0.30, 300, rng);
  drawSprayCloud(ctx, 1365, 640, 245, 175, '#7B3CFF', 0.38, 280, rng);
  drawHalftoneBurst(ctx, 1805, 425, 178, 13, 4.9, 0.28, '#FF2E63', 0.80);
  drawHalftoneBurst(ctx, 1315, 690, 142, 12, 4.2, -0.30, '#00D8FF', 0.75);

  // Upper frieze under-spray & comic starburst ribbons (v = 0.64..0.92 -> cy = 80..368)
  drawSprayCloud(ctx, 1024, 210, 560, 130, '#00D8FF', 0.28, 360, rng);
  drawSprayCloud(ctx, 840, 185, 280, 115, '#FF7A18', 0.26, 200, rng);
  drawSprayCloud(ctx, 1220, 190, 280, 115, '#7B3CFF', 0.30, 200, rng);
  drawHalftoneBurst(ctx, 640, 178, 120, 11, 3.8, 0.18, '#FF7A18', 0.65);
  drawHalftoneBurst(ctx, 1410, 178, 120, 11, 3.8, -0.18, '#00D8FF', 0.65);

  // Subtle background spray-paint drip curtains from top clouds
  const curtainColors = ['#00D8FF', '#FF2E63', '#E8FF2A', '#7B3CFF', '#FF7A18'];
  for (let i = 0; i < 24; i++) {
    const isLeft = i < 12;
    const dx = isLeft ? randRange(rng, 140, 815) : randRange(rng, 1235, 1910);
    const dy = randRange(rng, 680, 775);
    const len = randRange(rng, 35, 118);
    drawPaintDrip(ctx, dx, dy, len, randRange(rng, 3.5, 7.2), curtainColors[i % curtainColors.length], null, 0.62);
  }

  // ---- Pass 3: Wildstyle Directional Arrows (behind/piercing main pieces) ----
  // Left wing arrows shooting outward & up-left
  drawWildstyleArrow(ctx, 350, 620, 200, 650, 108, 562, 26, '#00D8FF', '#0D0E14', 10);
  drawWildstyleArrow(ctx, 640, 470, 760, 415, 848, 372, 22, '#E8FF2A', '#0D0E14', 9);
  // Right wing arrows shooting outward & up-right
  drawWildstyleArrow(ctx, 1700, 620, 1848, 648, 1940, 560, 26, '#E8FF2A', '#0D0E14', 10);
  drawWildstyleArrow(ctx, 1410, 470, 1290, 412, 1205, 368, 22, '#FF2E63', '#0D0E14', 9);
  // Upper frieze flanking arrows
  drawWildstyleArrow(ctx, 635, 215, 510, 212, 412, 175, 20, '#00D8FF', '#0D0E14', 8);
  drawWildstyleArrow(ctx, 1415, 215, 1540, 212, 1638, 175, 20, '#FF2E63', '#0D0E14', 8);

  // ---- Pass 4: Hero Wildstyle 3D-Extruded Letter Pieces ----
  // Left Wing Piece: "BREAK" (u = 0.08..0.40, v = 0.25..0.61 -> cx = 486, cy = 582)
  drawWildstylePiece(ctx, 'BREAK', {
    cx: 492,
    cy: 576,
    letterW: 158,
    letterH: 238,
    overlap: 0.19,
    tilt: -0.065,
    slant: -0.17,
    extrudeX: 24,
    extrudeY: 28,
    extrudeSteps: 22,
    gradStops: [
      [0.0, '#E8FF2A'],
      [0.36, '#FF9B18'],
      [0.70, '#FF2E63'],
      [1.0, '#B51763'],
    ],
    forcefieldCol: '#00D8FF',
    outlineW: 14,
    forcefieldW: 26,
    dripColor: '#FF2E63',
    scaleYWave: 0.065,
  }, rng);

  // Right Wing Piece: "FLOW" (u = 0.60..0.92, v = 0.25..0.61 -> cx = 1562, cy = 576)
  drawWildstylePiece(ctx, 'FLOW', {
    cx: 1566,
    cy: 576,
    letterW: 174,
    letterH: 244,
    overlap: 0.16,
    tilt: 0.055,
    slant: -0.14,
    extrudeX: -22,
    extrudeY: 28,
    extrudeSteps: 22,
    gradStops: [
      [0.0, '#00E5FF'],
      [0.36, '#14B8FF'],
      [0.72, '#7B3CFF'],
      [1.0, '#FF2E63'],
    ],
    forcefieldCol: '#E8FF2A',
    outlineW: 14,
    forcefieldW: 26,
    dripColor: '#00D8FF',
    scaleYWave: 0.06,
  }, rng);

  // Upper Frieze Piece: "CYPHER" (v = 0.69..0.88 -> cy = 204, cleanly above hero torso!)
  drawWildstylePiece(ctx, 'CYPHER', {
    cx: 1024,
    cy: 206,
    letterW: 132,
    letterH: 174,
    overlap: 0.17,
    tilt: 0.0,
    slant: -0.15,
    extrudeX: 16,
    extrudeY: 20,
    extrudeSteps: 16,
    gradStops: [
      [0.0, '#FF2E63'],
      [0.42, '#FF7A18'],
      [0.78, '#FFE02E'],
      [1.0, '#00D8FF'],
    ],
    forcefieldCol: '#7B3CFF',
    outlineW: 11,
    forcefieldW: 22,
    dripColor: '#FF7A18',
    scaleYWave: 0.05,
  }, rng);

  // ---- Pass 5: Iconic Street-Art Stencils, Crown, Boombox & Graphic Tags ----
  // Tilted Golden-Amber 3-Point Hip-Hop Crown perched atop the right-wing piece!
  drawGraffitiCrown(ctx, 1348, 394, 0.88, -0.22, '#FFE838', '#FF6A14');
  // Secondary mini cyan/gold accent crown near upper-left
  drawGraffitiCrown(ctx, 294, 386, 0.62, -0.18, '#E8FF2A', '#FF7A18');

  // Retro boombox stencil silhouette on lower-left wing
  drawBoomboxStencil(ctx, 368, 822, 0.86, -0.05);

  // Lower-right graphic street tags + lightning stencil + star bursts
  ctx.save();
  ctx.translate(1686, 816);
  ctx.rotate(0.06);
  // Chunky lightning bolt stencil
  const bolt = [
    [-12, -62], [32, -62], [6, -8], [40, -8], [-22, 66], [-4, 12], [-38, 12],
  ];
  tracePolys(ctx, [bolt], 8, 9);
  ctx.fillStyle = '#0D0E14';
  ctx.fill();
  tracePolys(ctx, [bolt]);
  ctx.fillStyle = '#E8FF2A';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#0D0E14';
  ctx.stroke();
  ctx.restore();

  // Crisp street stencil callouts on flanks (never in center hero zone!)
  drawStencilText(ctx, 'B-BOY', 628, 778, 24, 34, 8, 5, '#00D8FF', 0.86, -0.04);
  drawStencilText(ctx, '01 // LIVE', 1435, 778, 20, 30, 7, 4.5, '#FFE02E', 0.84, 0.03);

  // Hand-drawn energetic chalk/marker flourish underlines beneath left & right pieces
  const drawFlourish = (x1, y1, x2, y2, col) => {
    ctx.save();
    ctx.strokeStyle = '#0D0E14';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) * 0.5, y1 - 18, x2, y2);
    ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = 5.5;
    ctx.stroke();
    ctx.restore();
  };
  drawFlourish(258, 720, 720, 696, '#E8FF2A');
  drawFlourish(1322, 704, 1790, 722, '#00D8FF');

  // Starburst glints around wildstyle edges
  const sparkles = [
    [188, 495, 19], [778, 468, 16], [1268, 474, 16], [1868, 505, 19],
    [605, 134, 15], [1442, 136, 15], [1024, 102, 17],
  ];
  for (const [sx, sy, sr] of sparkles) {
    drawSparkle(ctx, sx, sy, sr, sr * 0.22, '#FFFFFF', 0.08, 0.92);
  }

  // Fine hand-sprayed overspray flecks around outer edges of pieces
  const fleckCols = ['#00D8FF', '#FF2E63', '#E8FF2A', '#FF7A18', '#FFFFFF'];
  for (let i = 0; i < 360; i++) {
    const zone = rng();
    let fx, fy;
    if (zone < 0.42) {
      fx = randRange(rng, 95, 835);
      fy = randRange(rng, 340, 860);
    } else if (zone < 0.84) {
      fx = randRange(rng, 1215, 1955);
      fy = randRange(rng, 340, 860);
    } else {
      fx = randRange(rng, 420, 1628);
      fy = randRange(rng, 70, 325);
    }
    ctx.fillStyle = fleckCols[i % fleckCols.length];
    ctx.globalAlpha = randRange(rng, 0.25, 0.82);
    ctx.beginPath();
    ctx.arc(fx, fy, randRange(rng, 0.9, 3.1), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // ---- Pass 6: Grounded Bottom Urban Grime Gradient (v = 0..0.16 -> cy = 860..1024) ----
  const botGrime = ctx.createLinearGradient(0, H * 0.78, 0, H);
  botGrime.addColorStop(0, 'rgba(16,18,24,0)');
  botGrime.addColorStop(0.55, 'rgba(16,18,24,0.42)');
  botGrime.addColorStop(1, 'rgba(12,14,19,0.82)');
  ctx.fillStyle = botGrime;
  ctx.fillRect(0, H * 0.78, W, H * 0.22);

  // Subtle top soffit shadow overhang at very top edge (v = 0.94..1.0 -> cy = 0..64)
  const topShadow = ctx.createLinearGradient(0, 0, 0, 68);
  topShadow.addColorStop(0, 'rgba(12,14,20,0.62)');
  topShadow.addColorStop(1, 'rgba(12,14,20,0)');
  ctx.fillStyle = topShadow;
  ctx.fillRect(0, 0, W, 68);

  _wallTex = finalizeTexture(THREE, canvas, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping);
  return _wallTex;
}

// ---------------------------------------------------------------------------
// 2) getCypherFloorTexture(THREE) — 1024x1024 Urban Asphalt + Cypher Ring
// ---------------------------------------------------------------------------
export function getCypherFloorTexture(THREE) {
  if (_cypherFloorTex) return _cypherFloorTex;

  const S = 1024;
  const C = S * 0.5;
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const rng = makeRng(0xC7FE0002);

  // Base dark-slate urban asphalt/concrete (uniform edge tone for seamless world extension).
  ctx.fillStyle = '#2A2E38';
  ctx.fillRect(0, 0, S, S);

  // Subtle radial warmth & studio focus inside the cypher arena, fading cleanly to edge base.
  const radBg = ctx.createRadialGradient(C, C, 28, C, C, S * 0.48);
  radBg.addColorStop(0.0, '#333844');
  radBg.addColorStop(0.45, '#2E333E');
  radBg.addColorStop(0.82, '#2B2F39');
  radBg.addColorStop(1.0, '#2A2E38');
  ctx.fillStyle = radBg;
  ctx.fillRect(0, 0, S, S);

  // Subtle weathered concrete mottling (clamped inside r < 0.44 so edges stay seamless).
  for (let i = 0; i < 64; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.pow(rng(), 0.7) * S * 0.40;
    const px = C + Math.cos(a) * d;
    const py = C + Math.sin(a) * d;
    const pr = randRange(rng, 26, 95);
    const g = ctx.createRadialGradient(px, py, pr * 0.1, px, py, pr);
    g.addColorStop(0, rng() > 0.5 ? 'rgba(130,138,154,0.065)' : 'rgba(14,16,22,0.095)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine asphalt aggregate mineral grit
  for (let i = 0; i < 4800; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const sz = randRange(rng, 0.7, 1.8);
    ctx.fillStyle = rng() > 0.48 ? 'rgba(195,204,220,0.065)' : 'rgba(12,14,19,0.12)';
    ctx.fillRect(x, y, sz, sz);
  }

  // Concrete slab expansion joints (fading cleanly toward texture border).
  const drawJoint = (x1, y1, x2, y2) => {
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, 'rgba(14,16,22,0)');
    g.addColorStop(0.16, 'rgba(14,16,22,0.42)');
    g.addColorStop(0.84, 'rgba(14,16,22,0.42)');
    g.addColorStop(1, 'rgba(14,16,22,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  drawJoint(64, C - 178, S - 64, C - 178);
  drawJoint(64, C + 178, S - 64, C + 178);
  drawJoint(C - 178, 64, C - 178, S - 64);
  drawJoint(C + 178, 64, C + 178, S - 64);

  // Faint urban concrete expansion hairline cracks.
  ctx.save();
  ctx.strokeStyle = 'rgba(12,14,19,0.46)';
  ctx.lineWidth = 1.6;
  const crackOrigins = [
    [C - 210, C - 165, 0.65],
    [C + 190, C + 145, -2.2],
    [C - 135, C + 235, -0.9],
  ];
  for (const [ox, oy, baseAng] of crackOrigins) {
    let x = ox;
    let y = oy;
    let ang = baseAng;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 14; k++) {
      ang += randRange(rng, -0.42, 0.42);
      x += Math.cos(ang) * randRange(rng, 10, 22);
      y += Math.sin(ang) * randRange(rng, 10, 22);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Breaking sneaker circular spin-scuff arcs & chalk footwork marks!
  ctx.save();
  for (let i = 0; i < 28; i++) {
    const r = randRange(rng, 92, 278);
    const a0 = rng() * Math.PI * 2;
    const sweep = randRange(rng, 0.28, 1.15);
    ctx.strokeStyle = rng() > 0.35 ? 'rgba(220,224,232,0.105)' : 'rgba(255,210,130,0.075)';
    ctx.lineWidth = randRange(rng, 2.0, 7.5);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(C + randRange(rng, -16, 16), C + randRange(rng, -16, 16), r, a0, a0 + sweep);
    ctx.stroke();
  }
  // Subtle sneaker sole pivot marks near inner-mid ring
  for (let i = 0; i < 16; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = randRange(rng, 128, 290);
    const fx = C + Math.cos(ang) * dist;
    const fy = C + Math.sin(ang) * dist;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(ang + randRange(rng, -0.7, 0.7));
    ctx.fillStyle = 'rgba(225,228,236,0.08)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // ---- Hand-Sprayed Circular Cypher Battle Ring (r ≈ 0.34 * S = 348px) ----
  const drawSprayedArc = (radius, a0, a1, width, colorHex, alpha, wobble = 3.2) => {
    const segs = Math.max(24, Math.floor((a1 - a0) * radius * 0.16));
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const a = a0 + (a1 - a0) * t;
      const w = Math.sin(a * 7 + radius) * wobble * 0.6 + Math.cos(a * 13) * wobble * 0.4;
      pts.push([C + Math.cos(a) * (radius + w), C + Math.sin(a) * (radius + w)]);
    }

    // Soft spray-mist outer feather passes (rattle-can feathered edge!)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const passes = [
      [width * 2.8, alpha * 0.11],
      [width * 1.75, alpha * 0.24],
      [width * 1.08, alpha * 0.52],
      [width * 0.62, alpha * 0.86],
    ];
    for (const [lw, al] of passes) {
      ctx.strokeStyle = hexAlpha(colorHex, al);
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
    }
    // Atomized spray edge speckles & subtle gritty overspray along the arc
    ctx.fillStyle = colorHex;
    const specks = Math.floor(segs * 5.2);
    for (let i = 0; i < specks; i++) {
      const p = pts[Math.floor(rng() * pts.length)];
      const spread = (rng() - 0.5) * width * 3.1;
      const spread2 = (rng() - 0.5) * width * 3.1;
      ctx.globalAlpha = alpha * randRange(rng, 0.14, 0.62);
      ctx.beginPath();
      ctx.arc(p[0] + spread, p[1] + spread2, randRange(rng, 0.7, 2.3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  const ringR = S * 0.34; // 348px

  // Primary bold hand-sprayed off-white cypher ring with 4 dynamic stencil gaps
  const whiteArcs = [
    [0.14, 1.38], [1.68, 2.94], [3.26, 4.52], [4.82, 6.10],
  ];
  for (const [a0, a1] of whiteArcs) {
    drawSprayedArc(ringR, a0, a1, 13.5, '#EFECE2', 0.92, 3.8);
  }

  // Secondary inner warm-amber spray arcs (r = 0.312 * S)
  drawSprayedArc(S * 0.312, -0.35, 1.05, 8.5, '#FFA818', 0.85, 2.8);
  drawSprayedArc(S * 0.312, 2.82, 4.22, 8.5, '#FFA818', 0.85, 2.8);

  // Outer electric-cyan spray counter-arcs (r = 0.368 * S)
  drawSprayedArc(S * 0.368, 1.24, 2.64, 8.5, '#00D8FF', 0.86, 2.8);
  drawSprayedArc(S * 0.368, 4.38, 5.78, 8.5, '#00D8FF', 0.86, 2.8);

  // Subtle low-contrast inner rhythm ring (r = 0.185 * S) keeping center clean for shoes & shadow!
  drawSprayedArc(S * 0.185, 0.25, 2.65, 4.2, '#D8DCE6', 0.22, 1.8);
  drawSprayedArc(S * 0.185, 3.40, 5.82, 4.2, '#D8DCE6', 0.22, 1.8);

  // 8 Radial Spray-Painted Stencil Arrows pointing inward toward the dancer!
  const arrowColors = ['#EFECE2', '#00D8FF', '#FFA818', '#FF2E63'];
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4 + Math.PI / 8;
    const col = arrowColors[i % arrowColors.length];
    const rTip = ringR + 24;
    const rTail = ringR + 74;
    ctx.save();
    ctx.translate(C, C);
    ctx.rotate(ang);
    // Soft overspray mist behind arrow
    ctx.strokeStyle = hexAlpha(col, 0.22);
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(rTail, 0);
    ctx.lineTo(rTip + 4, 0);
    ctx.stroke();

    // Crisp stenciled chevron-arrow pointing inward (toward x=0)
    ctx.fillStyle = hexAlpha(col, 0.88);
    ctx.beginPath();
    ctx.moveTo(rTip, 0);
    ctx.lineTo(rTip + 24, -15);
    ctx.lineTo(rTip + 18, -6);
    ctx.lineTo(rTail, -6);
    ctx.lineTo(rTail - 6, 0);
    ctx.lineTo(rTail, 6);
    ctx.lineTo(rTip + 18, 6);
    ctx.lineTo(rTip + 24, 15);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Stenciled street tags tucked neatly along the cypher ring perimeter
  drawStencilText(ctx, 'CYPHER', C, C + ringR + 58, 16, 22, 6, 3.6, '#EFECE2', 0.76, 0);
  drawStencilText(ctx, '01 // LIVE', C, C - ringR - 58, 14, 20, 5, 3.2, '#00D8FF', 0.72, Math.PI);

  // Scattered colorful spray-paint overspray flecks near the outer ring (staying safely inside r < 0.45!)
  const splatterCols = ['#00D8FF', '#FF2E63', '#FFA818', '#E8FF2A', '#EFECE2'];
  for (let i = 0; i < 240; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = randRange(rng, S * 0.30, S * 0.445);
    const sx = C + Math.cos(ang) * dist;
    const sy = C + Math.sin(ang) * dist;
    const col = splatterCols[i % splatterCols.length];
    ctx.fillStyle = col;
    ctx.globalAlpha = randRange(rng, 0.22, 0.74) * (1 - clamp01((dist - S * 0.39) / (S * 0.06)));
    ctx.beginPath();
    ctx.arc(sx, sy, randRange(rng, 1.0, 4.2), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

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
// 4) getNeonFloorTexture(THREE) — 1024x1024 Spider-Verse / Cyberfunk Street Floor
// ---------------------------------------------------------------------------
export function getNeonFloorTexture(THREE) {
  if (_neonFloorTex) return _neonFloorTex;

  const S = 1024;
  const C = S * 0.5;
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const rng = makeRng(0xAE0A0004);

  // Base deep midnight indigo-asphalt (#141626)
  ctx.fillStyle = '#141626';
  ctx.fillRect(0, 0, S, S);

  const bgGrad = ctx.createRadialGradient(C, C, 24, C, C, S * 0.5);
  bgGrad.addColorStop(0.0, '#1A1D33');
  bgGrad.addColorStop(0.58, '#141626');
  bgGrad.addColorStop(1.0, '#0D0E1B');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, S, S);

  // Subtle wet-puddle dark sheen blotches on the night asphalt
  for (let i = 0; i < 14; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = randRange(rng, 95, 360);
    const px = C + Math.cos(ang) * dist;
    const py = C + Math.sin(ang) * dist;
    const rx = randRange(rng, 45, 118);
    const ry = randRange(rng, 30, 82);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rng() * Math.PI);
    const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
    g.addColorStop(0, 'rgba(7, 8, 16, 0.55)');
    g.addColorStop(0.75, 'rgba(10, 12, 24, 0.25)');
    g.addColorStop(1, 'rgba(10, 12, 24, 0)');
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Fine midnight asphalt mineral grain
  for (let i = 0; i < 4200; i++) {
    const x = rng() * S;
    const y = rng() * S;
    ctx.fillStyle = rng() > 0.52 ? 'rgba(140,156,220,0.055)' : 'rgba(5,6,12,0.14)';
    ctx.fillRect(x, y, 1.4, 1.4);
  }

  // ---- Vibrant Spider-Verse Pop-Art Halftone Dot Bursts ----
  // Soft neon under-glow + crisp comic Ben-Day halftone dot grids
  drawSprayCloud(ctx, C - 225, C - 190, 195, 180, '#00E5FF', 0.24, 140, rng);
  drawHalftoneBurst(ctx, C - 220, C - 185, 190, 13.5, 5.2, 0.38, '#00E5FF', 0.88);

  drawSprayCloud(ctx, C + 215, C + 185, 200, 185, '#FF2A85', 0.26, 140, rng);
  drawHalftoneBurst(ctx, C + 210, C + 180, 195, 13.5, 5.4, -0.32, '#FF2A85', 0.90);

  drawSprayCloud(ctx, C + 235, C - 185, 145, 140, '#FFE02E', 0.18, 95, rng);
  drawHalftoneBurst(ctx, C + 230, C - 180, 142, 12.5, 4.4, 0.52, '#FFE02E', 0.82);

  drawHalftoneBurst(ctx, C - 235, C + 195, 138, 12.5, 4.2, -0.46, '#00E5FF', 0.68);

  // ---- Dynamic Pop-Art Street Wave & Broken Neon Ring (r = 0.25..0.38) ----
  ctx.save();
  ctx.translate(C, C);

  // Offset chromatic-shift comic circles (Spider-Verse print misregistration!)
  const drawComicArc = (r, a0, a1, lw, col, ox = 0, oy = 0, alpha = 0.92) => {
    ctx.strokeStyle = hexAlpha(col, alpha);
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(ox, oy, r, a0, a1);
    ctx.stroke();
  };
  drawComicArc(322, -0.55, 1.15, 10, '#FF2A85', 5, 4, 0.45);
  drawComicArc(322, -0.55, 1.15, 10, '#00E5FF', 0, 0, 0.94);

  drawComicArc(322, 2.55, 4.25, 10, '#00E5FF', -5, -4, 0.45);
  drawComicArc(322, 2.55, 4.25, 10, '#FF2A85', 0, 0, 0.94);

  drawComicArc(358, 1.25, 2.38, 7, '#FFE02E', 0, 0, 0.90);
  drawComicArc(358, 4.38, 5.52, 7, '#FFE02E', 0, 0, 0.90);

  // Jagged graffiti spray-wave ribbon on lower-left sector (cleanly separated from outer arc)
  ctx.save();
  ctx.rotate(2.38);
  const traceWave = (ox, oy) => {
    ctx.beginPath();
    ctx.moveTo(228 + ox, -84 + oy);
    ctx.lineTo(264 + ox, -46 + oy);
    ctx.lineTo(232 + ox, -10 + oy);
    ctx.lineTo(272 + ox, 28 + oy);
    ctx.lineTo(236 + ox, 62 + oy);
    ctx.lineTo(266 + ox, 94 + oy);
  };
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'square';
  traceWave(10, 9);
  ctx.strokeStyle = 'rgba(8,9,18,0.85)';
  ctx.lineWidth = 15;
  ctx.stroke();
  traceWave(6, 5);
  ctx.strokeStyle = 'rgba(255,42,133,0.72)';
  ctx.lineWidth = 11;
  ctx.stroke();
  traceWave(0, 0);
  ctx.strokeStyle = '#00E5FF';
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.restore();

  // Subtle restrained center comic target ring (keeps center clean for shoes & shadows!)
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.24)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 128, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 42, 133, 0.20)';
  ctx.beginPath();
  ctx.arc(3, 2, 128, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // ---- Bold Angled Street Stencils: Lightning Bolt, Crown & Arrows ----
  // Electric Lightning Bolt Stencil (upper-left flank, chromatic cyan/yellow offset)
  const drawBolt = (cx, cy, sc, rot) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.scale(sc, sc);
    const bolt = [[-14, -64], [34, -64], [6, -10], [42, -10], [-24, 68], [-4, 14], [-40, 14]];
    tracePolys(ctx, [bolt], 8, 6);
    ctx.fillStyle = 'rgba(0, 229, 255, 0.65)';
    ctx.fill();
    tracePolys(ctx, [bolt], -5, -4);
    ctx.fillStyle = 'rgba(255, 42, 133, 0.55)';
    ctx.fill();
    tracePolys(ctx, [bolt]);
    ctx.fillStyle = '#FFE02E';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#0B0C16';
    ctx.stroke();
    ctx.restore();
  };
  drawBolt(C - 268, C - 115, 0.86, -0.35);
  drawBolt(C + 285, C + 115, 0.72, 2.75);

  // Stylized 3-point Neon Street Crown Stencil (lower-right / upper-right flank)
  ctx.save();
  ctx.translate(C + 245, C - 150);
  ctx.rotate(0.45);
  ctx.scale(0.68, 0.68);
  const crownPts = [[-72, 36], [-88, -32], [-34, 4], [0, -54], [34, 4], [88, -32], [72, 36]];
  tracePolys(ctx, [crownPts], 7, 6);
  ctx.fillStyle = 'rgba(0, 229, 255, 0.72)';
  ctx.fill();
  tracePolys(ctx, [crownPts]);
  ctx.fillStyle = '#FF2A85';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();

  // Wildstyle directional neon stencil arrows pointing inward
  drawWildstyleArrow(ctx, C - 160, C + 345, C - 120, C + 295, C - 78, C + 245, 16, '#FFE02E', '#0D0E1B', 6);
  drawWildstyleArrow(ctx, C + 160, C - 345, C + 120, C - 295, C + 78, C - 245, 16, '#00E5FF', '#0D0E1B', 6);

  // Painted chalk & neon spray splashes around the mid-outer ring
  const splashCols = ['#00E5FF', '#FF2A85', '#FFE02E', '#FFFFFF'];
  for (let i = 0; i < 220; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = randRange(rng, 175, 422);
    const sx = C + Math.cos(ang) * dist;
    const sy = C + Math.sin(ang) * dist;
    ctx.fillStyle = splashCols[i % splashCols.length];
    ctx.globalAlpha = randRange(rng, 0.25, 0.86);
    const r = randRange(rng, 1.2, 5.2);
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Dynamic paint-flick streak arcs
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2;
    const dist = randRange(rng, 210, 385);
    const px = C + Math.cos(a) * dist;
    const py = C + Math.sin(a) * dist;
    const dir = a + randRange(rng, 0.8, 1.8);
    const len = randRange(rng, 24, 62);
    ctx.strokeStyle = hexAlpha(splashCols[i % splashCols.length], 0.72);
    ctx.lineWidth = randRange(rng, 2.2, 5.4);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(dir) * len, py + Math.sin(dir) * len);
    ctx.stroke();
  }

  // ---- Crisp Painted Diagonal Street-Curb Yellow/Black Hazard Trim (r = 454..512) ----
  ctx.save();
  ctx.beginPath();
  ctx.arc(C, C, S * 0.5, 0, Math.PI * 2);
  ctx.arc(C, C, 456, 0, Math.PI * 2, true);
  ctx.clip('evenodd');

  // Solid deep asphalt black base under hazard band
  ctx.fillStyle = '#0F101A';
  ctx.fillRect(0, 0, S, S);

  // Diagonal street-curb vivid acid yellow stripes (#FFE02E)
  const stripeStep = 56;
  ctx.fillStyle = '#FFE02E';
  for (let d = -S; d < S * 2; d += stripeStep) {
    ctx.beginPath();
    ctx.moveTo(d, 0);
    ctx.lineTo(d + 28, 0);
    ctx.lineTo(d + 28 - S, S);
    ctx.lineTo(d - S, S);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle street grime & scuff wear over the yellow curb paint so it feels authentic, not plastic
  for (let i = 0; i < 420; i++) {
    const a = rng() * Math.PI * 2;
    const dist = randRange(rng, 456, 512);
    ctx.fillStyle = 'rgba(15, 16, 26, 0.34)';
    ctx.fillRect(C + Math.cos(a) * dist, C + Math.sin(a) * dist, randRange(rng, 2, 7), randRange(rng, 2, 7));
  }
  ctx.restore();

  // Crisp distressed white street curb divider line + subtle neon rim bounce
  ctx.save();
  ctx.strokeStyle = 'rgba(242, 244, 255, 0.84)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(C, C, 454, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(0, 229, 255, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(C, C, 446, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Street stencil callout tucked inside the curb
  drawStencilText(ctx, 'CYPHER', C, C + 412, 16, 22, 6, 3.8, '#FFE02E', 0.85, 0);
  drawStencilText(ctx, '01 // LIVE', C, C - 412, 15, 20, 6, 3.6, '#00E5FF', 0.85, Math.PI);

  _neonFloorTex = finalizeTexture(THREE, canvas, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  return _neonFloorTex;
}
