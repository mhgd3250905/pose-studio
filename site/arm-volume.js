// Arm clearance in world metres. Solve on temporary points; only rotate actual
// joints after selecting a solution. Wrist controls, bone lengths and roots survive.
import { Vector3 as V, Quaternion as Q } from 'three';

const clamp = t => Math.max(0, Math.min(1, t));
const pos = b => b.getWorldPosition(new V());
const rot = b => b.getWorldQuaternion(new Q());
const mix = (a, b, t) => a.clone().lerp(b, t);
const gap = .00025;
const tolerance = .00015;
const maxShoulder = 8 * Math.PI/180, maxElbow = 6 * Math.PI/180;

// Closest points on two finite axes, including parallel, coincident and point axes.
function contact(a, b, radius) {
  const u = a.b.clone().sub(a.a), v = b.b.clone().sub(b.a), w = a.a.clone().sub(b.a);
  const aa = u.lengthSq(), ab = u.dot(v), bb = v.lengthSq(), aw = u.dot(w), bw = v.dot(w);
  const det = aa * bb - ab * ab;
  let s = det > 1e-12 ? clamp((ab * bw - bb * aw) / det) : 0;
  let t = bb > 1e-12 ? (ab * s + bw) / bb : 0;
  if (t <= 0 || t >= 1) {
    t = clamp(t);
    s = aa > 1e-12 ? clamp((t * ab - aw) / aa) : 0;
  }
  const p = u.multiplyScalar(s).add(a.a), q = v.multiplyScalar(t).add(b.a);
  const n = p.clone().sub(q), d = n.length(), depth = a[radius] + b[radius] - d;
  return depth > 0 ? { a, b, p, q, n: n.normalize(), depth } : null;
}

function arm(bones, side, top, locked) {
  const joint = bones[side+'UpperArm'], shoulder = pos(joint), elbow = pos(bones[side+'Forearm']);
  const hand = bones[side+'Hand'], wrist = pos(hand);
  const sign = side === 'left' ? 1 : -1;
  const palm = new V(sign * .119, 0, 0).applyQuaternion(rot(hand)).add(wrist);
  const cuff = mix(shoulder, elbow, top === 'box-tee' ? .78 : .53);
  const fore = mix(elbow, wrist, .48);
  // The editor uses XYZ elbows with a small Z deviation. Extract the hinge
  // without the usual Euler flip past 90°, preserving pronation and deviation.
  const hinge = bones[side+'Forearm'], {x,y,z,w} = hinge.quaternion;
  const xx = 1-2*(y*y+z*z), bend = Math.atan2(2*(x*z+y*w),xx);
  const tilt = Math.atan2(2*(z*w-x*y)*Math.sign(xx),Math.abs(xx));
  const localAxis = new V(Math.sin(tilt),Math.cos(tilt),0).applyQuaternion(hinge.quaternion);
  const axis = localAxis.clone().applyQuaternion(rot(hinge.parent));
  const limit = -sign * 150 * Math.PI/180;
  const a = { side, joint, shoulder, locked, rotation: new Q(), parts: [],
    hinge, elbow, distal:[fore,wrist,palm], localAxis, axis, flex:0,
    min:Math.max(-maxElbow, Math.min(0, Math.min(0,limit)-bend)),
    max:Math.min(maxElbow, Math.max(0, Math.max(0,limit)-bend)) };
  // Only the narrow skeletal cores constrain the pose. Fabric and flesh can
  // compress: the broad envelope is measured separately and never projected.
  const add = (name, p, q, core, soft, chest = true) =>
    a.parts.push({id:side+name, arm:a, a:p, b:q, core, soft, chest});
  add('UpperArm', mix(shoulder, elbow, .12), cuff, .013, top === 'box-tee' ? .068 : top === 'tee' ? .058 : .048, false);
  add('Elbow', cuff, elbow, .013, .046, false);
  add('Forearm', elbow, fore, .011, .042);
  add('Wrist', fore, wrist, .009, .033);
  add('Hand', wrist, palm, .010, .035);
  a.points = [...new Set(a.parts.flatMap(c => [c.a,c.b]))];
  return a;
}

