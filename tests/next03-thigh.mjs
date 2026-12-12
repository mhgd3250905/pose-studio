// node tests/next03-thigh.mjs [out/thigh-audit] [--legacy | --default]
// Compares both paths unless a single path is requested. Browser storage is ephemeral.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {browser, serve} from './harness.mjs';

const args=process.argv.slice(2), out=args.find(a=>!a.startsWith('--'))||'out/thigh-audit';
const flags=args.filter(a=>a.startsWith('--'));
assert.ok(flags.length<=1 && (!flags.length || ['--legacy','--default'].includes(flags[0])));
const modes=flags.length?[flags[0].slice(2)]:['legacy','default'];
const sha=data=>createHash('sha256').update(data).digest('hex');
const bodyFile='model/wardrobe/body-next3.glb', bodyHash=sha(readFileSync(join('site',bodyFile)));
const config={
  flexions:Array.from({length:23},(_,i)=>i*5),
  twistAt:[0,20,45,75,90,110], twists:[-90,-60,-30,30,60,90],
  // Distances along the shaft from the hip pivot, not world heights.
  sectionsMm:[120,160,220], offsetsMm:[0,30],
  // At the upper thigh, reject both collapse and compensating over-inflation.
  retentionPct:[95,105],
};

async function audit({config,mode}) {
  const s=window.__poseStudio, {THREE:T,renderer,JOINTS}=s.mob, bones=s.bones;
  renderer.setAnimationLoop(null);
  if (s.wardrobe?.catalog.body!=='body-next3.glb'||!s.wardrobe.inspecting||!s.tissue?.enabled||
      s.tissue.version!==3||s.wardrobe.coverageStats.body.some(g=>g.culled)) throw Error('Needs full Next 03 skin');
  const modules=Object.keys(s.tissue.report);
  for (const key of ['twist','thighs']) {
    if (modules.includes(key)!==(mode==='default')) throw Error('Wrong '+key+' solver for '+mode);
  }
  await s.agent.applySpec({base:'base-tpose'});
  // Use the same exact zero quaternion pose as the reset at the end of
  // each side. The authored base animation is rounded to file precision.
  s.PS.importObj({v:1,q:{},p:[0,0,0]},false);
  const root=bones.pelvis.parent, meshes=[];
  root.traverse(m=>{
    if(m.isSkinnedMesh&&!m.parent.isSkinnedMesh&&!m.userData.__outline&&!m.userData.wardrobe) meshes.push(m);
  });
  if(meshes.length!==3) throw Error('Missing skin primitive');
  const vec=()=>new T.Vector3(), tmp=vec(), xyz=p=>p.toArray().map(Math.round);
  const n=meshes.reduce((a,m)=>a+m.geometry.attributes.position.count,0);
  const pts=Array.from({length:n},vec), faces=[], torso=meshes[1], attr=torso.geometry.attributes.position;
  const rootPos=bones.pelvis.position.clone(), expected=new T.Quaternion();
  const moving=new Uint8Array(n);
  function read() {
    window.__wristFix.update(); window.__jointFix.update(); root.updateMatrixWorld(true);
    let i=0;
    for (const m of meshes) {
      m.skeleton.update();
      for(let j=0;j<m.geometry.attributes.position.count;j++,i++) {
        const p=m.getVertexPosition(j,pts[i]).applyMatrix4(m.matrixWorld).multiplyScalar(1000);
        if(!Number.isFinite(p.x+p.y+p.z)) throw Error('Nonfinite vertex '+i);
      }
    }
  }
  read();
  const rest=pts.map(p=>p.clone());
  function label(part,{x,y}) {
    const side=x>0?'L':'R';
    if(part===0)return 'head';
    if(part===2)return side+'hand';
    if(y<856)return side+(y<165?'foot':y<506?'shin':'thigh');
    if(y>1190&&Math.abs(x)>161)return side+'arm';
    return y<960?side+'hip':y<1200?'waist':'chest';
  }
  let base=0;
  for(const [k,m] of meshes.entries()) {
    const ix=m.geometry.index.array;
    for(let i=0;i<ix.length;i+=3) {
      const ia=base+ix[i],ib=base+ix[i+1],ic=base+ix[i+2], a=pts[ia],b=pts[ib],c=pts[ic];
      const center=vec().copy(a).add(b).add(c).divideScalar(3);
      faces.push({ia,ib,ic,a,b,c,id:faces.length,part:k,center,label:label(k,center),
        lo:vec(),hi:vec(),normal:vec(),offset:0,changed:true});
    }
    base+=m.geometry.attributes.position.count;
  }
  // Same strict two-plane cut as next02-library. A stationary pair need not
  // be rechecked after establishing that the reference has no intersections.
  // Construct once in T pose. Refit the entire hierarchy to each posed skin.
  function tree(arr) {
    if(arr.length===1) return arr[0];
    const lo=vec().setScalar(Infinity), hi=vec().setScalar(-Infinity);
    for(const f of arr){lo.min(f.center);hi.max(f.center);}
    hi.sub(lo);
    const axis=hi.x>=Math.max(hi.y,hi.z)?'x':hi.y>=hi.z?'y':'z';
    arr.sort((u,v)=>u.center[axis]-v.center[axis]);
    const cut=arr.length>>1;
    return {lo,hi,changed:true,l:tree(arr.slice(0,cut)),r:tree(arr.slice(cut)),size:arr.length};
  }
  const top=tree(faces.slice());
  function fit(f) {
    if(f.l) {
      fit(f.l);fit(f.r); f.changed=f.l.changed||f.r.changed;
      f.lo.copy(f.l.lo).min(f.r.lo);f.hi.copy(f.l.hi).max(f.r.hi);
    } else {
      f.changed=moving[f.ia]||moving[f.ib]||moving[f.ic];
      f.lo.copy(f.a).min(f.b).min(f.c); f.hi.copy(f.a).max(f.b).max(f.c);
      f.normal.subVectors(f.b,f.a).cross(tmp.subVectors(f.c,f.a)).normalize();
      f.offset=f.normal.dot(f.a);
    }
  }
  const line=vec(), one=[0,0], two=[0,0], eps=.0001;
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
      out[idx++]=v.dot(line);
    }
    edge(f.a,f.b);edge(f.b,f.c);edge(f.c,f.a);
    if(out[0]>out[1]){const x=out[0];out[0]=out[1];out[1]=x;}
  }
  let groups, count;
  function walk(f,g) {
    if(!f.changed&&!g.changed)return;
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
  function measure() {
    count=0;groups={};fit(top);walk(top,top);
    for(const r of Object.values(groups))for(const k of ['lengthMm','peakMm'])r[k]=+r[k].toFixed(3);
    return {pairs:count,groups};
  }
  moving.fill(1);
  if(measure().pairs) throw Error('T pose has skin intersections');
  const rad=Math.PI/180, xAxis=vec().set(1,0,0), Q=()=>new T.Quaternion();
  const round=a=>+a.toFixed(4), results=[], drift=[];
  const offset=meshes[0].geometry.attributes.position.count;
  // Position deltas in the unposed buffer isolate the tissue response from
  // the rigid rotation of the leg. Express the stored GLB units in mm.
  const rig=torso.skeleton, mm=rig.boneInverses[rig.bones.indexOf(bones.pelvis)].clone()
    .multiply(torso.bindMatrix).getMaxScaleOnAxis()*1000;
  const prev=new Float64Array(attr.count*3), local=Array.from({length:attr.count},vec);
  const neutral=Array.from({length:attr.count},(_,i)=>vec().fromBufferAttribute(attr,i));
  for(const side of ['left','right']) {
    const sign=side==='left'?1:-1, name=side+'Thigh', hip=bones[name], knee=bones[side+'Shin'];
    const shaft=knee.position.clone().normalize(), lateral=vec().set(0,0,1).cross(shaft).normalize();
    const front=vec().crossVectors(shaft,lateral).normalize();
    const region=faces.filter(f=>f.part===1&&f.center.y>=540&&f.center.y<960&&sign*f.center.x>0);
    const ids=[...new Set(region.flatMap(f=>[f.ia-offset,f.ib-offset,f.ic-offset]))];
    const patch=region.filter(f=>f.center.y>=670&&f.center.y<890);
    const edges=[], seen=new Set();
    for(const f of patch) for(const [a,b] of [[f.ia,f.ib],[f.ib,f.ic],[f.ic,f.ia]]) {
      const id=Math.min(a,b)*n+Math.max(a,b);
      if(!seen.has(id))edges.push({a,b,mm:pts[a].distanceTo(pts[b])});
      seen.add(id);
    }
    function stretch() {
      const lengths=new Float64Array(edges.length);
      let peak=-1, witness;
      for(let k=0;k<edges.length;k++) {
        const {a,b,mm}=edges[k], ratio=pts[a].distanceTo(pts[b])/mm;
        if(!Number.isFinite(ratio)||ratio<=0) throw Error('Degenerate thigh edge');
        lengths[k]=ratio;
        if(ratio>peak) {peak=ratio;witness=[a-offset,b-offset];}
      }
      lengths.sort();
      const pct=p=>round(lengths[Math.floor(p*(lengths.length-1))]);
      return {min:pct(0),p01:pct(.01),median:pct(.5),p99:pct(.99),max:pct(1),edge:witness};
    }
    // Intersect rays through the shaft and 30 mm toward the lateral skin.
    // The nearest hit on each side avoids measuring across a folded layer.
    function sections() {
      const inv=hip.getWorldQuaternion(Q()).invert(), origin=hip.getWorldPosition(vec()).multiplyScalar(1000);
      for(const i of ids) {
        tmp.copy(pts[i+offset]).sub(origin).applyQuaternion(inv);
        local[i].set(sign*tmp.dot(lateral),tmp.dot(shaft),tmp.dot(front));
      }
      const rays=config.sectionsMm.flatMap(y=>config.offsetsMm.map(x=>({x,y,front:Infinity,rear:Infinity})));
      for(const f of region) {
        const a=local[f.ia-offset],b=local[f.ib-offset],c=local[f.ic-offset];
        const bx=b.x-a.x,by=b.y-a.y,cx=c.x-a.x,cy=c.y-a.y,det=bx*cy-cx*by;
        if(Math.abs(det)<1e-9)continue;
        for(const r of rays) {
          const x=r.x-a.x,y=r.y-a.y, u=(x*cy-y*cx)/det,v=(y*bx-x*by)/det;
          if(u< -1e-8||v< -1e-8||u+v>1+1e-8)continue;
          const depth=a.z+u*(b.z-a.z)+v*(c.z-a.z);
          if(depth>0)r.front=Math.min(r.front,depth);
          else r.rear=Math.min(r.rear,-depth);
        }
      }
      return rays.map(({x,y,front,rear})=>({
        alongMm:y,outwardMm:x,frontMm:Number.isFinite(front)?round(front):null,
        rearMm:Number.isFinite(rear)?round(rear):null,
        thicknessMm:Number.isFinite(front+rear)?round(front+rear):null,
      }));
    }
    const basis=sections(), swing=Q(), rotate=Q();
    let last;
    function visit(flex,twist,track) {
      // Swing first in the sagittal plane. The axial rotation is expressed
      // in the femur's local coordinates so the knee cannot move sideways.
      swing.setFromAxisAngle(xAxis,-flex*rad);
      rotate.setFromAxisAngle(shaft,-sign*twist*rad);
      const target=swing.clone().multiply(rotate);
      s.PS.importObj({v:1,q:{[name]:target.toArray()},p:[0,0,0]},false);
      read();
      let angleErrorDeg=0;
      for(const {id} of JOINTS) {
        expected.identity();
        if(id===name)expected.copy(target);
        angleErrorDeg=Math.max(angleErrorDeg,expected.angleTo(bones[id].quaternion)/rad);
      }
      const kneeTarget=knee.position.clone().applyQuaternion(swing).add(hip.getWorldPosition(vec()));
      const kneeErrorMm=1000*kneeTarget.distanceTo(knee.getWorldPosition(vec()));
      if(!(angleErrorDeg<.0001&&kneeErrorMm<.001&&bones.pelvis.position.distanceTo(rootPos)<1e-6)) {
        throw Error('Pose changed '+JSON.stringify({side,flex,twist,angleErrorDeg,kneeErrorMm}));
      }
      for(let i=0;i<n;i++)moving[i]=+!pts[i].equals(rest[i]);
      const hits=measure(), cross=sections();
      for(const [i,r] of cross.entries()) {
        const b=basis[i];
        r.changePct=r.thicknessMm!=null&&b.thicknessMm?round((r.thicknessMm/b.thicknessMm-1)*100):null;
        r.frontDeltaMm=r.frontMm!=null&&b.frontMm!=null?round(r.frontMm-b.frontMm):null;
        r.rearDeltaMm=r.rearMm!=null&&b.rearMm!=null?round(r.rearMm-b.rearMm):null;
      }
      let peak=0,rms=0,vertex=-1,maxElastic=0;
      for(const i of ids){
        tmp.fromBufferAttribute(attr,i);
        maxElastic=Math.max(maxElastic,tmp.distanceTo(neutral[i])*mm);
        const d=tmp.distanceToSquared(local[i].fromArray(prev,3*i));
        if(d>peak){peak=d;vertex=i;}
        rms+=d;
        tmp.toArray(prev,3*i);
      }
      const step=last?.track===track?{deg:Math.abs(twist-last.twist)+Math.abs(flex-last.flex),
        maxMm:round(mm*Math.sqrt(peak)),rmsMm:round(mm*Math.sqrt(rms/ids.length)),vertex}:null;
      last={track,flex,twist};
      results.push({side,flex,twist,track,angleErrorDeg,kneeErrorMm,hits,cross,stretch:stretch(),
        elasticMm:round(maxElastic),step});
    }
    for(const f of config.flexions)visit(f,0,'lift');
    // Crossing zero once from each direction also checks that identical
    // rotations reached from different poses produce the same skin.
    for(const f of config.twistAt) {
      for(const t of [...config.twists,0].sort((a,b)=>a-b))visit(f,t,'twist'+f);
    }
    s.PS.importObj({v:1,q:{},p:[0,0,0]},false);
    read();
    let resetMm=0;
    for(let i=0;i<n;i++)resetMm=Math.max(resetMm,pts[i].distanceTo(rest[i]));
    drift.push({side,resetMm});
  }
  return {vertices:n,triangles:faces.length,modules,drift,results};
}

