// node tests/next03-roll.mjs [output-dir] [--original|--default]
// Compare the two Next 03 URLs sequentially in a single isolated browser.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {browser, serve} from './harness.mjs';
import {install, skinTarget} from './next02-library.mjs';

const args=process.argv.slice(2);
const out=args.find(a=>!a.startsWith('--'))||'out/next03-roll';
const target=skinTarget('next3');
const versions=['original','default'].filter(k=>args.includes('--'+k));
if(!versions.length)versions.push('original','default');
const config={
  angles:{forward:[0,45,75,90,110],sideways:[75,90]},
  rolls:[-90,-45,0,45,90],
  // Densely sample standing and both 90° lifts. Use the swing-only rays
  // as next04-hip. On a continuous skin a medial ray can exit into the
  // pelvis without hitting a thigh: preserve missing cuts as null.
  sweepStepDeg:5,from:80,to:120,step:40,
};

async function sweep(config) {
  const s=window.__poseStudio, {THREE:T,JOINTS}=s.mob;
  const {read,measure,faces,pts}=window.hipScan;
  const v=()=>new T.Vector3(), quat=()=>new T.Quaternion(), rad=Math.PI/180;
  const round=x=>+x.toFixed(4), rows=[], resets=[], motion=[], origin=v(), tmp=v();
  const exactZero=()=>{s.PS.importObj({v:1,q:{},p:[0,0,0]},false);read();};
  exactZero();
  const rest=pts.map(p=>p.clone()), root=s.bones.pelvis.position.clone();
  const normals=new Map();
  s.bones.pelvis.parent.traverse(m=>{
    if(!m.isSkinnedMesh || m.userData.__outline || m.userData.wardrobe)return;
    const {normal,toonN}=m.geometry.attributes;
    for(const attr of [normal,toonN])if(attr)normals.set(attr,attr.array.slice());
  });
  if(!normals.size)throw Error('Missing body normals');
  const xyz=new Float64Array(rest.length*3);
  rest.forEach((p,i)=>p.toArray(xyz,i*3));
  const restSha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',xyz)),
    x=>x.toString(16).padStart(2,'0')).join('');
  const local=new Map();
  const ys=Array.from({length:1+(config.to-config.from)/config.step},(_,k)=>config.from+config.step*k);

  for(const side of ['left','right']) {
    const sign=side==='left'?1:-1, name=side+'Thigh', hip=s.bones[name], knee=s.bones[side+'Shin'];
    const axis=knee.position.clone().normalize(), lateral=v().set(0,0,1).cross(axis).normalize();
    const front=v().crossVectors(axis,lateral).normalize();
    const region=faces.filter(f=>f.part===1&&sign*f.center.x>0&&f.center.y>=540&&f.center.y<960);
    local.clear();
    for(const {a,b,c} of region)for(const p of [a,b,c])if(!local.has(p))local.set(p,v());
    const triangles=region.map(f=>[local.get(f.a),local.get(f.b),local.get(f.c)]);
    const swing=quat(), roll=quat(), expected=quat();

    // Ray casts in the swing-only frame. Measuring in the thigh bone's full
    // frame would rotate the measuring device along with the shoe.
    function sections() {
      const inv=swing.clone().invert().multiply(hip.parent.getWorldQuaternion(quat()).invert());
      hip.getWorldPosition(origin).multiplyScalar(1000);
      for(const [p,q] of local) {
        tmp.copy(p).sub(origin).applyQuaternion(inv);
        q.set(sign*tmp.dot(lateral),tmp.dot(axis),tmp.dot(front));
      }
      const cuts=ys.map(alongMm=>({alongMm}));
      function cast(u,d,positive,negative,total) {
        for(const [a,b,c] of triangles) {
          if(Math.min(a[u],b[u],c[u])>0||Math.max(a[u],b[u],c[u])<0)continue;
          const lo=Math.max(0,Math.ceil((Math.min(a.y,b.y,c.y)-config.from-1e-6)/config.step));
          const hi=Math.min(ys.length-1,Math.floor((Math.max(a.y,b.y,c.y)-config.from+1e-6)/config.step));
          if(lo>hi)continue;
          const bu=b[u]-a[u],by=b.y-a.y,cu=c[u]-a[u],cy=c.y-a.y;
          const det=bu*cy-by*cu;
          if(Math.abs(det)<1e-9)continue;
          for(let j=lo;j<=hi;j++) {
            const y=ys[j]-a.y, x=-a[u];
            const m=(x*cy-y*cu)/det, n=(y*bu-x*by)/det;
            if(m< -1e-8||n< -1e-8||m+n>1+1e-8)continue;
            const depth=a[d]+m*(b[d]-a[d])+n*(c[d]-a[d]);
            const r=cuts[j], key=depth>=0?positive:negative;
            r[key]=Math.min(r[key]??Infinity,Math.abs(depth));
          }
        }
        for(const r of cuts) {
          const size=r[positive]+r[negative];
          r[total]=Number.isFinite(size)?round(size):null;
          for(const k of [positive,negative])r[k]=Number.isFinite(r[k])?round(r[k]):null;
        }
      }
      cast('x','z','frontMm','rearMm','depthMm');
      cast('z','x','outerMm','innerMm','widthMm');
      return cuts;
    }
    // Track the same vertices through the roll, independently of ray hits.
    // The second difference catches sudden changes of direction or speed.
    const patch=pts.flatMap((p,i)=>local.has(p)&&rest[i].y>=710&&rest[i].y<=935&&sign*rest[i].x>0?[i]:[]);
    if(!patch.length)throw Error('No proximal thigh samples for '+side);
    for(const [plane,angles] of Object.entries(config.angles))for(const angle of angles) {
      const dense=angle===90||angle===0;
      const twists=dense?Array.from({length:1+180/config.sweepStepDeg},(_,i)=>i*config.sweepStepDeg-90):config.rolls;
      const prev=patch.map(()=>v()), delta=patch.map(()=>v());
      let last;
      if(plane==='forward')swing.setFromAxisAngle(v().set(1,0,0),-angle*rad);
      else swing.setFromAxisAngle(v().set(0,0,1),sign*angle*rad);
      const kneeTarget=knee.position.clone().applyQuaternion(swing).applyQuaternion(hip.parent.getWorldQuaternion(quat()))
        .add(hip.getWorldPosition(v()));
      for(const [step,twist] of twists.entries()) {
        roll.setFromAxisAngle(axis,-sign*twist*rad);
        const target=swing.clone().multiply(roll);
        s.PS.importObj({v:1,q:{[name]:target.toArray()},p:[0,0,0]},false);
        read();
        let jointErrorDeg=0;
        for(const {id} of JOINTS) {
          expected.identity();
          if(id===name)expected.copy(target);
          jointErrorDeg=Math.max(jointErrorDeg,expected.angleTo(s.bones[id].quaternion)/rad);
        }
        const kneeErrorMm=kneeTarget.distanceTo(knee.getWorldPosition(tmp))*1000;
        if(!(jointErrorDeg<.0001&&kneeErrorMm<.001&&root.distanceTo(s.bones.pelvis.position)<1e-6))
          throw Error('Changed pose '+JSON.stringify({side,plane,angle,twist,jointErrorDeg,kneeErrorMm}));
        const profile=sections(), pose={side,plane,angle,twist,jointErrorDeg,kneeErrorMm,profile};
        if(config.rolls.includes(twist)) rows.push({...pose,full:measure()});
        if(!dense)continue;
        let displacement=0, second=0, peak=null;
        for(const [i,id] of patch.entries()) {
          const p=pts[id];
          tmp.copy(p).sub(prev[i]);
          if(step>0)displacement=Math.max(displacement,tmp.length());
          if(step>1) {
            const diff=tmp.distanceTo(delta[i]);
            if(diff>second){second=diff;peak=id;}
          }
          prev[i].copy(p);
          delta[i].copy(tmp);
        }
        const change=field=>{
          const diffs=profile.flatMap((r,i)=>{
            const before=last?.[i][field];
            return before==null||r[field]==null?[]:[Math.abs(before-r[field])];
          });
          return diffs.length?round(Math.max(...diffs)):null;
        };
        motion.push({...pose,stepMm:step?round(displacement):null,secondDiffMm:step>1?round(second):null,
          secondDiffRestMm:peak==null?null:rest[peak].toArray().map(round),
          depthStepMm:change('depthMm'),widthStepMm:change('widthMm')});
        last=profile;
      }
      exactZero();
      let drift=0;
      for(let i=0;i<pts.length;i++)drift=Math.max(drift,pts[i].distanceTo(rest[i]));
      for(const [attr,initial] of normals)if(!initial.every((v,i)=>attr.array[i]===v))
        throw Error('Normal drift after '+[side,plane,angle].join(' '));
      resets.push({side,plane,angle,mm:drift});
    }
  }
  return {restSha256,rows,motion,resets};
}

