// Sleek overlapping finger phalanges & palm-only forearm builder for Next 04 Studio.
// Preserves Next 04's approved hand-form.js silhouette while giving all 30 finger phalanges
// concentric overlapping shells + joint-light hinge normal fusion so open hands stay
// sleek and continuous while fists, grips, and finger poses close cleanly without webbing drag.

import * as THREE from './vendor/three.module.min.js';
import { digits, limbField } from './felt04/hand-form.js';
import { oppositeGeometry } from './felt04/mannequin.js';
import { makeSlices, segmentSlices } from './felt04/mannequin-field.js';

const V3 = THREE.Vector3;
const sin63 = Math.sin(0.63);
const cos63 = Math.cos(0.63);

const SN9 = Math.sin(Math.PI / 20);
const CS9 = Math.cos(Math.PI / 20);

function mix(a, b, t) { return a + (b - a) * t; }
function clamp(x, a = 0, b = 1) { return Math.max(a, Math.min(b, x)); }
function ease(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0);
  return Math.min(a, b) - h * h / (4 * k);
}
function bell(x) { return Math.exp(-x * x); }
function ellipsoid(x, y, z, a, b, c) {
  x /= a; y /= b; z /= c;
  return (Math.sqrt(x * x + y * y + z * z) - 1) * Math.min(a, b, c);
}

