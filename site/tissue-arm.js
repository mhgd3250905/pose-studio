// Pose Studio Next 02. Quasi-static contact between soft arm sections. The
// skeleton is a read-only input. Solve in metres, then deform both skin and
// independent tops in their shared bind space, before morphs and skinning.
import { Matrix4, Vector3, Quaternion } from 'three';

const start = .210, pitch = .020, count = 23;
// The hand's asymmetric dorsal rim starts at 636.58 mm. Leave a margin
// so the hand and arm primitives retain identical vertices at all angles.
const wristEdge = .635;
const sides = ['left', 'right'];
const smooth = (x, lo, hi) => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

function makeArm(sign) {
  return Array.from({length: count}, (_, i) => ({
    x: sign * (start + pitch * i),
    loY: Infinity, hiY: -Infinity, loZ: Infinity, hiZ: -Infinity,
    weights: new Map(), center: new Vector3(), inv: new Quaternion(),
    force: new Vector3(), stress: new Float64Array(5), raw: new Float64Array(5)
  }));
}

// Measure the actual T-pose skin, including its twist and shoulder helpers.
// Adjacent sections on either side of a GLB seam share the same deformation.
function bindSurface(mesh, rest, arms, measure) {
  const {position: pos, skinIndex, skinWeight} = mesh.geometry.attributes;
  const skin = mesh.skeleton;
  const bind = rest.clone().multiply(skin.boneInverses[skin.bones.findIndex(b => b.name === 'pelvis')])
    .multiply(mesh.bindMatrix);
  const inverse = bind.clone().invert();
  const arm = [], chest = [], p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(bind);
    const {x, y, z} = p, ax = Math.abs(x);
    if (y <= 1.015 || y >= 1.455 || ax >= .652) continue;
    const row = [i, pos.getX(i), pos.getY(i), pos.getZ(i), x, y, z];
    if (ax > .190 && y > 1.185) {
      const station = (ax - start) / pitch, k = Math.round(station);
      const side = x > 0 ? 0 : 1;
      const fade = smooth(ax, .190, .272) * (1 - smooth(ax, .590, wristEdge));
      if (fade > 0) arm.push(...row, side, k, station - k, fade);
      if (!measure || k < 0 || k >= count) continue;
      const s = arms[side][k];
      s.loY = Math.min(s.loY, y); s.hiY = Math.max(s.hiY, y);
      s.loZ = Math.min(s.loZ, z); s.hiZ = Math.max(s.hiZ, z);
      for (let j = 0; j < 4; j++) {
        const bone = skinIndex.getComponent(i, j), w = skinWeight.getComponent(i, j);
        if (w > 0) s.weights.set(bone, (s.weights.get(bone) || 0) + w);
      }
    } else if (ax <= .190 && y < 1.415) {
      const fade = smooth(y, 1.015, 1.09) * (1 - smooth(y, 1.348, 1.398)) *
        (1 - smooth(ax, .121, .177));
      chest.push(...row, fade);
    }
  }
  const joints = skin.bones.map(() => ({
    m:new Matrix4(), real:new Quaternion(), dual:new Quaternion()
  }));
  const field = measure && arm.length && chest.length ? {
    heads:new Int32Array(16*16), next:new Int32Array(arm.length/11),
    xyz:new Float32Array(3*arm.length/11),
    indices:new Uint32Array(arm.length/11), pressure:new Float32Array(arm.length/11)
  } : null;
  return { mesh, pos, skinIndex, skinWeight, joints, field, active:[], inverse: inverse.elements,
    arm: new Float64Array(arm), chest: new Float64Array(chest) };
}

function fitSections(arms, skeleton, bindInv) {
  for (const side of arms) for (const s of side) {
    const total = [...s.weights.values()].reduce((v, w) => v + w, 0);
    if (!total) throw new Error('Next arm skin has an empty rest section');
    s.y = (s.hiY + s.loY) / 2; s.z = (s.hiZ + s.loZ) / 2;
    s.ry = (s.hiY - s.loY) / 2; s.rz = (s.hiZ - s.loZ) / 2;
    s.parts = [...s.weights].map(([id, w]) => {
      const m = skeleton.boneInverses[id].clone().multiply(bindInv);
      return { bone: skeleton.bones[id], w: w / total, offset: new Vector3(s.x, s.y, s.z).applyMatrix4(m) };
    });
  }
}