function summarize({rows,motion,resets}) {
  const all=rows.concat(motion), shots=rows.filter(r=>r.full.pairs);
  const worst=key=>{
    const peak=motion.filter(r=>r[key]!=null).sort((a,b)=>b[key]-a[key])[0];
    return {side:peak.side,plane:peak.plane,angle:peak.angle,twist:peak.twist,mm:peak[key]};
  };
  const spread=[];
  for(const {side,plane,angle,profile} of rows.filter(r=>!r.twist)) {
    const group=rows.filter(r=>r.side===side&&r.plane===plane&&r.angle===angle);
    for(const [i,{alongMm}] of profile.entries()) {
      const range=field=>{
        const values=group.map(r=>r.profile[i][field]);
        if(values.some(v=>v==null))return null;
        const min=Math.min(...values),max=Math.max(...values);
        return {min,max,spread:+(max-min).toFixed(4),values};
      };
      spread.push({side,plane,angle,alongMm,depthMm:range('depthMm'),widthMm:range('widthMm')});
    }
  }
  const max=field=>Math.max(...spread.map(r=>r[field]?.spread??0));
  const summary={
    checkedPoses:rows.length,rollSamples:motion.length,
    crossingPoses:shots.length,pairs:shots.reduce((n,r)=>n+r.full.pairs,0),
    groups:[...new Set(shots.flatMap(r=>Object.keys(r.full.groups)))],
    missingDepth:rows.flatMap(r=>r.profile).filter(r=>r.depthMm==null).length,
    missingWidth:rows.flatMap(r=>r.profile).filter(r=>r.widthMm==null).length,
    maxDepthSpreadMm:max('depthMm'),maxWidthSpreadMm:max('widthMm'),
    maxJointErrorDeg:Math.max(...all.map(r=>r.jointErrorDeg)),
    maxKneeErrorMm:Math.max(...all.map(r=>r.kneeErrorMm)),
    maxResetMm:Math.max(...resets.map(r=>r.mm)),
    worstStep:worst('stepMm'),worstSecondDiff:worst('secondDiffMm'),
    worstDepthStep:worst('depthStepMm'),worstWidthStep:worst('widthStepMm'),
  };
  return {summary,spread};
}

