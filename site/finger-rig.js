import { Bone, Matrix3, Matrix4, Skeleton, Vector3, Quaternion, MathUtils } from 'three';
import { footwork } from './footwork.js';

// Next 03 neutral hand, in metres. Based on the measurements used by
// tools/joint/finger/author-hand-shapes.py. Both hands share anatomical angles.
const guides = {
  thumb: [[.710,1.327,.030], [.765,1.321,.054], [.14,.54,.80]],
  index: [[.744,1.339,.013], [.821,1.334,.023], [.14,.53,.78]],
  middle:[[.749,1.341,-.009],[.829,1.341,-.015],[.15,.52,.77]],
  ring:  [[.742,1.342,-.026],[.816,1.347,-.041],[.17,.54,.79]],
  pinky: [[.735,1.340,-.038],[.787,1.347,-.057],[.17,.54,.78]],
};
export const digits = Object.keys(guides);
const sides = ['left', 'right'];
// Allow the extended MCP pose used for fingertip-base support. PIP and DIP still stop at zero.
const regular = [[-60,90],[0,110],[0,80],[-20,20]];
export const limits = {
  thumb: [[-20,55],[-10,65],[-10,80],[-30,35],[0,70]],
  index: regular, middle: regular, ring: regular, pinky: regular,
};
export const labels = { grip:'抓握', point:'指向', victory:'比耶', like:'点赞', pinch:'捏合', footwork:'指根撑地' };
const angles = rows => Object.fromEntries(digits.map((d,i) => [d, rows[i]]));
const open = angles(digits.map(d=>limits[d].map(()=>0)));
const fist = angles([[21,12,4,0,0],[69,72,48,0],[73,75,47,0],[76,74,46,0],[78,75,43,0]]);
const relaxed = angles([[7,3,1,0,0],[8,7,3,0],[10,8,4,0],[12,10,5,0],[12,8,4,0]]);
export const poses = {
  open, relaxed, fist, footwork,
  grip: angles([[40.92,50.79,13.91,29.44,48.69],[69.8,61.29,32.56,-11.47],
    [78.37,49.08,49.12,-2.56],[74.21,47.32,51.68,.98],[79.49,41.55,22.15,1.67]]),
  support: angles([[-2,0,0,0,0],[3,1,0,0],[6,2,0,0],[9,2,0,0],[7,1,0,0]]),
  point: {...fist, thumb:[5,22,15,5,24], index:[0,3,1,0]},
  victory: {...fist, thumb:[24,25,10,0,29], index:[0,2,0,9], middle:[1,2,0,-5]},
  like: {...fist, thumb:[-14,0,0,32,0]},
  pinch: angles([[26,22,10,0,22],[40,67,43,10],[30,36,13,0],[40,45,23,0],[45,54,28,0]]),
};
const fan = [25,12,2,-7,-17];
// Next 03 power grip, fitted to the 32 mm cylinder in world-objects.js.
// Palm cupping moves the roots (mm) and turns the fingers together around
// the wrist X axis (degrees). Mirroring reverses translation X, not roll.
const gripPalm = {
  thumb:[-5.34,-9,-4.48,21.39], index:[5,-5,-5,5.97], middle:[-3.58,-4.93,-1.67,-.33],
  ring:[-5.23,-7.87,1.7,-2.24], pinky:[6.66,-6.78,2.56,-1.62],
};
export function levels(pose, closed=fist) {
  let grip=0, spread=0, sum=0;
  digits.forEach((d,i)=>{
    if (i) grip+=pose[d][0]/closed[d][0]/4;
    spread+=pose[d][3]*fan[i];
    sum+=fan[i]**2;
  });
  return {grip:MathUtils.clamp(grip,0,1),spread:MathUtils.clamp(spread/sum,0,1)};
}
export function adjust(pose, control, value, closed=fist) {
  const previous = levels(pose,closed).grip;
  return angles(digits.map((d,i)=>pose[d].map((v,j)=>{
    if (control === 'spread') return j===3 ? Math.round(fan[i]*value) : v;
    // Only add the change in the calibrated fist's spread. Preserve any
    // independent spread the user applied before changing the grip.
    if (j===3) return MathUtils.clamp(v + closed[d][j]*(value-previous),...limits[d][j]);
    return closed===fist ? Math.round(closed[d][j]*value) : closed[d][j]*value;
  })));
}
export function interpolate(a,b,t) {
  return angles(digits.map(d=>a[d].map((v,j)=>v+(b[d][j]-v)*t)));
}
export function checkFingers(input) {
  const invalid = key => { throw new Error('fingers.'+key+' 手指参数无效，请查看 schema.fingers.limits'); };
  const object = value => value && typeof value==='object' && !Array.isArray(value);
  if (!object(input)) invalid('hands');
  for (const [side,hand] of Object.entries(input)) {
    if (!sides.includes(side) || !object(hand)) invalid(side);
    for (const [d,a] of Object.entries(hand)) {
      if (!digits.includes(d) || !Array.isArray(a) || a.length!==limits[d].length ||
          limits[d].some(([lo,hi],i)=>!Number.isFinite(a[i]) || a[i]<lo || a[i]>hi)) invalid(side+'.'+d);
    }
  }
}