const point = new Vector3(), rot = new Quaternion(), mat = new Matrix4(), radial = new Vector3();
function place(s) {
  s.force.set(0, 0, 0); s.pressure = 0; s.energy = 0;
  s.center.set(0, 0, 0);
  let weight = 0;
  for (const { bone, w, offset } of s.parts) {
    s.center.addScaledVector(point.copy(offset).applyMatrix4(bone.matrixWorld), w);
    rot.setFromRotationMatrix(mat.extractRotation(bone.matrixWorld));
    s.inv.slerp(rot, w / (weight += w));
  }
  s.inv.invert();
}

// Support distance of the elliptical cross-section along a contact normal.
// Neighbouring samples share pressure; take a weighted direction to avoid
// switching between nearest samples as the contacts slide.
function support(s, n) {
  point.copy(n).applyQuaternion(s.inv);
  return Math.hypot(point.y * s.ry, point.z * s.rz);
}
function press(s, n, depth) {
  s.force.addScaledVector(n, depth ** 3);
  s.energy += depth ** 2;
  s.pressure = Math.max(s.pressure, Math.abs(depth));
}
const normal = new Vector3();
function meet(a, b, type, stats) {
  normal.subVectors(a.center, b.center);
  const d2 = normal.lengthSq();
  if (d2 > .0144 || d2 < 1e-12) return;
  const d = Math.sqrt(d2);
  normal.multiplyScalar(1 / d);
  const ra = support(a, normal), rb = support(b, normal), overlap = ra + rb - d;
  if (overlap <= 0) return;
  // Share compression by compliance. Never invent a separation direction
  // when core axes actually coincide. Taper the response in that case.
  // The authored elbow folds already consume most of the closure. Use
  // only a small share for lateral spread, then test the actual gap below.
  const depth = overlap * smooth(d, .001, .018) / (ra + rb) * (type === 'elbow' ? .065 : 1);
  press(a, normal, depth * ra);
  press(b, normal, -depth * rb);
  stats[type] = Math.max(stats[type], overlap);
}

// In a section's local frame, flatten the side facing the obstacle and
// expand sideways. Reciprocal stretches give an area-preserving affine map.
// Later interpolation and the skin falloff soften this local constraint.
function sectionStress(s, stats) {
  const t = s.raw;
  t.fill(0);
  if (!s.energy) return;
  const n = s.force.applyQuaternion(s.inv);
  const len = Math.hypot(n.y, n.z);
  if (len < 1e-13) return;
  const u = n.y / len, v = n.z / len;
  const r = Math.hypot(u * s.ry, v * s.rz);
  const depth = Math.min(.018, .4 * r, .58 * s.pressure + .42 * len / s.energy);
  const squeeze = depth / (2 * r);
  const expand = squeeze / (1 - squeeze);
  const yy = -squeeze*u*u + expand*v*v, yz = -(squeeze + expand)*u*v;
  const zz = -squeeze*v*v + expand*u*u;
  t[0] = yy; t[1] = yz; t[2] = zz;
  t[3] = u * depth * .5 - yy * s.y - yz * s.z;
  t[4] = v * depth * .5 - yz * s.y - zz * s.z;
  stats.maxCompressionMm = Math.max(stats.maxCompressionMm, 1000 * depth);
  stats.maxExpansionMm = Math.max(stats.maxExpansionMm, 1000 * expand * Math.hypot(v * s.ry, u * s.rz));
}

// Pressure spreads along soft tissue. Filter the affine field before
// interpolation, so one isolated contact cannot form a ring around the arm.
function spreadPressure(arm, load) {
  const kernel = [70/256,56/256,28/256,8/256,1/256];
  const length = Math.hypot(load.y,load.z);
  const u = length ? load.y/length : 0, v = length ? load.z/length : 0;
  for (let i=0; i<count; i++) {
    const s = arm[i], t = s.stress;
    t.fill(0);
    for (let j=Math.max(0,i-4); j<=Math.min(count-1,i+4); j++) {
      const w = kernel[Math.abs(i-j)];
      for (let k=0; k<5; k++) t[k] += w*arm[j].raw[k];
    }
    // Deep adduction loads the deltoid and upper arm together. Return
    // some of the compressed volume to their free surfaces. At the
    // pressure pole this extra displacement vanishes in the normal axis.
    const k = .075*smooth(load.peak,.012,.044)*(1-smooth(Math.abs(s.x),.266,.385));
    if (k && length) {
      const r = Math.hypot(u*s.ry, v*s.rz);
      const yy = k*(1-.5*u*u), yz = -.5*k*u*v, zz = k*(1-.5*v*v);
      t[0] += yy; t[1] += yz; t[2] += zz;
      t[3] += .5*k*r*u - yy*s.y - yz*s.z;
      t[4] += .5*k*r*v - yz*s.y - zz*s.z;
    }
  }
}

