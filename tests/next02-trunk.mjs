// node tests/next02-trunk.mjs [site] [report.json]
// POSE_BODY=next3 selects Next 03. POSE_TRUNK_EXTENDED=1 adds three hip abduction poses.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { browser, serve } from './harness.mjs';

const body = process.env.POSE_BODY || 'next2';
assert.ok(['next2','next3'].includes(body),'Expected POSE_BODY=next2 or next3');
const model = 'body-'+body+'.glb', version = body==='next3' ? 3 : 2;
const extended = process.env.POSE_TRUNK_EXTENDED==='1';

async function scan({model,version,extended}) {
  const s = window.__poseStudio, root = s.bones.pelvis.parent, { THREE } = s.mob;
  s.mob.renderer.setAnimationLoop(null);
  if (s.wardrobe?.catalog.body !== model || !s.wardrobe.inspecting || !s.tissue?.enabled || s.tissue.version !== version) {
    throw Error('Unmasked '+model+' with tissue v'+version+' required');
  }
  const skin = [];
  root.traverse(m => {
    if (m.isSkinnedMesh && !m.parent.isSkinnedMesh && !m.userData.__outline && !m.userData.wardrobe) skin.push(m);
  });
  const mesh = skin[1], g = mesh.geometry, ix = g.index.array;
  if (g.drawRange.count < ix.length || g.attributes.position.count < 40000) throw Error('Incomplete core skin');
  const vec = () => new THREE.Vector3();
  const read = (i, p) => mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).multiplyScalar(1000);
  const refresh = () => {
    window.__wristFix.update();
    window.__jointFix.update();
    root.updateMatrixWorld(true);
    mesh.skeleton.update();
  };
  async function pose(spec) {
    const d = await s.agent.applySpec({ base: 'base-tpose', ...spec });
    for (const [id, angles] of Object.entries(spec.pose || {})) {
      if (angles.some((a,i)=>Math.abs(d.joints[id][i]-a)>.01)) throw Error('Pose clamped: '+id);
    }
    refresh();
    return d.joints;
  }
  await pose({});
  const round = n => +n.toFixed(3), xyz = v => v.toArray().map(round);
  const rest = Array.from({length: g.attributes.position.count}, (_,i) => read(i, vec()));
  const pts = rest.map(v => v.clone()), used = new Set(), faces = [], tmp = vec();
  const area = (a,b,c) => vec().subVectors(b,a).cross(tmp.subVectors(c,a)).length() / 2;
  // Elbow pivots at |x|=443 mm, neck at y=1410 and knee at y=506.
  const inside = ({x,y}) => Math.abs(x) < 389 && y > 570 && (y < 1410 || Math.abs(x) > 95);
  const label = ({x,y}) => y < 856 ? 'thigh' : y < 960 ? 'hip' : y < 1120 ? 'abdomen' :
    y > 1190 && Math.abs(x) > 153 ? 'shoulder' : 'chest';
  for (let i=0; i<ix.length; i+=3) {
    const ids = [ix[i],ix[i+1],ix[i+2]];
    if (!ids.every(j => inside(rest[j]))) continue;
    ids.forEach(j => used.add(j));
    const center = ids.reduce((p,j) => p.add(rest[j]), vec()).divideScalar(3);
    faces.push({ id:i/3, ids, t:ids.map(j=>pts[j]), center, group:label(center), side:center.x>=0?'L':'R',
      area:area(...ids.map(j => rest[j])), normal:vec(), lo:vec(), hi:vec() });
  }
  // Fix the same patches in bind space. Close each cut contour with a fan
  // to its current centroid, then integrate oriented tetrahedra (mm³ to ml).
  // A contour cap approximates the internal section, not an organ boundary.
  function section(name, group) {
    const edges = new Map(), neighbors = new Map();
    for (const {ids} of group) for (let i=0;i<3;i++) {
      const a=ids[i], b=ids[(i+1)%3], key=Math.min(a,b)*pts.length+Math.max(a,b);
      if (!edges.delete(key)) edges.set(key,[a,b]);
    }
    for (const [a,b] of edges.values()) {
      if (!neighbors.has(a)) neighbors.set(a,[]);
      if (!neighbors.has(b)) neighbors.set(b,[]);
      neighbors.get(a).push(b);
      neighbors.get(b).push(a);
    }
    const contours = [];
    for (const first of neighbors.keys()) {
      const ids = new Set([first]);
      for (const i of ids) {
        for (const j of neighbors.get(i)) ids.add(j);
        neighbors.delete(i);
      }
      contours.push({ids, rim:[...edges.values()].filter(([a])=>ids.has(a))});
    }
    const spine = {chest:'torso', abdomen:'spineLower', waist:'spineLower', hip:'pelvis'}[name];
    return () => {
      // Split each closed trunk section on its moving sagittal plane.
      // The tetrahedron origin lies on that plane, so its cap contributes
      // zero and each triangle contributes in proportion to its clipped area.
      const m = s.bones[spine || 'pelvis'].matrixWorld;
      const axis = vec().setFromMatrixColumn(m,0).normalize(), origin = vec().setFromMatrixPosition(m).multiplyScalar(1000);
      const u = vec(), v = vec(), w = vec(), offset = origin.dot(axis);
      let sum = 0, left = 0;
      function add(a,b,c) {
        const ml = w.subVectors(a,origin).dot(tmp.crossVectors(u.subVectors(b,a),v.subVectors(c,a))) / 6000;
        sum += ml;
        if (!spine) return;
        const d = [a.dot(axis)-offset,b.dot(axis)-offset,c.dot(axis)-offset];
        const count = d.filter(x=>x>0).length;
        if (count===0) return;
        if (count===3) { left += ml; return; }
        const i = d.findIndex(x=>(x>0)===(count===1)), h = d[i];
        const fraction = h*h / ((h-d[(i+1)%3])*(h-d[(i+2)%3]));
        left += ml * (count===1 ? fraction : 1-fraction);
      }
      for (const f of group) add(...f.t);
      for (const {ids,rim} of contours) {
        const center = vec();
        for (const i of ids) center.add(pts[i]);
        center.divideScalar(ids.size);
        for (const [a,b] of rim) add(pts[b],pts[a],center);
      }
      return spine ? {['L'+name]:left, ['R'+name]:sum-left} : {[name]:sum};
    };
  }
  const patches = {};
  for (const f of faces) {
    const name = ['chest','hip','abdomen'].includes(f.group) ? f.group : f.side+f.group;
    (patches[name] ??= []).push(f);
  }
  // Independently measure the whole 960–1200 mm solver span using skin
  // triangles. This overlaps the abdomen and lower chest sections.
  patches.waist = faces.filter(f=>f.center.y >= 960 && f.center.y < 1200);
  const volumes = Object.entries(patches).map(([name, patch]) => section(name,patch));
  const measureVolume = () => Object.assign({}, ...volumes.map(get => get()));
  const restVolume = measureVolume();
  // As in next02-contact, require a strict cut on both triangles. Tangency
  // at the seam or along an existing edge must not count as a penetration.
  function distances(t, f) {
    const d = t.map(p => p.dot(f.normal) - f.offset);
    return Math.min(...d) < -1e-6 && Math.max(...d) > 1e-6 && d;
  }
  function segment(t,d) {
    const ends = [];
    for (let i=0;i<3;i++) {
      const j=(i+1)%3;
      if (!d[i]) ends.push(t[i]);
      else if (d[i]*d[j]<0) ends.push(t[i].clone().lerp(t[j],d[i]/(d[i]-d[j])));
    }
    return ends;
  }
  function crossing(a,b) {
    const da = distances(a.t,b);
    if (!da) return;
    const db = distances(b.t,a);
    if (!db) return;
    const line = vec().crossVectors(a.normal,b.normal).normalize();
    const cut = segment(a.t,da), x = cut.map(v=>line.dot(v)), y = segment(b.t,db).map(v=>line.dot(v));
    const lo = Math.max(Math.min(...x),Math.min(...y)), hi = Math.min(Math.max(...x),Math.max(...y));
    if (hi-lo > 1e-5) return { mm:hi-lo, world:cut[0].clone().addScaledVector(line,(lo+hi)/2-x[0]) };
  }
  function measure() {
    const bins = new Map(), hits = {}, byGroup = {}, extremes = {};
    for (const f of faces) {
      const [a,b,c] = f.t;
      f.normal.subVectors(b,a).cross(tmp.subVectors(c,a));
      const ratio = f.normal.length() / (2*f.area);
      if (!Number.isFinite(ratio)) throw Error('Invalid triangle ' + f.id);
      (byGroup[f.side+f.group] ??= []).push(ratio);
      if (ratio > 3 || ratio < .2) {
        const key = f.side+f.group+(ratio>3?' stretch':' compression'), prev = extremes[key];
        if (!prev || Math.abs(Math.log(ratio)) > Math.abs(Math.log(prev.ratio))) {
          extremes[key] = { ratio, face:f.id, ids:f.ids, rest:xyz(f.center),
            world:xyz(vec().add(a).add(b).add(c).divideScalar(3)), restAreaMm2:round(f.area) };
        }
      }
      f.offset = f.normal.normalize().dot(a);
      const lo = f.lo.copy(a).min(b).min(c), hi = f.hi.copy(a).max(b).max(c), seen = new Set();
      for (let x=Math.floor(lo.x/12);x<=Math.floor(hi.x/12);x++)
        for (let y=Math.floor(lo.y/12);y<=Math.floor(hi.y/12);y++)
          for (let z=Math.floor(lo.z/12);z<=Math.floor(hi.z/12);z++) {
            const key = (x*2048+y)*2048+z;
            let bin = bins.get(key);
            if (!bin) bins.set(key,bin=[]);
            for (const other of bin) {
              if (seen.has(other) || other.hi.x < lo.x || other.lo.x > hi.x || other.hi.y < lo.y ||
                  other.lo.y > hi.y || other.hi.z < lo.z || other.lo.z > hi.z) continue;
              seen.add(other);
              if (f.ids.some(j=>other.ids.includes(j))) continue;
              const hit = crossing(f,other);
              if (!hit) continue;
              const [first,second] = [f,other].sort((a,b)=>a.center.y-b.center.y);
              const name = first.side+first.group+'/'+second.side+second.group;
              const h = hits[name] ??= { pairs:0, lengthMm:0, max:0, low:vec().setScalar(Infinity), high:vec().setScalar(-Infinity) };
              h.pairs++; h.lengthMm+=hit.mm;
              h.low.min(hit.world); h.high.max(hit.world);
              if (hit.mm > h.max) {
                h.max=hit.mm; h.world=xyz(hit.world);
                h.samples=[first,second].map(v=>({ face:v.id, ids:v.ids, rest:xyz(v.center) }));
              }
            }
            bin.push(f);
          }
    }
    for (const h of Object.values(hits)) {
      h.low=xyz(h.low); h.high=xyz(h.high); h.max=round(h.max); h.lengthMm=round(h.lengthMm);
    }
    const areaRatio = {};
    for (const [k,values] of Object.entries(byGroup)) {
      values.sort((a,b)=>a-b);
      areaRatio[k] = [0,.01,.5,.99,1].map(t=>round(values[Math.floor((values.length-1)*t)]));
    }
    const volumeMl = {}, volumePct = {};
    for (const [name,ml] of Object.entries(measureVolume())) {
      volumeMl[name] = round(ml);
      volumePct[name] = round(100*(ml/restVolume[name]-1));
    }
    return { hits, areaRatio, volumeMl, volumePct, extremes };
  }
  const cases = {
    rest: {}, stand:{ base:'bboy-stand' }, sit:{ base:'base-sit' },
    oneArm:{pose:{leftUpperArm:[0,-8,66],rightUpperArm:[0,8,66]}},
    raise:{pose:{leftUpperArm:[0,-8,66],rightUpperArm:[0,8,-66]}},
    split:{pose:{leftThigh:[-106,0,7],leftShin:[120,0,0],rightThigh:[10,0,-20]}},
    tuck:{pose:{leftThigh:[-124,0,12],rightThigh:[-124,0,-12],leftShin:[142,0,0],rightShin:[142,0,0],
      torso:[12,0,0],spineLower:[8,0,0],spineUpper:[12,0,0]}},
    hug:{pose:{leftScapula:[0,-23,0],rightScapula:[0,23,0],leftUpperArm:[0,-113,-11],rightUpperArm:[0,113,11],
      leftForearm:[0,-32,0],rightForearm:[0,32,0],spineLower:[5,0,0],spineUpper:[9,0,0],torso:[10,0,0]}},
  };
  if (extended) Object.assign(cases,{
    abduct65:{pose:{leftThigh:[0,0,65],rightThigh:[0,0,-65]}},
    abductLeft65:{pose:{leftThigh:[0,0,65]}},
    abductRight65:{pose:{rightThigh:[0,0,-65]}},
  });
  const results = {};
  for (const [name,spec] of Object.entries(cases)) {
    const joints = await pose(spec);
    for (const i of used) read(i,pts[i]);
    const result = measure();
    refresh();
    let driftMm = 0;
    for (const i of used) driftMm = Math.max(driftMm,read(i,tmp).distanceTo(pts[i]));
    const trunk = s.tissue.report.trunk;
    results[name]={...result, driftMm, joints, trunk, hips:s.tissue.report.hips};
    console.log('SCAN '+name+' '+JSON.stringify(name==='rest'?result.volumeMl:result.volumePct)+' '+JSON.stringify(result.hits));
    if (trunk?.strainBefore > .00001) console.log('SCAN '+name+' waist solver '+JSON.stringify(trunk));
  }
  await pose({});
  let resetMm = 0;
  for (const i of used) resetMm = Math.max(resetMm,read(i,tmp).distanceTo(rest[i]));
  return { triangles:faces.length, vertices:used.size, resetMm, results };
}
const server = await serve(process.argv[2] || 'site',0);
let b;
try {
  b = await browser();
  const page = await b.newPage({ viewport:{width:640,height:480} }), errors = [];
  const bodyResponse = page.waitForResponse(r=>r.url().endsWith('/model/wardrobe/'+model),{timeout:120000});
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', m=>{ if (m.text().startsWith('SCAN ')) console.log(m.text()); });
  await page.goto('http://127.0.0.1:'+server.address().port+'/?body='+body+'&inspect=1&clean=1&anim=base-tpose&ssol=0');
  await page.waitForFunction(()=>window.__poseStudio?.ready, null, {timeout:120000});
  const sha256 = createHash('sha256').update(await (await bodyResponse).body()).digest('hex');
  console.log('Next 0'+version+' GLB',sha256);
  const result = await page.evaluate(scan,{model,version,extended});
  result.body = body;
  result.sha256 = sha256;
  if (process.argv[3]) writeFileSync(process.argv[3],JSON.stringify(result,null,2)+'\n');
  assert.deepEqual(errors,[]);
  console.log(result.triangles, 'faces',result.vertices,'vertices, max reset',result.resetMm,'mm');
  assert.ok(result.triangles > 30000 && result.vertices > 15000, 'Insufficient trunk sample');
  assert.ok(result.resetMm < .001);
  for (const [name,r] of Object.entries(result.results)) {
    assert.ok(r.driftMm < .001,name+' drift');
    assert.equal(r.trunk.cells,240);
    if (r.trunk.strainBefore>.005) {
      assert.ok(r.trunk.strainAfter < r.trunk.strainBefore,name+' increased waist cell strain');
      assert.ok(Math.abs(r.trunk.afterMl/r.trunk.restMl-1)<.005,name+' waist pressure drift');
    }
    if (r.hips.strained) assert.ok(r.hips.after < r.hips.before,name+' increased pelvis stretch');
    for (const region of ['chest','abdomen','hip','thigh','shoulder','waist']) for (const side of ['L','R']) {
      const label=side+region;
      assert.ok(r.volumeMl[label] > 0 && Number.isFinite(r.volumePct[label]),name+' invalid volume '+label);
      if (region==='waist') assert.ok(Math.abs(r.volumePct[label])<1,name+' waist volume change '+label);
      if (region!=='waist') assert.ok(r.areaRatio[label][0]>0,name+' degenerate face '+label);
    }
    assert.equal(Object.keys(r.hits).length,0,name+' skin crossings');
  }
} finally {
  await b?.close();
  server.close();
}
