// node tests/next03-outfit.mjs [site]
// Verify the live wardrobe including lazy loading, independent meshes,
// contact, pose replay and persistence. Uses empty browser contexts.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {serve} from './harness.mjs';
import {pushUp} from './support-fixture.mjs';

const site = process.argv[2] || 'site';
const flow = {top:'fitted-tee', bottom:'loose-pants', footwear:'flow-shoes'};
const variants = [
  ['flow-sprint','fitted-tank','loose-shorts','sage','slate'],
  ['flow-warmup','fitted-long','loose-pants','navy','stone'],
];
const expected = Object.values(flow).map(id => id+'.glb').sort();
const samples = ['bboy-stand','base-sit','bboy-handstand','bboy-airchair-a','bboy-airchair-b','bboy-onehand'].map(id => {
  const {q} = JSON.parse(readFileSync(join(site,'anim',id+'-v3r3.json'))).frames[0];
  return {id, q, p:[0,0,0]};
});
samples.push({id:'push',...pushUp});
const errors = [];

async function checkFit(poses) {
  const s = window.__poseStudio, w = s.wardrobe, root = s.bones.pelvis.parent, T = s.mob.THREE;
  s.mob.pause();
  const clothes = [], body = [];
  root.traverse(m => {
    if (!m.isSkinnedMesh || m.userData.__outline || m.parent.isSkinnedMesh) return;
    (m.userData.wardrobe ? clothes : body).push(m);
  });
  const ensure = (value,msg) => { if(!value) throw Error(msg); };
  const update = () => {
    window.__wristFix.update();
    window.__jointFix.update();
    root.updateMatrixWorld(true);
  };
  const wear = slot => clothes.filter(m => m.userData.wardrobe.slot === slot);
  const tee = wear('top')[0], pants = wear('bottom')[0], shoes = wear('footwear');
  const expectClothes = w.selection.bottom === 'none' ? 4 : 5;
  ensure(body.length === 3 && clothes.length === expectClothes && shoes.length === 3,'Missing meshes');
  for (const m of clothes) {
    const g = m.geometry, a = g.attributes;
    const {slot,id} = m.userData.wardrobe;
    ensure(id === w.selection[slot],'Unexpected garment '+m.name);
    ensure(m.visible && m.skeleton === body[0].skeleton && m.userData.wardrobe.fit === 'next3',m.name);
    ensure(!body.some(b => b.geometry === g) && a.pickJ && a.toonW && m.children.some(c => c.userData.__outline),'Detached '+m.name);
    if (!shoes.includes(m)) {
      const color = w.palettes[slot].find(c => c.id === w.colors[slot]);
      ensure('#'+m.material.uniforms.uBase.value[slot==='top'?1:2].getHexString() === color.base,'Fabric color '+id);
      ensure(a._drape.itemSize === 3 && a._tailoring.itemSize === 3 && a._finish.itemSize === 2,'Cloth data');
      ensure(m.material.defines.FLOW_PANELS && m.material.side === T.DoubleSide,'Panel shading');
      if(id==='fitted-tank'){
        const stitch=a._stitch;
        ensure(stitch?.itemSize===2 && stitch.count===a.position.count,'Binding data');
        for(let i=0;i<stitch.count;i++){
          const x=stitch.getX(i), y=stitch.getY(i);
          ensure((x===-1 && y===-1) || (Number.isInteger(x) && 0<=x && x<y && y<i && Number.isInteger(y)),'Stitch order');
        }
      }
      for (let i=0;i<a.position.count;i++) {
        const id = a._drape.getX(i), share = a._drape.getY(i);
        ensure(Number.isInteger(id) && id>=0 && id<body[1].geometry.attributes.position.count && share>=0 && share<=1,'Anchor');
      }
    }
  }
  const pt = new T.Vector3();
  const snapshot = () => clothes.map(m => m.geometry.attributes.position.array.slice());
  const residual = ref => {
    let peak=0;
    for (const [i,m] of clothes.entries()) {
      const a=m.geometry.attributes.position.array;
      for(let j=0;j<a.length;j++) peak=Math.max(peak,Math.abs(a[j]-ref[i][j]));
    }
    return peak;
  };
  let floor = Infinity, resets = 0, peak = 0;
  for (const pose of poses) {
    s.PS.importObj({v:1,...pose},false);
    update();
    for (const m of clothes) {
      const a=m.geometry.attributes;
      for(let i=0;i<a.position.count;i++) {
        m.getVertexPosition(i,pt).applyMatrix4(m.matrixWorld);
        ensure(Number.isFinite(pt.lengthSq()) && pt.lengthSq()<12,'Invalid '+m.name+' at '+pose.id);
        if(pose.id==='bboy-stand' && shoes.includes(m))floor=Math.min(floor,pt.y);
      }
    }
    const ref = snapshot(), q = JSON.stringify(s.getState().q);
    await s.inspectBody(true);
    update();
    ensure(clothes.every(m=>!m.visible) && w.coverageStats.body.every(b=>b.culled===0),'Mask not restored');
    await s.inspectBody(false);
    update();
    ensure(clothes.every(m=>m.visible) && w.coverageStats.body.some(b=>b.culled>0),'Missing cover');
    s.tissue.setEnabled(false);update();
    s.tissue.setEnabled(true);update();
    ensure(JSON.stringify(s.getState().q)===q,'Pose drift');
    peak=Math.max(peak,residual(ref));
    resets++;
  }
  ensure(Math.abs(floor)<.001,'Sole missed floor '+floor);
  ensure(peak<.0001,'Accumulated movement '+peak);
  const rest = () => {s.PS.importObj({v:1,q:{},p:[0,0,0]},false);update();};
  rest();
  const ref = snapshot();
  s.setJointEuler('leftUpperArm',[0,0,-78]);
  s.setJointEuler('leftFoot',[-34,0,0]);
  update();
  const delta = m => {
    const i=clothes.indexOf(m);
    return m.geometry.attributes.position.array.reduce((max,x,k)=>Math.max(max,Math.abs(ref[i][k]-x)),0);
  };
  if(w.selection.top==='fitted-tee' || w.selection.top==='puffer-jacket' || w.selection.top==='oversized-long' || w.selection.top==='jumpsuit') ensure(delta(tee)>.002,'Missing axilla relief');
  if(w.selection.bottom==='loose-pants' || w.selection.bottom==='parachute-pants' || w.selection.bottom==='baggy-denim') ensure(delta(pants)>.012,'Missing cuff relief');
  rest();
  ensure(residual(ref)<.00001,'Non-deterministic reset');
  return {resets,peak,soleMm:floor*1000};
}

