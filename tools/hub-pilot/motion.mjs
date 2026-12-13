// Offline authoring adapters for two reviewed Hub recipes. No imported Hub code runs.
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Euler, Quaternion, Vector3 } from '../../site/vendor/three.module.min.js';

const samples = [
  { id:'h-squat', rev:1, track:'down', parent:'h-squat-r2-sc1-kn1',
    hash:'004fae4a56c0ebd0342b6ea776d8d0f9972c80e34bae3a6a1e8338ffc8722f21',
    baseHash:'1dfaeb3f49f2c83d2d3672dd26d8667f55142bd41caa67950576efb4579caae5' },
  { id:'h-db-hammer-curl', rev:2, track:'curl', parent:'h-db-hammer-curl-kn1',
    hash:'3c6e42d908607dadb5ee4afd07f72d89fd086b4b22663200d12b338ff4a5bef8',
    baseHash:'362bb958240dd2973f0f7282682abd6f0574378ac82c6c6fe298755d07e80ab4' },
];
const round = n => +n.toFixed(5);
const rad = Math.PI / 180;
const read = async file => (await readFile(file, 'utf8')).replace(/\r\n/g,'\n');
const sha = s => createHash('sha256').update(s).digest('hex');

async function reference(root, {id, rev, track, parent, hash, baseHash}) {
  const recipePath = `catalog/production/legacy-fix-r${rev}/recipes/${id}.json`;
  const recipeText = await read(join(root, recipePath));
  const recipe = JSON.parse(recipeText);
  const specPath = `drill-anim/specs/${id}-lfx1.js`;
  const basePath = `drill-anim/specs/${parent}.js`;
  const baseSource = await read(join(root, basePath));
  if (recipe.id !== id || recipe.spec !== specPath || recipe.specSha256Lf !== hash ||
      sha(await read(join(root,specPath))) !== hash || sha(baseSource) !== baseHash) {
    throw new Error(`${id} Hub recipe/spec changed. Review adapter before rebuilding.`);
  }
  const base = JSON.parse(baseSource.split('export default ')[1].trim().replace(/;$/, ''));
  const { pose, timeline, nameEn, props, keyFrames } = base;
  // Only lfx1 changes to these frozen data-only parents: squat foot heading/knee
  // poles, or the V5 grasp instruction. Preserve all 240 samples and IK deltas.
  if (track === 'down') {
    for (const [side,sign] of [['left',1],['right',-1]]) {
      const foot = pose.base.feet[side];
      delete foot.poleLow;
      foot.heading = sign*20;
      foot.pole = [+(sign*(Math.abs(foot.at[0])+2*Math.sin(20*rad))).toFixed(4),
        0.5, +(2*Math.cos(20*rad)).toFixed(4)];
    }
  }
  return {
    format:'pose-hub-motion-reference@1', id, name:recipe.nameZh, nameEn,
    source:{recipe:recipePath, recipeSha256Lf:sha(recipeText), spec:specPath, specSha256Lf:hash,
      parent:basePath, parentSha256Lf:baseHash, model:recipe.model, hands:recipe.hands},
    driver:track, timeline, keyFrames, pose, props,
    ...(track==='curl' ? {v5:{hubGraspHands:['left','right']}} : {}),
    adaptation:{ target:'Studio Next 03', method:'reference-guided', exactReplay:false,
      sampled:'源时间轴的起止、停顿、半程和极值。参考文件保留原始轨道及骨盆、腕部和脚部目标。',
      authored:track==='down'
        ? '按源骨盆位移和脚位，使用 Next 03 腿长重算屈膝，并手调上肢及头颈。'
        : '按源弯举进度手调双肘角度，换用 Studio 标准抓握和双哑铃。' },
  };
}