// Smooth anatomical sculpted foot SDF for Studio Next 04 (local left-foot mm: origin on floor
// below ankle, +Z forward, -X medial/big toe, +X lateral/pinky toe).
// Eliminates the boxy lateral 5th-metatarsal lump and rough chopped toe slits of the raw
// coarse-sampled field, delivering one flowing organic silhouette from heel through arch to
// five softly nestled rounded toes (matches ankle & grounding bounds 100%).
function sculptedStudioFootField(x, y, z) {
  // 1) Smooth ankle & Achilles column matching legField(90..115) transition
  const rAnk = 26 + 3 * ease(70, 92, y) + 2 * ease(92, 122, y);
  const aAnk = y < 49 ? (49 - y) / 29 : (y > 122 ? (y - 122) / 20 : 0);
  const ax = x / rAnk, az = z / (36 + 3 * ease(89, 64, y));
  let d = (Math.sqrt(ax * ax + az * az + aAnk * aAnk) - 1) * rAnk;

  // 2) Flowing C2-smooth medial (-X) and lateral (+X) foot margins with authentic barefoot
  //    ball-of-foot flare (sleek heel & arch waist widening gracefully across metatarsals —
  //    ZERO angular lateral lump, ZERO narrow sock-last pinch!)
  const xMed = -29.5 + 4.4 * bell((z - 38) / 34) - 16.0 * ease(36, 138, z);
  const xLat = 29.5 + 21.0 * ease(-16, 128, z) - 2.6 * ease(134, 174, z);
  const cx = 0.5 * (xMed + xLat);
  const hw = Math.max(18, 0.5 * (xLat - xMed));
  const u = (x - cx) / hw; // -1 medial edge, +1 lateral edge

  // Smooth anatomical metatarsal-ridge curve zFront(x) positioned slightly behind toe tips
  // so the 5 sculpted rounded toe domes emerge cleanly in an authentic parabolic cascade!
  const sLat = clamp((x + 31) / 74, -0.35, 1.15);
  const zFront = 180.0 - 2.5 * sLat - 27.0 * sLat * sLat;

  // Smooth heel cup (rear) and gently curved metatarsal forefoot ridge (front)
  const endBack = Math.max(0, (-22 - z) / 36);
  const frontR = 26 - 3 * clamp(sLat, 0, 1);
  const endFront = Math.max(0, (z - (zFront - frontR)) / frontR);
  const end = Math.max(endBack, endFront);

  // Natural dorsal instep wedge (highest medially, tapering smoothly across forefoot & toes)
  const midArch = ease(-8, 46, z) * (1 - ease(58, 118, z));
  const arch = midArch * ease(0.30, -0.82, u);
  const instepTop = 70 - 38 * ease(-8, 140, z) + 8.5 * arch - 4.4 * u;
  const toeTop = 22.0 - 5.0 * clamp(sLat, 0, 1);
  const top = mix(instepTop, toeTop, ease(122, 174, z));
  const bottom = -6.0 + 22.0 * arch;
  const halfH = Math.max(6.8, 0.5 * (top - bottom));
  const v = (y - bottom) / halfH - 1;

  // Clean elliptical planform preserving full anatomical forefoot width (no 7% shrink!)
  const u2 = u * u, e2 = end * end;
  const hull = (Math.sqrt(u2 + e2 + v * v) - 1) * Math.min(hw, halfH);
  d = smin(d, hull, 25);

  // Subtle ankle malleoli & extensor tendon sweep (softened for sculpted elegance)
  d = smin(d, ellipsoid(x + 23.5, y - 75, z - 4, 9.5, 12.5, 13.5), 10);
  d = smin(d, ellipsoid(x - 23.5, y - 64, z + 9, 10.5, 14.5, 14.5), 11);
  d = smin(d, ellipsoid(x, y - 60, z + 30, 15, 29, 13), 10);

  // 3) Five plump, softly sculpted anatomical rounded toe domes kissing snugly along the
  //    parabolic cascade: unmistakable big-toe prominence + gentle rounded inter-toe
  //    scallops from top-down, grounded flat on y=0 (ZERO craft-knife V-slit, ZERO sock blob!)
  const toes = [
    [-31.6, 200.5, 13.8, 11.4,  0.04], // Big toe (hallux): full rounded dome
    [ -9.0, 197.0,  9.5,  9.7,  0.01], // 2nd toe: kisses big toe snugly with soft ~2 mm dimple
    [  9.0, 190.2,  8.7,  9.0, -0.03], // 3rd toe
    [ 25.0, 180.4,  8.2,  8.3, -0.06], // 4th toe
    [ 39.8, 167.8,  7.9,  7.7, -0.09], // 5th toe: flows smoothly into wide lateral ball arc
  ];
  for (let i = 0; i < toes.length; i++) {
    const [tx, tip, rx, hy, lean] = toes[i];
    const dz = z - tip;
    const len = rx * 1.55;
    const cxT = tx + lean * Math.min(0, dz + rx * 0.65);
    const dx = (x - cxT) / rx;
    // Lower vertical center + fuller fleshy underside so toe pads sit flat on y=0 (zero upward tip rocker!)
    const midY = hy * 0.68;
    const dy = y < midY ? (y - midY) / (hy * 0.86) : (y - midY) / (hy * 1.18);
    const df = Math.max((dz + rx * 0.78) / (rx * 0.78), (-dz - len * 1.6) / (len * 0.95), 0);
    const td = (Math.sqrt(dx * dx + dy * dy + df * df) - 1) * Math.min(rx, hy);
    // Refined sculptural fillet (3.4-4.0 mm) preserves soft rounded toe-tip scallops while staying cohesive!
    d = smin(d, td, i === 0 ? 3.8 : 3.4);
  }

  // Grounded flat plantar sole (heel, outer blade, ball & all 5 toe pads) with soft 2.0 mm floor fillet
  return -smin(-d, y, 2.0);
}

// Convert hand-form.js (u, v, w) millimetres to Next 04 standing right-handed mm (left side = +X).
function handPoint([u, v, w, r]) {
  const y = 880 - u / 0.995;
  const t = (1134 - y) / 254;
  const cx = 220 + 27 * t - 18 * (t - 1) ** 2;
  const cz = -19 + 38 * t - 15 * (t - 1) ** 2;
  return {
    pos: new V3(cx - v * sin63 - w * cos63, y, cz + v * cos63 - w * sin63),
    r,
  };
}

// Studio hip flexion/abduction pivot height (mm): lowered 27 mm from R89's 910 mm to 883 mm
// so the thigh's inner radius (~80 mm) sits dead-level with the trunk bottom (803 mm) whenever
// the leg lifts 90°+ in Breaking Flares, splits, side raises, or kicks — zero overhanging crotch bump.
export const FELT04_STUDIO_HIP_Y = 883;

// Studio trunk SDF matching the lowered hip pivot (883 mm): shifts the anterior hip-socket
// recess down by 27 mm (838..962 mm) so standing front hips stay flush without hollowing.
export function studioTrunkSlices() {
  const core = makeSlices('core');
  return y => {
    const field = core(y);
    if (y >= 962) return field;
    const reach = 1 - ease(838, 962, y);
    return (x, z) => {
      const rim = 0.56 + 0.44 * ease(4, 62, x);
      const front = ease(-9, 63, z);
      const outer = ease(96, 148, x) * ease(-81, -4, z) * (1 - ease(0, 68, z));
      return field(x, z) + reach * (rim * front * 32 + outer * 10);
    };
  };
}

