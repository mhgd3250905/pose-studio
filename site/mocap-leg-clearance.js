// Next 04. Approximate the tapered legs with overlapping spheres along the
// proxy axes. Radii in metres follow felt04/mannequin-field.js and foot-field.js.
// Only a swing leg can turn. Rotation about world Y keeps every height,
// planted foot positions and orientations, and the knee angles unchanged.
import {Vector3, Quaternion, Euler} from './vendor/three.module.min.js';
import {measureJoint} from './rom.js';

const rad = Math.PI/180;
const up = new Vector3(0,1,0);
const pos = b => b.getWorldPosition(new Vector3());

function leg(bones, side, shoes) {
  const hip = pos(bones[side+'Thigh']), knee = pos(bones[side+'Shin']);
  const ankle = pos(bones[side+'Foot']), toe = pos(bones[side+'Toe']);
  const points = [];
  function span(a,b,radii) {
    radii.forEach((r,i) => {
      const p = a.clone().lerp(b,i/(radii.length-1));
      points.push({x:p.x,y:p.y,z:p.z,r:r/1000});
    });
  }
  // Omit the socket, where the thigh and pelvis blend by construction.
  span(hip.clone().lerp(knee,.31), knee,[79,76,72,68,63,58,55,53,53]);
  span(knee,ankle,[53,52,54,58,62,62,58,54,50,46,43,39,37,36]);
  const q = bones[side+'Foot'].getWorldQuaternion(new Quaternion());
  const heel = new Vector3(0,-.037,-.029).applyQuaternion(q).add(ankle);
  const tip = toe.clone().lerp(ankle,-.36);
  const padding = shoes ? 9 : 0;
  span(heel,tip,[41,44,45,45,48,51,46,36].map(r=>r+padding));
  return {hip,points};
}

// Positive means the two proxy volumes intersect. Ignore the upper thighs
// rubbing together. Only cross-leg contacts involving the shin or foot count.
function overlap(a,b) {
  let worst = 0;
  for(let i=0;i<a.length;i++) for(let j=i<8 ? 8 : 0;j<b.length;j++) {
    const p=a[i], q=b[j], r=p.r+q.r, y=p.y-q.y;
    if(Math.abs(y)>=r) continue;
    const distance2=(p.x-q.x)**2+y*y+(p.z-q.z)**2;
    if(distance2<r*r) worst=Math.max(worst,r-Math.sqrt(distance2));
  }
  return worst;
}

function turned({points,hip},angle) {
  const c=Math.cos(angle), s=Math.sin(angle);
  return points.map(({x,y,z,r})=>({
    x:hip.x+c*(x-hip.x)+s*(z-hip.z), y,
    z:hip.z-s*(x-hip.x)+c*(z-hip.z), r,
  }));
}

export function legSample(bones, shoes=false) {
  const left=leg(bones,'left',shoes), right=leg(bones,'right',shoes);
  const depth=overlap(left.points,right.points);
  return {left,right,depth,axis:up.clone().applyQuaternion(
    bones.pelvis.getWorldQuaternion(new Quaternion()).invert())};
}

// Pick a continuous correction across a crossing. Resolving the nearest
// direction independently per frame can send the shin through the knee again.
export function separateLegs(samples, keyframes, table, fps) {
  const margin=Math.max(2,Math.round(fps*.16));
  const active=new Set();
  for(const [i,f] of samples.entries()) {
    if(f.depth>.012) for(let j=i-margin;j<=i+margin;j++) active.add(j);
  }
  let prev=[{turn:0,cost:0,side:null}];
  for(const [i,f] of samples.entries()) {
    const kf=keyframes[i];
    const row=[];
    const side=f.free, id=side+'Thigh';
    const limit=side && active.has(i) ? 23 : 0;
    const pose={};
    if(limit) for(const key of [id,side+'Shin']) {
      pose[key]=new Quaternion().setFromEuler(new Euler(...kf.pose[key].map(x=>x*rad)));
    }
    const orig=pose[id];
    for(let k=-limit;k<=limit;k++) {
      const turn=k*2, angle=turn*rad;
      let depth=f.depth, rotation;
      if(k) {
        rotation=new Quaternion().setFromAxisAngle(f.axis,angle).multiply(orig);
        pose[id]=rotation;
        if(measureJoint(id,pose,table).worst>.01) continue;
        const a=turned(f[side],angle), b=(side==='left'?f.right:f.left).points;
        depth=overlap(a,b);
      }
      const cost=(turn/16)**2+(depth/.002)**2;
      let best=Infinity, from;
      for(const last of prev) {
        const delta=last.side===side ? (turn-last.turn)**2 : turn**2+last.turn**2;
        const c=last.cost+cost+delta*(fps/30)**2/18;
        if(c<best) {best=c;from=last;}
      }
      row.push({side,turn,depth,rotation,cost:best,from});
    }
    prev=row;
  }
  const result={adjustedFrames:0,remainingFrames:[],peakBeforeMm:0,peakAfterMm:0};
  let best=prev.reduce((a,b)=>a.cost<=b.cost?a:b);
  for(let i=samples.length-1;i>=0;--i,best=best.from) {
    const f=samples[i];
    if(best.turn) {
      const degrees=q=>new Euler().setFromQuaternion(q).toArray().slice(0,3).map(x=>+(x/rad).toFixed(3));
      keyframes[i].pose[best.side+'Thigh']=degrees(best.rotation);
      result.adjustedFrames++;
    }
    if(best.depth>.012) result.remainingFrames.push(i);
    result.peakBeforeMm=Math.max(result.peakBeforeMm,Math.round(f.depth*1000));
    result.peakAfterMm=Math.max(result.peakAfterMm,Math.round(best.depth*1000));
  }
  result.remainingFrames.reverse();
  return result;
}
