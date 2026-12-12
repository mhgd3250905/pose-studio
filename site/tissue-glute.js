// Next 03. Preserve the outer gluteal arc under flexion and abduction.
// Solve once in the moving pelvis frame, after hip/waist/abdomen contact.
// Only the free posterior and lateral skin moves. No bone edits or history.
import { Vector3, Quaternion, Matrix3, Matrix4 } from 'three';

const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const vec=()=>new Vector3();
const stats=()=>({restMl:[], beforeMl:[], afterMl:[], maxMm:0});

// Close each end of the hip shell with a fan to the current cut centroid.
// Integrate signed tetrahedra on each side of the moving sagittal plane.
// The plane passes through the origin, so its own cap contributes zero.
function volumeMeter(faces) {
  const edges=new Map(),adj=new Map(),a=vec();
  function link(i,j) {
    if(!adj.has(i)) adj.set(i,[]);
    adj.get(i).push(j);
  }
  for(const tri of faces) for(let k=0;k<3;k++){
    const i=tri[k],j=tri[(k+1)%3],key=i.id<j.id?i.id+':'+j.id:j.id+':'+i.id;
    if(!edges.delete(key))edges.set(key,[i,j]);
  }
  for(const [i,j] of edges.values()) {link(i,j);link(j,i);}
  const caps=[];
  for(const seed of adj.keys()) {
    const points=new Set([seed]),p=vec();
    for(const i of points) {
      for(const j of adj.get(i))points.add(j);
      adj.delete(i);
    }
    for(const [i,j] of edges.values())if(points.has(i))faces.push([j,i,{p}]);
    caps.push({points,p});
  }
  return ()=>{
    for(const {points,p} of caps) {
      p.set(0,0,0);
      for(const n of points)p.add(n.p);
      p.multiplyScalar(1/points.size);
    }
    let total=0,left=0;
    for(const tri of faces){
      const u=tri[0].p,v=tri[1].p,w=tri[2].p;
      const vol=u.dot(a.crossVectors(v,w));
      total+=vol;
      const count=+(u.x>0)+ +(v.x>0)+ +(w.x>0);
      if(count===3)left+=vol;
      else if(count) {
        const one=count===1,k=(u.x>0)===one?0:(v.x>0)===one?1:2;
        const x=tri[k].p.x;
        const part=x*x/((x-tri[(k+1)%3].p.x)*(x-tri[(k+2)%3].p.x));
        left+=vol*(one?part:1-part);
      }
    }
    return [left*1e6/6,(total-left)*1e6/6];
  };
}

