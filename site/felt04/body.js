import {createTee} from './tee.js';
import {createArm} from './arms.js';
import * as T from 'three';
import {createHead} from './head.js';
import {createShoe} from './shoe.js';
import {fabric,flock,fleece} from './fabric.js';

// A ring describes distance along the bone, width and depth radii, in mm.
// Rounded ends overlap inside the stuffing. No shared crotch or armpit faces.
const up=new T.Vector3(0,1,0);
const N=48;
function loft(rows, material, irregular=0) {
  const p=[], indices=[];
  for(const [i,[h,rx,rz=rx]] of rows.entries()) {
    for(let j=0;j<N;j++) {
      const a=j*2*Math.PI/N;
      const f=irregular*(.55*Math.sin(a*4+h*.019)+.35*Math.cos(a*7-h*.009)+.15*Math.sin(a*13+h*.023));
      const r=1+.022*f;
      p.push(rx*r*Math.sin(a)/1000,(h+f*4)/1000,rz*r*Math.cos(a)/1000);
      if(i){
        const b=(i-1)*N+j, c=(i-1)*N+(j+1)%N;
        indices.push(b,c,c+N,b,c+N,b+N);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return new T.Mesh(g,material);
}
export function buildPuppet({bones,scene,pickSet,JIDX}) {
  const doll=new T.Group();
  doll.name='Felt04';
  scene.add(doll);
  const skin=fabric(0xf2b175);
  const denim=fabric(0x343651,1.25), cuff=fabric(0x53536a), sock=fabric(0xf6dfc1);
  const bindings=[];
  function bind(object,id,axis) {
    const align=axis?new T.Quaternion().setFromUnitVectors(up,axis.clone().normalize()):new T.Quaternion();
    doll.add(object);
    object.traverse(m=>{
      if(!m.isMesh)return;
      m.castShadow=m.receiveShadow=true;
      m.geometry.setAttribute('pickJ',new T.BufferAttribute(new Float32Array(m.geometry.attributes.position.count).fill(JIDX[id]),1));
      pickSet.add(m);
    });
    bindings.push({object,bone:bones[id],align});
    return object;
  }
  function part(id,end,mat,profile,noise=0){
    const o=loft(profile,mat,noise);
    o.name='Felt04.'+id;
    bind(o,id,bones[end].position);
    if(mat===denim||mat===cuff){
      flock(o,39000,.009);
      fleece(o,.0065);
    } else flock(o,35000,.0045);
    return o;
  }
  const head=bind(createHead(fabric),'head');
  head.scale.setScalar(1.075);
  for(const m of head.getObjectsByProperty('isMesh',true)) {
    if(m.scale.x!==1 || m.geometry.attributes.position.count<600)continue;
    if(m.name==='Felt04.Face'){
      flock(m,44000,.0025);
      fleece(m,.0019);
    }else flock(m,46000,.0055);
  }
  part('neck','head',skin,[[-60,0],[-43,59],[0,63],[54,57],[94,54],[120,47],[135,0]]);
  const hips=loft([[-123,0],[-110,49,22],[-90,108,49],[-61,150,83],[-29,168,98],[-10,170,105],[18,163,103],[51,144,93],[60,0]],denim,.6);
  bind(hips,'pelvis');
  flock(hips,35000,.008);
  fleece(hips,.006);

  const shirt=createTee(bones,JIDX);
  fleece(shirt.mesh,.007);
  const comb=flock(shirt.mesh,49000,.009);
  pickSet.add(shirt.mesh); doll.add(shirt.mesh);
  const arms=[];
  for(const side of ['left','right']) {
    const arm=createArm(side,bones,JIDX);
    arms.push(arm);
    pickSet.add(arm.mesh); doll.add(arm.mesh);
    const thigh=side+'Thigh',shin=side+'Shin',foot=side+'Foot';
    part(thigh,shin,denim,[[-98,0],[-83,51],[-62,75,85],[-25,90,98],[24,102,110],[69,107,113],[121,105,112],[183,103,108],
      [238,98],[296,93],[335,89],[351,91],[364,90],[379,86],[402,85],[422,83],[433,80],[456,69],[476,50],[488,31],[494,0]],1.4);
    part(shin,foot,denim,[[-80,0],[-75,29],[-62,51],[-40,70],[-17,78],[9,82],[41,81],[61,79],[77,82],[93,86],[112,85],[149,81],[191,79],[235,76],[262,75],[277,79],[292,82],[308,81],[322,76],[336,73],[356,63],[359,0]],1.55);
    part(shin,foot,cuff,[[308,67],[311,74],[318,80],[328,81],[353,79],[363,75],[367,69],[366,54],[360,46],[346,0]],.65);
    part(shin,foot,sock,[[320,0],[325,49],[361,46],[396,44],[428,41],[440,0]]);
    bind(createShoe(fabric,side),foot);
  }
  const aux=new T.Vector3();
  function update(){
    for(const {object,bone,align} of bindings) {
      object.position.setFromMatrixPosition(bone.matrixWorld);
      object.quaternion.setFromRotationMatrix(bone.matrixWorld).multiply(align);
    }
    head.position.lerp(aux.setFromMatrixPosition(bones.neck.matrixWorld),.205);
    shirt.update();
    comb();
    for(const arm of arms)arm.update();
    doll.updateMatrixWorld(true);
  }
  return {doll,update};
}
