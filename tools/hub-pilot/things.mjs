import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {scan,verifyFile} from './catalog.mjs';
import {validateGLB} from '../../site/world-objects.js';
import {Box3,Matrix4,Vector3,Quaternion} from '../../site/vendor/three.module.min.js';

const [work,out,repo,full]=process.argv.slice(2);
if(!full) throw Error('node tools/hub-pilot/things.mjs <work> <new out> <Hub repo> <V02 enhanced directory>');
const read=(dir,file)=>fs.readFileSync(path.join(dir,file));
const sha=b=>createHash('sha256').update(b).digest('hex');
const encode=obj=>Buffer.from(JSON.stringify(obj)+'\n');
const objects=new Map(),entries=[];
const base=JSON.parse(read(full,'catalog.json'));
assert.equal(base.commit,'958341413e1f83f494829b34d4e9599d02ba55e1');
const hub=name=>JSON.parse(execFileSync('git',['-C',repo,'show',base.commit+':breaking-sci/assets/indie-studio/'+name+'.json']));
const names={
  'sandwich-deluxe':'塞百问芝士蛋方三明治 · 火腿黄瓜',
  'sandwich-classic':'塞百问芝士蛋方三明治 · 经典生菜',
  'muffin-cheese-egg':'汉堡王早餐麦芬 · 芝士蛋',
  'muffin-beef-cheese':'汉堡王早餐麦芬 · 牛肉芝士',
  'muffin-beef-egg':'汉堡王早餐麦芬 · 牛肉蛋',
  'muffin-all':'汉堡王早餐麦芬 · 牛肉蛋加芝士',
  'hoodie-v5-sketch':'短发卫衣男 · V5 手绘展示',
  'grip-32':'圆柱握把 32 × 165 mm',
};
const partNames={'bread-bottom':'下片面包','cheese-slice':'芝士片','egg-block':'方蛋','lettuce-leaf':'生菜叶',
  'cucumber-slice':'黄瓜片','ham-slice':'火腿片','bread-top':'上片面包'};
const families={sandwich:['塞百问','赛百味','芝士蛋方三明治'],muffin:['汉堡王','早餐麦芬','麦满分'],
  hoodie:['短发卫衣男','卫衣男','手绘人物'],grip:['32 mm 握把','32毫米握把','握柄']};

function file(bytes,ext) {
  const f={sha256:sha(bytes),bytes:bytes.length,ext};
  if(ext==='json') scan(bytes);
  objects.set(f.sha256+'.'+ext,bytes);
  return f;
}
function add(e) {
  const item={aliases:[],dependencies:[],...e,visibility:'public',review:'checked'};
  item.version='v'+sha(encode(item)).slice(0,16);
  scan(encode(item));
  entries.push(item);
}
function bounds(g) {
  const box=new Box3();
  function visit(i,parent) {
    const n=g.nodes[i];
    assert(!n.scale&&!n.matrix,'unexpected transform');
    const matrix=parent.clone().multiply(new Matrix4().makeTranslation(...(n.translation??[0,0,0])));
    if(n.rotation) matrix.multiply(new Matrix4().makeRotationFromQuaternion(new Quaternion(...n.rotation)));
    for(const p of g.meshes[n.mesh].primitives) {
      const a=g.accessors[p.attributes.POSITION];
      box.union(new Box3(new Vector3(...a.min),new Vector3(...a.max)).applyMatrix4(matrix));
    }
    for(const c of n.children??[]) visit(c,matrix);
  }
  for(const i of g.scenes[g.scene].nodes) visit(i,new Matrix4());
  return {min:box.min.toArray(),max:box.max.toArray()};
}
const models=JSON.parse(read(work,'report.json'));
assert.equal(models.length,34);
for(const m of models) {
  const {id,family,piece,animated,components}=m;
  const b=read(work,id+'.glb');
  assert.equal(sha(b),m.sha256);
  validateGLB(b);
  const raw=b.subarray(20,20+b.readUInt32LE(12));
  scan(raw);
  const gltf=JSON.parse(raw);
  assert(!gltf.skins&&!gltf.buffers.some(b=>b.uri)&&!(gltf.images??[]).some(i=>i.uri));
  if(animated) {
    assert.equal(gltf.animations.length,1);
    assert.equal(gltf.animations[0].channels.length,components-1);
    for(const sam of gltf.animations[0].samplers) assert.equal(gltf.accessors[sam.input].count,120);
  }
  const part=id.replace('sandwich-part-','').replace(/-\d+$/,'');
  const name=names[id]??(family==='muffin'?'麦芬部件 · '+piece.split(' · ')[0]:
    '三明治部件 · '+partNames[part]+' '+(id.match(/\d+$/)?.[0]??''));
  assert(!name.includes('undefined'));
  const parent=family==='sandwich'?'sandwich-deluxe':'muffin-all';
  const tags=family==='hoodie'?['人物','展示模型','T 字姿态','不可驱动','不可换装']:
    family==='grip'?['器械','圆柱','32mm','握把']:['食物',piece?'独立部件':'组装','手绘',family==='muffin'?'厚涂':'芝士蛋方'];
  const source=m.blend?{revision:m.scene,sha256:m.blend,archiveSha256:m.archive,scale:m.scale}:
    {revision:'studio-grip-32x165-v1',sha256:sha(fs.readFileSync(new URL('./things.py',import.meta.url)))};
  add({id,type:'object',name:name.trim(),en:id.replaceAll('-',' '),aliases:families[family],collection:'things-'+family,
    tags,source,components,boundsM:bounds(gltf),textures:gltf.images?.length??0,
    ...(piece?{related:[parent],...(m.assembledAt?{assembledAt:m.assembledAt}:{})}:{}),
    ...(animated?{animation:{frames:[1,60,120],fps:30,studioPlayback:false},loop:true}:{}),
    ...(family==='grip'?{contacts:{grip:{diameterM:.032,lengthM:.165,axis:'+Z',center:[0,0,0]}}}:{}),
    compatibility:['glb@2','studio-next03-static'],files:{glb:file(b,'glb')}});
}

