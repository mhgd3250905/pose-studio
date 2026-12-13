// The occiput sweeps forward into the nape during head extension. Redistribute
// the compressed skin in neck space, keeping the face rigid and both sides of the collar together.
import { Quaternion, Vector3 } from 'three';
import { createSkinDifferential } from './tissue-skin.js';

const vec=()=>new Vector3();
const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));

const bell=t=>t<=0||t>=1?0:Math.sin(Math.PI*t)**1.5;

function surface(mesh,bones,isHead,collar) {
  const {geometry:g,skeleton:sk}=mesh;
  const {position,dqsW,normal,toonN}=g.attributes;
  const attrs=toonN&&toonN!==normal?[normal,toonN]:[normal];
  const bind=bones.pelvis.matrixWorld.clone().multiply(sk.boneInverses[sk.bones.indexOf(bones.pelvis)])
    .multiply(mesh.bindMatrix);
  const {prepareSkin,invertSkin}=createSkinDifferential(mesh);
  const p=vec(),a=vec(),b=vec(),nodes=[],faces=[],ix=g.index.array;
  for(let id=0;id<position.count;id++) {
    p.fromBufferAttribute(position,id).applyMatrix4(bind);
    if(p.y<1.340||p.y>1.599||p.z>=0||Math.abs(p.x)>.13)continue;
    const upper=isHead&&p.y>1.473?smooth(-p.z/.045)*smooth((.069-Math.abs(p.x))/.024):0;
    // Evaluate the same field on both copies of the 108-point collar.
    const lower=p.y<1.510?smooth(-p.z/.054)*smooth((.13-Math.abs(p.x))/.085):0;
    if(!upper&&!lower)continue;
    // The collar is split into two meshes. Share the accumulated world
    // normal so the joint does not pick up a hard lighting seam.
    let n=vec();
    if(p.y>1.464&&p.y<1.473) {
      const key=p.toArray().map(x=>Math.round(x*1e6)).join(',');
      if(isHead)collar.set(key,n);
      else n=collar.get(key)??n;
    }
    nodes[id]={id,y:p.y,upper,lower,p:vec(),n,saved:vec(),normals:attrs.map(vec)};
  }
  // Include complete triangle fans for the normals, even along the fade.
  for(let i=0;i<ix.length;i+=3) {
    if(!nodes[ix[i]]?.saved&&!nodes[ix[i+1]]?.saved&&!nodes[ix[i+2]]?.saved)continue;
    for(let j=i;j<i+3;j++) {
      const id=ix[j];
      faces.push(nodes[id]??={id,p:vec(),n:vec()});
    }
  }
  const patch=[...new Set(faces)],moved=[];
  function restore() {
    if(!moved.length)return;
    for(const {id,saved,normals} of moved) {
      position.setXYZ(id,saved.x,saved.y,saved.z);
      for(let j=0;j<attrs.length;j++) {
        const v=normals[j];
        attrs[j].setXYZ(id,v.x,v.y,v.z);
      }
    }
    moved.length=0;
    position.needsUpdate=true;
    for(const attr of attrs)attr.needsUpdate=true;
  }
  function update(head,neck,deep,quick) {
    if(!neck.load&&(!head.load||!isHead))return;
    const peak=.0505+.0037*deep, end=.101+.025*deep;
    prepareSkin();
    for(const node of patch) {
      if(!node.saved)continue;
      const {id,saved,normals,upper,lower,y}=node;
      p.setScalar(0);
      if(head.load&&upper) {
        // Under deep compression, spread displacement farther up the skull
        // but taper the lift early to avoid folding the upper edge back.
        const h=y-1.473;
        const w=h<peak?bell(.5*h/peak)**(1+.15*deep):bell(.5*(end-h)/(end-peak));
        const lift=.007*bell(h/end)*(1-.8*deep*smooth((h-.026)/.066));
        p.set(0,lift,-(.026+.0047*deep)*w).multiplyScalar(upper*head.load).applyQuaternion(head.frame);
      }
      if(neck.load&&lower) {
        // Let the skin slide both ways away from the cervical pivot.
        const rise=.007*bell((y-1.420)/.090)-.010*neck.load**.2*bell((y-1.340)/.115);
        const depth=.0108*smooth((y-1.392)/.040)*smooth((1.484-y)/.053);
        a.set(0,rise,-depth).applyQuaternion(neck.frame);
        p.addScaledVector(a,lower*neck.load**1.4);
      }
      if(p.lengthSq()<1e-16)continue;
      node.fade=smooth(p.length()/.005);
      node.dq=dqsW.getX(id);
      if(!invertSkin(node,p))continue;
      saved.fromBufferAttribute(position,id);
      position.setXYZ(id,saved.x+p.x,saved.y+p.y,saved.z+p.z);
      for(let j=0;j<attrs.length;j++)normals[j].fromBufferAttribute(attrs[j],id);
      moved.push(node);
    }
    position.needsUpdate=true;
    if(quick)return;
    for(const node of patch) {
      mesh.getVertexPosition(node.id,node.p).applyMatrix4(mesh.matrixWorld);
      node.n.setScalar(0);
    }
  }
  function accumulate() {
    if(!moved.length)return;
    for(let i=0;i<faces.length;i+=3) {
      const u=faces[i],v=faces[i+1],w=faces[i+2];
      a.subVectors(v.p,u.p).cross(b.subVectors(w.p,u.p));
      u.n.add(a);v.n.add(a);w.n.add(a);
    }
  }
  function shade() {
    if(!moved.length)return;
    for(const node of moved) {
      const {id,normals,fade}=node,n=a.copy(node.n);
      if(n.lengthSq()<1e-22||!invertSkin(node,n))continue;
      n.normalize();
      for(let j=0;j<attrs.length;j++) {
        p.lerpVectors(normals[j],n,fade).normalize();
        attrs[j].setXYZ(id,p.x,p.y,p.z);
      }
    }
    for(const attr of attrs)attr.needsUpdate=true;
  }
  return {restore,update,accumulate,shade,get count(){return moved.length;}};
}

