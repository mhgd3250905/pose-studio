import * as T from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { buildObjects, MAX_GLB_BYTES } from './world-objects.js';

const $ = id => document.getElementById(id);
const canvas = document.querySelector('canvas');
const renderer = new T.WebGLRenderer({ canvas, antialias:true, alpha:true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
const scene = new T.Scene(), camera = new T.PerspectiveCamera(32, 1, .01, 100);
const orbit = new OrbitControls(camera, canvas);
const draw = () => renderer.render(scene, camera);
orbit.addEventListener('change', draw);
scene.add(new T.HemisphereLight(0xfffaff, 0xc3cfe4, 2.1));
for (const [x,y,z,color,intensity] of [[3,5,4,0xfff5ed,3.8],[-4,2,2,0xc0d9ff,2],[-1,4,-3,0xffffff,4]]) {
  const light = new T.DirectionalLight(color, intensity);
  light.position.set(x,y,z);
  scene.add(light);
}

let model, helper, joints = [], materials = [], key, sequence = 0;
let mixer, clips = [], motion, playing = false, raf, lastTick, elapsed = 0, frames;
// Fixed framing for the metre-scale showcase clips. Both use a floor at Y=0.
const framing = () => motion?.name==='SixStep'
  ? {height:1.66, width:2.38, target:[-.045,.53,.49], tilt:.21}
  : motion?.name==='Flare' ? {height:2.12, width:2.8, target:[0,.82,0], tilt:.12} : null;
const gradient = document.createElement('canvas');
gradient.width = gradient.height = 128;
const ctx = gradient.getContext('2d');
const falloff = ctx.createRadialGradient(64,64,0,64,64,64);
falloff.addColorStop(0,'rgba(24,38,64,.28)');
falloff.addColorStop(1,'rgba(24,38,64,0)');
ctx.fillStyle = falloff;
ctx.fillRect(0,0,128,128);
const shadow = new T.Mesh(new T.PlaneGeometry(3.2,2.4),new T.MeshBasicMaterial({
  transparent:true,depthWrite:false,map:new T.CanvasTexture(gradient),
}));
shadow.rotation.x = -Math.PI/2;
shadow.visible = false;
scene.add(shadow);
const center = new T.Vector3(), bounds = new T.Vector3(), axes = ['X','Y','Z'];
const marker = new T.Mesh(new T.SphereGeometry(1,16,12),
  new T.MeshBasicMaterial({color:0xff7c18,depthTest:false,depthWrite:false,transparent:true}));
marker.visible = false;
marker.renderOrder = 20;
scene.add(marker);
const views = [...document.querySelectorAll('[data-view]')];
const clay = new T.MeshStandardMaterial({color:0x929292,roughness:.72});
let portraitBox;
const finishes = new Map();
function setFinish() {
  const plain = $('clay').checked;
  for (const [mesh,original] of finishes) {
    mesh.visible = original.visible && (!original.eye || $('expression').checked) && (!plain || original.shell);
    mesh.material = plain && original.shell ? clay : original.material;
  }
  draw();
}
$('clay').onchange=setFinish;
$('expression').onchange=setFinish;
$('portrait').onchange=()=>{
  const delta=camera.position.clone().sub(orbit.target);
  fit(T.MathUtils.radToDeg(Math.atan2(delta.x,delta.z)));
};
window.addEventListener('hashchange',()=>{
  if (!portraitBox || motion) return;
  $('portrait').checked=location.hash==='#head';
  $('portrait').onchange();
});
function fit(angle) {
  if (!model) return;
  const radians = T.MathUtils.degToRad(angle);
  const close=$('portrait').checked && portraitBox;
  const preset = close || framing();
  camera.fov=close ? 14 : 32;
  camera.updateProjectionMatrix();
  const height = preset ? Math.max(preset.height,preset.width/camera.aspect) :
    Math.max(bounds.y, Math.hypot(bounds.x,bounds.z) / camera.aspect);
  const distance = .62*height / Math.tan(T.MathUtils.degToRad(camera.fov/2)) + .4*bounds.z;
  if (preset) orbit.target.set(...preset.target);
  else orbit.target.copy(center);
  camera.position.set(Math.sin(radians),preset?.tilt ?? 0,Math.cos(radians)).multiplyScalar(distance).add(orbit.target);
  orbit.update();
  views.forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.view)===angle));
  draw();
}
views.forEach(b => b.onclick = () => fit(Number(b.dataset.view)));
orbit.addEventListener('start',()=>views.forEach(b=>b.removeAttribute('aria-pressed')));
new ResizeObserver(() => {
  const {clientWidth:w,clientHeight:h} = canvas;
  if (!w || !h) return;
  camera.aspect = w/h;
  camera.updateProjectionMatrix();
  renderer.setSize(w,h,false);
  const preset = views.find(b=>b.getAttribute('aria-pressed')==='true');
  if (preset) fit(Number(preset.dataset.view));
  else draw();
}).observe($('stage'));

