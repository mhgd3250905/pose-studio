// Next 02 contact pads. The ground is world Y = 0. Solve on the posed skin
// and map the offset back into bind space without changing any support bone.
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

const smooth = (x, a, b) => {
  const t = Math.max(0, Math.min(1, (x-a)/(b-a)));
  return t*t*(3-2*t);
};
// Contact layer height, lateral travel and distance over which the pad unloads.
const pads = {
  foot: [.013, .00155, .005],
  shoe: [.007, .00058, .005],
  hand: [.008, .00072, .004]
};
const stats = () => ({ activeVertices: 0, maxCompressionMm: 0, maxSpreadMm: 0, maxFingerFlexMm: 0, surfaces: {} });

// Next's four fingers fan out from the knuckles; the thumb follows its own
// ray. Blend neighboring rays in the palm, then keep each fingertip rigid.
// Only their distances to the floor are solved, never the hand transform.
const padEnds = [.752, .801, .812, .801, .783];
function handPads(coords) {
  const basis = new Float32Array(coords.length*3);
  for (let i=0; i<coords.length; i++) {
    const [x,z] = coords[i], d = Math.max(-.04, x-.750);
    const ray = 1 + (.012 + .15*d - z)/(.020 + .145*d);
    const s = Math.max(0, Math.min(4,ray)), j = Math.min(3,Math.floor(s));
    const blend = smooth(s-j, .20, .80);
    basis[i*3] = j;
    basis[i*3+1] = (1-blend) * smooth(x, .673, padEnds[j]);
    basis[i*3+2] = blend * smooth(x, .673, padEnds[j+1]);
  }
  return { basis, travel: new Float64Array(5) };
}

// Keep hand shape targets and the shared wrist rims intact. Blend the four
// existing twist/bend pivots across the proximal palm with a cubic basis,
// replacing the abrupt transitions that folded the dorsum in deep extension.
function wristProfile(mesh, rest, bones) {
  const sk=mesh.skeleton, names=sk.bones.map(b=>b.name);
  const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
  const bind=rest.clone().multiply(sk.boneInverses[names.indexOf('pelvis')]).multiply(mesh.bindMatrix);
  const p=new Vector3(), inverse=new Quaternion();
  const sides=['left','right'].map((side,i)=>{
    const hand=bones[side+'Hand'];
    return {hand,axis:hand.position.clone().normalize(),load:0,nodes:[],
      probe:new Vector3(i?-.023:.023,.019,-.014),
      ids:['ForearmTwist6','WristBend1','WristBend2','Hand'].map(name=>names.indexOf(side+name))};
  });
  for(let i=0;i<position.count;i++) {
    p.fromBufferAttribute(position,i).applyMatrix4(bind);
    const x=Math.abs(p.x);
    if(x<=.641 || x>=.706) continue;
    const side=sides[Number(p.x<0)], t=(x-.635)/.071, u=1-t;
    const old=[0,1,2,3].map(k=>skinIndex.getComponent(i,k));
    const weights=[0,1,2,3].map(k=>skinWeight.getComponent(i,k));
    const blend=smooth(x,.641,.651);
    const base=side.ids.map(id=>{
      const j=old.indexOf(id);
      return j===-1?0:weights[j];
    });
    const delta=[u**3,3*t*u*u,3*t*t*u,t**3].map((w,k)=>blend*(w-base[k]));
    side.nodes.push({i,old,weights,base,delta});
  }
  const next=[0,0,0,0];
  return enabled=>{
    for(const side of sides) {
      const {hand,axis,probe,ids,nodes}=side;
      // Test the dorsal ulnar edge of the palm against the wrist bisector.
      // Ordinary weight-bearing extension leaves the original profile intact.
      p.copy(axis).applyQuaternion(inverse.copy(hand.quaternion).invert()).add(axis);
      const load=enabled ? 1-smooth(p.dot(probe),-.003,.0025) : 0;
      if(load===side.load) continue;
      for(const {i,old,weights,base,delta} of nodes) {
        if(!load) {
          skinIndex.setXYZW(i,...old);
          skinWeight.setXYZW(i,...weights);
          continue;
        }
        // The hand uses UNORM8 weights. Round cumulative boundaries to keep
        // a unit sum after quantization, including in the CPU height solver.
        let cumulative=0, edge=0;
        for(let k=0;k<4;k++) {
          cumulative+=base[k]+load*delta[k];
          const stop=Math.round(cumulative*255)/255;
          next[k]=stop-edge;
          edge=stop;
        }
        skinIndex.setXYZW(i,...ids);
        skinWeight.setXYZW(i,...next);
      }
      skinIndex.needsUpdate=skinWeight.needsUpdate=true;
      side.load=load;
    }
  };
}

