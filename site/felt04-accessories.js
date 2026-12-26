// External 3D accessories for Next 04 independent mannequin:
//   1. Articulated 4-Style Classic Sneaker Suite (all synced 0 ms to Next 04's 4 materials:
//      wool-felt + matching-color 3D curly wool flyaways / flocked-suede / sculpt-clay / soft-wax):
//        - shell-toe    (Adidas Superstar: 3D 7-rib clamshell toe, flat cupsole, 3 slanted stripes)
//        - aj1-low      (Air Jordan 1 Low: grooved basketball cupsole, layered mudguard/quarter/check)
//        - puma-suede   (PUMA Suede B-Boy Classic: ribbed vulcanized bumper, sweeping Formstrip & FAT LACES)
//        - retro-runner (Bruce Lee Retro Runner: serrated shark-tooth outsole, EVA wedge & crossing stripes)
//   2. Full Next 03 12x12x5 3D Comic Expression System projected onto Next 04's sculpted face.

import * as THREE from './vendor/three.module.min.js';
import { oppositeGeometry } from './felt04/mannequin.js';
import { buildFaceRig, DEFAULT_FACE, normalizeFace } from './face-expr.js';
import {
  getNapTexture,
  FELT04_SHOE_STYLE_MAP,
  normalizeFelt04ShoeStyle,
  resolveFelt04ShoePalette,
} from './felt04-materials.js';

const V3 = THREE.Vector3;
const SN9 = Math.sin(Math.PI / 20);
const CS9 = Math.cos(Math.PI / 20);

function clamp(x, a = 0, b = 1) { return Math.max(a, Math.min(b, x)); }
function mix(a, b, t) { return a + (b - a) * t; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Convert local left-foot mm (fx, fy, fz) to Next 04 standing world mm (+X left).
function footLocalToWorldMm(fx, fy, fz) {
  return [131 + fx * CS9 + fz * SN9, fy, -fx * SN9 + fz * CS9];
}

// Smooth rounded athletic planform in local left-foot mm.
// `profile`: 'runner' | 'shell' | 'aj1' | 'suede'
function shoePlanPoint(a, expand = 0, profile = 'runner') {
  const ca = Math.cos(a), sa = Math.sin(a); // a=0 front (+Z), PI/2 lateral (+X), PI rear (-Z)
  const isShell = profile === 'shell';
  const isAj1 = profile === 'aj1';
  const isSuede = profile === 'suede';

  const rear = (isShell ? -70 : isSuede ? -70 : -69) - expand;
  const front = (isShell ? 216 : isAj1 ? 217 : isSuede ? 215 : 215) + expand;
  const midZ = 0.5 * (rear + front);
  const halfL = 0.5 * (front - rear);
  const fz = midZ + halfL * ca;

  // Width profile along z: fuller bulldog forefoot for Shell-Toe, sleek athletic for AJ1/Suede/Runner
  const extraFore = isShell ? 3.2 : isSuede ? 1.8 : isAj1 ? 1.2 : 0.0;
  const waistMed = (isShell ? 2.4 : 3.4) * Math.exp(-Math.pow((fz - 38) / 38, 2));
  const waistLat = (isShell ? 1.2 : 1.8) * Math.exp(-Math.pow((fz - 34) / 36, 2));
  const medW = mix(40.5, 56.5 + extraFore, smoothstep(-18, 128, fz)) - waistMed + expand;
  const latW = mix(41.5, 59.5 + extraFore, smoothstep(-18, 122, fz)) - waistLat + expand;

  const roundExp = isShell ? 0.72 : isSuede ? 0.76 : isAj1 ? 0.80 : 0.78;
  const sgn = sa < 0 ? -1 : 1;
  const roundS = sgn * Math.pow(Math.abs(sa), roundExp);
  const wSide = sa < 0 ? medW : latW;
  const toeShift = (isShell ? -5.0 : -6.8) * smoothstep(130, 210, fz);
  const fx = toeShift * (1 - Math.abs(sa)) + roundS * wSide;

  const collarH = mix(isSuede ? 84 : 89, isSuede ? 90 : 95, smoothstep(5, 52, fz));
  const vampSlope = mix(isSuede ? 75 : 80, isShell ? 46 : isAj1 ? 43 : 42, smoothstep(32, 145, fz));
  const toeDrop = mix(isShell ? 46 : 42, isShell ? 33 : isAj1 ? 29 : 28, smoothstep(145, 204, fz));
  let topY = fz < 45 ? collarH : (fz < 145 ? vampSlope : toeDrop);
  topY = mix(isShell ? 22 : 16, topY, Math.pow(clamp((front - fz) / 24, 0, 1), 0.36));
  topY = mix(18, topY, Math.pow(clamp((fz - rear) / 16, 0, 1), 0.36));

  // Cupsoles (Shell-Toe / AJ1 / PUMA Suede) sit dead flat on y=0 with only tiny 1.5mm toe roll!
  const rocker = profile === 'runner'
    ? 4.6 * Math.pow(clamp((fz - 184) / 34, 0, 1), 1.6)
    : 1.4 * Math.pow(clamp((fz - 196) / 24, 0, 1), 1.8);

  return { fx, fz, topY: topY + expand * 0.65, rocker, ca, sa };
}

// Append a closed 3D shoelace cord or flat woven B-Boy ribbon lace directly into vertex arrays.
// `halfW` = ribbon half-width perpendicular to curve along instep, `halfT` = half-thickness normal to instep.
function appendLaceRibbon(positions, locals, parts, indices, ptsLocal, halfW, halfT = halfW, segs = 10, radSegs = 8, partTag = 1) {
  const curve = new THREE.CatmullRomCurve3(ptsLocal.map(p => new V3(p[0], p[1], p[2])));
  const baseIdx = positions.length / 3;
  const pt = new V3(), tan = new V3(), upRef = new V3(0, 0.92, 0.39).normalize();
  const side = new V3(), norm = new V3();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = curve.getPointAt(t);
    curve.getTangentAt(t, tan).normalize();
    side.crossVectors(upRef, tan);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    else side.normalize();
    norm.crossVectors(tan, side).normalize();

    // Gentle tuck taper at eyelet tips
    const endTaper = (i === 0 || i === segs) ? 0.62 : 1.0;
    const hw = halfW * endTaper;
    const ht = halfT * endTaper;
    for (let j = 0; j < radSegs; j++) {
      const ang = (j / radSegs) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      // Superellipse-flattened ribbon cross-section for crisp real woven sneaker laces!
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.72) * hw;
      const sy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.85) * ht;
      pt.copy(c).addScaledVector(side, sx).addScaledVector(norm, sy);
      const [wx, wy, wz] = footLocalToWorldMm(pt.x, pt.y, pt.z);
      positions.push(wx, wy, wz);
      locals.push(pt.x, pt.y, pt.z);
      parts.push(partTag, 1.0);
    }
  }
  for (let i = 0; i < segs; i++) {
    const r0 = baseIdx + i * radSegs;
    const r1 = baseIdx + (i + 1) * radSegs;
    for (let j = 0; j < radSegs; j++) {
      const jn = (j + 1) % radSegs;
      indices.push(r0 + j, r1 + j, r0 + jn, r0 + jn, r1 + j, r1 + jn);
    }
  }
  const startPole = positions.length / 3;
  const p0 = curve.getPointAt(0);
  const [w0x, w0y, w0z] = footLocalToWorldMm(p0.x, p0.y, p0.z);
  positions.push(w0x, w0y, w0z); locals.push(p0.x, p0.y, p0.z); parts.push(partTag, 1.0);
  for (let j = 0; j < radSegs; j++) {
    const jn = (j + 1) % radSegs;
    indices.push(startPole, baseIdx + jn, baseIdx + j);
  }
  const endPole = positions.length / 3;
  const p1 = curve.getPointAt(1);
  const [w1x, w1y, w1z] = footLocalToWorldMm(p1.x, p1.y, p1.z);
  positions.push(w1x, w1y, w1z); locals.push(p1.x, p1.y, p1.z); parts.push(partTag, 1.0);
  const lastRow = baseIdx + segs * radSegs;
  for (let j = 0; j < radSegs; j++) {
    const jn = (j + 1) % radSegs;
    indices.push(endPole, lastRow + j, lastRow + jn);
  }
}

