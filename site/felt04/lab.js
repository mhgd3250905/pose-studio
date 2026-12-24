import * as T from 'three';
import {buildPuppet} from './body.js';
import {createStage} from './stage.js';
import {fabric} from './fabric.js';
import {poses} from './poses.js';

function lightStudio(scene,renderer) {
  const [hemi,key,rim]=scene.children.filter(c=>c.isLight);
  hemi.intensity=1.68;
  hemi.groundColor.set(0xc7b2a8);
  key.position.set(-1.8,4,1.85);
  key.intensity=1.85;
  key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);
  Object.assign(key.shadow.camera,{left:-1.8,right:1.8,top:2.5,bottom:-1.2,near:.1,far:10});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias=.003;
  key.shadow.bias=-.00018;
  key.shadow.radius=8;
  rim.position.set(2,2,-3); rim.intensity=1.3; rim.color.set(0xffe2c6);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
}

// A broad penumbra under the performer and smaller ones at support points.
function floorShadows(room,bones) {
  const c=document.createElement('canvas');
  c.width=c.height=128;
  const g=c.getContext('2d'), ramp=g.createRadialGradient(64,64,0,64,64,64);
  ramp.addColorStop(0,'#301709');
  ramp.addColorStop(.46,'#30170966');
  ramp.addColorStop(1,'#30170900');
  g.fillStyle=ramp;
  g.fillRect(0,0,128,128);
  const tile=new T.CanvasTexture(c);
  tile.colorSpace=T.SRGBColorSpace;
  const plane=new T.PlaneGeometry(1,1);
  const patches=[];
  function add(id,offset,radius,alpha,fade){
    const m=new T.Mesh(plane,new T.MeshBasicMaterial({map:tile,transparent:true,depthWrite:false}));
    m.rotation.x=-Math.PI/2;
    room.add(m);
    patches.push({m,id,offset:new T.Vector3(...offset),radius,alpha,fade});
  }
  for(const side of ['left','right']){
    add(side+'Hand',[side==='left'?.069:-.069,0,0],.36,.50,.16);
    add(side+'Foot',[0,-.08,.07],.44,.59,.19);
    add(side+'Shin',[0,0,0],.44,.5,.23);
  }
  add('pelvis',[0,0,0],1.8,.32,1.6);
  return ()=>{
    for(const {m,id,offset,radius,alpha,fade} of patches){
      m.position.copy(offset).applyMatrix4(bones[id].matrixWorld);
      const h=T.MathUtils.clamp(m.position.y/fade,0,1);
      m.visible=h<1;
      m.scale.set(radius*(1+h),radius*(.62+h),1);
      m.material.opacity=alpha*(1-h);
      m.position.y=.0007;
      m.updateMatrixWorld(true);
    }
  };
}

function toolbar(s) {
  const el=document.createElement('div');
  el.id='felt04';
  el.innerHTML=`<style>
    #nxRail [data-area=style],#nxRail [data-area=scene],#nxRail [data-area=art],#nxMedia{display:none!important}
    #app:not(.nx-edit) #felt04{bottom:auto;top:16px}
    #felt04{position:absolute;bottom:16px;left:50%;transform:translateX(-50%);width:max-content;display:flex;align-items:center;gap:3px;z-index:8;background:#1b2028eb;
      padding:5px;border:1px solid #ffffff26;border-radius:14px;box-shadow:0 3px 12px #1c18222b;flex-wrap:wrap;max-width:calc(100% - 80px)}
    #felt04 strong{padding:0 10px;color:#ffdec4;font:600 13px system-ui}
    #felt04 button{border:0;padding:7px 10px;color:#ece7e2;font:500 13px system-ui;border-radius:9px;cursor:pointer;background:transparent}
    #felt04 button:hover{background:#ffffff29}
    #felt04 button[aria-pressed=true]{background:#b54331;color:white}
    #felt04 button:last-child{background:#ffffff15;margin-left:3px}
    </style><strong>Next 04 · 毛毡</strong>
    <button data-pose="3">自然站姿</button><button data-pose="4">A 字站姿</button>
    <button data-pose="0">侧撑踢腿</button><button data-pose="1">分腿倒立</button><button data-pose="2">低位定格</button><button>显示骨骼</button>`;
  document.getElementById('stage').append(el);
  const buttons=[...el.querySelectorAll('[data-pose]')];
  const toggle=el.querySelector('button:last-child');
  const label=()=>{toggle.textContent=s.viewOverlay.clean?'显示骨骼':'隐藏骨骼';};
  toggle.onclick=()=>{s.viewOverlay.setClean(!s.viewOverlay.clean,{silent:true});label();};
  new MutationObserver(label).observe(document.getElementById('tgMarkers'),{attributes:true,attributeFilter:['class']});
  label();
  return buttons;
}

