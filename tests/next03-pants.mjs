// node tests/next03-pants.mjs — posed trouser sections, in millimetres.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRig } from '../tools/bake-tissue.mjs';

const sweep = process.argv.includes('--sweep');
let dragging = false, frame = null;
globalThis.fetch = async url => new Response(readFileSync(new URL(url)));
const { bones, skinned, wardrobe, fix, tissue, frames, pose } = await makeRig({
  outfit: true, interactive: () => dragging, playback: sweep ? () => frame : null
});
if (sweep) assert.equal(await tissue.playbackReady,true);
globalThis.location = new URL('http://localhost/?clean=1');
globalThis.window = new EventTarget();

function measure(mesh, thigh, sign, lateral) {
  const cut = mesh.geometry.attributes._tailoring;
  const hip = thigh.getWorldPosition(thigh.position.clone());
  const points = [];
  for (let i=0; i<cut.count; i++) {
    // Omit the waistband: in side view it overlaps the moving leg.
    if (cut.getY(i)<.66 || cut.getY(i)>.94) continue;
    const p = mesh.getVertexPosition(i,hip.clone()).applyMatrix4(mesh.matrixWorld).sub(hip).multiplyScalar(1000);
    points[i] = { t:lateral ? sign*p.x : p.z, y:p.y, seam:cut.getX(i)*1000-21, outside:sign*p.x };
  }
  const index = mesh.geometry.index.array;
  const stations = Array.from({length:21},(_,i)=>90+i*5);
  const top = stations.map(()=>-Infinity), tape = [];
  for (let f=0; f<index.length; f+=3) for (let j=0; j<3; j++) {
    const a = points[index[f+j]], b = points[index[f+(j+1)%3]];
    if (!a || !b) continue;
    // Interpolate actual mesh edges, including the piping marked in wardrobe-finish.js.
    for (const [k,t] of stations.entries()) {
      if (a.t<=t && b.t>t) top[k] = Math.max(top[k],a.y+(b.y-a.y)*(t-a.t)/(b.t-a.t));
    }
    if (!lateral && a.seam<=0 && b.seam>0 && a.outside>40 && b.outside>40) {
      const u = -a.seam/(b.seam-a.seam), t = a.t+(b.t-a.t)*u;
      if (t>=50 && t<=185) tape.push(a.y+(b.y-a.y)*u);
    }
  }
  assert.ok(top.every(Number.isFinite));
  assert.ok(lateral || tape.length>12);
  const dip = Math.max(...top.map((y,i)=>top[0]+(top.at(-1)-top[0])*i/(top.length-1)-y));
  const tapeRange = lateral ? 0 : Math.max(...tape)-Math.min(...tape);
  const step = Math.max(...top.slice(1).map((y,i)=>Math.abs(y-top[i])));
  return { top, dip, tapeRange, step };
}

// Swing in a vertical plane, then roll around the actual femur. Azimuth
// 0 is forward, 90 is out to the side and 180 is behind the pelvis.
function leg(sign, lift=0, azimuth=0, roll=0) {
  const side = sign>0 ? 'left' : 'right', q = bones[side+'Thigh'].quaternion;
  const axis = bones[side+'Shin'].position.clone().normalize(), rad = Math.PI/180;
  const plane = axis.clone().set(-Math.cos(azimuth*rad),0,sign*Math.sin(azimuth*rad));
  q.setFromAxisAngle(plane,lift*rad).multiply(q.clone().setFromAxisAngle(axis,roll*rad));
}

