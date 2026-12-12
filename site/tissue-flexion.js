// Deep flexion and adduction. Project the abdomen and thigh along
// their approach direction. A continuous shared contact patch leaves each
// surface on its own side while preserving all authored joint orientations.
import { Vector3, Matrix3, Matrix4, Quaternion } from 'three';

const step=.008, width=65, size=width*width;
const ramp=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const clear=()=>({contacts:0, maxMm:0});
export function createFlexionTissue({bones,skinned,version=2,hipPlane=false}) {
  const mesh=skinned.filter(m=>!m.userData.wardrobe&&!m.userData.__outline)[1];
  const {geometry:g,skeleton:sk}=mesh, pos=g.attributes.position;
  const bind=new Matrix4().multiplyMatrices(bones.pelvis.matrixWorld,
    sk.boneInverses[sk.bones.indexOf(bones.pelvis)]).multiply(mesh.bindMatrix);
  const temp=new Vector3(), trunk=[], legs=[[],[]], moved=[];
  for(let id=0;id<pos.count;id++) {
    const {x,y,z}=temp.fromBufferAttribute(pos,id).applyMatrix4(bind);
    const thigh=y<.864;
    if(y<.568 || (!thigh&&(y<.85||y>1.29||Math.abs(x)>.165||z<-.05))) continue;
    const fade=thigh?ramp((y-.568)/.074)*ramp((.864-y)/.026):
      ramp((y-.864)/.052)*ramp((1.29-y)/.06)*ramp((z+.05)/.07)*ramp((.165-Math.abs(x))/.035);
    if(fade>0) (thigh?legs[+(x<0)]:trunk).push({id,fade,rest:version===3 ? temp.clone() : null,p:new Vector3(),saved:new Vector3()});
  }
  const invQ=new Quaternion(), centre=new Vector3(), dir=new Vector3();
  const high=new Float64Array(size),low=new Float64Array(size);
  const level=new Float64Array(size),weight=new Float64Array(size);
  const inv=new Matrix3(),origin=new Vector3(),a=new Vector3(),b=new Vector3(),c=new Vector3();
  let report=clear();
  function restore() {
    if(!moved.length) return;
    for(const n of moved) {
      pos.setXYZ(n.id,n.saved.x,n.saved.y,n.saved.z);
      n.dirty=false;
    }
    pos.needsUpdate=true;
    moved.length=0;
  }
  function sample(nodes,field,sign,abdomen=false) {
    for(const n of nodes) {
      if(abdomen && n.rest.y<.915) continue;
      const p=mesh.getVertexPosition(n.id,n.p).applyMatrix4(mesh.matrixWorld).sub(centre).applyQuaternion(invQ);
      const u=n.u=p.x/step+32,v=n.v=p.y/step+14;
      if(u<2||u>62||v<2||v>62) continue;
      if(!field) continue;
      const reach=abdomen ? 6 : 1, taper=abdomen ? .00085 : .0014;
      // The smooth radial footprint fills gaps between adjacent skin rings.
      for(let i=Math.max(0,Math.round(u)-reach);i<=Math.min(width-1,Math.round(u)+reach);i++)
        for(let j=Math.max(0,Math.round(v)-reach);j<=Math.min(width-1,Math.round(v)+reach);j++){
          const d=(u-i)**2+(v-j)**2, k=j*width+i;
          field[k]=Math.max(field[k],p.z*sign-taper*d);
        }
    }
  }
  function apply(nodes,side,strength,oblique=false) {
    for(const n of nodes) {
      const {p,u,v}=n;
      if(u<2||u>62||v<2||v>62) continue;
      let value=0,total=0;
      const ix=Math.round(u),iy=Math.round(v);
      for(let i=ix-1;i<=ix+1;i++)for(let j=iy-1;j<=iy+1;j++) {
        const k=j*width+i;
        if(!weight[k]) continue;
        const dx=u-ix,dy=v-iy;
        const w=weight[k]*(i===ix?.75-dx*dx:.5*(.5+(i-ix)*dx)**2)*
          (j===iy?.75-dy*dy:.5*(.5+(j-iy)*dy)**2);
        value+=level[k]*w;total+=w;
      }
      if(!total) continue;
      // Positive depths lie inside the wrong volume. The rounded
      // transition spreads pressure beyond the initial contact contour.
      const depth=(value/total-p.z)*side;
      const fade=oblique ? n.foldWeight : n.fade;
      const amount=(.5*(Math.sqrt(depth*depth+.0001)+depth)+.0016)*strength*ramp(total*1.85)*fade;
      if(amount<.000005) continue;
      displace(n,side,amount);
    }
  }
  function displace(n,side,amount) {
    const id=n.id;
    if(!n.dirty)n.saved.fromBufferAttribute(pos,id);
    mesh.applyBoneTransform(id,origin.set(0,0,0)).applyMatrix4(mesh.matrixWorld);
    a.set(1,0,0);b.set(0,1,0);c.set(0,0,1);
    for(const axis of [a,b,c]) mesh.applyBoneTransform(id,axis).applyMatrix4(mesh.matrixWorld).sub(origin);
    inv.set(a.x,b.x,c.x,a.y,b.y,c.y,a.z,b.z,c.z);
    if(Math.abs(inv.determinant())<1e-8) return;
    temp.copy(dir).multiplyScalar(side*amount).applyMatrix3(inv.invert()).add(a.fromBufferAttribute(pos,id));
    pos.setXYZ(id,temp.x,temp.y,temp.z);
    if(!n.dirty)moved.push(n);
    n.dirty=true;
    report.maxMm=Math.max(report.maxMm,amount*1000);
  }

  // Restore lost anterior thickness into the available space between the
  // femur and the abdomen. Measure loss in the thigh frame and clearance
  // in the pelvis frame. Neither silhouette nor camera enters this solve.
  const pivots=[bones.leftThigh,bones.rightThigh], rotation=new Quaternion();
  const restCentre=bones.pelvis.getWorldPosition(new Vector3());
  const hips=pivots.map(b=>b.getWorldPosition(new Vector3()).sub(restCentre));
  const band=version===3 ? legs.flat().filter(n=>n.rest.y>.645 && n.rest.z>-.025) : [];
  if(band.length) {
    const map=new Map(band.map(n=>[n.id,n])), ix=g.index.array;
    for(const n of band) n.near=[];
    for(let j=0;j<ix.length;j+=3) {
      for(let k=0;k<3;k++) {
        const n=map.get(ix[j+k]),other=map.get(ix[j+(k+1)%3]);
        if(n && other) n.near.push(other);
      }
    }
  }
  function recover(nodes,i,strength) {
    rotation.copy(pivots[i].quaternion).invert();
    const hip=hips[i];
    for(const n of nodes) {
      if(!n.near)continue;
      const {p,u,v,rest}=n;
      if(u<2||u>62||v<2||v>62) continue;
      const front=ramp((rest.z+.010)/.081)*ramp((rest.y-.674)/.085)*ramp((.864-rest.y)/.034);
      const facing=ramp((p.y-hip.y-.036)/.052)*ramp((p.z-.015)/.050);
      if(!front || !facing) continue;
      const loss=rest.z-hip.z-restCentre.z-temp.subVectors(p,hip).applyQuaternion(rotation).z;
      // The deep fold carries the load near the medial quadriceps. Leave
      // the outer flank free so the whole upper leg does not inflate.
      const medial=1-.60*ramp((Math.abs(rest.x)-.053)/.070);
      // Quadratic interpolation of the opposite surface. Uncovered cells
      // at the flank fade away, so the pressure has no sharp lateral edge.
      let sum=0,total=0;
      const ix=Math.round(u),iy=Math.round(v);
      for(let x=ix-1;x<=ix+1;x++) for(let y=iy-1;y<=iy+1;y++) {
        const h=high[y*width+x];
        if(!Number.isFinite(h)) continue;
        const dx=u-ix,dy=v-iy;
        const w=(x===ix?.75-dx*dx:.5*(.5+(x-ix)*dx)**2)*
          (y===iy?.75-dy*dy:.5*(.5+(y-iy)*dy)**2);
        total+=w;
        sum+=h*w;
      }
      if(total<.001)continue;
      const gap=p.z-sum/total-.0035;
      if(gap<=0)continue;
      const target=.049*Math.tanh((Math.max(0,loss)*1.9+.017)/.049);
      n.limit=gap;
      // Taper into the shared saddle. Moving both walls of the inner
      // fold independently can turn the compressed strip inside out.
      const saddle=1-ramp((rest.y-.757)/.056)*(1-ramp((Math.abs(rest.x)-.009)/.023));
      n.amount=gap*Math.tanh(target/gap)*strength*front*facing*medial*ramp(total)*saddle*ramp((.850-rest.y)/.030);
    }
  }
  // Diffuse the displacement over the original triangle neighbourhood,
  // clipping each pass to the local abdominal clearance.
  function distribute() {
    for(let pass=0;pass<14;pass++) {
      for(const n of band) {
        let sum=0;
        for(const v of n.near) sum+=v.amount;
        n.next=Math.min(n.limit,.16*n.amount+.84*sum/(n.near.length||1));
      }
      for(const n of band)n.amount=n.next;
    }
    for(const n of band)if(n.amount>.000005){
      displace(n,-1,n.amount);
      report.recovered++;
    }
  }
  // When the leg approaches the torso from the side the crease runs
  // through the hip itself. Split the skin at the pivot height and use
  // the same two depth fields, rotated into the plane of the moving leg.
  const wall=[],banks=[[],[]],across=new Quaternion();
  if(hipPlane){
    const pivotY=restCentre.y+hips[0].y;
    for(const n of [...trunk,...legs[0],...legs[1]]){
      const h=n.rest.y-pivotY;
      n.foldWeight=ramp(Math.abs(h)/.024)*ramp((n.rest.y-.568)/.074)*ramp((1.29-n.rest.y)/.06);
      (h>=0?wall:banks[+(n.rest.x<0)]).push(n);
    }
  }
  function contact(i,strength,active){
    const oblique=i>=0;
    const surface=oblique?wall:trunk;
    if(oblique){
      const axis=temp.set(0,-1,0).applyQuaternion(pivots[i].quaternion);
      across.setFromAxisAngle(a.set(0,1,0),Math.atan2(axis.x,axis.z));
      bones.pelvis.getWorldQuaternion(invQ);
      dir.set(0,0,1).applyQuaternion(across).applyQuaternion(invQ);
      invQ.invert().premultiply(across.invert());
    }
    high.fill(-Infinity);low.fill(-Infinity);
    sample(surface,high,1);
    if(oblique)sample(banks[i],low,-1);
    else for(let j=0;j<2;j++)if(strength[j])sample(legs[j],low,-1);
    for(let k=0;k<size;k++){
      const d=high[k]+low[k];
      if(oblique){
        const h=(Math.floor(k/width)-14)*step-hips[i].y;
        weight[k]=ramp((d+.030)/.024)*ramp((h-.018)/.036);
        if(weight[k])level[k]=.5*(high[k]-low[k]);
      }else{
        weight[k]=ramp((d+.034)/.024);
        if(weight[k])level[k]=.44*high[k]-.56*low[k];
      }
      if(d>0&&weight[k])report.contacts++;
    }
    apply(surface,-1,active,oblique);
    if(oblique)apply(banks[i],1,active,true);
    else for(let j=0;j<2;j++)if(strength[j])apply(legs[j],1,strength[j]);
    if(moved.length)pos.needsUpdate=true;
  }
  function update() {
    report=clear();
    const strength=legs.map((_,i)=>{
      const axis=temp.set(0,-1,0).applyQuaternion(i?bones.rightThigh.quaternion:bones.leftThigh.quaternion);
      return ramp((axis.y-.14)/.29)*ramp((axis.x*(i?1:-1)+.02)/.28)*ramp((axis.z-.10)/.25);
    });
    const recovery=pivots.map(bone=>{
      if(version!==3) return 0;
      const axis=temp.set(0,-1,0).applyQuaternion(bone.quaternion);
      return ramp((axis.y-.04)/.39)*ramp((axis.z-.32)/.34);
    });
    const active=Math.max(...strength);
    const sideLoad=pivots.map(bone=>{
      if(!bone.outward)return 0;
      const axis=temp.set(0,-1,0).applyQuaternion(bone.quaternion);
      return ramp((axis.y-.65)/.15)*ramp(bone.outward/.24);
    });
    if(!active && !Math.max(...recovery,...sideLoad)) return;
    bones.pelvis.getWorldPosition(centre);
    bones.pelvis.getWorldQuaternion(invQ);
    dir.set(0,0,1).applyQuaternion(invQ);
    invQ.invert();
    if(recovery[0]||recovery[1]) {
      report.recovered=0;
      high.fill(-Infinity);
      sample(trunk,high,1,true);
      for(const n of band)n.amount=n.limit=0;
      for(let i=0;i<2;i++) if(recovery[i]) {
        sample(legs[i],null,-1);
        recover(legs[i],i,recovery[i]*(1-strength[i]));
      }
      distribute();
      if(moved.length) pos.needsUpdate=true;
    }
    if(active)contact(-1,strength,active);
    for(let i=0;i<2;i++)if(sideLoad[i])contact(i,null,sideLoad[i]);
  }
  function setEnabled(){restore();report=clear();}
  return {restore,update,setEnabled,get report(){return report;}};
}
