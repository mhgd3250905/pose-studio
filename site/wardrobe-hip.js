// Next 03 Flow. Both trouser lengths and all three tops share the same
// cut at the hip. Work in the pelvis frame, in metres. The two garments
// may overlap inside the fold while their exposed surfaces take load.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { createSkinDifferential } from './tissue-skin.js';

// Uncompressed thigh section and side hem height above the hip pivot.
const thighRadius = .094, hemHeight = .065;

function ramp(x, from, to) {
  const t = Math.max(0, Math.min(1, (x-from)/(to-from)));
  return t*t*(3-2*t);
}

// Spread the load between material rows that meet in a fold, as on the
// upper arm. Accumulate and sample with the same trilinear weights. The
// cells are wider through the fold than along it so both banks share it.
function contactField() {
  const size = 22, layer = size*size, pitch = .025, thickness = .043;
  const sum = new Float32Array(layer*size), mass = new Float32Array(sum.length);
  function transfer(n, write) {
    const { start, u, v, f } = n;
    let value = 0;
    for (let i=0; i<8; i++) {
      const k = start + (i&1 ? 1 : 0) + (i&2 ? size : 0) + (i&4 ? layer : 0);
      const w = (i&1 ? u : 1-u) * (i&2 ? v : 1-v) * (i&4 ? f : 1-f);
      if (write) { sum[k] += n.lift*w; mass[k] += w; }
      else value += sum[k]*w;
    }
    return value;
  }
  return {
    clear() { sum.fill(0); mass.fill(0); },
    add(n, across, along, depth) {
      const u = across/pitch+size/2, v = along/pitch+size/2-1, f = depth/thickness+size/2;
      const i = Math.floor(u), j = Math.floor(v), k = Math.floor(f);
      n.start = -1;
      if (i<0 || j<0 || k<0 || i>=size-1 || j>=size-1 || k>=size-1) return;
      n.start = i+j*size+k*layer;
      n.u = u-i; n.v = v-j; n.f = f-k;
      transfer(n, true);
    },
    average() {
      for (let i=0; i<sum.length; i++) if (mass[i]) sum[i] /= mass[i];
    },
    sample(n) { return transfer(n, false); },
  };
}