mkdirSync(out,{recursive:true});
const save=(name,data)=>writeFileSync(join(out,name+'.json'),JSON.stringify(data,null,2)+'\n');
const server=await serve('site',0), results={};
let b;
try {
  b=await browser();
  for(const solver of versions) {
    const p=await b.newPage({viewport:{width:420,height:360}});
    const errors=[], hashes=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('response',r=>{
      const path=new URL(r.url()).pathname;
      if(/\/(app|jointfix|tissue[^/]*)\.js$|\/body-next3\.glb$/.test(path))
        hashes.push(r.body().then(bytes=>[path,createHash('sha256').update(bytes).digest('hex')]));
    });
    try {
      const url='http://127.0.0.1:'+server.address().port+'/?body=next3&inspect=1&clean=1&anim=base-tpose&ssol=0'+
        (solver==='original'?'&hipSolver=original':'');
      await p.goto(url);
      await p.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
      const skin=await p.evaluate(install,{...target,probe:true});
      const files=Object.fromEntries(await Promise.all(hashes));
      console.log('Sampling Next 03 '+solver+' ...');
      const data=await p.evaluate(sweep,config);
      const {summary,spread}=summarize(data);
      const report={solver,url,files,config,skin,summary,spread,...data};
      save(solver,report);
      results[solver]=report;
      console.log(solver,JSON.stringify(summary));
      assert.deepEqual(errors,[]);
      assert.equal(summary.checkedPoses,70);
      assert.equal(summary.rollSamples,6*(1+180/config.sweepStepDeg));
      assert.equal(summary.missingDepth,0,'Missing anterior/posterior skin');
      assert.ok(summary.maxResetMm<.001,'Reset drift');
    } finally {await p.close();}
  }
} finally {
  await b?.close();
  server.close();
}

