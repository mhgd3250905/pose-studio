/** Build a standalone, local-only Flare anatomy viewer from the approved atlas and the live Next 04 adapter. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import * as T from '../../site/vendor/three.module.min.js';
import {createFelt04Kinematics} from '../../site/felt04-character.js';
import {regionIndex,colourTrack} from './heat.mjs';

const root=process.env.ANATOMY_ROOT || 'E:/AII-3D/3D-Anatomy-Studio';
const atlas=root+'/library/proprioception-atlas-r1/files/';
const groups=process.env.ANATOMY_GROUPS || 'F:/AAAA-SCI-Production/episodes/2026-12-24-Breaking身体感知/05-模型与场景资产/P2/BodyParts3D/manifest.json';
const inverse=process.argv.includes('--inverse');
const heat=inverse||process.argv.includes('--heat');
const softView=heat||process.argv.includes('--soft');
const dest=resolve(process.env.FLARE_ATLAS_OUT || (inverse?'out/flare-inverse':heat?'out/flare-heat':softView?'out/flare-soft':'out/flare-anatomy'));
mkdirSync(dest,{recursive:true});
const json=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const sha=data=>createHash('sha256').update(data).digest('hex');
const glb=readFileSync(atlas+'proprioception.glb'), meta=json(atlas+'proprioception.json');
if(sha(glb)!==meta.assetSha256) throw Error('Unexpected R1 atlas');
const muscle=new Map(json(groups).parts.map(p=>[p.id,p.muscleGroup]));
const end=20+glb.readUInt32LE(12), gltf=JSON.parse(glb.toString('utf8',20,end));
function array(id,ctor,size){
  const acc=gltf.accessors[id],view=gltf.bufferViews[acc.bufferView];
  return new ctor(glb.buffer,glb.byteOffset+end+8+(view.byteOffset||0)+(acc.byteOffset||0),acc.count*size);
}
const clip=json('site/anim/flare-arm8legs-v3r3.json');
const kin=createFelt04Kinematics(), bones=kin.proxyBones, V=T.Vector3;
kin.applyHands();
const adapted=kin.adaptSupportAnimClip(clip.frames,(v,o)=>o.copy(v).sub(new V(0,.963329,.0082)).multiplyScalar(kin.rootScale).add(kin.pelvisRest),clip.id);
const names=['pelvis','spineLower','torso','neck','head',...['left','right'].flatMap(s=>['UpperArm','Forearm','Hand','Thigh','Shin','Foot'].map(k=>s+k))];
const rest=names.map(n=>bones[n].getWorldPosition(new V()).toArray());
const frames=clip.frames.map(({q,lock},f)=>{
  for(const [id,b] of Object.entries(bones)){
    b.quaternion.fromArray(q[id]||[0,0,0,1]).normalize();
    if(adapted[f].qDelta[id]) b.quaternion.multiply(adapted[f].qDelta[id]);
  }
  bones.pelvis.position.copy(adapted[f].p);
  kin.sync();
  const joints=names.map(id=>[...bones[id].getWorldPosition(new V()).toArray(),...bones[id].getWorldQuaternion(new T.Quaternion()).toArray()].map(n=>+n.toFixed(7)));
  const shell=softView?kin.rig.joints.map(j=>[...j.world.toArray(),...kin.rig.rotations[j.index].toArray()].map(n=>+n.toFixed(7))):undefined;
  return {joints,lock,shell};
});

// Atlas metres to the T-pose proxy, with separate lengths for each limb segment.
// The body is a surface illustration. Bones stay rigid. Only soft tissues blend.
const smooth=T.MathUtils.smoothstep;
const mix=(a,b,t)=>a+(b-a)*t;
const layers=Array.from({length:2},()=>({positions:[],attr:[],index:[],parts:0}));
const groupsUsed={};
for(const node of gltf.nodes){
  const {id,kind,en,side}=node.extras;
  if(kind==='brain'||/^(FJ1469M?)$/.test(id)||/perineal|sphincter|coccygeus|puborectalis/i.test(en))continue;
  const soft=kind==='muscle',group=muscle.get(id);
  if(soft&&!group)throw Error('Missing muscle '+id);
  const layer=layers[+soft],start=layer.positions.length/3;
  const prim=gltf.meshes[node.mesh].primitives[0],acc=gltf.accessors[prim.attributes.POSITION];
  const p=array(prim.attributes.POSITION,Float32Array,3),idx=array(prim.indices,Uint32Array,1);
  const [cx,cy]=acc.min.map((x,i)=>(x+acc.max[i])/2);
  const sign=side==='left'?1:side==='right'?-1:Math.sign(cx);
  const arm=sign>0?5:11,leg=arm+3;
  const mark=heat?regionIndex(group,sign):/triceps brachii/i.test(en)?1:group==='serratus'?2:/gluteus medius/i.test(en)?3:group==='quadriceps'?4:0;
  const isArm=Math.abs(cx)>.21&&cy>1.12||['deltoids','forearms','hands','biceps','triceps'].includes(group)||/humerus|radius|ulna$/i.test(en);
  const isLeg=cy<.8||['glutes','hip-flexors','hamstrings','adductors','hip-rotators','quadriceps','calves'].includes(group)||/femur|fibula|tibia|patella/i.test(en);
  const skull=cy>1.51&&!/vertebra|axis|^atlas/i.test(en);
  if(softView && (skull || (isArm && Math.abs(cx)>.67) || cy<.08))continue;
  if(heat&&soft&&!mark)continue;
  if(mark) (groupsUsed[mark]??=[]).push(id);
  for(let j=0;j<p.length;j+=3){
    let x=p[j],y=p[j+1],z=p[j+2],u=Math.abs(x),a=0,b=0,w=0;
    const blend=(i,k,t)=>{a=i;b=k;w=t};
    const armMix=isArm?1:soft?smooth(u,.15,.205)*smooth(y,1.1,1.3):0;
    const legMix=isLeg?1:0;
    let X=x*1.04,Y=y+.005,Z=z+.014;
    if(armMix){
      const l=u<.438?.18+(u-.165)*.265264/.273:u<.675?.445264+(u-.438)*.258242/.237:.703506+(u-.675)*1.08;
      const h=y-1.39,depth=z-(u<.438?mix(-.021,-.033,(u-.165)/.273):mix(-.033,.015,Math.min(1,(u-.438)/.237)));
      // Palm faces down on the proxy, thumb towards +Z.
      const twist=Math.PI*.5*smooth(u,.46,.673);
      const palm=depth-Math.max(0,u-.675)*Math.max(0,u-.675)*2.45;
      const root=armMix*smooth(u,.1,.185);
      X=mix(X,Math.sign(x)*l,root);
      Y=mix(Y,1.396+h*Math.cos(twist)-palm*Math.sin(twist),root);
      Z=mix(Z,-.008+h*Math.sin(twist)+palm*Math.cos(twist),root);
      if(!soft)a=cy>1.1&&Math.abs(cx)<.438?arm:Math.abs(cx)<.672?arm+1:arm+2;
      else if(u<.32)blend(2,arm,smooth(u,.134,.218));
      else if(u<.55)blend(arm,arm+1,smooth(u,.404,.472));
      else blend(arm+1,arm+2,smooth(u,.64,.706));
    }else if(legMix){
      const t=(.89-y)/.436, k=(.454-y)/.374;
      const offset=y>.454?mix(0,.029,Math.max(0,t)):mix(.029,.060,Math.min(1,k));
      X=x+sign*offset;
      Y=y>.454?.883-t*.389:y>.080?.494-k*.418:y-.004;
      Z=z+(y>.454?mix(.013,.031,Math.max(0,t)):mix(.031,.023,Math.min(1,k)));
      if(!soft)a=/femur|patella/i.test(en)?leg:/tibia|fibula/i.test(en)?leg+1:leg+2;
      else if(y>.62)blend(leg,0,smooth(y,.814,.952));
      else if(y>.26)blend(leg+1,leg,smooth(y,.406,.508));
      else blend(leg+2,leg+1,smooth(y,.045,.116));
    }else if(skull&&(!soft||acc.min[1]>1.48))a=4;
    else if(!soft){
      a=cy<1?0:cy<1.156?1:cy<1.45?2:3;
      if(/rib|sternum|scapula|clavicle|xiphoid/i.test(en))a=2;
    }else if(y<1.1)blend(0,1,smooth(y,.971,1.081));
    else if(y<1.34)blend(1,2,smooth(y,1.104,1.232));
    else if(y<1.49)blend(2,3,smooth(y,1.425,1.49));
    else blend(3,4,smooth(y,1.495,1.566));
    layer.positions.push(...[X,Y,Z].map(n=>Math.round(n*16000)));
    layer.attr.push(a,b,Math.round(w*255),heat?mark:mark?(mark+(sign>0?0:4)):0);
  }
  for(const i of idx)layer.index.push(start+i);
  layer.parts++;
}
const buffers=[],meshes=layers.map(({positions,attr,index,parts})=>{
  for(const a of [new Int16Array(positions),new Uint8Array(attr),new Uint32Array(index)]){
    buffers.push(Buffer.from(a.buffer),Buffer.alloc((-a.byteLength)&3));
  }
  return {vertices:positions.length/3,count:index.length,parts};
});
const data={frames,rest,meshes,fps:clip.fps,phases:clip.phases};
if(heat)data.heat=colourTrack(frames);
if(inverse){
  // The comparison keeps the authored track separately. The solver receives
  // poses and contact states only, never the old colours or phase names.
  const input={fps:clip.fps,frames:frames.map(({joints,lock})=>({joints,lock})),
    regions:data.heat.regions.map(([name])=>name)};
  execFileSync('python',['-B','tools/flare-anatomy/inverse.py',dest],{
    input:JSON.stringify(input),stdio:['pipe','inherit','inherit']
  });
  data.heat.estimate=json(dest+'/curve.json');
}
if(softView){
  const {addShell}=await import('./shell.mjs');
  data.shell=addShell(kin.rig,buffers);
}
const bundle=gzipSync(Buffer.concat(buffers),{level:6});
const source=readFileSync('site/vendor/three.module.min.js');
const html=readFileSync('tools/flare-anatomy/player.html','utf8')
  .replace('/*HEAT_SCRIPT*/',()=>heat?readFileSync('tools/flare-anatomy/heat-ui.js','utf8'):'')
  .replace('/*THREE_LICENSE*/',()=>readFileSync(root+'/node_modules/three/LICENSE','utf8'))
  .replace('/*THREE_DATA*/',()=>source.toString('base64'))
  .replace('/*MODEL_DATA*/',()=>bundle.toString('base64'))
  .replace('/*FRAME_DATA*/',()=>JSON.stringify(data));
writeFileSync(dest+(inverse?'/Flare-Inverse.html':heat?'/Flare-Heat.html':'/Flare-Atlas.html'),html);
writeFileSync(dest+'/sources.json',JSON.stringify({atlas,sha256:sha(glb),groups,groupSha:sha(readFileSync(groups)),groupsUsed,meshes,attribution:meta.attribution,changes:'Next 04 rig registration, selection, skinning, colouring and interactive overlays. No EMG measurements.',clip:clip.id},null,2));
console.log(meshes,groupsUsed,html.length);
