import * as T from 'three';
import {fabric,flock,fleece} from './fabric.js';

// One continuous padded arm per side. Carry the same ring frame through the
// elbow with the shortest swing, so turning the palm never twists the sleeve.
export function createArm(side,bones,JIDX) {
  const N=36, V=T.Vector3;
  const arm=side+'UpperArm',forearm=side+'Forearm',hand=side+'Hand';
  const rows=[[-155,0],[-146,41],[-129,51],[-111,53],[-90,52],[-68,50],[-52,49],[-36,48],[-24,47],
    [-12,47],[0,46],[12,46],[24,47],[36,48],[52,48],[68,47],[92,46],[119,43],[145,39],
    [165,35],[184,32],[201,29],[217,26],[226,25],[233,23],[238,20],[242,14],[244,0]];
  const ids=[],tri=[],rest=[];
  for(const [i,[h,r]] of rows.entries()) for(let j=0;j<N;j++){
    const a=2*Math.PI*j/N;
    ids.push(JIDX[h<0?arm:forearm]);
    rest.push(r*.001*Math.sin(a),h*.001,r*.001*Math.cos(a));
    if(i){
      const b=(i-1)*N+j,c=(i-1)*N+(j+1)%N;
      tri.push(b,c,c+N,b,c+N,b+N);
    }
  }
  const g=new T.BufferGeometry(),p=new T.Float32BufferAttribute(rest,3);
  g.setAttribute('position',p);g.setIndex(tri);g.computeVertexNormals();
  g.setAttribute('pickJ',new T.Float32BufferAttribute(ids,1));
  g.setAttribute('restP',p.clone());g.setAttribute('restN',g.attributes.normal.clone());
  const mesh=new T.Mesh(g,fabric(0xf2b175,.92,true));
  mesh.name='Felt04.'+forearm;
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.frustumCulled=false;
  const comb=flock(mesh,38000,.0038);
  fleece(mesh,.0026);
  const joint=new V(),u=new V(),v=new V(),dir=new V(),origin=new V(),lateral=new V(),depth=new V(),ref=new V();
  const swing=new T.Quaternion(),rotation=swing.clone(),point=new V();
  function update(){
    joint.setFromMatrixPosition(bones[forearm].matrixWorld);
    u.setFromMatrixPosition(bones[arm].matrixWorld).sub(joint).normalize().negate();
    v.setFromMatrixPosition(bones[hand].matrixWorld).sub(joint).normalize();
    ref.set(0,0,1).transformDirection(bones[arm].matrixWorld);
    ref.addScaledVector(u,-u.dot(ref)).normalize();
    swing.setFromUnitVectors(u,v);
    for(const [i,[mm,r]] of rows.entries()){
      const y=mm*.001,t=T.MathUtils.clamp((y+.069)/.138,0,1);
      rotation.identity().slerp(swing,t);
      dir.copy(u).applyQuaternion(rotation);
      depth.copy(ref).applyQuaternion(rotation);
      lateral.crossVectors(dir,depth);
      origin.copy(joint);
      if(t===0||t===1)origin.addScaledVector(dir,y);
      else origin.addScaledVector(u,-.069*(1-t)**2).addScaledVector(v,.069*t*t);
      for(let j=0;j<N;j++){
        const k=i*N+j;
        point.copy(origin).addScaledVector(lateral,rest[3*k]).addScaledVector(depth,rest[3*k+2]);
        p.setXYZ(k,point.x,point.y,point.z);
      }
    }
    p.needsUpdate=true; g.computeVertexNormals();g.boundingSphere=null;
    comb();
  }
  return {mesh,update};
}