// Unified articulated left-shoe parametric geometry builder supporting all 4 classic silhouettes:
//   'retro-runner' | 'shell-toe' | 'aj1-low' | 'puma-suede'
// Exact local-foot mm attributes (`shoeLocal`, `shoeMeta`) enable razor-sharp per-pixel stripes,
// 3D shell-toe ribs, grooved basketball cupsoles, ribbed vulcanized toe bumpers & B-Boy fat laces!
export function buildLeftSneakerGeometry(styleId = 'retro-runner') {
  const style = normalizeFelt04ShoeStyle(styleId);
  const profile = style === 'shell-toe' ? 'shell'
    : style === 'aj1-low' ? 'aj1'
    : style === 'puma-suede' ? 'suede'
    : 'runner';
  const N = 88;

  const isRunner = style === 'retro-runner';
  const isShell = style === 'shell-toe';
  const isAj1 = style === 'aj1-low';
  const isSuede = style === 'puma-suede';

  const soleTopY = z => isRunner
    ? mix(6.8, 8.8, 1 - smoothstep(-35, 125, z))
    : isAj1 ? 8.5 : isShell ? 6.5 : 6.0;
  const wedgeTopY = z => isRunner
    ? mix(16.5, 24.5, 1 - smoothstep(-28, 128, z))
    : isShell ? 23.0 : isAj1 ? 24.0 : 25.0;

  const rings = [];
  const pushRing = (expandFn, yFn, vUpper = 0) => {
    const pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const baseP = shoePlanPoint(a, 0, profile);
      const exp = typeof expandFn === 'function' ? expandFn(baseP, a) : expandFn;
      const p = shoePlanPoint(a, exp, profile);
      const fy = yFn(p.fx, p.fz, p, a);
      pts.push({ fx: p.fx, fy, fz: p.fz, vUpper });
    }
    rings.push(pts);
  };

  // --- SOLE & CUPSOLE SIDEWALL RINGS (y = 0.0 flat ground contact!) ---
  pushRing(-5.0, (_x, _z, p) => Math.max(0, p.rocker), -0.38);

  if (isRunner) {
    pushRing(1.5, (_x, z, p) => {
      const tooth = (0.5 + 0.5 * Math.cos(z * 0.48)) * smoothstep(-60, -44, z) * (1 - smoothstep(186, 200, z));
      return Math.max(0, p.rocker + tooth * 2.0);
    }, -0.30);
    pushRing(2.3, (_x, z, p) => soleTopY(z) + p.rocker, -0.22);
    pushRing(2.5, (_x, z, p) => mix(soleTopY(z), wedgeTopY(z), 0.36) + p.rocker, -0.14);
    pushRing(1.7, (_x, z, p) => wedgeTopY(z) + p.rocker, -0.05);
    pushRing(0.4, (_x, z, p) => wedgeTopY(z) + 1.0 + p.rocker, 0.0);
  } else if (isAj1) {
    // Classic 1985 AJ1 Low flat basketball cupsole with real 3D recessed midsole stitch groove at y = 16.5 mm!
    pushRing(2.4, (_x, _z, p) => Math.max(0, p.rocker), -0.32);
    pushRing(2.8, (_x, z, p) => soleTopY(z) + p.rocker, -0.24);
    pushRing(2.7, (_x, _z, p) => 14.5 + p.rocker, -0.18);
    pushRing(1.7, (_x, _z, p) => 16.8 + p.rocker, -0.13); // recessed stitch channel!
    pushRing(2.6, (_x, _z, p) => 19.2 + p.rocker, -0.09);
    pushRing(2.4, (_x, z, p) => wedgeTopY(z) + p.rocker, -0.04);
    pushRing(0.5, (_x, z, p) => wedgeTopY(z) + 0.9 + p.rocker, 0.0);
  } else if (isSuede) {
    // Classic PUMA Suede chunky vulcanized foxing sole with 3D vertical-ribbed front toe bumper!
    const bumperExp = (p, a) => {
      const frontMask = smoothstep(162, 182, p.fz);
      const ribs = 1.25 * (0.5 + 0.5 * Math.cos(a * 54.0)) * frontMask;
      return 3.1 + ribs;
    };
    pushRing(2.5, (_x, _z, p) => Math.max(0, p.rocker), -0.32);
    pushRing(bumperExp, (_x, _z, p) => 7.0 + p.rocker, -0.24);
    pushRing(bumperExp, (_x, _z, p) => 17.5 + p.rocker, -0.14);
    pushRing(p => 2.5 + 0.5 * smoothstep(162, 182, p.fz), (_x, z, p) => wedgeTopY(z) + p.rocker, -0.04);
    pushRing(0.6, (_x, z, p) => wedgeTopY(z) + 0.8 + p.rocker, 0.0);
  } else {
    // Classic Adidas Superstar Shell-Toe chunky flat cupsole
    pushRing(2.6, (_x, _z, p) => Math.max(0, p.rocker), -0.32);
    pushRing(3.0, (_x, z, p) => soleTopY(z) + p.rocker, -0.24);
    pushRing(3.0, (_x, _z, p) => 15.5 + p.rocker, -0.14);
    pushRing(2.7, (_x, z, p) => wedgeTopY(z) + p.rocker, -0.04);
    pushRing(0.6, (_x, z, p) => wedgeTopY(z) + 0.9 + p.rocker, 0.0);
  }

  // --- UPPER DOME RINGS RISING TO ANKLE COLLAR ---
  const domeSteps = 12;
  for (let s = 1; s <= domeSteps; s++) {
    const t = s / domeSteps;
    const arch = Math.sin(t * Math.PI * 0.5);
    const shrink = 1 - Math.pow(t, 1.55) * (isShell ? 0.41 : 0.44);
    const pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const frontBase = isShell ? 215.5 : isAj1 ? 216.5 : 214.5;
      const frontEnd = mix(frontBase, isSuede ? 60 : 58, Math.pow(t, isShell ? 1.42 : 1.48));
      const rearEnd = mix(-69.5, -42, Math.pow(t, 1.35));
      const midZ = 0.5 * (rearEnd + frontEnd);
      const halfL = 0.5 * (frontEnd - rearEnd);
      const fz = midZ + halfL * ca;

      const extraFore = isShell ? 3.2 : isSuede ? 1.8 : isAj1 ? 1.2 : 0.0;
      const waistMed = (isShell ? 2.4 : 3.4) * Math.exp(-Math.pow((fz - 38) / 38, 2));
      const waistLat = (isShell ? 1.2 : 1.8) * Math.exp(-Math.pow((fz - 34) / 36, 2));
      const medW = mix(40.5, 56.5 + extraFore, smoothstep(-18, 128, fz)) - waistMed + 0.5;
      const latW = mix(41.5, 59.5 + extraFore, smoothstep(-18, 122, fz)) - waistLat + 0.5;
      const roundExp = isShell ? 0.74 : isSuede ? 0.78 : 0.80;
      const sgn = sa < 0 ? -1 : 1;
      const roundS = sgn * Math.pow(Math.abs(sa), roundExp);
      const baseHalfW = sa < 0 ? medW : latW;
      const toeShift = (isShell ? -5.0 : -6.8) * smoothstep(130, 210, fz);

      const collarH = mix(isSuede ? 84 : 89, isSuede ? 90 : 95, smoothstep(5, 52, fz));
      const vampSlope = mix(isSuede ? 75 : 80, isShell ? 46 : isAj1 ? 43 : 42, smoothstep(32, 145, fz));
      const toeDrop = mix(isShell ? 46 : 42, isShell ? 33 : isAj1 ? 29 : 28, smoothstep(145, 204, fz));
      let topY = fz < 45 ? collarH : (fz < 145 ? vampSlope : toeDrop);
      topY = mix(isShell ? 22 : 16, topY, Math.pow(clamp((frontBase - fz) / 24, 0, 1), 0.36));
      topY = mix(18, topY, Math.pow(clamp((fz + 69.5) / 16, 0, 1), 0.36));
      const rocker = isRunner
        ? 4.6 * Math.pow(clamp((fz - 184) / 34, 0, 1), 1.6)
        : 1.4 * Math.pow(clamp((fz - 196) / 24, 0, 1), 1.8);

      const baseH = wedgeTopY(fz) + 0.9 + rocker;
      const collarDip = (isAj1 ? -14.5 : isSuede ? -13.0 : -11.0) * Math.exp(-Math.pow((fz - 4) / 26, 2));
      const heelBump = (isAj1 ? 6.5 : 5.2) * smoothstep(-24, -48, fz);
      const tongueRise = (isShell ? 9.0 : isSuede ? 8.5 : 7.5) * smoothstep(28, 56, fz);
      const collarY = (isSuede ? 86.0 : 89.5) + collarDip + heelBump + tongueRise;
      const vampY = Math.max(topY + 5.0, baseH + 14.0);
      const targetTopY = mix(vampY, collarY, smoothstep(58, 34, fz));
      let fy = mix(baseH, targetTopY, Math.pow(arch, 0.88));

      const targetHalfW = mix(baseHalfW * shrink, 35.0, Math.pow(t, 1.85));
      let fx = mix(toeShift * (1 - Math.abs(sa)), 0.0, Math.pow(t, 1.6)) + roundS * targetHalfW;

      // Iconic Adidas Superstar REAL 3D 7-Ribbed Radial Clamshell Toe Cap Relief!
      if (isShell && fz > 142) {
        const dx = fx + 4.5, dz = fz - 144.0;
        const rShell = Math.hypot(dx * 0.86, dz);
        const phi = Math.atan2(dx, Math.max(1.0, dz)); // -PI/2..+PI/2 across toe fan
        const inCap = smoothstep(145.0, 154.0, fz) * smoothstep(214.0, 198.0, fz) * smoothstep(0.06, 0.24, t) * (1 - smoothstep(0.70, 0.86, t));
        // 7 crisp radial clamshell ribs fanning smoothly across the front toe dome!
        const rib = Math.pow(0.5 + 0.5 * Math.cos(phi * 13.5), 1.5) * 2.15 * inCap;
        // Crisp curved recessed shell-collar groove right where shell cap meets leather vamp
        const collarGroove = Math.exp(-Math.pow((fz - 149.0 + Math.abs(dx) * 0.14) / 2.6, 2)) * 1.15 * smoothstep(0.05, 0.22, t);
        const lift = rib - collarGroove;
        fy += lift * 0.88;
        fx += Math.sin(phi) * lift * 0.45;
        // Subtle front clamshell dome fullness
        fy += 1.8 * smoothstep(148, 178, fz) * (1 - smoothstep(195, 215, fz)) * Math.sin(t * Math.PI);
      }

      pts.push({ fx, fy, fz, vUpper: t });
    }
    rings.push(pts);
  }

  // Padded ankle collar roll tucking cleanly inside ankle opening
  {
    const topRing = rings[rings.length - 1];
    rings.push(topRing.map(p => ({ fx: p.fx * 0.84, fy: p.fy + 1.5, fz: mix(p.fz, 2.0, 0.16), vUpper: 1.08 })));
    rings.push(topRing.map(p => ({ fx: p.fx * 0.72, fy: p.fy - 14.0, fz: mix(p.fz, 2.0, 0.28), vUpper: 1.15 })));
  }

  const positions = [];
  const locals = [];
  const parts = []; // [partTag (0=body, 1=lace), vUpper]
  const indices = [];

  const pushVert = (fx, fy, fz, partTag, vUpper) => {
    const [wx, wy, wz] = footLocalToWorldMm(fx, fy, fz);
    positions.push(wx, wy, wz);
    locals.push(fx, fy, fz);
    parts.push(partTag, vUpper);
  };

  pushVert(0, 0, 62, 0, -0.4);
  const ringStart = 1;
  for (let r = 0; r < rings.length; r++) {
    for (let i = 0; i < N; i++) {
      const p = rings[r][i];
      pushVert(p.fx, p.fy, p.fz, 0, p.vUpper);
    }
  }
  const topPoleIndex = ringStart + rings.length * N;
  pushVert(0, 74, 2, 0, 1.2);

  for (let i = 0; i < N; i++) {
    const iNext = (i + 1) % N;
    indices.push(0, ringStart + iNext, ringStart + i);
  }
  for (let r = 0; r < rings.length - 1; r++) {
    const row0 = ringStart + r * N;
    const row1 = ringStart + (r + 1) * N;
    for (let i = 0; i < N; i++) {
      const iNext = (i + 1) % N;
      const a0 = row0 + i, a1 = row0 + iNext;
      const b0 = row1 + i, b1 = row1 + iNext;
      indices.push(a0, a1, b0, a1, b1, b0);
    }
  }
  const lastRow = ringStart + (rings.length - 1) * N;
  for (let i = 0; i < N; i++) {
    const iNext = (i + 1) % N;
    indices.push(topPoleIndex, lastRow + i, lastRow + iNext);
  }

  // --- REAL 3D SHOELACES TAILORED TO EACH SILHOUETTE ---
  const instepTopY = z => {
    const vamp = mix(isSuede ? 75 : 80, isShell ? 46 : isAj1 ? 43 : 42, smoothstep(32, 145, z));
    return vamp + 5.2;
  };
  if (isSuede) {
    // ICONIC B-BOY FAT LACES (12.4 mm wide plush flat ribbon laces stacked across the tongue!)
    const fatZs = [64, 80, 96, 112, 128];
    for (let k = 0; k < fatZs.length; k++) {
      const z0 = fatZs[k];
      const halfSpan = mix(23.5, 18.5, k / (fatZs.length - 1));
      const ySide = instepTopY(z0) - 2.6;
      const yMid = instepTopY(z0) + 2.5;
      appendLaceRibbon(positions, locals, parts, indices, [
        [-halfSpan, ySide, z0],
        [-halfSpan * 0.42, yMid, z0 + 0.5],
        [halfSpan * 0.42, yMid, z0 - 0.5],
        [halfSpan, ySide, z0],
      ], 6.2, 1.75, 12, 8, 1);
    }
  } else if (isShell || isAj1) {
    // Crisp flat classic basketball/Superstar crossed laces (6.2 mm flat woven ribbons)
    const laceZs = [64, 78, 92, 106, 120, 134];
    const hw = isShell ? 3.2 : 3.0;
    const ht = 1.1;
    for (let k = 0; k < laceZs.length; k++) {
      const z0 = laceZs[k];
      const halfSpan = mix(20.5, 16.0, k / (laceZs.length - 1));
      const ySide = instepTopY(z0) - 2.7;
      const yMid = instepTopY(z0) + 1.8;
      appendLaceRibbon(positions, locals, parts, indices, [
        [-halfSpan, ySide, z0],
        [-halfSpan * 0.45, yMid, z0 + 0.4],
        [halfSpan * 0.45, yMid, z0 - 0.4],
        [halfSpan, ySide, z0],
      ], hw, ht, 10, 8, 1);
      if (k < laceZs.length - 1) {
        const z1 = laceZs[k + 1];
        const hs1 = mix(20.5, 16.0, (k + 1) / (laceZs.length - 1));
        const ySide1 = instepTopY(z1) - 2.7;
        const yCross = instepTopY(0.5 * (z0 + z1)) + 1.3;
        appendLaceRibbon(positions, locals, parts, indices, [
          [-halfSpan * 0.90, ySide + 0.4, z0 + 1],
          [0, yCross + 0.5, 0.5 * (z0 + z1)],
          [hs1 * 0.90, ySide1 + 0.4, z1 - 1],
        ], hw * 0.76, ht * 0.85, 8, 6, 1);
        appendLaceRibbon(positions, locals, parts, indices, [
          [halfSpan * 0.90, ySide + 0.4, z0 + 1],
          [0, yCross - 0.2, 0.5 * (z0 + z1)],
          [-hs1 * 0.90, ySide1 + 0.4, z1 - 1],
        ], hw * 0.76, ht * 0.85, 8, 6, 1);
      }
    }
  } else {
    // Classic rounded retro-runner crisscrossed cord laces
    const laceZs = [68, 84, 100, 116, 132];
    for (let k = 0; k < laceZs.length; k++) {
      const z0 = laceZs[k];
      const halfSpan = mix(19.0, 15.5, k / (laceZs.length - 1));
      const zMid = z0 + (k < laceZs.length - 1 ? 3.5 : 0);
      const ySide = instepTopY(z0) - 2.8;
      const yMid = instepTopY(zMid) + 1.6;
      appendLaceRibbon(positions, locals, parts, indices, [
        [-halfSpan, ySide, z0],
        [-halfSpan * 0.45, yMid, zMid - 1.0],
        [halfSpan * 0.45, yMid, zMid + 1.0],
        [halfSpan, ySide, z0],
      ], 1.75, 1.55, 10, 8, 1);
      if (k < laceZs.length - 1) {
        const z1 = laceZs[k + 1];
        const hs1 = mix(19.0, 15.5, (k + 1) / (laceZs.length - 1));
        const ySide1 = instepTopY(z1) - 2.8;
        const yCross = instepTopY(0.5 * (z0 + z1)) + 1.4;
        appendLaceRibbon(positions, locals, parts, indices, [
          [-halfSpan * 0.92, ySide + 0.5, z0 + 1],
          [0, yCross + 0.6, 0.5 * (z0 + z1)],
          [hs1 * 0.92, ySide1 + 0.5, z1 - 1],
        ], 1.5, 1.35, 8, 6, 1);
        appendLaceRibbon(positions, locals, parts, indices, [
          [halfSpan * 0.92, ySide + 0.5, z0 + 1],
          [0, yCross - 0.1, 0.5 * (z0 + z1)],
          [-hs1 * 0.92, ySide1 + 0.5, z1 - 1],
        ], 1.5, 1.35, 8, 6, 1);
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('shoeLocal', new THREE.Float32BufferAttribute(locals, 3));
  g.setAttribute('shoeMeta', new THREE.Float32BufferAttribute(parts, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.userData = { segmented: true, part: 'shoe', style, bone: 'leftFoot' };
  return g;
}

// Mirror left sneaker geometry cleanly to right foot while keeping local-foot shoeLocal/shoeMeta intact!
function mirrorSneakerGeometry(leftGeo) {
  const rightGeo = oppositeGeometry(leftGeo);
  const lLoc = leftGeo.attributes.shoeLocal;
  const lMeta = leftGeo.attributes.shoeMeta;
  rightGeo.setAttribute('shoeLocal', new THREE.Float32BufferAttribute(new Float32Array(lLoc.array), 3));
  rightGeo.setAttribute('shoeMeta', new THREE.Float32BufferAttribute(new Float32Array(lMeta.array), 2));
  rightGeo.userData = { segmented: true, part: 'shoe', style: leftGeo.userData?.style, bone: 'rightFoot' };
  return rightGeo;
}

function assignSneakerWeights(rig, geometry, isLeft) {
  const side = rig.sides[isLeft ? 1 : 0];
  const p = geometry.attributes.position;
  const indices = new Uint8Array(3 * p.count);
  const coeffs = new Float32Array(2 * p.count);
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i));
    const z = p.getZ(i);
    if (z > 83) {
      const w = smoothstep(104, 158, z + 0.14 * (x - 151));
      indices[3 * i] = side.heel.index;
      indices[3 * i + 1] = side.toe.index;
      indices[3 * i + 2] = side.heel.index;
      coeffs[2 * i] = w;
      coeffs[2 * i + 1] = 0;
    } else {
      indices[3 * i] = side.heel.index;
      indices[3 * i + 1] = side.heel.index;
      indices[3 * i + 2] = side.heel.index;
      coeffs[2 * i] = 0;
      coeffs[2 * i + 1] = 0;
    }
  }
  geometry.setAttribute('joints04', new THREE.BufferAttribute(indices, 3));
  geometry.setAttribute('blend04', new THREE.BufferAttribute(coeffs, 2));
}

// Shared multi-style colorway evaluator used identically in BOTH the sneaker fragment shader
// (with fwidth crisp anti-aliasing) AND the wool-felt 3D curly flyaway strand vertex shader!
function buildShoeColorGLSL(useFwidth) {
  const stepFn = useFwidth
    ? `float sStep(float edge, float val) { float w = max(fwidth(val) * 1.15, 0.34); return smoothstep(edge - w, edge + w, val); }
       float sStep01(float edge, float val) { float w = max(fwidth(val) * 1.15, 0.015); return smoothstep(edge - w, edge + w, val); }
       float sBand(float dist, float halfW) { float w = max(fwidth(dist) * 1.20, 0.38); return 1.0 - smoothstep(halfW - w, halfW + w, abs(dist)); }
       float sFill(float sdf) { float w = max(fwidth(sdf) * 1.15, 0.40); return 1.0 - smoothstep(-w, w, sdf); }`
    : `float sStep(float edge, float val) { return smoothstep(edge - 1.2, edge + 1.2, val); }
       float sStep01(float edge, float val) { return smoothstep(edge - 0.04, edge + 0.04, val); }
       float sBand(float dist, float halfW) { return 1.0 - smoothstep(halfW - 1.1, halfW + 1.1, abs(dist)); }
       float sFill(float sdf) { return 1.0 - smoothstep(-1.1, 1.1, sdf); }`;

  return /* glsl */`
    uniform float uShoeStyle;
    uniform vec3 uShoePrimary;
    uniform vec3 uShoeSecondary;
    uniform vec3 uShoeAccent;
    uniform vec3 uShoeQuarter;
    uniform vec3 uShoeVamp;
    uniform vec3 uShoeSole;
    uniform vec3 uShoeLace;
    ${stepFn}

    // Smooth tapered 2D capsule SDF for silky-clean Swooshes & PUMA Formstrips with zero kinks!
    float sdTapSeg04(vec2 p, vec2 a, vec2 b, float ra, float rb) {
      vec2 pa = p - a, ba = b - a;
      float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
      return length(pa - ba * h) - mix(ra, rb, h);
    }

    vec3 evalShoeColor04(vec3 sl, float partTag, float vUp, out float isSole) {
      isSole = 0.0;
      if (partTag > 0.5) return uShoeLace;

      float fx = sl.x, fy = sl.y, fz = sl.z, ax = abs(fx);
      vec3 col = uShoePrimary;

      if (uShoeStyle < 0.5) {
        // 0: Classic Bruce Lee Retro Runner
        float rocker = 4.6 * pow(clamp((fz - 184.0) / 34.0, 0.0, 1.0), 1.6);
        float soleTop = mix(6.8, 8.8, 1.0 - smoothstep(-35.0, 125.0, fz)) + rocker;
        float wedgeTop = mix(16.5, 24.5, 1.0 - smoothstep(-28.0, 128.0, fz)) + rocker;

        float tToe = sStep(152.0, fz + 0.14 * ax) * (1.0 - sStep01(0.62, vUp));
        float tToeStitch = sBand(fz + 0.14 * ax - 152.0, 1.1) * (1.0 - sStep01(0.62, vUp));
        float eyeStay = (1.0 - sStep(25.0, ax)) * sStep(56.0, fz) * (1.0 - sStep(148.0, fz)) * sStep01(0.42, vUp);
        col = mix(col, uShoeQuarter, clamp(tToe * 0.55 + eyeStay * 0.35, 0.0, 1.0));
        col *= 1.0 - 0.14 * tToeStitch;

        float flankMask = sStep(24.0, ax) * sStep(wedgeTop + 0.4, fy) * (1.0 - sStep01(0.84, vUp));
        float diagCoord = fz + (fy - 38.0) * 0.88;
        float diagStripes = max(sBand(diagCoord - 72.0, 4.4), sBand(diagCoord - 97.0, 4.4))
                          * sStep(28.0, fz) * (1.0 - sStep(132.0, fz)) * sStep(wedgeTop + 2.0, fy);
        float sweepBaseY = mix(34.0, 56.0, smoothstep(138.0, -35.0, fz));
        float horizStripes = max(sBand(fy - sweepBaseY, 4.3), sBand(fy - (sweepBaseY - 12.0), 3.6) * sStep(20.0, fz))
                           * (1.0 - sStep(140.0, fz)) * sStep(-62.0, fz);
        col = mix(col, uShoeAccent, clamp(max(diagStripes, horizStripes) * flankMask, 0.0, 1.0));

        float heelTab = (1.0 - sStep(-38.0, fz)) * sStep(54.0, fy) * (1.0 - sStep(23.0, ax));
        col = mix(col, uShoeAccent, heelTab);
        col = mix(col, uShoeAccent * 0.85 + vec3(0.01), sStep01(0.92, vUp));

        float isMid = 1.0 - sStep(wedgeTop + 0.5, fy);
        float isOut = 1.0 - sStep(soleTop + 0.4, fy);
        float wedgeMidY = mix(soleTop, wedgeTop, 0.36);
        float wedgeBand = sStep(wedgeMidY, fy) * (1.0 - sStep(wedgeTop - 1.2, fy)) * (1.0 - sStep(72.0, fz));
        vec3 midCol = mix(uShoeSecondary, uShoeAccent, wedgeBand * 0.96);
        col *= 1.0 - 0.22 * sBand(fy - (wedgeTop + 0.8), 1.0);
        col = mix(col, midCol, isMid);
        col = mix(col, uShoeSole, isOut);
        float toeGuard = sStep(204.0, fz) * (1.0 - sStep(wedgeTop + 2.5, fy));
        col = mix(col, uShoeSole, toeGuard * 0.95);
        isSole = clamp(max(isMid, toeGuard), 0.0, 1.0);
      } else if (uShoeStyle < 1.5) {
        // 1: Adidas Superstar Shell-Toe (7-ribbed clamshell toe + crisp 3 serrated stripes + flat cupsole!)
        float soleTop = 23.0 + 1.4 * pow(clamp((fz - 196.0) / 24.0, 0.0, 1.0), 1.8);
        float outTop = 6.5;

        // 3 Iconic parallel slanted side stripes reaching crisply all the way to the cupsole welt!
        float flankMask = sStep(23.5, ax) * sStep(soleTop + 0.2, fy) * (1.0 - sStep01(0.76, vUp));
        float diagRaw = fz + (fy - 36.0) * 0.48;
        float saw = (abs(fract(fy * 0.16) - 0.5) - 0.25) * 2.1; // crisp authentic triangular sawtooth
        float diag = diagRaw + saw;
        float s1 = sBand(diag - 48.0, 4.7);
        float s2 = sBand(diag - 70.0, 4.7);
        float s3 = sBand(diag - 92.0, 4.7);
        float stripeSpan = sStep(22.0, fz) * (1.0 - sStep(124.0, fz));
        float stripes3 = clamp(max(s1, max(s2, s3)) * stripeSpan * flankMask, 0.0, 1.0);
        col = mix(col, uShoeAccent, stripes3);

        // Classic Superstar tiny ventilation pinholes between the 3 stripes!
        float gap1 = sBand(diagRaw - 59.0, 1.6);
        float gap2 = sBand(diagRaw - 81.0, 1.6);
        float holeRow = smoothstep(0.62, 0.88, cos((fy - 28.0) * 0.72));
        float ventDots = clamp((gap1 + gap2) * holeRow * flankMask * sStep(soleTop + 5.0, fy) * (1.0 - sStep(62.0, fy)), 0.0, 1.0);
        col *= 1.0 - 0.30 * ventDots;

        // Classic Superstar rounded contrast heel mustache tab & gold tongue trefoil badge
        float heelTab = (1.0 - sStep(-34.0, fz)) * sStep(54.0, fy) * (1.0 - sStep(27.0, ax));
        col = mix(col, uShoeAccent, heelTab);
        float tongueGold = (1.0 - sStep(10.0, ax)) * sStep(48.0, fz) * (1.0 - sStep(62.0, fz)) * sStep01(0.78, vUp) * (1.0 - sStep01(0.90, vUp));
        col = mix(col, vec3(0.78, 0.56, 0.14), tongueGold);

        // Iconic Clamshell Toe Cap (curved arc at fz ~ 149 - 0.14*|dx|) with crisp rib relief shading!
        float shellLine = fz + abs(fx + 4.5) * 0.14;
        float isShellCap = sStep(149.0, shellLine) * sStep(soleTop - 0.5, fy);
        float shellGroove = sBand(shellLine - 149.0, 1.45) * sStep(soleTop, fy);
        float phi = atan(fx + 4.5, max(1.0, fz - 144.0));
        float ribShade = 0.89 + 0.11 * cos(phi * 13.5);
        float crossHatch = 0.96 + 0.04 * sin(fz * 1.6 + fx * 1.4) * sin(fz * 1.6 - fx * 1.4);
        vec3 shellCol = uShoeSecondary * 0.965 * ribShade * crossHatch;
        col = mix(col, shellCol, isShellCap);
        col *= 1.0 - 0.28 * shellGroove;

        // Collar lining (clean deep interior shade so dark uppers stay deep instead of washing to gray!)
        col = mix(col, uShoePrimary * 0.72, sStep01(0.92, vUp));

        // Chunky flat cupsole + crisp welt seam
        float isMid = 1.0 - sStep(soleTop + 0.5, fy);
        float isOut = 1.0 - sStep(outTop + 0.4, fy);
        col *= 1.0 - 0.24 * sBand(fy - (soleTop + 0.7), 1.0);
        col = mix(col, uShoeSecondary, isMid);
        col = mix(col, uShoeSole, isOut);
        isSole = clamp(max(isMid, isShellCap * 0.78), 0.0, 1.0);
      } else if (uShoeStyle < 2.5) {
        // 2: Air Jordan 1 Low (curved mudguard + perforated vamp + crisp eyestay + silky Bezier Swoosh + stitched cupsole!)
        float soleTop = 24.0 + 1.4 * pow(clamp((fz - 196.0) / 24.0, 0.0, 1.0), 1.8);
        float outTop = 8.8;

        // Clean midfoot Quarter Panel (crisp white on Chicago/Panda/UNC/Mocha!)
        col = uShoeQuarter;

        // 1) Toe-Box Vamp with authentic curved Jordan 1 mudguard cutout + radial breathability perforations!
        float mudCurve = fz + ax * 0.20 - (fy - soleTop) * 0.36;
        float isToeArea = sStep(124.0, mudCurve) * sStep(soleTop, fy);
        float isMudguard = sStep(124.0, mudCurve) * (1.0 - sStep01(0.54, vUp));
        float isVamp = isToeArea * (1.0 - isMudguard);
        col = mix(col, uShoeVamp, isVamp);
        float perfR = length(vec2(fx + 3.0, fz - 156.0));
        float perfDots = smoothstep(0.68, 0.92, cos(perfR * 0.65) * cos(atan(fx + 3.0, max(1.0, fz - 156.0)) * 7.5))
                       * isVamp * sStep(144.0, fz) * (1.0 - sStep(184.0, fz));
        col *= 1.0 - 0.28 * perfDots;

        // 2) Wrap-around Toe Mudguard + Crisp Eyestay Panel + Rounded Rear Heel Counter Overlay (uShoePrimary!)
        float isEyeStay = (1.0 - sStep(29.0, ax)) * sStep(44.0, fz) * (1.0 - sStep(142.0, fz)) * sStep01(0.40, vUp);
        float heelLine = fz + (fy - soleTop) * 0.42;
        float isHeelOverlay = (1.0 - sStep(-12.0, heelLine)) * sStep(soleTop, fy);
        float overlay = clamp(max(isMudguard, max(isEyeStay, isHeelOverlay)), 0.0, 1.0);
        col = mix(col, uShoePrimary, overlay);
        float seamMud = sBand(mudCurve - 124.0, 1.0) * (1.0 - sStep01(0.56, vUp));
        float seamHeel = sBand(heelLine + 12.0, 1.0) * sStep(soleTop + 0.8, fy);
        float seamEye = sBand(ax - 29.0, 0.9) * sStep(46.0, fz) * (1.0 - sStep(136.0, fz)) * sStep01(0.42, vUp);
        col *= 1.0 - 0.18 * clamp(seamMud + seamHeel + seamEye, 0.0, 1.0);

        // 3) Silky-Smooth 4-Segment Tapered Side Swoosh (zero kink! smooth rounded belly -> clean heel wrap!)
        float flankMask = sStep(24.0, ax) * sStep(soleTop + 0.8, fy) * (1.0 - sStep01(0.88, vUp));
        vec2 sp = vec2(fz, fy);
        float dSw = sdTapSeg04(sp, vec2(101.0, 48.0), vec2(84.0, 36.2), 1.5, 6.8);
        dSw = min(dSw, sdTapSeg04(sp, vec2(84.0, 36.2), vec2(44.0, 39.2), 6.8, 5.8));
        dSw = min(dSw, sdTapSeg04(sp, vec2(44.0, 39.2), vec2(-12.0, 51.0), 5.8, 4.3));
        dSw = min(dSw, sdTapSeg04(sp, vec2(-12.0, 51.0), vec2(-68.0, 61.0), 4.3, 3.2));
        float swoosh = sFill(dSw) * flankMask;
        float swooshRim = sBand(dSw, 0.65) * flankMask;
        col = mix(col, uShoeAccent, swoosh);
        col *= 1.0 - 0.14 * swooshRim;

        // 4) Low-top padded collar lining
        col = mix(col, uShoeAccent, sStep01(0.89, vUp));

        // 5) Flat stitched basketball cupsole (sail midsole + colored outsole + crisp recessed stitch line!)
        float isMid = 1.0 - sStep(soleTop + 0.5, fy);
        float isOut = 1.0 - sStep(outTop + 0.4, fy);
        float stitchGroove = sBand(fy - 16.5, 1.0) * isMid * (1.0 - isOut);
        col *= 1.0 - 0.24 * sBand(fy - (soleTop + 0.7), 1.0);
        col = mix(col, uShoeSecondary * (1.0 - 0.24 * stitchGroove), isMid);
        col = mix(col, uShoeSole, isOut);
        isSole = isMid;
      } else {
        // 3: PUMA Suede Classic (B-Boy Legend: plush full suede + silky sweeping Formstrip + refined gold stamp + vulcanized sole!)
        float soleTop = 25.0 + 1.4 * pow(clamp((fz - 196.0) / 24.0, 0.0, 1.0), 1.8);
        float outTop = 6.2;

        // Subtle tonal eyestay seam stitching
        float eyeStay = (1.0 - sStep(27.0, ax)) * sStep(50.0, fz) * (1.0 - sStep(138.0, fz)) * sStep01(0.44, vUp);
        col *= 1.0 - 0.07 * eyeStay;

        // Iconic Sweeping PUMA Formstrip via silky tapered multi-segment SDF (broad base at sole -> graceful heel wrap!)
        float flankMask = sStep(24.0, ax) * sStep(soleTop + 0.2, fy) * (1.0 - sStep01(0.88, vUp));
        vec2 fp = vec2(fz, fy);
        float dFm = sdTapSeg04(fp, vec2(114.0, 27.5), vec2(66.0, 36.8), 11.8, 10.6);
        dFm = min(dFm, sdTapSeg04(fp, vec2(66.0, 36.8), vec2(8.0, 50.0), 10.6, 7.2));
        dFm = min(dFm, sdTapSeg04(fp, vec2(8.0, 50.0), vec2(-68.0, 61.0), 7.2, 4.6));
        float formstrip = sFill(dFm) * flankMask;
        float formEdge = sBand(dFm, 0.75) * flankMask;
        col = mix(col, uShoeAccent, formstrip);
        col *= 1.0 - 0.14 * formEdge;

        // Sleek compact metallic-gold PUMA SUEDE side foil callout stamp right above midfoot Formstrip!
        float goldStamp = sStep(76.0, fz) * (1.0 - sStep(95.0, fz)) * sStep(52.5, fy) * (1.0 - sStep(56.2, fy)) * flankMask;
        col = mix(col, vec3(0.84, 0.62, 0.18), goldStamp * 0.90);

        // Contrast heel mustache tab & padded collar lining
        float heelTab = (1.0 - sStep(-38.0, fz)) * sStep(56.0, fy) * (1.0 - sStep(23.0, ax));
        col = mix(col, uShoeAccent, heelTab);
        col = mix(col, uShoePrimary * 0.74, sStep01(0.92, vUp));

        // Chunky flat vulcanized cream/gum foxing sole with double-foxing rim & front toe bumper ridges!
        float isMid = 1.0 - sStep(soleTop + 0.5, fy);
        float isOut = 1.0 - sStep(outTop + 0.4, fy);
        float foxLine = sBand(fy - (soleTop - 3.6), 0.95) * isMid;
        float bumperMask = sStep(168.0, fz) * isMid;
        float bumperRibs = (0.5 + 0.5 * cos(atan(fx, max(1.0, fz - 120.0)) * 54.0)) * bumperMask;
        vec3 soleCol = uShoeSecondary * (1.0 - 0.12 * foxLine - 0.08 * bumperRibs);
        col *= 1.0 - 0.24 * sBand(fy - (soleTop + 0.7), 1.0);
        col = mix(col, soleCol, isMid);
        col = mix(col, uShoeSole, isOut);
        isSole = isMid;
      }
      return col;
    }
  `;
}

const DQ_SHOE_HEADER = count => /* glsl */`
  attribute vec3 joints04;
  attribute vec2 blend04;
  attribute vec3 shoeLocal;
  attribute vec2 shoeMeta;
  uniform vec4 real04[${count}], dual04[${count}];
  varying vec3 vShoeLocal;
  varying vec2 vShoeMeta;
  varying vec3 vShoeRestPos;
  varying vec3 vShoeRestN;
  vec3 turn04(vec4 r, vec3 v){
    return v + 2.0 * cross(r.xyz, r.w * v + cross(r.xyz, v));
  }
  vec3 displace04(vec4 r, vec4 d){
    return 2.0 * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz));
  }
  vec3 move04(vec3 p, vec4 r, vec4 d){
    return turn04(r, p) + displace04(r, d);
  }
  void poseShoe04(inout vec3 p, inout vec3 n){
    ivec3 id = ivec3(joints04);
    vec3 w = vec3(1.0 - blend04.x - blend04.y, blend04);
    vec4 a = real04[id.x], b = real04[id.y], c = real04[id.z];
    vec4 u = dual04[id.x], v = dual04[id.y], h = dual04[id.z];
    vec4 r = a * w.x + b * w.y + c * w.z;
    float s = inversesqrt(max(dot(r, r), 0.0001));
    r *= s;
    vec4 d = (u * w.x + v * w.y + h * w.z) * s;
    vec3 q = move04(p, r, d);
    vec3 lin = w.x * move04(p, a, u) + w.y * move04(p, b, v) + w.z * move04(p, c, h);
    p = mix(q, lin, 0.19);
    n = turn04(r, n);
  }
`;

// Unified 4-Material-Synced Sneaker Material (matches Next 04's wool-felt / flocked-suede / sculpt-clay / soft-wax 1:1!)
function createSneakerMaterial(rig, dqUniforms, sharedUniforms, shoeUniforms) {
  const dqHeader = DQ_SHOE_HEADER(rig.joints.length);
  const woolTex = getNapTexture();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.0,
  });
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, dqUniforms, shoeUniforms);
    shader.uniforms.uFeltMode = sharedUniforms.uFeltMode;
    shader.uniforms.woolTex = { value: woolTex };

    shader.vertexShader = dqHeader + shader.vertexShader
      .replace('void main() {', `void main() {
        vShoeLocal = shoeLocal;
        vShoeMeta = shoeMeta;
        vShoeRestPos = position * 0.001;
        vShoeRestN = normalize(normal);
        vec3 moved04 = position, norm04 = normal;
        poseShoe04(moved04, norm04);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = moved04;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = norm04;');

    shader.fragmentShader = /* glsl */`
      uniform float uFeltMode;
      uniform sampler2D woolTex;
      varying vec3 vShoeLocal;
      varying vec2 vShoeMeta;
      varying vec3 vShoeRestPos;
      varying vec3 vShoeRestN;
      ${buildShoeColorGLSL(true)}
    ` + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float isSole = 0.0;
        vec3 baseCol = evalShoeColor04(vShoeLocal, vShoeMeta.x, vShoeMeta.y, isSole);

        // Triplanar sample of the EXACT same 3-channel hand-carded wool/suede/clay/wax atlas as Next 04 body!
        vec3 mixW = pow(abs(vShoeRestN), vec3(5.0));
        mixW /= max(dot(mixW, vec3(1.0)), 0.00001);
        float texScale = uFeltMode < 0.5 ? 3.2 : (uFeltMode < 1.5 ? 5.6 : (uFeltMode < 2.5 ? 7.0 : 8.4));
        vec3 u = vShoeRestPos * texScale;
        vec3 nap = mixW.x * texture2D(woolTex, u.yz, -0.5).rgb +
                   mixW.y * texture2D(woolTex, u.xz, -0.5).rgb +
                   mixW.z * texture2D(woolTex, u.xy, -0.5).rgb;
        float pile = dot(nap - 0.5, vec3(0.45, 0.26, 0.29));
        float woolTangle = nap.r - 0.5;
        float woolPore = smoothstep(0.46, 0.14, nap.g);
        float woolNep = nap.b - 0.5;
        float matW = mix(1.0, 0.52, isSole); // Uppers carry full wool/suede craft; soles stay subtly crisper
        float shoeWoolH = (0.45 * woolTangle - 0.34 * woolPore + 0.18 * woolNep) * matW;

        if (uFeltMode < 0.5) {
          // 0: Hand-Needle-Felted Wool Sneaker (pillowy felted wool texture + gentle pores!)
          float tuft = 1.0 + matW * (woolTangle * 0.24 + woolNep * 0.18);
          baseCol *= tuft * (1.0 - 0.14 * woolPore * matW);
        } else if (uFeltMode < 1.5) {
          // 1: Flocked Suede Sneaker (authentic lush velvet-suede micro-nap!)
          baseCol *= 1.0 + pile * 0.22 * matW;
        } else if (uFeltMode < 2.5) {
          // 2: Sculpted Clay / Bisque Sneaker (matte stoneware mineral micro-speckle!)
          baseCol *= 1.0 + ((nap.b - 0.5) * 0.16 + (nap.r - 0.5) * 0.06) * matW;
        } else {
          // 3: Soft Matte Wax Sneaker (fine silk frosted tooth)
          baseCol *= 1.0 + (nap.b - 0.5) * 0.055 * matW;
        }
        diffuseColor.rgb *= baseCol;
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uFeltMode < 0.5) {
          // Mikkelsen screen-space porous needle-felt bump on wool sneaker uppers!
          vec3 dPosX = dFdx(-vViewPosition);
          vec3 dPosY = dFdy(-vViewPosition);
          vec3 r1 = cross(dPosY, normal);
          vec3 r2 = cross(normal, dPosX);
          float det = dot(dPosX, r1);
          float dHx = dFdx(shoeWoolH);
          float dHy = dFdy(shoeWoolH);
          vec3 surfGrad = sign(det) * (dHx * r1 + dHy * r2);
          float absDet = abs(det);
          if (absDet > 1e-10) {
            float gLen = length(surfGrad);
            vec3 bumpStep = surfGrad * 0.0022;
            float maxStep = absDet * 0.32;
            if (gLen * 0.0022 > maxStep) bumpStep *= maxStep / (gLen * 0.0022);
            normal = normalize(absDet * normal - bumpStep);
          }
        }
      `)
      .replace('#include <opaque_fragment>', `
        vec3 nView = normalize(normal);
        vec3 vDir = normalize(vViewPosition);
        float ndv = clamp(dot(nView, vDir), 0.0, 1.0);
        float rimSoft = pow(1.0 - ndv, 2.35);

        if (uFeltMode < 0.5) {
          // 0: Wool-Felt Sneaker — warm internal fleece multi-scattering matching body 1:1
          vec3 fleeceBounce = diffuseColor.rgb * vec3(0.22, 0.21, 0.20) * (1.0 - 0.12 * woolPore * matW);
          outgoingLight = outgoingLight * 0.80 + fleeceBounce + diffuseColor.rgb * 0.04;
          outgoingLight += mix(diffuseColor.rgb * 0.95, vec3(0.98, 0.96, 0.93), 0.12) * rimSoft * 0.11 * matW;
        } else if (uFeltMode < 1.5) {
          // 1: Flocked Suede Sneaker — iconic velvety short-nap grazing sheen!
          float sheen = pow(1.0 - ndv, 2.05);
          vec3 sheenCol = mix(diffuseColor.rgb * 1.18, vec3(0.99, 0.94, 0.88), 0.36);
          outgoingLight = mix(outgoingLight, outgoingLight * 0.94 + diffuseColor.rgb * 0.08, 0.42);
          outgoingLight += sheenCol * sheen * (0.32 + 0.14 * pile) * mix(0.65, 1.0, matW);
        } else if (uFeltMode < 2.5) {
          // 2: Sculpting Clay Sneaker — wrapped matte ceramic diffuse + dusty chalky rim
          float chalkRim = pow(1.0 - ndv, 3.0);
          outgoingLight = outgoingLight * 0.93 + diffuseColor.rgb * vec3(0.96, 0.92, 0.88) * 0.11;
          outgoingLight += vec3(0.94, 0.90, 0.84) * chalkRim * 0.14;
        } else {
          // 3: Soft Wax Sneaker — frosted warm terminator subsurface scattering
          vec3 keyDir = normalize(vec3(-0.52, 0.62, 0.58));
          float ndl = dot(nView, keyDir);
          float termBand = exp(-4.8 * ndl * ndl);
          float backScatter = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.35) * (0.45 + 0.55 * smoothstep(-0.6, 0.4, -ndl));
          outgoingLight = outgoingLight * 0.92 + diffuseColor.rgb * vec3(0.11, 0.085, 0.072);
          outgoingLight += diffuseColor.rgb * vec3(0.96, 0.50, 0.31) * termBand * 0.22;
          outgoingLight += mix(diffuseColor.rgb, vec3(1.0, 0.84, 0.72), 0.52) * backScatter * 0.26;
        }
        #include <opaque_fragment>
      `);
  };
  mat.customProgramCacheKey = () => 'felt04-sneaker-4mat-v3';

  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depthMat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, dqUniforms);
    shader.vertexShader = dqHeader + shader.vertexShader
      .replace('void main() {', `void main() {
        vec3 moved04 = position, norm04 = normal;
        poseShoe04(moved04, norm04);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = moved04;');
  };
  depthMat.customProgramCacheKey = () => 'felt04-sneaker-dq-depth-v3';

  return { mat, depthMat };
}

// Build lightweight 3D curly wool flyaway strands (`InstancedMesh`) directly over a sneaker geometry
// so in `wool-felt` mode the shoes grow delicate matching-color curly wool whiskers (0 ms colorway sync)!
function createShoePileMaterial(rig, dqUniforms, shoeUniforms) {
  const count = rig.joints.length;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      ...dqUniforms,
      ...shoeUniforms,
    },
    vertexShader: /* glsl */`
      attribute vec3 anchor;
      attribute vec3 axis;
      attribute vec4 seed;
      attribute vec3 joints04;
      attribute vec2 blend04;
      attribute vec3 shoeLocal;
      attribute vec2 shoeMeta;
      uniform vec4 real04[${count}], dual04[${count}];
      varying float vT;
      varying float vAlpha;
      varying vec3 vCol;
      ${buildShoeColorGLSL(false)}
      vec3 turn04(vec4 r, vec3 v){
        return v + 2.0 * cross(r.xyz, r.w * v + cross(r.xyz, v));
      }
      vec3 displace04(vec4 r, vec4 d){
        return 2.0 * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz));
      }
      vec3 move04(vec3 p, vec4 r, vec4 d){
        return turn04(r, p) + displace04(r, d);
      }
      void main() {
        ivec3 id = ivec3(joints04);
        vec3 w = vec3(1.0 - blend04.x - blend04.y, blend04);
        vec4 a = real04[id.x], b = real04[id.y], c = real04[id.z];
        vec4 u = dual04[id.x], v = dual04[id.y], h = dual04[id.z];
        vec4 r = a * w.x + b * w.y + c * w.z;
        float s = inversesqrt(max(dot(r, r), 0.0001));
        r *= s;
        vec4 d = (u * w.x + v * w.y + h * w.z) * s;

        vec3 baseP = mix(move04(anchor, r, d), w.x * move04(anchor, a, u) + w.y * move04(anchor, b, v) + w.z * move04(anchor, c, h), 0.19);
        vec3 baseN = normalize(turn04(r, axis));

        // 3D curly needle-felted wool whisker shape matching body wool-felt strands!
        float t = position.y;
        vT = t;
        float isWild = step(0.84, seed.z);
        float len = mix(1.45 + 1.35 * seed.x, 3.1 + 2.1 * seed.x, isWild);
        vec3 refV = abs(baseN.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 t1 = normalize(cross(baseN, refV));
        vec3 t2 = cross(baseN, t1);
        float ang = seed.y * 6.2831853 + t * mix(2.2, 4.8, isWild);
        float bend = t * t * len * mix(0.45, 0.85, isWild);
        vec3 tip = baseP + baseN * (t * len) + (t1 * cos(ang) + t2 * sin(ang)) * bend;

        vec4 world = modelViewMatrix * vec4(tip, 1.0);
        vec3 viewN = normalize(normalMatrix * baseN);
        vec3 viewD = normalize(-world.xyz);
        float edge = 1.0 - abs(dot(viewN, viewD));

        // Screen-space ribbon width with coverage-AA floor so whiskers never vanish on distant shots
        vec3 dirV = normalize(normalMatrix * (baseN + (t1 * cos(ang) + t2 * sin(ang)) * 0.6));
        vec2 perp = normalize(vec2(-dirV.y, dirV.x) + vec2(1e-5, 0.0));
        float rad = mix(0.24, 0.18, isWild) * (1.0 - 0.55 * t);
        float viewH = (projectionMatrix[3][3] > 0.5 ? 2.0 : 2.0 * max(-world.z, 0.05)) / max(projectionMatrix[1][1], 0.01);
        float pxM = viewH / 720.0;
        float physW = rad * length(modelViewMatrix[1].xyz);
        float drawW = max(physW, pxM * mix(0.24, 0.46, isWild));
        world.xy += perp * position.x * drawW;

        float isSole = 0.0;
        vec3 sc = evalShoeColor04(shoeLocal, shoeMeta.x, shoeMeta.y, isSole);
        float soft = clamp(0.56 + 0.44 * dot(viewN, normalize(vec3(-0.42, 0.68, 0.60))), 0.0, 1.0);
        vec3 illum = vec3(0.34, 0.33, 0.32) + vec3(0.68, 0.67, 0.65) * pow(soft, 1.3);
        vCol = sc * illum * (0.86 + 0.28 * seed.w);
        float soleFade = mix(1.0, 0.35, isSole);
        vAlpha = mix(0.42 - 0.35 * t, 0.78 - 0.64 * t, isWild) * (0.45 + 0.55 * edge) * soleFade * clamp(physW / max(drawW, 1e-7), 0.14, 1.0);
        gl_Position = projectionMatrix * world;
      }
    `,
    fragmentShader: /* glsl */`
      varying float vT;
      varying float vAlpha;
      varying vec3 vCol;
      void main() {
        if (vAlpha < 0.015) discard;
        gl_FragColor = vec4(vCol, vAlpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

function buildShoePileGeometry(shoeGeo, countPerShoe = 6500, seedOffset = 1) {
  // Base 4-segment tapered wool fiber blade (unit height 0..1, width -1..+1)
  const segs = 4;
  const bPos = [], bIdx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    bPos.push(-1, t, 0, 1, t, 0);
    if (i < segs) {
      const k = i * 2;
      bIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const posAttr = shoeGeo.attributes.position;
  const nrmAttr = shoeGeo.attributes.normal;
  const locAttr = shoeGeo.attributes.shoeLocal;
  const metaAttr = shoeGeo.attributes.shoeMeta;
  const jntAttr = shoeGeo.attributes.joints04;
  const bldAttr = shoeGeo.attributes.blend04;
  const idx = shoeGeo.index.array;

  // Gather upper & sidewall triangles (skip flat bottom sole underside y < 5mm!)
  const tris = [];
  const cdf = [];
  let totalArea = 0;
  const a = new V3(), b = new V3(), c = new V3(), e1 = new V3(), e2 = new V3(), cr = new V3();
  for (let i = 0; i < idx.length; i += 3) {
    const i0 = idx[i], i1 = idx[i + 1], i2 = idx[i + 2];
    const yAvg = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
    const vAvg = (metaAttr.getY(i0) + metaAttr.getY(i1) + metaAttr.getY(i2)) / 3;
    if (yAvg < 7.0 || vAvg < -0.18) continue;
    a.fromBufferAttribute(posAttr, i0);
    b.fromBufferAttribute(posAttr, i1);
    c.fromBufferAttribute(posAttr, i2);
    const area = cr.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).length() * 0.5;
    if (area < 1e-4) continue;
    totalArea += area;
    tris.push(i0, i1, i2);
    cdf.push(totalArea);
  }

  let s = (0x51a7b3c9 ^ (seedOffset * 2654435761)) >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };

  const count = tris.length ? countPerShoe : 0;
  const anchors = new Float32Array(count * 3);
  const axes = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  const joints = new Uint8Array(count * 3);
  const blends = new Float32Array(count * 2);
  const sLoc = new Float32Array(count * 3);
  const sMeta = new Float32Array(count * 2);

  for (let k = 0; k < count; k++) {
    const target = rnd() * totalArea;
    let lo = 0, hi = cdf.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < target) lo = mid + 1; else hi = mid; }
    const i0 = tris[lo * 3], i1 = tris[lo * 3 + 1], i2 = tris[lo * 3 + 2];
    let r1 = rnd(), r2 = rnd();
    if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
    const r0 = 1 - r1 - r2;
    anchors[k * 3]     = posAttr.getX(i0) * r0 + posAttr.getX(i1) * r1 + posAttr.getX(i2) * r2;
    anchors[k * 3 + 1] = posAttr.getY(i0) * r0 + posAttr.getY(i1) * r1 + posAttr.getY(i2) * r2;
    anchors[k * 3 + 2] = posAttr.getZ(i0) * r0 + posAttr.getZ(i1) * r1 + posAttr.getZ(i2) * r2;
    const nx = nrmAttr.getX(i0) * r0 + nrmAttr.getX(i1) * r1 + nrmAttr.getX(i2) * r2;
    const ny = nrmAttr.getY(i0) * r0 + nrmAttr.getY(i1) * r1 + nrmAttr.getY(i2) * r2;
    const nz = nrmAttr.getZ(i0) * r0 + nrmAttr.getZ(i1) * r1 + nrmAttr.getZ(i2) * r2;
    const inv = 1 / Math.max(Math.hypot(nx, ny, nz), 1e-5);
    axes[k * 3] = nx * inv; axes[k * 3 + 1] = ny * inv; axes[k * 3 + 2] = nz * inv;
    seeds[k * 4] = rnd(); seeds[k * 4 + 1] = rnd(); seeds[k * 4 + 2] = rnd(); seeds[k * 4 + 3] = rnd();
    joints[k * 3] = jntAttr.getX(i0); joints[k * 3 + 1] = jntAttr.getY(i0); joints[k * 3 + 2] = jntAttr.getZ(i0);
    blends[k * 2] = bldAttr.getX(i0) * r0 + bldAttr.getX(i1) * r1 + bldAttr.getX(i2) * r2;
    blends[k * 2 + 1] = 0;
    sLoc[k * 3]     = locAttr.getX(i0) * r0 + locAttr.getX(i1) * r1 + locAttr.getX(i2) * r2;
    sLoc[k * 3 + 1] = locAttr.getY(i0) * r0 + locAttr.getY(i1) * r1 + locAttr.getY(i2) * r2;
    sLoc[k * 3 + 2] = locAttr.getZ(i0) * r0 + locAttr.getZ(i1) * r1 + locAttr.getZ(i2) * r2;
    sMeta[k * 2]     = metaAttr.getX(i0);
    sMeta[k * 2 + 1] = metaAttr.getY(i0) * r0 + metaAttr.getY(i1) * r1 + metaAttr.getY(i2) * r2;
  }

  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
  g.setIndex(bIdx);
  g.setAttribute('anchor', new THREE.InstancedBufferAttribute(anchors, 3));
  g.setAttribute('axis', new THREE.InstancedBufferAttribute(axes, 3));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  g.setAttribute('joints04', new THREE.InstancedBufferAttribute(joints, 3));
  g.setAttribute('blend04', new THREE.InstancedBufferAttribute(blends, 2));
  g.setAttribute('shoeLocal', new THREE.InstancedBufferAttribute(sLoc, 3));
  g.setAttribute('shoeMeta', new THREE.InstancedBufferAttribute(sMeta, 2));
  g.instanceCount = count;
  g.userData.maxInstances = count;
  return g;
}

