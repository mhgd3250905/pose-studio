import * as THREE from 'three';
import { arch04 } from './footwork.js';

const V3 = THREE.Vector3;
const Q4 = THREE.Quaternion;
const V2 = THREE.Vector2;
const DOWN = new V3(0, -1, 0);
const UP = new V3(0, 1, 0);
const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

const LIMB_META = {
  leftHand:  { id: 'leftHand',  end: 'leftHand',  side: 'left',  kind: 'hand', label: '左手掌',   verb: '平掌撑地',   fwd: [1, 0, 0],  lat: [0, 0, 1],  joints: ['leftHand'], minArea: 0.00045 },
  rightHand: { id: 'rightHand', end: 'rightHand', side: 'right', kind: 'hand', label: '右手掌',   verb: '平掌撑地',   fwd: [-1, 0, 0], lat: [0, 0, 1],  joints: ['rightHand'], minArea: 0.00045 },
  leftFoot:  { id: 'leftFoot',  end: 'leftFoot',  toe: 'leftToe',  side: 'left',  kind: 'foot', label: '左脚底',   verb: '平脚踩地',   fwd: [0, 0, 1],  lat: [1, 0, 0],  joints: ['leftFoot', 'leftToe'], minArea: 0.0012 },
  rightFoot: { id: 'rightFoot', end: 'rightFoot', toe: 'rightToe', side: 'right', kind: 'foot', label: '右脚底',   verb: '平脚踩地',   fwd: [0, 0, 1],  lat: [-1, 0, 0], joints: ['rightFoot', 'rightToe'], minArea: 0.0012 },
  leftToe:   { id: 'leftToe',   end: 'leftFoot',  toe: 'leftToe',  side: 'left',  kind: 'toe',  label: '左前脚掌', verb: '前脚掌贴地', fwd: [0, 0, 1],  lat: [1, 0, 0],  joints: ['leftToe'], minArea: 0.00045 },
  rightToe:  { id: 'rightToe',  end: 'rightFoot', toe: 'rightToe', side: 'right', kind: 'toe',  label: '右前脚掌', verb: '前脚掌贴地', fwd: [0, 0, 1],  lat: [-1, 0, 0], joints: ['rightToe'], minArea: 0.00045 },
};

const OVERLAY_LIMBS = ['leftHand', 'rightHand', 'leftFoot', 'rightFoot'];
const CONTACT_MAX_Y = 0.005;   // <= +5 mm counts as real surface contact
const PENETRATE_Y = -0.003;    // <  -3 mm triggers floor penetration warning
const TILT_OK_DEG = 6.5;       // <= 6.5° counts as flush planted
const NEAR_MAX_Y = 0.32;       // <= 32 cm shows drop-target guide for selected limb

export function isContactJoint(id) {
  return Object.hasOwn(LIMB_META, id);
}

export function contactMeta(id) {
  return LIMB_META[id] || null;
}

function hull2(pts) {
  if (pts.length < 3) return pts.slice();
  const s = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of s) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
    lo.push(p);
  }
  for (let i = s.length - 1; i >= 0; i--) {
    const p = s[i];
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
    up.push(p);
  }
  up.pop(); lo.pop();
  return lo.concat(up);
}

function polyArea2D(poly) {
  if (poly.length < 3) return 0;
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) * 0.5;
}

function pointInTri2D(px, py, ax, ay, bx, by, cx, cy) {
  const s1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  const s2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
  const s3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
  const hasNeg = s1 < -1e-7 || s2 < -1e-7 || s3 < -1e-7;
  const hasPos = s1 > 1e-7 || s2 > 1e-7 || s3 > 1e-7;
  return !(hasNeg && hasPos);
}

function worldQ(bone, out = new Q4()) {
  return bone.getWorldQuaternion(out);
}

function setWorldQ(bone, q) {
  const pq = worldQ(bone.parent, new Q4());
  bone.quaternion.copy(pq.invert().multiply(q)).normalize();
  bone.updateWorldMatrix(false, true);
}

function shortestSwing(from, to, fallbackAxis) {
  const a = from.clone().normalize();
  const b = to.clone().normalize();
  const d = a.dot(b);
  if (d > 0.999999) return new Q4();
  if (d < -0.999999) {
    const ax = fallbackAxis?.lengthSq() > 1e-6 ? fallbackAxis.clone().normalize() : new V3(1, 0, 0);
    return new Q4().setFromAxisAngle(ax, Math.PI);
  }
  return new Q4().setFromUnitVectors(a, b);
}

