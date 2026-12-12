// Share the lighting normal only across neighboring, similarly-facing
// parts of the socket. Keep the actual geometry, silhouette, face-normal
// inspection and intersection checks independent of this interpolation.
import {Vector3, Quaternion} from 'three';

const vec=()=>new Vector3();
const smooth=t=>(t=Math.min(1,Math.max(t,0)),t*t*(3-2*t));
const pitch=.019, nx=28, ny=23, nz=24;
const offsets=[0,1,nx,nx+1,nx*ny,nx*ny+1,nx*ny+nx,nx*ny+nx+1];

export function createSocketNormals(mesh,model,bind,legs){
  const {position,normal,toonN}=mesh.geometry.attributes;
  const attr=toonN||normal;
  const p=vec(),n=vec(),v=vec(),inverse=new Quaternion();
  const field=()=>new Float32Array(nx*ny*nz*4);
  const trunk=field(),thigh=field();
  const weights=new Float32Array(8);
  const groups=[{ids:[],own:trunk,other:thigh}];
  const [start,end]=model.segments.pelvis;
  for(let i=start;i<end;i++){
    p.fromBufferAttribute(position,i).applyMatrix4(bind);
    if(p.y<1.025)groups[0].ids.push(i);
  }
  for(const leg of legs){
    const [from,to]=model.hipInterface[leg.side];
    const ids=leg.ids.slice(0,to-from+model.thighRings.stride*2);
    ids.push(leg.ids.at(-1));
    groups.push({ids,leg,own:thigh,other:trunk});
  }
  const saved=groups.map(g=>new Float32Array(3*g.ids.length));
  let applied=false;
  function restore(){
    if(!applied)return;
    for(const [j,{ids}] of groups.entries()){
      const a=saved[j];
      for(let k=0;k<ids.length;k++)attr.setXYZ(ids[k],a[k*3],a[k*3+1],a[k*3+2]);
    }
    applied=false;
    attr.needsUpdate=true;
  }
  function cell(){
    const x=p.x/pitch+14,y=(p.y-.92)/pitch+11,z=p.z/pitch+12;
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
    if(i<0||i>=nx-1||j<0||j>=ny-1||k<0||k>=nz-1)return -1;
    const a=x-i,b=y-j,c=z-k;
    for(let t=0;t<8;t++)weights[t]=(t&1?a:1-a)*(t&2?b:1-b)*(t&4?c:1-c);
    return i+nx*(j+ny*k);
  }
  function update(){
    trunk.fill(0);thigh.fill(0);
    for(const sample of [false,true])for(const [j,{ids,leg,own,other}] of groups.entries()){
      if(leg)inverse.copy(leg.bone.quaternion).invert();
      for(let k=0;k<ids.length;k++){
        const id=ids[k];
        p.fromBufferAttribute(position,id).applyMatrix4(bind);
        n.fromBufferAttribute(attr,id);
        if(!sample)n.toArray(saved[j],3*k);
        if(leg){
          p.sub(leg.hip).applyQuaternion(leg.bone.quaternion).add(leg.hip);
          n.applyQuaternion(leg.bone.quaternion);
        }
        const i=cell();
        if(i<0)continue;
        if(!sample){
          for(let t=0;t<8;t++){
            const o=4*(i+offsets[t]),w=weights[t];
            own[o]+=w*n.x;own[o+1]+=w*n.y;own[o+2]+=w*n.z;own[o+3]+=w;
          }
          continue;
        }
        let weight=0;
        v.setScalar(0);
        for(let t=0;t<8;t++){
          const o=4*(i+offsets[t]),w=weights[t];
          v.x+=w*other[o];v.y+=w*other[o+1];v.z+=w*other[o+2];
          weight+=w*other[o+3];
        }
        if(weight<.1)continue;
        const blend=.88*smooth(weight/5)*smooth((n.dot(v.normalize())+.05)/.63);
        if(!blend)continue;
        n.lerp(v,blend).normalize();
        if(leg)n.applyQuaternion(inverse);
        attr.setXYZ(id,n.x,n.y,n.z);
      }
    }
    applied=true;
    attr.needsUpdate=true;
  }
  return {restore,update};
}