// Each joint starts with identity rotation, just as in the body rig. The
// original inverse bind includes GLB scale and offset, so inherit it from
// the wrist instead of inverting the new joint's world matrix in isolation.
function makeDigit(wrist, digit, sign, joints, inverses) {
  const [a,b,ratios] = guides[digit];
  const start = new Vector3(...a), line = new Vector3(...b).sub(start);
  const length = line.length(), along = line.normalize();
  const centers = ratios.map(t=>t*length);
  const origin = wrist.getWorldPosition(new Vector3());
  const handIndex = joints.indexOf(wrist);
  const first = joints.length;
  let parent=wrist, prev=origin;
  const chain = centers.map((s,i)=>{
    const p = start.clone().addScaledVector(along,s);
    p.x *= sign;
    const bone = new Bone();
    bone.name = wrist.name+'_'+digit+'_'+i;
    bone.position.subVectors(p,prev);
    parent.add(bone);
    joints.push(bone);
    inverses.push(new Matrix4().makeTranslation(origin.x-p.x,origin.y-p.y,origin.z-p.z).multiply(inverses[handIndex]));
    prev=p;
    parent=bone;
    return bone;
  });
  const inward = digit==='thumb' ? new Vector3(0,-.16,-1) : new Vector3(0,-1,0);
  const axis = new Vector3().crossVectors(along,inward).normalize();
  // An axial vector transforms with the opposite parity to the position.
  axis.y*=sign; axis.z*=sign;
  const spreadAxis = new Vector3(0,-sign,0);
  const opposeAxis = new Vector3(0,0,-sign);
  const tmp = new Quaternion();
  const root=chain[0].position.clone();
  const [x,y,z,roll]=gripPalm[digit];
  const offset=new Vector3(x*sign,y,z).multiplyScalar(.001), wristAxis=new Vector3(1,0,0);
  function turn(values,cup) {
    const rad = Math.PI/180;
    chain.forEach((bone,i)=>bone.quaternion.setFromAxisAngle(axis,values[i]*rad));
    chain[0].quaternion.premultiply(tmp.setFromAxisAngle(spreadAxis,values[3]*rad));
    if (digit==='thumb') chain[0].quaternion.premultiply(tmp.setFromAxisAngle(opposeAxis,values[4]*rad));
    chain[0].position.copy(root).addScaledVector(offset,cup);
    if (cup) chain[0].quaternion.premultiply(tmp.setFromAxisAngle(wristAxis,roll*rad*cup));
  }
  return {chain,turn,first,start,along,centers};
}

// Bind each free phalanx to its own chain. At the webbing, taper back to
// the palm and share the transition between adjacent roots. Quantize only
// once, preserving the exact 255 sum used by the contact solver.
function skinSide(mesh, wrist, parts, sign) {
  const {position,skinIndex,skinWeight} = mesh.geometry.attributes;
  const sk = mesh.skeleton, hand = sk.bones.indexOf(wrist);
  const bind = wrist.matrixWorld.clone().multiply(sk.boneInverses[hand]).multiply(mesh.bindMatrix);
  const p = new Vector3(), delta = new Vector3();
  const rows = [];
  for (let i=0;i<position.count;i++) {
    p.fromBufferAttribute(position,i).applyMatrix4(bind);
    p.x*=sign;
    if (p.x < .706) continue;
    const dist = parts.map(({start,along})=>Math.abs(p.z-start.z-(p.x-start.x)*along.z/along.x));
    const nearest = Math.min(...dist);
    const weights = new Map();
    function add(bone,w) { if(w>0) weights.set(bone,(weights.get(bone)||0)+w); }
    parts.forEach(({first,start,along,centers},k)=>{
      const s=delta.subVectors(p,start).dot(along);
      const web = k===0 ? .009 : MathUtils.lerp(.010,.001,MathUtils.smoothstep(s,.012,.025));
      const w=1-MathUtils.smoothstep(dist[k]-nearest,0,web);
      if (!w) return;
      let remaining=w;
      centers.forEach((c,j)=>{
        const width = j===0 ? .014 : .008;
        const next = w*MathUtils.smoothstep(s,c-width,c+width);
        add(j===0?hand:first+j-1,remaining-next);
        remaining=next;
      });
      add(first+2,remaining);
    });
    if (weights.size===1 && weights.has(hand)) continue;
    const ranked=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,4);
    const total=ranked.reduce((sum,pair)=>sum+pair[1],0);
    let sum=0, edge=0;
    const indices=[hand,hand,hand,hand], values=[0,0,0,0];
    ranked.forEach(([bone,w],j)=>{
      sum+=w;
      const next=Math.round(255*sum/total);
      indices[j]=bone; values[j]=(next-edge)/255; edge=next;
    });
    skinIndex.setXYZW(i,...indices);
    skinWeight.setXYZW(i,...values);
    rows.push(i);
  }
  skinIndex.needsUpdate=true;
  skinWeight.needsUpdate=true;
  return rows;
}