// Sliding contact with horizontal ribcage capsules. The opposing pressure
// patch follows the torso; no arm constraint writes back to its joint.
function meetChest(s, ribs, patches, stats, load) {
  let hit, depth = 0;
  for (const rib of ribs) {
    const local = radial.subVectors(s.center, rib.center).applyQuaternion(rib.inv);
    local.x -= Math.max(-rib.width, Math.min(rib.width, local.x));
    const d = local.length();
    if (d > rib.radius + .07 || d < .001) continue;
    normal.copy(local).multiplyScalar(1 / d).applyQuaternion(rib.q);
    const overlap = rib.radius + support(s, normal) - d;
    if (overlap <= depth) continue;
    depth = overlap;
    hit = { rib, n: normal.clone(), center: local.clone().multiplyScalar(rib.radius / d) };
  }
  if (!hit || Math.abs(s.x) <= .215) return;
  const {rib, n} = hit;
  const response = depth * smooth(Math.abs(s.x), .215, .30);
  if (Math.abs(s.x) < .39) {
    radial.copy(n).applyQuaternion(s.inv);
    load.y += response*response*radial.y;
    load.z += response*response*radial.z;
    load.peak = Math.max(load.peak,response);
  }
  press(s, n, response * .53);
  stats.chest = Math.max(stats.chest, response);
  const center = s.center.clone().sub(rib.center).applyQuaternion(rib.inv);
  const localN = n.applyQuaternion(rib.inv);
  hit.center.x += Math.max(-rib.width, Math.min(rib.width, center.x));
  hit.center.add(rib.rest);
  // The scapula and back of the ribcage yield less than the pectoral pad.
  // A backwards swing near the spine should not fold the whole upper back.
  const compliance = .30 + .70*smooth(localN.z, -.15, .68);
  patches.push({ p: hit.center, n: localN, depth: compliance*Math.min(.030, response * .66) });
}

function put(cache, row, k, x, y, z) {
  const m = cache.inverse;
  cache.pos.setXYZ(row[k], row[k+1] + m[0]*x + m[4]*y + m[8]*z,
    row[k+2] + m[1]*x + m[5]*y + m[9]*z, row[k+3] + m[2]*x + m[6]*y + m[10]*z);
}

