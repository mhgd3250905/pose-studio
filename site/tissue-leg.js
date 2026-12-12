// Next 02. Quasi-static contact in a frame attached to each knee.
// Units in this file are mm except for mesh attributes and bone matrices.
// The inner thigh and calf are unilateral constraints; restore displaced
// volume in the lateral direction without ever rotating the real joints.
import { Matrix4, Vector3 } from 'three';

const stride = 80, rows = 125; // Blender section loops 815..195 at 5 mm
const clamp = (x,a,b) => Math.min(b, Math.max(a,x));
function ramp(x,lo,hi) {
  const t = clamp((x-lo)/(hi-lo),0,1);
  return t*t*(3-2*t);
}
const empty = () => ({ contacts:0, maxCompressionMm:0, spreadMm:0, volumeLossMl:0, restoredMl:0 });
const array = n => new Float64Array(n);

// Signed volume of a capped strip of loops by integrating x dy dz. Using
// the same faces for the trial and projected surfaces makes the derivative
// exact for a lateral displacement field, even for a strongly bent limb.
function volume(x,y,z) {
  let sum = 0;
  for (let i=0; i<x.length-stride; i++) {
    const j = (i+1)%stride ? i+1 : i+1-stride, k=i+stride, l=j+stride;
    sum += (x[i]+x[j]+x[k])*((y[j]-y[i])*(z[k]-z[i])-(z[j]-z[i])*(y[k]-y[i]))
         + (x[k]+x[j]+x[l])*((y[j]-y[k])*(z[l]-z[k])-(z[j]-z[k])*(y[l]-y[k]));
  }
  for (const base of [0,x.length-stride]) {
    const sign = base ? 1 : -1;
    for (let i=base+1;i<base+stride-1;i++) {
      const j=i+1;
      sum += sign*(x[base]+x[i]+x[j])*((y[i]-y[base])*(z[j]-z[base])-(z[i]-z[base])*(y[j]-y[base]));
    }
  }
  return sum/6000; // ml
}

function surface(mesh, ids, rest) {
  const {position,skinIndex,skinWeight} = mesh.geometry.attributes;
  const n=ids.length, base=array(3*n), h=array(n), offset=array(n);
  const joint=new Uint16Array(4*n), weight=array(4*n), r=new Vector3();
  for(let i=0;i<n;i++) {
    const id=ids[i];
    r.fromBufferAttribute(position,id).toArray(base,3*i);
    r.applyMatrix4(rest);
    h[i]=1000*r.y-506;
    offset[i]=1000*r.x-Math.sign(r.x)*82;
    for(let k=0;k<4;k++) {
      joint[i*4+k]=skinIndex.getComponent(id,k);
      weight[i*4+k]=skinWeight.getComponent(id,k);
    }
  }
  return { mesh, position, ids, h, offset, base, joint, weight, dirty:false,
    x: array(n), y:array(n), z:array(n), gap:array(n), flow:array(n), inverse:array(6*n),
    matrices:mesh.skeleton.bones.map(()=>new Matrix4()) };
}

function reset(s) {
  if (!s.dirty) return;
  const {position,ids,base}=s;
  for(let i=0;i<ids.length;i++) position.setXYZ(ids[i],base[3*i],base[3*i+1],base[3*i+2]);
  position.needsUpdate=true;
  s.dirty=false;
}

// Compute the actual skinned position including active shape keys, and the
// first two columns of its inverse differential. Only touched vertices are
// written back. Morph targets stay relative, as on the original mesh.
function sample(s,frame) {
  const {mesh,ids,base,joint,weight,matrices,inverse,x,y,z}=s;
  const {skeleton,geometry,morphTargetInfluences:values}=mesh;
  for(let k=0;k<matrices.length;k++) {
    matrices[k].multiplyMatrices(frame,skeleton.bones[k].matrixWorld)
      .multiply(skeleton.boneInverses[k]).multiply(mesh.bindMatrix);
  }
  const morph=[];
  if(values) for(let k=0;k<values.length;k++) {
    if (values[k]) morph.push([values[k],geometry.morphAttributes.position[k]]);
  }
  for(let i=0;i<ids.length;i++) {
    let a=0,b=0,c=0,d=0,e=0,f=0,g=0,h=0,j=0,tx=0,ty=0,tz=0;
    for(let k=i*4;k<i*4+4;k++) {
      const w=weight[k];
      if (!w) continue;
      const m=matrices[joint[k]].elements;
      a+=w*m[0]; b+=w*m[4]; c+=w*m[8]; tx+=w*m[12];
      d+=w*m[1]; e+=w*m[5]; f+=w*m[9]; ty+=w*m[13];
      g+=w*m[2]; h+=w*m[6]; j+=w*m[10]; tz+=w*m[14];
    }
    const id=ids[i];
    let u=base[i*3],v=base[i*3+1],w=base[i*3+2];
    for(let k=0;k<morph.length;k++) {
      const pair=morph[k], scale=pair[0], attr=pair[1];
      u+=scale*attr.getX(id); v+=scale*attr.getY(id); w+=scale*attr.getZ(id);
    }
    x[i]=1000*(a*u+b*v+c*w+tx);
    y[i]=1000*(d*u+e*v+f*w+ty);
    z[i]=1000*(g*u+h*v+j*w+tz);
    const det=a*(e*j-h*f)+b*(f*g-d*j)+c*(d*h-g*e);
    const t = Math.abs(det) > .019 ? .001/det : 0;
    const k=i*6;
    inverse[k]=(e*j-h*f)*t; inverse[k+1]=(f*g-d*j)*t; inverse[k+2]=(d*h-g*e)*t;
    inverse[k+3]=(c*h-b*j)*t; inverse[k+4]=(a*j-c*g)*t; inverse[k+5]=(b*g-a*h)*t;
  }
}

