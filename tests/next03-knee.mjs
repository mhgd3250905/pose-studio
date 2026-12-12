// node tests/next03-knee.mjs [report.json]
// Compare only the knee solver, using the real posed Next 03 skin in Studio.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {browser,serve} from './harness.mjs';
import {install,skinTarget} from './next02-library.mjs';

async function scan(){
  const s=window.__poseStudio,T=s.mob.THREE,{read,measure,pts,faces}=window.hipScan;
  const rad=Math.PI/180,v=()=>new T.Vector3(),round=x=>Math.round(x*1e4)/1e4;
  const rot=(x,y=0)=>new T.Quaternion().setFromEuler(new T.Euler(x*rad,y*rad,0,'XYZ')).toArray();
  const snapshot=()=>pts.map(p=>p.clone());
  const drift=ref=>pts.reduce((d,p,i)=>Math.max(d,p.distanceTo(ref[i])),0);
  const neutral=snapshot(),distances=[2,5,10,20,30,40,50,60,70,90,110];
  function pose(side,angle,twist=0,hip=0){
    const q={[side+'Shin']:rot(angle,side==='left'?twist:-twist),[side+'Thigh']:rot(-hip)};
    s.PS.importObj({v:1,q,p:[0,0,0]},false);
    read();
    let error=0;
    for(const {id} of s.mob.JOINTS){
      const expected=new T.Quaternion().fromArray(q[id]||[0,0,0,1]);
      error=Math.max(error,expected.angleTo(s.bones[id].quaternion)/rad);
    }
    return error;
  }
  function bind(side){
    const sign=side==='left'?1:-1;
    const first=neutral.findIndex(p=>sign*p.x>0 && Math.abs(p.y-700)<.001);
    const rings=[];
    for(let y=690;y>=320;y-=5){
      const start=first+80*(700-y)/5;
      const row=pts.slice(start,start+80);
      if(first<0 || row.length!==80 || row.some(p=>p.x*sign<=0||Math.abs(p.y-y)>.001))
        throw Error('Unexpected '+side+' leg topology at '+y+' mm');
      rings.push({h:y-506,row});
    }
    // Relabel only in the test oracle. A hand or the opposite hip can meet
    // the trunk in flexion, unrelated to the fold on this leg.
    for(const f of faces)if(f.part===1 && f.center.x*sign>0 && f.center.y>=320 && f.center.y<=690)
      f.label=side+(f.center.z<0?'-posterior':'-anterior');
    return {side,sign,rings};
  }
  const legs=['left','right'].map(bind);

  // In a moving bisector frame, x<0 is medial on either leg, u is positive
  // toward the thigh and d is posterior depth. Follow the back of each ring.
  function profiles({side,sign,rings}){
    const axis=id=>v().set(0,1,0).transformDirection(s.bones[side+id].matrixWorld);
    const origin=s.bones[side+'Shin'].getWorldPosition(v()).multiplyScalar(1000);
    const a=axis('Thigh'),b=axis('Shin'),X=v().crossVectors(a,b).normalize();
    const Y=a.add(b).normalize(),Z=v().crossVectors(X,Y);
    if(X.lengthSq()<.5)return []; // no well-defined inside fold at zero flexion
    const local=rings.map(({h,row})=>({h,row:row.map(p=>{
      const r=v().subVectors(p,origin);
      return {x:sign*r.dot(X),u:r.dot(Y),d:-r.dot(Z)};
    })}));
    return [-28,-14,0,14,28].map(x=>{
      const line=[];
      for(const {h,row} of local){
        let back;
        for(let k=0;k<row.length;k++){
          const a=row[k],b=row[(k+1)%row.length];
          if((a.x<x)===(b.x<x))continue;
          const t=(x-a.x)/(b.x-a.x),d=a.d+t*(b.d-a.d);
          if(!back || d>back.d)back={h,d,u:a.u+t*(b.u-a.u)};
        }
        if(back)line.push(back);
      }
      let tip=-1;
      for(const [i,p] of line.entries())if(Math.abs(p.h)<=20 && (tip<0||p.d<line[tip].d))tip=i;
      if(tip<0)throw Error('No posterior profile at x='+x);
      const apex=line[tip],sections={};
      function sample(depth,step){
        for(let i=tip;line[i+step];i+=step){
          const a=line[i],b=line[i+step];
          if(a.d<=depth && b.d>depth)return a.u+(b.u-a.u)*(depth-a.d)/(b.d-a.d);
        }
      }
      // Walk both ways from the tip. A short fold can end before the last
      // station. Missing measurements are not zero-width gaps.
      for(const offset of distances){
        const thigh=sample(apex.d+offset,-1),calf=sample(apex.d+offset,1);
        if(thigh==null || calf==null)continue;
        sections[offset]={thigh:round(thigh),calf:round(calf),gap:round(thigh-calf),center:round((thigh+calf)/2)};
      }
      return {x,apex:{h:apex.h,d:round(apex.d),u:round(apex.u)},sections};
    });
  }
  const rows={};
  for(const leg of legs){
    const {side}=leg;
    const cases=[0,60,85,95,100,110,112,115,118,125,145,150,155].map(angle=>[angle]);
    for(const angle of [125,145])cases.push([angle,-20],[angle,20],[angle,0,90],[angle,0,115]);
    for(const [angle,twist=0,hip=0] of cases){
      const name=side+'-'+angle+'-twist'+twist+'-hip'+hip;
      const angleErrorDeg=pose(side,angle,twist,hip);
      const joints=s.mob.JOINTS.flatMap(({id})=>s.bones[id].matrixWorld.elements);
      const digest=await crypto.subtle.digest('SHA-256',new Float64Array(joints));
      const skeleton=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
      const {pairs:fullPairs,groups}=measure();
      const count=key=>Object.entries(groups).reduce((n,[pair,g])=>n+(pair.includes(key)?g.pairs:0),0);
      rows[name]={side,angle,twist,hip,skeleton,angleErrorDeg,fullPairs,groups,
        kneePairs:count(side+'-'),posteriorPairs:count(side+'-posterior'),
        profiles:angle?profiles(leg):[],report:s.tissue.report.knees[side]};
    }
  }
  // A deep bend plus strong axial rotation can bring the outside of
  // the shin up against the knee. Exercise both mirrored sides.
  const oblique={};
  for(const {side,sign} of legs){
    const shin=new T.Quaternion(.8069,-.2626*sign,.416*sign,.3271).normalize();
    const q={[side+'Shin']:shin.toArray()};
    s.PS.importObj({v:1,q,p:[0,0,0]},false);
    read();
    oblique[side]={pairs:measure().pairs,drift:shin.angleTo(s.bones[side+'Shin'].quaternion)};
  }
  pose('right',145,20,90);
  const active=snapshot();
  pose('left',125,-20);
  pose('right',145,20,90);
  const replayMm=drift(active);
  s.tissue.setEnabled(false);read();
  s.tissue.setEnabled(true);read();
  const toggleMm=drift(active);
  pose('right',0);
  return {rows,oblique,distances,replayMm,toggleMm,resetMm:drift(neutral)};
}