// The section model distributes pressure. A final unilateral constraint
// handles residual penetration between *actual* opposed surfaces. Pull the
// world plane back through each blended skin transform (including morphs).
// Only skin vertices move; their joint matrices remain untouched.
function contactPlanes(bones, stats) {
  const planes = [];
  const axes = sides.map((side, sign) => {
    const shoulder = bones[side + 'UpperArm'].getWorldPosition(new Vector3());
    const elbow = bones[side + 'Forearm'].getWorldPosition(new Vector3());
    const wrist = bones[side + 'Hand'].getWorldPosition(new Vector3());
    const upper = shoulder.sub(elbow).normalize();
    const lower = wrist.clone().sub(elbow).normalize();
    // A twisted forearm can cross the elbow fold before contact reaches
    // the two coarse sections. Ramp the actual skin check in at 60–75°.
    const flex = smooth(upper.dot(lower), -.51, -.26);
    if (flex) {
      // The wrist and shoulder pivots sit off the arm's longitudinal
      // axis. Use the same local +/-X bisector as the elbow morph.
      const n = new Vector3().setFromMatrixColumn(bones[side+'UpperArm'].matrixWorld,0).normalize()
        .add(new Vector3().setFromMatrixColumn(bones[side+'Forearm'].matrixWorld,0).normalize())
        .multiplyScalar(sign ? 1 : -1);
      const strength = flex * smooth(n.length(), .10, .38);
      if (strength) planes.push({ side: sign, n:n.normalize(), pivot:elbow, strength });
    }
    return { elbow, wrist, upper, lower };
  });
  if (stats.cross) {
    const [l,r] = axes;
    // Opposed forearms have overlapping axial intervals but a well-defined
    // normal while the wrist and elbow cores still occupy separate layers.
    const tangent = l.lower.clone().sub(r.lower).normalize();
    const overlap = Math.min(l.wrist.dot(tangent), r.elbow.dot(tangent))
                  - Math.max(l.elbow.dot(tangent), r.wrist.dot(tangent));
    const n = l.wrist.clone().sub(r.wrist).projectOnPlane(tangent);
    const layerDistance = n.length();
    const shared = (1-smooth(layerDistance,.035,.085))
      * (1-smooth(l.elbow.distanceTo(r.elbow),.080,.15))
      * smooth(-l.lower.dot(r.lower),.58,.86);
    const strength = (1-shared)*smooth(-l.lower.dot(r.lower), .76, .95)
      * smooth(overlap, .084, .108) * smooth(layerDistance, .010, .025);
    if (strength) {
      const pivot = l.wrist.clone().lerp(r.wrist, .5);
      // The wrist joint lies ~33 mm beyond the pinned dorsal rim. Blend
      // from one wrist clearance to the opposite one over the remaining
      // shared length. A linear tilt would grow unbounded near the elbow.
      const reach = overlap*.5;
      const clearance = Math.max(0, .058 - layerDistance)*.5;
      planes.push({ n:n.normalize(), pivot, strength, reach, clearance });
    }
    // If the artist placed the elbows in the very same layer, there is
    // no signed separation to normalize. Use the common flexion plane
    // near the elbows, fading out before it could flip into the next pose.
    if (shared) {
      const axis = l.upper.clone().add(r.upper).sub(l.lower).sub(r.lower).cross(tangent);
      const strength = shared*smooth(axis.length(), .12,.44);
      if (strength) {
        const pivot = l.elbow.clone().lerp(r.elbow,.5);
        planes.push({ n:axis.normalize(),pivot,strength,common:true });
      }
    }
  }
  return planes;
}

// Cache each bone once per pose. This is the same mixed linear/dual-
// quaternion map as JointFix. We also need its linear part to pull back
// the pressure direction, without re-skinning a second probe per vertex.
const dualMat = new Matrix4(), uniformScale = new Vector3();
function prepareSkin({ mesh, joints, active }) {
  const skin=mesh.skeleton;
  for (let i=0; i<joints.length; i++) {
    const joint=joints[i], {m, real, dual}=joint;
    m.multiplyMatrices(skin.bones[i].matrixWorld,skin.boneInverses[i]);
    joint.scale=point.setFromMatrixColumn(m,0).length();
    real.setFromRotationMatrix(mat.extractRotation(m)).normalize();
    // Store twice the dual part, saving the factor of two on recovery.
    dual.set(m.elements[12],m.elements[13],m.elements[14],0).multiply(real);
    m.multiply(mesh.bindMatrix);
  }
  active.length=0;
  mesh.morphTargetInfluences?.forEach((w,i) => {
    if (w) active.push([w, mesh.geometry.morphAttributes.position[i]]);
  });
}

function skinPoint({mesh,pos,skinIndex,skinWeight,joints,active}, i) {
  point.fromBufferAttribute(pos,i);
  for (const [w,delta] of active) point.addScaledVector(radial.fromBufferAttribute(delta,i),w);
  const first=joints[skinIndex.getX(i)];
  if (skinWeight.getX(i)===1) return point.applyMatrix4(mat.copy(first.m));
  const mix=mesh.geometry.attributes.dqsW?.getX(i) || 0;
  let rx=0,ry=0,rz=0,rw=0,dx=0,dy=0,dz=0,dw=0;
  const e=mat.elements;
  e.fill(0);
  for (let j=0;j<4;j++) {
    const w=skinWeight.getComponent(i,j);
    if (!w) continue;
    const {m,real:r,dual:d}=joints[skinIndex.getComponent(i,j)];
    for (let k=0;k<15;k++) e[k]+=w*m.elements[k];
    if (!mix) continue;
    const a=first.real.dot(r)<0 ? -w : w;
    rx+=a*r.x; ry+=a*r.y; rz+=a*r.z; rw+=a*r.w;
    dx+=a*d.x; dy+=a*d.y; dz+=a*d.z; dw+=a*d.w;
  }
  e[15]=1;
  if (mix) {
    const norm=rx*rx+ry*ry+rz*rz+rw*rw;
    radial.set(rw*dx-dw*rx+ry*dz-rz*dy, rw*dy-dw*ry+rz*dx-rx*dz, rw*dz-dw*rz+rx*dy-ry*dx)
      .multiplyScalar(1/norm);
    rot.set(rx,ry,rz,rw).normalize();
    dualMat.compose(radial,rot,uniformScale.setScalar(first.scale)).multiply(mesh.bindMatrix);
    for (let k=0;k<15;k++) e[k]+=mix*(dualMat.elements[k]-e[k]);
  }
  return point.applyMatrix4(mat);
}

