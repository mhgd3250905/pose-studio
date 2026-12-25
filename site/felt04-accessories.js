// External 3D accessories for Next 04 independent mannequin:
//   1. Classic Bruce Lee Retro Runner Sneakers: smooth rounded toe box enclosing footField,
//      dual-quaternion heel->toe forefoot flex, real 3D crisscrossed laces & raised tongue,
//      and a per-pixel anti-aliased fragment shader for razor-sharp Onitsuka/Game-of-Death
//      crossing black side stripes, cream+black wedge midsole, sawtooth dark outsole & T-toe cap.
//   2. Minimalist Japanese Glass Safety-Bead Face ("豆豆眼"): plump obsidian dome eyes with
//      crisp studio-window catchlights + gentle relaxed brows & friendly arc smile.

import * as THREE from './vendor/three.module.min.js';
import { oppositeGeometry } from './felt04/mannequin.js';
import { buildFaceRig, DEFAULT_FACE, normalizeFace } from './face-expr.js';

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

// Smooth rounded athletic retro-runner planform in local left-foot mm.
// Uses a true rounded elliptical toe box & full heel cup (NO pinched triangular beak!).
function runnerPlanPoint(a, expand = 0) {
  const ca = Math.cos(a), sa = Math.sin(a); // a=0 front (+Z), PI/2 lateral (+X), PI rear (-Z), 3PI/2 medial (-X)
  const rear = -69 - expand;
  const front = 215 + expand;
  const midZ = 0.5 * (rear + front);
  const halfL = 0.5 * (front - rear);
  const fz = midZ + halfL * ca;

  // Smooth lateral/medial width profile along z (broad athletic forefoot, gently curved waist, full heel)
  const waistMed = 3.5 * Math.exp(-Math.pow((fz - 38) / 38, 2));
  const waistLat = 1.8 * Math.exp(-Math.pow((fz - 34) / 36, 2));
  const medW = mix(40.0, 56.5, smoothstep(-18, 128, fz)) - waistMed + expand;
  const latW = mix(41.0, 59.5, smoothstep(-18, 122, fz)) - waistLat + expand;

  // True smooth rounded ellipse (|sa|^0.78 keeps the front toe box generously rounded!)
  const sgn = sa < 0 ? -1 : 1;
  const roundS = sgn * Math.pow(Math.abs(sa), 0.78);
  const wSide = sa < 0 ? medW : latW;
  // Subtle medial big-toe shift at very front so silhouette tracks anatomical foot naturally
  const toeShift = -7.0 * smoothstep(130, 210, fz);
  const fx = toeShift * (1 - Math.abs(sa)) + roundS * wSide;

  // Sleek retro-runner height profile & gentle forefoot rocker only past z > 184
  const collarH = mix(90, 96, smoothstep(5, 52, fz));
  const vampSlope = mix(80, 42, smoothstep(32, 145, fz));
  const toeDrop = mix(42, 27, smoothstep(145, 204, fz));
  let topY = fz < 45 ? collarH : (fz < 145 ? vampSlope : toeDrop);
  topY = mix(15, topY, Math.pow(clamp((front - fz) / 24, 0, 1), 0.36));
  topY = mix(18, topY, Math.pow(clamp((fz - rear) / 16, 0, 1), 0.36));
  const rocker = 4.6 * Math.pow(clamp((fz - 184) / 34, 0, 1), 1.6);

  return { fx, fz, topY: topY + expand * 0.65, rocker, ca, sa };
}

