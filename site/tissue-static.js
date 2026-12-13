// The static bases share a rig. Keep the exact changed Float32 bit patterns
// for the torso pass, never a reference to a garment or its geometry.
const torso = ['twist','hips','pelvicBend','waist','trunk','thighs','flexion','glute'];
const equal = (a,b) => {
  if (a.length !== b.length) return false;
  for (let i=0;i<a.length;i++) if (a[i] !== b[i]) return false;
  return true;
};
function diff(a,b) {
  const patch = [];
  for (let i=0;i<a.length;i+=3) {
    if (a[i] !== b[i] || a[i+1] !== b[i+1] || a[i+2] !== b[i+2])
      patch.push(i,b[i],b[i+1],b[i+2]);
  }
  return Uint32Array.from(patch);
}
function write(target, patch, original) {
  for (let k=0;k<patch.length;k+=4) {
    const i = patch[k];
    target[i] = original ? original[i] : patch[k+1];
    target[i+1] = original ? original[i+1] : patch[k+2];
    target[i+2] = original ? original[i+2] : patch[k+3];
  }
}

export function createStaticCache({bones, skinned}, staticPose) {
  const mesh = skinned.filter(m=>!m.userData.wardrobe && !m.userData.__outline)[1];
  const position = mesh.geometry.attributes.position, p = position.array;
  const bits = new Uint32Array(p.buffer,p.byteOffset,p.length);
  const rest = bits.slice(), saved = bits.slice(), entries = new Map();
  const q = bones.pelvis.quaternion.clone(), origin = bones.pelvis.position.clone();
  let applied = null, inputs, hits = 0, misses = 0;
  return {
    get applied() { return applied; },
    source() {
      const frame = staticPose();
      if (!frame || !origin.fromArray(frame.p).equals(bones.pelvis.position) ||
          (frame.scapula03 || 0) !== (bones.torso.userData.scapula03 || 0)) return null;
      for (const id in frame.q) if (!q.fromArray(frame.q[id]).normalize().equals(bones[id].quaternion)) return null;
      for (const id of ['leftToe','rightToe']) if (bones[id] && !frame.q[id] && !q.identity().equals(bones[id].quaternion)) return null;
      return frame;
    },
    find(frame) {
      // Extra helper bones and morphs can depend on how the pose was reached.
      // Check their unrounded values, plus the skin after all limb contacts.
      inputs = Float64Array.from(mesh.skeleton.bones.flatMap(b=>b.matrixWorld.elements).concat(mesh.morphTargetInfluences || []));
      const entry = entries.get(frame);
      if (entry && equal(inputs,entry.inputs)) {
        saved.set(rest);
        write(saved,entry.before);
        if (equal(saved,bits)) {
          hits++;
          return entry;
        }
      }
      misses++;
      saved.set(bits);
      return null;
    },
    store(frame,turns,bend,modules) {
      const report = Object.fromEntries(torso.map(id=>[id,modules[id].report]));
      entries.delete(frame);
      if (entries.size === 10) entries.delete(entries.keys().next().value);
      entries.set(frame,{frame,inputs,turns,bend,report,before:diff(rest,saved),after:diff(saved,bits)});
    },
    apply(entry) {
      write(bits,entry.after);
      position.needsUpdate = true;
      applied = entry;
    },
    restore() {
      if (!applied) return;
      // Restore only what we wrote. The neck has already begun its next pass.
      write(bits,applied.after,saved);
      position.needsUpdate = true;
      applied = null;
    },
    stats() {
      let bytes = rest.byteLength + saved.byteLength;
      for (const e of entries.values()) bytes += e.before.byteLength + e.after.byteLength + e.inputs.byteLength;
      return {hits,misses,size:entries.size,bytes,active:!!applied};
    },
  };
}
