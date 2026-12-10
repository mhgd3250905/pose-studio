import { BufferAttribute, Vector3 } from 'three';
import { armSTP } from './jointcorr-shoulder.js';
import { scapPE } from './jointcorr-scap.js';

const IDENTITY = [0, 0, 0, 1];

function smoothstep(lo, hi, value) {
  const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

function band(value, lo, fullLo, fullHi, hi) {
  return smoothstep(lo, fullLo, value) * (1 - smoothstep(fullHi, hi, value));
}

function crossbodyWeights(config, rotations) {
  return Object.values(config.sides).map(({ src, side, arm }) => {
    const [protraction, elevation] = scapPE(rotations[src] || IDENTITY, side);
    const [raise, azimuth, twist] = armSTP(rotations[arm.src] || IDENTITY, arm.d0, side, arm.r0);
    return band(protraction, 16, 24, 29, 35)
      * band(elevation, -16, -5, 5, 18)
      * band(raise, 55, 75, 100, 125)
      * band(azimuth, -18, -13, -9, -7.5)
      * band(twist, -30, -10, 22, 45);
  });
}

// Blender-authored shirt shapes at the deep cross-body / rounded chest anchor.
export function deepCrossbodyWeights(config, rotations, flex) {
  const arch = smoothstep(8, 18, flex);
  return config.targets.map(({ side: name }) => {
    const { src, side, arm } = config.sides[name];
    const [protraction, elevation] = scapPE(rotations[src] || IDENTITY, side);
    const [raise, azimuth, twist] = armSTP(rotations[arm.src] || IDENTITY, arm.d0, side, arm.r0);
    return arch * band(protraction, 13, 24, 29, 40)
      * band(elevation, -18, -6, 8, 22)
      * band(raise, 62, 78, 95, 115)
      * band(azimuth, -59, -45, -39, -27)
      * band(twist, -8, 8, 30, 52);
  });
}

// Derive a local counter-shape from the existing 25° protraction target.
// The original shoulder correction still runs on the entire shoulder. The new
// shape only subtracts its excess on the shirt, and only during a cross-body reach.
export function makeCrossbodyCorrection(source, restMatrix) {
  const { geom, C, base, meshes } = source;
  const { position } = geom.attributes;
  const morphs = geom.morphAttributes;
  const sides = {};
  const targets = [];
  const point = new Vector3();
  for (const name of ['left', 'right']) {
    const sideConfig = C.sides[name];
    const target = C.targets.findIndex(t => t.side === name && C.pg[t.pi] === 25 && t.ei == null);
    if (!sideConfig?.arm || target < 0) return null;
    const original = morphs.position[base + target];
    const delta = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(restMatrix);
      // Rest-space band around the front of the armpit, tapered into the chest.
      const mask = band(sideConfig.side * point.x, 0.065, 0.097, 0.122, 0.161)
        * band(point.y, 1.205, 1.239, 1.266, 1.312)
        * band(point.z, 0.083, 0.111, 0.138, 0.17);
      const scale = -0.25 * mask;
      delta[3 * i] = original.getX(i) * scale;
      delta[3 * i + 1] = original.getY(i) * scale;
      delta[3 * i + 2] = original.getZ(i) * scale;
    }
    sides[name] = sideConfig;
    const attribute = new BufferAttribute(delta, 3);
    attribute.name = name + 'Crossbody';
    targets.push(attribute);
  }
  const targetBase = morphs.position.length;
  morphs.position.push(...targets);
  if (morphs.normal) {
    // Keep the existing toon normals and align the position/normal slot indices.
    const zero = new BufferAttribute(new Float32Array(position.count * 3), 3);
    morphs.normal.push(zero, zero);
  }
  for (const mesh of meshes) mesh.updateMorphTargets();
  return { C: { sides }, fn: crossbodyWeights, geom, base: targetBase, n: targets.length, meshes, w: [0, 0], Q: {} };
}
