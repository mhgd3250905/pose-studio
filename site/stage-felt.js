// Procedural 3D Miniature Japanese Wool-Felt Photo Stage ("毛毡小舞台" / felt-stage, sceneIdx 8):
//   - Seamless creamy-oatmeal needle-felted wool cyclorama bowl (inward FrontSide, zero horizon seam, 360° orbit safe)
//   - Flush-top two-tier hand-stitched patchwork wool-felt dance mat (y = -0.0012, pillowed felt bevels + blanket stitches)
//   - Overhead turned birchwood craft dowel arch with pastel felt bunting & 3 plump bell-shaped wool-felt pendant lamps
//   - Flanking pillowed hand-stitched wool-felt mini speakers (knitted fabric grills + 4-hole beechwood button dust caps)
//   - Cozy outer-perimeter stitched felt pouf, hand-wound wool yarn balls & oversized beechwood craft button
//
// All opaque `'photo-arch'` shaders preserve exact `void main() {`, `vec3 n = normalize(vN);`,
// `vec2 sh = evalPhysicalShadow(vWorldPos);` (where shadowed) and `gl_FragColor = vec4(col, 1.0);`
// anchors expected by site/world-lighting.js.

let _feltDeckTex = null;

// ---------------------------------------------------------------------------
// Deterministic Seeded PRNG & Canvas2D Patchwork Felt Mat Texture (2048x2048)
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

function drawFeltFibers(ctx, size, rng) {
  // Soft dappled wool-batt tonal mottling (hand-carded merino depth)
  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 42 + rng() * 115;
    const light = rng() > 0.48;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, light ? 'rgba(255,250,242,0.055)' : 'rgba(138,108,82,0.048)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine criss-cross needle-felted wool micro-fibers
  ctx.lineCap = 'round';
  const fiberCols = [
    'rgba(255,251,244,0.22)',
    'rgba(244,232,212,0.20)',
    'rgba(196,172,144,0.16)',
    'rgba(164,138,112,0.13)',
  ];
  for (let i = 0; i < 6200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const ang = rng() * Math.PI * 2;
    const len = 8 + rng() * 24;
    const bend = (rng() - 0.5) * 6;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    ctx.strokeStyle = fiberCols[(rng() * fiberCols.length) | 0];
    ctx.lineWidth = 0.7 + rng() * 1.45;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + dx * 0.5 - dy * 0.15 + bend, y + dy * 0.5 + dx * 0.15 + bend, x + dx, y + dy);
    ctx.stroke();
  }

  // Tiny raw wool nep flecks (warm cream & flax speckles)
  for (let i = 0; i < 1800; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 1.0 + rng() * 2.2;
    const ry = 0.6 + rng() * 1.4;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng() * Math.PI);
    ctx.fillStyle = rng() > 0.42 ? 'rgba(255,250,240,0.28)' : 'rgba(130,104,78,0.18)';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawRunningStitchCircle(ctx, cx, cy, radius, count, dashRatio, yarnCol, width, rng) {
  const step = (Math.PI * 2) / count;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const a0 = i * step + (rng() - 0.5) * step * 0.04;
    const a1 = a0 + step * dashRatio;
    const r0 = radius + (rng() - 0.5) * 1.6;
    const r1 = radius + (rng() - 0.5) * 1.6;
    const x0 = cx + Math.cos(a0) * r0;
    const y0 = cy + Math.sin(a0) * r0;
    const x1 = cx + Math.cos(a1) * r1;
    const y1 = cy + Math.sin(a1) * r1;

    // Tiny needle puncture dimples at both ends
    ctx.fillStyle = 'rgba(72,50,36,0.34)';
    ctx.beginPath();
    ctx.arc(x0, y0, width * 0.52, 0, Math.PI * 2);
    ctx.arc(x1, y1, width * 0.52, 0, Math.PI * 2);
    ctx.fill();

    // Soft cast shadow right under yarn thread
    ctx.strokeStyle = 'rgba(78,56,42,0.28)';
    ctx.lineWidth = width * 1.15;
    ctx.beginPath();
    ctx.moveTo(x0 + 1.5, y0 + 2.2);
    ctx.lineTo(x1 + 1.5, y1 + 2.2);
    ctx.stroke();

    // Plump spun yarn stitch
    ctx.strokeStyle = yarnCol;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Soft top wool highlight along yarn
    ctx.strokeStyle = 'rgba(255,253,248,0.42)';
    ctx.lineWidth = width * 0.34;
    ctx.beginPath();
    ctx.moveTo(x0 - 0.6, y0 - 0.8);
    ctx.lineTo(x1 - 0.6, y1 - 0.8);
    ctx.stroke();
  }
}

