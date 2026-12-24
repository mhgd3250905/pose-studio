import * as T from 'three';
import {portrait} from './portrait.js';
import {pullover} from './pullover.js';
import {trousers} from './trousers.js';
import {sneakers} from './sneakers.js';
import {form} from './hand-form.js';
import {dress,surfacePile} from './plush.js';
import {fabric} from './fabric.js';

const V=T.Vector3;
function neckline(){
  const profile=[[1404,0],[1412,68],[1438,64],[1460,59],[1481,55],[1500,51],[1518,49],[1540,48],[1566,49],[1590,53],[1620,53],[1634,0]];
  const g=new T.LatheGeometry(profile.map(([y,r])=>new T.Vector2(r,y)),88);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const y=p.getY(i);
    p.setZ(i,p.getZ(i)*.92+(y-1500)*.088);
  }
  g.computeVertexNormals();
  const m=new T.Mesh(g,new T.MeshStandardMaterial({color:0xedac6d}));
  m.name='Neck';
  return m;
}

function orient(start,end,angle){
  const x=end.clone().sub(start).normalize();
  const y=new V(-Math.sin(angle),0,Math.cos(angle));
  const z=new V().crossVectors(x,y).normalize();
  y.crossVectors(z,x);
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
}

// Reuse the study's profiles, five articulated digit chains and curved pile.
// The arm's local +X is longitudinal, with the thumb along +Y.
function arms(){
  const both=new T.Group();
  const shoulder=new V(191,1406,0),elbow=new V(233,1132,-23),wrist=new V(252,893,21);
  const uniforms={bend:{value:.19},clay:{value:false},covered:{value:true}};
  // Keep the closed shoulder cap inside the tailored sleeve.
  const shell=form('upper'),p=shell.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i);
    if(x<-134)p.setX(i,-134+(x+134)*.34);
  }
  const upper=dress(shell,0,uniforms);
  const lower=dress(form('lower','ease'),1,uniforms);
  upper.scale.x=shoulder.distanceTo(elbow)/252;
  lower.scale.x=wrist.distanceTo(elbow)/228;
  upper.quaternion.copy(orient(shoulder,elbow,.36));
  lower.quaternion.copy(orient(elbow,wrist,.65));
  upper.position.copy(elbow);lower.position.copy(elbow);
  upper.children[0].castShadow=lower.children[0].castShadow=true;
  const arm=new T.Group();
  arm.add(upper,lower);
  const opposite=arm.clone();
  opposite.children[1].quaternion.copy(orient(elbow,new V(248,894,29),.54));
  opposite.scale.x=-1;
  both.add(arm,opposite);
  return both;
}

const pileSettings={
  Cotton:[4.72,.59],'Trouser shell':[4.46,.52],'Rolled cuff':[2.75,.36],
  'Felt04.Face':[1.88,1.17],'Felt04.Ear':[1.5,.6],Neck:[1.82,.72],
  'Felt04.Hair':[2.12,.48],'Felt04.KnitYarn':[3.4,.54],'Felt04.CuffYarn':[2.6,.45],
  'Felt04.Socks':[1.43,.33],'Felt04.Canvas':[1.24,.26],
};
function contacts(m){
  const {position:p}=m.geometry.attributes;
  const c=new T.Float32BufferAttribute(new Float32Array(3*p.count),3);
  const smooth=T.MathUtils.smoothstep;
  for(let i=0;i<p.count;i++){
    const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i);
    let light=1;
    if(m.name==='Cotton'){
      light-=.21*Math.exp(-((x*x+z*z)/6800))*smooth(y,1360,1470);
      light-=.35*Math.exp(-(((x-159)/28)**2+((y-1290)/66)**2+(z/77)**2));
    }else if(m.name==='Neck'){
      light-=.43*smooth(y,1492,1548);
      light-=.28*(1-smooth(y,1454,1486));
    }else if(m.name==='Trouser shell'){
      light-=.52*smooth(y,920,978)+.28*(1-smooth(y,197,220));
      light-=.43*(1-smooth(x,0,62))*smooth(y,680,790)*(1-smooth(y,820,875));
    }else if(m.name==='Felt04.Socks'){
      light-=.36*smooth(y,119,157);
    }
    c.setXYZ(i,light,light,light);
  }
  m.geometry.setAttribute('color',c);
  m.material.vertexColors=true;
}
function finish(group,loft){
  for(const m of group.getObjectsByProperty('isMesh',true)){
    m.castShadow=m.receiveShadow=true;
    if(m.userData.noFuzz)continue;
    const mat=fabric(m.material.color,loft);
    mat.side=m.material.side;
    mat.vertexColors=m.material.vertexColors;
    m.material=mat;
    if(['Cotton','Neck','Trouser shell','Felt04.Socks'].includes(m.name))contacts(m);
    const spec=pileSettings[m.name];
    if(spec && m.geometry.index)m.add(surfacePile(m,...spec));
  }
}
export function figure(){
  const model=new T.Group();
  model.name='Next04.Standing';
  const top=pullover(),bottom=trousers(),face=portrait(),shoes=sneakers(),neck=neckline();
  face.position.set(0,-25,9);
  finish(top,.64);finish(bottom,.73);finish(face,.51);finish(shoes,.51);finish(neck,.46);
  model.add(top,bottom,face,shoes,neck,arms());
  model.scale.setScalar(.001);
  return model;
}
