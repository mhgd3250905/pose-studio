import * as T from '../vendor/three.module.min.js';
import {digits} from './hand-form.js';

// Rest pivots in millimetres in the same frame as mannequin-field.js.
// Movable bones are in metres so the on-screen controls can use world space.
const V=T.Vector3;
const fingers=['食指','中指','无名指','小指','拇指'];
const smooth=T.MathUtils.smoothstep;
const chains=digits('ease');
function fingerPoint([u,v,w],s){
  const y=880-u/.995,t=(1134-y)/254;
  const x=220+27*t-18*(t-1)**2,z=-19+38*t-15*(t-1)**2;
  const a=Math.sin(.63),b=Math.cos(.63);
  return new V(s*(x-v*a-w*b),y,z+v*b-w*a);
}

export function createRig(){
  const joints=[],byName={},sides=[];
  function joint(id,label,parent,x,y,z,axis='x',group='躯干'){
    const bone=new T.Bone(),rest=new V(x,y,z);
    bone.name=id;
    bone.position.copy(rest);
    if(parent){parent.bone.add(bone);bone.position.sub(parent.rest);}
    bone.position.multiplyScalar(.001);
    const j={id,label,group,bone,rest,parent,index:joints.length,axis,world:new V()};
    joints.push(j);byName[id]=j;return j;
  }
  const hip=joint('pelvis','骨盆',null,0,933,-6);
  const mid=joint('waist','腰',hip,0,1080,2);
  const chest=joint('chest','胸椎',mid,0,1250,-4);
  const neck=joint('neck','颈部',chest,0,1480,-8);
  joint('head','头部',neck,0,1569,3);
  for(const sign of [-1,1]){
    const side=sign===1?'left':'right',label=sign===1?'左':'右';
    const limb=(key,title,parent,x,y,z,axis,group='上肢')=>
      joint(side+key,label+title,parent,x*sign,y,z,axis,label+group);
    const collar=limb('Collar','锁骨',chest,62,1425,-2,'z');
    const upper=limb('UpperArm','肩',collar,180,1396,-8,'z');
    const elbow=limb('Forearm','肘',upper,220,1134,-19,'x');
    const wrist=limb('Hand','腕',elbow,247,880,19,'z');
    const thigh=limb('Thigh','髋',hip,85,910,-8,'x','下肢');
    const knee=limb('Shin','膝',thigh,104,494,10,'x','下肢');
    const heel=limb('Foot','踝',knee,131,76,0,'x','下肢');
    const toe=limb('Toe','前脚掌',heel,151,19,131,'x','下肢');
    const digits=chains.map((chain,k)=>{
      let parent=wrist;
      return chain.slice(1,4).map((point,l)=>{
        const p=fingerPoint(point,sign);
        parent=joint(side+'Digit'+k+l,label+fingers[k]+' · '+(l+1),parent,p.x,p.y,p.z,'z',label+'手指');
        parent.finger=true;return parent;
      });
    });
    sides.push({collar,upper,elbow,wrist,thigh,knee,heel,toe,digits,sign,side});
  }
  const rotations=joints.map(()=>new T.Quaternion()),duals=joints.map(()=>new T.Quaternion());
  const delta=new V();
  function update(){
    hip.bone.updateMatrixWorld(true);
    for(const j of joints){
      const q=rotations[j.index],d=duals[j.index];
      j.world.setFromMatrixPosition(j.bone.matrixWorld);
      q.setFromRotationMatrix(j.bone.matrixWorld);
      // Keep quaternions in the same hemisphere as the parent across 180°.
      if(j.parent && q.dot(rotations[j.parent.index])<0)q.set(-q.x,-q.y,-q.z,-q.w);
      delta.copy(j.rest).applyQuaternion(q).multiplyScalar(-1).addScaledVector(j.world,1000);
      d.set(delta.x*.5,delta.y*.5,delta.z*.5,0).multiply(q);
    }
  }
  update();
  return {root:hip.bone,joints,byName,sides,rotations,duals,update};
}

// Locate a finger on the original curved phalanx segments. Restrict the
// transition to the outer part of the web so adjacent digits stay joined.
function onFinger(x,y,z,side,out){
  const t=(1134-y)/254, cx=220+27*t-18*(t-1)**2,cz=-19+38*t-15*(t-1)**2;
  const u=(880-y)*.995,v=(z-cz)*.808028-(x-cx)*.589145,w=-(x-cx)*.808028-(z-cz)*.589145;
  let best=1e6,key=0,progress=0;
  for(let k=0;k<5;k++){
    const chain=chains[k];
    for(let l=1;l<4;l++){
      const p=chain[l],q=chain[l+1],dx=q[0]-p[0],dy=q[1]-p[1],dz=q[2]-p[2];
      const a=u-p[0],b=v-p[1],c=w-p[2];
      const f=(a*dx+b*dy+c*dz)/(dx*dx+dy*dy+dz*dz);
      const d=T.MathUtils.clamp(f,0,1);
      const e=(a-dx*d)**2+(b-dy*d)**2+(c-dz*d)**2;
      if(e<best){
        best=e;key=k;
        progress=l-1+(l===1?Math.min(f,1):d);
      }
    }
  }
  const bones=side.digits[key];
  // The webbing belongs to the palm. Fade only outside each interdigital
  // saddle, even if the nearest segment changes across the surface.
  const web=[109,109,108,100][key];
  const influence=key===4?smooth(v-.37*u,14,29)*smooth(u,40,55):smooth(u,web-2,web+13);
  const second=smooth(progress,.61,1.38);
  const third=smooth(progress,1.55,2.51);
  if(progress<1.5)out(side.wrist,bones[0],influence*(1-second),bones[1],influence*second);
  else out(side.wrist,bones[1],influence*(1-third),bones[2],influence*third);
}