async function exercise(browser,origin,phone) {
  const p = await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},isMobile:phone,hasTouch:phone});
  const requests=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error' && /THREE|shader|webgl/i.test(m.text())) errors.push(m.text());});
  p.on('request',r=>{
    const file=new URL(r.url()).pathname.split('/model/wardrobe/next3/')[1];
    if(file)requests.push(file);
  });
  const ready=()=>p.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
  const selector = phone?'#mWardrobePanel':'#wardrobePanel';
  const click = name => phone?p.tap(name):p.click(name);
  const settled=()=>p.waitForFunction(()=>{
    const w=window.__poseStudio.wardrobe;
    return !w.busy && !w.inspecting && document.querySelector('.wardrobe-fields[aria-busy="false"]');
  });
  const state=()=>p.evaluate(()=>{const s=window.__poseStudio;return {q:s.getState().q,selection:s.wardrobe.selection,colors:s.wardrobe.colors};});
  try {
    await p.goto(origin+'/?body=next3&anim=bboy-stand');
    await ready();
    assert.deepEqual(requests,[]);
    const before=await state();
    assert.deepEqual(before.selection,flow);
    await p.evaluate(()=>localStorage.setItem('ps4-wardrobe',JSON.stringify({top:'tank',bottom:'shorts',footwear:'none'})));
    await click(phone?'#mWardrobeTab':'#wardrobePickBtn');
    await click(selector+' [data-look="flow-03"]');
    await settled();
    assert.deepEqual(requests.sort(),expected);
    assert.deepEqual(await state(),before);
    for (const [slot,id] of Object.entries(flow)) {
      await click(selector+' .wd-chip[data-slot="'+slot+'"][data-id="none"]');
      await settled();
      assert.deepEqual((await state()).selection,{...flow,[slot]:'none'});
      await click(selector+' .wd-chip[data-id="'+id+'"]');
      await settled();
      assert.deepEqual(await state(),before);
    }
    await click(selector+' [data-color-id="sage"]');
    assert.equal((await state()).colors.top,'sage');
    await click(selector+' [data-look="flow-03"]');
    await settled();
    assert.deepEqual(await state(),before);
    const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('ps4-wardrobe')));
    assert.deepEqual(stored,{top:'tank',bottom:'shorts',footwear:'none',next3:flow});
    if(!phone) {
      // Reload a non-default combination before checkFit edits the working pose.
      await click(selector+' [data-color-id="sage"]');
      await click(selector+' .wd-chip[data-slot="footwear"][data-id="none"]');
      await settled();
      const saved=await state();
      assert.equal(saved.colors.top,'sage');
      assert.equal(saved.selection.footwear,'none');
      // The editor stores four decimal places, then normalizes when loading.
      const savedRotations=()=>p.evaluate(()=>window.__poseStudio.PS.poseObj().q);
      const rotations=await savedRotations();
      await p.reload();
      await ready();
      const restored=await state();
      assert.deepEqual(restored.selection,saved.selection);
      assert.deepEqual(restored.colors,saved.colors);
      assert.deepEqual(await savedRotations(),rotations);
      assert.equal(await p.evaluate(()=>window.__poseStudio.wardrobe.inspecting),false);
      await p.evaluate(()=>window.__poseStudio.wardrobe.applyLook('flow-03'));
      await settled();
      assert.deepEqual(await state(),{...before,q:restored.q});
      console.log('Fit',await p.evaluate(checkFit,samples));
      await click('#wardrobePickBtn');
    }
    const baseline=await state();
    for(const [look,top,bottom,shirtColor,pantsColor] of variants) {
      await click(selector+' [data-look="'+look+'"]');
      await settled();
      assert.deepEqual(await state(),{q:baseline.q,selection:{...flow,top,bottom},
        colors:{top:shirtColor,bottom:pantsColor,footwear:'vintage'}});
      for(const id of [top,bottom]) assert.ok(requests.includes(id+'.glb'),'Missing '+id);
      if(!phone) console.log('Fit',look,await p.evaluate(checkFit,samples));
    }
    await click(selector+' .wd-chip[data-slot="bottom"][data-id="parachute-pants"]');
    await settled();
    assert.equal((await state()).selection.bottom,'parachute-pants');
    assert.ok(requests.includes('parachute-pants.glb'),'Missing parachute-pants');
    await click(selector+' .wd-chip[data-slot="top"][data-id="puffer-jacket"]');
    await settled();
    assert.equal((await state()).selection.top,'puffer-jacket');
    assert.ok(requests.includes('puffer-jacket.glb'),'Missing puffer-jacket');
    if(!phone) console.log('Fit puffer+parachute',await p.evaluate(checkFit,samples));
    await click(selector+' .wd-chip[data-slot="bottom"][data-id="baggy-denim"]');
    await settled();
    assert.equal((await state()).selection.bottom,'baggy-denim');
    assert.ok(requests.includes('baggy-denim.glb'),'Missing baggy-denim');
    if(!phone) console.log('Fit puffer+baggy-denim',await p.evaluate(checkFit,samples));
    await click(selector+' .wd-chip[data-slot="top"][data-id="oversized-long"]');
    await settled();
    assert.equal((await state()).selection.top,'oversized-long');
    assert.ok(requests.includes('oversized-long.glb'),'Missing oversized-long');
    if(!phone) console.log('Fit oversized+baggy-denim',await p.evaluate(checkFit,samples));
    await click(selector+' [data-look="flow-dragon"]');
    await settled();
    assert.deepEqual((await state()).selection,{top:'jumpsuit',bottom:'none',footwear:'retro-runner'});
    assert.deepEqual((await state()).colors,{top:'yellow',bottom:'jet',footwear:'dragon'});
    assert.ok(requests.includes('jumpsuit.glb'),'Missing jumpsuit');
    assert.ok(requests.includes('retro-runner.glb'),'Missing retro-runner');
    if(!phone) console.log('Fit flow-dragon',await p.evaluate(checkFit,samples));
    await click(selector+' .wd-chip[data-slot="bottom"][data-id="loose-pants"]');
    await settled();
    assert.deepEqual((await state()).selection,{top:'fitted-tee',bottom:'loose-pants',footwear:'retro-runner'});
    for (const [shoe,color] of [['court-af','triple-white'],['shell-toe','panda'],['retro-runner','classic-rb']]) {
      await click(selector+' .wd-chip[data-slot="footwear"][data-id="'+shoe+'"]');
      await settled();
      await click(selector+' [data-color-slot="footwear"][data-color-id="'+color+'"]');
      assert.equal((await state()).selection.footwear,shoe);
      assert.equal((await state()).colors.footwear,color);
      assert.ok(requests.includes(shoe+'.glb'),'Missing '+shoe);
      if(!phone) console.log('Fit',shoe,await p.evaluate(checkFit,samples));
    }
    await click(selector+' [data-look="flow-03"]');
    await settled();
    assert.deepEqual(await state(),baseline);
    console.log('PASS',phone?'phone viewport':'desktop','Flow 03');
  }finally{await p.close();}
}

const server=await serve(site,0);
let browser;
try {
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:process.platform==='win32'?
    ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
    ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  for (const phone of [false,true]) await exercise(browser,origin,phone);
  assert.deepEqual(errors,[]);
}finally{await browser?.close();server.close();}
