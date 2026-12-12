// node tests/next02-library.mjs output-dir poses.json [other-poses.json ...]
// --clip file.json runs a single animation from frame zero in order, preserving helper-bone history.
// POSE_BODY=next2, next3 or next4. Defaults to Next 02.
// Inputs: [{name,source,code}] or a local Pose Studio library export.
// Uses pristine browser storage, never connects to a personal profile.
import { chromium } from 'playwright';
import { serve } from './harness.mjs';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export function skinTarget(body) {
  assert.ok(['next2','next3','next4'].includes(body),'Expected POSE_BODY=next2, next3 or next4');
  const target={model:'body-'+body+'.glb',version:Number(body.slice(4))};
  if(target.version===4) {
    const glb=readFileSync('site/model/wardrobe/'+target.model);
    const meta=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12))).extras.nextBody;
    assert.equal(meta.version,4);
    assert.ok(meta.segments && meta.hipInterface,'Missing segmented body or socket ranges');
    target.joint={segments:meta.segments,cap:meta.hipInterface,radiusMm:165,midlineMm:25};
  }
  return target;
}

export async function install({model,version,joint,probe}) {
  const s=window.__poseStudio, T=s.mob.THREE, root=s.bones.pelvis.parent;
  s.mob.renderer.setAnimationLoop(null);
  if (s.wardrobe?.catalog.body!==model||!s.wardrobe.inspecting||!s.tissue?.enabled||s.tissue.version!==version||
    s.wardrobe.coverageStats.body.some(g=>g.culled)) throw Error('Needs full '+model+' skin and tissue v'+version);
  await s.agent.applySpec({base:'base-tpose'});
  const meshes=[];
  root.traverse(m=>{
    if(m.isSkinnedMesh&&!m.parent.isSkinnedMesh&&!m.userData.__outline&&!m.userData.wardrobe) meshes.push(m);
  });
  if(meshes.length!==3) throw Error('Expected three skin primitives, got '+meshes.length);
  const vec=()=>new T.Vector3(), n=meshes.reduce((v,m)=>v+m.geometry.attributes.position.count,0);
  const pts=Array.from({length:n},vec), tmp=vec(), faces=[], rest=s.bones.pelvis.position.clone();
  function read() {
    window.__wristFix.update();window.__jointFix.update();root.updateMatrixWorld(true);
    let i=0;
    for (const m of meshes) {
      m.skeleton.update();
      for(let j=0;j<m.geometry.attributes.position.count;j++) {
        const p=m.getVertexPosition(j,pts[i++]).applyMatrix4(m.matrixWorld).multiplyScalar(1000);
        if(!Number.isFinite(p.x+p.y+p.z)) throw Error('Non-finite vertex '+i);
      }
    }
  }
  read();
  // Assign each face by the authored component, never by its posed location.
  // A thigh/torso cut is an intended socket seam only when the WHOLE leg face
  // belongs to the cap and BOTH endpoints lie inside its own moving hip zone.
  const sides=['left','right'], countCore=meshes[1].geometry.attributes.position.count;
  const within=(i,[lo,hi])=>i>=lo&&i<hi;
  const segment=joint && Array(countCore), cap=joint && new Uint8Array(countCore);
  const pivot={}, bindPivot={}, inverse=new T.Matrix4(), endpoint=vec();
  if(joint) {
    for(const key of ['pelvis',...sides]) {
      const [lo,hi]=joint.segments[key];
      if(!(0<=lo&&lo<hi&&hi<=countCore))throw Error('Invalid segment '+key);
      for(let i=lo;i<hi;i++) {
        if(segment[i])throw Error('Overlapping segment '+key);
        segment[i]=key;
        // Each upper pole is stored after the rings, at the end of the leg.
        if(key!=='pelvis'&&(within(i,joint.cap[key])||i===hi-1))cap[i]=1;
      }
    }
    if(segment.includes(undefined))throw Error('Unassigned core vertex');
    for(const side of sides) {
      const bone=s.bones[side+'Thigh'];
      pivot[side]=bone.position.clone().multiplyScalar(1000);
      bindPivot[side]=bone.getWorldPosition(vec()).multiplyScalar(1000);
    }
  }
  function label(part,x,y) {
    const side=x>0?'左':'右', a=Math.abs(x);
    if(part===0) return '头';
    if(part===2) return side+'手';
    if(y<856) return side+(y<165?'足':y<506?'小腿':'大腿');
    if(y>1190&&a>161) return side+(a>443?'前臂':'上臂');
    return y<960?'髋':y<1200?'腰腹':y>1390?'颈':'胸背';
  }
  let base=0;
  for(const [k,m] of meshes.entries()) {
    const ix=m.geometry.index.array;
    for(let i=0;i<ix.length;i+=3) {
      const a=pts[base+ix[i]], b=pts[base+ix[i+1]], c=pts[base+ix[i+2]];
      const center=vec().copy(a).add(b).add(c).divideScalar(3);
      const part=joint&&k===1 ? segment[ix[i]] : null;
      if(part&&(part!==segment[ix[i+1]]||part!==segment[ix[i+2]]))throw Error('Face bridges two segments');
      let name=label(k,center.x,center.y);
      if(part==='pelvis'&&center.y<960)name='髋';
      if(part&&part!=='pelvis')name=(part==='left'?'左':'右')+(center.y<165?'足':center.y<506?'小腿':'大腿');
      faces.push({a,b,c,id:faces.length,center,part:k,label:name,segment:part,
        socket:part && cap[ix[i]]&&cap[ix[i+1]]&&cap[ix[i+2]],
        lo:vec(),hi:vec(),normal:vec(),offset:0});
    }
    base+=m.geometry.attributes.position.count;
  }
  // Construct once in T pose. Refit the entire hierarchy to each posed skin.
  function tree(arr) {
    if(arr.length===1) return arr[0];
    const lo=vec().setScalar(Infinity), hi=vec().setScalar(-Infinity);
    for(const f of arr){lo.min(f.center);hi.max(f.center);}
    hi.sub(lo);
    const axis=hi.x>=Math.max(hi.y,hi.z)?'x':hi.y>=hi.z?'y':'z';
    arr.sort((u,v)=>u.center[axis]-v.center[axis]);
    const cut=arr.length>>1;
    return {lo,hi,l:tree(arr.slice(0,cut)),r:tree(arr.slice(cut)),size:arr.length};
  }
  const top=tree(faces.slice());
  function fit(f) {
    if(f.l) {
      fit(f.l);fit(f.r);
      f.lo.copy(f.l.lo).min(f.r.lo);f.hi.copy(f.l.hi).max(f.r.hi);
    } else {
      f.lo.copy(f.a).min(f.b).min(f.c); f.hi.copy(f.a).max(f.b).max(f.c);
      f.normal.subVectors(f.b,f.a).cross(tmp.subVectors(f.c,f.a)).normalize();
      f.offset=f.normal.dot(f.a);
    }
  }
  const line=vec(), one=[0,0], two=[0,0], eps=.0001;
  const trace=[], anchorOnLine=vec();
  function straddles(f,g) {
    const a=f.a.dot(g.normal)-g.offset, b=f.b.dot(g.normal)-g.offset, c=f.c.dot(g.normal)-g.offset;
    return Math.min(a,b,c)<-eps && Math.max(a,b,c)>eps;
  }
  function interval(f,g,out) {
    let idx=0;
    function edge(a,b) {
      const da=a.dot(g.normal)-g.offset, db=b.dot(g.normal)-g.offset;
      if(da && da*db>=0) return;
      const v=da?tmp.copy(a).lerp(b,da/(da-db)):a;
      if(out===one && !idx) anchorOnLine.copy(v);
      out[idx++]=v.dot(line);
    }
    edge(f.a,f.b);edge(f.b,f.c);edge(f.c,f.a);
    if(out[0]>out[1]){const x=out[0];out[0]=out[1];out[1]=x;}
  }
  const baseline=new Set();
  let groups, count, reference, socket, categories;
  function isInterface(leg,trunk,start,length) {
    if(!leg.socket||trunk.segment!=='pelvis')return false;
    const side=leg.segment, sign=side==='left'?1:-1;
    // A wrist or elbow can reach the hip. The torso component includes both
    // arms, so validate its bind-space location as well as the posed seam.
    if(trunk.center.distanceTo(bindPivot[side])>joint.radiusMm)return false;
    for(const d of [start,start+length]) {
      endpoint.copy(anchorOnLine).addScaledVector(line,d).multiplyScalar(.001)
        .applyMatrix4(inverse).multiplyScalar(1000);
      if(endpoint.x*sign < -joint.midlineMm || endpoint.distanceTo(pivot[side])>joint.radiusMm)return false;
    }
    return true;
  }
  function walk(f,g) {
    if(f===g) {
      if(f.l){ walk(f.l,f.l); walk(f.r,f.r); walk(f.l,f.r); }
      return;
    }
    if(f.hi.x<g.lo.x||f.lo.x>g.hi.x||f.hi.y<g.lo.y||f.lo.y>g.hi.y||f.hi.z<g.lo.z||f.lo.z>g.hi.z) return;
    if(f.l&&(!g.l||f.size>=g.size)) {walk(f.l,g); walk(f.r,g);return;}
    if(g.l) {walk(f,g.l); walk(f,g.r);return;}
    if(f.a===g.a||f.b===g.a||f.c===g.a||f.a===g.b||f.b===g.b||f.c===g.b||
      f.a===g.c||f.b===g.c||f.c===g.c||!straddles(f,g)||!straddles(g,f)) return;
    line.crossVectors(f.normal,g.normal).normalize();
    interval(f,g,one);interval(g,f,two);
    const mm=Math.min(one[1],two[1])-Math.max(one[0],two[0]);
    if(mm<=eps) return;
    const start=Math.max(one[0],two[0])-anchorOnLine.dot(line);
    if(joint) {
      const leg=f.socket?f:g, trunk=f.socket?g:f;
      if(isInterface(leg,trunk,start,mm)) {
        const row=socket[leg.segment];
        row.pairs++;row.lengthMm+=mm;
        return;
      }
      const bothLegs=pivot[f.segment]&&pivot[g.segment];
      const category=bothLegs ? (f.segment===g.segment?'sameLeg':'betweenLegs') :
        (pivot[f.segment]&&g.segment==='pelvis'||pivot[g.segment]&&f.segment==='pelvis')?'legTrunk':'other';
      categories[category]++;
    } else {
      // Keep the old continuous-body baseline exactly as before. Never hide
      // a Next 04 intersection simply because the pair also crosses at rest.
      const pair=f.id*faces.length+g.id;
      if(reference) baseline.add(pair);
      else if(baseline.has(pair)) return;
    }
    if(!reference) {
      const point=tmp.copy(anchorOnLine).addScaledVector(line,start+mm/2);
      trace.push(point.x*.001,point.y*.001,point.z*.001);
    }
    count++;
    const name=[f.label,g.label].sort().join(' / ');
    const row=groups[name]??={pairs:0,lengthMm:0,peakMm:0};
    row.pairs++;row.lengthMm+=mm;
    if(mm>row.peakMm) {
      row.peakMm=mm;row.triangles=[f.id,g.id];
      row.bind=[f,g].map(t=>t.center.toArray().map(Math.round));
      row.world=tmp.copy(f.a).add(f.b).add(f.c).divideScalar(3).toArray().map(Math.round);
    }
  }
  function measure(ref=false) {
    if(joint) {
      inverse.copy(s.bones.pelvis.matrixWorld).invert();
      socket={left:{pairs:0,lengthMm:0},right:{pairs:0,lengthMm:0}};
      categories={sameLeg:0,betweenLegs:0,legTrunk:0,other:0};
    }
    trace.length=0;
    count=0;groups={};reference=ref;fit(top);walk(top,top);
    for(const r of Object.values(groups))for(const k of ['lengthMm','peakMm'])r[k]=+r[k].toFixed(3);
    if(joint) {
      for(const side of sides)socket[side].lengthMm=+socket[side].lengthMm.toFixed(3);
      const rawPairs=count+socket.left.pairs+socket.right.pairs;
      return {pairs:count,groups,categories,socket,rawPairs};
    }
    return {pairs:count,groups};
  }
  const ref=measure(true);
  const anchor=pts.map(p=>p.clone());
  function compare(data) {
    for(const id of Object.keys(data.q)) if(!s.bones[id]) throw Error('Unknown joint '+id);
    let drift=0;
    for(const {id} of s.mob.JOINTS) {
      const q=new T.Quaternion().fromArray(data.q[id]||[0,0,0,1]).normalize();
      drift=Math.max(drift,q.angleTo(s.bones[id].quaternion)*180/Math.PI);
    }
    const delta=tmp.fromArray(data.p).add(rest).distanceTo(s.bones.pelvis.position)*1000;
    if(!(drift<.0001&&delta<.001)) throw Error('Pose changed '+drift+' deg '+delta+' mm');
    return drift;
  }
  function overlay() {
    if(!trace.length) return null;
    // X-ray markers at the midpoints of the actual intersection segments.
    // Deliberately show both near and occluded contacts in the same view.
    let scene=root;
    while(scene.parent) scene=scene.parent;
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(trace,3));
    const mat=new T.PointsMaterial({size:5,color:0xe22c19,depthTest:false,depthWrite:false,
      transparent:true,sizeAttenuation:false,toneMapped:false});
    const markers=new T.Points(geo,mat);
    markers.renderOrder=100000;
    scene.add(markers);
    try { return s.agent.render({w:660,h:660}).dataUrl; }
    finally { scene.remove(markers);geo.dispose();mat.dispose(); }
  }
  window.scanPose=code=>{
    const {pose:o}=s.PS.parseCode(code);
    const data={v:1,q:o.q||{},p:o.p||[0,0,0],h:o.h,fe:o.fe};
    s.PS.importObj(data,false);
    read();
    const angleErrorDeg=compare(data);
    const full=measure(), strain=s.tissue.report.hips;
    const view=s.agent.render({w:470,h:470}).dataUrl;
    compare(data);
    return {angleErrorDeg,full,strain,flexion:s.tissue.report.flexion,view,marked:overlay()};
  };
  window.scanFrame=({p,q,preview})=>{
    const data={v:1,q,p:tmp.fromArray(p).sub(rest).toArray()};
    s.PS.importObj(data,false);
    read();
    const angleErrorDeg=compare(data);
    const full=measure();
    const view=(preview||full.pairs)?s.agent.render({w:350,h:350}).dataUrl:null;
    if(view) compare(data);
    return {angleErrorDeg,full,view};
  };
  window.checkRest=async()=>{
    await s.agent.applySpec({base:'base-tpose'});read();
    let drift=0;
    for(let i=0;i<n;i++)drift=Math.max(drift,pts[i].distanceTo(anchor[i]));
    return drift;
  };
  if(probe)window.hipScan={read,measure,faces,pts};
  return {vertices:n,triangles:faces.length,ref,...(joint?{joint}:{})};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await runLibrary();