function bind(mesh, kind, rest) {
  const sk = mesh.skeleton, g = mesh.geometry;
  const { position, skinIndex, skinWeight } = g.attributes;
  const bind = rest.clone().multiply(sk.boneInverses[sk.bones.findIndex(b => b.name === 'pelvis')])
    .multiply(mesh.bindMatrix);
  const p = new Vector3();
  const blocks = [[], []], coords = [[],[]], ids = new Set();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).applyMatrix4(bind);
    if (kind === 'foot' && p.y >= .145) continue;
    if (kind === 'shoe' && p.y >= .100) continue;
    const hand = kind === 'hand', ax = Math.abs(p.x);
    // The hand and forearm meet at a duplicated wrist boundary. Pin that rim.
    if (hand && ax < .654) continue;
    const fade = hand ? smooth(ax,.654,.683) : 1 - smooth(p.y, kind === 'shoe' ? .047 : .090, kind === 'shoe' ? .100 : .145);
    const center = .083 - (kind === 'foot' ? .012 : .008) * smooth(p.z, .055, .155);
    const lateral = hand ? Math.tanh(p.z / .024) : Math.tanh((p.x - Math.sign(p.x)*center)/.028);
    blocks[Number(p.x < 0)].push(i, position.getX(i), position.getY(i), position.getZ(i), fade, lateral);
    if (hand) coords[Number(p.x < 0)].push([ax,p.z]);
    if (kind === 'foot' && p.z > .035 && p.y < .090) {
      const gain = smooth(p.z,.035,.090)*(1-smooth(p.y,.065,.090));
      coords[Number(p.x < 0)].push({index:i, gain, d:0});
    }
    for (let k = 0; k < 4; k++) if (skinWeight.getComponent(i, k)) ids.add(skinIndex.getComponent(i, k));
  }
  return {
    mesh, kind, position, skinIndex, skinWeight,
    bones: [...ids].map(i => ({ i, bone: sk.bones[i], inverse: sk.boneInverses[i], m: new Matrix4() })),
    rows: new Float64Array(sk.bones.length*4),
    parts: blocks.map((values, i) => ({
      id: (i ? 'right' : 'left') + (kind === 'foot' ? 'Foot' : kind === 'shoe' ? 'Shoe' : 'Hand'),
      fingers: kind === 'hand' ? handPads(coords[i]) : null,
      forefoot: kind === 'foot' ? coords[i] : null,
      values: Float64Array.from(values), posed: new Float64Array(values.length / 6 * 4), dirty: false
    }))
  };
}

function restore(cache, part) {
  if (!part.dirty) return;
  const a = part.values;
  for (let k = 0; k < a.length; k += 6) cache.position.setXYZ(a[k], a[k+1], a[k+2], a[k+3]);
  cache.position.needsUpdate = true;
  part.dirty = false;
}

