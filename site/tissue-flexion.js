// Deep flexion with adduction. Sample the opposing abdominal and thigh
// surfaces along pelvis +Z. A continuous shared contact patch leaves each
// surface on its own side while preserving all authored joint orientations.
import { Vector3, Matrix3, Matrix4, Quaternion } from 'three';

const step=.008, width=65, size=width*width;
const ramp=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const clear=()=>({contacts:0, maxMm:0});
export function createFlexionTissue({bones,skinned}) {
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
    if(fade>0) (thigh?legs[+(x<0)]:trunk).push({id,fade,p:new Vector3(),saved:new Vector3()});
  }
  const invQ=new Quaternion(), centre=new Vector3(), dir=new Vector3();
  const high=new Float64Array(size),low=new Float64Array(size);
  const level=new Float64Array(size),weight=new Float64Array(size);
  const inv=new Matrix3(),origin=new Vector3(),a=new Vector3(),b=new Vector3(),c=new Vector3();
  let report=clear();
  function restore() {
    if(!moved.length) return;
    for(const {id,saved} of moved)pos.setXYZ(id,saved.x,saved.y,saved.z);
    pos.needsUpdate=true;
    moved.length=0;
  }
  function sample(nodes,field,sign) {
    for(const n of nodes) {
      const p=mesh.getVertexPosition(n.id,n.p).applyMatrix4(mesh.matrixWorld).sub(centre).applyQuaternion(invQ);
      const u=n.u=p.x/step+32,v=n.v=p.y/step+14;
      if(u<2||u>62||v<2||v>62) continue;
      // The smooth radial footprint fills gaps between adjacent skin rings.
      for(let i=Math.round(u)-1;i<=Math.round(u)+1;i++)for(let j=Math.round(v)-1;j<=Math.round(v)+1;j++){
        const d=(u-i)**2+(v-j)**2, k=j*width+i;
        field[k]=Math.max(field[k],p.z*sign-.0014*d);
      }
    }
  }
  function apply(nodes,side,strength) {
    for(const n of nodes) {
      const {id,p,u,v}=n;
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
      const amount=(.5*(Math.sqrt(depth*depth+.0001)+depth)+.0016)*strength*ramp(total*1.85)*n.fade;
      if(amount<.000005) continue;
      n.saved.fromBufferAttribute(pos,id);
      mesh.applyBoneTransform(id,origin.set(0,0,0)).applyMatrix4(mesh.matrixWorld);
      a.set(1,0,0);b.set(0,1,0);c.set(0,0,1);
      for(const axis of [a,b,c]) mesh.applyBoneTransform(id,axis).applyMatrix4(mesh.matrixWorld).sub(origin);
      inv.set(a.x,b.x,c.x,a.y,b.y,c.y,a.z,b.z,c.z);
      if(Math.abs(inv.determinant())<1e-8) continue;
      temp.copy(dir).multiplyScalar(side*amount).applyMatrix3(inv.invert()).add(n.saved);
      pos.setXYZ(id,temp.x,temp.y,temp.z);
      moved.push(n);
      report.maxMm=Math.max(report.maxMm,amount*1000);
    }
  }
  function update() {
    report=clear();
    const strength=legs.map((_,i)=>{
      const axis=temp.set(0,-1,0).applyQuaternion(i?bones.rightThigh.quaternion:bones.leftThigh.quaternion);
      return ramp((axis.y-.14)/.29)*ramp((axis.x*(i?1:-1)+.02)/.28)*ramp((axis.z-.10)/.25);
    });
    const active=Math.max(...strength);
    if(!active) return;
    bones.pelvis.getWorldPosition(centre);
    bones.pelvis.getWorldQuaternion(invQ);
    dir.set(0,0,1).applyQuaternion(invQ);
    invQ.invert();
    high.fill(-Infinity);low.fill(-Infinity);
    sample(trunk,high,1);
    for(let i=0;i<2;i++) if(strength[i])sample(legs[i],low,-1);
    for(let k=0;k<size;k++){
      const d=high[k]+low[k];
      weight[k]=ramp((d+.034)/.024);
      if(weight[k]) level[k]=.44*high[k]-.56*low[k];
      if(d>0) report.contacts++;
    }
    apply(trunk,-1,active);
    for(let i=0;i<2;i++) if(strength[i])apply(legs[i],1,strength[i]);
    if(moved.length) pos.needsUpdate=true;
  }
  function setEnabled(){restore();report=clear();}
  return {restore,update,setEnabled,get report(){return report;}};
}