function project(cache, planes, stats) {
  const { pos, arm:a } = cache;
  if (!a.length || !(planes.length || (cache.field && stats.chest))) return;
  prepareSkin(cache);
  let changed = false;
  for (const {side,n,pivot,strength,reach,clearance,common} of planes) {
    const origin = n.dot(pivot);
    for (let k=0; k<a.length; k+=11) {
      if (side != null && a[k+7] !== side) continue;
      const ax = Math.abs(a[k+4]);
      const elbow = side != null;
      const sign = elbow ? (ax < .443 ? 1 : -1) : (a[k+7] ? -1 : 1);
      const fade = reach ? .624 - .018*smooth(reach,.052,.088) : .595;
      let weight = strength * (1 - smooth(ax, fade, wristEdge));
      // The fold rings are spaced 3.5 mm apart. Fading for multiple rings
      // lets the first pair of opposing faces cross at moderate flexion.
      if (elbow) weight *= smooth(Math.abs(ax-.443), .0001, .004)*smooth(ax,.205,.28);
      else if (common) weight *= smooth(ax,.29,.367)*(1-smooth(ax,.549,.635));
      else weight *= smooth(ax, Math.max(.438,.611-2*reach), Math.max(.491,.701-2*reach));
      if (!weight) continue;
      const i = a[k];
      const offset = reach ? clearance*Math.tanh((ax+reach-.670)/Math.max(.004,.55*(reach-.033))) : 0;
      const here = n.dot(skinPoint(cache,i));
      const d = sign*(here-origin+(common ? .007 : 0)) + offset;
      const width = common ? .062 : elbow ? .0025 : .014;
      if (d>width+.001) continue;
      const gap = .00035 - d;
      const depth = gap > width ? gap : Math.max(0,gap+width)**2/(4*width);
      const u=elbow?n.dot(radial.setFromMatrixColumn(mat,0)):0;
      const v=n.dot(radial.setFromMatrixColumn(mat,1)), t=n.dot(radial.setFromMatrixColumn(mat,2));
      const travel = sign*weight*depth / Math.max(u*u+v*v+t*t,.26);
      const dx = pos.getX(i)-a[k+1]+u*travel;
      const dy = pos.getY(i)-a[k+2]+v*travel;
      const dz = pos.getZ(i)-a[k+3]+t*travel;
      const cap = Math.min(1,(common ? .074 : .054)/Math.max(.00001,Math.hypot(dx,dy,dz)));
      pos.setXYZ(i,a[k+1]+dx*cap,a[k+2]+dy*cap,a[k+3]+dz*cap);
      changed = true;
      stats.projectedVertices++;
    }
  }
  if (changed) {
    cache.armsActive = true;
    pos.needsUpdate = true;
  }
}