export function buildFelt04Sneakers(rig, model, sharedUniforms) {
  const dqUniforms = {
    real04: { value: rig.rotations },
    dual04: { value: rig.duals },
  };
  const shoeUniforms = {
    uShoeStyle:     { value: 0 },
    uShoePrimary:   { value: new THREE.Color('#f2c21a') },
    uShoeSecondary: { value: new THREE.Color('#ece4d2') },
    uShoeAccent:    { value: new THREE.Color('#18191e') },
    uShoeQuarter:   { value: new THREE.Color('#e4b315') },
    uShoeVamp:      { value: new THREE.Color('#f2c21a') },
    uShoeSole:      { value: new THREE.Color('#1d1e24') },
    uShoeLace:      { value: new THREE.Color('#1b1c22') },
  };

  const { mat, depthMat } = createSneakerMaterial(rig, dqUniforms, sharedUniforms, shoeUniforms);
  const pileMat = createShoePileMaterial(rig, dqUniforms, shoeUniforms);

  const group = new THREE.Group();
  group.name = 'Felt04.Sneakers';
  group.visible = false;
  model.add(group);

  // Lazy-build and cache each of the 4 distinct sneaker geometries + their 3D wool flyaway strands!
  const styleCache = new Map();
  let activeStyle = 'retro-runner';
  let activeColorId = 'bruce-yellow';
  let wantPile = true;
  let pileLod = 1.0;

  function ensureStyleBuilt(styleId) {
    const id = normalizeFelt04ShoeStyle(styleId);
    if (styleCache.has(id)) return styleCache.get(id);

    const sub = new THREE.Group();
    sub.name = `Felt04.ShoeStyle.${id}`;
    sub.visible = false;

    const leftGeo = buildLeftSneakerGeometry(id);
    assignSneakerWeights(rig, leftGeo, true);
    const leftMesh = new THREE.Mesh(leftGeo, mat);
    leftMesh.name = `Felt04.Shoe.${id}.Left`;
    leftMesh.castShadow = true;
    leftMesh.receiveShadow = true;
    leftMesh.frustumCulled = false;
    leftMesh.customDepthMaterial = depthMat;
    leftMesh.userData.feltAccessory = 'shoes';

    const rightGeo = mirrorSneakerGeometry(leftGeo);
    assignSneakerWeights(rig, rightGeo, false);
    const rightMesh = new THREE.Mesh(rightGeo, mat);
    rightMesh.name = `Felt04.Shoe.${id}.Right`;
    rightMesh.castShadow = true;
    rightMesh.receiveShadow = true;
    rightMesh.frustumCulled = false;
    rightMesh.customDepthMaterial = depthMat;
    rightMesh.userData.feltAccessory = 'shoes';

    const leftPileGeo = buildShoePileGeometry(leftGeo, 6500, 11);
    const leftPile = new THREE.Mesh(leftPileGeo, pileMat);
    leftPile.name = `Felt04.ShoePile.${id}.Left`;
    leftPile.frustumCulled = false;
    leftPile.userData.feltAccessory = 'shoes-pile';

    const rightPileGeo = buildShoePileGeometry(rightGeo, 6500, 29);
    const rightPile = new THREE.Mesh(rightPileGeo, pileMat);
    rightPile.name = `Felt04.ShoePile.${id}.Right`;
    rightPile.frustumCulled = false;
    rightPile.userData.feltAccessory = 'shoes-pile';

    sub.add(leftMesh, rightMesh, leftPile, rightPile);
    group.add(sub);

    const entry = { id, sub, meshes: [leftMesh, rightMesh], piles: [leftPile, rightPile], geos: [leftGeo, rightGeo, leftPileGeo, rightPileGeo] };
    styleCache.set(id, entry);
    return entry;
  }

  function syncPile() {
    for (const entry of styleCache.values()) {
      const show = wantPile && entry.id === activeStyle;
      for (const p of entry.piles) {
        p.visible = show;
        if (show) p.geometry.instanceCount = Math.max(1, Math.round(p.geometry.userData.maxInstances * pileLod));
      }
    }
  }

  function applyPalette(styleId, colorId) {
    const pal = resolveFelt04ShoePalette(styleId, colorId);
    activeColorId = pal.id;
    shoeUniforms.uShoePrimary.value.set(pal.primary);
    shoeUniforms.uShoeSecondary.value.set(pal.secondary);
    shoeUniforms.uShoeAccent.value.set(pal.accent);
    shoeUniforms.uShoeQuarter.value.set(pal.quarter);
    shoeUniforms.uShoeVamp.value.set(pal.vamp);
    shoeUniforms.uShoeSole.value.set(pal.sole);
    shoeUniforms.uShoeLace.value.set(pal.lace);
    return pal;
  }

  function setStyle(styleId, colorId = null) {
    const next = normalizeFelt04ShoeStyle(styleId);
    const def = FELT04_SHOE_STYLE_MAP[next];
    activeStyle = next;
    shoeUniforms.uShoeStyle.value = def.mode;
    ensureStyleBuilt(next);
    for (const [id, entry] of styleCache) entry.sub.visible = id === next;
    applyPalette(next, colorId ?? def.defaultColor);
    syncPile();
    return { style: next, color: activeColorId };
  }

  function setColor(colorId) {
    return applyPalette(activeStyle, colorId);
  }

  // Build default style lazily only when first shown or switched
  const initEntry = ensureStyleBuilt(activeStyle);
  initEntry.sub.visible = true;
  applyPalette(activeStyle, activeColorId);

  return {
    group,
    get meshes() { return styleCache.get(activeStyle)?.meshes || []; },
    get style() { return activeStyle; },
    get color() { return activeColorId; },
    setVisible(vis) {
      group.visible = !!vis;
      if (vis) {
        ensureStyleBuilt(activeStyle);
        for (const [id, entry] of styleCache) entry.sub.visible = id === activeStyle;
        syncPile();
      }
    },
    setStyle,
    setColor,
    setPileState(showPile, lod = 1.0) {
      wantPile = !!showPile;
      pileLod = THREE.MathUtils.clamp(Number(lod) || 0, 0, 1);
      syncPile();
    },
    dispose() {
      group.removeFromParent();
      for (const entry of styleCache.values()) {
        for (const g of entry.geos) g.dispose();
      }
      styleCache.clear();
      mat.dispose();
      depthMat.dispose();
      pileMat.dispose();
    },
  };
}

