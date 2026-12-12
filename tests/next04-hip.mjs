// node tests/next04-hip.mjs [out/next04/hip] [--next3|--next4] [--quick]
// Both models run sequentially in one browser. Results include genuine
// non-adjacent triangle intersections and the designed socket cuts separately.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {browser, serve} from './harness.mjs';
import {install, skinTarget} from './next02-library.mjs';

const args=process.argv.slice(2);
const out=args.find(a=>!a.startsWith('--'))||'out/next04/hip';
const bodies=['next3','next4'].filter(id=>args.includes('--'+id));
if(!bodies.length)bodies.push('next3','next4');
const quick=args.includes('--quick');
const config={
  planes:['forward','sideways'],
  angles:quick?[0,90]:[0,45,75,90,110],
  rolls:quick?[0,-90,90]:[0,-90,-45,45,90],
  from:70,to:220,step:5,
};

function sweep(config) {
  const s=window.__poseStudio, {THREE:T,JOINTS}=s.mob;
  const {read,measure,faces,pts}=window.hipScan;
  const v=()=>new T.Vector3(), quat=()=>new T.Quaternion(), rad=Math.PI/180;
  const round=x=>+x.toFixed(4), rows=[], resets=[], origin=v(), tmp=v();
  const exactZero=()=>{s.PS.importObj({v:1,q:{},p:[0,0,0]},false);read();};
  exactZero();
  const rest=pts.map(p=>p.clone()), root=s.bones.pelvis.position.clone();
  const local=new Map();
  const ys=Array.from({length:1+(config.to-config.from)/config.step},(_,k)=>config.from+config.step*k);

  for(const side of ['left','right']) {
    const sign=side==='left'?1:-1, name=side+'Thigh', hip=s.bones[name], knee=s.bones[side+'Shin'];
    const axis=knee.position.clone().normalize(), lateral=v().set(0,0,1).cross(axis).normalize();
    const front=v().crossVectors(axis,lateral).normalize();
    const region=faces.filter(f=>f.part===1&&(f.segment?f.segment===side:
      sign*f.center.x>0 && f.center.y>=540 && f.center.y<960));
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
    const baseline=sections();
    for(const plane of config.planes)for(const angle of config.angles) {
      if(!angle&&plane==='sideways')continue;
      if(plane==='forward')swing.setFromAxisAngle(v().set(1,0,0),-angle*rad);
      else swing.setFromAxisAngle(v().set(0,0,1),sign*angle*rad);
      const kneeTarget=knee.position.clone().applyQuaternion(swing).applyQuaternion(hip.parent.getWorldQuaternion(quat()))
        .add(hip.getWorldPosition(v()));
      for(const twist of config.rolls) {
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
        const full=measure(), profile=sections();
        const dim=plane==='forward'?'depthMm':'widthMm';
        for(const [i,r] of profile.entries()) {
          r.retentionPct=baseline[i][dim]&&r[dim]!=null?round(100*r[dim]/baseline[i][dim]):null;
        }
        rows.push({side,plane,angle,twist,jointErrorDeg,kneeErrorMm,full,profile});
      }
      exactZero();
      let drift=0;
      for(let i=0;i<pts.length;i++)drift=Math.max(drift,pts[i].distanceTo(rest[i]));
      resets.push({side,plane,angle,mm:drift});
    }
  }
  // The quaternion sign and the two sides of the roll wrap must yield
  // the same surface. Include combined swings and an antipodal swing.
  const wraps=[];
  if(s.tissue.version===4)for(const side of ['left','right']){
    const axis=s.bones[side+'Shin'].position.clone().normalize();
    for(const degrees of [0,57,93,136,180]){
      const swing=quat().setFromAxisAngle(v().set(-.8,0,.6).normalize(),degrees*rad);
      const importRoll=(roll,sign=1)=>{
        const q=swing.clone().multiply(quat().setFromAxisAngle(axis,roll*rad));
        s.PS.importObj({v:1,q:{[side+'Thigh']:q.toArray().map(x=>x*sign)},p:[0,0,0]},false);
        read();
      };
      importRoll(179.999);
      const original=pts.map(p=>p.clone());
      const distance=()=>pts.reduce((max,p,i)=>Math.max(max,p.distanceTo(original[i])),0);
      importRoll(179.999,-1);
      const signMm=distance();
      importRoll(-179.999);
      wraps.push({side,degrees,signMm,wrapMm:distance()});
      exactZero();
    }
  }
  return {rows,resets,wraps};
}

