import * as T from '../vendor/three.module.min.js';

// All measurements in millimetres. The same two bones, sampling pattern,
// lighting and outer profile are used on both sides of the experiment.
const upper=257, lower=228, pi=Math.PI;
const $=id=>document.getElementById(id);
const stage=$('stage'), frames=[...document.querySelectorAll('.frame')];
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
stage.append(renderer.domElement);
renderer.setClearColor(0,0);
renderer.autoClear=false;
const camera=new T.OrthographicCamera(-1,1,1,-1,1,2600);
camera.position.set(0,0,1250);
const skin=0xe8a566;
const V=T.Vector3;
const profiles=[
  [[0,40],[24,40.5],[75,43],[132,46],[205,48],[257,49]],
  [[0,40],[24,41.5],[58,43],[90,42],[120,39],[160,34],[206,27],[228,25]]
];
function profile(side,s){
  const table=profiles[side],end=table.at(-1)[0];
  const cap=s<0?s:s>end?s-end:0;
  if(cap){
    const x=s<0?0:end,r=s<0?40:table.at(-1)[1];
    return [x,r*Math.sin(cap/r),r*Math.cos(cap/r)];
  }
  const j=Math.max(1,table.findIndex(([x])=>x>=s));
  const [x,r]=table[j-1],[y,q]=table[j];
  return [s,0,r+(q-r)*(s-x)/(y-x)];
}
function makeCore(side,fraction){
  const table=profiles[side], end=table.at(-1)[0];
  const shape=[];
  for(let i=-12;i<0;i++)shape.push(profile(side,i*40*pi/24));
  for(const [x,r] of table)shape.push([x,0,r]);
  for(let i=1;i<=12;i++)shape.push(profile(side,end+i*table.at(-1)[1]*pi/24));
  const curve=shape.map(([x,d,r])=>new T.Vector2(fraction*r,x+fraction*d));
  const g=new T.LatheGeometry(curve,64);
  g.rotateZ(-pi/2);
  return new T.Mesh(g,new T.MeshStandardMaterial({color:skin,roughness:1}));
}

// Each strand is a tapered, curved ribbon with a real root on the inner
// surface. Its outer end reaches the nominal radius with a small length spread.
// No hidden solid mesh under the tips. No joint corrective or collision pass.
function fibres(side,fraction){
  const count=side?69000:79000;
  let seed=293+side;
  const rnd=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const geometry=new T.InstancedBufferGeometry();
  const pts=[],idx=[];
  for(let k=0;k<=4;k++){
    pts.push(-1,k/4,0,1,k/4,0);
    if(k){const i=2*k;idx.push(i-2,i-1,i,i-1,i+1,i);}
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  geometry.setIndex(idx);
  const root=[],delta=[],wave=[],shade=[];
  const table=profiles[side],length=table.at(-1)[0],last=table.at(-1)[1];
  for(let i=0;i<count;i++){
    const a=rnd()*2*pi,ca=Math.cos(a),sa=Math.sin(a);
    // Sample caps by axial area, not by latitude.
    let s=rnd()*(length+40+last)-40;
    if(s<0)s=40*Math.asin(s/40);
    if(s>length)s=length+last*Math.asin((s-length)/last);
    const [x,d,r]=profile(side,s);
    const rad=Math.hypot(d,r);
    const n=new V(d,ca*r,sa*r).normalize();
    const u=new V(0,-sa,ca),v=new V().crossVectors(n,u);
    const base=new V(x,0,0).addScaledVector(n,rad*fraction);
    const tuft=Math.sin(s*.38+Math.cos(a*16))*Math.sin(a*17+s*.13);
    const h=rad*(1-fraction);
    const reach=h*(.91+.18*rnd()+.048*tuft)+1.7*(rnd()-.5)+3*rnd()**18;
    const move=n.clone().multiplyScalar(reach);
    const tilt=.32*h+.9;
    move.addScaledVector(u,(rnd()-.5+.36*tuft)*tilt);
    move.addScaledVector(v,(rnd()-.62+.32*Math.sin(a*19+s*.31))*tilt);
    const bend=u.multiplyScalar((rnd()-.5)*tilt*.87).addScaledVector(v,(rnd()-.5)*tilt*.87);
    root.push(...base.toArray());delta.push(...move.toArray());wave.push(...bend.toArray());
    shade.push(.27+.39*rnd(),.8+.34*rnd()+.04*tuft,2*pi*rnd());
  }
  for(const [name,values] of Object.entries({root,delta,wave,shade}))
    geometry.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(values),3));
  geometry.instanceCount=count;
  const mat=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{tint:{value:new T.Color(skin)}},
    vertexShader:`
      attribute vec3 root,delta,wave,shade;
      varying vec3 dye;
      uniform vec3 tint;
      void main(){
        float t=position.y;
        vec3 p=root+delta*t+wave*(sin(3.14159*t)+.21*sin(6.28318*t+shade.z)*sin(3.14159*t));
        vec3 n=normalize(normalMatrix*normalize(delta));
        vec3 tangent=normalMatrix*(delta+wave*3.14159*cos(3.14159*t));
        vec3 shift=vec3(normalize(vec2(-tangent.y,tangent.x)+.00001),0.);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        mv.xyz+=shift*position.x*shade.x*(1.-.96*t*t);
        gl_Position=projectionMatrix*mv;
        float sun=dot(n,normalize(vec3(-.4,.85,.66)));
        float fill=dot(n,normalize(vec3(.7,.25,-.5)));
        float L=.52+.56*max(0.,sun)+.42*max(0.,fill);
        dye=tint*shade.y*L*(.56+.58*t)+vec3(.065,.047,.03)*t*t;
      }`,
    fragmentShader:`
      varying vec3 dye;
      void main(){
        gl_FragColor=vec4(dye,1.);
        #include <colorspace_fragment>
      }`
  });
  const m=new T.Mesh(geometry,mat);m.frustumCulled=false;
  return m;
}

