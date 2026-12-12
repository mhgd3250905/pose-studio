// node tests/next03-yaw.mjs [report.json]
// Compare the same full Next 03 skin and public skeleton, switching only yaw.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {browser,serve} from './harness.mjs';
import {install,skinTarget} from './next02-library.mjs';

async function scan() {
  const s=window.__poseStudio,T=s.mob.THREE,{pts,faces,read,measure}=window.hipScan;
  const rad=Math.PI/180,rot=([x=0,y=0,z=0])=>new T.Quaternion().setFromEuler(new T.Euler(x*rad,y*rad,z*rad));
  function pose(h=[],n=[]) {
    const q={head:rot(h).toArray(),neck:rot(n).toArray()};
    s.PS.importObj({v:1,q,p:[0,0,0]},false);
    read();
    let error=0;
    for(const {id} of s.mob.JOINTS){
      const expected=new T.Quaternion().fromArray(q[id]||[0,0,0,1]);
      error=Math.max(error,expected.angleTo(s.bones[id].quaternion)/rad);
    }
    return error;
  }
  pose();
  const snapshot=()=>pts.map(p=>p.clone());
  const drift=ref=>pts.reduce((max,p,i)=>Math.max(max,p.distanceTo(ref[i])),0);
  const neutral=snapshot(),ids=new Map(pts.map((p,i)=>[p,i]));
  const head=new Set(),body=new Map(),band=[];
  const key=p=>p.toArray().map(x=>Math.round(x*1000)).join(',');
  for(const {part,a,b,c} of faces){
    if(part===0)head.add(a).add(b).add(c);
    if(part!==1)continue;
    for(const p of [a,b,c])if(p.y>1464&&p.y<1473)body.set(key(p),p);
    if(Math.min(a.y,b.y,c.y)>1300 && Math.max(Math.abs(a.x),Math.abs(b.x),Math.abs(c.x))<205)band.push([a,b,c]);
  }
  const seam=[...head].filter(p=>body.has(key(p))).map(p=>[p,body.get(key(p))]);
  if(seam.length!==108)throw Error('Missing collar seam vertices: '+seam.length);

  // Intersect the posed torso with the same horizontal plane in both builds.
  // Identify each crossing by its mesh edge. Walk the oriented loop once,
  // so folds subtract area instead of inflating it like a convex hull would.
  const heightMm=1442.25;
  function section(){
    const next=new Map(),points=new Map();
    for(const tri of band){
      let rise,fall;
      for(let i=0;i<3;i++){
        const u=tri[i],v=tri[(i+1)%3];
        if((u.y<heightMm)===(v.y<heightMm))continue;
        const a=ids.get(u),b=ids.get(v),edge=Math.min(a,b)*pts.length+Math.max(a,b);
        if(u.y<v.y){
          rise=edge;
          points.set(edge,u.clone().lerp(v,(heightMm-u.y)/(v.y-u.y)));
        }else fall=edge;
      }
      if(rise===undefined)continue;
      if(next.has(rise))throw Error('Branched neck section');
      next.set(rise,fall);
    }
    const first=next.keys().next().value;
    let k=first,twiceArea=0;
    do{
      const j=next.get(k),p=points.get(k),q=points.get(j);
      if(!p||!q)throw Error('Open or empty neck section');
      twiceArea+=p.x*q.z-p.z*q.x;
      next.delete(k);
      k=j;
    }while(k!==first);
    if(next.size)throw Error('Multiple neck loops');
    return Math.abs(twiceArea)/2;
  }
  async function digest(data) {
    const bytes=await crypto.subtle.digest('SHA-256',new Float64Array(data));
    return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
  }
  const rows={};
  async function test(name,h,n,kind){
    const angleErrorDeg=pose(h,n);
    const {pairs,groups}=measure();
    const seamMm=Math.max(...seam.map(([a,b])=>a.distanceTo(b)));
    const skeleton=await digest(s.mob.JOINTS.flatMap(({id})=>s.bones[id].matrixWorld.elements));
    const areaMm2=section();
    const lostFraction=rows.rest ? 1-areaMm2/rows.rest.areaMm2 : 0;
    rows[name]={kind,h,n,angleErrorDeg,pairs,groups,seamMm,areaMm2,lostFraction,skeleton};
    if(kind==='fixed')rows[name].skin=await digest(pts.flatMap(p=>p.toArray()));
  }
  await test('rest',[],[],'fixed');
  await test('nod',[30],[],'fixed');
  await test('lookUp',[-35],[-10],'fixed');
  for(const sign of [-1,1]){
    const side=sign<0?'L':'R';
    for(const angle of [30,45,60,75,85]){
      await test(side+'n'+angle,[],[0,sign*angle],angle>=75?'target':'neck');
      await test(side+'h'+angle,[0,sign*angle],[],'head');
      if(angle>=75)await test(side+'lift'+angle,[],[-10,sign*angle],'extension');
    }
    await test(side+'share',[0,sign*40],[0,sign*35],'combined');
    await test(side+'mix',[-20,sign*45],[0,sign*30],'combined');
    await test(side+'cross',[0,sign*65],[0,-sign*65],'combined');
  }
  pose([],[-10,75]);
  const active=snapshot();
  pose([0,-75],[0,-20]);
  pose([],[-10,75]);
  const replayMm=drift(active);
  s.tissue.setEnabled(false);read();
  s.tissue.setEnabled(true);read();
  const toggleMm=drift(active);
  pose();
  return {rows,heightMm,seamVertices:seam.length,replayMm,toggleMm,resetMm:drift(neutral)};
}