function summary({rows,resets}) {
  const cuts=rows.flatMap(r=>r.profile);
  const fields=['depthMm','widthMm','frontMm','rearMm','innerMm','outerMm'];
  const spread={};
  for(const field of fields) {
    let worst={mm:0};
    for(const {side,plane,angle,twist,profile} of rows) {
      if(twist)continue;
      const group=rows.filter(r=>r.side===side&&r.plane===plane&&r.angle===angle);
      for(const [i,{alongMm}] of profile.entries()) {
        const v=group.map(r=>r.profile[i][field]).filter(Number.isFinite);
        const mm=Math.max(...v)-Math.min(...v);
        if(mm>worst.mm)worst={side,plane,angle,alongMm,mm};
      }
    }
    spread[field]=worst;
  }
  const span=xs=>xs.length?[Math.min(...xs),Math.max(...xs)]:null;
  const range=at=>span(cuts.filter(r=>r.alongMm===at).map(r=>r.retentionPct).filter(Number.isFinite));
  const count=key=>rows.filter(r=>r.full.categories?.[key]).length;
  const sum=get=>rows.reduce((n,r)=>n+get(r.full),0);
  return {
    poses:rows.length,missingCuts:cuts.filter(r=>r.widthMm==null||r.depthMm==null).length,
    retention80Pct:range(80),retention120Pct:range(120),twistSpread:spread,
    maxKneeErrorMm:Math.max(...rows.map(r=>r.kneeErrorMm)),
    maxAngleErrorDeg:Math.max(...rows.map(r=>r.jointErrorDeg)),resetMm:Math.max(...resets.map(r=>r.mm)),
    crossings:rows.filter(r=>r.full.pairs).length,pairs:sum(f=>f.pairs),
    ...(rows[0].full.socket?{
      rawPairs:sum(f=>f.rawPairs),socketPairs:sum(f=>f.socket.left.pairs+f.socket.right.pairs),
      sameLeg:count('sameLeg'),betweenLegs:count('betweenLegs'),legTrunk:count('legTrunk'),other:count('other'),
    }:{}),
  };
}

mkdirSync(out,{recursive:true});
const server=await serve('site',0), errors=[];
const hash=file=>createHash('sha256').update(readFileSync(join('site',file))).digest('hex');
const save=(name,r)=>writeFileSync(join(out,name+'.json'),JSON.stringify(r,null,2)+'\n');
let b;
try {
  b=await browser();
  const results={};
  for(const body of bodies) {
    const target=skinTarget(body);
    const files=['model/wardrobe/'+target.model,'app.js','jointfix.js',...readdirSync('site').filter(f=>/^tissue.*\.js$/.test(f))];
    const hashes=()=>Object.fromEntries(files.map(f=>[f,hash(f)]));
    const report={body,hashes:hashes(),config};
    const p=await b.newPage({viewport:{width:420,height:360}});
    p.on('pageerror',e=>errors.push(e.message));
    try {
      await p.goto('http://127.0.0.1:'+server.address().port+'/?body='+body+'&inspect=1&clean=1&anim=base-tpose&ssol=0');
      await p.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
      report.skin=await p.evaluate(install,{...target,probe:true});
      const data=await p.evaluate(sweep,config);
      const stats=summary(data);
      save(body,{...report,stats,...data});
      console.log(body,JSON.stringify(stats));
      assert.deepEqual(errors,[]);
      assert.deepEqual(report.hashes,hashes(),'Model or runtime changed while sampling');
      assert.equal(stats.poses,2*(config.angles.length*2-1)*config.rolls.length);
      assert.ok(stats.resetMm<.001,'Reset drift');
      if(body==='next4') {
        assert.equal(stats.sameLeg+stats.legTrunk+stats.other,0,'Unexpected overlap outside hip joints');
        assert.ok(stats.retention80Pct[0]>97 && stats.retention80Pct[1]<103,'Changing shaft size');
        for(const v of Object.values(stats.twistSpread))assert.ok(v.mm<.1,'Axial twist distorts upper thigh');
        for(const v of data.wraps)assert.ok(v.signMm<.001 && v.wrapMm<.1,JSON.stringify(v));
        assert.equal(stats.missingCuts,0,'Missing cut on a closed leg');
        assert.ok(stats.socketPairs>0 && stats.rawPairs===stats.socketPairs+stats.pairs);
        for(const {full} of data.rows)assert.equal(full.pairs,Object.values(full.categories).reduce((a,b)=>a+b,0));
      }
      results[body]=stats;
    } finally {await p.close();}
  }
  save('summary',results);
} finally {
  await b?.close();
  server.close();
}