async function runLibrary() {
const body=process.env.POSE_BODY || 'next2', target=skinTarget(body);
const [out,...paths]=process.argv.slice(2);
if(!paths.length) throw Error('Specify output directory and at least one pose list');
const sequential=paths[0]==='--clip';
const sweep=paths[0]==='--sweep'||sequential;
if(sequential)assert.equal(paths.length,2);
const rows=[];
for(const file of sweep?[]:paths) {
  const a=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  for(const item of (Array.isArray(a)?a:a.assets)) if(!item.deleted) {
    const source=item.source||basename(file);
    rows.push({name:item.name,code:item.code,source});
    for(const [i,v] of (item.versions||[]).entries()) rows.push({name:item.name+' 历史'+(i+1),source,code:v.code});
  }
}
assert.ok(sweep||rows.length);
mkdirSync(out,{recursive:true});
const server=await serve('site',0);
const b=await chromium.launch({args:process.platform==='win32'?['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
  ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const runtime=()=>Object.fromEntries(readdirSync('site').filter(f=>/^tissue.*\.js$/.test(f)).map(f=>[f,hash('site/'+f)]));
const report={body,sha256:hash('site/model/wardrobe/'+target.model),runtime:runtime(),results:[]};
const errors=[], save=()=>writeFileSync(join(out,'audit.json'),JSON.stringify(report,null,2));
async function newPage(anim) {
  const p=await b.newPage({viewport:{width:900,height:780}});
  p.on('pageerror',e=>errors.push(String(e)));
  await p.goto('http://127.0.0.1:'+server.address().port+'/?body='+body+'&inspect=1&clean=1&anim='+anim+'&ssol=0');
  await p.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
  return p;
}

async function scanTimeline() {
  const seed='flare-keys-seed.json';
  const editor=await newPage('flare');
  const edited=await editor.evaluate(k=>{
    const s=window.__poseStudio;
    s.setKeys(k);
    return s.edFrames.map(({p,q})=>({p,q}));
  },JSON.parse(readFileSync('site/anim/'+seed)).k);
  await editor.close();
  // The archive screen reuses identical input and distributes batches.
  // Shoulders may unwrap differently after a seek. Always confirm a
  // changed shoulder result with --clip on both bodies, in playback order.
  const unique=new Map(), list=[];
  const clips=sequential?[]:readdirSync('site/anim').filter(x=>x.endsWith('.json')).map(x=>'site/anim/'+x);
  clips.push(...paths.slice(1));
  for(const src of clips) {
    const frames=basename(src)===seed?edited:JSON.parse(readFileSync(src)).frames;
    for(const [i,{p,q}] of frames.entries()) {
      const key=sequential?i:JSON.stringify([p,q]);
      if(!unique.has(key)) unique.set(key,{p,q,refs:[],preview:false});
      const entry=unique.get(key);
      entry.preview ||= frames.length===1 || (i%12===0 && (src.endsWith('arm8legs-v3r3.json')||paths.slice(1).includes(src)));
      entry.refs.push(list.length);
      list.push({file:basename(src),frame:i});
    }
  }
  const pending=[...unique.values()];
  report.unique=unique.size;
  report.frames=list.length;
  report.results=list;
  report.sequential=sequential;
  const workers=sequential?1:Math.min(8,Math.max(1,Number(process.env.POSE_WORKERS)||3));
  const pages=await Promise.all(Array.from({length:workers},async()=>{
    const p=await newPage('base-tpose');
    const skin=await p.evaluate(install,target);
    if(report.skin) assert.deepEqual(report.skin,skin);
    report.skin=skin;
    return p;
  }));
  let done=0;
  const resets=await Promise.all(pages.map(async p=>{
    while(pending.length) {
      const batch=pending.splice(0,8);
      const results=await p.evaluate(batch=>batch.map(row=>window.scanFrame(row)),batch);
      for(const [i,{view,...result}] of results.entries()) {
        if(view) {
          result.image='frame-'+batch[i].refs[0]+'.png';
          writeFileSync(join(out,result.image),Buffer.from(view.split(',')[1],'base64'));
        }
        for(const row of batch[i].refs) Object.assign(list[row],result);
      }
      done+=batch.length;
      if(done%80===0){save();console.log(done,'/',unique.size);}
    }
    return p.evaluate(()=>window.checkRest());
  }));
  report.resetMm=Math.max(...resets);
  assert.ok(list.every(r=>r.full));
  report.withIntersections=list.filter(r=>r.full.pairs).length;
  console.log(report.frames,report.unique,report.withIntersections);
}
async function scanLibrary() {
  const p=await newPage('base-tpose');
  report.skin=await p.evaluate(install,target);
  console.log('skin',JSON.stringify(report.skin).slice(0,500));
  for(const [i,{name,source,code}] of rows.entries()) {
    const file=String(i+1).padStart(3,'0')+'.png';
    const {view,marked,...metrics}=await p.evaluate(code=>window.scanPose(code),code);
    if(marked) {
      metrics.overlay='contact-'+file;
      writeFileSync(join(out,metrics.overlay),Buffer.from(marked.split(',')[1],'base64'));
    }
    writeFileSync(join(out,file),Buffer.from(view.split(',')[1],'base64'));
    report.results.push({name,source,file,...metrics});
    save();
    console.log(file,name,metrics.full.pairs,Object.keys(metrics.full.groups).join(','));
  }
  report.resetMm=await p.evaluate(()=>window.checkRest());
}
try {
  if(sweep) await scanTimeline();
  else await scanLibrary();
  assert.ok(report.resetMm<.001);
  assert.deepEqual(errors,[]);
  assert.deepEqual(report.runtime,runtime(),'Soft tissue source changed during the run');
  assert.equal(report.sha256,hash('site/model/wardrobe/'+target.model),'Body asset changed during the run');
  report.complete=true;
  save();
} finally {
  await b.close();
  server.close();
}
}
