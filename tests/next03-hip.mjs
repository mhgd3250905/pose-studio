// node tests/next03-hip.mjs out/next03/hip
// Surface measurements are in mm. These sections do not measure muscle mass.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { serve } from './harness.mjs';

async function scan(version) {
  const s=window.__poseStudio, T=s.mob.THREE, root=s.bones.pelvis.parent;
  if(!s.wardrobe.inspecting || s.wardrobe.catalog.body!=='body-next'+version+'.glb' ||
      !s.tissue.enabled || s.tissue.version!==version) throw Error('Incorrect inspection setup');
  s.mob.renderer.setAnimationLoop(null);
  const meshes=[];
  root.traverse(m=>{
    if(m.isSkinnedMesh&&!m.parent.isSkinnedMesh&&!m.userData.__outline&&!m.userData.wardrobe)meshes.push(m);
  });
  const m=meshes[1], ix=m.geometry.index.array, vec=()=>new T.Vector3();
  function mesh() {
    window.__wristFix.update();
    window.__jointFix.update();
    root.updateMatrixWorld(true);
    m.skeleton.update();
    return Array.from({length:m.geometry.attributes.position.count},
      (_,i)=>m.getVertexPosition(i,vec()).applyMatrix4(m.matrixWorld).multiplyScalar(1000));
  }
  const rest=mesh(), triangles=[], thigh=[];
  for(let k=0;k<ix.length;k+=3) {
    const a=ix[k],b=ix[k+1],c=ix[k+2];
    const y=(rest[a].y+rest[b].y+rest[c].y)/3, x=(rest[a].x+rest[b].x+rest[c].x)/3;
    if(y<520||y>1200||x<0)continue;
    triangles.push([a,b,c,y]);
    if(y<910)thigh.push([a,b,c]);
  }
  // The same meridian as the 60 degree rear oblique reference. Include
  // interpolated edge crossings so small variations in ring height are safe.
  function cut(pts,faces,h) {
    const points=[];
    for(const ids of faces) for(let j=0;j<3;j++) {
      const a=pts[ids[j]],b=pts[ids[(j+1)%3]];
      if((a.y>h)!==(b.y>h))points.push(a.clone().lerp(b,(h-a.y)/(b.y-a.y)));
    }
    return points;
  }
  const profile={};
  for(const h of [755,835,865,870,875,920]){
    profile[h]=Math.max(...cut(rest,triangles,h).map(p=>(p.x-Math.sqrt(3)*p.z)/2));
  }
  const dip=profile[755]+(profile[920]-profile[755])*80/165-profile[835];
  const kink=Math.abs(Math.atan2(profile[875]-profile[870],5)-Math.atan2(profile[870]-profile[865],5))*180/Math.PI;
  function sections(pts) {
    const o=s.bones.leftThigh.getWorldPosition(vec()).multiplyScalar(1000);
    const q=s.bones.leftThigh.getWorldQuaternion(new T.Quaternion()).invert();
    const local=pts.map(p=>p.clone().sub(o).applyQuaternion(q));
    return [95,110,125,140,155,170,200].map(distance=>{
      const ring=cut(local,thigh,-distance);
      const range=k=>Math.max(...ring.map(p=>p[k]))-Math.min(...ring.map(p=>p[k]));
      return {distance,width:range('x'),depth:range('z')};
    });
  }
  // Ray/triangle intersections, not differences between projected outlines.
  // Measure along the pelvis Z axis, at fixed X/Y in this unrotated pelvis.
  function trace(pts,x,y) {
    let front=-Infinity, leg=Infinity, outer=-Infinity;
    for(const [i,j,k,h] of triangles) {
      const a=pts[i],b=pts[j],c=pts[k];
      const det=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
      if(Math.abs(det)<1e-8)continue;
      const u=((x-a.x)*(c.y-a.y)-(y-a.y)*(c.x-a.x))/det;
      const v=((y-a.y)*(b.x-a.x)-(x-a.x)*(b.y-a.y))/det;
      if(u<0||v<0||u+v>1)continue;
      const z=a.z+u*(b.z-a.z)+v*(c.z-a.z);
      outer=Math.max(outer,z);
      if(h>=915)front=Math.max(front,z);
      if(h<864)leg=Math.min(leg,z);
    }
    return {front,leg,outer};
  }
  function clearance(pts,x,y) {
    const {front,leg}=trace(pts,x,y);
    if(!Number.isFinite(leg-front))throw Error('Incomplete gap sample');
    return {x,y,gap:leg-front};
  }
  // Fixed front meridian, independent of the rear oblique silhouette.
  const front=Array.from({length:35},(_,i)=>trace(rest,80,750+5*i).outer);
  const frontDip=Math.max(...front.map((z,i)=>front[0]+(front.at(-1)-front[0])*i/(front.length-1)-z));
  const poses={
    rest:{},
    tuck:{leftThigh:[-124,0,12],rightThigh:[-124,0,-12],leftShin:[142,0,0],rightShin:[142,0,0],
      torso:[12,0,0],spineLower:[8,0,0],spineUpper:[12,0,0]},
    up:{leftThigh:[-106,0,7],leftShin:[120,0,0],rightThigh:[10,0,-20]},
    open:{leftThigh:[0,0,65],rightThigh:[0,0,-65]}
  };
  const data={version,dip,kink,profile,frontDip,poses:{},links:{}}, images={};
  for(const [name,pose] of Object.entries(poses)){
    const result=await s.agent.applySpec({base:'base-tpose',pose});
    for(const [id,q] of Object.entries(pose)) {
      if(q.some((x,j)=>Math.abs(result.joints[id][j]-x)>.01))throw Error('Pose clamped '+id);
    }
    const pts=mesh(), row=data.poses[name]={sections:sections(pts),joints:result.joints};
    if(name==='tuck')row.gaps=[1000,1020,1040].flatMap(y=>[90,100,110].map(x=>clearance(pts,x,y)));
    const target=new T.Vector3(...s.wp('pelvis')).add(new T.Vector3(0,-.087,-.014));
    for(const [view,axis] of Object.entries({oblique:[.8660254,0,-.5],side:[1,0,0],back:[0,0,-1],front:[0,0,1]})){
      const pos=target.clone().addScaledVector(new T.Vector3(...axis).normalize(),.50/(2*Math.tan(Math.PI*11/180)));
      s.applyCamState({p:pos.toArray(),t:target.toArray(),f:22,o:1});
      data.links[name+'-'+view]=s.agent.inspect().previewHash;
      images[name+'-'+view]=s.agent.render({keepCam:true,w:580,h:540}).dataUrl;
    }
  }
  await s.agent.applySpec({base:'base-tpose'});
  data.resetMm=mesh().reduce((peak,p,i)=>Math.max(peak,p.distanceTo(rest[i])),0);
  return {data,images};
}