// Convert the original hand shapes to small residuals once, before upload.
// For every vertex solve skin * (rest + residual) = rest + authored delta.
// This keeps the exact old silhouette at the preset and avoids a jump when
// the first slider moves. Use the same six slots for both skin and outline.
function calibrate(mesh, rows, side, turn) {
  const {attributes:a,morphAttributes:m} = mesh.geometry;
  const {bones,boneInverses} = mesh.skeleton;
  const bindInv = mesh.bindMatrix.clone().invert();
  const worldToRest = bindInv.clone().multiply(bones[0].matrixWorld.clone().multiply(boneInverses[0]).invert());
  const inverse = new Matrix4(), linear = new Matrix3(), base = new Vector3(), v = new Vector3();
  for (const preset of ['relaxed','support','fist']) {
    const name = side+'Hand'+preset[0].toUpperCase()+preset.slice(1);
    const slot = mesh.morphTargetDictionary[name];
    const dp = m.position[slot], dn = m.normal?.[slot];
    turn(poses[preset]);
    const transforms = bones.map((bone,i)=>worldToRest.clone().multiply(bone.matrixWorld)
      .multiply(boneInverses[i]).multiply(mesh.bindMatrix).elements);
    for (const i of rows) {
      const e=inverse.elements;
      e.fill(0);
      for (let k=0;k<4;k++) {
        const w=a.skinWeight.getComponent(i,k);
        if (!w) continue;
        const transform=transforms[a.skinIndex.getComponent(i,k)];
        for (let j=0;j<16;j++) e[j]+=w*transform[j];
      }
      inverse.invert();
      base.fromBufferAttribute(a.position,i);
      v.fromBufferAttribute(dp,i).add(base).applyMatrix4(inverse).sub(base);
      dp.setXYZ(i,v.x,v.y,v.z);
      if (dn) {
        base.fromBufferAttribute(a.normal,i);
        v.fromBufferAttribute(dn,i).add(base).applyMatrix3(linear.setFromMatrix4(inverse)).sub(base);
        dn.setXYZ(i,v.x,v.y,v.z);
      }
    }
  }
  turn(open);
}

export function correction(pose,preset) {
  let distance=0;
  for (const digit of digits) pose[digit].forEach((v,i)=>{
    distance=Math.max(distance,Math.abs(v-poses[preset][digit][i]));
  });
  // Keep the two shallow poses disjoint, with a wider falloff for a fist.
  return 1-MathUtils.smoothstep(distance,0,preset==='fist'?48:preset==='grip'?40:5);
}

export function createFingerRig(mesh, bones) {
  const joints=mesh.skeleton.bones.slice(), inverses=mesh.skeleton.boneInverses.slice();
  const chains={}, drives={}, rows={};
  for (const side of sides) {
    const wrist=bones[side+'Hand'], sign=side==='left'?1:-1;
    const parts=digits.map(d=>makeDigit(wrist,d,sign,joints,inverses));
    chains[side]=angles(parts.map(part=>part.chain));
    rows[side]=skinSide(mesh,wrist,parts,sign);
    drives[side]=pose=>{
      const cup=correction(pose,'grip');
      parts.forEach((part,i)=>part.turn(pose[digits[i]],cup));
      wrist.updateWorldMatrix(true,true);
    };
  }
  const skeleton=new Skeleton(joints,inverses);
  mesh.skeleton=skeleton;
  for (const side of sides) calibrate(mesh,rows[side],side,drives[side]);
  for (const child of mesh.children) if (child.userData.__outline && child.geometry===mesh.geometry) child.skeleton=skeleton;
  return {chains, apply(side,pose){ drives[side](pose); }};
}