function dance(mesh) {
  // Follow the same material points and faces on both upper leg panels.
  const { geometry:g } = mesh, cut = g.attributes._tailoring, ix = g.index.array;
  const ids = [], faces = [], v = () => bones.pelvis.position.clone();
  for (let id=0; id<cut.count; id++) {
    if (cut.getY(id)>.725 && cut.getY(id)<.98 && cut.getZ(id)>.02) ids.push(id);
  }
  const patch = new Set(ids);
  for (let i=0; i<ix.length; i+=3) {
    const a=ix[i], b=ix[i+1], c=ix[i+2];
    if (patch.has(a) && patch.has(b) && patch.has(c)) faces.push([a,b,c]);
  }
  assert.ok(faces.length>2000);
  function sample() {
    const p = [];
    for (const id of ids) p[id] = mesh.getVertexPosition(id,v()).applyMatrix4(mesh.matrixWorld).multiplyScalar(1000);
    const area = faces.map(([a,b,c])=>v().subVectors(p[b],p[a]).cross(v().subVectors(p[c],p[a])));
    return {p,area};
  }
  const rest = sample(), d = v(), dd = v();
  const trials = {
    diagonal: t=>leg(1,75+t,40,30),
    extension: t=>leg(-1,38+t,140,-35),
    turn: t=>leg(1,90,90+t,-45),
    twist: t=>{leg(1,72,15,53+t); leg(-1,28,165,-20);},
    split: t=>{leg(1,93+t,80,20); leg(-1,87-t,80,-20);},
  };
  for (const [name,pose] of Object.entries(trials)) {
    const [a,b,c] = [-1,0,1].map(t=>{
      leg(1); leg(-1); pose(t);
      fix.update();
      return sample();
    });
    let step=0, second=0, minArea=1, maxArea=1, minDot=1;
    for (const id of ids) {
      d.subVectors(b.p[id],a.p[id]);
      dd.subVectors(c.p[id],b.p[id]);
      step = Math.max(step,d.length(),dd.length());
      second = Math.max(second,d.distanceTo(dd));
    }
    for (let i=0; i<faces.length; i++) {
      const n = b.area[i], ratio = n.length()/rest.area[i].length();
      minArea = Math.min(minArea,ratio);
      maxArea = Math.max(maxArea,ratio);
      minDot = Math.min(minDot,n.normalize().dot(a.area[i].normalize()),n.dot(c.area[i].normalize()));
    }
    console.log(name,{step,second,minArea,maxArea,minDot});
    assert.ok(step<10 && second<1,name+' discontinuity');
    assert.ok(minArea>.03 && maxArea<5 && minDot>0,name+' folded panel');
  }
  leg(1); leg(-1); fix.update();
  if (!sweep) return;

  // One degree per sample. Follow the same triangles between neighbours.
  // This is a continuity check, not a collision test or an anatomical limit.
  const paths = [
    ['front',155,i=>leg(1,i,0)],
    ['side',150,i=>leg(1,i,90)],
    ['sweep',195,i=>leg(1,86,i-40,25)],
    ['twist',120,i=>leg(1,90,28,i-60)],
    ['split',110,i=>{leg(1,i,85,18);leg(-1,i,85,-18);}],
    ['back',70,i=>leg(-1,i,180)],
    ['cross',110,i=>{leg(-1,i,-19,-25);leg(1,i*.33,150,10);}],
    ['oblique',140,i=>{leg(-1,i,27,-40);leg(1,i*.33,160,10);}],
  ];
  for (const [name,limit,move] of paths) {
    leg(1); leg(-1); fix.update();
    dragging = true;
    let prev, peak = 0, minDot = 1;
    for (let i=0; i<=limit; i++) {
      move(i); fix.update();
      const now = sample();
      if (prev) {
        for (const id of ids) peak = Math.max(peak, now.p[id].distanceTo(prev.p[id]));
        for (let f=0; f<faces.length; f++) {
          const a=prev.area[f], b=now.area[f];
          minDot=Math.min(minDot,a.dot(b)/(a.length()*b.length()));
        }
      }
      prev = now;
    }
    console.log(name,{samples:limit+1,peak,minDot});
    assert.ok(peak<10 && minDot>0,name+' preview discontinuity');
    dragging = false;
    fix.update();
  }
  leg(1); leg(-1); fix.update();
  const start = {p:bones.pelvis.position.toArray(), q:{}};
  for (const id in frames[0].q) start.q[id] = bones[id].quaternion.toArray();
  const finite = () => {
    const {area}=sample();
    for (const n of area) assert.ok(Number.isFinite(n.lengthSq()) && n.lengthSq()>0);
  };
  for (const lift of [30,60,75,90,105,120,135,150]) for (const az of [0,30,60,90,140,180]) {
    leg(1,lift,az); fix.update(); finite();
  }
  for (let i=0;i<frames.length;i++) {
    pose(frame=i);
    assert.equal(tissue.cachedFrame,i);
    finite();
  }
  frame = null;
  pose(start);
  console.log(mesh.userData.wardrobe.id,'48 settled poses and',frames.length,'flare frames OK');
}

for (const look of ['flow-warmup','flow-sprint']) {
  await wardrobe.applyLook(look);
  fix.update();
  const mesh = skinned.find(m=>m.userData.wardrobe?.slot==='bottom');
  const id = mesh.userData.wardrobe.id;
  assert.equal(id, look==='flow-warmup' ? 'loose-pants' : 'loose-shorts');
  const data = mesh.geometry.attributes.position.array, rest = data.slice();
  for (const sign of [1,-1]) for (const lateral of [false,true]) {
    const thigh = sign>0 ? bones.leftThigh : bones.rightThigh;
    const label = [id,thigh.name,lateral?'lateral':'forward'].join(' ');
    const angle = lateral ? 'z' : 'x', direction = lateral ? sign : -1;
    // Start at T pose and move twice without a full tissue solve in between.
    dragging = true;
    for (const degrees of [45,90]) {
      thigh.rotation[angle] = direction*degrees*Math.PI/180;
      fix.update();
    }
    assert.ok(tissue.preview);
    const quick = measure(mesh,thigh,sign,lateral);
    dragging = false;
    fix.update();
    const final = measure(mesh,thigh,sign,lateral);
    const change = Math.max(...final.top.map((y,i)=>Math.abs(y-quick.top[i])));
    console.log(label,{ dip:final.dip, tapeRange:final.tapeRange, step:final.step, previewDip:quick.dip, change });
    for (const {top,dip,tapeRange,step} of [quick,final]) {
      assert.ok(Math.min(...top)>78 && Math.max(...top)<110,label+' width');
      assert.ok(dip<5 && step<5,label+' notch');
      assert.ok(tapeRange<6,label+' piping');
    }
    assert.ok(change<8,label+' release');
    thigh.quaternion.identity();
    fix.update();
    assert.ok(rest.every((x,i)=>x===data[i]),label+' reset');
  }
  dance(mesh);
  assert.ok(rest.every((x,i)=>x===data[i]),id+' reset after dance');
}
