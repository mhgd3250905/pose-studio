// node tests/next02-animations.mjs [site] [out/next02-audit] [optional-animation.json]
// POSE_BODY=next2, next3 or next4. Set POSE_AUDIT_GPU=1 for hardware playback,
// POSE_WORKERS=1..4 to override the number of independent clip players.
// Each frame goes through the real timeline, elastic layer and WebGL renderer.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { browser, serve } from './harness.mjs';

const body = process.env.POSE_BODY || 'next2';
if (!['next2','next3','next4'].includes(body)) throw Error('Expected POSE_BODY=next2, next3 or next4');
const target = {model:'body-'+body+'.glb', version:Number(body.slice(4))};
const site = process.argv[2] || 'site', out = process.argv[3] || 'out/next0'+target.version+'-audit';
const gpu = process.env.POSE_AUDIT_GPU==='1';
const workers = Math.min(4,Math.max(1,Math.trunc(Number(process.env.POSE_WORKERS)) || (body==='next3' && gpu ? 2 : 1)));
const sha = b => createHash('sha256').update(b).digest('hex');
const external = process.argv[4] ? 'external.json' : null;
const get = name => fs.readFileSync(name === external ? process.argv[4] : path.join(site, 'anim', name));
const files = fs.readdirSync(path.join(site, 'anim')).filter(f => f.endsWith('.json')).sort();
const seed = 'flare-keys-seed.json', primary = 'flare-arm8legs-v3r3.json';
const staticFiles = files.filter(f => /^(base-|bboy-)/.test(f));
const clips = [primary, 'flare.json', seed, ...files.filter(f =>
  !staticFiles.includes(f) && ![primary, seed, 'flare.json'].includes(f))];
if (external) clips.splice(1,0,external);
const order = [...staticFiles,...clips];
const modelHash = () => sha(fs.readFileSync(path.join(site, 'model/wardrobe', target.model)));
const runtimeHash = () => Object.fromEntries(fs.readdirSync(site).filter(f=>/^tissue.*\.js$/.test(f))
  .sort().map(f=>[f,sha(fs.readFileSync(path.join(site,f)))]));
const report = {
  body, workers, model: modelHash(), runtime:runtimeHash(),
  files: files.length, frames: 0, seedFrames: 0, externalFrames: 0, complete: false,
  measurement: {
    distance: 'mm in rest-space position attributes, after tissue. Excludes bone motion and shape-key deltas.',
    repeat: 'Seek back to frame 0. Compare all 56 skeleton world matrices, active morph weights and rest-space vertex buffers.',
    frame: '0-based index. Each clip starts a new time series. No last-to-first jump mixed into the sequence.',
    renderer: 'Next 0'+target.version+' inspection mode, 128px WebGL framebuffer readback. Representative views exported at 768px.',
  },
  results: [], errors: [],
};
fs.mkdirSync(out, { recursive: true });
const save = () => fs.writeFileSync(path.join(out, 'anim.json'), JSON.stringify(report, null, 2));
const server = await serve(site, 0);
const b = gpu
  ? await chromium.launch({args:['--enable-gpu','--use-angle=d3d11','--no-sandbox'],
      ...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {})})
  : await browser();
const base = 'http://127.0.0.1:' + server.address().port + '/?body='+body+'&inspect=1&clean=1&anim=';
async function player() {
  const p = await b.newPage({ viewport: { width: 540, height: 500 } });
  const state = {p,active:'extremes',fallback:null};
  p.on('pageerror', e => report.errors.push({ file: state.active, error: e.message }));
  p.on('console', m => {
    if (m.type() === 'error' && /THREE|WebGL/i.test(m.text())) report.errors.push({file:state.active, error:m.text()});
  });
  // Three archival names are shadowed by newer v3r3 variants. Exercise the
  // built-in fallback, then verify the complete frame array against disk.
  await p.route('**/anim/*.json', route => {
    const pathname = new URL(route.request().url()).pathname;
    if (external && pathname==='/anim/external-v3r3.json') {
      const clip=JSON.parse(get(external));
      // Some captures omit the display-only video angle labels needed by
      // updateInfo(). Do not alter any joint data or invent measured angles.
      for (const frame of clip.frames) frame.a ??= [];
      return route.fulfill({json:clip});
    }
    return state.fallback && pathname === '/anim/'+state.fallback ? route.fulfill({status:404}) : route.continue();
  });
  return state;
}
async function load(p,id) {
  // Keep the page's normal render passes, including the outline pass.
  // Only omit motion effects unrelated to the unmasked body surface.
  await p.goto(base + id + (target.version>=3?'&fx=0':''), {timeout:120000});
  await p.waitForFunction(() => window.__poseStudio?.ready, null, {timeout:150000});
  await p.evaluate(({model,version}) => {
    const s = window.__poseStudio;
    s.mob.renderer.setAnimationLoop(null);
    if (!s.wardrobe?.inspecting || s.wardrobe.catalog.body !== model ||
        !s.tissue?.enabled || s.tissue.version !== version ||
        s.wardrobe.coverageStats.body.some(g=>g.culled)) throw Error('Needs full '+model+' skin and tissue v'+version);
    s.viewOverlay.setClean(true);
    s.scene.set('none');
    s.mob.pause();
  },target);
}

