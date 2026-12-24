import * as T from '../vendor/three.module.min.js';

// Joint angles in the editor's local XYZ convention. Both feet stay flat
// in the squat, while the knees and toes turn out in the straddle.
export const hipPoses=[
  ['站姿',0,{}],
  ['高抬腿',52,{leftThigh:[-111,0,10],leftShin:[118,0,0],leftFoot:[-10,0,0],
    leftUpperArm:[19,0,19],leftForearm:[-23,0,0],rightUpperArm:[-33,0,-12],rightForearm:[-70,0,0]}],
  ['侧抬腿',0,{leftThigh:[-53,0,85],leftUpperArm:[0,0,84],rightUpperArm:[0,0,-68]}],
  ['横叉',0,{leftThigh:[-88,3.55,87],rightThigh:[-88,-3.55,-87],
    leftUpperArm:[0,0,70],rightUpperArm:[0,0,-70]}],
  ['深蹲',42,{waist:[21,0,0],chest:[9,0,0],neck:[-21,0,0],
    leftThigh:[-104,0,17],rightThigh:[-104,0,-17],
    leftShin:[144,0,0],rightShin:[144,0,0],
    leftFoot:[-40.197,-5.509,4.075],rightFoot:[-40.197,5.509,-4.075],
    leftUpperArm:[-110,0,5],rightUpperArm:[-110,0,-5],leftForearm:[-14,0,0],rightForearm:[-14,0,0]}]
];

// Only the swing of each thigh relative to its parent drives the lower
// seat. Axial twist (turning a knee in place) must not spin the buttock.
// Artist-tuned travel in mm, not measured tissue displacement.
export function seatTravel(rotation,out){
  out.set(0,-1,0).applyQuaternion(rotation);
  const lift=Math.max(0,1+out.y);
  const flex=out.z,spread=out.x;
  return out.set(22*spread, -13*flex, 14*flex+4*lift);
}

export function hipFlexion(q){
  const forward=new T.Vector3(0,-1,0).applyQuaternion(q).z;
  return T.MathUtils.smoothstep(forward,.42,.93);
}

// Project the pelvis down axis into the thigh cross section so the
// support follows the underside as the knee turns. z is extra radius (mm).
export function thighFill(q,side,out,flex=0){
  const swing=new T.Vector3(0,-1,0).applyQuaternion(q);
  const amount=T.MathUtils.smoothstep(side*swing.x,.5,.98);
  if(!amount&&!flex)return out.setScalar(0);
  const down=new T.Vector3(0,-1,0).applyQuaternion(q.clone().invert());
  const scale=Math.hypot(down.x,down.z);
  const x=down.x/scale,z=down.z/scale;
  const radius=Math.hypot(78*x,92*z);
  // As the leg swings forward its back becomes the visible underside.
  // Restore the overlap at that edge, without changing the lateral raise.
  return out.set(x,z,Math.max(amount*(105.4-radius),flex*(97.5-radius)));
}

// Sample rigid areas of the actual lower-body surfaces. Skip the soft
// interpolations at knees and ankles. The root shift affects every bone,
// including strand anchors, without modifying any user-edited angles.
export function floorFit(rig,model){
  const groups=new Map();
  for(const mesh of model.children){
    const {userData,attributes}=mesh.geometry;
    if(userData.part!=='core'&&userData.part!=='leg')continue;
    const {position:p,joints04:j,blend04:w}=attributes;
    for(let i=0;i<p.count;i+=5){
      if(p.getY(i)>985)continue;
      const a=w.getX(i),b=w.getY(i);
      if(Math.max(1-a-b,a,b)<.9999)continue;
      const bone=rig.joints[a>.99?j.getY(i):b>.99?j.getZ(i):j.getX(i)];
      if(!groups.has(bone))groups.set(bone,[]);
      groups.get(bone).push(p.getX(i)-bone.rest.x,p.getY(i)-bone.rest.y,p.getZ(i)-bone.rest.z);
    }
  }
  const up=new T.Vector3(),q=new T.Quaternion();
  return ()=>{
    let min=Infinity;
    for(const [bone,points] of groups){
      up.set(0,1,0).applyQuaternion(q.copy(rig.rotations[bone.index]).invert());
      const y=bone.world.y*1000;
      for(let i=0;i<points.length;i+=3){
        min=Math.min(min,y+up.x*points[i]+up.y*points[i+1]+up.z*points[i+2]);
      }
    }
    if(Math.abs(min)>.01){
      rig.byName.pelvis.bone.position.y-=min*.001;
      rig.update();
    }
  };
}