// Flush-knee + lowered-hip-pivot thigh SDF for Studio Next 04:
//  - Below y=494: tapers excess front patella overhang so standing knees fuse flush
//  - Above y=737: closes into a concentric rounded hip ball centered at (85, 883, -8) with
//    radii (80, 82, 92) mm so at any lift angle the thigh's underside kisses y=803 mm flush
//    with the trunk bottom, while the top cap (965 mm) stays cleanly inside pelvis & waistband.
export function smoothKneeThighSlices() {
  const base = segmentSlices('thigh');
  const legField = makeSlices('leg');
  return y => {
    if (y < 494) {
      const f = base(y);
      const drop = ease(494, 464, y);
      return (x, z) => {
        const front = ease(16, 62, z) * Math.exp(-(((x - 104) / 36) ** 2));
        return f(x, z) + drop * front * 4.2;
      };
    }
    if (y < 737) return legField(y);
    const field = legField(y);
    const amount = ease(737, 868, y);
    const capBlend = ease(845, FELT04_STUDIO_HIP_Y, y);
    return (x, z) => {
      const front = ease(0, 65, z) * amount;
      const d = field(x, z - front * 3.5);
      const cap = 80 * (Math.sqrt(((x - 85) / 80) ** 2 + ((y - FELT04_STUDIO_HIP_Y) / 82) ** 2 + ((z + 8) / 92) ** 2) - 1);
      if (capBlend >= 1) return cap;
      return mix(d, cap, capBlend);
    };
  };
}

// Flush-knee + sculpted-foot shin SDF for Studio Next 04:
//  - Delays upper-socket front recess (y=456..494) so standing knees fuse flush with zero U-crease
//  - Replaces the raw coarse foot below y=115 with `sculptedStudioFootField` for a clean,
//    flowing anatomical forefoot & toe silhouette (while keeping R89 standalone untouched).
export function smoothKneeShinSlices() {
  const base = segmentSlices('knee');
  const legField = makeSlices('leg');
  return y => {
    if (y <= 115) {
      if (y <= 90) {
        return (x, z) => sculptedStudioFootField((x - 131) * CS9 - z * SN9, y, z * CS9 + (x - 131) * SN9);
      }
      const leg = base(y);
      const blend = ease(90, 115, y);
      return (x, z) => mix(
        sculptedStudioFootField((x - 131) * CS9 - z * SN9, y, z * CS9 + (x - 131) * SN9),
        leg(x, z),
        blend
      );
    }
    if (y <= 437 || y >= 494) return base(y);
    const oldFade = ease(437, 494, y);
    const newFade = ease(456, 494, y);
    const calf = legField(y);
    if (oldFade <= 1e-4) return calf;
    const sock = base(y);
    const keepCalf = 1 - newFade / oldFade;
    return (x, z) => mix(sock(x, z), calf(x, z), keepCalf);
  };
}

// Forearm + wrist + sculpted palm ending cleanly at the 5 MCP knuckles.
// Uses the full forearm field proximal to the wrist (along <= 230 mm) and smoothly
// hands over to `limbField('lower', 'ease', { palmOnly: true })` distal to the wrist
// (along >= 242 mm), where both SDF fields are identical before the fingers branch off.
export function palmOnlyForearmSlices() {
  const full = limbField('lower', 'ease');
  const palm = limbField('lower', 'ease', { palmOnly: true });
  function sampleField(field, a, b, c) {
    const { f, nx, ny, nz, plane, x0, y0, z0, step } = field;
    const i = (a - x0) / step, j = (b - y0) / step, k = (c - z0) / step;
    if (i < 0 || i >= nx - 1 || j < 0 || j >= ny - 1 || k < 0 || k >= nz - 1) return 96;
    const x = i | 0, y = j | 0, z = k | 0, p = x + nx * y + plane * z;
    const t = i - x, u = j - y, v = k - z;
    const row = l => mix(f[l], f[l + 1], t);
    return mix(mix(row(p), row(p + nx), u), mix(row(p + plane), row(p + plane + nx), u), v);
  }
  return y => {
    const t = (1134 - y) / 254;
    const along = mix(228 * t, 228 + (880 - y) * 0.995, ease(0.91, 1.09, t));
    const cx = 220 + 27 * t - 18 * Math.max(0, t - 1) ** 2;
    const cz = -19 + 38 * t - 15 * Math.max(0, t - 1) ** 2;
    const a = 0.32 + 0.31 * ease(0.04, 1, t), s = Math.sin(a), c = Math.cos(a);
    const wPalm = ease(230, 242, along);
    return (x, z) => {
      const ly = c * (z - cz) - s * (x - cx);
      const lz = -c * (x - cx) - s * (z - cz);
      if (wPalm <= 0) return sampleField(full, along, ly, lz);
      if (wPalm >= 1) return sampleField(palm, along, ly, lz);
      return mix(sampleField(full, along, ly, lz), sampleField(palm, along, ly, lz), wPalm);
    };
  };
}