const out=process.argv[2]||'out/next03/hip';
mkdirSync(out,{recursive:true});
const server=await serve('site',0);
let browser;
try {
  browser=await chromium.launch({args:['--use-gl=angle','--use-angle=d3d11','--ignore-gpu-blocklist','--enable-webgl']});
  const measurements=[],errors=[];
  for(const version of [2,3]) {
    const page=await browser.newPage({viewport:{width:1040,height:830}});
    page.on('pageerror',e=>errors.push(String(e)));
    await page.goto('http://127.0.0.1:'+server.address().port+'/?body=next'+version+'&inspect=1&anim=base-tpose&clean=1');
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    const {data,images}=await page.evaluate(scan,version);
    for(const [name,url] of Object.entries(images)){
      writeFileSync(join(out,'v'+version+'-'+name+'.png'),Buffer.from(url.split(',')[1],'base64'));
    }
    measurements.push(data);
    await page.close();
  }
  writeFileSync(join(out,'hip.json'),JSON.stringify(measurements,null,2));
  assert.deepEqual(errors,[]);
  const [prev,next]=measurements;
  for(const pose of Object.keys(prev.poses))assert.deepEqual(next.poses[pose].joints,prev.poses[pose].joints);
  assert.ok(prev.resetMm<.001 && next.resetMm<.001);
  assert.ok(next.dip>0 && next.dip<prev.dip/2 && next.kink<2);
  assert.ok(next.frontDip<2,'Upper front thigh hollow exceeds 2 mm');
  const rings=next.poses.rest.sections;
  for(let i=1;i<rings.length;i++) {
    assert.ok(rings[i].depth<rings[i-1].depth && rings[i].width<rings[i-1].width,
      'Upper thigh should taper progressively towards the knee');
  }
  for(const [i,g] of next.poses.tuck.gaps.entries())assert.ok(g.gap>0 && g.gap<prev.poses.tuck.gaps[i].gap);
  assert.ok(next.poses.tuck.sections[1].depth>prev.poses.tuck.sections[1].depth);
  for(const r of measurements)console.log(r.version,r.dip,r.kink,r.poses.tuck.sections[1],r.poses.tuck.gaps[3]);
} finally {
  await browser?.close();
  server.close();
}
