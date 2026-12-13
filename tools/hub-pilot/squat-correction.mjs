// node tools/hub-pilot/squat-correction.mjs [catalog directory] [output file]
// Reconstruct the reviewed Studio animation. Never execute Hub reference code.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {Euler,Quaternion,Vector3} from '../../site/vendor/three.module.min.js';
import {verifyFile} from './catalog.mjs';

const rad=Math.PI/180;
const round=x=>+x.toFixed(6)+0; // Normalize negative zero for JSON.
const rotation=degrees=>new Quaternion().setFromEuler(new Euler(...degrees.map(x=>x*rad),'XYZ'));
function angles(q) {
  const {x,y,z}=new Euler().setFromQuaternion(q,'XYZ');
  return [x,y,z].map(a=>round(a/rad));
}
const sides=['left','right'];
export function sourceSquat(dir='out/hub-cloud/full') {
  const {entries}=JSON.parse(fs.readFileSync(path.join(dir,'catalog.json')));
  const original=entries.find(x=>x.id==='h-squat' &&
    x.files.animate?.sha256==='a2ff957ff46339a82eca2c325490749de908955c39b696401a18366c6df9102b');
  if (!original) throw Error('Reviewed squat timeline not found');
  return JSON.parse(verifyFile(dir,original.files.animate).bytes);
}

// Next 03 stores the leg joints in world space and the toe as a child
// of the foot. Use the same reparenting offsets as the editor.
function restLegs() {
  const glb=fs.readFileSync(new URL('../../site/model/wardrobe/body-next3.glb',import.meta.url));
  const {nodes}=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
  const pos=id=>new Vector3(...nodes.find(n=>n.name===id).translation);
  return sides.map(side=>({
    side,hip:pos(side+'Thigh').sub(pos('pelvis')),
    upper:pos(side+'Shin').sub(pos(side+'Thigh')),
    lower:pos(side+'Foot').sub(pos(side+'Shin')), toe:pos(side+'Toe'),
  }));
}

function sample(a,b,u) {
  const q={};
  for (const id of Object.keys(a.pose)) q[id]=rotation(a.pose[id]).slerp(rotation(b.pose[id]),u);
  return {q,offset:new Vector3(...a.pelvisOffset).lerp(new Vector3(...b.pelvisOffset),u)};
}
function foot({q,offset},{side,hip,upper,lower,toe}) {
  const origin=hip.clone().applyQuaternion(q.pelvis).add(offset);
  const thigh=q.pelvis.clone().multiply(q[side+'Thigh']);
  const shin=thigh.clone().multiply(q[side+'Shin']);
  const direction=shin.clone().multiply(q[side+'Foot']);
  const vector=upper.clone().applyQuaternion(thigh).add(lower.clone().applyQuaternion(shin));
  const ankle=origin.clone().add(vector);
  const tip=toe.clone().applyQuaternion(direction).add(ankle);
  return {origin,thigh,vector,ankle,direction,tip};
}
const horizontal=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

export function correctSquat(seq) {
  const legs=restLegs();
  const first=seq.keyframes[0];
  for (const leg of legs) leg.anchor=foot(sample(first,first,0),leg);
  // Preserve the pelvis path and upper body. Solve knee flexion for the new
  // distance, then rotate the leg by the shortest arc to the fixed ankle.
  // Restore foot heading in world space. Grounding supplies the final height.
  function planted(a,b,t) {
    const f=(t-a.t)/(b.t-a.t);
    const u=b.ease==='in'?f*f:b.ease==='out'?1-(1-f)**2:f;
    const state=sample(a,b,u);
    const {q,offset}=state;
    for (const leg of legs) {
      const {origin,thigh,vector}=foot(state,leg);
      const {side,anchor,upper:a,lower:b}=leg;
      const target=anchor.ankle.clone().sub(origin);
      target.y=vector.y;
      // |a + Rx(knee)b|^2 includes the rest offsets along all three axes.
      const c=a.y*b.y+a.z*b.z, s=a.z*b.y-a.y*b.z;
      const cosine=(target.lengthSq()-a.lengthSq()-b.lengthSq()-2*a.x*b.x)/(2*Math.hypot(c,s));
      const knee=Math.max(0,Math.atan2(s,c)+Math.acos(Math.max(-1,Math.min(1,cosine))));
      q[side+'Shin'].setFromEuler(new Euler(knee,0,0));
      vector.copy(b).applyQuaternion(q[side+'Shin']).add(a).applyQuaternion(thigh);
      const h2=vector.lengthSq()-target.x**2-target.z**2;
      if (h2<=0) throw Error('Unreachable ankle at '+t);
      target.y=-Math.sqrt(h2);
      const swing=new Quaternion().setFromUnitVectors(vector.normalize(),target.normalize());
      thigh.premultiply(swing);
      q[side+'Thigh']=q.pelvis.clone().invert().multiply(thigh);
      q[side+'Foot']=thigh.multiply(q[side+'Shin']).invert().multiply(anchor.direction);
    }
    return {t:round(t),label:t===b.t?b.label:'屈膝',ground:true,ease:'linear',
      pelvisOffset:offset.toArray().map(round),pose:Object.fromEntries(Object.entries(q).map(([id,r])=>[id,angles(r)]))};
  }

  // Keep the timeline editable. Split only where slerp would let the foot
  // drift, or linear timing would visibly change the original arm swing.
  const keys=[];
  for (let i=1;i<seq.keyframes.length;i++) {
    const a=seq.keyframes[i-1],b=seq.keyframes[i];
    const start=planted(a,b,a.t);
    if (i===1) keys.push({...start,label:a.label});
    function insert(left,right) {
      const t=(left.t+right.t)/2;
      const middle=planted(a,b,t);
      const approx=sample(left,right,.5);
      const slip=legs.some(leg=>{
        const {ankle,tip}=foot(approx,leg);
        return Math.max(horizontal(ankle,leg.anchor.ankle),horizontal(tip,leg.anchor.tip))>.0008;
      });
      const retimed=approx.q.leftUpperArm.angleTo(rotation(middle.pose.leftUpperArm))>.3*rad;
      if ((slip||retimed) && right.t-left.t>1/seq.fps) {
        insert(left,middle);
        insert(middle,right);
      } else keys.push(right);
    }
    insert(start,planted(a,b,b.t));
  }
  return {...seq,keyframes:keys};
}

if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const seq=correctSquat(sourceSquat(process.argv[2]));
  const output=process.argv[3]||'out/hub-cloud/corrected/h-squat.json';
  fs.mkdirSync(path.dirname(output),{recursive:true});
  fs.writeFileSync(output,JSON.stringify(seq)+'\n',{flag:'wx'});
  console.log({output,keys:seq.keyframes.length});
}