function measure(cache, report) {
  const { mesh, rows, skinIndex, skinWeight, kind } = cache;
  // Pads are LBS in this rig. The four coefficients below are the exact
  // world-height function for a vertex, including flexion at the toe hinge.
  for (const { i, bone, inverse, m } of cache.bones) {
    const e = m.multiplyMatrices(bone.matrixWorld, inverse).multiply(mesh.bindMatrix).elements;
    rows[4*i] = e[1]; rows[4*i+1] = e[5]; rows[4*i+2] = e[9]; rows[4*i+3] = e[13];
  }
  // The shader and CPU skin both add the body-shape displacement in bind
  // space. Measure it here as well, leaving the original pad positions intact
  // so restoring a contact cannot bake in a second copy of the displacement.
  const delta = mesh.geometry.attributes.aBodyDelta;
  const morph = delta ? [{ w: 1, delta }] : [];
  // The body correctives do not reach the feet. Hands and shoes have active
  // relative targets, including the support palm and the bent sneaker sole.
  if (kind !== 'foot') mesh.morphTargetInfluences?.forEach((w, i) => {
    if (w) morph.push({ w, delta: mesh.geometry.morphAttributes.position[i] });
  });
  for (const { id, values: a, posed } of cache.parts) {
    if (!a.length) continue;
    const surface = report.surfaces[id] ??= { beforeMm: Infinity, afterMm: Infinity, activeVertices: 0 };
    for (let k = 0, r = 0; k < a.length; k += 6, r += 4) {
      const index = a[k];
      let x = a[k+1], y = a[k+2], z = a[k+3];
      for (const {w, delta} of morph) {
        x += w*delta.getX(index); y += w*delta.getY(index); z += w*delta.getZ(index);
      }
      let u = 0, v = 0, t = 0, h = 0;
      for (let j = 0; j < 4; j++) {
        const w = skinWeight.getComponent(index, j);
        if (!w) continue;
        const offset = 4*skinIndex.getComponent(index, j);
        u += w*rows[offset]; v += w*rows[offset+1]; t += w*rows[offset+2]; h += w*rows[offset+3];
      }
      const height = u*x + v*y + t*z + h;
      posed[r] = u; posed[r+1] = v; posed[r+2] = t; posed[r+3] = height;
      surface.beforeMm = Math.min(surface.beforeMm, 1000*height);
    }
  }
}

function seatFingers(mesh, part, low, load) {
  const weight = mesh.morphTargetInfluences?.[mesh.morphTargetDictionary?.[part.id + 'Support']] || 0;
  if (!weight) return null;
  const { basis, travel } = part.fingers, { posed } = part;
  travel.fill(Infinity);
  // The thumb may be carrying all the load despite an almost horizontal
  // hand. Approach the floor one pad at a time, fading out for an edge-on
  // hand or a contact too distant to reach within a natural range of flexion.
  let normal = 0, count = 0;
  for (let k=0, r=0; k<basis.length; k+=3, r+=4) {
    const w = basis[k+1] + basis[k+2];
    if (w < .98) continue;
    const j = basis[k] + Number(basis[k+2] > basis[k+1]);
    travel[j] = Math.min(travel[j], (posed[r+3]-low)/w);
    normal += posed[r+1]/Math.hypot(posed[r],posed[r+1],posed[r+2]);
    count++;
  }
  if (!count) return null;
  const gain = weight * load * smooth(normal/count,.84,.97);
  for (let j=0; j<travel.length; j++) {
    const h = travel[j];
    travel[j] = Number.isFinite(h) ? gain*h*(1-smooth(h,.019,.030)) : 0;
  }
  return { basis, travel };
}