function deform(cache, arms, patches, stats) {
  let changed = false;
  const a = cache.arm, c = cache.chest;
  if (stats.contacts || cache.armsActive) {
    for (let i = 0; i < a.length; i += 11) {
      const y = a[i+5], z = a[i+6], side = arms[a[i+7]], k = a[i+8], t = a[i+9];
      let dy = 0, dz = 0;
      for (let j = -1; j <= 1; j++) {
        const m = side[Math.max(0, Math.min(count - 1, k+j))].stress;
        const w = j === 0 ? .75-t*t : .5*(.5+j*t)**2;
        dy += w*(m[0]*y+m[1]*z+m[3]);
        dz += w*(m[1]*y+m[2]*z+m[4]);
      }
      if (dy || dz) stats.activeVertices++;
      put(cache, a, i, 0, dy*a[i+10], dz*a[i+10]);
    }
    cache.armsActive = !!stats.contacts;
    changed = true;
  }
  if (patches.length || cache.chestActive) {
    for (let i = 0; i < c.length; i += 8) {
      let dx = 0, dy = 0, dz = 0, sum = 0;
      for (const {p, n, depth} of patches) {
        const x = c[i+4]-p.x, y = c[i+5]-p.y, z = c[i+6]-p.z;
        const q = 1 - (x*x+y*y+z*z) / .010;
        if (q <= 0) continue;
        const w = q*q*q, scale = w*depth, along = x*n.x+y*n.y+z*n.z;
        const push = -1 - 3.5*along;
        dx += scale*(push*n.x+3.5*x);
        dy += scale*(push*n.y+3.5*y);
        dz += scale*(push*n.z+3.5*z);
        sum += w;
      }
      if (sum) stats.activeVertices++;
      const fade = c[i+7] / Math.sqrt(1 + sum*sum);
      put(cache, c, i, dx*fade, dy*fade, dz*fade);
    }
    cache.chestActive = !!patches.length;
    changed = true;
  }
  if (changed) cache.pos.needsUpdate = true;
}

// The coarse pressure response precedes arm-to-arm separation. That second
// constraint may press one arm farther into the chest. In the rib frame,
// sample the final posed skin and form a continuous lower envelope from the
// neighbouring upper-arm vertices. Only the residual intrusion yields.
function resolveChest(cache, rib, arms, stats) {
  const {field, pos, arm:a, chest:c, inverse:m} = cache;
  if (!field || !stats.chest) return;
  // A few skin vertices can reach the frontal half-space even when the
  // upper arm is still behind the torso. Use its lower biceps section
  // (370 mm in the T-pose) to fade in the frontal constraint as it advances.
  const front = arms.map(arm => {
    const center = radial.subVectors(arm[8].center,rib.center).applyQuaternion(rib.inv);
    return smooth(center.z,.028,.086) * smooth(arm.load.peak,0,.01);
  });
  if (!front[0] && !front[1]) return;
  const {heads, next, xyz, pressure} = field;
  const read = i => skinPoint(cache,i).sub(rib.center).applyQuaternion(rib.inv);
  const cell = x => Math.floor(x/.024)+8;
  heads.fill(-1);
  let count = 0;
  for (let k=0;k<a.length;k+=11) {
    const x = Math.abs(a[k+4]);
    if (x<.23 || x>.46 || !front[a[k+7]]) continue;
    const p = read(a[k]);
    if (p.z<=0 || p.z>rib.radius*1.5 || Math.abs(p.x)>=.192 || Math.abs(p.y)>=.192) continue;
    const key = cell(p.x)+16*cell(p.y);
    p.toArray(xyz,3*count);
    pressure[count]=front[a[k+7]]*smooth(p.z,0,.018);
    next[count]=heads[key];
    heads[key]=count++;
  }
  if (!count) return;
  for (let k=0;k<c.length;k+=8) {
    const x=Math.abs(c[k+4]), y=c[k+5], z=c[k+6];
    if (y<1.16 || z<.028) continue;
    const i=c[k], p=read(i);
    if (p.z<=0 || Math.abs(p.x)>=.168 || Math.abs(p.y)>=.168) continue;
    const key=cell(p.x)+16*cell(p.y);
    let depth=0;
    // An 8 mm rolling contact surface bridges the spacing of the mesh.
    // A vertex farther than one bin is at least 36 mm above its minimum.
    for (let row=key-16;row<=key+16;row+=16) for (let j=row-1;j<=row+1;j++) {
      for (let v=heads[j];v!==-1;v=next[v]) {
        const dx=xyz[3*v]-p.x, dy=xyz[3*v+1]-p.y;
        const intrusion=.00125+p.z-xyz[3*v+2]-(dx*dx+dy*dy)/.016;
        depth=Math.max(depth,pressure[v]*Math.min(intrusion,.45*p.z));
      }
    }
    if (depth<=0) continue;
    const fade=smooth(y,1.16,1.22)*(1-smooth(y,1.37,1.415))*
      (1-smooth(x,.130,.177))*smooth(z,.028,.052);
    const d=fade*depth;
    pos.setXYZ(i,pos.getX(i)-m[8]*d,pos.getY(i)-m[9]*d,pos.getZ(i)-m[10]*d);
    stats.chestReliefMm=Math.max(stats.chestReliefMm,1000*d);
  }
}