function boneLabel(name, i) {
  const parts = {root:'整体', spine:'脊柱', head:'头部', neck:'颈部', clavicle:'锁骨', shoulder:'肩部',
    upperarm:'上臂', lowerarm:'前臂', wrist:'手腕', pelvis:'骨盆', upperleg:'大腿', lowerleg:'小腿',
    foot:'脚', toe:'脚趾', metacarpal:'掌骨', finger:'手指', hlp_sh:'肩辅助', hlp_el:'肘辅助',
    hlp_hip:'髋辅助', hlp_kn:'膝辅助'};
  const match = name.match(/^([a-z_]+?)([0-9-]*)(?:_([LR]))?$/);
  if (!match || !Object.hasOwn(parts,match[1])) return name || '关节 '+(i+1);
  const side = match[3]==='L' ? '左' : match[3]==='R' ? '右' : '';
  return side+parts[match[1]]+match[2]+' · '+name;
}
const selection = () => joints[$('joint').selectedIndex];
function update() {
  const current = selection();
  marker.visible = Boolean(current && $('rig').checked);
  if (marker.visible) current.bone.getWorldPosition(marker.position);
  axes.forEach((axis,i)=>{
    const value = current?.angles[i] ?? 0;
    $('axis'+axis).value = value;
    $('out'+axis).value = value+'°';
  });
  draw();
}
function apply(j) {
  const [x,y,z] = j.angles.map(T.MathUtils.degToRad);
  j.bone.quaternion.copy(j.rest).multiply(new T.Quaternion().setFromEuler(new T.Euler(x,y,z)));
}
function pause() {
  cancelAnimationFrame(raf);
  playing=false;
  $('play').textContent='播放';
}
function setMotion(clip) {
  pause();
  if (motion) {
    mixer.stopAllAction();
    mixer.uncacheRoot(mixer.getRoot());
  }
  motion=clip;
  if (motion) $('portrait').checked=false;
  $('portrait').disabled=Boolean(motion);
  elapsed=0;
  shadow.visible=Boolean(framing());
  shadow.position.z=framing()?.target[2] ?? 0;
  $('editor').hidden=!joints.length || Boolean(motion);
  $('poseMode').disabled=!motion;
  for (const j of joints) {
    if (motion) j.bone.quaternion.copy(j.rest);
    else apply(j);
  }
  if (motion) {
    mixer.clipAction(motion).play();
    mixer.setTime(0);
  }
  fit(Number(views.find(b=>b.getAttribute('aria-pressed')==='true')?.dataset.view ?? 0));
  update();
}
function selectClip() {
  const clip=clips[$('clip').selectedIndex];
  // The repeated loop endpoint is excluded from the frame picker.
  frames=clip.tracks.reduce((max,t)=>Math.max(max,t.times.length-1),1);
  $('frame').max=frames-1;
  $('frame').value=0;
  $('time').textContent=frames+' 帧 · '+clip.duration.toFixed(2)+' 秒';
}
function displayTime(t) {
  elapsed=t;
  mixer.setTime(elapsed);
  const f=Math.min(frames-1,Math.floor(t*frames/motion.duration+1e-6));
  $('frame').value=f;
  $('time').textContent='F'+String(f).padStart(3,'0')+' / '+(frames-1)+' · '+t.toFixed(2)+' 秒';
  if (marker.visible) selection().bone.getWorldPosition(marker.position);
  draw();
}
function tick(now) {
  if (!playing) return;
  const dt=Math.max(0,now-lastTick)*.001*Number($('speed').value);
  lastTick=now;
  displayTime((elapsed+dt)%motion.duration);
  raf=requestAnimationFrame(tick);
}
function play() {
  if (!motion) setMotion(clips[$('clip').selectedIndex]);
  playing=true;
  $('play').textContent='暂停';
  lastTick=performance.now();
  raf=requestAnimationFrame(tick);
}
function seek(frame) {
  pause();
  if (!motion) setMotion(clips[$('clip').selectedIndex]);
  displayTime(((frame+frames)%frames)*motion.duration/frames);
}
$('frame').oninput=e=>seek(Number(e.target.value));
$('prev').onclick=()=>seek(Number($('frame').value)-1);
$('next').onclick=()=>seek(Number($('frame').value)+1);
$('play').onclick=()=>playing ? pause() : play();
$('poseMode').onclick=()=>{ setMotion(null); selectClip(); };
$('clip').onchange=()=>{
  const resume=playing;
  setMotion(null);
  selectClip();
  if (resume) play();
  else seek(0);
};
axes.forEach((axis,i)=>{
  const label = document.createElement('label');
  label.innerHTML = axis+'<input id="axis'+axis+'" type="range" min="-180" max="180" value="0"><output id="out'+axis+'"></output>';
  $('angles').append(label);
  $('axis'+axis).oninput = e=>{
    const j = selection();
    j.angles[i] = Number(e.target.value);
    apply(j);
    update();
  };
});
$('joint').onchange = update;
$('reset').onclick = () => { const j=selection(); j.angles=[0,0,0]; apply(j); update(); };
$('resetAll').onclick = () => { for (const j of joints) { j.angles=[0,0,0]; apply(j); } update(); };
$('rig').onchange = () => { helper.visible = $('rig').checked; update(); };
$('wire').onchange = () => { for (const mat of materials) mat.wireframe = $('wire').checked; clay.wireframe=$('wire').checked; draw(); };
$('dark').onchange = () => $('stage').classList.toggle('night',$('dark').checked);
let start;
canvas.addEventListener('pointerdown', e => { start = [e.clientX,e.clientY]; });
canvas.addEventListener('pointerup', e => {
  if (!start || !$('rig').checked || Math.hypot(e.clientX-start[0], e.clientY-start[1])>4) return;
  const rect = canvas.getBoundingClientRect();
  let closest = 16, index = -1;
  joints.forEach(({bone},i)=>{
    const v = bone.getWorldPosition(new T.Vector3()).project(camera);
    if (Math.abs(v.z)>1) return;
    const d = Math.hypot(rect.left+(1+v.x)*rect.width/2-e.clientX,rect.top+(1-v.y)*rect.height/2-e.clientY);
    if (d<closest) { closest=d; index=i; }
  });
  if (index>=0) { $('joint').selectedIndex = index; update(); }
});