function frame(bones, { top, locked = [] }) {
  const q = rot(bones.torso), up = new V(0,1,0).applyQuaternion(q), front = new V(0,0,1).applyQuaternion(q);
  const sides = ['left','right'].map(s => arm(bones,s,top,locked.includes(s)));
  const chest = [];
  for (const [id, a, b, t, radius, width] of [
    ['chest', bones.torso,bones.spineUpper,.52,.102,.041],
    ['ribs', bones.spineUpper,bones.spineLower,.27,.099,.037],
    ['waist', bones.spineLower,bones.pelvis,.16,.091,.030],
  ]) {
    const mid = mix(pos(a), pos(b), t).addScaledVector(front,.008);
    const offset = new V(width,0,0).applyQuaternion(rot(a));
    chest.push({id, a:mid.clone().add(offset), b:mid.sub(offset), core:.028, soft:radius});
  }
  // No same-chain pairs: neighbours at the elbow and wrist overlap by design.
  const pairs = [];
  for (const a of sides[0].parts) for (const b of sides[1].parts) pairs.push([a,b]);
  for (const side of sides) for (const a of side.parts) if (a.chest) for (const b of chest) pairs.push([a,b]);
  return {sides, pairs, up, front};
}

function overlaps(f, radius = 'core') {
  const hits = [];
  for (const [a,b] of f.pairs) {
    const hit = contact(a,b,radius);
    if (hit) hits.push(hit);
  }
  return hits.sort((a,b) => b.depth-a.depth);
}
const report = hits => ({
  maxDepth: hits[0]?.depth ?? 0,
  contacts: hits.map(({a,b,depth}) => ({a:a.id,b:b.id,depth})),
});

export function measureArmVolume(bones, options = {}) {
  const f = frame(bones, options);
  return {...report(overlaps(f)), soft:report(overlaps(f,'soft'))};
}

function spin(arm, delta) {
  for (const p of arm.points) p.sub(arm.shoulder).applyQuaternion(delta).add(arm.shoulder);
  arm.axis.applyQuaternion(delta);
  arm.rotation.premultiply(delta).normalize();
}

// A small shoulder turn dq moves a contact by dq × (point - pivot).
// Split the correction by each movable arm's leverage (minimum squared turn).
function project(hit, f, order, hinge) {
  const {a,b,p,q,depth} = hit;
  let n = hit.n.clone();
  if (b.arm) {
    // In a flat, symmetric cross there is no useful in-plane escape direction.
    // Keep one consistent layer while the closest points slide along the sleeves.
    if (n.lengthSq() < .5 || p.distanceToSquared(q) < 1e-10) {
      const u = a.b.clone().sub(a.a), v = b.b.clone().sub(b.a);
      n.crossVectors(u,v);
      if (n.lengthSq() < 1e-10) n.copy(f.up).projectOnPlane(u);
      if (n.lengthSq() < 1e-10) n.copy(f.front).projectOnPlane(u);
      n.normalize();
      if (n.dot(f.up)*order < 0) n.negate();
    }
  } else if (n.lengthSq() < .5 || (Math.abs(n.dot(f.front)) < .35 && depth > .03)) {
    // For an arm buried in the chest, prefer leaving on the side it entered.
    n.addScaledVector(f.front, n.dot(f.front) < -.12 ? -1.6 : 1.6).normalize();
  }
  const gradients = [];
  function add(part, point, sign) {
    const arm = part.arm;
    if (!arm || arm.locked) return;
    const g = point.clone().sub(arm.shoulder).cross(n).multiplyScalar(sign);
    let h = hinge && part.chest ? sign * point.clone().sub(arm.elbow).cross(n).dot(arm.axis) : 0;
    if (h > 0 && arm.flex >= arm.max || h < 0 && arm.flex <= arm.min) h = 0;
    gradients.push({arm,g,h});
  }
  add(a,p,1); add(b,q,-1);
  const sum = gradients.reduce((total, {g,h}) => total + g.lengthSq() + h*h, 0);
  if (sum < 1e-10) return;
  for (const {arm,g,h} of gradients) {
    if (h) {
      const d = Math.max(-.12,arm.min-arm.flex,Math.min(.12,arm.max-arm.flex,(depth+gap)*h/sum));
      for (const p of arm.distal) p.sub(arm.elbow).applyAxisAngle(arm.axis,d).add(arm.elbow);
      arm.flex += d;
    }
    const angle = Math.min(.12,(depth + gap) * g.length() / sum);
    if (angle > 1e-8) {
      const delta = new Q().setFromAxisAngle(g.normalize(),angle);
      const next = delta.clone().multiply(arm.rotation);
      const turn = new Q().angleTo(next);
      if (turn > maxShoulder) delta.slerpQuaternions(new Q(),next,maxShoulder/turn).multiply(arm.rotation.clone().invert());
      spin(arm,delta);
    }
  }
}