async function extremes(p) {
  await load(p,'flare');
  const poses=[];
  for (const file of order) {
    const rows=await p.evaluate(({src,edit})=>{
      const s=window.__poseStudio, T=s.mob.THREE;
      if(edit) s.setKeys(src.k);
      const frames=edit?s.edFrames:src.frames;
      let prev={}, largest=-1, change=-1, a=0,b=0;
      frames.forEach(({q},i)=>{
        let size=0, step=0;
        for(const [name,v] of Object.entries(q)) {
          const rot=new T.Quaternion().fromArray(v).normalize();
          size+=rot.angleTo(new T.Quaternion())**2;
          if(prev[name]) step=Math.max(step,rot.angleTo(prev[name]));
          prev[name]=rot;
        }
        if(size>largest){a=i;largest=size;}
        if(step>change){b=i;change=step;}
      });
      s.PS.importObj({v:1,q:{},p:[0,0,0]},false);
      const origin=s.bones.pelvis.position.clone();
      return [...new Set([a,b])].map(i=>{
        const {p,q}=frames[i];
        s.PS.importObj({v:1,q,p:new T.Vector3(...p).sub(origin).toArray()},false);
        const code=s.exportCode();
        if(!code.startsWith('PS1.') || s.PS.parseCode(code).pose.f!=null) throw Error('Not standalone');
        return {i,code};
      });
    },{src:JSON.parse(get(file)),edit:file===seed});
    for(const {i,code} of rows) poses.push({name:file.replace('.json','')+' #'+i,source:file,code});
  }
  fs.writeFileSync(path.join(out,'extremes.json'),JSON.stringify(poses,null,2));
  console.log('Standalone extremes',poses.length);
}

