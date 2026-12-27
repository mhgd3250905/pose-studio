// Regressions for the Next 04 body, clothing, contact surfaces and agent hand controls.
// Run from the project root with node tests/felt04-motion-fit.mjs.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './harness.mjs';
import { createFelt04Kinematics } from '../site/felt04-character.js';
import { buildOverlappingPhalanges } from '../site/felt04-hands.js';
import { Vector3 } from '../site/vendor/three.module.min.js';

const kin = createFelt04Kinematics();
kin.sync();
const digits = ['index','middle','ring','pinky','thumb'];
const fingers = buildOverlappingPhalanges();
let moved = 0;
for (const side of ['left','right']) {
  for (const [k,digit] of digits.entries()) {
    const chain = kin.rig.sides[side==='left' ? 1 : 0].digits[k];
    for (let i=0;i<3;i++) {
      kin.applyHands();
      const before = kin.rig.joints.map(j=>j.bone.quaternion.clone());
      const angles = digit==='thumb' ? [0,0,0,0,0] : [0,0,0,0];
      angles[i] = 45;
      kin.applyHands({}, { [side]:{[digit]:angles} });
      const changes = kin.rig.joints.filter((j,n)=>j.bone.quaternion.angleTo(before[n])>1e-5);
      assert.ok(changes.includes(chain[i]), side+digit+i);
      assert.ok(changes.every(j=>chain.includes(j)), 'changing one finger moved a different chain');
      moved++;
    }
    if (digit!=='index') continue;
    kin.applyHands({}, { [side]:{ index:[90,110,80,0] } });
    const axes = chain.map(j=>{
      const pos = fingers.find(g=>g.userData.bone===j.id).attributes.position;
      return new Vector3().fromBufferAttribute(pos,pos.count-1)
        .sub(new Vector3().fromBufferAttribute(pos,0)).applyQuaternion(kin.rig.rotations[j.index]);
    });
    for (const [i,expected] of [110,80].entries()) {
      const actual = axes[i].angleTo(axes[i+1])*180/Math.PI;
      assert.ok(Math.abs(actual-expected)<3, side+' index '+expected+' -> '+actual);
    }
  }
}
console.log('PASS individual finger joints',moved);

