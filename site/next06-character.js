// Next 06. Studio poses use world-aligned axes and T-pose offsets, while both
// local GLBs share a 114-bone MakeHuman derivative in a relaxed A pose.
import * as T from 'three';
import { loadGLB } from './world-objects.js';
import { create06Look } from './next06-look.js';
import { create06Ink } from './next06-ink.js';
export { normalize06Look, DEFAULT_06_LOOK } from './next06-look.js';

const V=T.Vector3, Q=T.Quaternion;
const sides=[['left','L',1],['right','R',-1]];
const names={yellow:'运动黄人',black:'黑衣战神'};
const helperRatios={
  sh:[.67,.33,.06,.63,.74,.18,.38],el:[.32,.52],
  hip:[.18,.18,.23,.09,.26,.54,.11,.62],kn:[.54,.27],
};
function release(root){
  root.removeFromParent();
  const resources=new Set();
  root.traverse(o=>{
    if(!o.isMesh)return;
    resources.add(o.geometry);
    if(o.skeleton)resources.add(o.skeleton);
    for(const material of [o.material].flat()){
      resources.add(material);
      for(const value of Object.values(material))if(value?.isTexture)resources.add(value);
    }
  });
  for (const resource of resources) resource.dispose();
}

export async function loadNext06Character({id,native,look,toonCtrl}) {
  if(window.__STUDIO_ONLINE__ || !Object.hasOwn(names,id))throw Error('请选择本机的 06 角色');
  const response=await fetch('./props/next06.json',{mode:'same-origin',cache:'no-store',redirect:'error'});
  if(!response.ok)throw Error('未找到本机 06 素材索引，请先运行 node tools/prepare-next06.mjs');
  const {models,clips}=await response.json();
  if(!/^props\/[a-f0-9]{64}\.glb$/.test(models?.[id]))throw Error('06 角色路径无效');
  const gltf=await loadGLB(models[id]);
  const root=gltf.scene;
  let paint, ink;
  try {
    if(id==='yellow'){
      await toonCtrl?.outlineReady;
      paint=create06Look(root);
      paint.apply(look);
    }
    const rig=createRig(root,native,gltf.animations,clips);
    return {
      ...rig,kind:'next06',id,name:names[id],mappingVersion:1,
      get calibratedClip(){return rig.calibratedClip;},
      // The previous model still owns the screen outline until switchCharacter
      // has detached it. Never enable the next outline during GLB loading.
      activateLook(){ if(paint && look.style==='court-ink')this.setLook(look); },
      setLook(value){
        if(!paint)return;
        ink?.restoreMaterials();
        paint.apply(value);
        const enabled=value.style==='court-ink';
        if(enabled)ink??=create06Ink(root,toonCtrl);
        ink?.apply(enabled,value);
      },
      dispose(){rig.stop();ink?.dispose();paint?.dispose();rig.proxyRoot.removeFromParent();release(root);},
    };
  } catch(e) { paint?.dispose();release(root);throw e; }
}

