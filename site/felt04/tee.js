import * as T from 'three';
import {fabric} from './fabric.js';

// Two panels sewn together along the flanks and shoulder slopes. Each armhole
// is the actual first loop of a sleeve. The neck opening rolls into a ribbed trim.
// Pattern dimensions in mm, measured up from the pelvis.
const V=T.Vector3, Q=T.Quaternion;
const {sin,cos,PI,abs}=Math;
const half=32, collar=15, rows=24;
const segments=2*rows;
const joints=['pelvis','spineLower','spineUpper','torso'];
const heights=[0,114,261,407];

export function createTee(bones,JIDX) {
  const vertices=[],tri=[],picks=[],frame=[],sleeves=[];
  function add(x,y,z,id) {
    const i=vertices.length/3;
    vertices.push(x*.001,y*.001,z*.001);
    const k=y<114?0:y<261?1:2;
    const t=T.MathUtils.clamp((y-heights[k])/(heights[k+1]-heights[k]),0,1);
    picks.push(JIDX[id??joints[t<.5?k:k+1]]);
    if(!id)frame.push([i,k,t]);
    return i;
  }
  function strip(a,b,reverse,closed=false) {
    const n=a.length;
    for(let i=0;i<n-(closed?0:1);i++){
      const j=(i+1)%n;
      if(reverse)tri.push(a[i],b[j],a[j],a[i],b[i],b[j]);
      else tri.push(a[i],a[j],b[j],a[i],b[j],b[i]);
    }
  }

  const panels=[];
  for(const face of [1,-1]) {
    const grid=[];
    // Soft asymmetric folds near the hem fade into the upper chest.
    function row(point) {
      const r=[];
      for(let j=-half;j<=half;j++) {
        const a=j*PI/(2*half);
        const [x,y,z]=point(a,j);
        const front=panels[0];
        const edge=abs(j)===half && grid.length<=split;
        const shoulder=abs(j)>=collar && grid.length===split+rows;
        r.push(face===-1 && (edge||shoulder)?front[grid.length][j+half]:add(x,y,face*z));
      }
      if(grid.length)strip(grid.at(-1),r,face===-1);
      grid.push(r);
    }
    const profile=[[-18,147,98],[-20,169,115],[-18,177,122],[-12,181,126],[-4,181,126],[0,179,124],
      [3,180,125],[14,183,127],[28,183,129],[39,180,127],[48,177,126],[57,178,126],[71,183,129],
      [86,186,132],[100,187,132],[115,184,131],[137,181,129],[157,181,129],[186,183,130],[217,186,132],[244,187,134],[268,186,134]];
    const split=profile.length-1;
    for(const [h,w,d] of profile) row(a=>{
      const fall=1-h/268, ripple=fall*(sin(3*a+h*.026)+.65*sin(7*a-h*.015));
      const drape=fall*(7*sin(a*2.6)+6*cos(4*a+h*.023)+sin(a)*9);
      return [(w+2.3*ripple+fall*7)*sin(a),h+drape-34*fall,(d+3*ripple+(face===1?4:0)+fall*9)*cos(a)];
    });
    for(let r=1;r<=rows;r++)row((a,j)=>{
      const t=r/rows, u=abs(j), f=u/half;
      const angle=Math.min(1,u/collar)*PI/2;
      const slope=Math.max(0,(u-collar)/(half-collar));
      const tx=Math.sign(j)*(81*sin(angle)+91*slope);
      const ty=480-21*slope-7*slope*slope-(face===1?49:14)*cos(angle);
      const tz=78*cos(angle);
      const fade=t*t;
      const x=186*sin(a)*(1-fade)+tx*fade-6*sin(PI*t)*sin(a);
      const y=268+(ty-268)*t+(1-f**3)*19*sin(PI*t);
      const depth=(134+(face===1?4:0))*cos(a);
      const z=Math.sqrt((1-fade)*depth*depth+fade*tz*tz+Math.pow(94*sin(PI*t)*f**2,2));
      return [x,y,z];
    });
    panels.push(grid);
  }
  const [front,back]=panels;
  const neck=front.at(-1).slice(half-collar,half+collar+1)
    .concat(back.at(-1).slice(half-collar+1,half+collar).reverse());
  let last=neck;
  for(const [scale,lift] of [[1.025,3],[1.027,6],[1.01,9],[.94,12],[.86,12],[.80,9],[.76,3],[.73,-10],[.5,-15]]) {
    const ring=neck.map(i=>{
      const [x,y,z]=vertices.slice(3*i,3*i+3);
      return add(x*1000*scale,y*1000+lift+(1-scale)*(480-y*1000)*.65,z*1000*scale);
    });
    strip(last,ring,false,true);
    last=ring;
  }

  // Transport a circular sleeve from the sewn armhole to the moving arm.
  // Only the direction of the upper arm is needed; a twist cannot wind the cloth.
  for(const side of [1,-1]) {
    const name=side===1?'left':'right', joint=name+'UpperArm';
    const end=side===1?2*half:0;
    const hole=front.slice(-rows-1).map(r=>r[end]).concat(back.slice(-rows,-1).reverse().map(r=>r[end]));
    const loops=[];
    last=hole;
    function loop(t,along=0,dr=0){
      const ring=hole.map(()=>add(0,0,0,joint));
      strip(last,ring,side===1,true);
      loops.push({t,along,dr,ring});
      last=ring;
    }
    for(let i=1;i<=20;i++)loop(i/20);
    for(const [a,r] of [[3,-1],[6,0],[13,1],[17,0],[20,-3],[21,-7],[18,-11],[6,-14],[-9,-20],[-23,-44]])loop(1,a,r);
    sleeves.push({side,hole,loops,arm:bones[joint],elbow:bones[name+'Forearm']});
  }
  const g=new T.BufferGeometry(),p=new T.Float32BufferAttribute(vertices,3);
  g.setIndex(tri);g.setAttribute('position',p);g.setAttribute('pickJ',new T.Float32BufferAttribute(picks,1));
  const mesh=new T.Mesh(g,fabric(0xf7e4ca,1.12,true));
  mesh.name='Felt04.Tee';
  mesh.frustumCulled=false;
  mesh.castShadow=mesh.receiveShadow=true;
  const anchors=joints.map(id=>({b:bones[id],c:new V(),q:new Q()}));
  const a=new V(),b=new V(),c=new V(),d=new V(),v=new V(),axis=new V(),out=new V(),z=new V(),start=new V(),rot=new Q();
  const normal=new V(0,0,1);
  function update(reference=false){
    for(const {b:bone,c,q} of anchors){
      c.setFromMatrixPosition(bone.matrixWorld);
      q.setFromRotationMatrix(bone.matrixWorld);
    }
    for(const [i,k,t] of frame){
      const low=anchors[k],high=anchors[k+1];
      v.fromArray(vertices,3*i);
      a.copy(v);a.y-=heights[k]*.001;
      b.copy(v);b.y-=heights[k+1]*.001;
      a.applyQuaternion(low.q).add(low.c).lerp(b.applyQuaternion(high.q).add(high.c),t);
      p.setXYZ(i,a.x,a.y,a.z);
    }
    const torso=anchors[3];
    for(const {hole,loops,side,arm,elbow} of sleeves) {
      start.setFromMatrixPosition(arm.matrixWorld);
      rot.copy(torso.q).invert();
      axis.setFromMatrixPosition(elbow.matrixWorld).sub(start).normalize().applyQuaternion(rot);
      if(reference)axis.set(.19*side,-.98,0).normalize();
      // Minimal swing from the outward horizontal axis. This stays continuous
      // from arms at rest through a T stance to a full overhead reach.
      rot.setFromUnitVectors(out.set(side,0,0),axis);
      out.set(0,1,0).applyQuaternion(rot).applyQuaternion(torso.q);
      z.copy(normal).applyQuaternion(rot).applyQuaternion(torso.q);
      axis.applyQuaternion(torso.q);
      for(let j=0;j<segments;j++){
        const u=j*PI/rows, h=-cos(u), depth=sin(u);
        a.fromBufferAttribute(p,hole[j]);
        const length=.142+.009*h+.004*sin(3*u);
        const radius=.078+.0025*sin(4*u)+.001*cos(7*u);
        d.copy(start).addScaledVector(axis,length).addScaledVector(out,h*radius).addScaledVector(z,depth*radius);
        b.set(side*(.048+.014*h),-.015+.003*h,depth*.005).applyQuaternion(torso.q).add(a);
        c.copy(d).addScaledVector(axis,-.055).addScaledVector(out,.003*h).addScaledVector(z,.006*depth);
        for(const {t,ring,along,dr} of loops) {
          const m=1-t;
          const fold=.003*sin(PI*t)*sin(5*u+3*t);
          v.copy(a).multiplyScalar(m*m*m).addScaledVector(b,3*m*m*t).addScaledVector(c,3*m*t*t)
            .addScaledVector(d,t*t*t).addScaledVector(axis,.001*along)
            .addScaledVector(out,h*(dr*.001+fold)).addScaledVector(z,depth*(dr*.001+fold));
          p.setXYZ(ring[j],v.x,v.y,v.z);
        }
      }
    }
    p.needsUpdate=true;
    g.computeVertexNormals();
    g.boundingSphere=null;
  }
  update(true);
  g.setAttribute('restP',p.clone());
  g.setAttribute('restN',g.attributes.normal.clone());
  return {mesh,update};
}
