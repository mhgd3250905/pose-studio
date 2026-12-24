import * as T from 'three';
const costume=new URLSearchParams(location.search).get('costume')==='1';

const $=s=>document.getElementById(s);
const stage=$('stage');
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
renderer.setClearColor(0,0);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
renderer.shadowMap.autoUpdate=false;
renderer.shadowMap.needsUpdate=true;
stage.append(renderer.domElement);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(18,1,.05,20);
if(costume){
  document.querySelector('h1').lastChild.textContent='毛毡人偶';
  document.title='Next 04 · 毛毡人偶';
  document.querySelector('[value=feet]').textContent='裤脚与鞋';
}else stage.classList.add('plain');
const segmented=!costume&&new URLSearchParams(location.search).get('joints')==='split';
const hips=segmented||(!costume&&new URLSearchParams(location.search).get('hip')==='split');
const split=hips||(!costume&&new URLSearchParams(location.search).get('shoulder')==='split');
if(split){
  const title=segmented?'全身关节试验':hips?'髋部分件试验':'肩部分件试验';
  document.title='Next 04 · '+title;
  document.querySelector('h1').lastChild.textContent=title;
}
const model=costume?(await import('./figure.js')).figure():(await import('./study.js')).study(split,hips,
  segmented?(await import('./segments.js')).segments:null);
