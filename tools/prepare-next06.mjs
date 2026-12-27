// Rebuild the local runtime index or check an already prepared, portable set.
// GLBs, source poses and their index are private data and stay in ignored paths.
import { createHash } from 'node:crypto';
import { readFile,writeFile } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { fileURLToPath } from 'node:url';

const check=process.argv.includes('--check');
const root=fileURLToPath(new URL('../',import.meta.url));
const props=resolve(process.env.POSE_STUDIO_PROPS_DIR || join(root,'site','props'));
const read=async file=>JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''));
const file=join(props,'next06.json');
const config=check ? await read(file) : { models:{}, clips:{} };
const sources={
  SixStep:{fps:30,count:75,path:'六步-Next04-V14/styled-六步-V14.json',title:'六步 · 低位后撑',
    camera:{p:[-.065,1.28,5.48],t:[-.065,.16,.08],f:26}},
  Flare:{fps:120,count:162,path:'标准Flare-Next04/styled-标准Flare.json',title:'托马斯全旋',
    camera:{p:[0,1.28,5.54],t:[0,.40,0],f:29}},
};
for(const [id,index] of [['yellow','glb-pose-next06-yellow.json'],['black','glb-pose.json']]){
  const src=check ? config.models?.[id] : (await read(join(props,index))).src;
  if(!/^props\/[a-f0-9]{64}\.glb$/.test(src))throw Error('06 角色路径无效 '+id);
  const bytes=await readFile(join(props,src.slice(6)));
  if('props/'+createHash('sha256').update(bytes).digest('hex')+'.glb'!==src)
    throw Error('06 模型与索引的校验值不符 '+id);
  if(bytes.toString('ascii',0,4)!=='glTF' || bytes.readUInt32LE(4)!==2 || bytes.readUInt32LE(8)!==bytes.length)
    throw Error('GLB 头部或长度无效 '+id);
  const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  const joints=gltf.skins?.[0]?.joints;
  const names=gltf.materials?.map(m=>m.name)??[];
  const required=id==='yellow'?['Body','Eye outline','Eye white','Track shorts','Turned edges','Suede 04']:['Suit'];
  if(joints?.length!==114 || joints.filter(i=>gltf.nodes[i].name?.startsWith('hlp_')).length!==38 ||
     !required.every(m=>names.includes(m)) || [...gltf.buffers,...(gltf.images||[])].some(item=>item.uri))
    throw Error('06 骨架、材质或内嵌资源不匹配 '+id);
  for(const [name,{count,fps}] of Object.entries(sources)){
    const clip=gltf.animations?.find(a=>a.name===name);
    // The looping endpoint is in the GLB only. Some shoe tracks are oversampled.
    if(!clip?.channels.length || !clip.samplers.length || !clip.samplers.every(s=>{
      const t=gltf.accessors[s.input];
      return t?.count>=count+1 && Math.abs(t.max?.[0]-count/fps)<1e-5;
    }))throw Error(id+' 缺少完整动作 '+name);
  }
  config.models[id]=src;
}
for(const [name,{path,count,title,camera,fps}] of Object.entries(sources)){
  const seq=check ? config.clips?.[name] : await read(join(root,'pose-library','展示动作',path));
  if(seq?.fps!==fps || seq.keyframes?.length!==count ||
     !seq.keyframes.every((key,i)=>Number.isFinite(key.t) && Math.abs(key.t-i/fps)<1e-5 && key.pose))
    throw Error('06 关键帧或时间戳不匹配 '+name);
  if(!check)config.clips[name]={title,base:'bboy-stand',fps,keyframes:seq.keyframes,camera};
}
if(!check)await writeFile(file,JSON.stringify(config));
console.log(check?'Next 06 本机索引、模型、动画和关键帧检查通过':'Next 06 本机素材索引已生成',file);