function apply(s,scale) {
  const {ids,base,position,inverse,flow,gap}=s;
  for(let i=0;i<ids.length;i++) {
    const k=i*6,j=i*3,dx=scale*flow[i],dy=gap[i];
    position.setXYZ(ids[i],base[j]+dx*inverse[k]+dy*inverse[k+3],
      base[j+1]+dx*inverse[k+1]+dy*inverse[k+4],base[j+2]+dx*inverse[k+2]+dy*inverse[k+5]);
  }
  position.needsUpdate=true;
  s.dirty=true;
}

// Pressure follows the inside of the two masses. Use a shared, slightly
// curved separating surface, rather than moving the hinge or pulling a leg
// toward a preset pose. The central crease is allowed to roll as it closes.
function project(s,bend,cloth,report) {
  const {x,y,z,h,offset,gap,flow}=s;
  let most=0,count=0;
  for(let i=0;i<h.length;i++) {
    const side=h[i]<0?-1:1, dist=Math.abs(h[i]);
    const mobility=(1-ramp(dist,267,306))*ramp(dist,1,6)*bend;
    const boundary=4.5*bend*Math.exp(-x[i]*x[i]/324);
    const thickness=cloth ? 1.45 : .36;
    const depth=thickness-side*(y[i]-boundary);
    // C1 transition through contact; zero response outside the contact band.
    const cushion=cloth?5:1.6;
    const force=depth<=-cushion ? 0 : depth>=cushion ? depth :
      (depth+cushion)*(depth+cushion)/(4*cushion);
    const displacement=mobility*force;
    gap[i]=side*displacement;
    if(displacement>.01) count++;
    most=Math.max(most,displacement);
    // Distribution over the flanks, pinned at the two ends of this segment.
    flow[i]=Math.tanh(offset[i]/43)*ramp(dist,10,105)*(1-ramp(dist,222,303));
  }
  if(!cloth) {
    report.contacts=count;
    report.maxCompressionMm=most;
  }
}

function solve(s,frame,bend) {
  const report=empty();
  if(!bend) {reset(s);return report;}
  sample(s,frame);
  project(s,bend,false,report);
  if(!report.contacts) {reset(s);return report;}
  const {x,y,z,flow,gap}=s;
  const before=volume(x,y,z);
  for(let i=0;i<x.length;i++) y[i]+=gap[i];
  const compressed=volume(x,y,z);
  const gradient=volume(flow,y,z);
  const spread=Math.abs(gradient)>.01 ? clamp((before-compressed)/gradient,0,8) : 0;
  // Re-project against the common surface after lateral flow.
  for(let i=0;i<x.length;i++) {
    const d=x[i]+spread*flow[i], side=s.h[i]<0?-1:1;
    const residual=.36-side*(y[i]-4.5*bend*Math.exp(-d*d/324));
    const extra=side*Math.max(0,residual)*bend*ramp(Math.abs(s.h[i]),1,6)*(1-ramp(Math.abs(s.h[i]),267,306));
    gap[i]+=extra;
    y[i]+=extra;
    x[i]=d;
  }
  report.volumeLossMl=Math.abs(before)-Math.abs(compressed);
  report.restoredMl=Math.abs(volume(x,y,z))-Math.abs(compressed);
  report.spreadMm=spread;
  apply(s,spread);
  return report;
}