export function createGluteTissue({bones,skinned,hipPlane}) {
  const mesh=skinned.filter(m=>!m.userData.wardrobe&&!m.userData.__outline)[1];
  const {geometry:g,skeleton:sk}=mesh,pos=g.attributes.position;
  const bind=new Matrix4().multiplyMatrices(bones.pelvis.matrixWorld,sk.boneInverses[sk.bones.indexOf(bones.pelvis)])
    .multiply(mesh.bindMatrix);
  const centre=bones.pelvis.getWorldPosition(vec()),q=new Quaternion(),invQ=q.clone();
  const sides=[bones.leftThigh,bones.rightThigh], nodes=[],lookup=[],faces=[],moved=[];
  const tmp=vec(),a=vec(),b=vec(),c=vec(),origin=vec(),inv=new Matrix3();
  for(let id=0;id<pos.count;id++) {
    const {x,y,z}=tmp.fromBufferAttribute(pos,id).applyMatrix4(bind);
    if(y<.63||y>1.02)continue;
    const buffer=.004+.018*smooth((z+.068)/.05);
    const outer=smooth((Math.abs(x)-buffer)/.065)*smooth((.071-z)/.071);
    // When the thighs approach each other the shared rear saddle must
    // also relax. Keep the midline immobile higher up the sacrum.
    const saddle=.68*(1-smooth((Math.abs(x)-.008)/.042))*smooth((-z-.036)/.030)*
      smooth((y-.76)/.053)*smooth((.91-y)/.05);
    const fair=saddle+smooth((Math.abs(x)-buffer)/.039)*smooth((.071-z)/.057)*
      smooth((y-.717)/.071)*smooth((1.014-y)/.063);
    const pressure=outer*smooth((y-.764)/.093)*smooth((.997-y)/.096);
    const core=y>=.70 && (fair || (y>=.831 && y<=.984) || (Math.abs(x)>=.006 && z<=.08));
    if(!core&&!hipPlane)continue;
    const lateral=hipPlane?smooth((y-.63)/.093)*smooth((1.01-y)/.092):0;
    const n={id,side:+(x<0),core,fair,lateral,pressure:fair?pressure:0,rest:tmp.clone(),p:tmp.clone().sub(centre),
      share:smooth((x+.048)/.096),base:vec(),saved:vec(),dir:vec(),work:vec(),adj:new Map()};
    lookup[id]=n;
    nodes.push(n);
  }
  // Cotangent weights on the rest mesh remove the arbitrary diagonal
  // introduced by tessellating the quad strips.
  const ix=g.index.array;
  // A forward fold pins the medial wall. With an outward lift that wall
  // becomes a stretched, exposed part of the thigh. Use a larger stencil
  // spanning the shared saddle, keeping the old boundary for forward lifts.
  function stencil(expand){
    for(let f=0;f<ix.length;f+=3){
      const tri=[lookup[ix[f]],lookup[ix[f+1]],lookup[ix[f+2]]];
      if(tri.some(n=>!n||(!expand&&!n.core)))continue;
      const h=(tri[0].rest.y+tri[1].rest.y+tri[2].rest.y)/3;
      if(!expand&&h>=.855&&h<.960)faces.push(tri);
      for(let i=0;i<3;i++){
        const u=tri[i],v=tri[(i+1)%3],w=tri[(i+2)%3].rest;
        a.subVectors(u.rest,w);b.subVectors(v.rest,w);
        const cot=a.dot(b)/Math.max(1e-9,c.crossVectors(a,b).length());
        u.adj.set(v,(u.adj.get(v)||0)+cot);
        v.adj.set(u,(v.adj.get(u)||0)+cot);
      }
    }
    for(const n of nodes){
      const links=[];
      let sum=0;
      for(const w of n.adj.values())sum+=Math.max(0,w);
      for(const [other,w] of n.adj)if(w>0)links.push({other,w:w/sum});
      if(expand)n.wide=links;
      else n.links=links;
      n.adj.clear();
    }
  }
  stencil(false);
  if(hipPlane)stencil(true);
  const measure=volumeMeter(faces),rest=measure();
  const rear=nodes.filter(n=>n.fair),surface=nodes.filter(n=>n.fair||n.lateral);
  function relax(patch,passes,expand){
    for(let j=0;j<passes;j++){
      for(const n of patch){
        n.work.setScalar(0);
        for(const {other,w} of expand?n.wide:n.links)n.work.addScaledVector(other.p,w);
      }
      for(const n of patch)n.p.lerp(n.work,n.rate);
    }
  }
  let report=stats();
  function restore(){
    if(!moved.length)return;
    for(const {id,saved} of moved)pos.setXYZ(id,saved.x,saved.y,saved.z);
    pos.needsUpdate=true;
    moved.length=0;
  }
  function update() {
    report=stats();
    const load=sides.map(b=>smooth((1-Math.abs(b.quaternion.w)-.008)/.125));
    if(!load[0]&&!load[1])return;
    bones.pelvis.getWorldPosition(centre);
    bones.pelvis.getWorldQuaternion(q);
    invQ.copy(q).invert();
    for(const n of nodes){
      mesh.getVertexPosition(n.id,n.p).applyMatrix4(mesh.matrixWorld).sub(centre).applyQuaternion(invQ);
      n.base.copy(n.p);
    }
    report.restMl=rest;
    report.beforeMl=measure();
    // Round the acute crease, with fixed neighbours at the inner fold.
    const strength=load.map((v,i)=>v+.36*(1-v)*load[1-i]);
    const smoothing=Math.max(...strength);
    for(const n of rear)n.rate=.82*n.fair*smoothing;
    relax(rear,20,false);
    const out=sides.map(s=>s.outward||0);
    const active=out[0]||out[1]?surface:rear;
    if(active===surface){
      const patch=[];
      for(const n of surface){
        n.rate=.82*n.lateral*(out[0]*n.share+out[1]*(1-n.share));
        if(n.rate)patch.push(n);
      }
      relax(patch,42,true);
    }
    const smoothMl=measure();
    for(const n of active) {
      const {x,y,z}=n.rest;
      // The pressure follows the arc from pelvis into femur, rather than
      // following a single triangle normal which may turn inside out.
      invQ.identity().slerp(sides[n.side].quaternion,smooth((1.01-y)/.265));
      n.dir.set(x*.78,0,1.08*(z-.057))
        .normalize().applyQuaternion(invQ).multiplyScalar(n.pressure*strength[n.side]);
      // Leave room for the opposing bank. Only the free flank may
      // recover volume. Project before measuring the pressure response.
      if(out[n.side]){
        const normal=sides[n.side].inward;
        n.dir.addScaledVector(normal,-out[n.side]*Math.max(0,n.dir.dot(normal)));
      }
      n.work.copy(n.p);
      n.p.addScaledVector(n.dir,.005);
    }
    // Measure the actual volume gained per millimetre on the posed mesh.
    // Bounded compliance keeps a nearly collapsed section from inflating.
    const probe=measure();
    const pressure=rest.map((v,i)=>{
      const area=(probe[i]-smoothMl[i])/.005;
      const deficit=Math.max(0,v-smoothMl[i]);
      return .020*Math.tanh(.94*deficit/(.020*Math.hypot(area,4200)))*smooth(area/3200);
    });
    for(const n of active){
      n.p.copy(n.work).addScaledVector(n.dir,pressure[n.side]);
      const distance=n.p.distanceTo(n.base);
      if(distance<1e-7)continue;
      // For this pose the complete blended position transform is affine.
      // Invert the actual transform including the partial DQS component.
      mesh.applyBoneTransform(n.id,origin.set(0,0,0)).applyMatrix4(mesh.matrixWorld);
      a.set(1,0,0);b.set(0,1,0);c.set(0,0,1);
      for(const axis of [a,b,c])mesh.applyBoneTransform(n.id,axis).applyMatrix4(mesh.matrixWorld).sub(origin);
      inv.set(a.x,b.x,c.x,a.y,b.y,c.y,a.z,b.z,c.z);
      if(Math.abs(inv.determinant())<1e-8){n.p.copy(n.base);continue;}
      n.saved.fromBufferAttribute(pos,n.id);
      tmp.subVectors(n.p,n.base).applyQuaternion(q).applyMatrix3(inv.invert()).add(n.saved);
      pos.setXYZ(n.id,tmp.x,tmp.y,tmp.z);
      moved.push(n);
      report.maxMm=Math.max(report.maxMm,distance*1000);
    }
    report.afterMl=measure();
    if(moved.length)pos.needsUpdate=true;
  }
  function setEnabled(){restore();report=stats();}
  return {restore,update,setEnabled,get report(){return report;}};
}