const movable = h => !h.a.arm.locked || (h.b.arm && !h.b.arm.locked);
function cost(hits) {
  return hits.reduce((total,h) => total + (movable(h) ? h.depth*h.depth : 0),0);
}
function trial(f, order, hinge, best) {
  let hits = overlaps(f);
  for (let i=0; i<48; i++) {
    const hit = hits.find(h => h.depth > tolerance && movable(h));
    if (!hit) break;
    project(hit, f, order, hinge);
    hits = overlaps(f);
    best.iterations++;
    const residual = cost(hits);
    const movement = f.sides.reduce((n,a) => n + new Q().angleTo(a.rotation)**2 + a.flex**2,0);
    // Once contact is resolved, compare the angular cost of valid solutions.
    const score = residual <= tolerance*tolerance ? movement * 1e-10 : residual;
    if (score < best.score) {
      best.score = score;
      best.hits = hits;
      best.movement = movement;
      best.pose = f.sides.map(a => ({rotation:a.rotation.clone(),flex:a.flex}));
    }
  }
}

export function solveArmVolume(bones, options = {}) {
  const f = frame(bones, options);
  const hits = overlaps(f);
  const before = {...report(hits),soft:report(overlaps(f,'soft'))};
  if (!hits.some(h => h.depth > tolerance && movable(h))) {
    return {changed:false,joints:[],before,after:before,iterations:0};
  }
  const pair = hits.find(h => h.b.arm);
  const separation = pair ? pair.p.clone().sub(pair.q).dot(f.up) : 0;
  const order = Math.abs(separation) > .005 ? Math.sign(separation) : options.prefer === 'right' ? -1 : 1;
  const best = {hits,score:cost(hits),iterations:0,movement:0};
  trial(f,order,false,best);
  if (cost(best.hits) > tolerance*tolerance || best.movement > .01) {
    trial(frame(bones,options),order,true,best);
    if (cost(best.hits) > tolerance*tolerance) trial(frame(bones,options),-order,true,best);
  }
  const joints = [];
  if (best.pose) f.sides.forEach(({joint,side,hinge,localAxis},i) => {
    const {rotation:d,flex} = best.pose[i];
    if (d.angleTo(new Q()) > 1e-7) {
      const parent = rot(joint.parent);
      joint.quaternion.premultiply(parent.clone().invert().multiply(d).multiply(parent)).normalize();
      joints.push(side+'UpperArm');
    }
    if (Math.abs(flex) > 1e-7) {
      hinge.quaternion.premultiply(new Q().setFromAxisAngle(localAxis,flex)).normalize();
      joints.push(side+'Forearm');
    }
    joint.updateWorldMatrix(false,true);
  });
  return {changed: joints.length > 0, joints, before, after: measureArmVolume(bones, options), iterations:best.iterations};
}