// With a lowered, twisted arm the opposing surface is the side of the
// ribcage, outside the frontal contact field. Sample the two flanks of
// the armpit in the moving torso frame. A rounded probe distributes
// compression to both sides of the fold without changing the arm angle.
function resolveAxilla(cache, rib, bones, stats) {
  const {field, pos, arm, chest} = cache;
  if (!field) return;
  const {heads, next, xyz, indices, pressure} = field;
  const cell = v => Math.floor(v/.024)+8;
  const read = i => skinPoint(cache,i).sub(rib.center).applyQuaternion(rib.inv);
  for (const side of sides) {
    const sign = side==='left'?1:-1;
    const dir = radial.setFromMatrixColumn(bones[side+'UpperArm'].matrixWorld,0)
      .normalize().multiplyScalar(sign).applyQuaternion(rib.inv);
    const load = smooth(-dir.y,.84,.97)*(1-smooth(sign*dir.x,.01,.21))*smooth(sign*dir.x,-.38,-.19);
    if (!load) continue;
    if (!stats.chest) prepareSkin(cache);
    heads.fill(-1);
    let count = 0;
    for (let k=0;k<arm.length;k+=11) {
      const x=sign*arm[k+4];
      if (x<.222 || x>.429) continue;
      const p=read(arm[k]);
      if (sign*p.x>.204 || Math.abs(p.z)>=.192 || Math.abs(p.y)>=.192) continue;
      const key=cell(p.y)+16*cell(p.z);
      p.toArray(xyz,3*count);
      indices[count]=k;
      pressure[count]=0;
      next[count]=heads[key];
      heads[key]=count++;
    }
    if (!count) continue;
    const axis = new Vector3(sign,0,0).applyQuaternion(rib.q);
    // Pull the world-space contact displacement back through the current
    // skin transform. Its Jacobian is the linear part of skinPoint's mat.
    function push(i, distance) {
      if (!distance || Math.abs(mat.determinant())<1e-8) return;
      const e=mat.invert().elements, {x,y,z}=axis;
      pos.setXYZ(i,pos.getX(i)+distance*(x*e[0]+y*e[4]+z*e[8]),
        pos.getY(i)+distance*(x*e[1]+y*e[5]+z*e[9]), pos.getZ(i)+distance*(x*e[2]+y*e[6]+z*e[10]));
      stats.axillaMm=Math.max(stats.axillaMm,Math.abs(distance)*1000);
    }
    function oppose(a,stride) {
      for (let k=0;k<a.length;k+=stride) {
        const x=sign*a[k+4], i=a[k];
        if (x<.094 || x>.209 || a[k+5]<1.12) continue;
        const p=read(i);
        if (Math.abs(p.y)>=.168 || Math.abs(p.z)>=.168) continue;
        const key=cell(p.y)+16*cell(p.z);
        let peak=0;
        for (let row=key-16;row<=key+16;row+=16) for (let j=row-1;j<=row+1;j++) {
          for (let v=heads[j];v!==-1;v=next[v]) {
            const dy=p.y-xyz[3*v+1], dz=p.z-xyz[3*v+2];
            const d=sign*(p.x-xyz[3*v])+.0018-(dy*dy+dz*dz)/.018;
            if (d<=0) continue;
            const yieldDepth=load*Math.min(.024,d)*smooth(p.y,-.166,-.11)*(1-smooth(p.y,.003,.034));
            pressure[v]=Math.max(pressure[v],yieldDepth);
            peak=Math.max(peak,yieldDepth);
          }
        }
        push(i,-.44*peak*(1-smooth(x,.18,.209)));
      }
    }
    oppose(chest,8);
    oppose(arm,11);
    for (let v=0;v<count;v++) if (pressure[v]) {
      const k=indices[v], i=arm[k];
      read(i);
      push(i,.61*pressure[v]*smooth(sign*arm[k+4],.222,.245));
    }
  }
  if (stats.axillaMm) {
    cache.armsActive=cache.chestActive=true;
    pos.needsUpdate=true;
  }
}

const empty = () => ({ contacts: 0, cross: 0, elbow: 0, chest: 0, axillaMm: 0, activeVertices: 0, projectedVertices: 0,
  maxCompressionMm: 0, maxExpansionMm: 0, chestReliefMm: 0 });