export function createNapeTissue({bones,skinned}) {
  const collar=new Map();
  const parts=skinned.filter(m=>!m.userData.wardrobe&&!m.userData.__outline)
    .slice(0,2).map((mesh,i)=>surface(mesh,bones,i===0,collar));
  const head={frame:new Quaternion()},neck={frame:new Quaternion()},p=vec();
  // Only local extension counts. A backbend or handstand must not trigger this.
  function extension(bone,joint,max) {
    p.set(0,1,0).applyQuaternion(bone.quaternion);
    const angle=Math.atan2(-p.z,Math.hypot(p.x,p.y))*180/Math.PI;
    // Measure turning from the forward axis. Testing the rotated right
    // axis would understate a large turn as the chin rises. Fade the
    // posterior correction before the fold travels around to the side.
    const turn=Math.abs(p.set(0,0,1).applyQuaternion(bone.quaternion).x);
    const fade=joint===head?smooth((.810-turn)/.26):smooth((1-turn)/.10);
    joint.load=Math.max(0,Math.min(angle,max))/40*fade;
    if(joint.load)bone.parent.getWorldQuaternion(joint.frame);
    return angle;
  }
  function restore() {
    for(const part of parts)part.restore();
    head.load=neck.load=0;
  }
  function update(quick=false) {
    const angle=extension(bones.head,head,60);
    extension(bones.neck,neck,65);
    for(const part of parts)part.update(head,neck,smooth((angle-35)/25),quick);
    if(quick)return;
    for(const part of parts)part.accumulate();
    for(const part of parts)part.shade();
  }
  return {update,restore,setEnabled:restore,get report(){
    return {vertices:parts[0].count+parts[1].count,load:Math.max(head.load,neck.load)};
  }};
}