function deform(cache, report) {
  const { position, kind } = cache;
  const [layer, lateral, release] = pads[kind];
  for (const part of cache.parts) {
    const { id, values: a, posed } = part;
    if (!a.length) continue;
    const surface = report.surfaces[id], low = surface.beforeMm * .001;
    // A deeply misplaced character belongs to the whole-body ground command.
    // Avoid stretching a buried foot or feeding a large correction back to IK.
    const load = smooth(low, -.014, -.006) * (1-smooth(low, .00125, release));
    if (!load) {
      restore(cache, part);
      surface.afterMm = surface.beforeMm;
      continue;
    }
    // Map [lowest point, pad top] to [floor, pad top] with a monotone
    // cubic Hermite curve. The contact slope keeps 16% of the normalized
    // layer thickness. The top slope is 1 in world coordinates, joining
    // the unloaded material smoothly. Layers below Y=0 must not collapse
    // into identical coordinates when the sole sinks a few millimetres.
    const depth = layer - low;
    const top = depth/layer, floor = .16;
    const linear = 3 - 2*floor - top, quadratic = floor + top - 2;
    const fingers = part.fingers && seatFingers(cache.mesh, part, low, load);
    let active = false;
    for (let k = 0, r = 0; k < a.length; k += 6, r += 4) {
      const y = posed[r+3], u = posed[r], v = posed[r+1], t = posed[r+2];
      const norm = u*u + v*v + t*t;
      let flex = 0;
      if (fingers) {
        const { basis, travel } = fingers, i = k/2, j = basis[i];
        // A smooth minimum preserves depth order within each fingertip
        // and never moves the material past its loaded contact plane.
        const gap = Math.max(0, y-low), requested = basis[i+1]*travel[j]+basis[i+2]*travel[j+1];
        flex = 2*gap*requested / (gap+requested+Math.hypot(gap-requested,.0004));
      }
      if ((y >= layer && flex === 0) || norm < .01) {
        if (part.dirty) position.setXYZ(a[k], a[k+1], a[k+2], a[k+3]);
        surface.afterMm = Math.min(surface.afterMm, y*1000);
        continue;
      }
      const depth01 = Math.max(0, Math.min(1, (y-flex-low)/depth));
      const target = layer * depth01 * (floor + depth01*(linear + quadratic*depth01));
      const weight = a[k+4]*load;
      const compression = y-flex < layer ? (target-y+flex)*weight : 0;
      const dy = compression-flex;
      // Splay perpendicular to the long axis of the pad. Remove its component
      // in the floor normal so flexing a forefoot cannot push it below ground.
      const spread = lateral*weight*(1-smooth(depth01, 0, 1))*a[k+5]/Math.sqrt(norm);
      const dx = kind === 'hand' ? 0 : spread, dz = kind === 'hand' ? spread : 0;
      const travel = (dy - u*dx - t*dz)/norm;
      position.setXYZ(a[k], a[k+1]+dx+travel*u, a[k+2]+travel*v, a[k+3]+dz+travel*t);
      active = true;
      report.activeVertices++;
      surface.activeVertices++;
      surface.afterMm = Math.min(surface.afterMm, 1000*(y+dy));
      report.maxCompressionMm = Math.max(report.maxCompressionMm, 1000*Math.abs(compression));
      report.maxFingerFlexMm = Math.max(report.maxFingerFlexMm, 1000*flex);
      report.maxSpreadMm = Math.max(report.maxSpreadMm, 1000*Math.abs(spread)*Math.sqrt(norm));
    }
    if (active || part.dirty) position.needsUpdate = true;
    part.dirty = active;
  }
}

