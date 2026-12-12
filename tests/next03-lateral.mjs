// node tests/next03-lateral.mjs [report.json]
// Sample the actual outline of the hip crease, not just a ray at 100 mm.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {browser,open,serve} from './harness.mjs';
import {install,skinTarget} from './next02-library.mjs';

function scan(){
  const s=window.__poseStudio,T=s.mob.THREE,{read,measure,faces}=window.hipScan;
  const rad=Math.PI/180,v=()=>new T.Vector3(),quat=()=>new T.Quaternion(),rows=[];
  // Orthographic view normal to the plane of elevation. Rasterize each
  // triangle's three projected edges at 1 mm pitch. The upper envelope
  // catches a dent even if its deepest point lies away from the midplane.
  function outline(patch,pivot,horizontal,axis){
    const height=new Float64Array(161).fill(-Infinity),offset=pivot.dot(horizontal);
    function edge(a,b){
      let x=a.dot(horizontal)-offset,y=b.dot(horizontal)-offset;
      if(x>y){[x,y]=[y,x];[a,b]=[b,a];}
      if(x===y)return;
      for(let i=Math.max(0,Math.ceil(x));i<=Math.min(160,y);i++){
        height[i]=Math.max(height[i],a.y-pivot.y+(b.y-a.y)*(i-x)/(y-x));
      }
    }
    for(const {a,b,c} of patch){edge(a,b);edge(b,c);edge(c,a);}
    // Transform back to distances along and above the shaft so a rising
    // leg does not score worse simply because the whole bone slopes up.
    const cos=axis.dot(horizontal),sin=axis.y,curve=[];
    for(let x=0;x<height.length;x++){
      const y=height[x],t=x*cos+y*sin,d=y*cos-x*sin;
      // A vertical sample can hit the waist instead of the thigh.
      if(t>=35&&t<=120&&d>0&&d<150)curve.push({t,d});
    }
    let dipMm=0,slope=0,minMm=Infinity,minAtMm,shaftMm=-Infinity;
    for(const p of curve){
      if(p.d<minMm){minMm=p.d;minAtMm=p.t;}
      dipMm=Math.max(dipMm,p.d-minMm);
      if(p.t>=100)shaftMm=Math.max(shaftMm,p.d);
      // Use a ~10 mm chord instead of a single tessellation edge.
      for(const q of curve){
        if(q===p)break;
        const dt=p.t-q.t;
        if(dt>=9.5&&dt<=12)slope=Math.max(slope,(p.d-q.d)/dt);
      }
    }
    return {dipMm,slope,minMm,minAtMm,shaftMm,samples:curve.length};
  }
  const cases=[80,85,90,95,100,105,110].map(el=>[el,90,0]);
  for(const el of [90,100,110])cases.push([el,90,60],[el,90,-60]);
  for(const az of [30,45,60,75,80,105,120,135])cases.push([100,az,0]);
  cases.push([100,90,90],[100,90,-90],[105,105,45],[95,75,-45]);
  for(const side of ['right','left']){
    const sign=side==='right'?-1:1,hip=s.bones[side+'Thigh'],rest=s.bones[side+'Shin'].position.clone().normalize();
    const patch=faces.filter(f=>f.part===1&&f.center.y>600&&f.center.y<1200&&sign*f.center.x>-10);
    for(const [elevation,azimuth,roll] of cases){
      const h=v().set(sign*Math.sin(azimuth*rad),0,Math.cos(azimuth*rad));
      const axis=h.clone().multiplyScalar(Math.sin(elevation*rad)).setY(-Math.cos(elevation*rad));
      const q=quat().setFromUnitVectors(rest,axis).multiply(quat().setFromAxisAngle(rest,-sign*roll*rad));
      s.PS.importObj({v:1,q:{[hip.name]:q.toArray()},p:[0,0,0]},false);
      read();
      const pivot=hip.getWorldPosition(v()).multiplyScalar(1000);
      rows.push({side,elevation,azimuth,roll,errorDeg:q.angleTo(hip.quaternion)/rad,
        ...outline(patch,pivot,h,axis),pairs:measure().pairs});
    }
  }
  // Trace the shared bridge through the sign change between left and
  // right hip helpers. Keep the actual authoring input and skin toggle.
  const apply=q=>{s.PS.importObj({v:1,q,p:[0,0,0]},false);read();};
  apply({});
  const bridge=window.hipScan.pts.filter(p=>Math.abs(p.x)<25&&p.y>790&&p.y<915);
  const rest=bridge.map(p=>p.clone()),previous=rest.map(p=>p.clone());
  const distance=ref=>bridge.reduce((m,p,i)=>Math.max(m,p.distanceTo(ref[i])),0);
  let maxStepMm=0;
  for(let el=96;el<=114;el++){
    const q={};
    for(const side of ['right','left']){
      const sign=side==='right'?-1:1;
      const axis=v().set(sign*Math.sin(el*rad),-Math.cos(el*rad),0);
      const initial=s.bones[side+'Shin'].position.clone().normalize();
      q[side+'Thigh']=quat().setFromUnitVectors(initial,axis).toArray();
    }
    apply(q);
    if(el>96)maxStepMm=Math.max(maxStepMm,distance(previous));
    bridge.forEach((p,i)=>previous[i].copy(p));
  }
  s.tissue.setEnabled(false);read();
  s.tissue.setEnabled(true);read();
  const toggleMm=distance(previous);
  apply({});
  return {rows,bridgeVertices:bridge.length,maxStepMm,toggleMm,resetMm:distance(rest)};
}

const server=await serve('site',0);
let b;
try{
  b=await browser();
  const url='http://127.0.0.1:'+server.address().port+'/?body=next3&inspect=1&clean=1&anim=base-tpose&ssol=0';
  const {p,errs}=await open(b,url,{width:640,height:540});
  await p.evaluate(install,{...skinTarget('next3'),probe:true});
  const result=await p.evaluate(scan),{rows}=result;
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
  assert.deepEqual(errs,[]);
  assert.equal(rows.length,50);
  console.log('Bilateral step/toggle/reset (mm)',result.maxStepMm,result.toggleMm,result.resetMm);
  assert.ok(result.bridgeVertices>0&&result.maxStepMm<5,'pelvic bridge jump');
  assert.ok(result.toggleMm<.001&&result.resetMm<.001,'pelvic bridge drift');
  for(const r of rows){
    const key=[r.side,r.elevation,r.azimuth,r.roll].join('/');
    if(!r.roll)console.log(key,'dip mm',r.dipMm.toFixed(2),'slope',r.slope.toFixed(2));
    assert.ok(r.errorDeg<.0001,key+' pose changed');
    assert.equal(r.pairs,0,key+' intersections');
    assert.ok(r.samples>=20&&r.shaftMm>=60&&r.shaftMm<=95,key+' missing or distorted shaft '+r.shaftMm);
    assert.ok(r.minMm>=60,key+' collapsed upper surface '+r.minMm);
    assert.ok(r.dipMm<=12,key+' dip '+r.dipMm);
    assert.ok(r.slope<=.45,key+' slope '+r.slope);
  }
  console.log(rows.length,'lateral poses, crease outlines and intersections OK');
}finally{
  await b?.close();
  server.close();
}