export function createArmTissue({ bones, skinned, version }) {
  const arms = [makeArm(1), makeArm(-1)], caches = new Map();
  const rest = bones.pelvis.matrixWorld.clone();
  const body = skinned.filter(m => !m.userData.wardrobe && !m.userData.__outline);
  const skeleton = body[0].skeleton, pi = skeleton.bones.indexOf(bones.pelvis);
  const bindInv = rest.clone().multiply(skeleton.boneInverses[pi]).invert();
  for (const m of body.slice(0, 2)) caches.set(m, bindSurface(m, rest, arms, true));
  fitSections(arms, skeleton, bindInv);
  const ribs = [[1.30, .020, .101, .043, 'torso'], [1.227, .033, .100, .032, 'spineUpper'],
    [1.128, .041, .085, .026, 'spineUpper']].map(([y,z,radius,width,id]) => {
    const bone = bones[id], p = new Vector3(0,y,z);
    return { radius, width, bone, rest: p, center: new Vector3(), q: new Quaternion(), inv: new Quaternion(),
      offset: p.clone().applyMatrix4(bone.matrixWorld.clone().invert()) };
  });
  const watch = ['spineLower', 'spineUpper', 'torso', ...sides.flatMap(s =>
    ['Scapula','UpperArm','Forearm','Hand'].map(k => s+k))].map(id => bones[id]);
  const last = watch.map(b => b.quaternion.clone());
  let ready = false, enabled = true, report = empty(), lastScapula = 0, preview = false;
  function update(quick = false) {
    if (!enabled) return;
    for (const mesh of caches.keys()) if (!skinned.includes(mesh)) caches.delete(mesh);
    // Surface-bound sleeves inherit this displacement from the live arm.
    for (const m of skinned) if (m.userData.wardrobe?.slot === 'top' && !m.geometry.hasAttribute('_drape') && !caches.has(m)) {
      caches.set(m, bindSurface(m, rest, arms, false));
      ready = false;
    }
    const scapula = version === 3 ? bones.torso.userData.scapula03 || 0 : 0;
    if (ready && (!preview || quick) && scapula === lastScapula && watch.every((b, i) => b.quaternion.equals(last[i]))) return;
    preview = quick;
    lastScapula = scapula;
    watch.forEach((b, i) => last[i].copy(b.quaternion));
    ready = true;
    bones.pelvis.updateWorldMatrix(true, true);
    report = empty();
    const patches = [];
    for (const r of ribs) {
      r.center.copy(r.offset).applyMatrix4(r.bone.matrixWorld);
      r.q.setFromRotationMatrix(mat.extractRotation(r.bone.matrixWorld));
      r.inv.copy(r.q).invert();
    }
    for (const arm of arms) for (const s of arm) place(s);
    for (const arm of arms) {
      const load = { y:0, z:0, peak:0 };
      for (const a of arm) {
        meetChest(a, ribs, patches, report, load);
        if (Math.abs(a.x) < .39) for (const b of arm) {
          if (Math.abs(b.x) > .50) meet(a, b, 'elbow', report);
        }
      }
      arm.load = load;
    }
    for (const a of arms[0]) for (const b of arms[1]) meet(a, b, 'cross', report);
    for (const arm of arms) for (const s of arm) {
      if (s.energy > 0) report.contacts++;
      sectionStress(s, report);
    }
    for (const arm of arms) spreadPressure(arm, arm.load);
    const planes = !quick && contactPlanes(bones, report);
    for (const cache of caches.values()) {
      deform(cache, arms, patches, report);
      // Retain section pressure and sleeve motion during a drag. Resolve
      // individual skin contacts when the exact surface is requested.
      if (quick) continue;
      project(cache, planes, report);
      resolveChest(cache, ribs[0], arms, report);
      resolveAxilla(cache, ribs[0], bones, report);
    }
  }
  function setEnabled(on) {
    enabled = !!on;
    ready = false;
    if (enabled) return update();
    report = empty();
    for (const arm of arms) for (const s of arm) s.stress.fill(0);
    for (const c of caches.values()) deform(c, arms, [], report);
  }
  return { update, setEnabled, dispose() { setEnabled(false); caches.clear(); },
    get enabled() { return enabled; }, get report() { return report; } };
}