// Compute the real physical bottom-resting plane normal ("glass table" lower hull facet)
// in world space using the limb's current bone axes (orientation-invariant).
function computeSupportPlaneNormal(pts, bone, meta) {
  const q = worldQ(bone, new Q4());
  const nomDown = DOWN.clone().applyQuaternion(q).normalize();
  if (pts.length < 9) return nomDown;

  const fwd = new V3(...meta.fwd).applyQuaternion(q).normalize();
  const lat = new V3(...meta.lat).applyQuaternion(q).normalize();
  const up = nomDown.clone().negate();

  const n = pts.length / 3;
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity, hMin = Infinity;
  const U = new Float32Array(n), V = new Float32Array(n), H = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
    const u = x * fwd.x + y * fwd.y + z * fwd.z;
    const v = x * lat.x + y * lat.y + z * lat.z;
    const h = x * up.x + y * up.y + z * up.z;
    U[i] = u; V[i] = v; H[i] = h;
    if (u < uMin) uMin = u; if (u > uMax) uMax = u;
    if (v < vMin) vMin = v; if (v > vMax) vMax = v;
    if (h < hMin) hMin = h;
  }

  const uSpan = Math.max(1e-4, uMax - uMin);
  const vSpan = Math.max(1e-4, vMax - vMin);
  const GU = 6, GV = 5;
  const cellMinH = new Float32Array(GU * GV).fill(Infinity);
  const cellIdx = new Int32Array(GU * GV).fill(-1);

  for (let i = 0; i < n; i++) {
    if (H[i] > hMin + 0.032) continue;
    const cu = Math.min(GU - 1, Math.max(0, Math.floor((U[i] - uMin) / uSpan * GU)));
    const cv = Math.min(GV - 1, Math.max(0, Math.floor((V[i] - vMin) / vSpan * GV)));
    const ci = cu * GV + cv;
    if (H[i] < cellMinH[ci]) { cellMinH[ci] = H[i]; cellIdx[ci] = i; }
  }

  const cand = [];
  let uSum = 0, vSum = 0;
  for (let ci = 0; ci < GU * GV; ci++) {
    const idx = cellIdx[ci];
    if (idx < 0 || cellMinH[ci] > hMin + 0.024) continue;
    cand.push({
      x: pts[idx * 3], y: pts[idx * 3 + 1], z: pts[idx * 3 + 2],
      u: U[idx], v: V[idx],
    });
    uSum += U[idx]; vSum += V[idx];
  }
  if (cand.length < 3) return nomDown;
  const uMid = uSum / cand.length, vMid = vSum / cand.length;

  const ab = new V3(), ac = new V3(), triN = new V3();
  let best = null, bestScore = -Infinity;
  const m = cand.length;
  for (let i = 0; i < m - 2; i++) {
    const A = cand[i];
    for (let j = i + 1; j < m - 1; j++) {
      const B = cand[j];
      ab.set(B.x - A.x, B.y - A.y, B.z - A.z);
      for (let k = j + 1; k < m; k++) {
        const C = cand[k];
        const area2D = Math.abs((B.u - A.u) * (C.v - A.v) - (C.u - A.u) * (B.v - A.v)) * 0.5;
        if (area2D < meta.minArea) continue;
        ac.set(C.x - A.x, C.y - A.y, C.z - A.z);
        triN.crossVectors(ab, ac);
        const len = triN.length();
        if (len < 1e-8) continue;
        triN.divideScalar(len);
        if (triN.dot(nomDown) < 0) triN.negate();
        const align = triN.dot(nomDown);
        if (align < 0.80) continue;

        let maxBelow = 0;
        for (let t = 0; t < m; t++) {
          const P = cand[t];
          const below = (P.x - A.x) * triN.x + (P.y - A.y) * triN.y + (P.z - A.z) * triN.z;
          if (below > maxBelow) {
            maxBelow = below;
            if (maxBelow > 0.0028) break;
          }
        }
        if (maxBelow > 0.0028) continue;

        const hasCenter = pointInTri2D(uMid, vMid, A.u, A.v, B.u, B.v, C.u, C.v) ? 1 : 0;
        const score = hasCenter * 6.0 + align * 3.0 + Math.min(area2D * 300, 2.5) - maxBelow * 900;
        if (score > bestScore) {
          bestScore = score;
          best = triN.clone();
        }
      }
    }
  }
  return best || nomDown;
}