$('store').onclick = () => {
  try {
    localStorage.setItem(key,JSON.stringify(joints.map(j=>j.angles)));
    $('restore').disabled=false;
    $('note').textContent='已在本机保存这个模型的姿势。';
  } catch { $('note').textContent='浏览器未允许本机保存。'; }
};
$('restore').onclick = () => {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (!Array.isArray(data) || data.length!==joints.length ||
      !data.every(a=>Array.isArray(a) && a.length===3 && a.every(n=>Number.isInteger(n) && Math.abs(n)<=180))) throw Error();
    joints.forEach((j,i)=>{ j.angles=data[i]; apply(j); });
    update();
    $('note').textContent='已读取上次保存的姿势。';
  } catch { $('note').textContent='没有可用的本机姿势。'; }
};
$('save').onclick = () => {
  draw();
  const a = document.createElement('a');
  a.download = $('name').textContent+(motion ? '-F'+$('frame').value : '-静态摆姿')+'.png';
  a.href = canvas.toDataURL('image/png');
  a.click();
};
$('save').title='透明背景，保留当前骨架和线框显示设置';

async function openModel({name,src,autoplay,portrait}, file) {
  const id = ++sequence;
  $('status').hidden=false;
  $('status').textContent='正在读取模型…';
  let next;
  try {
    const localFiles = file && new Map([[src,file]]);
    next = await buildObjects([{id:'preview',type:'glb',src}],{localFiles});
    const digest = file ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),
      b=>b.toString(16).padStart(2,'0')).join('') : src.slice(6,-4);
    if (id!==sequence) { next.dispose(); return; }
    const box = new T.Box3().setFromObject(next.root,true);
    if (!box.getSize(new T.Vector3()).length()) throw Error('模型尺寸无效');
    if (motion) setMotion(null);
    if (helper) { helper.removeFromParent(); helper.dispose(); }
    if ($('clay').checked || !$('expression').checked) {
      $('clay').checked=false;
      $('expression').checked=true;
      setFinish();
    }
    finishes.clear();
    clay.wireframe=false;
    model?.dispose();
    model = next;
    scene.add(model.root);
    box.getSize(bounds);
    box.getCenter(center);
    portraitBox=portrait;
    renderer.toneMapping=portrait ? T.NeutralToneMapping : T.NoToneMapping;
    renderer.toneMappingExposure=portrait ? .89 : 1;
    $('portrait').checked=Boolean(portrait && location.hash==='#head');
    $('portrait').disabled=false;
    $('portrait').parentElement.style.display=portrait ? '' : 'none';
    $('clay').parentElement.style.display=portrait?.shell ? '' : 'none';
    camera.fov=$('portrait').checked ? 14 : 32;
    const size = bounds.length();
    marker.scale.setScalar(size*.009);
    camera.near = size/1000;
    camera.far = size*100;
    camera.updateProjectionMatrix();
    orbit.minDistance=size*.05;
    orbit.maxDistance=size*35;
    joints=[];
    materials=[];
    let faces=0;
    const bound = new Set();
    let clipRoot;
    model.root.traverse(o=>{
      if (!clipRoot && o.animations?.length) clipRoot=o;
      if (o.isSkinnedMesh) {
        o.frustumCulled=false;
        o.skeleton.bones.forEach(b=>bound.add(b));
      }
      if (!o.isMesh) return;
      if (portrait?.shell) finishes.set(o,{visible:o.visible,material:o.material,
        shell:portrait.shell.includes(o.material.name),eye:portrait.eyes?.includes(o.material.name)});
      faces+=(o.geometry.index || o.geometry.attributes.position).count/3;
      materials.push(...[o.material].flat());
    });
    for (const bone of bound) joints.push({bone,rest:bone.quaternion.clone(),angles:[0,0,0]});
    $('expression').parentElement.style.display=[...finishes.values()].some(x=>x.eye) ? '' : 'none';
    helper = new T.SkeletonHelper(model.root);
    helper.material.depthTest=false;
    helper.material.transparent=true;
    helper.renderOrder=10;
    helper.visible=false;
    scene.add(helper);
    $('name').textContent=name;
    $('meta').textContent=(joints.length ? joints.length+' 个骨骼节点 · ' : '静态模型 · ')+Math.round(faces).toLocaleString()+' 个三角面';
    $('joint').replaceChildren(...joints.map((j,i)=>new Option(boneLabel(j.bone.name,i),i)));
    $('rig').checked=$('wire').checked=false;
    $('display').disabled=$('save').disabled=false;
    $('rig').disabled=$('editor').disabled=!joints.length;
    $('rig').closest('label').style.display=joints.length ? '' : 'none';
    $('editor').hidden=$('poseMode').hidden=!joints.length;
    key='studio.glb.pose.v1.'+digest;
    $('restore').disabled=true;
    try { $('restore').disabled=!localStorage.getItem(key); } catch {}
    $('note').textContent='姿势只保存在本机浏览器，不修改源文件。';
    $('status').hidden=true;
    clips=(clipRoot?.animations || []).filter(c=>c.duration>0 && c.tracks.length);
    mixer=clips.length ? new T.AnimationMixer(clipRoot) : null;
    $('playback').hidden=!clips.length;
    $('clip').replaceChildren(...clips.map((c,i)=>new Option(
      c.name==='Flare'?'托马斯全旋':c.name==='SixStep'?'六步 · 低位后撑':c.name || '片段 '+(i+1),i)));
    if (clips.length) {
      selectClip();
      $('poseMode').disabled=true;
      $('speed').value='1';
      if (autoplay===true) return play();
    }
    fit(0);
    update();
  } catch (err) {
    if (next && next!==model) next.dispose();
    if (id===sequence) {
      $('status').hidden=false;
      $('status').textContent='无法打开模型。'+err.message;
    }
  }
}
$('open').onclick=()=>$('file').click();
$('file').onchange=e=>{
  const file=e.target.files[0];
  e.target.value='';
  if (!file) return;
  if (file.size>MAX_GLB_BYTES) {
    $('status').hidden=false;
    $('status').textContent='GLB 超过 32 MiB';
    return;
  }
  openModel({name:file.name,src:'props/local.glb'},file);
};
$('status').onclick=()=>{ if (model) $('status').hidden=true; };
try {
  const slug=new URLSearchParams(location.search).get('model');
  const suffix=slug && /^[a-z0-9-]{1,48}$/.test(slug) ? '-'+slug : '';
  const response=await fetch('./props/glb-pose'+suffix+'.json',{cache:'no-store',mode:'same-origin',redirect:'error'});
  if (!response.ok) throw Error();
  const entry=await response.json();
  if (!sequence) await openModel(entry);
} catch {
  if (!sequence) $('status').textContent='点击「打开 GLB」选择本机模型。';
}