export function weights(rig,geometry,pile=false){
  const {part,bone,segmented}=geometry.userData;
  const owner=bone&&rig.byName[bone];
  if(bone&&!owner)throw Error('Missing joint '+bone);
  const p=geometry.attributes[pile?'anchor':'position'];
  const indices=new Uint8Array(3*p.count),coefficients=new Float32Array(2*p.count);
  const {pelvis,waist,chest,neck,head}=rig.byName;
  let i=0;
  function bind(a,b=a,w=0,c=a,t=0){
    indices[3*i]=a.index;indices[3*i+1]=b.index;indices[3*i+2]=c.index;
    coefficients[2*i]=w;coefficients[2*i+1]=t;
  }
  for(;i<p.count;i++){
    const raw=p.getX(i),x=Math.abs(raw),y=p.getY(i),z=p.getZ(i);
    const side=rig.sides[Number(raw>0)];
    if(owner===side.elbow){
      if(y>840)bind(side.elbow,side.wrist,1-smooth(y,840,916));
      else onFinger(x,y,z,side,bind);
    }else if(owner===side.knee){
      if(y>160)bind(side.knee);
      else if(z>83)bind(side.heel,side.toe,smooth(z+.14*(x-151),104,158));
      else bind(side.knee,side.heel,1-smooth(y-.15*z,35,129));
    }else if(owner)bind(owner);
    else if(segmented&&y>=1215){
      // The chin projects well below the head pivot. Finish blending under
      // the jaw so the face and its surface rotate together. Spread the bend
      // down the throat and finish below the occiput. A higher cutoff
      // pulls a dent into the skull when the head pitches or turns.
      if(y>=1490){
        const back=smooth(y,1505,1600);
        const front=smooth(y,1490,1580-.58*z);
        const skull=back+(front-back)*smooth(z,-70,55);
        if(y>=1540)bind(neck,head,skull);
        else{
          const rise=smooth(y,1405,1523)*(1-smooth(x,52,114));
          bind(chest,neck,rise*(1-skull),head,rise*skull);
        }
      }else{
        const collar=smooth(x,65,164)*smooth(y,1250,1410)*(1-smooth(y,1460,1490));
        const rise=smooth(y,1405,1523)*(1-smooth(x,52,114));
        bind(chest,neck,rise*(1-collar),side.collar,collar);
      }
    }else if(y>1490){
      if(y>=1520)bind(neck,head,smooth(y+.16*z,1523,1610));
      else bind(chest,neck,smooth(y,1420,1520));
    }else if(part==='arm'||(!part&&y>670&&y<1215&&x>(y<1030?176:167))){
      if(y>1000)bind(side.upper,side.elbow,1-smooth(y,1069,1198));
      else if(y>840)bind(side.elbow,side.wrist,1-smooth(y,840,916));
      else onFinger(x,y,z,side,bind);
    }else if((part==='torso'||part==='core')&&y>=1215){
      const collar=smooth(x,65,164)*smooth(y,1250,1410)*(1-smooth(y,1460,1490));
      bind(chest,neck,smooth(y,1420,1520)*(1-collar),side.collar,collar);
    }else if(y>=1215 && x>64 && y<1490){
      const rise=smooth(y,1215,1370),wide=smooth(y,1310,1435);
      const intoArm=smooth(x,156-rise*25-wide*32,167+rise*24+wide*14);
      const arm=intoArm*(1-smooth(y,1410,1490));
      const collar=smooth(x,72,160)*smooth(y,1260,1440)*(1-arm);
      if(y>1420&&x<94){
        const fade=1-smooth(y,1463,1490);
        bind(chest,neck,smooth(y,1420,1520)*(1-smooth(x,64,94)),side.collar,collar*fade);
      }
      else bind(chest,side.upper,arm,side.collar,collar*(1-smooth(y,1463,1490)));
    }else if(y>1390)bind(chest,neck,smooth(y,1420,1520));
    else if(y>1100)bind(waist,chest,smooth(y,1100,1215));
    else if(part==='leg'&&y>655)bind(side.thigh);
    else if(part==='core'&&y<985)bind(pelvis);
    else if(y>=985)bind(pelvis,waist,smooth(y,985,1100));
    else if(y>655){
      const inset=74*smooth(y,789,939);
      const leg=smooth(x,0,5+inset)*(1-smooth(y,804+17*smooth(z,-72,65),985));
      bind(pelvis,side.thigh,leg);
    }else if(y>260)bind(side.thigh,side.knee,1-smooth(y,403,584));
    else if(z>83)bind(side.heel,side.toe,smooth(z+.14*(x-151),104,158));
    else bind(side.knee,side.heel,1-smooth(y-.15*z,35,129));
  }
  const Attribute=pile?T.InstancedBufferAttribute:T.BufferAttribute;
  geometry.setAttribute('joints04',new Attribute(indices,3));
  geometry.setAttribute('blend04',new Attribute(coefficients,2));
}
