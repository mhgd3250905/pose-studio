// Shared C1-smooth elliptical collar rim alignment + rolled 3D knit binding generator.
// Used by knit-finish.mjs (tee, box-tee) and build-apparel-pack.mjs (sweatshirt, jacket inner, raglan, tank).

const ease = t => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

export const CREW_PRESET = {
  rx: 0.106,
  ySide: 1.466,
  frontDrop: 0.064,
  backDrop: 0.020,
  rzFront: 0.108,
  rzBack: 0.084,
  centerZ: -0.005,
  frontPow: 1.85,
  backPow: 1.85,
  blendRadius: 0.095,
  bandWidth: 0.016,
};

export function collectRimEdges(world, edges, pred) {
  const matched = [];
  const verts = new Set();
  for (const e of edges) {
    if (pred(world[e.a], e.a) && pred(world[e.b], e.b)) {
      matched.push(e);
      verts.add(e.a);
      verts.add(e.b);
    }
  }
  return { edges: matched, verts };
}

// Smoothly projects collar boundary vertices onto a C1 elliptical curve around (0, centerZ)
// and diffuses the displacement cleanly into surrounding chest/shoulder/nape triangles.
export function smoothCollarRim(T, world, edges, slack, opts = {}) {
  const cfg = { ...CREW_PRESET, ...opts };
  const pred = cfg.pred || (p => p.y > 1.345 && Math.abs(p.x) < 0.145);
  const { edges: neckEdges, verts: neckVerts } = collectRimEdges(world, edges, pred);
  if (neckVerts.size < 20) return { neckEdges, neckVerts };

  const targetOf = p => {
    const a = Math.atan2(p.x, p.z - cfg.centerZ);
    const u = Math.sin(a), v = Math.cos(a);
    return new T.Vector3(
      cfg.rx * u,
      cfg.ySide - cfg.frontDrop * Math.max(0, v) ** cfg.frontPow - cfg.backDrop * Math.max(0, -v) ** cfg.backPow,
      cfg.centerZ + (v >= 0 ? cfg.rzFront : cfg.rzBack) * v,
    );
  };

  const samples = [...neckVerts].map(i => {
    const p = world[i];
    return { p, d: targetOf(p).sub(p).sub(slack[i]) };
  });

  const R = cfg.blendRadius;
  const R2 = R * R;
  const bandMinY = cfg.ySide - cfg.frontDrop - R - 0.03;
  const bandMaxX = cfg.rx + R + 0.05;
  for (let i = 0; i < world.length; i++) {
    const p = world[i];
    if (p.y < bandMinY || Math.abs(p.x) > bandMaxX) continue;
    let weight = 0;
    const delta = new T.Vector3();
    let dist2 = Infinity;
    for (const s of samples) {
      const d2 = p.distanceToSquared(s.p);
      if (d2 < dist2) dist2 = d2;
    }
    if (dist2 >= R2) continue;
    for (const s of samples) {
      const d2 = p.distanceToSquared(s.p) - dist2;
      if (d2 > 0.018 * 0.018) continue;
      const w = Math.exp(-d2 / (0.008 * 0.008));
      weight += w;
      delta.addScaledVector(s.d, w);
    }
    if (weight > 0) {
      const fade = 1 - ease(Math.sqrt(dist2) / R);
      slack[i].addScaledVector(delta, fade / weight);
    }
  }
  return { neckEdges, neckVerts };
}