const target=skinTarget('next3'),model='/model/wardrobe/'+target.model;
const hash=data=>createHash('sha256').update(data).digest('hex');
const result={sha256:hash(readFileSync('site'+model))},errors=[];
const server=await serve('site',0);
let b;
try{
  b=await browser();
  for(const mode of ['before','after']){
    const page=await b.newPage({viewport:{width:700,height:600}});
    page.on('pageerror',e=>errors.push(e.message));
    const url='http://127.0.0.1:'+server.address().port;
    const query='?body=next3&clean=1&inspect=1&anim=base-tpose&ssol=0'+(mode==='before'?'&kneeSolver=original':'');
    const [response]=await Promise.all([page.waitForResponse(url+model,{timeout:120000}),page.goto(url+'/'+query)]);
    assert.equal(hash(await response.body()),result.sha256);
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    await page.evaluate(install,{...target,probe:true});
    result[mode]=await page.evaluate(scan);
    await page.close();
  }
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
  assert.deepEqual(errors,[]);
  const {before,after}=result;
  console.log('Posterior gap at 5/30/60 mm from fold tip (mm), old -> new');
  const lastGap={};
  for(const [name,row] of Object.entries(after.rows)){
    const old=before.rows[name];
    assert.ok(row.angleErrorDeg<.0001,name+' changed input rotations');
    assert.equal(row.skeleton,old.skeleton,name+' moved the public rig');
    for(const k of ['fullPairs','kneePairs','posteriorPairs'])assert.ok(row[k]<=old[k],name+' '+k+' '+JSON.stringify(row.groups));
    if(!row.angle)continue;
    const gaps=r=>[5,30,60].map(d=>r.profiles.find(p=>p.x===0).sections[d]?.gap);
    assert.ok(gaps(row).every(Number.isFinite),name+' missing central profile');
    if(row.twist||row.hip)continue;
    const central=row.profiles.find(p=>p.x===0).sections;
    if(row.angle===60)assert.deepEqual(row.profiles,old.profiles,name+' changed low flexion');
    if([85,95,100].includes(row.angle))
      assert.ok(central[30].gap<gaps(old)[1]*.75,name+' missing cushion closure');
    if(row.angle>=125)
      assert.ok(central[70].center-central[20].center>1,name+' flat contact');
    for(const d of [30,60]){
      const k=row.side+d,gap=central[d].gap;
      assert.ok(gap>.5&&gap<=(lastGap[k]??Infinity)+.1,name+' fold collapse or rebound at '+d);
      lastGap[k]=gap;
    }
    console.log(row.side,row.angle,gaps(old).join('/'),'->',gaps(row).join('/'));
  }
  for(const [side,row] of Object.entries(after.oblique)){
    assert.ok(row.drift<.00001,side+' compound rotation changed');
    assert.ok(row.pairs<=before.oblique[side].pairs,side+' extra intersection in compound rotation');
  }
  for(const k of ['resetMm','replayMm','toggleMm'])assert.ok(after[k]<.001,k+' '+after[k]);
  console.log(Object.keys(after.rows).length+Object.keys(after.oblique).length,'poses, no new knee intersections, replay and reset OK');
}finally{
  await b?.close();
  server.close();
}
