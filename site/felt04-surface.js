// CPU equivalent of pose04 / poseShoe04 for Next 04 only. Positions are
// millimetres until the last step. Normals and decorative fibres don't bear weight.
import { correctShoulder04 } from './felt04-shoulder.js';
import { Quaternion, Vector3 } from './vendor/three.module.min.js';

const r = new Quaternion(), d = new Quaternion(), p = new Vector3(), tmp = new Vector3();
function blend(out, a, b, c, u, v, w) {
  out.set(a.x*u+b.x*v+c.x*w, a.y*u+b.y*v+c.y*w,
          a.z*u+b.z*v+c.z*w, a.w*u+b.w*v+c.w*w);
}
function move(out, q, t, s) {
  out.copy(p).applyQuaternion(q);
  out.x += s*(q.w*t.x - t.w*q.x + q.y*t.z - q.z*t.y);
  out.y += s*(q.w*t.y - t.w*q.y + q.z*t.x - q.x*t.z);
  out.z += s*(q.w*t.z - t.w*q.z + q.x*t.y - q.y*t.x);
  return out;
}

// Keep in step with follow04 and tuck04. V4 disables thighFill.
function seat(uniforms) {
  if (p.z < 0) {
    const side = p.x > 0;
    const k = Math.max(0, 1 - ((p.x-(side?80:-80))/83)**2 - ((p.y-858)/126)**2 - ((p.z+95)/91)**2);
    p.addScaledVector((side ? uniforms.seatLeft04 : uniforms.seatRight04).value, k*k);
  }
  const f = uniforms.flex04.value;
  const t = Math.min(1, Math.max(0, (p.x + 55)/110));
  p.y += 12.5*(f.y+(f.x-f.y)*t*t*(3-2*t))*Math.exp(-(((p.y-803)/65)**2+((p.z+26)/63)**2));
}

export function deformPoint04(out, rig, geo, i, uniforms) {
  const { position, joints04, blend04 } = geo.attributes;
  p.fromBufferAttribute(position, i);
  const a = joints04.getX(i), b = joints04.getY(i), c = joints04.getZ(i);
  const v = blend04.getX(i), w = blend04.getY(i), u = 1-v-w;
  const Q = rig.rotations, D = rig.duals;
  if (a === rig.byName.pelvis.index && p.y < 985) seat(uniforms);
  if (p.y>1270 && (a===rig.byName.chest.index || a===rig.byName.leftUpperArm.index || a===rig.byName.rightUpperArm.index)) correctShoulder04(p,rig,a);
  if (u === 1) return move(out,Q[a],D[a],2);
  if (v === 1) return move(out,Q[b],D[b],2);
  if (w === 1) return move(out,Q[c],D[c],2);
  blend(r,Q[a],Q[b],Q[c],u,v,w);
  blend(d,D[a],D[b],D[c],u,v,w);
  const s = 1 / Math.sqrt(Math.max(r.lengthSq(), 0.0001));
  r.set(r.x*s,r.y*s,r.z*s,r.w*s);
  move(out,r,d,2*s).multiplyScalar(0.81);
  if (u) out.addScaledVector(move(tmp,Q[a],D[a],2),0.19*u);
  if (v) out.addScaledVector(move(tmp,Q[b],D[b],2),0.19*v);
  if (w) out.addScaledVector(move(tmp,Q[c],D[c],2),0.19*w);
  return out;
}

export function surfaceSampler04(rig, forms, sneakers, uniforms, jointIds, hair) {
  const point = new Vector3();
  // Dominant joint IDs do not change with pose or garment fit. Cache them
  // once per surface and skip unrelated parts when fitting a support plane.
  const mappings = new WeakMap();
  function mapping(g) {
    if (mappings.has(g)) return mappings.get(g);
    const {position, joints04:j, blend04:weights} = g.attributes;
    const ids = new Int8Array(position.count);
    const rigid = g.userData.part==='hair' ? rig.byName.head.index : null;
    if (rigid!=null) ids.fill(jointIds[rigid]);
    else for (let i=0;i<ids.length;i++) {
      const v=weights.getX(i), w=weights.getY(i), u=1-v-w;
      ids[i]=jointIds[v>=u && v>=w ? j.getY(i) : w>=u ? j.getZ(i) : j.getX(i)];
    }
    const result = {ids,rigid,joints:[...new Set(ids)]};
    mappings.set(g,result);
    return result;
  }
  return function sampleSurface04(dragging = false, wanted = null) {
    const shoes = sneakers.group.visible;
    const meshes = forms.slice();
    if (shoes) meshes.push(...sneakers.meshes.map(m=>m.geometry));
    if (hair?.geometry && !wanted) meshes.push(hair.geometry);
    // Thin the support polygon input, but always include the true lowest vertex
    // of each joint. Limb inspection needs the full point cloud for its plane fit.
    const stride = 12;
    const lowest = new Map();
    const count = wanted ? 0 : meshes.reduce((n,g)=>n+Math.ceil(g.attributes.position.count/stride), jointIds.length);
    const pos = new Float32Array(count*3), jid = new Int8Array(count);
    const limb = wanted ? [] : null;
    let n = 0;
    function push(id, pt) {
      jid[n] = id;
      pos[3*n] = pt.x*0.001;
      pos[3*n+1] = pt.y*0.001;
      pos[3*n+2] = pt.z*0.001;
      n++;
    }
    for (const g of meshes) {
      const { ids,rigid,joints } = mapping(g);
      if (wanted && !joints.some(id=>wanted.includes(id))) continue;
      const { position } = g.attributes;
      const hideFoot = shoes && g.userData.part === 'leg';
      for (let i=0; i<position.count; i+=dragging ? stride*4 : 1) {
        const id=ids[i];
        if (wanted && !wanted.includes(id)) continue;
        if (hideFoot && position.getY(i)<76) continue;
        if (rigid!=null) {
          p.fromBufferAttribute(position,i);
          move(point,rig.rotations[rigid],rig.duals[rigid],2);
        } else deformPoint04(point,rig,g,i,uniforms);
        if (limb) { limb.push(point.x*.001,point.y*.001,point.z*.001); continue; }
        if (i%stride===0) push(id,point);
        const low = lowest.get(id);
        if (!low) lowest.set(id,point.clone());
        else if (point.y < low.y) low.copy(point);
      }
    }
    if (limb) return Float32Array.from(limb);
    for (const [id,pt] of lowest) push(id,pt);
    return {pos:pos.subarray(0,n*3),jid:jid.subarray(0,n),n};
  };
}