function createRig(root,native,animations,clips) {
  const mesh=[],raw={},rest={},defaults=new Map();
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    if(o.isSkinnedMesh){mesh.push(o);o.frustumCulled=false;o.castShadow=true;o.receiveShadow=true;}
    if(!o.isBone)return;
    raw[o.name]=o;
    rest[o.name]=o.getWorldPosition(new V());
    defaults.set(o,{p:o.position.clone(),q:o.quaternion.clone()});
  });
  if(!mesh.length || defaults.size!==114 || !raw.hlp_sh7_L || !raw['toe1-1_R'])throw Error('06 骨架与素材不匹配');
  const proxyRoot=new T.Group();
  proxyRoot.name='Next 06 · Studio controls';
  const bones={},restWorld={},links=[],owners=new Map(),restLocal={};
  const W={},D={},target={},axis={};
  // Place virtual pivots in a neutral Studio stance. The actual GLB rest
  // matrices and inverse binds are never changed.
  const basis=(a,b)=>new V().subVectors(rest[b],rest[a]);
  const normal=(a,b)=>new V().fromArray(native.restWorld[b]).sub(new V().fromArray(native.restWorld[a])).normalize();
  const align=(a,b,x,y)=>new Q().setFromUnitVectors(basis(a,b).normalize(),normal(x,y));
  function joint(key,rawId,parent,delta,correction=new Q()) {
    const node=new T.Object3D();
    node.name=key;
    node.position.copy(delta);
    (bones[parent] || proxyRoot).add(node);
    bones[key]=node;restLocal[key]=delta.clone();
    W[key]=new Q();D[key]=new Q();target[key]=new V();axis[key]=correction;
    links.push({key,rawId,parent});
    owners.set(raw[rawId],key);
  }
  const lowest=new T.Box3().setFromObject(root,true).min.y;
  const shinDir=normal('leftShin','leftFoot'),thighDir=normal('leftThigh','leftShin');
  const pelvisRest=rest.spine05.clone();
  pelvisRest.y=rest.foot_L.y-lowest-basis('spine05','upperleg01_L').y
    -thighDir.y*basis('upperleg01_L','lowerleg01_L').length()-shinDir.y*basis('lowerleg01_L','foot_L').length();
  const rootScale=pelvisRest.y/native.pelvisRest.y;
  joint('pelvis','root',null,pelvisRest);
  for(const [key,name,parent,base] of [
    ['spineLower','spine04','pelvis','spine05'],['spineUpper','spine03','spineLower','spine04'],
    ['torso','spine01','spineUpper','spine03'],['neck','neck01','torso','spine01'],['head','head','neck','neck01'],
  ])joint(key,name,parent,basis(base,name));
  const tip={head:[0,.166,.017]},pinOff={head:[0,.165,.016]},forefootMeta={},palmOffsets={};
  for(const [side,s,sign] of sides){
    const k=stem=>side+stem, r=stem=>stem+'_'+s;
    const limb=(key,start,end,next,parent,offset)=>{
      const q=align(r(start),r(end),k(key),k(next));
      joint(k(key),r(start),parent,offset,q);
      return basis(r(start),r(end)).applyQuaternion(q);
    };
    joint(k('Scapula'),r('clavicle'),'torso',basis('spine01',r('clavicle')));
    const arm=limb('UpperArm','upperarm01','lowerarm01','Forearm',k('Scapula'),basis(r('clavicle'),r('upperarm01')));
    const fore=limb('Forearm','lowerarm01','wrist','Hand',k('UpperArm'),arm);
    // Construct the palm from the actual knuckles. A pure arm swing would
    // leave the thumb and palm pointing sideways on a hand support.
    const wrist=r('wrist'),f=i=>basis(wrist,r('finger'+i+'-1'));
    const x=f(2).add(f(3)).add(f(4)).add(f(5)).multiplyScalar(sign).normalize();
    const y=f(2).sub(f(5)).cross(x).normalize();
    const hand=new Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,new V().crossVectors(x,y))).invert();
    joint(k('Hand'),wrist,k('Forearm'),fore,hand);
    const thigh=limb('Thigh','upperleg01','lowerleg01','Shin','pelvis',basis('spine05',r('upperleg01')));
    const shin=limb('Shin','lowerleg01','foot','Foot',k('Thigh'),thigh);
    joint(k('Foot'),r('foot'),k('Shin'),shin);
    joint(k('Toe'),r('toe1-1'),k('Foot'),new V(sign*.016,-.057,.112));
    tip[k('Hand')]=[sign*.174,-.008,.005];pinOff[k('Hand')]=[sign*.077,-.023,.01];
    palmOffsets[k('Hand')]=pinOff[k('Hand')].slice();
    tip[k('Foot')]=[sign*.02,-.076,.183];pinOff[k('Foot')]=[0,-rest[r('foot')].y+lowest,.02];
    forefootMeta[k('Toe')]={pin:[0,-.035,.035],tip:[sign*.02,-.028,.086]};
    for(const [stem,key] of Object.entries({pelvis:'',shoulder01:'Scapula',upperarm02:'UpperArm',lowerarm02:'Forearm',upperleg02:'Thigh',lowerleg02:'Shin'})){
      owners.set(raw[r(stem)],key?k(key):'pelvis');
    }
  }
  proxyRoot.updateMatrixWorld(true);
  for(const {key} of links)restWorld[key]=bones[key].getWorldPosition(new V()).toArray();
  const boneAxes={upperArm:bones.leftForearm.position.toArray(),forearm:bones.leftHand.position.toArray(),
    thigh:bones.leftShin.position.toArray(),shin:bones.leftFoot.position.toArray()};
  const helpers=[];
  for(const [side,s] of sides){
    for(const [type,start,end,anchor] of [['sh','torso',side+'UpperArm','upperarm01'],['el',side+'UpperArm',side+'Forearm','lowerarm01'],
        ['hip','pelvis',side+'Thigh','upperleg01'],['kn',side+'Thigh',side+'Shin','lowerleg01']]){
      helperRatios[type].forEach((ratio,i)=>{
        const id='hlp_'+type+(i+1)+'_'+s;
        helpers.push({id,start,end,ratio,offset:basis(anchor+'_'+s,id)});
        owners.set(raw[id],end);
      });
    }
  }
  // Direct world-space targets avoid accumulating twist along split bones.
  const rot=new Map(),pos=new Map();
  for(const b of defaults.keys()){rot.set(b,new Q());pos.set(b,new V());}
  const chain=[];root.traverse(o=>{if(o.isBone)chain.push(o);});
  const tmp=new Q(),offset=new V();
  function solve(){
    for(const {key,parent,rawId} of links){
      const o=bones[key];
      W[key].copy(o.quaternion);
      if(parent)W[key].premultiply(W[parent]);
      D[key].copy(W[key]).multiply(axis[key]);
      target[key].copy(o.position);
      if(parent)target[key].applyQuaternion(W[parent]).add(target[parent]);
      rot.get(raw[rawId]).copy(D[key]);
      pos.get(raw[rawId]).copy(target[key]);
    }
    pos.get(raw.root).add(offset.subVectors(rest.root,rest.spine05).applyQuaternion(D.pelvis));
    for(const [side,s] of sides){
      const toe=raw['toe1-1_'+s];
      offset.subVectors(rest[toe.name],rest['foot_'+s]).sub(restLocal[side+'Toe']);
      pos.get(toe).add(offset.applyQuaternion(D[side+'Toe']));
    }
    for(const {id,start,end,ratio,offset:delta} of helpers){
      const q=rot.get(raw[id]).copy(D[start]).slerp(D[end],ratio);
      pos.get(raw[id]).copy(delta).applyQuaternion(q).add(target[end]);
    }
    for(const b of chain){
      const rq=rot.get(b),p=pos.get(b),par=b.parent;
      if(!par.isBone){b.quaternion.copy(rq);b.position.copy(p);continue;}
      const pq=rot.get(par),pp=pos.get(par);
      if(!linksByNode.has(b) && !b.name.startsWith('hlp_')){
        rq.copy(pq);p.copy(defaults.get(b).p).applyQuaternion(pq).add(pp);
        if(b===raw.spine02)rq.slerp(D.torso,.42);
        if(b===raw.neck02)rq.slerp(D.head,.2);
        b.position.copy(defaults.get(b).p);
      }else{
        b.position.subVectors(p,pp).applyQuaternion(tmp.copy(pq).invert());
      }
      b.quaternion.copy(pq).invert().multiply(rq).normalize();
    }
  }
  const linksByNode=new Set(links.map(l=>raw[l.rawId]));
  // The two solved clips include all helpers, finger contacts and subframe
  // ankle compensation. Keep a separate baseline so edits never overwrite
  // the source samples or accidentally continue a stale clip.
  const mixer=new T.AnimationMixer(root);
  const actions=new Map(animations.map(a=>[a.name,mixer.clipAction(a)]));
  const reference=new Map(links.map(({key})=>[key,new Q()]));
  const anchor=new V();
  let active=null, shotTime=0, lastSeq=null, matched=null;
  // The mixer's interpolation cache may skip unchanged tracks on a repeated
  // seek. Restore the unedited sample before sampling it again.
  const saved=new Map();
  let correction=null;
  function clearCorrection(){
    for(const [bone,{q,p}] of saved){bone.quaternion.copy(q);bone.position.copy(p);}
    saved.clear();
    correction=null;
  }
  function remember(bone){
    if(!saved.has(bone))saved.set(bone,{q:bone.quaternion.clone(),p:bone.position.clone()});
  }
  function rotateSample(delta){
    for(const {key,parent,rawId} of links){
      const xyzw=delta[key];
      if(!Array.isArray(xyzw) || xyzw.length!==4 || !xyzw.every(Number.isFinite))continue;
      const q=new Q().fromArray(xyzw).normalize();
      if(q.angleTo(identity)<1e-7)continue;
      const bone=raw[rawId];
      // Express the relative rotation in the parent space of the fitted rig.
      if(parent)q.premultiply(tmp.copy(axis[parent]).invert()).multiply(axis[parent]);
      remember(bone);
      if(!parent){
        // The GLB pivot is below the pelvis controller. Keep its anchor fixed.
        const pivot=raw.spine05.position.clone().applyQuaternion(bone.quaternion);
        bone.position.add(pivot).sub(pivot.clone().applyQuaternion(q));
      }
      bone.quaternion.premultiply(q);
      // Helpers that live outside the edited branch need their own share
      // of the rotation, around the same joint (not the helper's origin).
      for(const helper of helpers){
        if(helper.end!==key)continue;
        const h=raw[helper.id],par=h.parent;
        remember(h);
        const center=par.worldToLocal(bone.getWorldPosition(new V()));
        const basis=par.getWorldQuaternion(new Q()).invert().multiply(bone.parent.getWorldQuaternion(new Q()));
        const turn=new Q().slerp(q,helper.ratio).premultiply(basis).multiply(basis.invert());
        h.position.sub(center).applyQuaternion(turn).add(center);
        h.quaternion.premultiply(turn);
      }
    }
    if(saved.size)correction=delta;
  }
  const identity=new Q();
  function stop(){
    if(!active)return;
    clearCorrection();
    mixer.stopAllAction();active=null;
    for(const [o,state] of defaults){o.position.copy(state.p);o.quaternion.copy(state.q);}
    proxyRoot.position.set(0,0,0);
    for(const {key,parent} of links)if(parent)bones[key].position.copy(restLocal[key]);
  }
  function cue(name,seconds,delta){
    if(!actions.has(name)){stop();return;}
    clearCorrection();
    if(active!==name){
      stop();
      // Start from bind pose so channels absent from a clip are deterministic.
      for(const [o,state] of defaults){o.position.copy(state.p);o.quaternion.copy(state.q);}
      active=name;actions.get(name).reset().play();
    }
    shotTime=seconds;
    mixer.setTime(seconds);
    if(delta)rotateSample(delta);
    root.updateMatrixWorld(true);
    anchor.copy(bones.pelvis.position);
    // Keep Studio markers, tracking cameras and attachment points on the
    // solved rig, without changing the editable rotations or pelvis offset.
    for(const {key,parent,rawId} of links){
      reference.get(key).copy(bones[key].quaternion);
      W[key].copy(bones[key].quaternion);
      if(parent)W[key].premultiply(W[parent]);
      target[key].setFromMatrixPosition(raw[parent?rawId:'spine05'].matrixWorld);
      if(!parent)proxyRoot.position.subVectors(target[key],anchor);
      else if(key.endsWith('Toe')){
        offset.subVectors(rest[rawId],rest['foot_'+rawId.slice(-1)]).sub(restLocal[key]);
        target[key].sub(offset.applyQuaternion(raw[rawId].getWorldQuaternion(tmp)));
      }
      if(parent)bones[key].position.subVectors(target[key],target[parent]).applyQuaternion(tmp.copy(W[parent]).invert());
    }
    proxyRoot.updateMatrixWorld(true);
  }
  // Exact source keys opt into the fitted take. For an explicitly tagged
  // edit, overlay only the changed rotation channels on the same timeline.
  const rotation=deg=>new Q().setFromEuler(new T.Euler(...deg.map(T.MathUtils.degToRad)));
  function findFit(seq){
    if(!Array.isArray(seq?.keyframes))return null;
    for(const [name,clip] of Object.entries(clips)){
      if((seq.base && seq.base!==clip.base) || seq.keyframes.length!==clip.keyframes.length)continue;
      if(sameKeys(seq.keyframes,clip.keyframes))return {name};
      if(seq.next06Clip!==name)continue;
      const edits=new Map();
      const compatible=clip.keyframes.every(({pose,...rest},i)=>{
        const {pose:angles,...other}=seq.keyframes[i]||{};
        if(!sameKeys(rest,other) || !angles || Object.keys(angles).length!==Object.keys(pose).length)return false;
        for(const [key,base] of Object.entries(pose)){
          const value=angles[key];
          if(sameKeys(base,value))continue;
          if(!bones[key] || !Array.isArray(value) || value.length!==3 ||
             !value.every(Number.isFinite) || (key.endsWith('Toe') && (value[1] || value[2])))return false;
          if(!edits.has(key))edits.set(key,new Map());
          edits.get(key).set(i,rotation(value).multiply(rotation(base).invert()));
        }
        return true;
      });
      if(compatible)return {name,edits};
    }
    return null;
  }
  function matchSequence(seq){
    const fit=findFit(seq);
    if(seq?.next06Clip!=null && seq.next06Clip!==fit?.name)
      throw Error('next06Clip 与本机 06 原动作不符。校准轨道支持 pose 角度微调。修改其他通道后如需改用通用关节，请删除 next06Clip 并重查整段手脚接触。');
    return fit;
  }
  function cueFit(fit,t){
    if(!fit?.edits)return cue(fit?.name,t);
    const clip=clips[fit.name];
    const f=T.MathUtils.clamp(t*clip.fps,0,clip.keyframes.length-1);
    const idx=Math.floor(f),u=f-idx;
    const delta={};
    for(const [key,keys] of fit.edits){
      if(!keys.has(idx) && !keys.has(idx+1))continue;
      const a=keys.get(idx)||identity,b=keys.get(idx+1)||identity;
      const q=u<.0001?a:u>.9999?b:new Q().slerpQuaternions(a,b,u);
      if(q.angleTo(identity)>1e-7)delta[key]=q.toArray();
    }
    cue(fit.name,t,delta);
  }
  function prepareSequence(seq){
    matched=matchSequence(seq);
    lastSeq=seq;
    return matched ? clips[matched.name].fps : null;
  }
  function cueSequence(seq,t){
    if(seq!==lastSeq)prepareSequence(seq);
    cueFit(matched,t);
  }
  function sync(){
    if(active && (!anchor.equals(bones.pelvis.position) || links.some(({key})=>!reference.get(key).equals(bones[key].quaternion)))) stop();
    if(!active)solve();
    proxyRoot.updateMatrixWorld(true);
    root.updateMatrixWorld(true);
  }
  function buildPickingAndSampling(index){
    const samples=[];
    for(const o of mesh){
      const ids=o.skeleton.bones.map(b=>{
        while(b?.isBone && !owners.has(b))b=b.parent;
        return index[owners.get(b)]??0;
      });
      const {skinIndex:si,skinWeight:sw}=o.geometry.attributes;
      const tags=new Float32Array(si.count),idx=[],jid=[];
      for(let i=0;i<si.count;i++){
        let max=0;
        for(let k=1;k<4;k++)if(sw.getComponent(i,k)>sw.getComponent(i,max))max=k;
        const joint=tags[i]=ids[si.getComponent(i,max)];
        if(i%4===0 || [index.leftHand,index.rightHand,index.leftFoot,index.rightFoot,index.leftToe,index.rightToe].includes(joint)){
          idx.push(i);jid.push(joint);
        }
      }
      o.geometry.setAttribute('pickJ',new T.BufferAttribute(tags,1));
      samples.push({mesh:o,idx:Int32Array.from(idx),jid:Int8Array.from(jid),rigid:false});
    }
    return {skinned:mesh,rigidPick:[],pickSet:new Set(mesh),samples};
  }
  sync();
  return {root,proxyRoot,bones,pelvisRest,restWorld,rootScale,boneAxes,tip,pinOff,palmOffsets,forefootMeta,
    buildPickingAndSampling,sync,stop,cue,cueFit,cueSequence,prepareSequence,matchSequence,showcase:name=>structuredClone(clips[name]),
    frame06:()=>active?{name:active,time:shotTime,...(correction?{correction}:{})}:undefined,
    get calibratedClip(){return active;},
    boneSummary:{corePresent:20,coreTotal:20,forefoot:['leftToe','rightToe'],merged:[],materialCount:mesh.length,rootScale},
    caps:{wardrobe:false,hair:false,face:false,fingers:false,scapula03:false,artStyles:false,tissue:false,
      forefoot:{leftToe:true,rightToe:true}},
  };
}

function sameKeys(a,b) {
  if(a===b)return true;
  if(!a || !b || typeof a!=='object' || typeof b!=='object' || Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length && keys.every(k=>Object.hasOwn(b,k) && sameKeys(a[k],b[k]));
}