const server=await serve('site',0),errors=[],result={};
let b;
try{
  b=await browser();
  for(const mode of ['before','after']){
    const page=await b.newPage({viewport:{width:700,height:600}});
    page.on('pageerror',e=>errors.push(e.message));
    const query='?body=next3&clean=1&inspect=1&anim=base-tpose&ssol=0'+(mode==='before'?'&yawSolver=original':'');
    await page.goto('http://127.0.0.1:'+server.address().port+'/'+query);
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    await page.evaluate(install,{...skinTarget('next3'),probe:true});
    result[mode]=await page.evaluate(scan);
    await page.close();
  }
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
  assert.deepEqual(errors,[]);
  const {before,after}=result;
  for(const [name,row] of Object.entries(after.rows)){
    const old=before.rows[name];
    assert.ok(row.angleErrorDeg<.0001,name+' changed input rotations');
    assert.equal(row.skeleton,old.skeleton,name+' moved the public rig');
    assert.ok(row.seamMm<.001,name+' collar gap '+row.seamMm+' mm');
    assert.ok(row.areaMm2>0 && Number.isFinite(row.areaMm2),name+' invalid section');
    if(row.kind==='fixed')assert.equal(row.skin,old.skin,name+' changed skin without yaw');
    assert.ok(row.pairs<=old.pairs,name+' new intersections '+JSON.stringify(row.groups));
    if(row.kind==='target'){
      const pct=v=>(100*v.lostFraction).toFixed(1)+'%';
      console.log(name,'pairs',old.pairs,'->',row.pairs,'section loss',pct(old),'->',pct(row));
      assert.equal(row.pairs,0,name+' neck intersections');
      // Recover at least a quarter of the measured loss, relative to rest.
      assert.ok(Math.abs(row.lostFraction)<Math.abs(old.lostFraction)*.75,name+' insufficient section recovery');
    }
  }
  for(const k of ['resetMm','replayMm','toggleMm'])assert.ok(after[k]<.001,k+' '+after[k]);
  console.log(Object.keys(after.rows).length,'poses,',after.seamVertices,'collar vertices, replay and reset OK');
}finally{
  await b?.close();
  server.close();
}