// Lock palm vertices (y <= 840) on palmOnly forearm meshes purely to side.wrist so
// finger rotation never drags palm skin when separate overlapping phalanges are used.
export function lockPalmWeightsToWrist(rig, geometry, pile = false) {
  const bone = geometry.userData?.bone;
  if (bone !== 'leftForearm' && bone !== 'rightForearm') return;
  const wrist = rig.byName[bone === 'leftForearm' ? 'leftHand' : 'rightHand'];
  if (!wrist) return;
  const p = geometry.attributes[pile ? 'anchor' : 'position'];
  const jAttr = geometry.attributes.joints04;
  const bAttr = geometry.attributes.blend04;
  if (!p || !jAttr || !bAttr) return;
  const jArr = jAttr.array;
  const bArr = bAttr.array;
  const wi = wrist.index;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) <= 840) {
      jArr[3 * i] = wi;
      jArr[3 * i + 1] = wi;
      jArr[3 * i + 2] = wi;
      bArr[2 * i] = 0;
      bArr[2 * i + 1] = 0;
    }
  }
  jAttr.needsUpdate = true;
  bAttr.needsUpdate = true;
}

// Build one Euler=2 watertight analytical phalanx capsule from pivot A to B (mm).
// Keeps slender oval cross-section + organic waist taper + concentric -0.14mm overlap cap
// so open fingers stay sleek (no sausage bloat) while deep flexion folds cleanly at every hinge.
function buildPhalanxGeometry(a, b, r0, r1, { isThumb = false, isTip = false, isProximal = false } = {}) {
  const radialSegs = 16;
  const capRings = 4;
  const shaftRings = 6;

  const axis = b.clone().sub(a);
  const len = axis.length();
  const T = axis.clone().divideScalar(len || 1);

  // Align U with radial width axis across palm, V with dorsal-palmar thickness axis.
  const radialHint = new V3(-sin63, 0, cos63);
  const V = new V3().crossVectors(T, radialHint);
  if (V.lengthSq() < 1e-4) V.set(1, 0, 0);
  V.normalize();
  const U = new V3().crossVectors(V, T).normalize();

  // Subtle anatomical oval flattening (sleek dorsal-palmar profile, matching hand-form.js).
  const widthScale = isThumb ? 0.98 : 0.98;
  const depthScale = isThumb ? 0.94 : 0.92;
  // Flush MCP seating avoids visible root step on raw 0-strand materials while distal joints
  // stay concentrically nested by 0.12 mm inside parent distal hemispheres.
  const rStart = Math.max(3.5, r0 - (isProximal ? 0.0 : 0.12));
  const rEnd = Math.max(3.2, r1);
  const proxCapLen = rStart * (isProximal ? 0.98 : 0.90);
  const distCapLen = rEnd * (isTip ? 1.12 : 0.88);
  const pinchAmt = isThumb ? 0.26 : 0.34;

  // Build axial stations: [alongMm, rx, rz]
  const rings = [];
  // Proximal hemisphere (excluding pole)
  for (let i = 1; i <= capRings; i++) {
    const phi = (i / (capRings + 1)) * (Math.PI * 0.5);
    const s = Math.sin(phi), c = Math.cos(phi);
    rings.push([-proxCapLen * c, rStart * s * widthScale, rStart * s * depthScale]);
  }
  // Shaft from t = 0..1 with smooth Hermite radius + subtle organic middle waist
  for (let i = 0; i <= shaftRings; i++) {
    const t = i / shaftRings;
    const h = t * t * (3 - 2 * t);
    const waist = pinchAmt * 4 * t * (1 - t);
    const rad = mix(rStart, rEnd, h) - waist;
    rings.push([len * t, rad * widthScale, rad * depthScale]);
  }
  // Distal hemisphere (excluding pole)
  for (let i = 1; i <= capRings; i++) {
    const phi = (i / (capRings + 1)) * (Math.PI * 0.5);
    const s = Math.sin(phi), c = Math.cos(phi);
    rings.push([len + distCapLen * s, rEnd * c * widthScale, rEnd * c * depthScale]);
  }

  const positions = [];
  const colors = [];
  const indices = [];

  const pushVert = (p, ao) => {
    positions.push(p.x, p.y, p.z);
    colors.push(ao, ao, ao);
  };

  // Start pole (index 0)
  const startPole = a.clone().addScaledVector(T, -proxCapLen);
  pushVert(startPole, isProximal ? 0.94 : 0.97);

  // Rings
  const ringStart = 1;
  const pt = new V3();
  for (let r = 0; r < rings.length; r++) {
    const [along, rx, rz] = rings[r];
    // Subtle soft shading near MCP web base only, crisp bright fingertips
    const ao = isProximal && along < len * 0.25 ? 0.95 : 1.0;
    for (let j = 0; j < radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      pt.copy(a)
        .addScaledVector(T, along)
        .addScaledVector(U, rx * ca)
        .addScaledVector(V, rz * sa);
      pushVert(pt, ao);
    }
  }

  // End pole (last index)
  const endPoleIndex = ringStart + rings.length * radialSegs;
  const endPole = a.clone().addScaledVector(T, len + distCapLen);
  pushVert(endPole, 1.0);

  // Start cap triangles (outward winding around +T: U x V = -T, wait: check U x V = (V x T) x V = +T!)
  // Verify right-handed outward normals: at angle 0 (+U) -> angle +d (+V), radial = U*cos + V*sin.
  // T x U = -V? Wait: V = T x U => T x U = V => U x V = T!
  // So as angle increases (U -> V), moving along +T wraps right-handed outward!
  // Let's check normal of (p(r,j), p(r+1,j), p(r,j+1)):
  //   (p(r+1,j) - p(r,j)) x (p(r,j+1) - p(r,j)) = (+T) x (+tangent_ang).
  // At ang=0, radial=+U, tangent_ang=+V, (+T) x (+V) = -U (INWARD!).
  // Therefore OUTWARD triangle order is (a0, a1, b0) where a0=(r,j), a1=(r,j+1), b0=(r+1,j)!
  for (let j = 0; j < radialSegs; j++) {
    const jNext = (j + 1) % radialSegs;
    indices.push(0, ringStart + jNext, ringStart + j);
  }
  for (let r = 0; r < rings.length - 1; r++) {
    const row0 = ringStart + r * radialSegs;
    const row1 = ringStart + (r + 1) * radialSegs;
    for (let j = 0; j < radialSegs; j++) {
      const jNext = (j + 1) % radialSegs;
      const a0 = row0 + j, a1 = row0 + jNext;
      const b0 = row1 + j, b1 = row1 + jNext;
      indices.push(a0, a1, b0, a1, b1, b0);
    }
  }
  const lastRow = ringStart + (rings.length - 1) * radialSegs;
  for (let j = 0; j < radialSegs; j++) {
    const jNext = (j + 1) % radialSegs;
    indices.push(endPoleIndex, lastRow + j, lastRow + jNext);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * Generate all 30 sleek overlapping phalanx geometries (15 left + 15 right)
 * with exact userData `{ segmented: true, part: 'finger', bone: 'leftDigitKL'|'rightDigitKL', tone }`.
 */
export function buildOverlappingPhalanges() {
  const rawChains = digits('ease');
  const forms = [];
  for (let k = 0; k < 5; k++) {
    // chain.slice(1) gives [MCP, PIP, DIP, Tip] (4 points -> 3 phalanges l=0,1,2)
    const pts = rawChains[k].slice(1).map(handPoint);
    const isThumb = k === 4;
    for (let l = 0; l < 3; l++) {
      const p0 = pts[l], p1 = pts[l + 1];
      const leftGeo = buildPhalanxGeometry(p0.pos, p1.pos, p0.r, p1.r, {
        isThumb,
        isProximal: l === 0,
        isTip: l === 2,
      });
      leftGeo.userData = { segmented: true, part: 'finger', bone: `leftDigit${k}${l}`, tone: l % 2 ? 1 : 2 };
      forms.push(leftGeo);

      const rightGeo = oppositeGeometry(leftGeo);
      rightGeo.userData = { segmented: true, part: 'finger', bone: `rightDigit${k}${l}`, tone: l % 2 ? 1 : 2 };
      forms.push(rightGeo);
    }
  }
  return forms;
}

/**
 * Extended hinge normal fusion (same GLSL `light04` shader & uniforms as joint-light.js,
 * expanded to register ALL 30 finger MCP/PIP/DIP hinges alongside both elbows and knees!).
 */
export function createExtendedJointLight(rig, uniforms) {
  const pivots = rig.joints.map(() => new THREE.Vector4(0, 0, 0, 0));
  const directions = rig.joints.map(() => new THREE.Vector4(0, 0, 0, 0));
  const nearby = new Map();

  function registerOn(meshBoneKey, jointIdx) {
    if (!nearby.has(meshBoneKey)) nearby.set(meshBoneKey, []);
    nearby.get(meshBoneKey).push(jointIdx);
  }

  function addHinge(j, radius, axis, extraParentMeshKey = null) {
    const p = j.rest;
    pivots[j.index].set(p.x, p.y, p.z, radius);
    axis.normalize();
    directions[j.index].set(axis.x, axis.y, axis.z, j.parent.index);
    registerOn(j.id, j.index);
    registerOn(j.parent.id, j.index);
    if (extraParentMeshKey) registerOn(extraParentMeshKey, j.index);
  }

  const rawChains = digits('ease');
  for (const s of rig.sides) {
    addHinge(s.elbow, 38, s.wrist.rest.clone().sub(s.upper.rest));
    addHinge(s.knee, 62, s.heel.rest.clone().sub(s.thigh.rest));
    // Register all 15 finger hinges per hand (MCP/PIP/DIP) so overlapping phalanx caps
    // share one continuous lighting & micro-fiber normal field across every knuckle!
    for (let k = 0; k < 5; k++) {
      const chain = s.digits[k];
      const radii = rawChains[k].slice(1).map(pt => pt[3]);
      for (let l = 0; l < 3; l++) {
        const j = chain[l];
        const nextRest = l < 2
          ? chain[l + 1].rest
          : j.rest.clone().add(j.rest.clone().sub(chain[l - 1].rest));
        const axis = nextRest.clone().sub(j.rest);
        const rad = Math.max(8, radii[l] * 1.18);
        // For MCP (l===0), parent bone is leftHand/rightHand, which lives on the Forearm mesh!
        addHinge(j, rad, axis, l === 0 ? s.elbow.id : null);
      }
    }
  }

  uniforms.pivot04 = { value: pivots };
  uniforms.tangent04 = { value: directions };

  return (g, pile = false) => {
    const joints = nearby.get(g.userData.bone) || [];
    const p = g.attributes[pile ? 'anchor' : 'position'];
    const ids = new Uint8Array(p.count);
    if (joints.length) {
      for (let i = 0; i < p.count; i++) {
        let bestScore = Infinity;
        let bestId = 0;
        const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
        for (let m = 0; m < joints.length; m++) {
          const id = joints[m];
          const v = pivots[id];
          const score = ((px - v.x) ** 2 + (py - v.y) ** 2 + (pz - v.z) ** 2) / (v.w * v.w);
          if (score < bestScore) { bestScore = score; bestId = id; }
        }
        // Only tag vertices within 2x hinge radius so distant palm/forearm vertices stay untouched.
        if (bestScore < 4.0) ids[i] = bestId;
      }
    }
    const Attribute = pile ? THREE.InstancedBufferAttribute : THREE.BufferAttribute;
    g.setAttribute('hinge04', new Attribute(ids, 1));
  };
}
