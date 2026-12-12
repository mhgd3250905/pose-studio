// Next 03, quadriceps under flexion. Work in metres in the pelvis frame.
// Project the resting skin onto the moving normal of each femur. Recover
// only the lost thickness, leaving a compliant band at the inguinal fold.
import { Vector3, Matrix3, Matrix4, Quaternion } from 'three';

const vec=()=>new Vector3();
const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const stats=()=>({moved:0,maxMm:0,contacts:0,abdomenMm:0});

export function createThighTissue({bones,skinned}) {
  const mesh=skinned.filter(m=>!m.userData.wardrobe&&!m.userData.__outline)[1];
  const {geometry:g,skeleton:sk}=mesh,pos=g.attributes.position;
  const bind=new Matrix4().multiplyMatrices(bones.pelvis.matrixWorld,sk.boneInverses[sk.bones.indexOf(bones.pelvis)])
    .multiply(mesh.bindMatrix);
  const centre=bones.pelvis.getWorldPosition(vec()),rot=new Quaternion(),inv=rot.clone();
  const a=vec(),b=vec(),c=vec(),origin=vec(),jac=new Matrix3();
  const p=vec(),axis=vec(),normal=vec(),world=vec();
  const sides=[bones.leftThigh,bones.rightThigh].map(bone=>({
    bone,hip:bone.getWorldPosition(vec()).sub(centre),nodes:[],belly:[]
  }));
  const lookup=[],moved=[];
  for(let i=0;i<pos.count;i++) {
    const {x,y,z}=p.fromBufferAttribute(pos,i).applyMatrix4(bind);
    if(y<.673||y>1.167||z<-.02)continue;
    const side=sides[+(x<0)];
    if(y>.905 && z>.004) {
      const weight=smooth((y-.905)/.057)*smooth((1.167-y)/.070)*smooth(Math.abs(x)/.045);
      side.belly.push({i,weight,saved:vec()});
    }
    if(y>.905)continue;
    const radius=z-centre.z-side.hip.z;
    const weight=smooth((Math.abs(x)-.008)/.043)*smooth((radius+.003)/.069)*
      smooth((y-.684)/.07)*smooth((.905-y)/.073);
    const n={i,radius,weight,amount:0,near:[],saved:vec()};
    lookup[i]=n;
    side.nodes.push(n);
  }
  const ix=g.index.array;
  for(let i=0;i<ix.length;i+=3)for(let k=0;k<3;k++){
    const n=lookup[ix[i+k]],other=lookup[ix[i+(k+1)%3]];
    if(n&&other)n.near.push(other);
  }
  // In a frame aligned with the bending femur, build the two opposing
  // depth fields. A rounded footprint interpolates the skin between rings.
  const size=48, pitch=.006;
  const ceiling=new Float64Array(size*size),surface=ceiling.slice();
  function sample(n,hip) {
    mesh.getVertexPosition(n.i,p).applyMatrix4(mesh.matrixWorld).sub(centre).applyQuaternion(inv).sub(hip);
    n.u=p.x/pitch+24;
    n.v=(p.z*normal.y-p.y*normal.z)/pitch+5;
    n.depth=p.dot(normal);
    return n.u>=2 && n.v>=2 && n.u<size-2 && n.v<size-2;
  }
  function stamp(n,field,z) {
    const x=Math.round(n.u),y=Math.round(n.v);
    for(let j=y-2;j<=y+2;j++)for(let i=x-2;i<=x+2;i++){
      const k=j*size+i;
      field[k]=Math.max(field[k],z-.00125*((i-n.u)**2+(j-n.v)**2));
    }
  }
  function pressure(n,field,z) {
    const x=Math.round(n.u),y=Math.round(n.v);
    let d=0;
    for(let j=y-1;j<=y+1;j++)for(let i=x-1;i<=x+1;i++){
      const overlap=field[j*size+i]+z+.005;
      if(overlap<=0)continue;
      const u=n.u-x,v=n.v-y;
      const w=(i===x?.75-u*u:.5*(.5+(i-x)*u)**2)*(j===y?.75-v*v:.5*(.5+(j-y)*v)**2);
      d+=overlap*w;
    }
    return d;
  }
  let report=stats();
  function restore(){
    if(!moved.length)return;
    for(const {i,saved} of moved)pos.setXYZ(i,saved.x,saved.y,saved.z);
    pos.needsUpdate=true;
    moved.length=0;
  }
  function displace(n,amount){
    const i=n.i;
    mesh.applyBoneTransform(i,origin.set(0,0,0)).applyMatrix4(mesh.matrixWorld);
    a.set(1,0,0);b.set(0,1,0);c.set(0,0,1);
    for(const v of [a,b,c])mesh.applyBoneTransform(i,v).applyMatrix4(mesh.matrixWorld).sub(origin);
    jac.set(a.x,b.x,c.x,a.y,b.y,c.y,a.z,b.z,c.z);
    if(Math.abs(jac.determinant())<1e-8)return;
    n.saved.fromBufferAttribute(pos,i);
    p.copy(world).multiplyScalar(amount).applyMatrix3(jac.invert()).add(n.saved);
    pos.setXYZ(i,p.x,p.y,p.z);
    moved.push(n);
    report.maxMm=Math.max(report.maxMm,amount*1000);
  }
  function update(){
    report=stats();
    bones.pelvis.getWorldPosition(centre);
    bones.pelvis.getWorldQuaternion(rot);
    inv.copy(rot).invert();
    for(const side of sides){
      const {bone,hip,nodes,belly}=side;
      axis.set(0,-1,0).applyQuaternion(bone.quaternion);
      const load=smooth(axis.z/.39)*smooth((.58-axis.y)/.37)*
        smooth((.68-Math.abs(axis.x))/.39);
      if(!load)continue;
      normal.set(0,axis.z,-axis.y).normalize();
      world.copy(normal).applyQuaternion(rot);
      ceiling.fill(-Infinity);
      surface.fill(-Infinity);
      for(const n of belly) {
        n.inRange=sample(n,hip);
        if(n.inRange)stamp(n,ceiling,-n.depth);
      }
      for(const n of nodes) {
        n.amount=0;
        n.inRange=n.weight>0 && sample(n,hip);
        if(!n.inRange)continue;
        const loss=Math.max(0,n.radius-n.depth);
        const free=smooth((p.dot(axis)-.047)/.068);
        n.amount=load*n.weight*free*loss*.90;
        if(n.amount>.000002)stamp(n,surface,n.depth+n.amount);
      }
      for(let pass=0;pass<8;pass++) {
        for(const n of nodes) {
          let sum=0;
          for(const other of n.near)sum+=other.amount;
          n.next=n.inRange ? n.amount*.25+.75*sum/Math.max(1,n.near.length) : 0;
        }
        for(const n of nodes)n.amount=n.next;
      }
      // Split compression between the thigh and lower abdomen. Short
      // clearances consume the proposed expansion first.
      for(const n of nodes)if(n.amount>.000002) {
        const d=pressure(n,ceiling,n.depth+n.amount);
        const amount=n.amount-Math.min(n.amount,.92*d);
        if(amount>.000002)displace(n,amount);
        if(d>0)report.contacts++;
      }
      for(const n of belly)if(n.inRange) {
        const d=pressure(n,surface,-n.depth);
        const amount=n.weight*load*.004*Math.tanh(d/.021);
        if(amount>.000002)displace(n,amount);
        report.abdomenMm=Math.max(report.abdomenMm,amount*1000);
      }
    }
    report.moved=moved.length;
    if(moved.length)pos.needsUpdate=true;
  }
  function setEnabled(){restore();report=stats();}
  return {restore,update,setEnabled,get report(){return report;}};
}
