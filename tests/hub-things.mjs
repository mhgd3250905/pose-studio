import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {browser,serve} from './harness.mjs';
import {verifyFile} from '../tools/hub-pilot/catalog.mjs';

const [root='out/hub-cloud/things',base='out/hub-cloud/full',out='out/hub-cloud/things-check']=process.argv.slice(2);
const entries=JSON.parse(fs.readFileSync(path.join(root,'entries.json')));
assert.equal(entries.length,36);
const files=new Map();
const worlds=[];
for(const e of entries) {
  for(const f of [...Object.values(e.files),...e.dependencies]) {
    const {name,bytes}=verifyFile(fs.existsSync(path.join(root,'files',f.sha256+'.'+f.ext))?root:base,f);
    if(f.ext==='glb') files.set(name,bytes);
    else worlds.push({id:e.id,spec:JSON.parse(bytes)});
  }
}
fs.mkdirSync(out,{recursive:true});
const b=await browser(),srv=await serve('site',0);
try {
  const p=await b.newPage({viewport:{width:1024,height:720}});
  const errors=[];
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url());});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await p.route('**/props/*.glb',route=>route.fulfill({body:files.get(path.basename(route.request().url())),contentType:'model/gltf-binary'}));
  await p.route('**/check.html',route=>route.fulfill({contentType:'text/html',body:'<link rel="icon" href="data:,"><style>body{margin:0;background:#f6f3ea}</style><script type="importmap">{"imports":{"three":"./vendor/three.module.min.js","three/addons/":"./vendor/addons/"}}</script>'}));
  await p.goto('http://127.0.0.1:'+srv.address().port+'/check.html');
  const summary=await p.evaluate(async({entries,worlds})=>{
    const T=await import('three');
    const {createAgentWorld}=await import('./agent-world.js');
    const {GLTFLoader}=await import('./vendor/addons/GLTFLoader.js');
    const scene=new T.Scene(),world=createAgentWorld(scene,{},()=>{});
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
    renderer.setSize(256,240);
    renderer.setClearColor(0xf6f3ea);
    const camera=new T.OrthographicCamera(-1,1,1,-1,.001,40);
    const lamp=new T.DirectionalLight(0xfff1da,2.2);
    lamp.position.set(-2,4,3);
    scene.add(lamp,new T.HemisphereLight(0xffffff,0xd5d9e7,1.9));
    const results=[];
    function check(ok,msg){if(!ok)throw Error(msg);}
    function shot(id,obj) {
      const box=new T.Box3().setFromObject(obj,true);
      const size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
      const half=Math.max(size.x,size.y,size.z)*.68;
      camera.left=camera.bottom=-half;
      camera.right=camera.top=half;
      // Selected Blender orthographic camera directions transformed from Z-up to Y-up.
      const direction=id.startsWith('sandwich')?[-.3665365,.3775327,.8503647]:
        id.startsWith('muffin')?[-.2665913,.2895731,.9192804]:
        id.startsWith('hoodie')?[-.2668329,.1098722,.9574593]:[.4,.45,1];
      camera.position.copy(center).add(new T.Vector3(...direction).multiplyScalar(4));
      camera.lookAt(center);
      camera.updateProjectionMatrix();
      renderer.render(scene,camera);
      const img=document.createElement('img');
      img.src=renderer.domElement.toDataURL();
      img.alt=id;
      img.style.verticalAlign='top';
      document.body.appendChild(img);
    }
    for(const e of entries.filter(a=>a.files.glb)) {
      const src='props/'+e.files.glb.sha256+'.glb';
      await world.load({objects:[{type:'glb',id:e.id,src}]});
      const obj=world.inspect().objects[0];
      for(const field of ['min','max'])check(obj[field].every((v,i)=>Math.abs(v-e.boundsM[field][i])<.00001),e.id+' bounds');
      const textures=new Set();
      scene.traverse(o=>{if(o.material?.map)textures.add(o.material.map.image);});
      check(textures.size===e.textures&&[...textures].every(im=>im.width>0),e.id+' textures '+textures.size);
      if(e.id==='grip-32')check(obj.size.every((v,i)=>Math.abs(v-[.032,.032,.165][i])<.00001),'grip');
      if(!e.id.includes('-part-'))shot(e.id,scene);
      if(e.animation){
        const g=await new GLTFLoader().loadAsync(src);
        const mixer=new T.AnimationMixer(g.scene);
        const action=mixer.clipAction(g.animations[0]);
        action.setLoop(T.LoopOnce,1);
        action.clampWhenFinished=true;
        action.play();
        const heights=[1,60,120].map(frame=>{
          mixer.setTime(frame/30);
          return new T.Box3().setFromObject(g.scene,true).max.y;
        });
        check(Math.abs(heights[0]-heights[2])<.00001&&heights[1]>heights[0]+.02,e.id+' animation '+heights);
        if(['sandwich-deluxe','muffin-all'].includes(e.id)) {
          await world.load(null);
          action.reset().play();
          mixer.setTime(2);
          scene.add(g.scene);
          shot(e.id+' exploded',g.scene);
          scene.remove(g.scene);
        }
        results.push({id:e.id,heights});
      }
    }
    const combination=['sandwich-deluxe','muffin-all','hoodie-v5-sketch'].map((id,i)=>({
      id,type:'glb',src:'props/'+entries.find(e=>e.id===id).files.glb.sha256+'.glb',
      position:[(i-1)*.7,0,0],scale:i===2?[.5,.5,.5]:[2,2,2],...(i===1?{color:'#ffd8ae'}:{})}));
    for(const {id,spec} of [...worlds,{id:'combined',spec:{objects:combination}}]) {
      await world.load(spec);
      const saved=JSON.stringify(world.snapshot()),before=world.inspect();
      if(id==='sandwich-stack'){
        const expected=entries.find(e=>e.id==='sandwich-deluxe').boundsM;
        const box=new T.Box3().setFromObject(scene,true);
        for(const field of ['min','max'])check(box[field].toArray().every((v,i)=>Math.abs(v-expected[field][i])<.00001),'assembly');
        shot(id,scene);
      }
      if(id==='combined')shot(id,scene);
      await world.load(null);
      await world.load(JSON.parse(saved).world);
      check(JSON.stringify(world.inspect())===JSON.stringify(before),id+' reopen');
      check(before.objects.length===spec.objects.length,id+' components');
      results.push({id,count:spec.objects.length});
    }
    return results;
  },{entries,worlds});
  await p.screenshot({path:path.join(out,'reload.png'),fullPage:true});
  const original=process.argv[5];
  if(original) {
    const paths=['实物/塞百问','实物/汉堡王麦芬/厚涂手绘版','人物/短发卫衣男/PoseHub-V5手绘参考版'];
    const images=paths.map(dir=>fs.readFileSync(path.join(original,dir,'Preview.png')).toString('base64'));
    await p.evaluate(async images=>{
      const row=document.createElement('div');
      document.body.prepend(row);
      for(const src of images){
        const img=new Image();
        img.width=340;
        img.src='data:image/png;base64,'+src;
        await img.decode();
        row.appendChild(img);
      }
    },images);
    await p.screenshot({path:path.join(out,'compare.png'),fullPage:true});
  }
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,'reload.json'),JSON.stringify(summary,null,2)+'\n');
  console.log(summary);
} finally {await b.close();srv.close();}
