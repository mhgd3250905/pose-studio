// node tests/next03-oblique.mjs [report.json]
// Measure the posed Next 03 surface in the plane of the kick, independently of thigh roll.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {browser,serve} from './harness.mjs';
import {install,skinTarget} from './next02-library.mjs';

async function scan(chair){
  const s=window.__poseStudio,T=s.mob.THREE,{read,measure,pts,faces}=window.hipScan;
  const rad=Math.PI/180,v=()=>new T.Vector3(),quat=()=>new T.Quaternion();
  const ray=new T.Ray(),hit=v(),rows={};
  function pose(q){
    s.PS.importObj({v:1,q,p:[0,0,0]},false);
    read();
  }
  pose({});
  const neutral=pts.map(p=>p.clone());
  // Elevation from hanging straight down, azimuth from forward towards
  // the outside, then a separate rotation about the femur. All in degrees.
  const cases=[[90,0],[120,0],[90,90],[120,90],[122,60,85],[120,20],[120,30],[145,55],[150,55],[155,55]];
  for(const flex of [95,110,120,130])for(const az of [40,55,75])cases.push([flex,az]);
  for(const [flex,az] of [[95,55],[120,40],[120,55],[130,75]])
    cases.push([flex,az,-60],[flex,az,60]);

  for(const side of ['right','left']){
    const sign=side==='right'?-1:1,hip=s.bones[side+'Thigh'],shin=s.bones[side+'Shin'];
    const rest=shin.position.clone().normalize();
    // Filter in bind space so neither the opposite leg nor an arm can
    // supply the missing surface when the two sides of a fold meet.
    const patch=faces.filter(f=>f.part===1&&f.center.y>575&&f.center.y<1020&&sign*f.center.x>-10);
    function cast(normal,direction){
      ray.direction.copy(normal).multiplyScalar(direction);
      let nearest=Infinity;
      for(const f of patch){
        if(ray.intersectTriangle(f.a,f.b,f.c,false,hit))
          nearest=Math.min(nearest,hit.distanceTo(ray.origin));
      }
      return Number.isFinite(nearest)?nearest:null;
    }
    for(const [flex,az,roll=0] of cases){
      const key=[side,flex,az,roll].join('/'),a=az*rad,b=flex*rad;
      const axis=v().set(sign*Math.sin(a)*Math.sin(b),-Math.cos(b),Math.cos(a)*Math.sin(b));
      const turn=quat().setFromUnitVectors(rest,axis)
        .multiply(quat().setFromAxisAngle(rest,-sign*roll*rad));
      pose({[side+'Thigh']:turn.toArray()});
      const rig=s.mob.JOINTS.flatMap(({id})=>s.bones[id].matrixWorld.elements);
      const digest=await crypto.subtle.digest('SHA-256',new Float64Array(rig));
      const skeleton=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
      const up=v().set(0,1,0).projectOnPlane(axis).normalize();
      hip.getWorldPosition(ray.origin).multiplyScalar(1000).addScaledVector(axis,100);
      const upperMm=cast(up,1),lowerMm=cast(up,-1);
      const thicknessMm=upperMm==null||lowerMm==null?null:upperMm+lowerMm;
      const {pairs,groups}=measure();
      const hipPairs=Object.entries(groups).reduce((n,[k,g])=>n+(/髋|大腿/.test(k)?g.pairs:0),0);
      rows[key]={side,flex,az,roll,skeleton,angleErrorDeg:turn.angleTo(hip.quaternion)/rad,
        upperMm,lowerMm,thicknessMm,pairs,hipPairs,groups};
    }
  }
  // Both legs are raised in this saved Air Chair. Watch the opposite
  // side of the abdomen too, and verify that the deformations unwind.
  const {pose:air}=s.PS.parseCode(chair);
  pose(air.q);
  const airPairs=measure().pairs;
  const active=pts.map(p=>p.clone());
  pose({});
  pose(air.q);
  const replayMm=pts.reduce((d,p,i)=>Math.max(d,p.distanceTo(active[i])),0);
  s.tissue.setEnabled(false);read();
  s.tissue.setEnabled(true);read();
  const toggleMm=pts.reduce((d,p,i)=>Math.max(d,p.distanceTo(active[i])),0);
  pose({});
  const resetMm=pts.reduce((d,p,i)=>Math.max(d,p.distanceTo(neutral[i])),0);
  return {rows,airPairs,replayMm,toggleMm,resetMm};
}

const target=skinTarget('next3'),model='/model/wardrobe/'+target.model;
const hash=data=>createHash('sha256').update(data).digest('hex');
const result={sha256:hash(readFileSync('site'+model)),sectionMm:100},errors=[];
const server=await serve('site',0);
let b;
try{
  b=await browser();
  for(const mode of ['before','after']){
    const page=await b.newPage({viewport:{width:700,height:600}});
    page.on('pageerror',e=>errors.push(e.message));
    const url='http://127.0.0.1:'+server.address().port;
    const query='?body=next3&inspect=1&clean=1&anim=base-tpose&ssol=0'+(mode==='before'?'&hipSolver=sagittal':'');
    const [response]=await Promise.all([page.waitForResponse(url+model,{timeout:120000}),page.goto(url+'/'+query)]);
    assert.equal(hash(await response.body()),result.sha256);
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    await page.evaluate(install,{...target,probe:true});
    result[mode]=await page.evaluate(scan,readFileSync('tests/fixtures/kaige-airchair-a-01.txt','utf8').trim());
    await page.close();
  }
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
  assert.deepEqual(errors,[]);
  const {before,after}=result;
  for(const k of ['resetMm','replayMm','toggleMm'])assert.ok(after[k]<.001,k+' '+after[k]);
  assert.equal(after.airPairs,0,'Air Chair A intersections');
  console.log('Air Chair A, reset and replay OK');
  for(const [key,row] of Object.entries(after.rows)){
    const old=before.rows[key];
    assert.equal(row.skeleton,old.skeleton,key+' changed rig');
    assert.ok(row.angleErrorDeg<.0001,key+' changed input');
    assert.ok(row.hipPairs<=old.hipPairs,key+' added hip intersections '+JSON.stringify(row.groups));
    if(row.flex>=145)assert.equal(row.hipPairs,0,key+' deep contact');
    for(const k of ['upperMm','thicknessMm']){
      assert.ok(Number.isFinite(row[k])&&Number.isFinite(old[k]),key+' missing '+k);
      const delta=row[k]-old[k];
      if(!row.az)assert.ok(Math.abs(delta)<.05,key+' changed forward kick '+k);
      if(row.flex===120&&row.az===55){
        console.log(key,k,old[k].toFixed(2),'->',row[k].toFixed(2));
        assert.ok(delta>=15,key+' insufficient recovery '+k);
      }
    }
  }
  console.log(Object.keys(after.rows).length,'poses, no additional hip intersections, rig and reset OK');
}finally{
  await b?.close();
  server.close();
}