// Next 03 rest geometry, metres. Build a sagittal two-link solution per side
// then undo the pelvis pitch so both feet keep their heading on the floor.
const rotation = (x,y=0,z=0) => new Quaternion().setFromEuler(new Euler(x,y,z,'XYZ'));
function angles(q) {
  const e = new Euler().setFromQuaternion(q,'XYZ');
  return [e.x,e.y,e.z].map(v => round(v/rad));
}
function squat(ref, index, progress) {
  const { tracks } = ref.timeline;
  const delta = key => tracks[key][index][1] - tracks[key][0][1];
  const offset = [0,round(delta('k1')+delta('kn1y')),round(delta('k2'))];
  const pitch = tracks.k3[index][1];
  const root = rotation(pitch*rad);
  const pose = {pelvis:[pitch,0,0],neck:[-pitch*0.45,0,0],head:[-pitch*0.32,0,0]};
  for (const [side,sign] of [['left',1],['right',-1]]) {
    const foot = ref.pose.base.feet[side];
    const heading = rotation(0,foot.heading*rad);
    const hip = new Vector3(sign*0.081543,-0.047591,-0.004532).applyQuaternion(root)
      .add(new Vector3(0,0.963329+offset[1],0.008229+offset[2]));
    const end = new Vector3(foot.at[0],0.090021,foot.at[1]-0.020776)
      .sub(hip).applyQuaternion(heading.clone().invert());
    const a = 0.40974, b = 0.41677;
    const knee = Math.acos(Math.max(-1,Math.min(1,(end.lengthSq()-a*a-b*b)/(2*a*b))));
    const thigh = Math.atan2(-end.z,Math.hypot(end.x,end.y)) -
      Math.atan2(b*Math.sin(knee),a+b*Math.cos(knee));
    const orient = heading.clone().multiply(rotation(0,0,Math.atan2(end.x,-end.y)))
      .multiply(rotation(thigh + 0.002965));
    const bend = Math.max(0,knee/rad - 3.703);
    pose[side+'Thigh'] = angles(root.clone().invert().multiply(orient));
    pose[side+'Shin'] = [round(bend),0,0];
    pose[side+'Foot'] = angles(orient.multiply(rotation(bend*rad)).invert().multiply(heading));
    pose[side+'UpperArm'] = [-pitch-88*progress,0,-sign*(78+9*progress)];
    pose[side+'Forearm'] = [0,-sign*8,0];
  }
  return {pelvisOffset:offset,pose};
}

function curl(p) {
  const angle = round(16+102*p);
  return {pose:{leftForearm:[0,-angle,0],rightForearm:[0,angle,0]},
    hands:{left:'grip',right:'grip'}};
}

function keyframes(ref) {
  const driver=ref.timeline.tracks[ref.driver];
  const frames=[];
  for (let i=0;i<driver.length;i++) {
    const [t,p] = driver[i];
    const prev = driver[i-1]?.[1], next = driver[i+1]?.[1];
    // Preserve the start and end of every hold and the nearest half-way sample.
    if (i && p===prev && (p===next || next===undefined)) continue;
    const half = p>0 && p<1;
    if (half && !(Math.abs(p-.5) < Math.abs(prev-.5) && Math.abs(p-.5) <= Math.abs(next-.5))) continue;
    const label = ref.driver==='down' ? (half?'屈膝':p?'最低点':'站立') : (half?'半程':p?'顶峰':'起始');
    frames.push({t,label,ground:true,ease:half?'in':'out',
      ...(ref.driver==='down'?squat(ref,i,p):curl(p))});
  }
  frames.push({...frames[0],t:ref.timeline.duration});
  return frames;
}

export async function buildMotions(hubRoot,outputDir) {
  const grip = JSON.parse(await read(new URL('../../skills/pose-studio/references/grip-curl.json',import.meta.url)));
  const refs = await Promise.all(samples.map(sample=>reference(hubRoot,sample)));
  await mkdir(outputDir,{recursive:true});
  for (const ref of refs) {
    const seq = {title:ref.name,base:'bboy-stand',duration:ref.timeline.duration,fps:30,
      stageOrigin:[0,0,0],look:grip.look,rom:{on:true,profile:'guard'},
      camera:{state:{p:ref.driver==='down'?[-3.3,1.25,2.3]:[-2.2,1.28,3.35],t:[0,0.9,0],f:31}},
      keyframes:keyframes(ref)};
    if (ref.driver==='curl') {
      seq.world = {objects:['left','right'].flatMap(side=>grip.world.objects.map(obj=>({
        ...obj,id:side+'-'+obj.id,...(obj.parent?{parent:side+'-'+obj.parent}:{grip:side}),
      })))};
    }
    await writeFile(join(outputDir,ref.id+'.json'),JSON.stringify(seq,null,2)+'\n');
    await writeFile(join(outputDir,ref.id+'.ref.json'),JSON.stringify(ref)+'\n');
  }
}