const server = await serve('site',0);
const url = 'http://127.0.0.1:'+server.address().port+'/';
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({
  executablePath:process.env.CHROMIUM_PATH || (existsSync(chrome) ? chrome : undefined),
  args:['--use-gl=angle','--ignore-gpu-blocklist',...(process.platform==='win32' ?
    ['--use-angle=d3d11'] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader'])],
});
try {
  const page = await browser.newPage({viewport:{width:1440,height:940}});
  const errors = [];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{ if (m.type()==='error' && /shader|WebGL/i.test(m.text())) errors.push(m.text()); });
  await page.goto(url+'?studio=next&char=felt04&mobile=0&anim=bboy-stand&feltMat=sculpt-clay');
  await page.waitForFunction(()=>window.__poseStudio?.ready && __poseStudio.character.isFelt04,null,{timeout:60000});
  const result = await page.evaluate(async()=>{
    const ps = window.__poseStudio, agent = ps.agent;
    const c = await (await import('./felt04-character.js')).loadFelt04Character();
    const {deformPoint04} = await import('./felt04-surface.js');
    const {Vector3} = await import('three');
    const {rig,model} = c, vec = new Vector3();
    const check = (v,msg)=>{ if (!v) throw Error(msg); };
    const base = 'bboy-stand', look = {character:'felt04',feltMaterial:'sculpt-clay'};
    const bodies = model.children.slice(0,9);
    const {FELT04_LOOKS} = await import('./felt04-materials.js');
    for (const style of FELT04_LOOKS) {
      const button = document.querySelector('#nxVrmInfo [data-felt-preset="'+style.id+'"]');
      check(button,'missing preset '+style.id);
      button.click();
      const l = agent.inspect().look;
      check(l.feltTop===style.top && l.feltBottom===style.bottom && l.feltHair===style.hair &&
        l.feltMaterial===style.material && l.feltShoeStyle===style.shoeStyle,'preset '+style.id);
    }
    const uniforms = bodies[0].children[0].material.uniforms;
    // The chin must rotate rigidly with the comic face, even below the head pivot.
    const core = bodies[0].geometry, jaw = core.attributes.position;
    const skull = rig.byName.head, expected = new Vector3();
    let chinDriftMm = 0, chinSamples = 0, rearDriftMm = 0, rearSamples = 0;
    for (const head of [[31,0,0],[-33,0,0],[42,0,0],[0,62,0],[20,45,10],[15,52,5]]) {
      await agent.applySpec({base,look,pose:{head},rom:{on:false}});
      for (let i=0;i<jaw.count;i++) {
        // The back of the skull should remain rigid above the neck transition.
        const rear = jaw.getZ(i)<-55 && jaw.getY(i)>=1600 && jaw.getY(i)<=1640;
        const chin = jaw.getZ(i)>=66 && jaw.getY(i)>=1540 && jaw.getY(i)<=1580;
        if (!rear && !chin) continue;
        expected.fromBufferAttribute(jaw,i).sub(skull.rest)
          .applyQuaternion(rig.rotations[skull.index]).addScaledVector(skull.world,1000);
        const actual = deformPoint04(vec,rig,core,i,uniforms);
        const driftMm = expected.distanceTo(actual);
        if (rear) {
          rearDriftMm = Math.max(rearDriftMm,driftMm);
          rearSamples++;
        } else {
          chinDriftMm = Math.max(chinDriftMm,driftMm);
          chinSamples++;
        }
      }
    }
    check(chinSamples>0 && chinDriftMm<.1,'chin drift = '+chinDriftMm+' mm');
    check(rearSamples>0 && rearDriftMm<.1,'rear skull drift = '+rearDriftMm+' mm');
    const profiles = [];
    // The old shoulder cap projected 50-54 mm out of the socket in these slices.
    for (const [axis,y,z] of [['y',0,80],['z',-85,0]]) {
      await agent.applySpec({base,look,pose:{leftScapula:[0,0,0],rightScapula:[0,0,0],
        leftUpperArm:[0,y,z],rightUpperArm:[0,-y,-z]}});
      for (const [side,sign] of [['left',1],['right',-1]]) {
        const joint = rig.byName[side+'UpperArm'];
        const geo = bodies.find(m=>m.geometry.userData.bone===joint.id).geometry;
        let outer = -Infinity;
        for (let i=0;i<geo.attributes.position.count;i++) {
          deformPoint04(vec,rig,geo,i,uniforms).addScaledVector(joint.world,-1000);
          if (Math.abs(vec[axis]+30)<6) outer = Math.max(outer,sign*vec.x);
        }
        check(outer>5 && outer<28,side+' shoulder '+axis+' = '+outer);
        profiles.push(+outer.toFixed(2));
      }
    }

    await agent.applySpec({base,look});
    const rest = bodies.map(m=>m.geometry.attributes.position.array.slice());
    const joints = ()=>JSON.stringify(rig.joints.map(j=>j.world.toArray()));
    const fixed = joints();
    const compression = document.querySelector('#nxVrmInfo [data-felt-bottom="compression"]');
    check(compression,'missing compression shorts');
    compression.click();
    const selected = agent.inspect().look;
    check(selected.feltBottom==='compression' && selected.feltBottomColor==='#112f34','compression default');
    check(uniforms.uFeltBottom.value===6 && joints()===fixed,'compression shader or pose');
    check(bodies.every((m,n)=>m.geometry.attributes.position.array.every((x,i)=>x===rest[n][i])),
      'compression must use the unchanged body surface');
    await agent.applySpec({base,look:{...look,feltBottom:'compression',feltBottomColor:'#32546b'}});
    check(c.feltBottom==='compression' && c.feltBottomColor==='#32546b','compression custom dye');
    await agent.applySpec({base,look});
    check(c.feltBottom==='none' && c.feltBottomColor==='#282e38','compression reset');
    // Silhouette regression. Measure the frontal width of each trouser
    // leg every 20 mm. No calf bulge or discontinuity across the knee.
    function widths(bottom) {
      const sections = [];
      const shin = model.getObjectByName('leftShin').geometry.attributes.position;
      const thigh = model.getObjectByName('leftThigh').geometry.attributes.position;
      for (let y=150;y<=750;y+=20) {
        let x0=Infinity, x1=-Infinity;
        for (const pos of [thigh,shin]) {
          for (let i=0;i<pos.count;i++) {
            if (Math.abs(pos.getY(i)-y)>4) continue;
            x0=Math.min(x0,pos.getX(i));
            x1=Math.max(x1,pos.getX(i));
          }
        }
        check(x1-x0>75 && x1-x0<166,bottom+' section '+y);
        sections.push(x1-x0);
      }
      const lower = sections.slice(0,18);
      const flare = lower[0]-lower.at(-1);
      const expected = bottom==='cigarette' ? flare<-15 : bottom==='bootcut' ? flare>30 : Math.abs(flare)<6;
      check(expected,bottom+' wrong hem taper '+flare);
      for (let i=1;i<sections.length-1;i++) {
        const d=sections[i-1]+sections[i+1]-2*sections[i];
        check(Math.abs(d)<2,bottom+' abrupt width change at y='+(150+20*i)+': '+d);
      }
      return lower.map(Math.round);
    }
    const legs = {};
    let combinations = 0;
    for (const top of ['mock-neck','cropped-jacket','wrap-top']) {
      for (const bottom of ['cigarette','tailored','bootcut']) {
        c.setTop(top);
        c.setBottom(bottom);
        c.sync();
        check(joints()===fixed,'clothes displaced a joint');
        const parts = new Set();
        for (const [n,body] of bodies.entries()) {
          const g = body.geometry, {position,normal} = g.attributes;
          check(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite),'invalid surface');
          const threshold = g.userData.part==='leg' ? 10 : 2;
          if (position.array.some((x,i)=>Math.abs(x-rest[n][i])>threshold)) parts.add(g.userData.part);
        }
        check(parts.has('core') && parts.has('leg'),top+' / '+bottom+' did not change shape');
        check(parts.has('arm')===(top!=='mock-neck'),'unexpected sleeve on '+top);
        legs[bottom] ??= widths(bottom);
        combinations++;
      }
    }
    c.setTop('none');
    c.setBottom('none');
    check(bodies.every((m,n)=>m.geometry.attributes.position.array.every((x,i)=>x===rest[n][i])),'rest drift');

    // With no toe bend the entire sneaker moves rigidly with the foot.
    // Check floor placement independently of the dual-quaternion sampler.
    const shoeMm = [];
    for (const style of ['shell-toe','aj1-low','puma-suede','retro-runner']) {
      const pose = {leftFoot:[-35,0,0],rightFoot:[-35,0,0],leftToe:[0,0,0],rightToe:[0,0,0]};
      await agent.applySpec({base,pose,ground:true,look:{...look,feltShoes:true,feltShoeStyle:style}});
      let low = Infinity;
      for (const side of ['Left','Right']) {
        const j = rig.byName[side.toLowerCase()+'Foot'];
        const mesh = model.getObjectByName('Felt04.Shoe.'+style+'.'+side);
        check(mesh.parent.visible && mesh.parent.parent.visible,'wrong shoe');
        const a = mesh.geometry.attributes.position;
        for (let i=0;i<a.count;i++) {
          vec.fromBufferAttribute(a,i).sub(j.rest).applyQuaternion(rig.rotations[j.index]);
          low = Math.min(low,vec.y+1000*j.world.y);
        }
      }
      check(Math.abs(low)<.1,style+' sole y = '+low+' mm');
      shoeMm.push(+low.toFixed(4));
    }
    const hairMm = [];
    const cuts = ['spiky','buzz','dreads'];
    check(!document.querySelector('#nxVrmInfo [data-felt-hair="afro"]'),'retired 04 haircut still listed');
    for (const id of cuts) {
      const button = document.querySelector(`#nxVrmInfo [data-felt-hair="${id}"]`);
      check(button,'missing haircut '+id);
      button.click();
      check(agent.inspect().look.feltHair===id,id+' UI selection');
    }
    for (const feltHair of [...cuts,'quiff','curls','topknot','twin-buns']) {
      await agent.applySpec({base,look:{...look,feltHair},pose:{pelvis:[0,0,180]},ground:true,rom:{on:false}});
      const mesh = c.root.getObjectByName('Felt04.Hair.'+feltHair);
      if (feltHair==='buzz') {
        check(!mesh,'buzz must not have a raised cap');
        const scalp = c.root.getObjectByName('Felt04.ScalpPile');
        check(scalp.parent===bodies[0] && scalp.userData.maxInstances>0,'unbound buzz fibres');
        let low = Infinity;
        for (let i=0;i<jaw.count;i++) {
          if (jaw.getY(i)>1660) low = Math.min(low,deformPoint04(vec,rig,core,i,uniforms).y*1000);
        }
        check(Math.abs(low)<.1,'inverted buzz scalp y = '+low);
        hairMm.push(+low.toFixed(4));
        for (const mat of ['soft-wax','sculpt-clay','flocked-suede','wool-felt']) {
          c.setMaterial(mat);
          check(scalp.visible===(mat!=='wool-felt') && bodies[0].children[0].visible===!scalp.visible,'duplicate or missing scalp '+mat);
        }
        c.setMaterial('soft-wax');
        c.setShadowPass(true);
        check(!scalp.visible,'scalp visible in shadow pass');
        c.setShadowPass(false);
        continue;
      }
      check(mesh.visible && mesh.parent===rig.byName.head.bone,'incorrect hair attachment');
      check(mesh.children[0].visible,'missing hair fibres '+feltHair);
      mesh.updateWorldMatrix(true,false);
      const g = mesh.geometry, a = g.attributes.position;
      let low = Infinity;
      for (let i=0;i<a.count;i++) low = Math.min(low,vec.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld).y*1000);
      check(Math.abs(low)<.1,feltHair+' inverted hair y = '+low);
      if (feltHair==='spiky'||feltHair==='dreads') {
        // Every connected lock must penetrate the actual 04 scalp at its root.
        const scalp = (await import('./felt04/mannequin-field.js')).makeSlices('core');
        const parent = Array.from({length:a.count},(_,i)=>i);
        const find = i=>{ while (parent[i]!==i) i=parent[i]; return i; };
        const index = g.index.array;
        for (let k=0;k<index.length;k+=3) {
          const root = find(index[k]);
          parent[find(index[k+1])] = parent[find(index[k+2])] = root;
        }
        const roots = new Map();
        for (let i=0;i<a.count;i++) {
          const key = find(i);
          if (!roots.has(key)) roots.set(key,i);
        }
        check(roots.size===(feltHair==='spiky'?126:200),'incomplete '+feltHair+' locks');
        for (const i of roots.values()) {
          check(scalp(a.getY(i))(Math.abs(a.getX(i)),a.getZ(i)) < -2.9,'floating lock '+i);
        }
      }
      const edges = new Map(), idx = g.index.array;
      for (let i=0;i<idx.length;i++) {
        const u = idx[i], v = idx[i%3===2 ? i-2 : i+1];
        const e = Math.min(u,v)*a.count+Math.max(u,v);
        edges.set(e,(edges.get(e)||0)+1);
      }
      check([...edges.values()].every(n=>n===2),feltHair+' is not watertight');
      hairMm.push(+low.toFixed(4));
    }
    const hands = {left:'fist',right:'pinch'};
    const style = {...look,feltHair:'spiky',feltTop:'cropped-jacket',feltBottom:'tailored',feltHairColor:'#442233'};
    const a = await agent.applySpec({base,look:style,hands});
    const delta = {fingers:{left:{index:[0,1,1,0]}}};
    const b = await agent.patchSpec(delta);
    const restored = await agent.applySpec(b.spec);
    const dist = (p,q)=>new Vector3().fromArray(p).distanceTo(vec.fromArray(q))*1000;
    const still = a.fingerTips.left.thumb;
    check(dist(a.fingerTips.right.index,a.fingerTips.right.thumb)<3,'pinch did not close');
    check(dist(a.fingerTips.left.index,b.fingerTips.left.index)>50,'index did not open');
    check(dist(still,b.fingerTips.left.thumb)<.01,'editing index moved thumb');
    check(dist(still,restored.fingerTips.left.thumb)<.2,'thumb after reload');
    for (const id of ['feltTop','feltBottom','feltHair','feltHairColor']) check(restored.look[id]===style[id],'lost '+id);
    const seq = {base,look:style,fps:10,duration:1,keyframes:[{t:0,hands},{t:1,hands,...delta}]};
    await agent.loadSequence(seq);
    const frames = agent.sampleSequenceFrames(0,11);
    const drift = Math.max(...frames.map(row=>dist(still,row.fingerTips.left.thumb)));
    check(drift<.01,'animated thumb drift = '+drift);
    check(dist(frames[5].fingerTips.left.index,a.fingerTips.left.index)>15,'missing interpolation');
    return {chinSamples,chinDriftMm,rearSamples,rearDriftMm,profiles,combinations,shoeMm,hairMm,drift,legs};
  });
  console.log('PASS shoulder, wardrobe, inverted hair, shoes, partial finger edits and interpolation',result);
  await page.goto(url+'?studio=next&char=felt04&anim=flare-arm8legs&mobile=0&feltMat=sculpt-clay&feltShoeStyle=shell-toe');
  await page.waitForFunction(()=>window.__poseStudio?.ready && __poseStudio.character.isFelt04,null,{timeout:60000});
  const flare = await page.evaluate(async()=>{
    const ps = window.__poseStudio;
    const c = await (await import('./felt04-character.js')).loadFelt04Character();
    let error = 0;
    for (let f=0;f<ps.anim.count;f++) {
      ps.goFrame(f,{play:true,silent:true});
      c.sync();
      const {pos} = c.sampleSurface04();
      let low = Infinity;
      for (let i=1;i<pos.length;i+=3) low = Math.min(low,pos[i]);
      error = Math.max(error,Math.abs(low*1000));
    }
    return {frames:ps.anim.count,maxFloorErrorMm:error};
  });
  assert.equal(flare.frames,162);
  assert.ok(flare.maxFloorErrorMm<.1,JSON.stringify(flare));
  assert.deepEqual(errors,[]);
  console.log('PASS support throughout Flare R2',flare);
} finally {
  await browser.close();
  server.close();
}
