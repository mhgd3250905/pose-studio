// node tests/next03-face.mjs [site]
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from './harness.mjs';

async function checkAttachments() {
  const s=window.__poseStudio, T=s.mob.THREE, head=s.bones.head;
  const face=head.getObjectByName('comic-face'), hair=head.children.find(m=>m.userData.__hair);
  const check=(ok,why)=>{ if(!ok) throw Error(why); };
  check(face && hair && s.face.available && s.hair.available,'Missing head attachments');
  const panels=face.children;
  for(const panel of panels){
    let count=0;
    panel.traverse(m=>{
      if(!m.isMesh) return;
      const p=m.geometry.attributes.position;
      check(m.userData.__face && p.count>=3 && p.array.every(Number.isFinite),panel.name);
      count++;
    });
    check(!!count===!panel.name.endsWith('-none'),'Missing or spurious geometry in '+panel.name);
  }
  for(const preset of s.face.presets){
    s.face.setPreset(preset.id,{undoable:false,silent:true});
    const visible=panels.filter(g=>g.visible).map(g=>g.name);
    check(s.face.matchPreset()===preset.id && visible.length===3 &&
      ['eye','mouth','brow'].every(k=>visible.includes(k+'-'+preset[k])),preset.id);
  }
  for(const {id} of s.hair.styles){
    s.hair.set({style:id},{silent:true});
    const visible=hair.children.filter(m=>m.visible && m.userData.hairStyle);
    check(s.hair.state.style===id && (id==='none' ? !visible.length :
      visible.length && visible.every(m=>m.userData.hairStyle===id)),id);
  }

  // The oval eyes are embedded at the back. Check centre clearance from
  // the posed skin, not the distance to an unskinned or cached proxy.
  let skin;
  s.bones.pelvis.parent.traverse(m=>{ if(m.isSkinnedMesh && m.userData.bodyHead && !m.userData.__outline) skin=m; });
  s.face.setPreset('classic',{undoable:false,silent:true});
  s.hair.set({style:'mid'},{silent:true});
  function clearance() {
    s.bones.pelvis.parent.updateMatrixWorld(true);
    skin.skeleton.update();
    const inverse=head.matrixWorld.clone().invert(), local=inverse.clone().multiply(skin.matrixWorld);
    const g=skin.geometry, ix=g.index.array;
    const pts=Array.from({length:g.attributes.position.count},(_,i)=>skin.getVertexPosition(i,new T.Vector3()).applyMatrix4(local));
    const eyes=face.getObjectByName('eye-dot').children;
    check(eyes.length===2,'Missing classic eyes');
    return eyes.map(side=>{
      const c=side.children[0].getWorldPosition(new T.Vector3()).applyMatrix4(inverse);
      const ray=new T.Ray(new T.Vector3(c.x,c.y,.25),new T.Vector3(0,0,-1)),hit=new T.Vector3();
      let front=-Infinity;
      for(let i=0;i<ix.length;i+=3){
        if(ray.intersectTriangle(pts[ix[i]],pts[ix[i+1]],pts[ix[i+2]],false,hit))front=Math.max(front,hit.z);
      }
      return (c.z-front)*1000;
    });
  }
  const rest=clearance(), initial=head.quaternion.clone();
  // The old eye and mouth patches bridged the surface with 52 mm edges.
  // Check the actual triangles in the neutral pose, before moving the head.
  const g=skin.geometry, ix=g.index.array;
  const points=Array.from({length:g.attributes.position.count},(_,i)=>
    skin.getVertexPosition(i,new T.Vector3()).applyMatrix4(skin.matrixWorld).multiplyScalar(1000));
  const center=new T.Vector3(), ab=new T.Vector3(), ac=new T.Vector3();
  let maxEdge=0, triangles=0;
  for(let k=0;k<ix.length;k+=3){
    const a=points[ix[k]],b=points[ix[k+1]],c=points[ix[k+2]];
    center.addVectors(a,b).add(c).multiplyScalar(1/3);
    if(center.z<80 || Math.abs(center.x)>55 || center.y<1505 || center.y>1640)continue;
    check(ab.subVectors(b,a).cross(ac.subVectors(c,a)).z>0,'Folded face triangle '+k/3);
    maxEdge=Math.max(maxEdge,a.distanceTo(b),b.distanceTo(c),c.distanceTo(a));
    triangles++;
  }
  check(triangles>3000 && maxEdge<12,'Facial coverage or spacing: '+triangles+' triangles, '+maxEdge+' mm');
  s.setJointEuler('head',[12,20,-8]);
  const turned=clearance();
  check(head.quaternion.angleTo(initial)>.2,'Head did not rotate');
  for(const inspect of [false,true]){
    await s.inspectBody(inspect);
    check(s.wardrobe.inspecting===inspect && s.face.matchPreset()==='classic' && s.hair.state.style==='mid','Lost look on inspect toggle');
  }
  return {triangles,maxEdge,panels:panels.length,presets:s.face.presets.length,hair:s.hair.styles.length,rest,turned,restored:clearance()};
}

const server=await serve(process.argv[2]||'site',0);
let b;
try{
  b=await chromium.launch({headless:true,args:process.platform==='win32' ?
    ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist'] :
    ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const page=await b.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  for(const id of ['next3','next2']){
    await page.goto('http://127.0.0.1:'+server.address().port+'/?body='+id+'&inspect=1&clean=1&anim=base-tpose&ssol=0');
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    const [body,fix]=await page.evaluate(()=>[window.__poseStudio.wardrobe?.catalog.body,window.__toonInfo.faceFix]);
    assert.equal(body,'body-'+id+'.glb');
    if(id==='next2'){
      assert.ok(!fix.surface && fix.active>0,'Next 02 lost its legacy face pass');
      continue;
    }
    assert.equal(fix.surface,'loft-v1');
    const r=await page.evaluate(checkAttachments);
    assert.deepEqual([r.panels,r.presets,r.hair],[29,12,12]);
    for(const pair of [r.rest,r.turned,r.restored])for(const mm of pair)assert.ok(Math.abs(mm-2)<.01,'Eye clearance '+mm+' mm');
    console.log(r);
  }
  assert.deepEqual(errors,[]);
} finally { await b?.close(); server.close(); }