function bindSide(mesh,rest,sign,segment) {
  const p=new Vector3(), attr=mesh.geometry.attributes.position;
  // Locate a full transverse ring rather than depending on the number of
  // shoulder or trunk vertices in this export.
  let start=-1;
  const [first,end]=segment ?? [0,attr.count];
  for(let i=first;i<end;i++) {
    p.fromBufferAttribute(attr,i).applyMatrix4(rest);
    if(p.x*sign>0 && Math.abs(p.y-.700)<.00001) {start=i-23*stride;break;}
  }
  if(start<0) throw new Error('Next 02 requires a continuous section mesh');
  const s=surface(mesh,Uint32Array.from({length:rows*stride},(_,i)=>start+i),rest);
  if(Math.abs(s.h[62*stride]+1)>.01 || Math.abs(s.h.at(-1)+311)>.01)
    throw new Error('Next 02 leg ring order changed');
  return s;
}

function bindPants(mesh,pelvis) {
  const {skeleton,geometry}=mesh;
  const rest=pelvis.clone().multiply(skeleton.boneInverses[skeleton.bones.findIndex(b=>b.name==='pelvis')]).multiply(mesh.bindMatrix);
  const p=new Vector3(), groups=[[],[]];
  for(let i=0;i<geometry.attributes.position.count;i++) {
    p.fromBufferAttribute(geometry.attributes.position,i).applyMatrix4(rest);
    if(Math.abs(p.y-.506)<.307) groups[Number(p.x<0)].push(i);
  }
  return groups.map(ids=>surface(mesh,Uint32Array.from(ids),rest));
}

export function createLegTissue({bones,skinned,segments}) {
  const body=skinned.filter(m=>!m.userData.wardrobe && !m.userData.__outline)[1];
  const pelvis=bones.pelvis.matrixWorld.clone();
  const rest=pelvis.clone().multiply(body.skeleton.boneInverses[body.skeleton.bones.indexOf(bones.pelvis)]).multiply(body.bindMatrix);
  const legs=['left','right'].map((side,i)=>{
    const thigh=bones[side+'Thigh'], shin=bones[side+'Shin'], foot=bones[side+'Foot'];
    const watch=[thigh,shin,foot];
    return {side,thigh,shin,watch,last:watch.map(b=>b.quaternion.clone()),ready:false,skin:bindSide(body,rest,i?-1:1,segments?.[side])};
  });
  const pants=new Map(), report={left:empty(),right:empty()};
  const up=new Vector3(), down=new Vector3(), axis=new Vector3(), n=new Vector3(), back=new Vector3();
  const frame=new Matrix4(),origin=new Vector3();
  let enabled=true;
  function update() {
    if(!enabled) return;
    for(const m of pants.keys()) if(!skinned.includes(m)) pants.delete(m);
    for(const m of skinned) if(m.userData.wardrobe?.slot==='bottom' && !pants.has(m)) {
      pants.set(m,bindPants(m,pelvis));
      for(const leg of legs) leg.ready=false;
    }
    for(let i=0;i<legs.length;i++) {
      const leg=legs[i], {watch,last,shin,thigh,side}=leg;
      if(leg.ready && watch.every((b,k)=>b.quaternion.equals(last[k]))) continue;
      watch.forEach((b,k)=>last[k].copy(b.quaternion));
      leg.ready=true;
      const q=shin.quaternion;
      const bend=ramp(2*(q.x*q.x+q.z*q.z),1.05,1.48);
      if(bend) {
        bones.pelvis.updateWorldMatrix(true,true);
        up.set(0,1,0).transformDirection(thigh.matrixWorld);
        down.set(0,1,0).transformDirection(shin.matrixWorld);
        axis.crossVectors(up,down).normalize();
        n.addVectors(up,down).normalize();
        back.crossVectors(axis,n).normalize();
        frame.makeBasis(axis,n,back).setPosition(origin.setFromMatrixPosition(shin.matrixWorld)).invert();
      }
      const result=report[side]=solve(leg.skin,frame,bend);
      for(const list of pants.values()) {
        const s=list[i];
        if(!bend) {reset(s);continue;}
        sample(s,frame);
        project(s,bend,true,result);
        apply(s,result.spreadMm*.85);
      }
    }
  }
  function setEnabled(on) {
    enabled=!!on;
    for(const leg of legs) {
      leg.ready=false;
      reset(leg.skin);
      report[leg.side]=empty();
    }
    for(const list of pants.values()) for(const s of list) reset(s);
    if(enabled && !segments) update();
  }
  // The segmented body changes the thigh's rest sections before calf
  // contact. Discard the previous knee correction before reading them.
  function prepareShaft(shape) {
    for(const leg of legs) reset(leg.skin);
    shape();
    for(const leg of legs) {
      const {base,position,ids}=leg.skin;
      for(let i=0;i<ids.length;i++) {
        const id=ids[i];
        base[3*i]=position.getX(id);
        base[3*i+1]=position.getY(id);
        base[3*i+2]=position.getZ(id);
      }
      leg.ready=false;
    }
  }
  return { update, setEnabled, report, prepareShaft };
}