const hipContact=row=>Object.keys(row.hits.groups).some(group=>/thigh|hip/.test(group));
function summary(data) {
  const r=data.results, cuts=r.flatMap(c=>c.cross), lifts=r.filter(c=>c.track==='lift');
  const values=cuts.filter(c=>c.changePct!=null).map(c=>c.changePct);
  const distinct=r.filter(c=>c.track==='lift'||c.twist!==0);
  const upper=lifts.filter(c=>c.flex<=90).flatMap(c=>c.cross.filter(ray=>ray.alongMm===120));
  const retention=upper.filter(c=>Number.isFinite(c.changePct)).map(c=>+(100+c.changePct).toFixed(4));
  let repeatMm=0;
  for(const c of r.filter(row=>row.track!=='lift'&&!row.twist)) {
    const first=lifts.find(p=>p.flex===c.flex&&p.side===c.side);
    for(const [i,ray] of c.cross.entries()) for(const key of ['frontMm','rearMm']) {
      const a=ray[key],b=first.cross[i][key];
      if((a==null)!==(b==null)) throw Error('Inconsistent section on return to '+c.side+' '+c.flex);
      if(a!=null)repeatMm=Math.max(repeatMm,Math.abs(a-b));
    }
  }
  return {
    poses:r.length, crossings:r.filter(c=>c.hits.pairs).length, pairs:r.reduce((a,c)=>a+c.hits.pairs,0),
    distinctSidePoses:distinct.length,distinctCrossings:distinct.filter(c=>c.hits.pairs).length,
    distinctThighOrHipCrossings:distinct.filter(hipContact).length,
    twistHipCrossings:r.filter(c=>c.track!=='lift'&&hipContact(c)).length,
    lift120mm:{cuts:retention.length,minPct:Math.min(...retention),maxPct:Math.max(...retention)},
    liftCrossings:lifts.filter(c=>c.hits.pairs).length,
    footPairs:r.reduce((a,c)=>a+(c.hits.groups['Lfoot / Rfoot']?.pairs||0),0),
    missingCuts:cuts.length-values.length, minChangePct:Math.min(...values),maxChangePct:Math.max(...values),
    peakStretch:Math.max(...r.map(c=>c.stretch.max)),p99Stretch:Math.max(...r.map(c=>c.stretch.p99)),
    maxLiftStepMm:Math.max(...lifts.map(c=>c.step?.maxMm||0)),
    maxTwistStepMm:Math.max(...r.filter(c=>c.track!=='lift').map(c=>c.step?.maxMm||0)),
    jointErrorDeg:Math.max(...r.map(c=>c.angleErrorDeg)),kneeErrorMm:Math.max(...r.map(c=>c.kneeErrorMm)),
    repeatMm,resetMm:Math.max(...data.drift.map(d=>d.resetMm)),
  };
}