// ============================================================================
// Minimalist Japanese Glass Safety-Bead Face ("豆豆眼") for Next 04 Head
// ============================================================================
function createGlassBeadMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 vN;
      varying vec3 vViewPos;
      void main() {
        vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vN;
      varying vec3 vViewPos;
      void main() {
        vec3 n = normalize(vN);
        vec3 v = normalize(vViewPos);
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        // Deep velvety pitch-black obsidian Japanese glass safety-bead eye (no grey washout!)
        vec3 base = vec3(0.0018, 0.0014, 0.0013);
        float upperEnv = smoothstep(0.22, 0.90, dot(n, normalize(vec3(-0.35, 0.78, 0.52))));
        float lowerRefl = smoothstep(0.62, 0.96, dot(n, normalize(vec3(0.42, -0.62, 0.66))));
        vec3 col = base + vec3(0.012, 0.010, 0.009) * upperEnv + vec3(0.018, 0.014, 0.011) * lowerRefl;

        vec3 h1 = normalize(normalize(vec3(-0.36, 0.55, 0.76)) + v);
        float spec1 = smoothstep(0.962, 0.986, max(0.0, dot(n, h1)));
        vec3 h2 = normalize(normalize(vec3(0.32, -0.42, 0.85)) + v);
        float spec2 = smoothstep(0.988, 0.997, max(0.0, dot(n, h2))) * 0.36;

        float fres = pow(1.0 - ndv, 3.4) * 0.045;
        col += vec3(0.14, 0.12, 0.10) * fres;
        col = mix(col, vec3(1.0, 0.988, 0.95), clamp(spec1 + spec2, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

// Full Next 03 3D surface-conforming comic expression system (12 eyes x 12 mouths x 5 brows
// x 12 presets) transplanted cleanly onto Next 04's sculpted head mesh!
// Projects every eye, brow, mouth, and tear mesh directly onto Next 04's actual front-face
// triangles via 2D barycentric raycast so expressions hug Next 04's nose bridge & cheeks
// with zero floating and zero clipping, while auto-matching Next 04's 4 materials!
export function buildFelt04ComicFace(rig, trunkGeo) {
  const headJoint = rig.byName.head;
  const hRest = headJoint.rest; // (0, 1569, 3) mm

  // Calibrated mapping from Next 03 face-expr local metres to Next 04 head-local metres:
  //   eyes (y=0.069, x=+-0.032) -> Next 04 world y=1656.2 mm, x=+-28.8 mm
  //   brows (y=0.104)           -> Next 04 world y=1685.9 mm (exact brow ridge!)
  //   mouth (y=-0.003)          -> Next 04 world y=1595.0 mm (clean philtrum/chin balance!)
  const SX = 0.90, SY = 0.85, SZ = 0.90;
  const OFF_Y = 0.0285; // metres above head.rest.y (1569 -> 1597.5 mm origin)

  // Extract front-facing head triangles (rest-world mm) once for exact surface projection
  const frontTris = [];
  const pos = trunkGeo?.attributes?.position;
  const idx = trunkGeo?.index?.array;
  if (pos && idx) {
    for (let i = 0; i < idx.length; i += 3) {
      const ia = idx[i], ib = idx[i + 1], ic = idx[i + 2];
      const az = pos.getZ(ia), bz = pos.getZ(ib), cz = pos.getZ(ic);
      if (az < 18 && bz < 18 && cz < 18) continue;
      const ay = pos.getY(ia), by = pos.getY(ib), cy = pos.getY(ic);
      if ((ay < 1532 && by < 1532 && cy < 1532) || (ay > 1748 && by > 1748 && cy > 1748)) continue;
      const ax = pos.getX(ia), bx = pos.getX(ib), cx = pos.getX(ic);
      if (Math.abs(ax) > 95 && Math.abs(bx) > 95 && Math.abs(cx) > 95) continue;
      const minX = Math.min(ax, bx, cx), maxX = Math.max(ax, bx, cx);
      const minY = Math.min(ay, by, cy), maxY = Math.max(ay, by, cy);
      frontTris.push([ax, ay, az, bx, by, bz, cx, cy, cz, minX, maxX, minY, maxY]);
    }
  }

  function zAt(fx, fy) {
    const wx = fx * SX * 1000;
    const wy = hRest.y + OFF_Y * 1000 + fy * SY * 1000;
    let bestZ = -Infinity;
    for (let i = 0; i < frontTris.length; i++) {
      const t = frontTris[i];
      if (wx < t[9] - 0.5 || wx > t[10] + 0.5 || wy < t[11] - 0.5 || wy > t[12] + 0.5) continue;
      const ax = t[0], ay = t[1], az = t[2];
      const bx = t[3], by = t[4], bz = t[5];
      const cx = t[6], cy = t[7], cz = t[8];
      const v0x = cx - ax, v0y = cy - ay;
      const v1x = bx - ax, v1y = by - ay;
      const v2x = wx - ax, v2y = wy - ay;
      const den = v0x * v1y - v1x * v0y;
      if (Math.abs(den) < 1e-8) continue;
      const inv = 1 / den;
      const u = (v2x * v1y - v1x * v2y) * inv;
      const v = (v0x * v2y - v2x * v0y) * inv;
      if (u >= -0.02 && v >= -0.02 && u + v <= 1.02) {
        const z = az + u * (cz - az) + v * (bz - az);
        if (z > bestZ) bestZ = z;
      }
    }
    if (bestZ > -Infinity) return ((bestZ - hRest.z) * 0.001) / SZ;
    // Smooth fallback if a point falls slightly past the sampled front-face triangles
    let nearD = Infinity, nearZ = 90;
    for (let i = 0; i < frontTris.length; i++) {
      const t = frontTris[i];
      const dx = (t[0] + t[3] + t[6]) / 3 - wx;
      const dy = (t[1] + t[4] + t[7]) / 3 - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 < nearD) { nearD = d2; nearZ = (t[2] + t[5] + t[8]) / 3; }
    }
    return ((nearZ - hRest.z) * 0.001) / SZ;
  }

  const group = new THREE.Group();
  group.name = 'Felt04.ComicFace';
  group.position.set(0, OFF_Y, 0);
  group.scale.set(SX, SY, SZ);
  group.visible = false;
  headJoint.bone.add(group);

  const faceRig = buildFaceRig(group, zAt);
  faceRig.setArtStyle('wool-felt');
  faceRig.set(DEFAULT_FACE);

  function setMaterial(matId) {
    // wool-felt uses glossy obsidian Japanese glass safety-bead eyes + warm felt ink;
    // flocked-suede / sculpt-clay / soft-wax use sleek matte-satin designer-toy vinyl-toy style!
    faceRig.setArtStyle(matId === 'wool-felt' ? 'wool-felt' : 'vinyl-toy');
  }

  return {
    group,
    faceRig,
    get state() { return faceRig.state; },
    setExpr(expr) { return faceRig.set(normalizeFace(expr)); },
    setMaterial,
    setVisible(vis) { group.visible = !!vis; },
    dispose() {
      group.removeFromParent();
      const mats = new Set();
      group.traverse(o => {
        if (o.isMesh) {
          o.geometry?.dispose?.();
          if (o.material) mats.add(o.material);
        }
      });
      for (const m of mats) m.dispose?.();
    },
  };
}

// Upgraded designer-toy minimalist bead face:
// Larger plump glass beads (+30%), slightly lower & wider in natural orbital hollows,
// calm friendly flat-curved brows & warm smile balanced closer to nose.
export function buildFelt04BeadFace(rig) {
  const headJoint = rig.byName.head;
  const hRest = headJoint.rest;
  const toHeadLocal = (xMm, yMm, zMm) => new V3(
    (xMm - hRest.x) * 0.001,
    (yMm - hRest.y) * 0.001,
    (zMm - hRest.z) * 0.001,
  );

  const group = new THREE.Group();
  group.name = 'Felt04.BeadFace';
  group.visible = false;

  const beadMat = createGlassBeadMaterial();
  const browMat = new THREE.MeshStandardMaterial({
    color: 0x4f3628, // warm cocoa-brown wool thread (soft & natural against cream wool!)
    roughness: 1.0,
    metalness: 0.0,
  });
  const mouthMat = new THREE.MeshStandardMaterial({
    color: 0x763f30, // warm cocoa-terracotta craft stitch matching real needle-felted dolls
    roughness: 1.0,
    metalness: 0.0,
  });

  const disposables = [beadMat, browMat, mouthMat];

  // 1) Plump obsidian glass safety-bead eyes (r = 6.7 mm, warmly nestled at x = +/-29.5, y = 1656)
  const eyeGeo = new THREE.SphereGeometry(0.0067, 22, 18);
  eyeGeo.scale(0.96, 1.04, 0.82);
  disposables.push(eyeGeo);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, beadMat);
    eye.name = s === 1 ? 'Felt04.Eye.Left' : 'Felt04.Eye.Right';
    eye.position.copy(toHeadLocal(s * 29.5, 1656.0, 88.6));
    eye.rotation.y = s * 0.34;
    eye.castShadow = false;
    eye.receiveShadow = false;
    eye.userData.feltAccessory = 'face';
    group.add(eye);
  }

  // 2) Delicate matte warm cocoa-brown brows gently nestled half-deep into the brow wool
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const bx = s * mix(21.5, 34.5, t);
      const by = 1673.0 + 1.0 * Math.sin(t * Math.PI) + 0.4 * t;
      const bz = mix(93.6, 87.4, t) + 0.35;
      pts.push(toHeadLocal(bx, by, bz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const browGeo = new THREE.TubeGeometry(curve, 12, 0.00105, 8, false);
    disposables.push(browGeo);
    const brow = new THREE.Mesh(browGeo, browMat);
    brow.name = s === 1 ? 'Felt04.Brow.Left' : 'Felt04.Brow.Right';
    brow.userData.feltAccessory = 'face';
    group.add(brow);
  }

  // 3) Delicate matte warm cocoa-terracotta stitched smile tucked softly into the wool (y = 1595)
  {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const u = (i / 12) * 2 - 1;
      const mx = u * 9.8;
      const my = 1594.8 + 2.4 * u * u;
      const mz = 98.75 - 0.012 * mx * mx + 0.25;
      pts.push(toHeadLocal(mx, my, mz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const mouthGeo = new THREE.TubeGeometry(curve, 16, 0.0010, 8, false);
    disposables.push(mouthGeo);
    const mouth = new THREE.Mesh(mouthGeo, mouthMat);
    mouth.name = 'Felt04.Mouth';
    mouth.userData.feltAccessory = 'face';
    group.add(mouth);
  }

  headJoint.bone.add(group);

  return {
    group,
    setVisible(vis) { group.visible = !!vis; },
    dispose() {
      group.removeFromParent();
      for (const d of disposables) d.dispose();
    },
  };
}
