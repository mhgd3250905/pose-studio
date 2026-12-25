// Sleek overlapping finger phalanges & palm-only forearm builder for Next 04 Studio.
// Preserves Next 04's approved hand-form.js silhouette while giving all 30 finger phalanges
// concentric overlapping shells + joint-light hinge normal fusion so open hands stay
// sleek and continuous while fists, grips, and finger poses close cleanly without webbing drag.

import * as THREE from './vendor/three.module.min.js';
import { digits, limbField } from './felt04/hand-form.js';
import { oppositeGeometry } from './felt04/mannequin.js';

const V3 = THREE.Vector3;
const sin63 = Math.sin(0.63);
const cos63 = Math.cos(0.63);

function mix(a, b, t) { return a + (b - a) * t; }
function ease(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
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
    addHinge(s.elbow, 36, s.wrist.rest.clone().sub(s.upper.rest));
    addHinge(s.knee, 53, s.heel.rest.clone().sub(s.thigh.rest));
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