function assertDefault({results,stats}) {
  // Only independent thigh/hip cuts are gated on axial rotations. Two feet
  // can meet at 0° flexion and are still included in the full report.
  const where=c=>[c.side,c.flex,c.twist,c.hits.groups];
  assert.deepEqual(results.filter(c=>c.track==='lift'&&c.hits.pairs).map(where),[],
    'Straight leg raise has skin crossings');
  assert.deepEqual(results.filter(c=>c.track!=='lift'&&hipContact(c)).map(where),[],
    'Axial rotation has thigh or hip crossings');
  const [lo,hi]=config.retentionPct;
  const angles=config.flexions.filter(f=>f<=90);
  assert.equal(stats.lift120mm.cuts,2*angles.length*config.offsetsMm.length,'Missing 120 mm thigh section');
  for(const c of results.filter(c=>c.track==='lift'&&c.flex<=90)) {
    for(const offset of config.offsetsMm) {
      const ray=c.cross.find(r=>r.alongMm===120&&r.outwardMm===offset);
      assert.ok(Number.isFinite(ray?.changePct),'Missing upper thigh measurement');
      const pct=100+ray.changePct;
      assert.ok(pct>=lo&&pct<=hi,c.side+' '+c.flex+'° lift, '+offset+' mm out, '+pct+'% thickness');
    }
  }
}
mkdirSync(out,{recursive:true});
const server=await serve('site',0);
let b;
try {
  b=await browser();
  const reports={};
  await Promise.all(modes.map(async mode=>{
    const start=Date.now(), page=await b.newPage({viewport:{width:420,height:360}});
    const errors=[],hashes={}, fetches=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{
      const key=new URL(r.url()).pathname.slice(1);
      if(key===bodyFile||/^(tissue.*|app|jointfix)\.js$/.test(key)) {
        fetches.push(r.body().then(buf=>{hashes[key]=sha(buf);}).catch(e=>errors.push(e.message)));
      }
    });
    const path='/?body=next3'+(mode==='legacy'?'&hipSolver=legacy':'')+'&inspect=1&clean=1&anim=base-tpose&ssol=0';
    await page.goto('http://127.0.0.1:'+server.address().port+path);
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    const data=await page.evaluate(audit,{config,mode});
    await Promise.all(fetches);
    await page.close();
    const stats=summary(data);
    reports[mode]={mode,path,config,hashes,elapsedMs:Date.now()-start,errors,stats,...data};
    writeFileSync(join(out,mode+'.json'),JSON.stringify(reports[mode],null,2)+'\n');
    console.log(mode,reports[mode].elapsedMs+' ms',JSON.stringify(stats));
    assert.deepEqual(errors,[]);
    assert.equal(hashes[bodyFile],bodyHash);
    assert.equal(stats.poses,2*(config.flexions.length+config.twistAt.length*(config.twists.length+1)));
    assert.ok(stats.resetMm<.001 && stats.repeatMm<.001,'Pose reset or repeated section drift');
  }));
  if(modes.length===2) {
    const {legacy,default:current}=reports;
    assert.deepEqual(current.hashes,legacy.hashes,'Scripts or model changed between measurements');
    const comparison=current.results.map((row,i)=>{
      const old=legacy.results[i];
      const {side,flex,twist,track}=row;
      assert.deepEqual([side,flex,twist,track],[old.side,old.flex,old.twist,old.track]);
      return {side,flex,twist,track,pairs:[old.hits.pairs,row.hits.pairs],
        p99Stretch:[old.stretch.p99,row.stretch.p99],
        thicknessMm:row.cross.map((r,k)=>[old.cross[k].thicknessMm,r.thicknessMm])};
    });
    const newCuts=comparison.filter(r=>!r.pairs[0]&&r.pairs[1]);
    writeFileSync(join(out,'compare.json'),JSON.stringify({
      legacy:legacy.stats,current:current.stats,newCrossings:newCuts,comparison,
    },null,2)+'\n');
    assert.equal(newCuts.length,0,'New skin crossings in '+out+'/compare.json');
    assert.ok(current.stats.missingCuts<=legacy.stats.missingCuts,'More missing thigh sections');
  }
  if(reports.default)assertDefault(reports.default);
} finally {
  await b?.close(); server.close();
}
