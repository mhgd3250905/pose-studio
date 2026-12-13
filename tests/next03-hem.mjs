// node tests/next03-hem.mjs — Next 03 shirt/trouser silhouettes in mm.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRig } from '../tools/bake-tissue.mjs';

let dragging = false;
globalThis.fetch = async url => new Response(readFileSync(new URL(url)));
const { bones, skinned, wardrobe, fix, tissue } = await makeRig({
  outfit: true, interactive: () => dragging
});
globalThis.location = new URL('http://localhost/?clean=1');
globalThis.window = new EventTarget();

// Orthographic front view of a side lift, side view of a forward lift.
// Sample every 0.1 mm from the hip outwards. Include the turned hems and
// waistband. The exposed tip can fall between the original mesh vertices.
const scale = 10;

// Interpolate the trouser surface at the exact X,Z of a hem vertex.
// Otherwise a triangle behind the shirt can mask an opening in projection.
function heightAt(p, points, ix) {
  let height = -Infinity;
  for (let i=0; i<ix.length; i+=3) {
    const a = points[ix[i]], b = points[ix[i+1]], c = points[ix[i+2]];
    const bx=b.x-a.x, bz=b.z-a.z, cx=c.x-a.x, cz=c.z-a.z;
    const det=bx*cz-bz*cx, x=p.x-a.x, z=p.z-a.z;
    if (!det) continue;
    const u=(x*cz-z*cx)/det, v=(z*bx-x*bz)/det;
    if (u>=0 && v>=0 && u+v<=1) height = Math.max(height,a.y+u*(b.y-a.y)+v*(c.y-a.y));
  }
  return height;
}

function profile(slot, id, hip, lateral, sign, seam) {
  const shirt = slot === 'top';
  const edge = new Float64Array(180*scale+1).fill(shirt ? Infinity : -Infinity);
  const meshes = skinned.filter(m => m.userData.wardrobe?.slot === slot && m.visible);
  assert.ok(meshes.length);
  for (const mesh of meshes) {
    assert.equal(mesh.userData.wardrobe.id, id);
    const g = mesh.geometry, ix = g.index.array, p = hip.clone();
    const t = new Float64Array(g.attributes.position.count), y = new Float64Array(t.length);
    const points = lateral && !shirt ? [] : null;
    for (let i=0; i<t.length; i++) {
      mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).sub(hip).multiplyScalar(1000);
      t[i] = (lateral ? sign*p.x : p.z)*scale;
      y[i] = p.y;
      if (points) points.push(p.clone());
      if (lateral && shirt && sign*p.x>40 && Math.abs(p.z)<27) {
        // Lowest point of the turned edge in three adjacent 18 mm strips.
        const strip = Math.floor((p.z+27)/18);
        if (!seam[strip] || p.y<seam[strip].y) seam[strip] = p.clone();
      }
    }
    if (points) for (const station of seam) {
      const h = heightAt(station,points,ix);
      station.overlap = Math.max(station.overlap ?? -Infinity,h-station.y);
    }
    for (let i=0; i<ix.length; i+=3) for (let j=0; j<3; j++) {
      let a = ix[i+j], b = ix[i+(j+1)%3];
      if (t[a]>t[b]) [a,b] = [b,a];
      if (t[a]===t[b] || t[b]<0 || t[a]>=edge.length) continue;
      const start = Math.max(0,Math.ceil(t[a])), end = Math.min(edge.length-1,Math.floor(t[b]));
      for (let k=start; k<=end; k++) {
        const h = y[a]+(y[b]-y[a])*(k-t[a])/(t[b]-t[a]);
        edge[k] = shirt ? Math.min(edge[k],h) : Math.max(edge[k],h);
      }
    }
  }
  return edge;
}

const failures = [];
function check(top, bottom, side, lateral, stage) {
  assert.equal(tissue.preview, stage==='drag');
  const hip = bones[side+'Thigh'].getWorldPosition(bones.pelvis.position.clone());
  const sign = side==='left' ? 1 : -1;
  const label = [top,bottom,side,lateral?'side':'front',stage].join(' ');
  const seam = [];
  const hem = profile('top',top,hip,lateral,sign,seam);
  if (lateral) assert.equal(seam.filter(Boolean).length,3,label+' missing hem stations');
  const leg = profile('bottom',bottom,hip,lateral,sign,seam);
  // Above 180 mm the outstretched sleeve can appear in the same column.
  const tip = hem.findLastIndex(h => h<180);
  const end = tip+45*scale;
  assert.ok(tip>=(lateral?35:85)*scale && end<leg.length,label+' missing hem');
  let clearance = -Infinity, open = 0, dip = 0;
  for (let i=0; i<=tip; i++) {
    const gap = hem[i]-leg[i];
    clearance = Math.max(clearance,gap);
    if (gap>0) open++;
  }
  // A narrow lip alone could hide the slit but leave a V immediately
  // outside it. Check the rise from the shirt corner onto the thigh.
  for (let i=tip; i<=end; i++) {
    const chord = hem[tip]+(leg[end]-hem[tip])*(i-tip)/(end-tip);
    dip = Math.max(dip,chord-leg[i]);
  }
  const values = { tip:tip/scale, width:open/scale, gap:+Math.max(0,clearance).toFixed(3),
    overlap:+Math.max(0,-clearance).toFixed(3), dip:+dip.toFixed(3) };
  const contact = seam.map(p=>p.overlap);
  console.log(label, JSON.stringify({...values,contact:contact.map(v=>+v.toFixed(3))}));
  if (!(clearance<=0 && dip<2 && contact.every(d=>d>0 && d<20))) failures.push(label);
}

const tops = ['fitted-tee','fitted-tank','fitted-long'];
for (const bottom of ['loose-pants','loose-shorts']) {
  await wardrobe.setGarment('bottom',bottom);
  for (const side of ['left','right']) for (const lateral of [true,false]) {
    const bone = bones[side+'Thigh'], axis = lateral ? 'z' : 'x';
    const direction = lateral && side==='left' ? 1 : -1;
    for (const [i,top] of tops.entries()) {
      await wardrobe.setGarment('top',top);
      fix.update();
      dragging = true;
      for (const degrees of [45,90]) {
        bone.rotation[axis] = direction*degrees*Math.PI/180;
        fix.update();
      }
      check(top,bottom,side,lateral,'drag');
      dragging = false;
      fix.update();
      check(top,bottom,side,lateral,'release');
      const next = tops[(i+1)%tops.length];
      await wardrobe.setGarment('top',next);
      fix.update();
      check(next,bottom,side,lateral,'swap');
      bone.quaternion.identity();
      fix.update();
    }
  }
}
assert.deepEqual(failures,[],'Exposed hem or notch at 90 degrees');

// Swapping only the trousers at a held pose must also invalidate the
// shirt. Removing them releases the contact without leaving any offsets.
const shirt = () => skinned.find(m=>m.userData.wardrobe?.slot==='top').geometry.attributes.position.array;
bones.leftThigh.rotation.z = Math.PI/2;
fix.update();
const paired = shirt().slice();
await wardrobe.setGarment('bottom','none');
fix.update();
assert.ok(shirt().some((x,i)=>Math.abs(x-paired[i])>.001),'Stale contact after removing trousers');
await wardrobe.setGarment('bottom','loose-pants');
fix.update();
assert.deepEqual(shirt(),paired,'Same hem on both trouser lengths');
