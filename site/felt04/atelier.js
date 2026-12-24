import * as T from '../vendor/three.module.min.js';
import {form} from './hand-form.js';
import {dress} from './plush.js';
import {createCuff} from './mitten-cuff.js';

const $=key=>document.getElementById(key);
const view=$('view'),renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
renderer.setClearColor(0,0);
view.append(renderer.domElement);
const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,1,3000);
const model=new T.Group(),humerus=new T.Bone(),radius=new T.Bone();
scene.add(model);model.add(humerus);humerus.add(radius);
const uniforms={bend:{value:0},clay:{value:false},covered:{value:true}};
const state={angle:'full',pose:'ease',surface:'wool',bend:38,cover:true};
const sleeve=createCuff();
const upper=dress(form('upper'),0,uniforms);
const fuzz=dress(sleeve.children[0].geometry,2,uniforms);
fuzz.children[0].visible=false;
humerus.add(upper,sleeve,fuzz);
let lower,zoom=1,pitch=0,yaw=0;
function changeHand(){
  if(lower){
    radius.remove(lower);
    lower.children.forEach(m=>{m.material.dispose();m.geometry.dispose();});
  }
  lower=dress(form('lower',state.pose),1,uniforms);
  radius.add(lower);
}
changeHand();
scene.add(new T.HemisphereLight(0xfff9f0,0xf4c7ae,1.3));
const key=new T.DirectionalLight(0xfff6e6,2.05),rim=new T.DirectionalLight(0xfff9f5,1.6);
key.position.set(-.38,.82,.56);rim.position.set(.38,.88,-.31);scene.add(key,rim);
const rad=Math.PI/180;
function draw(){
  const w=view.clientWidth,h=view.clientHeight;
  if(!w||!h)return;
  const clay=state.surface==='clay';
  uniforms.clay.value=clay;
  sleeve.visible=fuzz.visible=uniforms.covered.value=state.cover;
  for(const part of [upper,lower,fuzz])part.children.forEach((m,i)=>{if(i)m.visible=!clay;});
  const full=state.angle==='full',bend=state.bend*rad;
  radius.rotation.z=uniforms.bend.value=bend;
  // Rotate the camera around the hand, independently of elbow flexion.
  humerus.rotation.z=-bend;
  const roll=full?.23+bend*.58:state.angle==='side'?-.13:state.angle==='back'?-.29:.31;
  const twist=full?-.18:state.angle==='side'?-1.4:state.angle==='back'?Math.PI:0;
  model.quaternion.setFromEuler(new T.Euler(pitch,yaw,0,'YXZ'))
    .multiply(new T.Quaternion().setFromEuler(new T.Euler(twist,0,roll,'ZXY')));
  model.updateMatrixWorld(true);
  const box=new T.Box3(),v=new T.Vector3();
  for(const mesh of full?[...(state.cover?[sleeve.children[0]]:[]),upper.children[0],lower.children[0]]:[lower.children[0]]){
    const a=mesh.geometry.attributes.position;
    for(let i=0;i<a.count;i+=7){
      v.fromBufferAttribute(a,i);
      if(full||v.x>188)box.expandByPoint(v.applyMatrix4(mesh.matrixWorld));
    }
  }
  const size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
  const hw=Math.max(size.x,size.y*w/h)*(full?.592:.648)/zoom,hh=hw*h/w;
  camera.position.copy(center);camera.position.z=1400;
  Object.assign(camera,{left:-hw,right:hw,top:hh,bottom:-hh});
  camera.updateProjectionMatrix();
  renderer.render(scene,camera);
}
function resize(){
  renderer.setPixelRatio(Math.min(2,Math.max(1,2200/view.clientWidth)));
  renderer.setSize(view.clientWidth,view.clientHeight,false);
  draw();
}
function reset(){pitch=yaw=0;zoom=1;draw();}
function set(patch){
  if(patch.angle && patch.angle!==state.angle){pitch=yaw=0;zoom=1;}
  const old=state.pose;
  Object.assign(state,patch);
  if(old!==state.pose)changeHand();
  for(const k of ['pose','angle','surface'])for(const b of $(k).children){
    b.classList.toggle('on',b.value===state[k]);
    b.setAttribute('aria-pressed',String(b.value===state[k]));
  }
  $('cover').textContent=state.cover?'隐藏短袖':'显示短袖';
  $('cover').setAttribute('aria-pressed',String(state.cover));
  $('degree').textContent=state.bend+'°';
  $('bend').value=state.bend;
  draw();
}
for(const k of ['pose','angle','surface'])for(const b of $(k).children)b.onclick=()=>set({[k]:b.value});
$('bend').oninput=e=>set({bend:Number(e.target.value),angle:'full'});
$('reset').onclick=reset;
$('cover').onclick=()=>set({cover:!state.cover,angle:'full'});
const canvas=renderer.domElement;
let drag,frame;
function queue(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,pitch,yaw];};
canvas.onpointermove=e=>{
  if(!drag)return;
  pitch=drag[2]+(e.clientY-drag[1])*.007;
  yaw=drag[3]+(e.clientX-drag[0])*.007;
  queue();
};
canvas.onlostpointercapture=()=>{drag=null;};
canvas.onwheel=e=>{e.preventDefault();zoom=T.MathUtils.clamp(zoom*Math.exp(-e.deltaY*.001),.65,3.5);queue();};
new ResizeObserver(resize).observe(view);
resize();set({});
$('status').hidden=true;
window.handStudy={set,state,reset};