export async function mount(s,{scene,root,pickSet,JIDX,grid,floor,samples,rigidPick,registerSampleMesh,preSkin,isExport,restored}) {
  const {renderer}=s.mob;
  const hands=root.getObjectByName('CoachV3r3_3');
  if(!hands?.isSkinnedMesh)throw Error('缺少手指骨架');
  const room=createStage();
  room.children[1].scale.x=.88;
  const shadows=floorShadows(room,s.bones);
  scene.add(room);
  lightStudio(scene,renderer);
  // Replace only the sandbox's sample set. IK, contact hull, framing and G
  // use the new geometry, including the undersides of both sneakers.
  samples.length=rigidPick.length=0;
  pickSet.clear();
  pickSet.add(hands);
  registerSampleMesh(hands);
  const puppet=buildPuppet({bones:s.bones,scene,pickSet,JIDX});
  puppet.doll.traverse(m=>{
    if(m.isMesh && !m.userData.feltPile){registerSampleMesh(m);rigidPick.push(m);}
  });
  preSkin.push(()=>{
    s.bones.pelvis.updateWorldMatrix(true,true);
    puppet.update();
  });
  const handMat=fabric(0xf2b175);
  hands.castShadow=hands.receiveShadow=true;
  const before=scene.onBeforeRender;
  scene.onBeforeRender=function(r,sc,cam,...rest) {
    before.call(this,r,sc,cam,...rest);
    root.traverse(o=>{
      if(o.isMesh && !o.userData.helper && o!==hands)o.visible=false;
    });
    hands.material=handMat;
    grid.visible=floor.visible=false;
    room.visible=!scene.overrideMaterial && (!isExport() || !!scene.background);
    room.children[1].visible=cam.position.z>-.95;
    if(room.visible)shadows();
    puppet.update();
  };
  s.setOutline(false);
  document.querySelector('#nxRail [data-area=pose]').click();
  document.title='Next 04 · 毛毡人偶试验室';
  const buttons=toolbar(s);
  const deselect=()=>buttons.forEach(b=>b.setAttribute('aria-pressed','false'));
  s.PS.on('base',deselect);
  let busy=false;
  async function load(i,initial=false){
    if(busy)return;
    busy=true;
    try{
      if(!initial)s.mocapHost.pushUndo();
      await s.agent.applySpec(poses[i]);
      s.setOutline(false);
      s.setCam({p:[0,.98,4.6],t:[0,[.68,.84,.5,.86,.86][i],0],f:[24,28,20,27,27][i]});
      buttons.forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.pose)===i));
      s.mocapHost.invalidateStage();
    }finally{busy=false;}
  }
  buttons.forEach(b=>b.onclick=()=>load(Number(b.dataset.pose)));
  s.viewOverlay.setClean(true,{silent:true});
  const preset=new URLSearchParams(location.search).get('pose');
  if(!restored && s.anim.static)await load(['1','2','3','4','5'].includes(preset)?Number(preset)-1:3,true);
  else s.mocapHost.invalidateStage();
  window.felt04={puppet,room,load};
}