function run({raw, edit, isStatic, shots}) {
  const s = window.__poseStudio, {renderer, bones, THREE:T, JOINTS} = s.mob;
  if (isStatic && !s.switchBaseSync(raw.id)) throw Error('Missing static base '+raw.id);
  const channels = a=>JSON.stringify(a.map(({p,q,lock})=>[p,q,lock]));
  if (!s.anim || s.anim.count !== raw.frames?.length || channels(s.anim.frames) !== channels(raw.frames)) {
    throw Error('Loaded animation differs from archive');
  }
  if (edit) {
    s.setKeys(edit.k);
    s.useEdited(true);
    if (!s.edFrames || s.edFrames.length !== raw.frames.length) throw Error('Edited frames unavailable');
    for (const [f, v] of Object.entries(edit.k)) for (const [name, value] of Object.entries(v.q)) {
      const a = new T.Quaternion().fromArray(value).normalize();
      const b = new T.Quaternion().fromArray(s.edFrames[f].q[name]).normalize();
      if (a.angleTo(b) > 1e-6) throw Error('Key did not apply at '+f+' '+name);
    }
  } else s.useEdited(false);
  const frames = edit ? s.edFrames : raw.frames;
  const root = bones.pelvis.parent, meshes = [];
  let scene = root;
  while (scene.parent) scene = scene.parent;
  for(const m of scene.children) if(m.isMesh||m.isLineSegments) m.visible=false;
  scene.background=null;
  renderer.setClearColor(0,0);
  renderer.info.autoReset=false;
  renderer.setPixelRatio(1);
  renderer.setSize(128,128,false);
  root.traverse(m => {
    if (m.isSkinnedMesh && !m.userData.__outline && !m.userData.wardrobe && !m.parent.isSkinnedMesh) meshes.push(m);
  });
  if (meshes.length !== 3 || meshes.some(m=>!m.visible)) throw Error('Missing body surface');
  const rig = meshes[0].skeleton;
  if (rig.bones.length !== 56) throw Error('Unexpected rig');
  const attrs = meshes.map(m=>m.geometry.attributes.position);
  // The inherited hands use normalized Int16 XYZ plus a padding word.
  // Decode through BufferAttribute instead of treating that as XYZ floats.
  const arrays = attrs.map(a=>a.normalized || a.isInterleavedBufferAttribute ? new Float32Array(a.count*3) : a.array);
  const mm = rig.boneInverses[rig.bones.indexOf(bones.pelvis)].clone()
    .multiply(meshes[0].bindMatrix).getMaxScaleOnAxis()*1000;
  const cam = new T.OrthographicCamera(-1.26,1.26,1.26,-1.26,.05,15);
  const size = 128, gl = renderer.getContext(), pixels = new Uint8Array(size*size*4);
  const pictures = {}, rows = [], issues = [];
  const world = new T.Vector3(), probes = meshes.map(m=>Array.from({length:32},(_,i)=>
    Math.floor((i+.5)*m.geometry.attributes.position.count/32)));
  let previous, lastQ, firstPose, firstSurface, oldRig;
  const debug=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  const check = (v, msg) => { if (!v) throw Error('Frame '+s.frame+': '+msg); };
  const snap = () => [
    ...rig.bones.flatMap(b=>b.matrixWorld.elements),
    ...meshes.flatMap(m=>m.morphTargetInfluences||[]),
  ];
  function render(f) {
    s.goFrame(f,{play:true,silent:true});
    check(s.frame===f,'timeline index');
    const fr = frames[f], q = [];
    let inputError = 0, swing = 0;
    for (const {id} of JOINTS) {
      const expected = new T.Quaternion().fromArray(fr.q[id] || [0,0,0,1]).normalize();
      const actual = bones[id].quaternion.clone();
      inputError = Math.max(inputError,expected.angleTo(actual));
      if (lastQ) swing = Math.max(swing, lastQ[q.length].angleTo(actual));
      q.push(actual);
    }
    check(Object.keys(fr.q).every(id=>bones[id]),'unmapped bone');
    check(inputError<1e-5 && bones.pelvis.position.distanceTo(new T.Vector3(...fr.p))<1e-6,'source transform mismatch');
    lastQ = q;
    const center = bones.pelvis.getWorldPosition(new T.Vector3());
    cam.position.copy(center).add(new T.Vector3(1.8,1.05,4.7));
    cam.lookAt(center);
    renderer.info.reset();
    renderer.render(scene, cam);
    gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    check(!gl.isContextLost() && gl.getError()===gl.NO_ERROR,'WebGL');
    const pose = snap();
    check(pose.every(Number.isFinite),'nonfinite skeleton or shape weights');
    const outputError = Math.max(...JOINTS.map(({id},i)=>q[i].angleTo(bones[id].quaternion)));
    check(outputError<1e-5,'joint rotation changed in renderer');
    for (let k=0;k<meshes.length;k++) for(const i of probes[k]) {
      meshes[k].getVertexPosition(i,world).applyMatrix4(meshes[k].matrixWorld);
      check(Number.isFinite(world.lengthSq()) && world.distanceToSquared(center)<9,'invalid posed vertex');
    }
    let px = 0, moved = 0;
    for (let i=0;i<pixels.length;i+=4) {
      if (pixels[i+3]>100) px++;
    }
    check(px>40 && px<size*size*.85 && renderer.info.render.triangles>50000,'blank or incomplete render '+px);
    let peak=0, sum=0, vertex=0, mesh=0, count=0;
    for(let k=0;k<arrays.length;k++) {
      const p=arrays[k], prior=previous?.[k] || p;
      const attr=attrs[k];
      if(p!==attr.array) for(let i=0;i<attr.count;i++) {
        p[3*i]=attr.getX(i); p[3*i+1]=attr.getY(i); p[3*i+2]=attr.getZ(i);
      }
      for(let i=0;i<p.length;i+=3) {
        const x=p[i]-prior[i], y=p[i+1]-prior[i+1], z=p[i+2]-prior[i+2], d=x*x+y*y+z*z;
        sum+=d;
        if(d>peak) { peak=d; mesh=k; vertex=i/3; }
      }
      count+=p.length/3;
    }
    check(Number.isFinite(sum),'nonfinite surface');
    if(oldRig) for(let i=0;i<56*16;i++) moved=Math.max(moved,Math.abs(oldRig[i]-pose[i]));
    oldRig=pose;
    previous ??= arrays.map(a=>a.slice());
    arrays.forEach((a,i)=>previous[i].set(a));
    return {f,px, maxMm:Math.sqrt(peak)*mm, rmsMm:Math.sqrt(sum/count)*mm, mesh,vertex,
      jointStepDeg:swing*180/Math.PI, matrixStep:moved, inputErrorRad:inputError,outputErrorRad:outputError};
  }
  for (let i=0;i<frames.length;i++) {
    const row=render(i);
    if(i===0) { firstPose=snap();firstSurface=arrays.map(a=>a.slice()); }
    if(row.maxMm>6) issues.push(i);
    rows.push(row);
  }
  if (rows.length>1) check(rows.some(r=>r.matrixStep>1e-4),'frozen playback');
  render(0);
  const drift = Math.max(...snap().map((v,i)=>Math.abs(v-firstPose[i])));
  let restDrift = 0;
  arrays.forEach((a,j)=>{for(let i=0;i<a.length;i++) restDrift=Math.max(restDrift,Math.abs(a[i]-firstSurface[j][i])*mm);});
  for(const f of shots) {
    s.goFrame(f,{play:true,silent:true});
    pictures[f]=s.renderView({w:768,h:768,transparent:false,anno:false,view:raw.static?'q34':'video'}).canvas.toDataURL('image/png');
  }
  return {rows,drift,restDriftMm:restDrift,issues,pictures,unitMm:mm,vertices:attrs.map(a=>a.count),probes:96,gpu};
}