function drawRunningStitchLine(ctx, xA, yA, xB, yB, count, dashRatio, yarnCol, width, rng) {
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const t0 = (i + 0.14) / count;
    const t1 = Math.min(0.96, t0 + dashRatio / count);
    const jx = (rng() - 0.5) * 1.4;
    const jy = (rng() - 0.5) * 1.4;
    const x0 = xA + (xB - xA) * t0 + jx;
    const y0 = yA + (yB - yA) * t0 + jy;
    const x1 = xA + (xB - xA) * t1 + jx;
    const y1 = yA + (yB - yA) * t1 + jy;

    ctx.fillStyle = 'rgba(72,50,36,0.32)';
    ctx.beginPath();
    ctx.arc(x0, y0, width * 0.48, 0, Math.PI * 2);
    ctx.arc(x1, y1, width * 0.48, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(78,56,42,0.26)';
    ctx.lineWidth = width * 1.12;
    ctx.beginPath();
    ctx.moveTo(x0 + 1.4, y0 + 2.0);
    ctx.lineTo(x1 + 1.4, y1 + 2.0);
    ctx.stroke();

    ctx.strokeStyle = yarnCol;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
}

function getFeltDeckTexture(THREE) {
  if (_feltDeckTex) return _feltDeckTex;
  const sz = 2048;
  const cx = sz * 0.5;
  const cy = sz * 0.5;
  const outerR = sz * 0.492;
  const innerR = sz * 0.325;
  const midRingR = sz * 0.448;
  const rng = makeRng(20261222);

  const cv = document.createElement('canvas');
  cv.width = sz;
  cv.height = sz;
  const ctx = cv.getContext('2d');

  // 1) Base warm oatmeal merino felt
  ctx.fillStyle = '#EFE3CF';
  ctx.fillRect(0, 0, sz, sz);

  // 2) Outer tasteful Morandi wool-felt patchwork ring (8 balanced craft panels)
  const sectors = [
    '#9AB19F', // dusty sage felt
    '#EDE0CA', // warm oat cream
    '#D88E72', // muted terracotta apricot
    '#E8D9C1', // toasted linen
    '#95ACC0', // dusty french slate-blue
    '#EDE0CA', // warm oat cream
    '#DFBC76', // warm honey mustard
    '#E8D9C1', // toasted linen
  ];
  const nSec = sectors.length;
  const startOff = -Math.PI * 0.5 - Math.PI / nSec;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.clip();

  for (let i = 0; i < nSec; i++) {
    const a0 = startOff + (i * Math.PI * 2) / nSec;
    const a1 = startOff + ((i + 1) * Math.PI * 2) / nSec;
    ctx.fillStyle = sectors[i];
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, outerR + 8, a0, a1);
    ctx.closePath();
    ctx.fill();

    // Subtle organic felt shade gradient inside each sector
    const midA = (a0 + a1) * 0.5;
    const gx = cx + Math.cos(midA) * (outerR * 0.72);
    const gy = cy + Math.sin(midA) * (outerR * 0.72);
    const grad = ctx.createRadialGradient(gx, gy, 30, gx, gy, outerR * 0.45);
    grad.addColorStop(0, 'rgba(255,248,238,0.12)');
    grad.addColorStop(1, 'rgba(92,68,48,0.06)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, outerR + 8, a0, a1);
    ctx.closePath();
    ctx.fill();
  }

  // Soft pressed seam groove along radial patchwork joins
  ctx.strokeStyle = 'rgba(92,68,50,0.22)';
  ctx.lineWidth = 6.5;
  for (let i = 0; i < nSec; i++) {
    const a = startOff + (i * Math.PI * 2) / nSec;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR);
    ctx.lineTo(cx + Math.cos(a) * outerR, cy + Math.sin(a) * outerR);
    ctx.stroke();
  }

  // 3) Outer cream wool border binding ring (soft handmade finish around the outer edge)
  ctx.strokeStyle = '#EFE3CF';
  ctx.lineWidth = (outerR - midRingR) * 2.0;
  ctx.beginPath();
  ctx.arc(cx, cy, (outerR + midRingR) * 0.5, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle shadow edge where outer cream binding meets patchwork sectors
  ctx.strokeStyle = 'rgba(96,70,50,0.20)';
  ctx.lineWidth = 5.0;
  ctx.beginPath();
  ctx.arc(cx, cy, midRingR, 0, Math.PI * 2);
  ctx.stroke();

  // 4) Central plush biscuit-apricot circular stage applique (clean stage center for feet & shadows)
  ctx.save();
  ctx.shadowColor = 'rgba(84,58,40,0.24)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = '#EAD5BB';
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle warm center lift gradient on central circle applique
  const cGrad = ctx.createRadialGradient(cx - 80, cy - 90, 40, cx, cy, innerR);
  cGrad.addColorStop(0, 'rgba(255,250,242,0.20)');
  cGrad.addColorStop(0.76, 'rgba(255,248,238,0.03)');
  cGrad.addColorStop(1, 'rgba(128,94,68,0.09)');
  ctx.fillStyle = cGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fill();

  // 5) Overprint multi-scale wool fibers across ALL felt patches so every seam feels needle-felted together
  drawFeltFibers(ctx, sz, rng);

  // 6) Hand-sewn running stitches along radial joins, center circle & outer binding
  for (let i = 0; i < nSec; i++) {
    const a = startOff + (i * Math.PI * 2) / nSec;
    const x0 = cx + Math.cos(a) * (innerR + 18);
    const y0 = cy + Math.sin(a) * (innerR + 18);
    const x1 = cx + Math.cos(a) * (midRingR - 18);
    const y1 = cy + Math.sin(a) * (midRingR - 18);
    drawRunningStitchLine(ctx, x0, y0, x1, y1, 7, 0.56, '#FAF3E6', 6.5, rng);
  }

  // Center circle applique perimeter cream running stitch
  drawRunningStitchCircle(ctx, cx, cy, innerR - 22, 68, 0.54, '#FBF5EA', 7.2, rng);

  // Outer binding terracotta running stitch
  drawRunningStitchCircle(ctx, cx, cy, midRingR + 22, 92, 0.52, '#C87759', 6.8, rng);

  // Outer perimeter subtle blanket-stitch edge ticks
  ctx.lineCap = 'round';
  const tickCount = 112;
  for (let i = 0; i < tickCount; i++) {
    const a = (i * Math.PI * 2) / tickCount;
    const rIn = outerR - 26;
    const rOut = outerR + 4;
    const x0 = cx + Math.cos(a) * rIn;
    const y0 = cy + Math.sin(a) * rIn;
    const x1 = cx + Math.cos(a) * rOut;
    const y1 = cy + Math.sin(a) * rOut;
    ctx.strokeStyle = 'rgba(84,58,40,0.22)';
    ctx.lineWidth = 6.2;
    ctx.beginPath();
    ctx.moveTo(x0 + 1.5, y0 + 2);
    ctx.lineTo(x1 + 1.5, y1 + 2);
    ctx.stroke();
    ctx.strokeStyle = '#F7EFE0';
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // 7) Delicate embroidered center '+' cross-stitch orientation mark (subtle & charming)
  const arm = 36;
  for (const [xA, yA, xB, yB] of [
    [cx - arm, cy, cx + arm, cy],
    [cx, cy - arm, cx, cy + arm],
  ]) {
    ctx.strokeStyle = 'rgba(92,64,46,0.22)';
    ctx.lineWidth = 7.2;
    ctx.beginPath();
    ctx.moveTo(xA + 1.5, yA + 2);
    ctx.lineTo(xB + 1.5, yB + 2);
    ctx.stroke();
    ctx.strokeStyle = '#D5876A';
    ctx.lineWidth = 6.0;
    ctx.beginPath();
    ctx.moveTo(xA, yA);
    ctx.lineTo(xB, yB);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  _feltDeckTex = tex;
  return tex;
}

// ---------------------------------------------------------------------------
// Shared GLSL Wool-Felt Micro-Fiber & Plush Velvet Helpers
// ---------------------------------------------------------------------------
const FELT_WOOL_GLSL = /* glsl */ `
float feltFiberPlane(vec2 p) {
  // Two rotated anisotropic needle-felt fiber directions + fine wool mottling
  vec2 p1 = vec2(p.x * 0.74 - p.y * 0.67, p.x * 0.67 + p.y * 0.74);
  vec2 p2 = vec2(p.x * 0.67 + p.y * 0.74, -p.x * 0.74 + p.y * 0.67);
  float f1 = evn2(vec2(p1.x * 26.0, p1.y * 6.5));
  float f2 = evn2(vec2(p2.x * 24.0, p2.y * 6.0) + vec2(17.3, 9.1));
  float batt = efbm2(p * 4.2 + vec2(3.1, 7.4));
  float nep = smoothstep(0.76, 0.94, evn2(p * 42.0 + vec2(5.2, 11.7)));
  return (f1 * 0.36 + f2 * 0.36 + batt * 0.28) + nep * 0.14;
}

float feltTriplanar(vec3 wp, vec3 wn) {
  vec3 aw = abs(wn);
  aw = pow(aw, vec3(3.0));
  aw /= max(aw.x + aw.y + aw.z, 1e-4);
  float fx = feltFiberPlane(wp.yz);
  float fy = feltFiberPlane(wp.xz);
  float fz = feltFiberPlane(wp.xy);
  return fx * aw.x + fy * aw.y + fz * aw.z;
}
`;

// ---------------------------------------------------------------------------
// Shaders: Felt Cyclorama Bowl, Two-Tier Felt Stage Mat, Felt Props & Fuzz Shell
// ---------------------------------------------------------------------------
function buildFeltBowlFS(glsl) {
  return /* glsl */ `
uniform float uScene;
uniform float uArt;
uniform vec3 uLight;
uniform vec3 uShadowCol;
uniform float uShadowStr;
uniform float uContactStr;
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec3 vN;
varying vec2 vUv;
${glsl.envNoise}
${glsl.shadowCommon}
${glsl.stylizeEnv}
${FELT_WOOL_GLSL}

void main() {
  vec3 n = normalize(vN);
  vec3 wn = normalize(vWorldN);
  float r = length(vLocalPos.xz);
  float y = vLocalPos.y;
  float upF = clamp(wn.y, 0.0, 1.0);
  float camDist = length(cameraPosition - vWorldPos);
  float detailFade = smoothstep(9.5, 2.2, camDist);

  // Seamless deep cozy charcoal-plum wool-felt studio cyclorama (zero horizon seam, matches SKY_FS scene 8!)
  vec3 floorFelt  = vec3(0.025, 0.021, 0.024); // deep warm espresso-charcoal tabletop felt
  vec3 wallDark   = vec3(0.020, 0.018, 0.025); // rich matte dark charcoal-slate wool backdrop
  vec3 zenithCol  = vec3(0.012, 0.011, 0.016); // deep cozy midnight-charcoal felt zenith matching SKY_FS

  float wallT = smoothstep(0.05, 0.92, 1.0 - upF);
  vec3 col = mix(floorFelt, wallDark, wallT);
  col = mix(col, zenithCol, smoothstep(2.6, 8.2, y));

  // Cozy warm tungsten-amber backdrop spotlight pool behind the character & under the 3 felt pendant lamps
  // Gives dark hair/clothes clean tonal separation while keeping the overall studio rich, dark & never washed out!
  float centerPool = exp(-sq(vLocalPos.x / 2.25) - sq((y - 1.28) / 1.95)) * (1.0 - upF * 0.62) * smoothstep(0.6, -1.5, vLocalPos.z);
  col += vec3(0.044, 0.032, 0.023) * centerPool;
  float lampWash = (exp(-sq((vLocalPos.x + 0.88) / 0.78) - sq((y - 1.82) / 0.85))
                  + exp(-sq(vLocalPos.x / 0.88) - sq((y - 1.98) / 0.92))
                  + exp(-sq((vLocalPos.x - 0.88) / 0.78) - sq((y - 1.82) / 0.85)))
                 * (1.0 - upF * 0.72) * smoothstep(0.1, -1.6, vLocalPos.z);
  col += vec3(0.068, 0.045, 0.020) * lampWash;

  // Warm ambient bounce on the dark felt tabletop floor right around the warm lit mat & flanking props
  float floorBounce = exp(-sq((r - 1.65) / 1.15)) * upF;
  col += vec3(0.024, 0.018, 0.013) * floorBounce;

  // Authentic triplanar needle-felted dark wool heather fibers & subtle warm-oat raw wool flecks
  float wool = feltTriplanar(vLocalPos * 1.25, wn);
  float microFuzz = evn2(vLocalPos.xz * 32.0 + vec2(vLocalPos.y * 32.0)) - 0.5;
  float heatherFleck = smoothstep(0.79, 0.95, evn2(vLocalPos.xy * 46.0 + vec2(vLocalPos.z * 38.0)));
  col *= 1.0 + ((wool - 0.52) * 0.28 + microFuzz * 0.06) * (0.45 + 0.55 * detailFade);
  col += vec3(0.022, 0.018, 0.014) * heatherFleck * (0.28 + 0.72 * detailFade) * (0.35 + 0.65 * centerPool + 0.45 * floorBounce);

  // Soft plush wool velvet grazing glow along the curved cove transition
  float coveBend = smoothstep(0.10, 0.55, upF) * smoothstep(0.95, 0.45, upF);
  col += vec3(0.008, 0.007, 0.006) * coveBend;

  // Cozy grounded drop-shadow immediately around the two-tier felt stage mat (r = 1.52..2.26m)
  float matDropAO = mix(0.28, 1.0, smoothstep(1.52, 2.26, r));
  col *= mix(1.0, matDropAO, upF);

  // Gentle floor contact shadow under flanking props (speakers, floor cushions & wooden arch feet)
  float spkL = exp(-sq(length(vLocalPos.xz - vec2(-1.34, -1.78)) / 0.54));
  float spkR = exp(-sq(length(vLocalPos.xz - vec2( 1.34, -1.78)) / 0.54));
  float poufL = exp(-sq(length(vLocalPos.xz - vec2(-1.68, -1.04)) / 0.36));
  float yarnR = exp(-sq(length(vLocalPos.xz - vec2( 1.68, -1.06)) / 0.35));
  float footL = exp(-sq(length(vLocalPos.xz - vec2(-1.46, -2.18)) / 0.28));
  float footR = exp(-sq(length(vLocalPos.xz - vec2( 1.46, -2.18)) / 0.28));
  float propAO = clamp((spkL + spkR) * 0.52 + (poufL + yarnR) * 0.44 + (footL + footR) * 0.38, 0.0, 0.65);
  col *= mix(1.0, 1.0 - propAO, upF);

  // Seamless blend to zenith color above y = 5.4..8.8m
  col = mix(col, zenithCol, smoothstep(5.4, 8.8, y));

  // Soft cast shadow onto outer dark felt floor
  vec2 sh = evalPhysicalShadow(vWorldPos);
  float shAmt = clamp((sh.x * uShadowStr + sh.y * uContactStr * 0.45) * smoothstep(0.55, 0.0, y + 0.14) * upF, 0.0, 0.68);
  col *= 1.0 - shAmt * 0.58;

  col = stylizeStage(col, vLocalPos.xz * 0.55 + vec2(0.0, y * 0.22), 0.10, shAmt, 1.0);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
}

function buildFeltDeckFS(glsl) {
  return /* glsl */ `
uniform sampler2D tFeltDeck;
uniform float uScene;
uniform float uArt;
uniform vec3 uLight;
uniform vec3 uShadowCol;
uniform float uShadowStr;
uniform float uContactStr;
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec3 vN;
varying vec2 vUv;
${glsl.envNoise}
${glsl.shadowCommon}
${glsl.stylizeEnv}
${FELT_WOOL_GLSL}

void main() {
  vec3 n = normalize(vN);
  vec3 wn = normalize(vWorldN);
  vec3 v = vec3(0.0, 0.0, 1.0);
  float r = length(vLocalPos.xz);
  float y = vLocalPos.y;
  float ang = atan(vLocalPos.z, vLocalPos.x);
  float upF = clamp(wn.y, 0.0, 1.0);
  float ndv = max(0.0, dot(n, v));

  // Classify two-tier wool-felt mat bands:
  //   Upper stitched patchwork mat: y > -0.059
  //   Tucked seam groove:           -0.066 <= y <= -0.059
  //   Lower toasted-caramel coaster felt base: y < -0.066
  float isUpper = smoothstep(-0.063, -0.057, y);
  float seamDip = exp(-sq((y + 0.060) / 0.0065));

  // Triplanar real-time needle-felt micro fiber depth
  float wool = feltTriplanar(vLocalPos * 1.45, wn);
  float fineNep = evn2(vLocalPos.xz * 52.0 + vec2(y * 48.0)) - 0.5;

  // 1) Upper patchwork stitched felt mat top + pillowed outer wool rim
  vec2 deckUv = clamp(vec2(0.5 + vLocalPos.x / (1.48 * 2.0), 0.5 - vLocalPos.z / (1.48 * 2.0)), 0.002, 0.998);
  vec3 topTex = texture2D(tFeltDeck, deckUv).rgb;
  // Warm overhead studio pendant pool: richly lit center tapering gently at the mat's outer rim against the dark backdrop
  float centerWarm = mix(0.76, 1.00, exp(-sq(r / 1.46)));
  vec3 upperCol = topTex * centerWarm * vec3(1.01, 0.985, 0.945);

  // Pillowed cream wool rim with vertical blanket-stitch yarn loops on the upper mat side wall
  float sideMask = (1.0 - smoothstep(0.35, 0.85, upF)) * isUpper;
  if (sideMask > 0.001) {
    vec3 rimBase = vec3(0.84, 0.74, 0.60);
    // Vertical blanket-stitch yarn threads around perimeter (112 stitches matching Canvas2D top edge!)
    float stPhase = fract(ang * 112.0 / 6.2831853);
    float stThread = 1.0 - smoothstep(0.07, 0.16, abs(stPhase - 0.5));
    float stBand = smoothstep(-0.052, -0.044, y) * (1.0 - smoothstep(-0.006, -0.001, y));
    float stSh = 1.0 - smoothstep(0.11, 0.24, abs(stPhase - 0.54));
    vec3 rimCol = rimBase * (1.0 - stSh * stBand * 0.18);
    rimCol = mix(rimCol, vec3(0.94, 0.89, 0.80), stThread * stBand * 0.86);
    upperCol = mix(upperCol, rimCol, sideMask);
  }

  // 2) Lower thicker toasted-caramel wool coaster layer (r = 1.545m, y = -0.060..-0.140)
  vec3 caramelBase = vec3(0.505, 0.270, 0.142); // rich warm toasted-caramel merino felt
  // Subtle cream whip-stitch dashed band along mid-height of the lower coaster
  float lowerStitch = smoothstep(0.18, 0.45, sin(ang * 56.0)) * exp(-sq((y + 0.098) / 0.0075));
  vec3 lowerCol = mix(caramelBase, vec3(0.92, 0.85, 0.74), lowerStitch * 0.72 * (1.0 - upF * 0.7));
  // Grounded contact AO where the lower felt coaster meets the cyclorama floor at y = -0.140
  lowerCol *= mix(0.62, 1.0, smoothstep(-0.140, -0.092, y));

  vec3 col = mix(lowerCol, upperCol, isUpper);

  // Soft wrapped wool-felt diffuse lighting + subtle subsurface warmth on bevels
  vec3 keyW = normalize(vec3(-0.46, 0.72, 0.52));
  float ndl = dot(wn, keyW);
  float litWrap = clamp((ndl + 0.46) / 1.46, 0.0, 1.0);
  col *= mix(0.80, 1.05, litWrap);
  // Darken tucked seam groove between upper and lower felt tiers
  col *= 1.0 - seamDip * 0.26;
  // Add tactile 3D wool fiber variation
  col *= 1.0 + (wool - 0.52) * 0.135 + fineNep * 0.032;

  // Plush grazing wool-fuzz halo on rounded mat bevels
  float fuzzRim = pow(1.0 - ndv, 2.25) * (0.45 + 0.55 * litWrap);
  col += mix(col * 0.22, vec3(0.96, 0.90, 0.80), 0.36) * fuzzRim * (0.16 + 0.24 * (1.0 - upF));

  // Full height-relative physical shadow + cozy warm cocoa-umber contact shadow on the felt mat!
  vec2 sh = evalPhysicalShadow(vWorldPos);
  float recvMask = smoothstep(0.45, 0.88, upF) * isUpper;
  float shAmt = clamp((sh.x * uShadowStr + sh.y * uContactStr * (1.0 - sh.x * 0.28)) * 1.32 * recvMask, 0.0, 0.86);
  vec3 cocoaShadow = mix(col * vec3(0.48, 0.39, 0.34), vec3(0.14, 0.095, 0.072), 0.34);
  col = mix(col, cocoaShadow, shAmt * 0.90);

  vec3 styled = stylizeStage(col, vLocalPos.xz * 1.25, 0.03, shAmt, 0.0);
  col = mix(styled, col, 0.36);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
}

// Reusable wool-felt 3D prop shader:
//   uKind == 0: plush needle-felted wool (speakers, lampshades, pouf, pennants, yarn ties)
//   uKind == 1: chunky knitted / woven wool speaker grill fabric
//   uKind == 2: warm satin turned beechwood / craft wood (dowel arch, speaker feet, 4-hole buttons)
//   uKind == 3: warm frosted cotton-felt pendant lamp bulb (soft glowing core)
//   uKind == 4: hand-wound wool yarn ball (layered directional strand wrap ridges + plush fuzz)
function buildFeltPropFS(glsl) {
  return /* glsl */ `
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uEmissive;
uniform vec3 uLight;
uniform float uKind;
uniform float uGroundY;
uniform float uStitch; // >0.5 adds subtle stitched border ring along vUv
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec3 vN;
varying vec2 vUv;
${glsl.envNoise}
${glsl.stylizeEnv}
${FELT_WOOL_GLSL}

void main() {
  vec3 n = normalize(vN);
  vec3 wn = normalize(vWorldN);
  vec3 l = normalize(uLight);
  vec3 v = vec3(0.0, 0.0, 1.0);
  float ndl = dot(n, l);
  float ndv = max(0.0, dot(n, v));
  float upF = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);

  if (uKind > 2.5 && uKind < 3.5) {
    // 3: Warm frosted cotton-felt pendant lamp bulb (cozy warm tungsten glow, zero harsh neon!)
    float core = pow(ndv, 1.25);
    vec3 col = mix(uEmissive * 0.88, max(uEmissive * 1.08, vec3(1.0, 0.96, 0.86)), core * 0.55);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
    return;
  }

  // Wrapped velvety diffuse lighting (richer cozy lamp-lit contrast against dark studio backdrop)
  float litWrap = clamp((ndl + 0.36) / 1.36, 0.0, 1.0);
  float softTerm = smoothstep(0.04, 0.94, litWrap);
  vec3 col = mix(uColB * 0.76, uColA * 0.94, 0.18 + 0.82 * softTerm);
  col *= 0.86 + 0.18 * upF;

  if (uKind > 3.5) {
    // 4: Hand-wound wool yarn ball (overlapping multi-axis wrapped yarn coils + plush wool fibers)
    vec3 p = normalize(vLocalPos + vec3(1e-5));
    float a1 = dot(p, normalize(vec3(0.82, 0.42, 0.38)));
    float a2 = dot(p, normalize(vec3(-0.36, 0.86, 0.35)));
    float a3 = dot(p, normalize(vec3(0.32, -0.34, 0.88)));
    float band1 = 0.5 + 0.5 * sin(a1 * 58.0 + efbm2(p.yz * 6.0) * 1.4);
    float band2 = 0.5 + 0.5 * sin(a2 * 54.0 + efbm2(p.xz * 6.0) * 1.4);
    float band3 = 0.5 + 0.5 * sin(a3 * 52.0 + efbm2(p.xy * 6.0) * 1.4);
    float w1 = smoothstep(0.15, 0.65, abs(a2));
    float w2 = smoothstep(0.15, 0.65, abs(a3));
    float strands = mix(mix(band1, band2, w1 * 0.65), band3, w2 * 0.55);
    float wool = feltTriplanar(vWorldPos * 3.0, wn);
    col *= (0.86 + 0.22 * strands) * (0.94 + 0.12 * wool);
    float fuzz = pow(1.0 - ndv, 2.0) * (0.40 + 0.60 * softTerm);
    col += mix(uColA * 0.32, vec3(0.98, 0.92, 0.84), 0.44) * fuzz * 0.42;
  } else if (uKind > 1.5) {
    // 2: Warm satin turned beechwood / craft wood (natural straight-grained wood fibers, zero barber-pole spiral!)
    float rings = sin((vLocalPos.x * 36.0 + vLocalPos.z * 28.0 + efbm2(vec2(vLocalPos.x * 11.0, vLocalPos.y * 1.4)) * 2.2) * 3.14159);
    float grain = 0.5 + 0.5 * rings;
    float fine = evn2(vec2(vLocalPos.x * 48.0 + vLocalPos.z * 32.0, vLocalPos.y * 9.0)) - 0.5;
    col *= (0.94 + 0.09 * grain + fine * 0.028);
    vec3 h = normalize(l + v);
    float satin = pow(max(0.0, dot(n, h)), 18.0) * 0.14;
    col += vec3(0.98, 0.90, 0.78) * satin;
    float rim = pow(1.0 - ndv, 3.0) * 0.08 * upF;
    col += vec3(0.96, 0.88, 0.76) * rim;
  } else if (uKind > 0.5) {
    // 1: Chunky woven / knitted wool fabric speaker grill
    vec2 gUv = vUv * vec2(26.0, 26.0);
    float weaveX = 0.5 + 0.5 * sin(gUv.x * 6.28318);
    float weaveY = 0.5 + 0.5 * sin(gUv.y * 6.28318 + floor(gUv.x) * 3.14159);
    float knit = mix(weaveX, weaveY, 0.52);
    float wool = feltTriplanar(vWorldPos * 2.6, wn);
    col *= (0.85 + 0.24 * knit) * (0.94 + 0.12 * wool);
    float fuzz = pow(1.0 - ndv, 2.2) * (0.35 + 0.65 * softTerm);
    col += vec3(0.96, 0.90, 0.82) * fuzz * 0.16;
  } else {
    // 0: Plush needle-felted wool (multi-scale criss-cross fibers + velvet halo + optional stitch line at vUv.y == uStitch)
    float wool = feltTriplanar(vWorldPos * 2.35, wn);
    float fineNep = evn2(vWorldPos.xz * 48.0 + vec2(vWorldPos.y * 44.0)) - 0.5;
    col *= 1.0 + (wool - 0.52) * 0.165 + fineNep * 0.038;

    // Optional cream running-stitch accent band positioned cleanly at vUv.y == uStitch
    if (uStitch > 0.01) {
      float band = exp(-sq((vUv.y - uStitch) / 0.018));
      float dash = smoothstep(0.08, 0.42, sin(vUv.x * 6.28318 * 24.0));
      vec3 stitchYarn = (uColA.r > 0.80 && uColA.g > 0.72) ? vec3(0.74, 0.36, 0.24) : vec3(0.96, 0.91, 0.82);
      col = mix(col, stitchYarn, band * dash * 0.86);
    }

    // Lush warm wool-fuzz grazing rim halo (signature stop-motion felt tactile read!)
    float fuzz = pow(1.0 - ndv, 2.0) * (0.38 + 0.62 * softTerm);
    vec3 fuzzCol = mix(uColA * 1.15 + vec3(0.08, 0.06, 0.04), vec3(0.98, 0.93, 0.84), 0.44);
    col += fuzzCol * fuzz * 0.38;
  }

  // Cozy grounded contact AO near floor elevation
  float hAbove = max(0.0, vWorldPos.y - uGroundY);
  col *= mix(0.68, 1.0, smoothstep(0.0, 0.15, hAbove));

  col = stylizeStage(col, vWorldPos.xz * 1.4 + vec2(0.0, vWorldPos.y * 0.9), 0.06, 0.0, 0.0);
  col += uEmissive;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
}

// Translucent wispy wool-fuzz outer silhouette shell for hero felt props (name: 'stage-fx', zero worldFill anchor needed).
const FELT_FUZZ_VS = /* glsl */ `
uniform float uInflate;
varying vec3 vN;
varying vec3 vViewDir;
varying vec3 vWorldPos;
void main() {
  vec3 pos = position + normalize(normal) * uInflate;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vec4 mv = viewMatrix * wp;
  vWorldPos = wp.xyz;
  vN = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

function buildFeltFuzzFS(glsl) {
  return /* glsl */ `
uniform vec3 uFuzzCol;
uniform float uOpacity;
varying vec3 vN;
varying vec3 vViewDir;
varying vec3 vWorldPos;
${glsl.envNoise}
void main() {
  float ndv = abs(dot(normalize(vN), normalize(vViewDir)));
  // Concentrates airy wispy wool fibers strictly along the grazing silhouette edge
  float rim = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.15) * smoothstep(0.0, 0.18, ndv + 0.06);
  float wispA = evn2(vWorldPos.xy * 68.0 + vec2(vWorldPos.z * 54.0));
  float wispB = evn2(vWorldPos.yz * 96.0 - vec2(vWorldPos.x * 62.0));
  float tufts = smoothstep(0.26, 0.86, wispA * 0.55 + wispB * 0.45);
  float alpha = rim * (0.45 + 0.55 * tufts) * uOpacity;
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(uFuzzCol, alpha);
  #include <colorspace_fragment>
}
`;
}

// ---------------------------------------------------------------------------
// Soft Pillowed & Turned Craft Geometry Builders
// ---------------------------------------------------------------------------

// Seamless rounded pillowed cushion box: smooth analytical SDF normals (zero edge creases) + clean face UVs!
function makePillowedBoxGeo(THREE, w, h, d, r, segs = 10) {
  const radius = Math.min(r, w * 0.46, h * 0.46, d * 0.46);
  const geo = new THREE.BoxGeometry(w, h, d, segs, segs, segs);
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const hx = Math.max(0.0005, w * 0.5 - radius);
  const hy = Math.max(0.0005, h * 0.5 - radius);
  const hz = Math.max(0.0005, d * 0.5 - radius);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const cx = Math.max(-hx, Math.min(hx, x));
    const cy = Math.max(-hy, Math.min(hy, y));
    const cz = Math.max(-hz, Math.min(hz, z));
    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    const len = Math.hypot(dx, dy, dz) || 1;
    const nx = dx / len;
    const ny = dy / len;
    const nz = dz / len;
    pos.setXYZ(i, cx + nx * radius, cy + ny * radius, cz + nz * radius);
    nor.setXYZ(i, nx, ny, nz);
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
  geo.computeBoundingSphere();
  return geo;
}

// Two-tier plush hand-cut wool-felt stage mat (flush top at y = -0.0012, lower caramel coaster grounded at y = -0.140).
function makeFeltDeckGeo(THREE) {
  const pts = [
    new THREE.Vector2(1.538, -0.140),
    new THREE.Vector2(1.548, -0.126),
    new THREE.Vector2(1.552, -0.100),
    new THREE.Vector2(1.546, -0.076),
    new THREE.Vector2(1.528, -0.064),
    new THREE.Vector2(1.454, -0.062),
    new THREE.Vector2(1.456, -0.056),
    new THREE.Vector2(1.482, -0.046),
    new THREE.Vector2(1.488, -0.028),
    new THREE.Vector2(1.480, -0.012),
    new THREE.Vector2(1.462, -0.003),
    new THREE.Vector2(1.438, -0.0012),
    new THREE.Vector2(1.04,  -0.0012),
    new THREE.Vector2(0.54,  -0.0012),
    new THREE.Vector2(0.0,   -0.0012),
  ];
  const geo = new THREE.LatheGeometry(pts, 96);
  geo.computeVertexNormals();
  return geo;
}

// Solid double-walled bell-shaped wool-felt pendant lampshade (zero backface holes from any orbit angle).
function makeFeltLampShadeGeo(THREE) {
  const pts = [
    // Inner bell cavity (top -> down => inward normals)
    new THREE.Vector2(0.024, 0.165),
    new THREE.Vector2(0.052, 0.148),
    new THREE.Vector2(0.098, 0.108),
    new THREE.Vector2(0.144, 0.050),
    new THREE.Vector2(0.164, 0.008),
    // Soft rolled wool felt hem
    new THREE.Vector2(0.172, -0.005),
    new THREE.Vector2(0.184, 0.004),
    // Outer plush bell dome (bottom -> up => outward normals)
    new THREE.Vector2(0.176, 0.036),
    new THREE.Vector2(0.152, 0.088),
    new THREE.Vector2(0.108, 0.142),
    new THREE.Vector2(0.056, 0.178),
    new THREE.Vector2(0.034, 0.184),
    new THREE.Vector2(0.024, 0.175),
  ];
  const geo = new THREE.LatheGeometry(pts, 36);
  geo.computeVertexNormals();
  return geo;
}

// Plump stitched wool-felt floor pouf / cushion stool (rounded top & bottom bevels).
function makeFeltPoufGeo(THREE, radius = 0.27, height = 0.22) {
  const r = radius;
  const h = height;
  const pts = [
    new THREE.Vector2(0.0,      0.0),
    new THREE.Vector2(r * 0.82, 0.0),
    new THREE.Vector2(r * 0.96, h * 0.14),
    new THREE.Vector2(r * 1.02, h * 0.42),
    new THREE.Vector2(r * 1.01, h * 0.64),
    new THREE.Vector2(r * 0.93, h * 0.86),
    new THREE.Vector2(r * 0.72, h * 0.98),
    new THREE.Vector2(r * 0.28, h * 1.02),
    new THREE.Vector2(r * 0.08, h * 0.95), // tiny button tuft dimple at center!
    new THREE.Vector2(0.0,      h * 0.93),
  ];
  const geo = new THREE.LatheGeometry(pts, 36);
  geo.computeVertexNormals();
  return geo;
}

// Turned beechwood 4-hole craft button with concave dish & stitched cream X-yarn!
function makeCraftButton(THREE, radius, woodMat, holeMat, yarnMat) {
  const g = new THREE.Group();
  const r = radius;
  const t = radius * 0.26;
  const pts = [
    new THREE.Vector2(0.0,      -t * 0.45),
    new THREE.Vector2(r * 0.84, -t * 0.45),
    new THREE.Vector2(r * 1.00, -t * 0.18),
    new THREE.Vector2(r * 1.00,  t * 0.22),
    new THREE.Vector2(r * 0.88,  t * 0.50),
    new THREE.Vector2(r * 0.74,  t * 0.50),
    new THREE.Vector2(r * 0.64,  t * 0.30),
    new THREE.Vector2(0.0,       t * 0.26),
  ];
  const discGeo = new THREE.LatheGeometry(pts, 28);
  discGeo.computeVertexNormals();
  const disc = new THREE.Mesh(discGeo, woodMat);
  // Orient button face along +Z
  disc.rotation.x = Math.PI * 0.5;
  g.add(disc);

  // 4 recessed dark stitch holes
  const hOff = r * 0.22;
  const hRad = r * 0.095;
  const holeGeo = new THREE.CylinderGeometry(hRad, hRad, t * 0.22, 10);
  holeGeo.rotateX(Math.PI * 0.5);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const hole = new THREE.Mesh(holeGeo, holeMat);
    hole.position.set(sx * hOff, sy * hOff, t * 0.28);
    g.add(hole);
  }

  // Cute crossed cream wool-yarn X stitch tying the button on!
  const stitchLen = Math.hypot(hOff * 2, hOff * 2);
  const stitchGeo = new THREE.CylinderGeometry(r * 0.055, r * 0.055, stitchLen, 8);
  for (const rotZ of [Math.PI * 0.25, -Math.PI * 0.25]) {
    const thread = new THREE.Mesh(stitchGeo, yarnMat);
    thread.rotation.z = rotZ;
    thread.position.set(0, 0, t * 0.36);
    g.add(thread);
  }
  return g;
}

// Plump hand-stitched wool-felt mini speaker cabinet with knitted face grill & wooden button woofer!
function makeFeltSpeaker(THREE, opts) {
  const {
    w, h, d,
    bodyMat, trimMat, grillMat, ringMat, woodMat, holeMat, yarnMat, fuzzMat,
    tweeter = true,
  } = opts;
  const g = new THREE.Group();
  const footH = 0.042;

  // 4 stubby turned beechwood feet
  const footGeo = new THREE.CylinderGeometry(0.026, 0.022, footH, 12);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(footGeo, woodMat);
      foot.position.set(sx * (w * 0.34), footH * 0.5, sz * (d * 0.30));
      g.add(foot);
    }
  }

  // Plump pillowed wool-felt cabinet body
  const bodyGeo = makePillowedBoxGeo(THREE, w, h, d, Math.min(w, h, d) * 0.16, 10);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = footH + h * 0.5;
  g.add(body);

  // Subtle translucent wool-fuzz silhouette shell wrapping the cabinet
  if (fuzzMat) {
    const fuzz = new THREE.Mesh(bodyGeo, fuzzMat);
    fuzz.position.copy(body.position);
    fuzz.renderOrder = 4;
    g.add(fuzz);
  }

  // Front knitted wool-fabric acoustic grill panel (pillowed inset frame)
  const grillW = w * 0.78;
  const grillH = h * 0.78;
  const grill = new THREE.Mesh(
    makePillowedBoxGeo(THREE, grillW, grillH, 0.036, 0.014, 6),
    grillMat,
  );
  grill.position.set(0, footH + h * 0.5, d * 0.5 - 0.008);
  g.add(grill);

  // Stitched cream wool front bezel trim
  const bezel = new THREE.Mesh(
    new THREE.TorusGeometry(Math.min(w, h) * 0.255, 0.020, 12, 32),
    ringMat,
  );
  const wooferY = footH + (tweeter ? h * 0.36 : h * 0.50);
  bezel.position.set(0, wooferY, d * 0.5 + 0.012);
  g.add(bezel);

  // Soft recessed felt woofer dish
  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(Math.min(w, h) * 0.235, Math.min(w, h) * 0.17, 0.022, 28),
    trimMat,
  );
  dish.rotation.x = Math.PI * 0.5;
  dish.position.set(0, wooferY, d * 0.5 + 0.006);
  g.add(dish);

  // Charming 4-hole beechwood craft button as the woofer center cap!
  const btn = makeCraftButton(THREE, Math.min(w, h) * 0.105, woodMat, holeMat, yarnMat);
  btn.position.set(0, wooferY, d * 0.5 + 0.020);
  g.add(btn);

  if (tweeter) {
    const twY = footH + h * 0.75;
    const twRing = new THREE.Mesh(
      new THREE.TorusGeometry(Math.min(w, h) * 0.105, 0.014, 10, 24),
      yarnMat,
    );
    twRing.position.set(0, twY, d * 0.5 + 0.012);
    g.add(twRing);

    const twCap = new THREE.Mesh(
      new THREE.SphereGeometry(Math.min(w, h) * 0.068, 16, 12),
      woodMat,
    );
    twCap.scale.set(1, 1, 0.55);
    twCap.position.set(0, twY, d * 0.5 + 0.014);
    g.add(twCap);
  }

  return g;
}

// ---------------------------------------------------------------------------
// Main Stage Factory Export (called by site/photo-stages.js)
// ---------------------------------------------------------------------------
export function createFeltStage({
  THREE,
  STAGE_VS,
  sharedUniforms,
  glsl,
  registerMat,
  makeSeamlessBowlGeo,
  mkBeamMat,
  mkHaloMat,
}) {
  const feltPropFS = buildFeltPropFS(glsl);
  const feltFuzzFS = buildFeltFuzzFS(glsl);

  const mkStageMat = (fragmentShader, extraUniforms = {}) => {
    const mat = new THREE.ShaderMaterial({
      name: 'photo-arch',
      side: THREE.FrontSide,
      vertexShader: STAGE_VS,
      fragmentShader,
      defines: { ART_STYLE: 0 },
      uniforms: { ...sharedUniforms, ...extraUniforms },
    });
    registerMat(mat);
    return mat;
  };

  const mkFeltMat = (colA, colB, { emissive = [0, 0, 0], kind = 0, groundY = -0.14, stitch = 0 } = {}) => {
    const mat = new THREE.ShaderMaterial({
      name: 'photo-arch',
      side: THREE.FrontSide,
      vertexShader: STAGE_VS,
      fragmentShader: feltPropFS,
      defines: { ART_STYLE: 0 },
      uniforms: {
        ...sharedUniforms,
        uColA: { value: new THREE.Vector3(...colA) },
        uColB: { value: new THREE.Vector3(...colB) },
        uEmissive: { value: new THREE.Vector3(...emissive) },
        uKind: { value: kind },
        uGroundY: { value: groundY },
        uStitch: { value: stitch },
      },
    });
    registerMat(mat);
    return mat;
  };

  const mkFuzzMat = (col, inflate = 0.013, opacity = 0.42) => new THREE.ShaderMaterial({
    name: 'stage-fx',
    vertexShader: FELT_FUZZ_VS,
    fragmentShader: feltFuzzFS,
    uniforms: {
      uFuzzCol: { value: new THREE.Vector3(...col) },
      uInflate: { value: inflate },
      uOpacity: { value: opacity },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const feltGroup = new THREE.Group();
  feltGroup.name = 'DisplayStage · felt-stage';

  const floorY = -0.14;
  const feltDeckTex = getFeltDeckTexture(THREE);

  // 1) Seamless warm oatmeal-cream wool-felt cyclorama bowl (inward FrontSide, zero horizon seam!)
  const feltBowl = new THREE.Mesh(
    makeSeamlessBowlGeo(THREE, floorY, 3.35, 2.75, 9.20, 84, 26),
    mkStageMat(buildFeltBowlFS(glsl)),
  );
  feltGroup.add(feltBowl);

  // 2) Flush-top two-tier hand-stitched patchwork wool-felt dance mat (y = -0.0012, r = 1.48m)
  const feltDeck = new THREE.Mesh(
    makeFeltDeckGeo(THREE),
    mkStageMat(buildFeltDeckFS(glsl), { tFeltDeck: { value: feltDeckTex } }),
  );
  feltDeck.userData.__propOccluder = true;
  feltGroup.add(feltDeck);

  // Curated warm Morandi needle-felted wool & craft wood material palette (linear RGB)
  const woodLightMat   = mkFeltMat([0.64, 0.42, 0.24], [0.36, 0.21, 0.11], { kind: 2, groundY: floorY });
  const woodDarkMat    = mkFeltMat([0.22, 0.13, 0.08], [0.10, 0.06, 0.04], { kind: 2, groundY: floorY });
  const creamFeltMat   = mkFeltMat([0.88, 0.80, 0.66], [0.60, 0.50, 0.39], { kind: 0, groundY: floorY });
  const creamStitchMat = mkFeltMat([0.88, 0.80, 0.66], [0.60, 0.50, 0.39], { kind: 0, groundY: floorY, stitch: 0.58 });
  const sageFeltMat    = mkFeltMat([0.34, 0.48, 0.37], [0.19, 0.29, 0.22], { kind: 0, groundY: floorY });
  const sageStitchMat  = mkFeltMat([0.34, 0.48, 0.37], [0.19, 0.29, 0.22], { kind: 0, groundY: floorY, stitch: 0.58 });
  const terraFeltMat   = mkFeltMat([0.68, 0.29, 0.18], [0.40, 0.15, 0.09], { kind: 0, groundY: floorY });
  const terraStitchMat = mkFeltMat([0.68, 0.29, 0.18], [0.40, 0.15, 0.09], { kind: 0, groundY: floorY, stitch: 0.58 });
  const mustardFeltMat = mkFeltMat([0.75, 0.52, 0.19], [0.46, 0.29, 0.09], { kind: 0, groundY: floorY });
  const slateFeltMat   = mkFeltMat([0.31, 0.44, 0.56], [0.17, 0.26, 0.36], { kind: 0, groundY: floorY });
  const slateStitchMat = mkFeltMat([0.31, 0.44, 0.56], [0.17, 0.26, 0.36], { kind: 0, groundY: floorY, stitch: 0.44 });
  const knitCreamMat   = mkFeltMat([0.82, 0.74, 0.61], [0.55, 0.46, 0.36], { kind: 1, groundY: floorY });
  const darkFeltDish   = mkFeltMat([0.22, 0.18, 0.15], [0.11, 0.09, 0.08], { kind: 0, groundY: floorY });
  const bulbMat        = mkFeltMat([1, 1, 1], [1, 1, 1], { emissive: [1.30, 0.98, 0.56], kind: 3 });

  const yarnMustardMat = mkFeltMat([0.78, 0.54, 0.20], [0.48, 0.30, 0.10], { kind: 4, groundY: floorY });
  const yarnTerraMat   = mkFeltMat([0.70, 0.30, 0.19], [0.42, 0.15, 0.09], { kind: 4, groundY: floorY });
  const yarnSlateMat   = mkFeltMat([0.32, 0.46, 0.59], [0.18, 0.27, 0.38], { kind: 4, groundY: floorY });
  const yarnSageMat    = mkFeltMat([0.35, 0.50, 0.39], [0.20, 0.30, 0.23], { kind: 4, groundY: floorY });
  const yarnCreamMat   = mkFeltMat([0.90, 0.83, 0.70], [0.64, 0.54, 0.43], { kind: 4, groundY: floorY });

  const fuzzCream = mkFuzzMat([0.97, 0.91, 0.81], 0.015, 0.42);
  const fuzzSage  = mkFuzzMat([0.64, 0.76, 0.66], 0.015, 0.42);
  const fuzzTerra = mkFuzzMat([0.90, 0.58, 0.46], 0.015, 0.42);
  const fuzzSlate = mkFuzzMat([0.60, 0.72, 0.82], 0.014, 0.40);
  const fuzzMust  = mkFuzzMat([0.92, 0.76, 0.44], 0.014, 0.40);

  // 3) Overhead Turned Birchwood Dowel Arch + Subtle Pastel Felt Pennants + 3 Plump Wool-Felt Pendant Lamps
  // Framed cleanly so both 16:9 wide and 3:4 portrait showcase the glowing felt pendant lamps & bunting above the figure!
  const archZ = -2.18;
  const archHalfW = 1.46;
  const barY = 2.42;
  const postH = barY - floorY + 0.11;

  for (const sx of [-1, 1]) {
    const px = sx * archHalfW;
    // Turned wooden upright post
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.052, postH, 16),
      woodLightMat,
    );
    post.position.set(px, floorY + postH * 0.5, archZ);
    feltGroup.add(post);

    // Cute rounded wooden finial sphere on post top
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 12), woodLightMat);
    finial.position.set(px, barY + 0.12, archZ);
    feltGroup.add(finial);

    // Grounded wooden turned base foot disc
    const baseFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.165, 0.048, 22), woodLightMat);
    baseFoot.position.set(px, floorY + 0.024, archZ);
    feltGroup.add(baseFoot);

    // Warm terracotta wool-yarn wrap binding where crossbar meets upright post
    const lash = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.018, 10, 20), terraFeltMat);
    lash.position.set(px, barY, archZ);
    lash.rotation.y = Math.PI * 0.25;
    feltGroup.add(lash);
  }

  // Horizontal birchwood dowel crossbar spanning cleanly above all portrait & landscape frames
  const barLen = archHalfW * 2 + 0.34;
  const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.040, barLen, 16), woodLightMat);
  crossBar.rotation.z = Math.PI * 0.5;
  crossBar.position.set(0, barY, archZ);
  feltGroup.add(crossBar);
  for (const sx of [-1, 1]) {
    const endCap = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 10), woodLightMat);
    endCap.position.set(sx * (barLen * 0.5), barY, archZ);
    feltGroup.add(endCap);
  }

  // Delicate sagging cotton cord + 7 small pastel felt pennants strung high along the upper crossbar
  const buntingPts = [];
  const buntingSpan = archHalfW - 0.08;
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const x = -buntingSpan + t * buntingSpan * 2;
    const sag = Math.sin(t * Math.PI) * 0.16;
    buntingPts.push(new THREE.Vector3(x, barY - 0.04 - sag, archZ + 0.045));
  }
  const cordCurve = new THREE.CatmullRomCurve3(buntingPts);
  const buntingCord = new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 28, 0.008, 6, false), creamFeltMat);
  feltGroup.add(buntingCord);

  const pennantMats = [terraFeltMat, mustardFeltMat, sageFeltMat, creamFeltMat, slateFeltMat, terraFeltMat, mustardFeltMat];
  const pennantShape = new THREE.Shape();
  pennantShape.moveTo(-0.085, 0.0);
  pennantShape.lineTo(0.085, 0.0);
  pennantShape.quadraticCurveTo(0.03, -0.15, 0.0, -0.195);
  pennantShape.quadraticCurveTo(-0.03, -0.15, -0.085, 0.0);
  const pennantGeo = new THREE.ExtrudeGeometry(pennantShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  pennantGeo.translate(0, 0, -0.006);
  for (let i = 0; i < 7; i++) {
    const t = (i + 1) / 8;
    const pt = cordCurve.getPoint(t);
    const tan = cordCurve.getTangent(t);
    const flag = new THREE.Mesh(pennantGeo, pennantMats[i % pennantMats.length]);
    flag.position.copy(pt);
    flag.rotation.z = Math.atan2(tan.y, tan.x);
    feltGroup.add(flag);
  }

  // 3 Plump Bell-Shaped Wool-Felt Pendant Lamps with warm frosted bulbs & gentle cozy downward light pools
  const shadeGeo = makeFeltLampShadeGeo(THREE);
  const warmHaloMat = mkHaloMat([1.18, 0.84, 0.42], 0.46);
  const pendantSpecs = [
    { x: -0.88, y: 1.94, mat: terraStitchMat, fuzz: fuzzTerra, seed: 1.1 },
    { x:  0.00, y: 2.08, mat: creamStitchMat, fuzz: fuzzCream, seed: 2.7 },
    { x:  0.88, y: 1.94, mat: sageStitchMat,  fuzz: fuzzSage,  seed: 4.3 },
  ];
  for (const p of pendantSpecs) {
    const cordTopY = barY;
    const cordBotY = p.y + 0.18;
    const cordLen = Math.max(0.1, cordTopY - cordBotY);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, cordLen, 8), creamFeltMat);
    cord.position.set(p.x, cordBotY + cordLen * 0.5, archZ);
    feltGroup.add(cord);

    // Small turned beechwood socket bead atop the wool lampshade
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 10), woodLightMat);
    bead.scale.set(1.0, 1.15, 1.0);
    bead.position.set(p.x, p.y + 0.20, archZ);
    feltGroup.add(bead);

    // Plump wool-felt bell lampshade + wispy fuzz halo shell
    const shade = new THREE.Mesh(shadeGeo, p.mat);
    shade.position.set(p.x, p.y, archZ);
    feltGroup.add(shade);

    const shadeFuzz = new THREE.Mesh(shadeGeo, p.fuzz);
    shadeFuzz.position.copy(shade.position);
    shadeFuzz.renderOrder = 4;
    feltGroup.add(shadeFuzz);

    // Cozy warm glowing frosted bulb tucked inside bell skirt
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.056, 16, 12), bulbMat);
    bulb.position.set(p.x, p.y + 0.032, archZ);
    feltGroup.add(bulb);

    const bulbHalo = new THREE.Mesh(new THREE.SphereGeometry(0.118, 14, 10), warmHaloMat);
    bulbHalo.position.set(p.x, p.y + 0.012, archZ);
    bulbHalo.renderOrder = 5;
    feltGroup.add(bulbHalo);

    // Ultra-soft warm studio wash cone from each pendant lamp (delicate, zero harsh edges)
    const beamStart = new THREE.Vector3(p.x, p.y + 0.01, archZ);
    const beamEnd = new THREE.Vector3(p.x * 0.72, floorY, archZ + 0.65);
    const beamDir = new THREE.Vector3().subVectors(beamEnd, beamStart);
    const beamLen = beamDir.length();
    const beamGeo = new THREE.CylinderGeometry(0.14, 0.88, beamLen, 22, 1, true);
    const beamMesh = new THREE.Mesh(beamGeo, mkBeamMat([1.05, 0.82, 0.48], 0.078, p.seed));
    beamMesh.position.copy(beamStart).addScaledVector(beamDir, 0.5);
    beamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), beamDir.clone().normalize());
    beamMesh.renderOrder = 6;
    feltGroup.add(beamMesh);
  }

  // 4) Flanking Hand-Stitched Pillowed Wool-Felt Mini Speakers (Left & Right Rear Flanks)
  // Left Speaker Stack (Sage main cabinet + skewed Honey Mustard mini upper monitor)
  const leftSpeakerCluster = new THREE.Group();
  leftSpeakerCluster.position.set(-1.34, floorY, -1.78);
  leftSpeakerCluster.rotation.y = 0.46;
  const spkL = makeFeltSpeaker(THREE, {
    w: 0.54, h: 0.56, d: 0.40,
    bodyMat: sageFeltMat,
    trimMat: darkFeltDish,
    grillMat: knitCreamMat,
    ringMat: creamFeltMat,
    woodMat: woodLightMat,
    holeMat: woodDarkMat,
    yarnMat: terraFeltMat,
    fuzzMat: fuzzSage,
    tweeter: true,
  });
  leftSpeakerCluster.add(spkL);

  const spkLTop = makeFeltSpeaker(THREE, {
    w: 0.36, h: 0.34, d: 0.30,
    bodyMat: mustardFeltMat,
    trimMat: darkFeltDish,
    grillMat: knitCreamMat,
    ringMat: creamFeltMat,
    woodMat: woodLightMat,
    holeMat: woodDarkMat,
    yarnMat: sageFeltMat,
    fuzzMat: fuzzMust,
    tweeter: false,
  });
  spkLTop.position.set(0.02, 0.59, -0.02);
  spkLTop.rotation.y = -0.18;
  leftSpeakerCluster.add(spkLTop);
  feltGroup.add(leftSpeakerCluster);

  // Right Speaker (Terracotta main cabinet + plump Slate-Blue wool yarn ball resting on top!)
  const rightSpeakerCluster = new THREE.Group();
  rightSpeakerCluster.position.set(1.34, floorY, -1.78);
  rightSpeakerCluster.rotation.y = -0.46;
  const spkR = makeFeltSpeaker(THREE, {
    w: 0.54, h: 0.56, d: 0.40,
    bodyMat: terraFeltMat,
    trimMat: darkFeltDish,
    grillMat: knitCreamMat,
    ringMat: sageFeltMat,
    woodMat: woodLightMat,
    holeMat: woodDarkMat,
    yarnMat: creamFeltMat,
    fuzzMat: fuzzTerra,
    tweeter: true,
  });
  rightSpeakerCluster.add(spkR);

  // Plump hand-wound slate-blue wool yarn ball perched on top of the right speaker
  const topBallGeo = new THREE.SphereGeometry(0.145, 24, 18);
  const topBall = new THREE.Mesh(topBallGeo, yarnSlateMat);
  topBall.scale.set(1.04, 0.94, 1.02);
  topBall.position.set(-0.04, 0.59 + 0.135, 0.01);
  rightSpeakerCluster.add(topBall);
  const topBallFuzz = new THREE.Mesh(topBallGeo, fuzzSlate);
  topBallFuzz.scale.copy(topBall.scale);
  topBallFuzz.position.copy(topBall.position);
  topBallFuzz.renderOrder = 4;
  rightSpeakerCluster.add(topBallFuzz);

  // Tiny tucked pair of miniature wooden knitting needles peeking out of the yarn ball!
  for (const [rx, rz, ox] of [[0.35, -0.42, 0.03], [0.22, -0.62, -0.02]]) {
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.006, 0.42, 8), woodLightMat);
    needle.position.set(-0.04 + ox, 0.59 + 0.17, 0.01);
    needle.rotation.set(rx, 0.15, rz);
    rightSpeakerCluster.add(needle);
    const tipBead = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), creamFeltMat);
    tipBead.position.set(0, 0.21, 0);
    needle.add(tipBead);
  }
  feltGroup.add(rightSpeakerCluster);

  // 5) Cozy Outer Ground Flank Craft Accents (Clean, low-profile, outside r = 1.95m — zero view obstruction!)
  // Left Flank: Stitched dusty-slate felt cushion pouf + center wooden tuft button + small cream yarn ball
  const poufGroup = new THREE.Group();
  poufGroup.position.set(-1.68, floorY, -1.04);
  const poufGeo = makeFeltPoufGeo(THREE, 0.27, 0.21);
  const poufMesh = new THREE.Mesh(poufGeo, slateStitchMat);
  poufGroup.add(poufMesh);
  const poufFuzz = new THREE.Mesh(poufGeo, fuzzSlate);
  poufFuzz.renderOrder = 4;
  poufGroup.add(poufFuzz);
  const poufBtn = makeCraftButton(THREE, 0.048, woodLightMat, woodDarkMat, creamFeltMat);
  poufBtn.rotation.x = -Math.PI * 0.5;
  poufBtn.position.set(0, 0.20, 0);
  poufGroup.add(poufBtn);

  const smallCreamBallGeo = new THREE.SphereGeometry(0.105, 22, 16);
  const smallCreamBall = new THREE.Mesh(smallCreamBallGeo, yarnCreamMat);
  smallCreamBall.scale.set(1.03, 0.94, 1.0);
  smallCreamBall.position.set(0.32, 0.098, 0.14);
  poufGroup.add(smallCreamBall);
  const smallCreamFuzz = new THREE.Mesh(smallCreamBallGeo, fuzzCream);
  smallCreamFuzz.scale.copy(smallCreamBall.scale);
  smallCreamFuzz.position.copy(smallCreamBall.position);
  smallCreamFuzz.renderOrder = 4;
  poufGroup.add(smallCreamFuzz);
  feltGroup.add(poufGroup);

  // Right Flank: Two plump wool yarn balls (terracotta & sage) + giant leaning beechwood 4-hole craft button
  const rightAccents = new THREE.Group();
  rightAccents.position.set(1.68, floorY, -1.06);

  const ballAGeo = new THREE.SphereGeometry(0.142, 24, 18);
  const ballA = new THREE.Mesh(ballAGeo, yarnTerraMat);
  ballA.scale.set(1.04, 0.93, 1.02);
  ballA.position.set(0.0, 0.132, 0.0);
  rightAccents.add(ballA);
  const ballAFuzz = new THREE.Mesh(ballAGeo, fuzzTerra);
  ballAFuzz.scale.copy(ballA.scale);
  ballAFuzz.position.copy(ballA.position);
  ballAFuzz.renderOrder = 4;
  rightAccents.add(ballAFuzz);

  const ballBGeo = new THREE.SphereGeometry(0.106, 22, 16);
  const ballB = new THREE.Mesh(ballBGeo, yarnSageMat);
  ballB.scale.set(1.02, 0.94, 1.04);
  ballB.position.set(-0.22, 0.098, 0.14);
  rightAccents.add(ballB);
  const ballBFuzz = new THREE.Mesh(ballBGeo, fuzzSage);
  ballBFuzz.scale.copy(ballB.scale);
  ballBFuzz.position.copy(ballB.position);
  ballBFuzz.renderOrder = 4;
  rightAccents.add(ballBFuzz);

  // Oversized turned beechwood 4-hole craft button leaning playfully near the yarn balls
  const bigBtn = makeCraftButton(THREE, 0.185, woodLightMat, woodDarkMat, creamFeltMat);
  bigBtn.position.set(0.14, 0.175, -0.24);
  bigBtn.rotation.set(-0.26, -0.68, 0.12);
  rightAccents.add(bigBtn);

  feltGroup.add(rightAccents);

  return feltGroup;
}
