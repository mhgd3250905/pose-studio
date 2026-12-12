// node tests/next02-foot-contact.mjs [site]
// Test the complete pair of posed feet, including the distal plantar grids.
import assert from 'node:assert/strict';
import { browser, serve } from './harness.mjs';

function exercise() {
  const s=window.__poseStudio, {THREE:T,bones,JOINTS}=s.mob;
  const root=bones.pelvis.parent, body=[];
  root.traverse(m=>{
    if(m.isSkinnedMesh && !m.parent.isSkinnedMesh && !m.userData.__outline && !m.userData.wardrobe) body.push(m);
  });
  if(!s.wardrobe.inspecting || s.tissue?.version!==2) throw Error('Needs Next 02 inspection mode');
  const mesh=body[1], feet=[[],[]], v=()=>new T.Vector3();
  const point=i=>mesh.getVertexPosition(i,v()).applyMatrix4(mesh.matrixWorld);
  function sync() {
    window.__wristFix.update();
    window.__jointFix.update();
    root.updateMatrixWorld(true);
    mesh.skeleton.update();
  }
  const pose=()=>JOINTS.flatMap(({id})=>bones[id].matrixWorld.toArray());
  const sample=()=>feet.map(ids=>ids.map(point));
  const low=ps=>Math.min(...ps.map(p=>p.y));
  const diff=(a,b)=>Math.max(...a.flatMap((ps,k)=>ps.map((p,i)=>p.distanceTo(b[k][i])*1000)));
  s.tissue.setEnabled(false);
  sync();
  for(let i=0;i<mesh.geometry.attributes.position.count;i++) {
    const p=point(i);
    if(p.y<.145) feet[Number(p.x<0)].push(i);
  }
  const initial=sample();
  function check(grounded) {
    s.switchBaseSync('bboy-airchair-a');
    sync();
    if(grounded) {
      // Roll the whole pose until the soles face down, retaining exactly
      // the recorded local foot and toe rotations, then load by two mm.
      const up=bones.leftToe.getWorldQuaternion(new T.Quaternion()).invert();
      bones.pelvis.quaternion.premultiply(up);
      sync();
      bones.pelvis.position.y-=low(sample().flat())+.002;
      sync();
    }
    const rig=pose(), before=sample();
    const a=bones.leftToe.getWorldPosition(v()),b=bones.rightToe.getWorldPosition(v());
    const axis=v().subVectors(a,b).normalize();
    // A positive separating gap on all vertices also separates every
    // triangle on the two feet, including triangles between samples.
    const gap=parts=>1000*(Math.min(...parts[0].map(p=>p.dot(axis)))-Math.max(...parts[1].map(p=>p.dot(axis))));
    s.tissue.setEnabled(true);
    sync();
    const after=sample(), stats=s.tissue.report.support;
    const height=grounded ? Math.abs(low(after.flat())*1000) :
      Math.max(...after.flatMap((ps,k)=>ps.map((p,i)=>1000*Math.abs(p.y-before[k][i].y))));
    const angle=Math.max(...pose().map((n,i)=>Math.abs(n-rig[i])));
    sync();
    const cached=diff(after,sample());
    s.tissue.setEnabled(false);
    sync();
    return {grounded,before:gap(before),after:gap(after),angle,height,cached,
      reset:diff(before,sample()),...stats.footContact};
  }
  const rows=[check(false),check(true)];
  s.switchBaseSync('base-tpose');
  s.tissue.setEnabled(true);
  sync();
  return {rows,rest:diff(initial,sample())};
}

const server=await serve(process.argv[2]||'site',0);
const b=await browser();
try {
  const page=await b.newPage({viewport:{width:820,height:620}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?body=next2&clean=1&inspect=1&anim=base-tpose');
  await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
  const {rows,rest}=await page.evaluate(exercise);
  console.log(JSON.stringify({rows,rest}));
  for(const r of rows) {
    assert.ok(r.before < -10 && r.after>0 && r.activeVertices>0);
    assert.ok(r.maxShiftMm<10 && r.height<.001 && r.angle<1e-7);
    assert.ok(r.cached<.001 && r.reset<.001);
  }
  assert.ok(rest<.001);
  assert.deepEqual(errors,[]);
  console.log('PASS Next 02 opposing forefeet, suspended and grounded');
} finally {
  await b.close();
  server.close();
}