// Parallel forefeet sometimes meet along the medial pads before their
// skeletal axes touch. Resolve this small overlap in a common tangent plane.
// The world-space height constraint already applied by deform() stays exact.
function forefootContact(cache, bones, report) {
  const stats = report.footContact = { overlapMm:0, activeVertices:0, maxShiftMm:0 };
  const {leftToe:left, rightToe:right} = bones;
  const normal = new Vector3().setFromMatrixPosition(left.matrixWorld);
  const p = new Vector3().setFromMatrixPosition(right.matrixWorld);
  normal.sub(p);
  const distance = normal.length();
  if (distance >= .124 || distance <= .065) return;
  normal.divideScalar(distance);
  const mid = p.dot(normal) + distance*.5;
  const lateral = Math.min(...[left,right].map(b =>
    p.setFromMatrixColumn(b.matrixWorld,0).normalize().dot(normal)));
  const horizontal = Math.hypot(normal.x,normal.z);
  const gain = smooth(lateral,.78,.94)*smooth(horizontal,.45,.70)*
    smooth(distance,.065,.086)*(1-smooth(distance,.112,.124));
  if (!gain) return;
  const {mesh, parts, position, skinWeight, skinIndex} = cache;
  const low = parts.map(({forefoot},side) => {
    let lo = Infinity;
    for (const n of forefoot) {
      mesh.getVertexPosition(n.index,p).applyMatrix4(mesh.matrixWorld);
      n.d = (side ? -1 : 1)*(p.dot(normal)-mid);
      lo = Math.min(lo,n.d);
    }
    return lo;
  });
  const overlap = -low[0]-low[1];
  if (overlap <= 0) return;
  stats.overlapMm = overlap*1000;
  const inverse = new Matrix3(), shift = new Vector3();
  const transforms = [];
  for (const {i,m} of cache.bones) transforms[i] = new Matrix3().setFromMatrix4(m);
  const range = .012 + overlap*.5;
  // A bounded quadratic unloads smoothly. Positive derivative preserves
  // the ordering of nearby surface samples even under deep compression.
  const amplitude = gain*Math.min(overlap*.52, .42*range, .010*horizontal);
  parts.forEach((part,side) => {
    for (const {index:i, gain:edge, d} of part.forefoot) {
      const f = 1-(d-low[side])/range;
      if (f<=0) continue;
      const amount = edge*amplitude*f*f;
      shift.set(normal.x,0,normal.z).multiplyScalar((side?-1:1)*amount/(horizontal*horizontal));
      inverse.elements.fill(0);
      for (let j=0;j<4;j++) {
        const weight=skinWeight.getComponent(i,j);
        if (!weight) continue;
        const col=transforms[skinIndex.getComponent(i,j)].elements;
        for (let k=0;k<9;k++) inverse.elements[k] += weight*col[k];
      }
      if (Math.abs(inverse.determinant())<1e-6) continue;
      shift.applyMatrix3(inverse.invert());
      p.fromBufferAttribute(position,i).add(shift);
      position.setXYZ(i,p.x,p.y,p.z);
      part.dirty = true;
      stats.activeVertices++;
      stats.maxShiftMm = Math.max(stats.maxShiftMm,1000*amount/horizontal);
    }
  });
  if (stats.activeVertices) position.needsUpdate = true;
}

export function createSupportTissue({ bones, skinned }) {
  const body = skinned.filter(m => !m.userData.wardrobe && !m.userData.__outline);
  const rest = bones.pelvis.matrixWorld.clone();
  const caches = new Map([[body[1], bind(body[1], 'foot', rest)], [body[2], bind(body[2], 'hand', rest)]]);
  const wrist=wristProfile(body[2],rest,bones);
  let enabled = true, report = stats(), last = [];
  function update() {
    if (!enabled) return;
    for (const mesh of caches.keys()) if (!skinned.includes(mesh)) caches.delete(mesh);
    for (const mesh of skinned) if (mesh.userData.wardrobe?.slot === 'footwear' && !caches.has(mesh)) {
      caches.set(mesh, bind(mesh, 'shoe', rest));
    }
    bones.pelvis.updateWorldMatrix(true, true);
    const key = [];
    for (const side of ['leftHand','rightHand']) key.push(...bones[side].quaternion.toArray());
    for (const c of caches.values()) {
      key.push(c.mesh.id, c.mesh.visible, c.mesh.geometry.attributes.aBodyDelta?.version);
      for (const {bone} of c.bones) {
        const e = bone.matrixWorld.elements;
        if (c.kind === 'foot') key.push(...e);
        else key.push(e[1],e[5],e[9],e[13]);
      }
      if (c.kind !== 'foot' && c.mesh.morphTargetInfluences) key.push(...c.mesh.morphTargetInfluences);
    }
    if (last.length === key.length && key.every((v,i) => last[i] === v)) return;
    last = key;
    wrist(true);
    report = stats();
    for (const c of caches.values()) if (c.mesh.visible) measure(c, report);
    for (const c of caches.values()) if (c.mesh.visible) deform(c, report);
    if (body[1].visible) forefootContact(caches.get(body[1]),bones,report);
  }
  function setEnabled(on) {
    enabled = !!on;
    last = [];
    if (enabled) return update();
    wrist(false);
    for (const c of caches.values()) for (const part of c.parts) restore(c, part);
    report = stats();
  }
  return { update, setEnabled, get report() { return report; } };
}