function scene(id,name,collection,objects,parameters,source,meta={}) {
  const dependencies=objects.map(o=>o.glb);
  const spec={...parameters,objects:objects.map(({glb,...obj})=>({...obj,type:'glb',src:'props/'+glb.sha256+'.glb'}))};
  add({id,type:'scene',name,en:id.replaceAll('-',' '),collection,tags:['组合','场景',collection],
    ...meta,source,compatibility:['studio-next03'],dependencies,files:{world:file(encode(spec),'json')}});
}
const pieces=entries.filter(e=>e.assembledAt);
assert.equal(pieces.length,19);
scene('sandwich-stack','塞百问芝士蛋方三明治 · 19 件可拆组合','things-sandwich',
  pieces.map(e=>({id:e.id,position:e.assembledAt,glb:e.files.glb})),{},pieces[0].source,{related:pieces.map(e=>e.id)});
const layout=hub('layout-v7'),manifest=hub('manifest');
const lighting=manifest.style.lighting;
const props=[layout.background,...layout.sets.flatMap(set=>set.props)];
const placements=props.map(({asset,at,yawRadians=0})=>{
  const glb=base.entries.find(e=>e.id===asset).files.glb;
  assert.equal(glb.sha256,manifest.assets.find(a=>a.id===asset).sha256);
  verifyFile(full,glb);
  return {id:asset,glb,position:at,rotation:[0,yawRadians*180/Math.PI,0]};
});
scene('ep948-studio','EP948 · V7 摄影棚完整布局','ep948',placements,
  {background:lighting.backdrop,lights:[
    {id:'key',type:'point',position:lighting.light.slice(0,3),color:lighting.key,intensity:lighting.light[3]},
    {id:'fill',type:'ambient',color:lighting.fill,intensity:lighting.fillIntensity}]},
  {revision:base.commit,sha256:sha(encode({layout,manifest}))},
  {related:props.map(p=>p.asset),lighting,palette:manifest.assets.map(({id,palette})=>({id,palette}))});
assert.equal(new Set([...base.entries,...entries].map(e=>e.id)).size,base.entries.length+entries.length);
fs.mkdirSync(out);
fs.mkdirSync(path.join(out,'files'));
for(const [name,data] of objects) fs.writeFileSync(path.join(out,'files',name),data,{flag:'wx'});
fs.writeFileSync(path.join(out,'entries.json'),encode(entries),{flag:'wx'});
console.log({entries:entries.length,files:objects.size,sha256:sha(encode(entries))});