// A spread is the range over roll for a fixed side, lift and ray, not a
// comparison of e.g. the left thigh with the right in a different pose.
const {original,default:current}=results;
if(original&&current) {
  const newCrossings=[];
  for(const [i,{side,plane,angle,twist,full}] of current.rows.entries()) {
    const old=original.rows[i].full.groups;
    for(const [group,{pairs}] of Object.entries(full.groups)) {
      if(!old[group])newCrossings.push({side,plane,angle,twist,group,pairs});
    }
  }
  const cuts=current.spread.map(({side,plane,angle,alongMm,depthMm,widthMm},i)=>{
    const before=original.spread[i];
    const compare=(a,b)=>({original:a,default:b,
      changeInSpreadMm:a&&b?+(b.spread-a.spread).toFixed(4):null});
    return {side,plane,angle,alongMm,depthMm:compare(before.depthMm,depthMm),widthMm:compare(before.widthMm,widthMm)};
  });
  const comparison={
    sameStandingSkin:original.restSha256===current.restSha256,
    newCrossings,rolls:config.rolls,
    original:original.summary,default:current.summary,cuts
  };
  save('compare',comparison);
  console.log('Standing skin identical:',comparison.sameStandingSkin,'new crossing groups:',newCrossings.length);
  assert.deepEqual(current.files,original.files,'Runtime changed between the two passes');
  assert.ok(comparison.sameStandingSkin,'The neutral skin changed');
  assert.deepEqual(newCrossings,[],'New crossing at a fixed pose');
  // The 80 mm section passes through the dip in the side-view reference.
  // Measure the anterior bank separately: extending the seat could hide
  // the same hollow if we only checked the total thigh thickness.
  for(const side of ['left','right']){
    const forward=current.rows.filter(r=>r.side===side && r.plane==='forward');
    const front=r=>r.profile.find(p=>p.alongMm===80).frontMm;
    const standing=front(forward.find(r=>!r.angle && !r.twist));
    for(const pose of forward.filter(r=>r.angle===90)){
      const ratio=front(pose)/standing;
      assert.ok(ratio>=.80 && ratio<=1.05,side+' front hip fold at '+pose.twist+'°: '+ratio);
    }
  }
  assert.ok(current.summary.maxDepthSpreadMm<2.5,'Thigh thickness varies with roll');
  assert.ok(current.summary.worstSecondDiff.mm<=original.summary.worstSecondDiff.mm+.001,'Larger roll discontinuity');
  assert.ok(current.summary.missingDepth<=original.summary.missingDepth&&
    current.summary.missingWidth<=original.summary.missingWidth,'Missing section rays');
}
