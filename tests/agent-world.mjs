import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { open, serve } from './harness.mjs';
const server=await serve('site',0);
const near=(v,expected)=>assert.ok(v.length===expected.length && v.every((x,i)=>Math.abs(x-expected[i])<.0002), JSON.stringify({v,expected}));
let b;
try {
  b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,
    args:process.platform==='win32'?['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
      ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const {p,errs}=await open(b,'http://127.0.0.1:'+server.address().port+'/?studio=next&anim=bboy-stand&clean=1');
  p.on('console',m=>{if (/INVALID_OPERATION|Shader Error|GL_INVALID/.test(m.text())) errs.push(m.text());});
  const call=(method,...args)=>p.evaluate(([method,...args])=>window.__poseStudio.agent[method](...args),[method,...args]);
  const patch=world=>call('patchSpec',{world});
  const world={origin:[.25,0,0],objects:[
    {id:'step',type:'box',size:[.6,.2,.4],position:[0,.1,0],parent:'deck',material:'wood'},
    {id:'deck',type:'group',position:[.25,0,0]},
    {id:'ball',type:'sphere',size:[.12,.12,.12],attach:'rightHand'},
  ]};
  const first=await call('applySpec',{world,camera:{focus:'step',position:[.5,1,3],fov:32}});
  near(first.camera.t,[.5,.1,0]);
  assert.equal(first.camera.f,32);
  near(first.world.objects[0].min,[.2,0,-.2]);
  near(first.world.objects[1].max,[.8,.2,.2]);
  near(first.world.objects[2].position,first.jointPositions.rightHand);
  const moved=await call('patchSpec',{pelvisOffsetDelta:[.3,0,0]});
  near(moved.world.objects[2].position,moved.jointPositions.rightHand);
  near(moved.world.objects[0].position,first.world.objects[0].position);
  assert.ok(moved.jointPositions.rightHand[0]-first.jointPositions.rightHand[0]>.29);
  for (const objects of [
    [{id:'deck',remove:true}],[{id:'step',rotation:[1,2]}],[{id:'step',colour:'#aa1133'}],
    [{id:'deck',parent:'step'}],[{id:'bad',type:'glb',src:'../asset.glb'}],
  ]) await assert.rejects(patch({objects}),/world.objects/);
  await assert.rejects(call('patchSpec',{world:{objects:[]},camera:{focus:'step'}}),/focus/);
  assert.deepEqual((await call('inspect')).spec.world,world);
  const shot=()=>p.evaluate(()=>{
    const data=__poseStudio.agent.render({mode:'photo',frame:false,ratio:'16:9'}).dataUrl;
    let h=0; for(let i=0;i<data.length;i++) h=Math.imul(h,31)+data.charCodeAt(i)|0;
    return h;
  });
  const plain=await shot();
  const lights=['ambient','point','directional','spot'].map((type,i)=>({type,id:'lamp'+i,color:'#ff3377',intensity:.8}));
  await patch({lights});
  assert.notEqual(await shot(),plain);
  const changed=await patch({background:'#112233',lights:[{id:'lamp1',remove:true}],objects:[
    {id:'ball',attach:null,position:[1,0,0]},{id:'step',parent:null},{id:'deck',remove:true}]});
  assert.equal(changed.world.lights.length,3);
  near(changed.world.objects[1].position,[1.25,0,0]);
  const code=await p.evaluate(()=>__poseStudio.exportCode());
  assert.equal((await patch(null)).world,null);
  await p.evaluate(async code=>{await __poseStudio.loadCode(code);},code);
  assert.deepEqual((await call('inspect')).spec.world,changed.spec.world);
  assert.notEqual(await shot(),plain);
  assert.equal((await call('applySpec',{})).world,null);
  await p.route('**/props/sample.glb',route=>route.fulfill({path:'site/model/wardrobe/next3/loose-shorts.glb',contentType:'model/gltf-binary'}));
  const model=await patch({objects:[{id:'sample',type:'glb',src:'props/sample.glb',size:[.4,.5,.3]}]});
  near(model.world.objects[0].size,[.4,.5,.3]);
  await shot();
  const seq={duration:1,fps:8,world,keyframes:[{t:0}],cameraTrack:{orbit:70,follow:'pelvis',keys:[{t:0,p:[0,0,3]},{t:1,p:[0,.3,2]}]}};
  const report=await call('loadSequence',seq);
  assert.equal(report.totalFrames,9);
  const frame=i=>p.evaluate(i=>__poseStudio.agent.renderSequenceFrame(i,{mode:'view',w:256,h:144}).camera,i);
  const start=await frame(0),mid=await frame(4),end=await frame(8);
  assert.notDeepEqual(start.p,mid.p);
  assert.notDeepEqual(end.p,mid.p);
  near(mid.p,(await frame(4)).p);
  await call('loadSequence',{...seq,keyframes:[{t:0},{t:1,pelvisOffset:[.4,0,0]}]});
  await frame(8);
  const last=await call('inspect');
  near(last.camera.t,last.jointPositions.pelvis);
  near(last.world.objects[2].position,last.jointPositions.rightHand);
  assert.ok(last.camera.t[0]-start.t[0]>.39);
  // Sample real skinned vertices and faces in each handle's own frame.
  const samples=await p.evaluate(async ()=>{
    const {GLTFLoader}=await import('three/addons/GLTFLoader.js');
    const {MeshoptDecoder}=await import('three/addons/meshopt_decoder.module.js');
    const {createFingerRig,poses,correction,digits}=await import('./finger-rig.js');
    const {buildObjects}=await import('./world-objects.js');
    const {Vector3}=await import('three');
    const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .loadAsync('./model/wardrobe/body-next3.glb');
    scene.updateMatrixWorld(true);
    const skins=[];
    scene.traverse(m=>{if(m.isSkinnedMesh) skins.push(m);});
    const mesh=skins[2], bones=Object.fromEntries(mesh.skeleton.bones.map(b=>[b.name,b]));
    const rig=createFingerRig(mesh,bones);
    const {skinIndex,skinWeight,position}=mesh.geometry.attributes;
    const reports=[];
    for(const side of ['left','right']) {
      rig.apply(side,poses.grip);
      for(const name of ['relaxed','support','fist']) {
        const slot=mesh.morphTargetDictionary[side+'Hand'+name[0].toUpperCase()+name.slice(1)];
        mesh.morphTargetInfluences[slot]=correction(poses.grip,name);
      }
      const set=await buildObjects([{type:'cylinder',id:'handle',grip:side}],{bones});
      const cylinder=set.root.getObjectByName('handle').children[0];
      const {radiusTop,height}=cylinder.geometry.parameters;
      const intoHandle=cylinder.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
      const q=new Vector3(), contact=Object.fromEntries(['palm',...digits].map(k=>[k,0]));
      let min=Infinity, minSurface=Infinity;
      const coords=[];
      const gap=v=>1000*(Math.hypot(v.x,v.z)-radiusTop);
      for(let i=0;i<position.count;i++){
        mesh.getVertexPosition(i,q).applyMatrix4(intoHandle);
        if(Math.abs(q.y)>height/2 || Math.hypot(q.x,q.z)>.06) continue;
        coords[i]=q.clone();
        const d=gap(q);
        min=Math.min(min,d);
        if(d>1.5) continue;
        let a=0;
        for(let k=1;k<4;k++) if(skinWeight.getComponent(i,k)>skinWeight.getComponent(i,a)) a=k;
        const name=mesh.skeleton.bones[skinIndex.getComponent(i,a)].name;
        const digit=name.split('_')[1] || 'palm';
        contact[digit]++;
      }
      const ix=mesh.geometry.index.array;
      for(let i=0;i<ix.length;i+=3) {
        const a=coords[ix[i]],b=coords[ix[i+1]],c=coords[ix[i+2]];
        if(!a||!b||!c) continue;
        minSurface=Math.min(minSurface,gap(q.lerpVectors(a,b,.5)),gap(q.lerpVectors(a,c,.5)),gap(q.lerpVectors(b,c,.5)),gap(q.copy(a).add(b).add(c).multiplyScalar(1/3)));
      }
      reports.push({side,radiusTop,height,min,minSurface,contact});
      set.dispose();
    }
    return reports;
  });
  for(const {side,radiusTop,height,min,minSurface,contact} of samples) {
    console.log('Grip clearance (mm)',side,{min,minSurface,contact});
    assert.equal(radiusTop,.016);
    assert.equal(height,.165);
    assert.ok(min>=0 && min<.8 && minSurface>=0);
    for(const count of Object.values(contact)) assert.ok(count>=5);
  }
  const held={objects:[{id:'rod',type:'cylinder',grip:'right'}]};
  const grip=await call('applySpec',{world:held});
  assert.equal(grip.hands.right,'grip');
  assert.equal(grip.hands.left,'open');
  const heldCode=await p.evaluate(()=>__poseStudio.exportCode());
  await call('applySpec',{});
  const again=await call('applySpec',{code:heldCode});
  assert.deepEqual(again.hands,grip.hands);
  near(again.world.objects[0].position,grip.world.objects[0].position);
  await assert.rejects(patch({objects:[{id:'rod',size:[1,1,1]}]}),/grip/);
  await call('loadSequence',{world:held,duration:1,fps:8,keyframes:[{t:0},{t:1,pose:{rightForearm:[0,100,0]}}]});
  for(const i of [0,4,8,0]) {
    await frame(i);
    const snap=await call('inspect');
    assert.equal(snap.hands.right,'grip');
    assert.deepEqual(snap.fingers.right,grip.fingers.right);
    const handle=snap.world.objects[0].position;
    const dist=Math.hypot(...handle.map((x,n)=>x-snap.jointPositions.rightHand[n]));
    assert.ok(Math.abs(dist-.07265)<.0002);
  }
  assert.deepEqual(errs,[]);
  console.log('PASS world geometry, patch, lighting, code, GLB, hand attachment, orbit and follow');
} finally {
  await b?.close();
  server.close();
}