function ellipsoid(parent,mat,pos,size,angle=0){
  const mesh=new T.Mesh(new T.SphereGeometry(1,32,20),mat);
  mesh.position.set(...pos);mesh.scale.set(...size);mesh.rotation.z=angle;
  parent.add(mesh);
  return mesh;
}
function finish(arm,wrist){
  const cream=new T.MeshStandardMaterial({color:0xffeed2,roughness:1});
  const trim=new T.MeshStandardMaterial({color:0xb34931,roughness:1});
  const hand=new T.MeshStandardMaterial({color:skin,roughness:1});
  const sleeve=new T.Mesh(new T.LatheGeometry([[0,177],[52,177],[58,174],[62,176],[64,181],[64,187],[62,191],
    [61,199],[63,221],[63,242],[62,259],[58,276],[49,292],[37,304],[21,311],[0,314]].map(([x,y])=>new T.Vector2(x,y)),64),cream);
  sleeve.rotation.z=-pi/2;arm.add(sleeve);
  for(const x of [192,197]){
    const band=new T.Mesh(new T.TorusGeometry(61.6,1.5,10,64),trim);
    band.rotation.y=pi/2;band.position.x=x;arm.add(band);
  }
  // Relaxed hand with staggered fingertips and a separate opposed thumb.
  wrist.rotation.x=-1.07;
  ellipsoid(wrist,hand,[35,0,0],[58,23,37]);
  for(let i=0;i<4;i++){
    const z=23-i*15,len=[34,39,36,28][i];
    ellipsoid(wrist,hand,[72+len*.54,-2,z],[len*.95,10,9.3],-.12);
    ellipsoid(wrist,hand,[72+len*1.57,-10,z],[len*.61,8.5,8.4],-.45);
  }
  const thumb=ellipsoid(wrist,hand,[48,1,34],[36,14,14],.06);
  thumb.rotation.y=-.54;
  ellipsoid(wrist,hand,[79,-1,50],[22,11,11],-.22);
}