// Each sequence is indivisible. Keep static base switches together, and
// install the edited keyframes on the same player that ran flare.json.
const pending = [staticFiles, ...clips.filter(f=>f!==seed).map(f=>f==='flare.json'?[f,seed]:[f])];
async function play(state) {
  const {p}=state;
  while (pending.length) for(const file of pending.shift()) {
    state.active=file;
    const isStatic=staticFiles.includes(file), edit=file===seed;
    const raw=JSON.parse(get(edit?'flare.json':file));
    const id=file.replace(/(?:-v3r3)?\.json$/,'');
    const fallback=state.fallback=!isStatic && files.includes(id+'-v3r3.json') && file===id+'.json' ? id+'-v3r3.json' : null;
    const result={file,sha256:sha(get(file)),sourceModel:raw.model,mode:edit?'edited flare':fallback?'archive fallback':file===external?'external, optional display labels only':'native',count:raw.frames?.length};
    try {
      if(!edit && (!isStatic || file===staticFiles[0])) await load(p,id);
      const shots = isStatic ? [0] : file===primary ? [0,41,46,62,81,118,121,161] : edit ? [57] : [];
      const {pictures,...stats}=await p.evaluate(run,{raw,isStatic,edit:edit?JSON.parse(get(file)):null,shots});
      result.pictures=[];
      for(const [f,uri] of Object.entries(pictures)) {
        const png=id+'-'+f+'.png';
        fs.writeFileSync(path.join(out,png), Buffer.from(uri.split(',')[1],'base64'));
        result.pictures.push(png);
      }
      Object.assign(result,stats);
      result.peak=stats.rows.reduce((a,b)=>a.maxMm>b.maxMm?a:b);
      report[edit?'seedFrames':file===external?'externalFrames':'frames']+=stats.rows.length;
      if(stats.drift>1e-5 || stats.restDriftMm>.01) report.errors.push({file,error:'repeat drift',drift:stats.drift,mm:stats.restDriftMm});
      console.log(file,stats.rows.length,'peak mm',result.peak.maxMm.toFixed(3),'at',result.peak.f,'drift',stats.drift,stats.restDriftMm);
    } catch (err) {
      result.failure=err.message;
      report.errors.push({file,error:err.message});
      console.error(file,err.message);
    }
    report.results.push(result);
    report.results.sort((a,b)=>order.indexOf(a.file)-order.indexOf(b.file));
    save();
  }
}
try {
  const players=await Promise.all(Array.from({length:workers},player));
  await extremes(players[0].p);
  await Promise.all(players.map(play));
  if (report.model!==modelHash() || JSON.stringify(report.runtime)!==JSON.stringify(runtimeHash())) {
    report.errors.push({error:'Body or soft tissue source changed during the run'});
  }
  report.complete=report.results.length===files.length+Number(!!external) && !report.errors.length;
  save();
  console.log('source',report.frames,'edited',report.seedFrames,'errors',report.errors.length);
  if(!report.complete) process.exitCode=1;
} finally {
  await b.close();
  server.close();
}