// Appends a 7-step tubular rolled knit binding strip directly from boundary edges of `hostShell`
// into `targetPart` (which can be `main`, `trim`, or `rib`).
// Uses `_binding` weight (1.0 along inner rolled edge) so ssoutline.js renders a clean crisp line.
export function appendRolledBand(T, targetPart, hostShell, rimEdges, opts = {}) {
  const {
    bandWidth = 0.016,
    centerZ = -0.005,
    mode = 'collar', // 'collar' | 'armhole'
    lift = 0.0014,
    riseSlope = 0.38,
    frontRiseBonus = 0.34,
  } = opts;
  if (!rimEdges?.length) return;

  // Map each hostVertex index on hostShell -> first vertex index in hostShell (usually itself!)
  // Remember hostShell vertices [0..baseVertCount-1] are outer shell, and rim.get(i) are inner thickness vertices!
  // We find the matching outer and inner vertex in hostShell for every rim edge.
  const rimPair = new Map(); // outerIdx -> innerIdx in hostShell
  const posKey = p => `${Math.round(p.x * 200000)},${Math.round(p.y * 200000)},${Math.round(p.z * 200000)}`;
  // Build fast lookup from baseVertIdx -> inner thickness vertIdx using hostShell.rimMap if present
  const rails = new Map();

  function addVertFromHost(hIdx, wPos, wNrm, inside, bindingW) {
    const lPos = wPos.clone().applyMatrix4(hostShell.inv4Full);
    const lNrm = wNrm.clone().applyMatrix3(hostShell.localNormal).normalize();
    const idx = targetPart.positions.length / 3;
    targetPart.positions.push(lPos.x, lPos.y, lPos.z);
    targetPart.normals.push(lNrm.x, lNrm.y, lNrm.z);
    targetPart.joints.push(
      hostShell.joints[4 * hIdx], hostShell.joints[4 * hIdx + 1],
      hostShell.joints[4 * hIdx + 2], hostShell.joints[4 * hIdx + 3],
    );
    targetPart.weights.push(
      hostShell.weights[4 * hIdx], hostShell.weights[4 * hIdx + 1],
      hostShell.weights[4 * hIdx + 2], hostShell.weights[4 * hIdx + 3],
    );
    targetPart.dqs.push(hostShell.dqs[hIdx]);
    targetPart.regions.push(hostShell.region);
    targetPart.hostVertex.push(hIdx);
    targetPart.morphScale.push(hostShell.morphScale[hIdx]);
    targetPart.worldPos.push(wPos.clone());
    if (!targetPart.binding) {
      targetPart.binding = new Array(idx).fill(0);
    }
    targetPart.binding.push(bindingW);
    return idx;
  }

  function buildRail(outerIdx) {
    if (rails.has(outerIdx)) return rails.get(outerIdx);
    const innerIdx = hostShell.rimMap?.get(outerIdx) ?? outerIdx;
    const pOut = hostShell.worldPos[outerIdx];
    const pIn = hostShell.worldPos[innerIdx];

    let advance, outward;
    if (mode === 'collar') {
      const a = Math.atan2(pOut.x, pOut.z - centerZ);
      const su = Math.sin(a), cv = Math.cos(a);
      advance = new T.Vector3(-su, riseSlope + frontRiseBonus * Math.max(0, cv), -cv).normalize();
      outward = new T.Vector3(su * 0.44, 1.0, cv * (cv > 0 ? 0.85 : 0.55)).normalize();
    } else {
      // Athletic armhole binding: advance inward toward chest/neck and slightly outward from torso tangent
      const sgn = Math.sign(pOut.x) || 1;
      const radialXY = new T.Vector3(-sgn * 0.85, pOut.y > 1.32 ? 0.25 : -0.15, (pOut.z + 0.01) * 0.35).normalize();
      advance = radialXY;
      outward = (hostShell.vertices[outerIdx]?.worldDir?.clone() || new T.Vector3(sgn, 0.35, 0)).normalize();
    }

    const r = [
      addVertFromHost(outerIdx, pOut, outward, false, 0.0),
      addVertFromHost(outerIdx, pOut.clone().addScaledVector(advance, bandWidth * 0.18).addScaledVector(outward, lift * 0.82), outward, false, 0.15),
      addVertFromHost(outerIdx, pOut.clone().addScaledVector(advance, bandWidth * 0.50).addScaledVector(outward, lift), outward, false, 0.45),
      addVertFromHost(outerIdx, pOut.clone().addScaledVector(advance, bandWidth * 0.84).addScaledVector(outward, lift * 0.95), outward, false, 0.82),
      addVertFromHost(outerIdx, pOut.clone().addScaledVector(advance, bandWidth * 0.98).addScaledVector(outward, lift * 0.48), outward, false, 0.98),
      addVertFromHost(outerIdx, pOut.clone().addScaledVector(advance, bandWidth * 1.00).addScaledVector(outward, -0.0002), outward, false, 1.0),
      addVertFromHost(innerIdx, pIn.clone().addScaledVector(advance, bandWidth * 0.96).addScaledVector(outward, -0.0007), outward.clone().negate(), true, 0.95),
      addVertFromHost(innerIdx, pIn.clone().addScaledVector(advance, bandWidth * 0.65).addScaledVector(outward, -0.0005), outward.clone().negate(), true, 0.60),
      addVertFromHost(innerIdx, pIn, outward.clone().negate(), true, 0.0),
    ];
    rails.set(outerIdx, r);
    return r;
  }

  for (const e of rimEdges) {
    const a = buildRail(e.a);
    const b = buildRail(e.b);
    for (let j = 1; j < a.length; j++) {
      targetPart.indices.push(b[j - 1], a[j - 1], a[j], b[j - 1], a[j], b[j]);
    }
  }
}