function specimen(fraction){
  const scene=new T.Scene();
  scene.add(new T.HemisphereLight(0xfff8ef,0xd6b595,1.55));
  const key=new T.DirectionalLight(0xfffbf0,2.04);key.position.set(-4,8,6);scene.add(key);
  const pivot=new T.Group(), shoulder=new T.Bone(),elbow=new T.Bone(),wrist=new T.Bone();
  scene.add(pivot);pivot.add(shoulder);shoulder.add(elbow);elbow.add(wrist);
  shoulder.position.x=-upper;elbow.position.x=upper;wrist.position.x=lower;
  const sleeve=new T.Group();sleeve.position.x=upper;sleeve.rotation.y=pi;shoulder.add(sleeve);
  const strands=[],cores=[];
  for(const [i,parent] of [sleeve,elbow].entries()){
    const core=makeCore(i,fraction),hair=fibres(i,fraction);
    parent.add(core,hair);cores.push(core);strands.push(hair);
  }
  const cuff=new T.Group(),palm=new T.Group();sleeve.add(cuff);wrist.add(palm);
  finish(cuff,palm);
  const guide=new T.Line(new T.BufferGeometry().setFromPoints([new V(),new V(1,0,0)]),
    new T.LineBasicMaterial({color:0x742916,depthTest:false,depthWrite:false}));
  guide.renderOrder=4;
  pivot.add(guide);
  for(const x of [0,1]){
    const mark=ellipsoid(pivot,new T.MeshBasicMaterial({color:0x742916,depthTest:false,depthWrite:false}),[0,0,0],[3.5,3.5,3.5]);
    mark.renderOrder=5;
    guide.userData[x]=mark;
  }
  return {scene,pivot,elbow,strands,cores,cuff,palm,guide,fraction};
}
// Along the inner bisector, a point t mm from the hinge projects s mm
// along each shaft and d mm perpendicular to it. Use the nominal lathe radii.
function overlap(angle,fraction){
  let lo=0,hi=lower;
  for(let i=0;i<24;i++){
    const t=(lo+hi)/2,s=t*Math.sin(angle/2),d=t*Math.cos(angle/2);
    if(d<=fraction*Math.min(profile(0,s)[2],profile(1,s)[2]))lo=t;
    else hi=t;
  }
  return lo;
}
const samples=[specimen(.95),specimen(.45)];
const ui={angle:150,zoom:false,core:false,yaw:0,pitch:0};
let boxes=[];
function resize(){
  const rect=stage.getBoundingClientRect();
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.setSize(rect.width,rect.height,false);
  boxes=frames.map(f=>{const r=f.getBoundingClientRect();return [r.left-rect.left,rect.bottom-r.bottom,r.width,r.height];});
  draw();
}
function draw(){
  const a=ui.angle*pi/180;
  const right=Math.max(50,365*Math.cos(a)+34),left=Math.min(-298,365*Math.cos(a)-34);
  const mid=(left+right)/2,top=365*Math.sin(a);
  const target=ui.zoom?new V(0,12,0):new V(mid,top*.465,0);
  const rot=new T.Quaternion().setFromEuler(new T.Euler(ui.pitch,ui.yaw,0));
  target.applyQuaternion(rot);
  renderer.setScissorTest(false);
  renderer.clear();
  renderer.setScissorTest(true);
  const lengths=[];
  samples.forEach(({scene,pivot,elbow,strands,cuff,palm,guide,fraction},i)=>{
    const [x,y,w,h]=boxes[i],aspect=w/h;
    const span=ui.zoom?206:Math.max(394,top+148,(right-left+46)/aspect);
    Object.assign(camera,{left:-span*aspect/2,right:span*aspect/2,top:span/2,bottom:-span/2});
    camera.updateProjectionMatrix();
    pivot.quaternion.copy(rot);pivot.position.copy(target).negate();
    elbow.rotation.z=a;
    cuff.visible=palm.visible=!ui.core;
    for(const hair of strands)hair.visible=!ui.core;
    const t=overlap(a,fraction);
    lengths.push(t);
    guide.visible=guide.userData[0].visible=guide.userData[1].visible=ui.core;
    guide.rotation.z=(pi+a)/2;
    guide.scale.x=t;
    guide.userData[1].position.set(-t*Math.sin(a/2),t*Math.cos(a/2),0);
    document.querySelectorAll('.readout strong')[i].textContent=t.toFixed(1)+' mm';
    renderer.setViewport(x,y,w,h);renderer.setScissor(x,y,w,h);
    renderer.render(scene,camera);
  });
  $('slider').value=ui.angle;
  document.querySelector('output').textContent=ui.angle+'°';
  $('measure').textContent='B 比 A 短 '+Math.round(100*(1-lengths[1]/lengths[0]))+'%';
  for(const el of document.querySelectorAll('[data-angle]'))el.setAttribute('aria-pressed',+el.dataset.angle===ui.angle);
  for(const id of ['zoom','core'])$(id).setAttribute('aria-pressed',ui[id]);
}
let playing=false,raf;
function stop(){playing=false;cancelAnimationFrame(raf);$('play').textContent='播放屈伸';}
function set(patch){stop();Object.assign(ui,patch);draw();}
$('slider').oninput=e=>set({angle:+e.target.value});
for(const angle of [0,45,90,120,150]){
  const btn=document.createElement('button');btn.textContent=angle+'°';btn.dataset.angle=angle;
  btn.onclick=()=>set({angle});document.querySelector('.angles').append(btn);
}
for(const id of ['zoom','core'])$(id).onclick=()=>set({[id]:!ui[id]});
$('reset').onclick=()=>set({pitch:0,yaw:0});
$('play').onclick=()=>{
  if(playing)return stop();
  playing=true;$('play').textContent='暂停屈伸';
  const start=performance.now(),phase=Math.acos(1-ui.angle/75);
  function tick(now){
    ui.angle=Math.round(75-75*Math.cos(phase+(now-start)*pi/3.6));
    draw();raf=requestAnimationFrame(tick);
  }
  raf=requestAnimationFrame(tick);
};
let drag;
stage.onpointerdown=e=>{stage.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,ui.yaw,ui.pitch];};
stage.onpointermove=e=>{
  if(!drag)return;
  ui.yaw=drag[2]+(e.clientX-drag[0])*.009;
  ui.pitch=drag[3]+(e.clientY-drag[1])*.009;
  draw();
};
stage.onlostpointercapture=()=>drag=null;
new ResizeObserver(resize).observe(stage);
resize();
window.armStudy={set,ui,renderer,samples};