scene.add(model);
const sky=new T.HemisphereLight(0xfffbf7,0xffe4d3,1.25);
const key=new T.DirectionalLight(0xfff7ef,1.95),rim=new T.DirectionalLight(0xffedd3,2.16);
key.position.set(-2,4,2.85);key.target.position.set(0,1,0);
key.castShadow=true;
key.shadow.mapSize.set(2048,2048);
Object.assign(key.shadow.camera,{left:-1.05,right:1.05,top:1.1,bottom:-1.1,near:1,far:8});
key.shadow.camera.updateProjectionMatrix();
key.shadow.normalBias=.002;
key.shadow.bias=-.00014;
key.shadow.radius=6;
rim.position.set(2.2,2.8,-2.6);
if(!costume){
  sky.color.set(0xeaf1ff);sky.groundColor.set(0xf9dfca);
  sky.intensity=1.08;
  key.position.set(-3.7,4.25,3.6);
  key.intensity=2.12;
  key.shadow.intensity=.32;
  rim.position.set(2.6,2.3,-3.2);
  rim.intensity=2.12;
}
scene.add(sky,key,key.target,rim);
const floor=new T.Mesh(new T.PlaneGeometry(6,6),new T.ShadowMaterial({opacity:.062,color:0x5a3c2a}));
floor.rotation.x=-Math.PI/2;
floor.receiveShadow=true;
scene.add(floor);
const patches=[];
function shadow(x,z,w,d,a,tilt=0){
  const g=new T.PlaneGeometry(w,d);
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{dim:{value:a}},
    vertexShader:'varying vec2 st;void main(){st=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 st;uniform float dim;void main(){gl_FragColor=vec4(.20,.10,.035,dim*max(0.,exp(-4.*dot(st,st))-.02));}'});
  const mesh=new T.Mesh(g,m);
  mesh.rotation.set(-Math.PI/2,tilt,0,'YXZ');mesh.position.set(x,.0002,z);scene.add(mesh);
  if(x!==.02)patches.push({mesh,x,z,tilt,a});
}
shadow(.02,.01,1.12,.92,.21);
for(const s of [-1,1]){
  if(!costume){
    shadow(s*.14,.059,.38,.7,.38,s*.16);
    shadow(s*.14,.058,.183,.57,.76,s*.16);
    shadow(s*.151,.143,.165,.236,.81,s*.16);
    shadow(s*.13,-.016,.142,.176,.72,s*.16);
    continue;
  }
  shadow(s*.16,.064,.42,.72,.32,s*.17);
  shadow(s*.16,.064,.214,.58,.71,s*.17);
  shadow(s*.17,.145,.183,.235,.72,s*.17);
  shadow(s*.143,-.003,.177,.229,.65,s*.17);
}
const frames={hip:[0,.91,0,.57,.69],shoulder:[.164,1.375,0,.47,.57],full:[0,.897,0,1.998,.78],bust:[0,1.47,0,.767,.79],legs:[0,.659,0,1.18,.65],hand:[.222,1.012,0,.794,.51],feet:[0,.202,.03,.5,.69]};
if(!costume){
  frames.full=[0,.884,0,1.965,.78];
  frames.bust=[0,1.449,0,.771,.81];
  frames.feet=[0,.12,.056,.35,.565];
}
let editor;
function updateShadows(rig,settled){
  // Keep raised hands and extended legs in frame after editing, without
  // moving the control under the pointer during a rotation.
  if(hips){
    const {x,y,z}=rig.byName.pelvis.world;
    frames.hip=[x,y-.033,z,.57,.69];
    frames.legs=[x,y*.58,z,y+.31,.72];
    frames.bust[1]=y+.516;
  }
  if(settled){
    let top=hips?0:1.78,bottom=0,radius=.35;
    for(const j of rig.joints){
      const v=j.world;
      const pad=j.id==='head'?.22:j.finger?.045:.092;
      top=Math.max(top,v.y+pad);
      bottom=Math.min(bottom,v.y-pad);
      radius=Math.max(radius,Math.hypot(v.x,v.z)+pad);
    }
    frames.full=[0,(top+bottom)*.5,0,(top-bottom)*1.106,2.22*radius];
  }
  renderer.shadowMap.needsUpdate=true;
  for(const {mesh,x,z,tilt,a} of patches){
    const foot=rig.sides[Number(x>0)].heel;
    const q=rig.rotations[foot.index];
    const p=new T.Vector3(x,0,z).sub(foot.rest.clone().multiplyScalar(.001)).applyQuaternion(q).add(foot.world);
    const dir=new T.Vector3(0,0,1).applyQuaternion(q);
    mesh.position.set(p.x,.0002,p.z);mesh.rotation.y=tilt+Math.atan2(dir.x,dir.z);
    mesh.material.uniforms.dim.value=a*(1-T.MathUtils.smoothstep(p.y,0,.16));
  }
}
function updateFrame(point,span,turn){
  frames.detail=[point.x,point.y,point.z,span,span*.8];
  show('detail',turn??yaw,turn==null?pitch:0);
}
let view='full',yaw=0,pitch=0,zoom=1,compare=false;
function renderView(degrees){
  const [x,y,z,height,width]=frames[view],a=degrees*Math.PI/180;
  const target=new T.Vector3(x,y,z);
  const dist=6.5;
  const v=Math.max(width/camera.aspect,height)/zoom;
  camera.fov=2*Math.atan(v/(2*dist))*180/Math.PI;
  camera.position.set(dist*Math.sin(a)*Math.cos(pitch),dist*Math.sin(pitch),dist*Math.cos(a)*Math.cos(pitch));
  camera.position.add(target);camera.lookAt(target);camera.updateProjectionMatrix();
  renderer.render(scene,camera);
}
function draw(){
  const w=stage.clientWidth,h=stage.clientHeight;
  editor?.before(compare,view);
  floor.visible=!compare;
  if(compare){
    const cell=w/3;
    camera.aspect=cell/h;
    renderer.setScissorTest(true);
    for(const [i,turn] of (costume?[0,32,180]:[0,90,180]).entries()){
      renderer.setScissor(cell*i,0,cell,h);
      renderer.setViewport(cell*i,0,cell,h);
      renderView(turn);
    }
    renderer.setScissorTest(false);
  }else{
    camera.aspect=w/h;
    renderer.setViewport(0,0,w,h);
    renderView(yaw);
    editor?.project();
  }
  for(const b of $('angles').children)b.setAttribute('aria-pressed',String(compare?b.value==='all':Math.abs((yaw-Number(b.value))%360)<.1));
  for(const b of $('views').children)b.setAttribute('aria-pressed',String(b.value===view));
}
function resize(){
  const w=stage.clientWidth,h=stage.clientHeight;
  camera.aspect=w/h;
  renderer.setPixelRatio(Math.max(1,Math.min(2,2300/Math.max(w,h))));
  renderer.setSize(w,h,false);draw();
}
function show(frame='full',turn=0,tilt=0,scale=1){
  compare=turn==='all';
  view=compare?'full':frame;yaw=compare?0:turn;pitch=tilt;zoom=scale;draw();
}
for(const b of $('angles').children)b.onclick=()=>show(view,b.value==='all'?'all':Number(b.value));
for(const b of $('views').children)b.onclick=()=>show(b.value,b.value==='hand'?55:b.value==='feet'?26:0,b.value==='feet'?.31:0);
const canvas=renderer.domElement;
$('reset').onclick=canvas.ondblclick=()=>show();
let drag,frame;
function queue(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,pitch,yaw];};
canvas.onpointermove=e=>{
  if(!drag||editor?.dragging)return;
  compare=false;
  pitch=T.MathUtils.clamp(drag[2]+(e.clientY-drag[1])*.005,-.28,1.1);
  yaw=drag[3]-(e.clientX-drag[0])*.4;queue();
};
canvas.onpointerup=canvas.onlostpointercapture=()=>{drag=null;};
canvas.onwheel=e=>{e.preventDefault();compare=false;zoom=T.MathUtils.clamp(zoom*Math.exp(-e.deltaY*.001),.72,4.2);queue();};
if(!costume){
  const edit=$('edit');edit.hidden=false;
  edit.onclick=async()=>{
    edit.disabled=true;
    try{
      if(!editor){
        const {makeEditor}=await import('./rig-editor.js');
        const shoulderView=()=>show('shoulder',yaw,pitch,view==='shoulder'?zoom:1);
        editor=makeEditor({scene,camera,model,canvas,queue,show,updateFrame,updateShadows,shoulderView,hipView:()=>show('hip',yaw,pitch)});
      }
      if(compare)show();
      editor.toggle(!editor.editing);
      if(editor.editing)drag=null;

      resize();
    }finally{edit.disabled=false;}
  };
  if(segmented||new URLSearchParams(location.search).get('rig')==='1'){
    await edit.onclick();
    if(segmented){
      const pose=new URLSearchParams(location.search).get('pose');
      if(pose==='squat'){
        editor.hip(4,false);
        show('hip',90,0,1.23);
      }else if(pose==='extend')editor.study(0,false);
      else editor.hip(0,false);
    }
    else if(hips){
      const side=new URLSearchParams(location.search).get('pose')==='side';
      editor.hip(side?2:1,false);
      if(side)show('hip');
    }else if(split)editor.shoulder(81,false);
  }
}
new ResizeObserver(resize).observe(stage);
resize();
$('wait').hidden=true;
window.standing04={show};