// Append a closed 3D tube segment (e.g., shoelace cord) directly into vertex arrays.
// `partTag`: 0 = main shoe body (fragment-shaded), 1 = jet-black 3D shoelace cord!
function appendTube(positions, locals, parts, indices, ptsLocal, radius, segs = 10, radSegs = 8, partTag = 1) {
  const curve = new THREE.CatmullRomCurve3(ptsLocal.map(p => new V3(p[0], p[1], p[2])));
  const frames = curve.computeFrenetFrames(segs, false);
  const baseIdx = positions.length / 3;
  const pt = new V3();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = curve.getPointAt(t);
    const N = frames.normals[i], B = frames.binormals[i];
    // Taper tips slightly so lace ends tuck cleanly into eyelets
    const r = radius * (i === 0 || i === segs ? 0.55 : 1.0);
    for (let j = 0; j < radSegs; j++) {
      const ang = (j / radSegs) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      pt.copy(c).addScaledVector(N, r * ca).addScaledVector(B, r * sa);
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
  // Close start & end caps cleanly so every lace piece is watertight too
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

// Build outward-wound BufferGeometry for the LEFT classic Bruce Lee Retro Runner
// in Next 04 world mm, with exact local-foot attributes (`shoeLocal`, `shoeMeta`) for
// razor-sharp per-pixel stripes/midsole/collar shading + real 3D crisscrossed shoelaces!
export function buildLeftSneakerGeometry() {
  const N = 80;
  const wedgeTopY = z => mix(16.5, 24.5, 1 - smoothstep(-28, 128, z));
  const soleTopY = z => mix(6.8, 8.8, 1 - smoothstep(-35, 125, z));

  const rings = [];
  const pushRing = (expand, yFn, vUpper = 0) => {
    const pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const p = runnerPlanPoint(a, expand);
      const fy = yFn(p.fx, p.fz, p);
      pts.push({ fx: p.fx, fy, fz: p.fz, vUpper });
    }
    rings.push(pts);
  };

  // 0: flat bottom sole inner rim (y = 0.0!)
  pushRing(-5.0, (_x, _z, p) => Math.max(0, p.rocker), -0.35);
  // 1: serrated retro shark-tooth outsole bottom rim
  pushRing(1.5, (_x, z, p) => {
    const tooth = (0.5 + 0.5 * Math.cos(z * 0.48)) * smoothstep(-60, -44, z) * (1 - smoothstep(186, 200, z));
    return Math.max(0, p.rocker + tooth * 2.0);
  }, -0.30);
  // 2: outsole sidewall top
  pushRing(2.3, (_x, z, p) => soleTopY(z) + p.rocker, -0.22);
  // 3: EVA midsole lower band
  pushRing(2.5, (_x, z, p) => mix(soleTopY(z), wedgeTopY(z), 0.36) + p.rocker, -0.14);
  // 4: EVA midsole upper band
  pushRing(1.7, (_x, z, p) => wedgeTopY(z) + p.rocker, -0.05);
  // 5: upper featherline tucked cleanly onto midsole welt
  pushRing(0.4, (_x, z, p) => wedgeTopY(z) + 1.0 + p.rocker, 0.0);

  // 6..15: smooth aerodynamic retro-runner upper rising over instep & rounded toe box to ankle collar
  const domeSteps = 10;
  for (let s = 1; s <= domeSteps; s++) {
    const t = s / domeSteps;
    const arch = Math.sin(t * Math.PI * 0.5);
    const shrink = 1 - Math.pow(t, 1.55) * 0.44;
    const pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const frontEnd = mix(214.5, 58, Math.pow(t, 1.48));
      const rearEnd = mix(-69.0, -42, Math.pow(t, 1.35));
      const midZ = 0.5 * (rearEnd + frontEnd);
      const halfL = 0.5 * (frontEnd - rearEnd);
      const fz = midZ + halfL * ca;

      // Evaluate planform width smoothly at fz
      const waistMed = 3.5 * Math.exp(-Math.pow((fz - 38) / 38, 2));
      const waistLat = 1.8 * Math.exp(-Math.pow((fz - 34) / 36, 2));
      const medW = mix(40.0, 56.5, smoothstep(-18, 128, fz)) - waistMed + 0.4;
      const latW = mix(41.0, 59.5, smoothstep(-18, 122, fz)) - waistLat + 0.4;
      const sgn = sa < 0 ? -1 : 1;
      const roundS = sgn * Math.pow(Math.abs(sa), 0.80);
      const baseHalfW = sa < 0 ? medW : latW;
      const toeShift = -7.0 * smoothstep(130, 210, fz);

      const collarH = mix(90, 96, smoothstep(5, 52, fz));
      const vampSlope = mix(80, 42, smoothstep(32, 145, fz));
      const toeDrop = mix(42, 27, smoothstep(145, 204, fz));
      let topY = fz < 45 ? collarH : (fz < 145 ? vampSlope : toeDrop);
      topY = mix(16, topY, Math.pow(clamp((215 - fz) / 24, 0, 1), 0.36));
      topY = mix(18, topY, Math.pow(clamp((fz + 69) / 16, 0, 1), 0.36));
      const rocker = 4.6 * Math.pow(clamp((fz - 184) / 34, 0, 1), 1.6);

      const baseH = wedgeTopY(fz) + 1.0 + rocker;
      const collarDip = -10.5 * Math.exp(-Math.pow((fz - 4) / 26, 2));
      const heelBump = 5.5 * smoothstep(-24, -46, fz);
      const tongueRise = 7.5 * smoothstep(28, 56, fz);
      const collarY = 89.5 + collarDip + heelBump + tongueRise;
      const vampY = Math.max(topY + 5.0, baseH + 14.0);
      const targetTopY = mix(vampY, collarY, smoothstep(58, 34, fz));
      const fy = mix(baseH, targetTopY, Math.pow(arch, 0.88));

      const targetHalfW = mix(baseHalfW * shrink, 35.0, Math.pow(t, 1.85));
      const fx = mix(toeShift * (1 - Math.abs(sa)), 0.0, Math.pow(t, 1.6)) + roundS * targetHalfW;
      pts.push({ fx, fy, fz, vUpper: t });
    }
    rings.push(pts);
  }

  // 16..17: padded ankle collar roll tucking cleanly inside ankle opening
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

  // Real 3D crisscrossed black shoelaces hugging the instep roof (z = 64..134 mm)!
  const instepTopY = z => {
    const vamp = mix(80, 42, smoothstep(32, 145, z));
    return vamp + 5.2;
  };
  const laceZs = [68, 84, 100, 116, 132];
  for (let k = 0; k < laceZs.length; k++) {
    const z0 = laceZs[k];
    const halfSpan = mix(19.0, 15.5, k / (laceZs.length - 1));
    // Crisp arched horizontal/slightly crossed lace bar sitting proud (+1.4 mm) over the tongue
    const zMid = z0 + (k < laceZs.length - 1 ? 3.5 : 0);
    const ySide = instepTopY(z0) - 2.8;
    const yMid = instepTopY(zMid) + 1.6;
    appendTube(positions, locals, parts, indices, [
      [-halfSpan, ySide, z0],
      [-halfSpan * 0.45, yMid, zMid - 1.0],
      [halfSpan * 0.45, yMid, zMid + 1.0],
      [halfSpan, ySide, z0],
    ], 1.75, 10, 8, 1);
    if (k < laceZs.length - 1) {
      const z1 = laceZs[k + 1];
      const hs1 = mix(19.0, 15.5, (k + 1) / (laceZs.length - 1));
      const ySide1 = instepTopY(z1) - 2.8;
      const yCross = instepTopY(0.5 * (z0 + z1)) + 1.4;
      // Diagonal criss-cross cord
      appendTube(positions, locals, parts, indices, [
        [-halfSpan * 0.92, ySide + 0.5, z0 + 1],
        [0, yCross + 0.6, 0.5 * (z0 + z1)],
        [hs1 * 0.92, ySide1 + 0.5, z1 - 1],
      ], 1.5, 8, 6, 1);
      appendTube(positions, locals, parts, indices, [
        [halfSpan * 0.92, ySide + 0.5, z0 + 1],
        [0, yCross - 0.1, 0.5 * (z0 + z1)],
        [-hs1 * 0.92, ySide1 + 0.5, z1 - 1],
      ], 1.5, 8, 6, 1);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('shoeLocal', new THREE.Float32BufferAttribute(locals, 3));
  g.setAttribute('shoeMeta', new THREE.Float32BufferAttribute(parts, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.userData = { segmented: true, part: 'shoe', bone: 'leftFoot' };
  return g;
}

// Mirror left sneaker geometry cleanly to right foot while keeping local-foot shoeLocal/shoeMeta intact!
function mirrorSneakerGeometry(leftGeo) {
  const rightGeo = oppositeGeometry(leftGeo);
  // Copy shoeLocal (same local-foot symmetry!) & shoeMeta so right shoe gets identical crisp stripes!
  const lLoc = leftGeo.attributes.shoeLocal;
  const lMeta = leftGeo.attributes.shoeMeta;
  rightGeo.setAttribute('shoeLocal', new THREE.Float32BufferAttribute(new Float32Array(lLoc.array), 3));
  rightGeo.setAttribute('shoeMeta', new THREE.Float32BufferAttribute(new Float32Array(lMeta.array), 2));
  rightGeo.userData = { segmented: true, part: 'shoe', bone: 'rightFoot' };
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

// Per-pixel anti-aliased Bruce Lee Retro Runner material with dual-quaternion heel->toe flex.
function createSneakerMaterial(rig, dqUniforms, sharedUniforms) {
  const count = rig.joints.length;
  const dqHeader = `
    attribute vec3 joints04;
    attribute vec2 blend04;
    attribute vec3 shoeLocal;
    attribute vec2 shoeMeta;
    uniform vec4 real04[${count}], dual04[${count}];
    varying vec3 vShoeLocal;
    varying vec2 vShoeMeta;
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

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  });
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, dqUniforms);
    shader.uniforms.uFeltMode = sharedUniforms.uFeltMode;
    shader.vertexShader = dqHeader + shader.vertexShader
      .replace('void main() {', `void main() {
        vShoeLocal = shoeLocal;
        vShoeMeta = shoeMeta;
        vec3 moved04 = position, norm04 = normal;
        poseShoe04(moved04, norm04);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = moved04;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = norm04;');
    shader.fragmentShader = `
      uniform float uFeltMode;
      varying vec3 vShoeLocal;
      varying vec2 vShoeMeta;
      float aaStep(float edge, float val) {
        float w = max(fwidth(val) * 1.15, 0.45);
        return smoothstep(edge - w, edge + w, val);
      }
      float aaBand(float dist, float halfW) {
        float w = max(fwidth(dist) * 1.25, 0.55);
        return 1.0 - smoothstep(halfW - w, halfW + w, abs(dist));
      }
    ` + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 sl = vShoeLocal;
        float fx = sl.x, fy = sl.y, fz = sl.z, ax = abs(fx);
        float partTag = vShoeMeta.x;
        float vUp = vShoeMeta.y;

        // Palette in linear RGB matching iconic Bruce Lee yellow (#f2c21a) + jet black + cream EVA
        vec3 cYellow   = vec3(0.885, 0.525, 0.014);
        vec3 cSuedeToe = vec3(0.760, 0.430, 0.011);
        vec3 cBlack    = vec3(0.018, 0.019, 0.024);
        vec3 cSole     = vec3(0.022, 0.023, 0.028);
        vec3 cCream    = vec3(0.865, 0.820, 0.720);
        vec3 cCollar   = vec3(0.028, 0.030, 0.036);

        vec3 col = cYellow;
        if (partTag > 0.5) {
          // Real 3D dark shoelace cords
          col = cBlack * 1.15;
        } else {
          float rocker = 4.6 * pow(clamp((fz - 184.0) / 34.0, 0.0, 1.0), 1.6);
          float soleTop = mix(6.8, 8.8, 1.0 - smoothstep(-35.0, 125.0, fz)) + rocker;
          float wedgeTop = mix(16.5, 24.5, 1.0 - smoothstep(-28.0, 128.0, fz)) + rocker;

          // Subtle tonal golden-suede T-toe cap & eyelet stay panel
          float tToe = aaStep(152.0, fz + 0.14 * ax) * (1.0 - aaStep(0.62, vUp));
          float tToeStitch = aaBand(fz + 0.14 * ax - 152.0, 1.1) * (1.0 - aaStep(0.62, vUp));
          float eyeStay = (1.0 - aaStep(25.0, ax)) * aaStep(56.0, fz) * (1.0 - aaStep(148.0, fz)) * aaStep(0.42, vUp);
          col = mix(col, cSuedeToe, clamp(tToe * 0.48 + eyeStay * 0.32, 0.0, 1.0));
          col *= 1.0 - 0.14 * tToeStitch;

          // Razor-sharp iconic Onitsuka Tiger / Game-of-Death crossing black stripes on BOTH flanks!
          float flankMask = aaStep(24.0, ax) * aaStep(0.03, vUp) * (1.0 - aaStep(0.84, vUp));
          // Two crisp parallel diagonal stripes slanting forward-down from eyelets to midfoot
          float diagCoord = fz + (fy - 38.0) * 0.88;
          float d1 = aaBand(diagCoord - 72.0, 4.4);
          float d2 = aaBand(diagCoord - 97.0, 4.4);
          float diagSpan = aaStep(28.0, fz) * (1.0 - aaStep(132.0, fz)) * aaStep(wedgeTop + 2.0, fy);
          float diagStripes = max(d1, d2) * diagSpan;

          // Two crisp sweeping horizontal stripes curving from forefoot back around heel counter
          float sweepBaseY = mix(34.0, 56.0, smoothstep(138.0, -35.0, fz));
          float h1 = aaBand(fy - sweepBaseY, 4.3);
          float h2 = aaBand(fy - (sweepBaseY - 12.0), 3.6) * aaStep(20.0, fz);
          float hSpan = (1.0 - aaStep(140.0, fz)) * aaStep(-62.0, fz);
          float horizStripes = max(h1, h2) * hSpan;

          float sideStripes = clamp(max(diagStripes, horizStripes) * flankMask, 0.0, 1.0);
          col = mix(col, cBlack, sideStripes);

          // Crisp sculpted jet-black heel tab patch at upper rear
          float heelTab = (1.0 - aaStep(-38.0, fz)) * aaStep(54.0, fy) * (1.0 - aaStep(23.0, ax));
          col = mix(col, cBlack, heelTab);

          // Crisp dark padded collar lining & rim
          float collarMask = aaStep(0.92, vUp);
          col = mix(col, cCollar, collarMask);

          // Crisp midsole band (off-white EVA + iconic sleek black rear racing wedge)
          float isMidsole = 1.0 - aaStep(wedgeTop + 0.5, fy);
          float isOutsole = 1.0 - aaStep(soleTop + 0.4, fy);
          // Bold rear wedge stripe tapers cleanly from heel to midfoot (stops cleanly at z = 76 — ZERO toe notch!)
          float wedgeMidY = mix(soleTop, wedgeTop, 0.36);
          float wedgeBand = aaStep(wedgeMidY, fy) * (1.0 - aaStep(wedgeTop - 1.2, fy)) * (1.0 - aaStep(72.0, fz));
          vec3 midCol = mix(cCream, cBlack, wedgeBand * 0.96);
          // Clean subtle stitch shadow line right along the upper/midsole welt
          float weltLine = aaBand(fy - (wedgeTop + 0.8), 1.0);
          col *= 1.0 - 0.22 * weltLine;
          col = mix(col, midCol, isMidsole);
          col = mix(col, cSole, isOutsole);

          // Subtle rounded dark rubber front toe bumper (ONLY bottom rim z > 205, below midsole top — clean!)
          float toeGuard = aaStep(204.0, fz) * (1.0 - aaStep(wedgeTop + 2.5, fy));
          col = mix(col, cSole, toeGuard * 0.95);
        }

        // Subtle tactile grain matching active Next 04 material
        float micro = fract(sin(dot(floor(sl.xz * 2.2), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        col *= 1.0 + micro * (uFeltMode < 1.5 ? 0.035 : 0.02);
        diffuseColor.rgb *= col;
      `)
      .replace('#include <opaque_fragment>', `
        vec3 nV = normalize(normal);
        vec3 vD = normalize(vViewPosition);
        float ndv = clamp(dot(nV, vD), 0.0, 1.0);
        float suedeRim = pow(1.0 - ndv, 2.45);
        outgoingLight += mix(diffuseColor.rgb, vec3(0.98, 0.94, 0.86), 0.22) * suedeRim * (uFeltMode < 1.5 ? 0.18 : 0.11);
        #include <opaque_fragment>
      `);
  };
  mat.customProgramCacheKey = () => 'felt04-sneaker-dq-v2';

  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depthMat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, dqUniforms);
    shader.vertexShader = dqHeader + shader.vertexShader
      .replace('void main() {', `void main() {
        vec3 moved04 = position, norm04 = normal;
        poseShoe04(moved04, norm04);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = moved04;');
  };
  depthMat.customProgramCacheKey = () => 'felt04-sneaker-dq-depth-v2';

  return { mat, depthMat };
}

export function buildFelt04Sneakers(rig, model, sharedUniforms) {
  const dqUniforms = {
    real04: { value: rig.rotations },
    dual04: { value: rig.duals },
  };
  const { mat, depthMat } = createSneakerMaterial(rig, dqUniforms, sharedUniforms);

  const leftGeo = buildLeftSneakerGeometry();
  assignSneakerWeights(rig, leftGeo, true);
  const leftMesh = new THREE.Mesh(leftGeo, mat);
  leftMesh.name = 'Felt04.Shoe.Left';
  leftMesh.castShadow = true;
  leftMesh.receiveShadow = true;
  leftMesh.frustumCulled = false;
  leftMesh.customDepthMaterial = depthMat;
  leftMesh.userData.feltAccessory = 'shoes';

  const rightGeo = mirrorSneakerGeometry(leftGeo);
  assignSneakerWeights(rig, rightGeo, false);
  const rightMesh = new THREE.Mesh(rightGeo, mat);
  rightMesh.name = 'Felt04.Shoe.Right';
  rightMesh.castShadow = true;
  rightMesh.receiveShadow = true;
  rightMesh.frustumCulled = false;
  rightMesh.customDepthMaterial = depthMat;
  rightMesh.userData.feltAccessory = 'shoes';

  const group = new THREE.Group();
  group.name = 'Felt04.Sneakers';
  group.visible = false;
  group.add(leftMesh, rightMesh);
  model.add(group);

  return {
    group,
    meshes: [leftMesh, rightMesh],
    setVisible(vis) { group.visible = !!vis; },
    dispose() {
      group.removeFromParent();
      leftGeo.dispose();
      rightGeo.dispose();
      mat.dispose();
      depthMat.dispose();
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