export function createHipDrape(mesh, bones, base) {
  const { skeleton, geometry: { attributes: { position, _drape, dqsW } } } = mesh;
  const bind = new Matrix4().multiplyMatrices(
    skeleton.boneInverses[skeleton.bones.indexOf(bones.pelvis)], mesh.bindMatrix);
  const { prepareSkin, invertSkin } = createSkinDifferential(mesh);
  const p = new Vector3(), axis = new Vector3(), normal = new Vector3(), inward = new Vector3();
  const local = new Matrix4(), root = new Quaternion(), inverse = new Quaternion();
  const top = mesh.userData.wardrobe.slot === 'top';
  const field = top ? null : contactField();
  const legs = [bones.leftThigh, bones.rightThigh].map(bone => ({
    bone, last: new Quaternion(), panel: []
  }));
  // Cache only material coordinates, never the result of a previous pose.
  for (let id=0; id<position.count; id++) {
    if (!_drape.getY(id)) continue;
    p.fromBufferAttribute(position, id).applyMatrix4(bind);
    const leg = legs[+(p.x<0)], mid = Math.abs(p.x);
    p.sub(leg.bone.position);
    if (top) {
      // Leave the centre, sleeves and upper torso on their skin anchors.
      const free = ramp(p.y,.199,.100)*ramp(mid,.080,.128);
      if (free) leg.panel.push({id, rest:p.clone(), free, dq:0});
      continue;
    }
    const h = -p.y;
    leg.panel.push({
      id, x:p.x, z:p.z, dq:0, start:0, u:0, v:0, f:0, lift:0, support:0, swell:0,
      contact: ramp(mid,.012,.081)*ramp(h,-.108,.024)*ramp(h,.194,.150),
      free: ramp(h,.193,.151)*ramp(h,-.110,-.060)*ramp(mid,.034,.074),
      roll: ramp(h,0,.160), seat: ramp(h,.140,.017), shaft: ramp(h,.026,.130)
    });
  }

  function displace(n, share) {
    n.dq = dqsW.getX(n.id);
    if (!invertSkin(n,p,root)) return;
    const i = n.id*3;
    position.array[i] += p.x + share*(base[i]-position.array[i]);
    position.array[i+1] += p.y + share*(base[i+1]-position.array[i+1]);
    position.array[i+2] += p.z + share*(base[i+2]-position.array[i+2]);
  }

  function skinBase(id, out) {
    out.fromArray(base, id * 3);
    const sd = mesh.userData.__shapeDelta;
    if (sd) { out.x += sd[id * 3]; out.y += sd[id * 3 + 1]; out.z += sd[id * 3 + 2]; }
    return mesh.__applyBoneTransformRaw ? mesh.__applyBoneTransformRaw(id, out) : mesh.applyBoneTransform(id, out);
  }

  function drapeHem(panel, bone, x, z, reach, lateral) {
    for (const n of panel) {
      const across = n.rest.x*z-n.rest.z*x;
      const share = n.free*lateral*ramp(Math.abs(across),.143,.072);
      if (!share) continue;
      // The free edge can slide across the thigh. Measure contact at the
      // turned edge for the entire strip so adjacent rows stay in order.
      const depth = Math.max(0,thighRadius-hemHeight*reach+(n.rest.x*x+n.rest.z*z)*axis.y);
      const patch = ramp(Math.abs(across),.090,.010)*ramp(n.rest.dot(axis),-.015,.038);
      const squeeze = share*patch*.005*Math.tanh(depth/.030);
      skinBase(n.id, p).applyMatrix4(local).sub(bone.position);
      p.subVectors(n.rest,p).multiplyScalar(share);
      // Press towards the waist and let the cloth spread along the fold.
      p.x += (z*across*4-x)*squeeze;
      p.z -= (x*across*4+z)*squeeze;
      p.y += .22*squeeze;
      displace(n,share);
    }
  }

  function apply() {
    let prepared = false;
    for (const {bone,panel,last} of legs) {
      last.copy(bone.quaternion);
      axis.set(0,-1,0).applyQuaternion(last);
      const reach = Math.hypot(axis.x,axis.z);
      const load = ramp(Math.atan2(reach,-axis.y),.12,1.20)*ramp(reach,0,1);
      if (!load || reach<1e-5) continue;
      const x = axis.x/reach, z = axis.z/reach;
      // Use swing direction separately from elevation. Even above 90°
      // the outside of the thigh can still press against the waist.
      const lateral = ramp(x*Math.sign(bone.position.x),.055,.67)*ramp(reach,.10,.71);
      if (top && !lateral) continue;
      if (!prepared) {
        bones.pelvis.updateWorldMatrix(true,true);
        bones.pelvis.getWorldQuaternion(root);
        local.copy(bones.pelvis.matrixWorld).invert().multiply(mesh.matrixWorld);
        prepareSkin();
        prepared = true;
      }
      if (top) {
        drapeHem(panel,bone,x,z,reach,lateral);
        continue;
      }
      normal.set(-axis.y*x,reach,-axis.y*z);
      inward.copy(normal).applyQuaternion(inverse.copy(last).invert());
      field.clear();
      for (const n of panel) {
        // At the inseam use swing only. Let axial twist build up along
        // the leg. The uncompressed Flow leg has a 94 mm outer radius.
        const bend = n.x*x + n.z*z;
        const rolled = bend + (inward.x*n.x + inward.z*n.z - bend)*n.roll;
        const target = rolled + Math.max(0,thighRadius-rolled)*ramp(rolled,.030,.085)*n.seat;
        // Measure the skinned cut itself. Feeding the soft-body or BVH push-out
        // back into this field would spread cache error to neighbours.
        skinBase(n.id, p).applyMatrix4(local).sub(bone.position);
        const depth = p.dot(normal), along = p.dot(axis);
        const overlap = (1+axis.y)*Math.max(0,target)-along*reach;
        const pressure = (.5+.20*Math.max(axis.y,0))*(overlap+Math.hypot(overlap,.024));
        n.support = load*ramp(bend,-.079,.010);
        n.lift = n.contact*n.support*Math.max(0,target-depth-.5*pressure);
        // Return part of the compressed thickness under the hem. The
        // contact patch travels up the waist as the thigh lifts higher.
        n.swell = lateral ? lateral*Math.tanh(pressure*n.contact*n.support/.020) : 0;
        const offset = along*reach-Math.max(0,axis.y)*target;
        n.lift += .016*n.swell*ramp(offset,.096,.037);
        field.add(n, p.x*z-p.z*x, along, depth);
      }
      field.average();
      const release = ramp(reach,.38,.95);
      for (const n of panel) {
        if (n.start<0 || !n.free) continue;
        const avg = field.sample(n);
        const distance = (avg+(n.lift-avg)*n.shaft*release)*n.free;
        // On the compressed bank let the cut carry up to three quarters
        // of the support. Retain the skin's rounding at the waist seam.
        const share = .75*n.support*n.free;
        if (!distance && !share) continue;
        p.copy(normal).multiplyScalar(distance);
        // Only the unconfined flanks widen under compression.
        const spread = (n.x*z-n.z*x)*.07*n.swell*n.free;
        p.x += z*spread;
        p.z -= x*spread;
        displace(n,share);
      }
    }
  }
  // During a drag the bones can move without a skin buffer update.
  return { apply, changed: () => legs.some(({last,bone}) => !last.equals(bone.quaternion)) };
}
