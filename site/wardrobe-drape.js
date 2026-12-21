// Start with the authored cut at every seek. Transfer tissue displacement
// at the linked stations, then resolve the remaining pressure in the seat.
import { Vector3 } from 'three';
import { createHipDrape } from './wardrobe-hip.js';

function ramp(x, low, high) {
  const u = Math.max(0, Math.min(1, (x-low)/(high-low)));
  return u*u*(3-2*u);
}

export function createDrape(skinned, bones) {
  const body = skinned.filter(m => !m.userData.wardrobe && !m.userData.__outline)[1];
  const { position: skin, dqsW } = body.geometry.attributes;
  const rest = skin.array.slice();
  const patterns = new WeakMap();
  const dir = new Vector3();

  function load(top, side, sign) {
    if (top) {
      dir.set(sign,0,0).applyQuaternion(bones[side+'UpperArm'].quaternion)
        .applyQuaternion(bones[side+'Scapula'].quaternion);
      return ramp(-dir.y,.73,.97);
    }
    // Positive when the front of the shoe rotates towards the shin.
    return dir.set(0,0,1).applyQuaternion(bones[side+'Foot'].quaternion).y;
  }

  function update(reset = false) {
    const trousers = !reset && skinned.some(m => m.userData.wardrobe?.slot === 'bottom' &&
      m.userData.wardrobe.fit === 'next3');
    for (const mesh of skinned) {
      const { position, _drape: links, _stitch: stitch, dqsW: blend } = mesh.geometry.attributes;
      if (!links || mesh.userData.wardrobe?.fit !== 'next3') continue;
      const { slot, fullBody } = mesh.userData.wardrobe;
      const top = slot === 'top';
      let pattern = patterns.get(mesh);
      if (!pattern) {
        if (reset) continue;
        pattern = { base: position.array.slice() };
        if (!fullBody && (top || slot === 'bottom')) pattern.hips = createHipDrape(mesh, bones, pattern.base);
        patterns.set(mesh, pattern);
      }
      const hips = trousers ? pattern.hips : null;
      const left = reset ? 0 : load(top, 'left', 1);
      const right = reset ? 0 : load(top, 'right', -1);
      const version = reset ? -1 : skin.version;
      if (pattern.version === version && pattern.dq === dqsW.version &&
          pattern.left === left && pattern.right === right &&
          pattern.hipContact === hips && !hips?.changed()) continue;
      const syncHip = (!top || fullBody) && pattern.dq !== dqsW.version;
      Object.assign(pattern, { version, left, right, dq:dqsW.version, hipContact:hips });
      const base = pattern.base, out = position.array;
      for (let i = 0; i < links.count; i++) {
        // Subdivision points follow the displacement of both parent stitches.
        // The array is ordered coarse to fine, including the turned edges.
        if (stitch && stitch.getX(i)>=0) {
          const a=3*stitch.getX(i), b=3*stitch.getY(i), u=3*i;
          for (let k=0; k<3; k++) {
            out[u+k]=base[u+k]+.5*((out[a+k]-base[a+k])+(out[b+k]-base[b+k]));
          }
          continue;
        }
        const w = links.getY(i), response = links.getZ(i);
        if (!w && !response) continue; // Free leg panels use the knee solver.
        const id = links.getX(i), j = id*3, u = i*3;
        const pressure = base[u] > 0 ? left : right;
        if (!w) {
          const lift = ramp(pressure*Math.sign(response),.04,.74);
          out[u+1] = base[u+1] + lift*Math.abs(response);
          continue;
        }
        // Track the changing dual-quaternion blend across wide splits.
        if (syncHip) blend.setX(i,dqsW.getX(id));
        const squeeze = top ? pressure*response : 0;
        for (let k = 0; k < 3; k++) {
          const delta = reset ? 0 : w*(skin.array[j+k]-rest[j+k]);
          out[u+k] = base[u+k]+delta + squeeze*(rest[j+k]-base[u+k]);
        }
      }
      if (syncHip) blend.needsUpdate = true;
      if (hips) hips.apply();
      position.needsUpdate = true;
    }
  }
  return { update, restore: () => update(true) };
}