export function createGroundContact(ctx) {
  const {
    stage, cvs, helpers, bones, getSamples, getJIDX, getSelected, getCamera,
    camState, applyCamState, preSkinSync, getLimitsOn, applyLimit,
    solveLimbIK, pushUndo, refreshUI, scheduleAnalysis, invalidateStage, toast,
    getPin, setPin, isMultiSupport, getSupportAnchors, rebaseSupport,
    getHandPose, setHandPose, getForefootIds, onFocusChange, isEnglish,
  } = ctx;

  const tx = (zh, en) => (isEnglish?.() ? en : zh);
  const isPadSupport = m => m.kind === 'hand' && ctx.isFelt04?.() && getHandPose?.(m.side) === 'footwork';
  // Preserve the horizontal bearing of the hand, including after repeated clicks.
  function padOrientation(bone, side) {
    const heading = q => {
      const x = new V3(1, 0, 0).applyQuaternion(q);
      return Math.hypot(x.x, x.z) < 1e-5 ? 0 : Math.atan2(-x.z, x.x);
    };
    const q = new Q4().setFromEuler(new THREE.Euler(arch04.roll * RAD, 0,
      (side === 'left' ? -1 : 1) * arch04.slope * RAD));
    return q.premultiply(new Q4().setFromAxisAngle(UP, heading(worldQ(bone)) - heading(q)));
  }
  const limbLabel = id => {
    const m = LIMB_META[id];
    if (!m) return '';
    if (!isEnglish?.()) return m.label;
    return {
      leftHand: 'Left palm', rightHand: 'Right palm',
      leftFoot: 'Left sole', rightFoot: 'Right sole',
      leftToe: 'Left forefoot', rightToe: 'Right forefoot',
    }[id] || m.label;
  };
  const limbVerb = id => {
    const m = LIMB_META[id];
    if (!m) return '';
    if (isPadSupport(m)) return tx('指根撑地', 'Plant finger pads');
    if (!isEnglish?.()) return m.verb;
    return m.kind === 'hand' ? 'Plant palm' : m.kind === 'toe' ? 'Plant forefoot' : 'Plant foot';
  };

  /* ---------- Per-mesh visible limb vertex index cache ---------- */
  const meshCache = new WeakMap();
  const _tmpV = new V3();

  function limbIndicesForMesh(mesh, wantedJids) {
    const g = mesh.geometry;
    const pj = g?.attributes?.pickJ;
    const pos = g?.attributes?.position;
    if (!pj || !pos) return null;
    const idxAttr = g.index;
    const drawCount = idxAttr ? Math.min(idxAttr.count, g.drawRange?.count ?? idxAttr.count) : pos.count;
    let entry = meshCache.get(mesh);
    if (!entry || entry.pj !== pj || entry.idxAttr !== idxAttr || entry.drawCount !== drawCount) {
      const buckets = new Map();
      const addVert = vi => {
        const j = Math.round(pj.getX(vi));
        let arr = buckets.get(j);
        if (!arr) { arr = []; buckets.set(j, arr); }
        arr.push(vi);
      };
      if (idxAttr) {
        const seen = new Uint8Array(pos.count);
        const arr = idxAttr.array;
        const start = g.drawRange?.start ?? 0;
        const end = Math.min(arr.length, start + drawCount);
        for (let i = start; i < end; i++) {
          const vi = arr[i];
          if (!seen[vi]) { seen[vi] = 1; addVert(vi); }
        }
      } else {
        for (let vi = 0; vi < pos.count; vi++) addVert(vi);
      }
      const typed = new Map();
      for (const [j, list] of buckets) typed.set(j, Int32Array.from(list));
      entry = { pj, idxAttr, drawCount, typed };
      meshCache.set(mesh, entry);
    }
    const out = [];
    for (const j of wantedJids) {
      const list = entry.typed.get(j);
      if (list && list.length) out.push(list);
    }
    return out;
  }

  function sampleLimbPoints(limbId, { sync = false } = {}) {
    const meta = LIMB_META[limbId];
    if (!meta || !bones.pelvis) return new Float32Array(0);
    if (sync) preSkinSync?.();
    bones.pelvis.updateWorldMatrix(true, true);
    const JIDX = getJIDX();
    const wanted = meta.joints.map(id => JIDX[id]).filter(Number.isInteger);
    if (!wanted.length) return new Float32Array(0);

    const surface = ctx.sampleLimb?.(wanted);
    if (surface) return surface;
    const samples = getSamples();
    const chunks = [];
    let total = 0;
    for (const s of samples) {
      const m = s.mesh;
      if (!m || (!m.visible && !s.rigid)) continue;
      const lists = limbIndicesForMesh(m, wanted);
      if (!lists || !lists.length) continue;
      if (!s.rigid) m.skeleton.update();
      else m.updateWorldMatrix(true, false);
      for (const list of lists) { chunks.push({ m, s, list }); total += list.length; }
    }
    const out = new Float32Array(total * 3);
    let k = 0;
    for (const { m, s, list } of chunks) {
      const posAttr = m.geometry.attributes.position;
      for (let t = 0; t < list.length; t++) {
        const vi = list[t];
        if (s.rigid) _tmpV.fromBufferAttribute(posAttr, vi).applyMatrix4(m.matrixWorld);
        else { m.getVertexPosition(vi, _tmpV); _tmpV.applyMatrix4(m.matrixWorld); }
        out[k++] = _tmpV.x; out[k++] = _tmpV.y; out[k++] = _tmpV.z;
      }
    }
    return out;
  }

  /* ---------- Inspection & diagnostics ---------- */
  let lastReports = {};

  function inspectLimb(limbId, { sync = false } = {}) {
    const meta = LIMB_META[limbId];
    if (!meta || !bones[meta.id]) return null;
    const pts = sampleLimbPoints(limbId, { sync });
    if (!pts.length) return null;

    const bone = bones[meta.id];
    const normal = computeSupportPlaneNormal(pts, bone, meta);
    const pads = isPadSupport(meta);
    const tiltDeg = pads ? worldQ(bone).angleTo(padOrientation(bone, meta.side)) * DEG
      : Math.acos(THREE.MathUtils.clamp(normal.dot(DOWN), -1, 1)) * DEG;

    const n = pts.length / 3;
    let minY = Infinity, maxY = -Infinity;
    let loX = 0, loZ = 0, sumX = 0, sumZ = 0;
    const contactPts = [], penPts = [];
    let cSumX = 0, cSumZ = 0;
    for (let i = 0; i < n; i++) {
      const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
      sumX += x; sumZ += z;
      if (y < minY) { minY = y; loX = x; loZ = z; }
      if (y > maxY) maxY = y;
      if (y <= CONTACT_MAX_Y && y >= PENETRATE_Y) {
        contactPts.push([x, z]); cSumX += x; cSumZ += z;
      } else if (y < PENETRATE_Y) {
        penPts.push([x, z]); cSumX += x; cSumZ += z;
      }
    }

    const contactHull = hull2(contactPts);
    const penHull = hull2(penPts);
    const allTouch = contactPts.length + penPts.length;
    const center = allTouch > 0
      ? [cSumX / allTouch, Math.max(0, minY), cSumZ / allTouch]
      : [sumX / n, Math.max(0, minY), sumZ / n];
    const lowest = [loX, minY, loZ];
    const contactAreaCm2 = polyArea2D(contactHull) * 10000;
    const penetration = Math.max(0, -minY);
    const gap = Math.max(0, minY);

    let status = 'air';
    if (penetration > 0.003) status = 'penetrating';
    else if (gap <= CONTACT_MAX_Y && tiltDeg <= TILT_OK_DEG) status = 'planted';
    else if (gap <= 0.008 && tiltDeg > TILT_OK_DEG) status = 'tilted';
    else if (gap <= NEAR_MAX_Y) status = 'near';

    const report = {
      id: limbId, kind: meta.kind, label: limbLabel(limbId), verb: limbVerb(limbId),
      status, minY, gap, penetration, tiltDeg, pads,
      contactAreaCm2, contactCount: contactPts.length, penCount: penPts.length,
      contactHull, penHull, center, lowest, normal: normal.toArray(),
    };
    lastReports[limbId] = report;
    return report;
  }

  function inspectAll({ sync = false } = {}) {
    if (!bones.pelvis) return {};
    if (sync) preSkinSync?.();
    const out = {};
    for (const id of OVERLAY_LIMBS) {
      const r = inspectLimb(id, { sync: false });
      if (r) out[id] = r;
    }
    const sel = getSelected?.();
    if (sel && LIMB_META[sel] && !out[sel]) {
      const r = inspectLimb(sel, { sync: false });
      if (r) out[sel] = r;
    }
    return out;
  }

  /* ---------- 3D Floor Contact Overlay ---------- */
  const COL_PLANTED = 0x16a34a;
  const COL_TILTED = 0xe59400;
  const COL_PEN = 0xef4444;
  const COL_NEAR = 0xf59e0b;
  const COL_CROSS = 0x0ea5e9;

  const group = new THREE.Group();
  group.name = 'groundContactOverlay';
  helpers.add(group);
  let overlayEnabled = true;

  function makeLimbVisuals() {
    const contactLine = new THREE.LineLoop(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: COL_PLANTED, depthTest: false, transparent: true, opacity: 0.96 }),
    );
    contactLine.renderOrder = 1004;
    const contactFill = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: COL_PLANTED, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    );
    contactFill.renderOrder = 3;

    const contactDot = new THREE.Mesh(
      new THREE.RingGeometry(0.010, 0.018, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: COL_TILTED, depthTest: false, transparent: true, opacity: 0.94, side: THREE.DoubleSide }),
    );
    contactDot.renderOrder = 1004;

    const penLine = new THREE.LineLoop(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: COL_PEN, depthTest: false, transparent: true, opacity: 0.98 }),
    );
    penLine.renderOrder = 1005;
    const penFill = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: COL_PEN, transparent: true, opacity: 0.36, depthWrite: false, side: THREE.DoubleSide }),
    );
    penFill.renderOrder = 4;

    const penDot = new THREE.Mesh(
      new THREE.RingGeometry(0.012, 0.022, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: COL_PEN, depthTest: false, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
    );
    penDot.renderOrder = 1006;

    const ringPts = [];
    for (let i = 0; i <= 32; i++) {
      const a = i / 32 * Math.PI * 2;
      ringPts.push(new V3(Math.cos(a) * 0.052, 0.003, Math.sin(a) * 0.052));
    }
    const nearRing = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineDashedMaterial({ color: COL_NEAR, dashSize: 0.014, gapSize: 0.010, depthTest: false, transparent: true, opacity: 0.9 }),
    );
    nearRing.computeLineDistances();
    nearRing.renderOrder = 1003;

    const dropLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new V3(), new V3()]),
      new THREE.LineDashedMaterial({ color: COL_NEAR, dashSize: 0.012, gapSize: 0.008, depthTest: false, transparent: true, opacity: 0.85 }),
    );
    dropLine.renderOrder = 1003;

    for (const o of [contactLine, contactFill, contactDot, penLine, penFill, penDot, nearRing, dropLine]) {
      o.visible = false;
      group.add(o);
    }
    return { contactLine, contactFill, contactDot, penLine, penFill, penDot, nearRing, dropLine };
  }

  const visuals = Object.fromEntries(OVERLAY_LIMBS.map(id => [id, makeLimbVisuals()]));

  // Crisp subtle floor reference crosshair shown only while in ground close-up inspection.
  const crossGeo = new THREE.BufferGeometry().setFromPoints([
    new V3(-0.14, 0.002, 0), new V3(0.14, 0.002, 0),
    new V3(0, 0.002, -0.14), new V3(0, 0.002, 0.14),
  ]);
  const focusCross = new THREE.LineSegments(
    crossGeo,
    new THREE.LineBasicMaterial({ color: COL_CROSS, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  focusCross.renderOrder = 2;
  focusCross.visible = false;
  group.add(focusCross);

  function setHullMesh(line, fill, hull, yLine, yFill, color) {
    line.material.color.setHex(color);
    fill.material.color.setHex(color);
    if (hull.length >= 2) {
      line.geometry.dispose();
      line.geometry = new THREE.BufferGeometry().setFromPoints(hull.map(([x, z]) => new V3(x, yLine, z)));
      line.visible = true;
      if (hull.length >= 3) {
        const sh = new THREE.Shape(hull.map(([x, z]) => new V2(x, -z)));
        const g = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2);
        g.translate(0, yFill, 0);
        fill.geometry.dispose();
        fill.geometry = g;
        fill.visible = true;
      } else {
        fill.visible = false;
      }
    } else {
      line.visible = false;
      fill.visible = false;
    }
  }

  function updateOverlay({ sync = false } = {}) {
    const reports = inspectAll({ sync });
    const show = overlayEnabled || !!focusActive;
    group.visible = show;
    const sel = getSelected?.();
    const selParent = sel && LIMB_META[sel] ? LIMB_META[sel].end : null;

    for (const id of OVERLAY_LIMBS) {
      const v = visuals[id];
      const r = reports[id];
      if (!show || !r) {
        for (const o of Object.values(v)) o.visible = false;
        continue;
      }
      const contactColor = r.status === 'tilted' ? COL_TILTED : COL_PLANTED;
      setHullMesh(v.contactLine, v.contactFill, r.contactHull, 0.0036, 0.0024, contactColor);
      if (r.contactCount > 0 && r.contactHull.length < 3) {
        v.contactDot.material.color.setHex(contactColor);
        v.contactDot.position.set(r.lowest[0], 0.004, r.lowest[2]);
        v.contactDot.visible = true;
      } else {
        v.contactDot.visible = false;
      }
      setHullMesh(v.penLine, v.penFill, r.penHull, 0.0046, 0.0032, COL_PEN);

      if (r.penCount > 0) {
        v.penDot.position.set(r.lowest[0], 0.005, r.lowest[2]);
        v.penDot.visible = true;
      } else {
        v.penDot.visible = false;
      }

      const isFocusOrSel = focusActive === id || sel === id || selParent === id;
      if (isFocusOrSel && r.gap > CONTACT_MAX_Y && r.gap <= NEAR_MAX_Y) {
        v.nearRing.position.set(r.lowest[0], 0, r.lowest[2]);
        const scale = r.kind === 'hand' ? 0.9 : 1.35;
        v.nearRing.scale.set(scale, 1, scale);
        v.nearRing.visible = true;
        v.dropLine.geometry.setFromPoints([
          new V3(r.lowest[0], r.lowest[1], r.lowest[2]),
          new V3(r.lowest[0], 0.003, r.lowest[2]),
        ]);
        v.dropLine.computeLineDistances();
        v.dropLine.visible = true;
      } else {
        v.nearRing.visible = false;
        v.dropLine.visible = false;
      }
    }

    if (show && focusActive) {
      const fr = lastReports[focusActive] || inspectLimb(focusActive, { sync: false });
      if (fr) {
        focusCross.position.set(fr.center[0], 0, fr.center[2]);
        focusCross.visible = true;
      } else focusCross.visible = false;
    } else {
      focusCross.visible = false;
    }

    syncPanelUI();
    syncFocusBar();
    return reports;
  }

  /* ---------- One-Click Plant Flat Solver ---------- */
  function alignBoneToFloor(bone, meta, { pass = 1, maxDeg = 180 } = {}) {
    bones.pelvis.updateWorldMatrix(true, true);
    let curDown;
    if (pass === 1) {
      curDown = DOWN.clone().applyQuaternion(worldQ(bone, new Q4())).normalize();
    } else {
      const pts = sampleLimbPoints(meta.id, { sync: true });
      curDown = computeSupportPlaneNormal(pts, bone, meta);
    }

    const fwdWorld = new V3(...meta.fwd).applyQuaternion(worldQ(bone, new Q4()));
    const swing = shortestSwing(curDown, DOWN, fwdWorld);
    const angleDeg = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(swing.w), 0, 1)) * DEG;
    if (angleDeg < 0.05) return false;
    if (angleDeg > maxDeg) {
      const s = new Q4().slerpQuaternions(new Q4(), swing, maxDeg / angleDeg);
      swing.copy(s);
    }

    if (meta.kind === 'toe') {
      // Forefoot is a 1-DOF local-X hinge: fix roll minimally on ankle, pitch on toe hinge.
      const footBone = bones[meta.end];
      if (footBone) {
        const latW = new V3(...meta.lat).applyQuaternion(worldQ(bone, new Q4())).normalize();
        const rollErr = Math.asin(THREE.MathUtils.clamp(latW.y, -1, 1));
        if (Math.abs(rollErr) > 0.004) {
          const fwdW = new V3(...meta.fwd).applyQuaternion(worldQ(bone, new Q4())).normalize();
          const sign = meta.side === 'left' ? -1 : 1;
          const qRoll = new Q4().setFromAxisAngle(fwdW, sign * rollErr);
          setWorldQ(footBone, qRoll.multiply(worldQ(footBone, new Q4())));
          if (getLimitsOn()) applyLimit(meta.end, { quiet: true });
          bones.pelvis.updateWorldMatrix(true, true);
        }
      }
      // Now solve exact local-X pitch of toe bone to bring curDown onto DOWN.
      const freshDown = pass === 1
        ? DOWN.clone().applyQuaternion(worldQ(bone, new Q4())).normalize()
        : computeSupportPlaneNormal(sampleLimbPoints(meta.id, { sync: true }), bone, meta);
      const axisW = new V3(1, 0, 0).applyQuaternion(worldQ(bone, new Q4())).normalize();
      const projCur = freshDown.clone().addScaledVector(axisW, -freshDown.dot(axisW));
      const projTgt = DOWN.clone().addScaledVector(axisW, -DOWN.dot(axisW));
      if (projCur.lengthSq() > 1e-6 && projTgt.lengthSq() > 1e-6) {
        projCur.normalize(); projTgt.normalize();
        const sinA = axisW.dot(new V3().crossVectors(projCur, projTgt));
        const cosA = projCur.dot(projTgt);
        const delta = Math.atan2(sinA, cosA);
        bone.quaternion.multiply(new Q4().setFromAxisAngle(new V3(1, 0, 0), delta)).normalize();
        if (getLimitsOn()) applyLimit(meta.id, { quiet: true });
        bone.updateWorldMatrix(false, true);
      }
      return true;
    }

    const desired = swing.multiply(worldQ(bone, new Q4()));
    setWorldQ(bone, desired);
    if (getLimitsOn()) applyLimit(meta.id, { quiet: true });
    bone.updateWorldMatrix(false, true);
    return true;
  }

  function otherLimbsMinY(excludeEnd) {
    let best = Infinity;
    for (const id of OVERLAY_LIMBS) {
      if (LIMB_META[id].end === excludeEnd) continue;
      const r = inspectLimb(id, { sync: false });
      if (r && r.minY < best) best = r.minY;
    }
    return best;
  }

  // Explicit edit only. Do not run IK when loading saved poses or interpolating frames.
  // A failed reach restores the arm, never translating the pelvis or the other contacts.
  function seatPads(id) {
    const meta = LIMB_META[id];
    if (!meta || !isPadSupport(meta) || !solveLimbIK) return null;
    preSkinSync?.();
    const wrist = bones[id], arm = [wrist.parent.parent, wrist.parent, wrist];
    const saved = arm.map(b => b.quaternion.clone());
    const target = wrist.getWorldPosition(new V3());
    const desired = padOrientation(wrist, meta.side);
    target.y = arch04.height;
    let ok = false;
    try {
      for (let pass = 0; pass < 4; pass++) {
        solveLimbIK(id, target, desired, { forceKeep: true, quiet: true, upperArmFlex: true });
        const rep = inspectLimb(id, { sync: true });
        if (!rep) break;
        const pos = wrist.getWorldPosition(new V3());
        if (Math.abs(pos.y - arch04.height) < .001 && Math.hypot(pos.x-target.x, pos.z-target.z) < .003
            && Math.abs(rep.minY) < .002 && rep.tiltDeg < 1) {
          ok = true;
          return rep;
        }
        target.y += arch04.height - pos.y;
      }
      return null;
    } finally {
      if (!ok) {
        arm.forEach((b, i) => b.quaternion.copy(saved[i]));
        inspectLimb(id, { sync: true });
      }
    }
  }

  function plantFlat(targetId = getSelected?.(), { silent = false, undo = true } = {}) {
    const meta = LIMB_META[targetId];
    if (!meta || !bones[meta.id]) {
      if (!silent) toast(tx('请先选中左手、右手、左脚或右脚', 'Select a hand, foot or forefoot first'));
      return null;
    }

    if (undo) pushUndo();
    if (isPadSupport(meta)) {
      const result = seatPads(targetId);
      if (result) ctx.syncHandAnchors?.(targetId);
      refreshUI();
      scheduleAnalysis(true);
      if (!silent) toast(result ? tx('指根与拇指贴地，掌根抬起', 'Finger pads and thumb planted')
        : tx('已设手型，尚未贴地。请将肩和手移近落点再试', 'Hand shape set. Move shoulder and hand closer to the floor, then retry.'));
      return result && { report: result, usedIK: true, switchedHand: false,
        otherPenMm: Math.max(0, Math.round(-otherLimbsMinY(meta.end) * 1000)) };
    }
    let switchedHand = false;
    if (meta.kind === 'hand') {
      const curShape = getHandPose?.(meta.side);
      if (curShape === 'open' || curShape === 'relaxed') {
        setHandPose?.(meta.side, 'support');
        switchedHand = true;
      }
    } else if (meta.kind === 'foot' && meta.toe && bones[meta.toe]) {
      // Flatten full sole by neutralizing toe bend first.
      bones[meta.toe].quaternion.identity();
      bones[meta.toe].updateWorldMatrix(false, true);
    }

    const bone = bones[meta.id];
    // Pass 1: coarse nominal alignment to horizontal floor (preserves current yaw).
    alignBoneToFloor(bone, meta, { pass: 1, maxDeg: 180 });
    preSkinSync?.();
    // Pass 2: real-mesh glass-table lower-hull refinement.
    alignBoneToFloor(bone, meta, { pass: 2, maxDeg: 28 });
    preSkinSync?.();
    // Pass 3: tiny final touch-up after wristfix/skinning settles.
    alignBoneToFloor(bone, meta, { pass: 2, maxDeg: 10 });
    preSkinSync?.();

    const afterAlign = inspectLimb(targetId, { sync: false });
    if (!afterAlign) { refreshUI(); return null; }

    // Decide whether to bring THIS limb down via IK (preserving other planted supports)
    // or shift pelvis Y cleanly to seat this limb at exact y = 0.000 m.
    const curPin = getPin?.() || '';
    const multiOn = !!isMultiSupport?.();
    const otherPinned = (curPin && LIMB_META[curPin]?.end !== meta.end)
      || (multiOn && (getSupportAnchors?.() || []).some(a => a.end !== meta.end));
    const otherMin = otherLimbsMinY(meta.end);
    const otherAlreadyPlanted = otherMin <= 0.012 && otherMin >= -0.012;
    const shouldTryIK = Math.abs(afterAlign.minY) > 0.002 && (otherPinned || (otherAlreadyPlanted && Math.abs(afterAlign.minY) > 0.015));

    let usedIK = false;
    if (shouldTryIK && solveLimbIK) {
      const endBone = bones[meta.end];
      const midBone = endBone.parent;
      const rootBone = midBone?.parent;
      const chainBones = [rootBone, midBone, endBone, meta.toe ? bones[meta.toe] : null].filter(Boolean);
      const savedQ = chainBones.map(b => b.quaternion.clone());
      const desiredEndQ = worldQ(endBone, new Q4());
      const rootPos = rootBone ? rootBone.getWorldPosition(new V3()) : null;
      const maxReach = (rootBone && midBone)
        ? rootPos.distanceTo(midBone.getWorldPosition(new V3())) + midBone.getWorldPosition(new V3()).distanceTo(endBone.getWorldPosition(new V3())) - 0.0005
        : 0;

      let curRep = afterAlign;
      for (let iter = 0; iter < 3; iter++) {
        const targetPos = endBone.getWorldPosition(new V3());
        targetPos.y -= curRep.minY;
        if (rootPos && maxReach > 0) {
          const dy = targetPos.y - rootPos.y;
          const maxH = Math.abs(dy) < maxReach ? Math.sqrt(maxReach * maxReach - dy * dy) * 0.99 : 0;
          const hx = targetPos.x - rootPos.x, hz = targetPos.z - rootPos.z;
          const hLen = Math.hypot(hx, hz);
          if (hLen > maxH && hLen > 1e-6) {
            targetPos.x = rootPos.x + hx * (maxH / hLen);
            targetPos.z = rootPos.z + hz * (maxH / hLen);
          }
        }
        solveLimbIK(meta.end, targetPos, desiredEndQ, { forceKeep: true, quiet: true });
        alignBoneToFloor(bone, meta, { pass: 2, maxDeg: 20 });
        preSkinSync?.();
        curRep = inspectLimb(targetId, { sync: false });
        if (!curRep || Math.abs(curRep.minY) <= 0.002) break;
      }
      if (curRep && Math.abs(curRep.minY) <= 0.005) {
        usedIK = true;
      } else {
        // Out of IK reach: restore limb rotations and ground cleanly via pelvis shift.
        chainBones.forEach((b, i) => b.quaternion.copy(savedQ[i]));
        bones.pelvis.updateWorldMatrix(true, true);
        preSkinSync?.();
      }
    }

    if (!usedIK) {
      const cur = inspectLimb(targetId, { sync: false });
      if (cur && Math.abs(cur.minY) > 1e-4) {
        const P = bones.pelvis;
        const w = P.getWorldPosition(new V3());
        w.y -= cur.minY;
        P.position.copy(P.parent.worldToLocal(w));
        P.updateWorldMatrix(true, true);
        preSkinSync?.();
      }
    }

    if (multiOn) rebaseSupport?.();
    const finalReport = inspectLimb(targetId, { sync: true });
    const otherAfter = otherLimbsMinY(meta.end);
    const otherPenMm = otherAfter < -0.004 ? Math.round(-otherAfter * 1000) : 0;

    refreshUI();
    scheduleAnalysis(true);

    if (!silent && finalReport) {
      const notes = [];
      if (switchedHand) notes.push(tx('已切撑地手型', 'support hand'));
      if (usedIK) notes.push(tx('保持其余撑地点不动', 'kept other contacts'));
      if (finalReport.tiltDeg > TILT_OK_DEG) {
        notes.push(tx(`受生理限位影响仍偏斜 ${Math.round(finalReport.tiltDeg)}°`, `still tilted ${Math.round(finalReport.tiltDeg)}° by ROM limit`));
      }
      if (otherPenMm > 0) {
        notes.push(tx(`其余部位略穿地 ${(otherPenMm / 10).toFixed(1)} cm`, `other limb ${(otherPenMm / 10).toFixed(1)} cm below floor`));
      }
      const suffix = notes.length ? `（${notes.join(' · ')}）` : '';
      toast(tx(`已压平${finalReport.label}贴地${suffix}`, `Planted ${finalReport.label} flat${suffix}`));
    }
    return { report: finalReport, usedIK, switchedHand, otherPenMm };
  }

  /* ---------- Spin Planted Yaw in Place (±deg around world Y) ---------- */
  function spinPlantedYaw(targetId = focusActive || getSelected?.(), deltaDeg = 15, { silent = false } = {}) {
    const meta = LIMB_META[targetId];
    if (!meta || !bones[meta.end]) return null;
    const before = inspectLimb(targetId, { sync: true });
    if (!before) return null;

    pushUndo();
    const bone = bones[meta.end];
    const qYaw = new Q4().setFromAxisAngle(UP, deltaDeg * RAD);
    setWorldQ(bone, qYaw.multiply(worldQ(bone, new Q4())));
    if (getLimitsOn()) applyLimit(meta.end, { quiet: true });
    preSkinSync?.();

    // Keep planted contact glued cleanly at y = 0 if it was already grounded.
    const after = inspectLimb(targetId, { sync: false });
    if (!before.pads && after && Math.abs(before.minY) <= 0.012 && Math.abs(after.minY) > 0.0004) {
      const P = bones.pelvis;
      const w = P.getWorldPosition(new V3());
      w.y -= after.minY;
      P.position.copy(P.parent.worldToLocal(w));
      P.updateWorldMatrix(true, true);
      preSkinSync?.();
    }
    if (isMultiSupport?.()) rebaseSupport?.();
    const finalReport = inspectLimb(targetId, { sync: true });
    refreshUI();
    scheduleAnalysis(true);
    if (!silent && finalReport) {
      const sign = deltaDeg > 0 ? '+' : '';
      toast(tx(`${finalReport.label}朝向已转 ${sign}${deltaDeg}°`, `Rotated ${finalReport.label} ${sign}${deltaDeg}°`));
    }
    return finalReport;
  }

  /* ---------- Quick Pin Toggle for Selected Contact ---------- */
  function pinTargetIdFor(limbId) {
    const meta = LIMB_META[limbId];
    if (!meta) return '';
    if (meta.kind === 'toe') return meta.id;
    return meta.end;
  }

  function isPinnedFor(limbId) {
    const pid = pinTargetIdFor(limbId);
    if (!pid) return false;
    if (isMultiSupport?.()) {
      const anchors = getSupportAnchors?.() || [];
      return anchors.some(a => a.id === pid || a.end === pid);
    }
    return getPin?.() === pid;
  }

  function togglePinFor(limbId = getSelected?.()) {
    const pid = pinTargetIdFor(limbId);
    if (!pid) return;
    if (isMultiSupport?.()) {
      rebaseSupport?.();
      toast(tx('已刷新多点支撑锁定位置', 'Updated pinned multi-support targets'));
      syncPanelUI();
      return;
    }
    const next = getPin?.() === pid ? '' : pid;
    setPin?.(next);
    syncPanelUI();
  }

  /* ---------- Ground-Level Contact Close-Up Inspector (contactFocus) ---------- */
  let focusActive = null;
  let savedCamera = null;
  let savedOverlayOn = true;
  let orbitIndex = 0;

  const focusBar = document.createElement('div');
  focusBar.className = 'contact-focus';
  focusBar.hidden = true;
  focusBar.innerHTML = `
    <div class="contact-tools" role="toolbar" aria-label="贴地特写工具栏">
      <span class="cf-status"><i class="cf-dot"></i><b data-cf-text></b></span>
      <button type="button" class="cf-primary" data-cf-plant></button>
      <button type="button" data-cf-yaw="-15" title="原地逆时针转指尖/脚尖朝向 15°">↺15°</button>
      <button type="button" data-cf-yaw="15" title="原地顺时针转指尖/脚尖朝向 15°">↻15°</button>
      <button type="button" data-cf-orbit title="绕接触点旋转 90° 换侧看缝隙">换侧看</button>
      <button type="button" data-cf-exit title="退出特写，恢复原全景机位 (Esc)">返回</button>
    </div>`;
  stage.append(focusBar);

  const cfDot = focusBar.querySelector('.cf-dot');
  const cfText = focusBar.querySelector('[data-cf-text]');
  const cfPlant = focusBar.querySelector('[data-cf-plant]');
  const cfOrbit = focusBar.querySelector('[data-cf-orbit]');
  const cfExit = focusBar.querySelector('[data-cf-exit]');

  cfPlant.onclick = () => { if (focusActive) { plantFlat(focusActive); refitFocus(false); } };
  focusBar.querySelectorAll('[data-cf-yaw]').forEach(btn => {
    btn.onclick = () => { if (focusActive) spinPlantedYaw(focusActive, Number(btn.dataset.cfYaw)); };
  });
  cfOrbit.onclick = () => { if (focusActive) { orbitIndex = (orbitIndex + 1) % 4; refitFocus(false); } };
  cfExit.onclick = () => exitFocus();

  function bestAzimuths(center, limbId) {
    const blockers = [];
    const meta = LIMB_META[limbId];
    for (const [name, bone] of Object.entries(bones)) {
      if (!bone?.isBone || name === meta?.id || name === meta?.end) continue;
      const r = /^(pelvis|spineLower|spineUpper|torso)$/.test(name) ? 0.16
        : name === 'head' ? 0.11
        : /Thigh$/.test(name) ? 0.09
        : /(Shin|Forearm|UpperArm)$/.test(name) ? 0.055 : 0;
      if (r) blockers.push({ delta: bone.getWorldPosition(new V3()).sub(center), r });
    }
    const base = [[0.25, 0.97], [0.97, -0.25], [-0.25, -0.97], [-0.97, 0.25]];
    const scored = base.map(([dx, dz], idx) => {
      const dir = new V3(dx, 0.22, dz).normalize();
      let cost = 0;
      for (const { delta, r } of blockers) {
        const z = delta.dot(dir);
        if (z > 0 && z < 0.7) cost += Math.max(0, 1 - (delta.lengthSq() - z * z) / (r * r));
      }
      return { dx, dz, idx, cost };
    });
    scored.sort((a, b) => a.cost - b.cost);
    return scored;
  }

  function refitFocus(pickBest = true) {
    if (!focusActive || !bones.pelvis) return;
    const report = inspectLimb(focusActive, { sync: true });
    if (!report) return;
    const center = new V3(report.center[0], Math.max(0.032, Math.min(0.18, report.center[1] + 0.035)), report.center[2]);
    const dirs = bestAzimuths(center, focusActive);
    if (pickBest) orbitIndex = 0;
    const pick = dirs[orbitIndex % dirs.length];
    const dist = report.kind === 'hand' ? 0.56 : 0.72;
    const camY = Math.max(0.11, center.y + 0.085);
    const pos = new V3(center.x + pick.dx * dist, camY, center.z + pick.dz * dist);
    applyCamState({ p: pos.toArray(), t: center.toArray(), f: 24, o: getCamera?.()?.isOrthographicCamera ? 1 : 0 });
    updateOverlay({ sync: false });
    invalidateStage();
  }

  function enterFocus(limbId = getSelected?.()) {
    if (!LIMB_META[limbId]) {
      toast(tx('请先选中左手、右手、左脚或右脚', 'Select a hand, foot or forefoot first'));
      return false;
    }
    if (focusActive === limbId) {
      exitFocus();
      return false;
    }
    onFocusChange?.(true, limbId);
    if (!focusActive) {
      savedCamera = camState();
      savedOverlayOn = overlayEnabled;
    }
    focusActive = limbId;
    focusBar.hidden = false;
    stage.classList.add('contact-editing');
    refitFocus(true);
    syncPanelUI();
    syncFocusBar();
    return true;
  }

  function exitFocus({ restoreCamera = true } = {}) {
    if (!focusActive) return false;
    const prevCam = savedCamera;
    focusActive = null;
    savedCamera = null;
    overlayEnabled = savedOverlayOn;
    focusBar.hidden = true;
    stage.classList.remove('contact-editing');
    if (restoreCamera && prevCam) applyCamState(prevCam);
    onFocusChange?.(false, null);
    updateOverlay({ sync: false });
    syncPanelUI();
    invalidateStage();
    return true;
  }

  function formatStatus(report) {
    if (!report) return { tone: 'air', text: tx('未检测到接触数据', 'No contact data') };
    const tilt = Math.round(report.tiltDeg);
    if (report.status === 'penetrating') {
      return {
        tone: 'red',
        text: tx(
          `穿地 ${(report.penetration * 100).toFixed(1)} cm · 倾角 ${tilt}°`,
          `${(report.penetration * 100).toFixed(1)} cm below floor · tilt ${tilt}°`,
        ),
      };
    }
    if (report.status === 'planted') {
      if (report.pads) return { tone:'green', text:tx('指根撑地 · 掌根抬起', 'Finger pads planted · palm lifted') };
      const area = Math.round(report.contactAreaCm2);
      return {
        tone: 'green',
        text: tx(
          `已压平贴实 · 倾角 ${tilt}°${area >= 5 ? ` · 约 ${area} cm²` : ''}`,
          `Planted flat · tilt ${tilt}°${area >= 5 ? ` · ~${area} cm²` : ''}`,
        ),
      };
    }
    if (report.status === 'tilted') {
      if (report.pads) return { tone:'amber', text:tx('指根支撑角度偏差 ' + tilt + '°', 'Pad angle off by ' + tilt + '°') };
      return {
        tone: 'amber',
        text: tx(
          `边缘偏斜 ${tilt}°（未压平）`,
          `Tilted ${tilt}° (edge only)`,
        ),
      };
    }
    return {
      tone: report.status === 'near' ? 'amber' : 'air',
      text: tx(
        `悬空 ${(report.gap * 100).toFixed(1)} cm · 倾角 ${tilt}°`,
        `${(report.gap * 100).toFixed(1)} cm above floor · tilt ${tilt}°`,
      ),
    };
  }

  function syncFocusBar() {
    if (!focusActive) return;
    const report = lastReports[focusActive];
    const st = formatStatus(report);
    cfDot.dataset.tone = st.tone;
    cfText.textContent = `${limbLabel(focusActive)} · ${st.text}`;
    cfPlant.textContent = limbVerb(focusActive);
    cfOrbit.textContent = tx('换侧看', 'Orbit 90°');
    cfExit.textContent = tx('返回', 'Back');
  }

  /* ---------- Panel UI Binding (#contactBox in desktop #jointEdit) ---------- */
  function syncPanelUI() {
    const box = document.getElementById('contactBox');
    if (!box) return;
    const sel = getSelected?.();
    const meta = LIMB_META[sel];
    box.hidden = !meta;
    if (!meta) return;

    const report = lastReports[sel] || inspectLimb(sel, { sync: false });
    const st = formatStatus(report);
    const dot = document.getElementById('contactDot');
    const txt = document.getElementById('contactStat');
    const plantBtn = document.getElementById('contactPlantBtn');
    const focusBtn = document.getElementById('contactFocusBtn');
    const pinBtn = document.getElementById('contactPinBtn');

    if (dot) dot.dataset.tone = st.tone;
    if (txt) txt.textContent = st.text;
    if (plantBtn) plantBtn.textContent = limbVerb(sel);
    if (focusBtn) {
      const activeHere = focusActive === sel;
      focusBtn.classList.toggle('on', activeHere);
      focusBtn.textContent = activeHere ? tx('退出特写', 'Exit close-up') : tx('贴地特写', 'Close-up');
    }
    if (pinBtn) {
      const pinned = isPinnedFor(sel);
      pinBtn.classList.toggle('on', pinned);
      pinBtn.textContent = pinned ? tx('已固定撑地', 'Pinned') : tx('固定此撑地', 'Pin contact');
    }
  }

  function setOverlayEnabled(on, { silent = false } = {}) {
    overlayEnabled = !!on;
    const btn = document.getElementById('tgContact');
    btn?.classList.toggle('on', overlayEnabled);
    updateOverlay({ sync: false });
    invalidateStage();
    if (!silent) {
      toast(overlayEnabled
        ? tx('接地热区：绿=贴实 · 红=穿地 · 黄=悬空落点', 'Floor contact overlay on: green=flat, red=clipped, amber=drop target')
        : tx('已隐藏接地热区', 'Floor contact overlay hidden'));
    }
    return overlayEnabled;
  }

  return {
    get group() { return group; },
    get overlayEnabled() { return overlayEnabled; },
    get focusActive() { return focusActive; },
    get savedCamera() { return savedCamera; },
    isContactJoint,
    meta: contactMeta,
    inspectLimb,
    inspectAll,
    updateOverlay,
    seatPads,
    plantFlat,
    spinPlantedYaw,
    togglePinFor,
    isPinnedFor,
    enterFocus,
    exitFocus,
    refitFocus,
    setOverlayEnabled,
    syncPanelUI,
    formatStatus,
    get lastReports() { return lastReports; },
  };
}
