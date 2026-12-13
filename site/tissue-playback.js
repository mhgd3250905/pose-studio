// Next 03, unedited flare-arm8legs only. Rebuild with node tools/bake-tissue.mjs
// after changing the underlying solvers. Bump FORMAT when changing solver
// semantics or the encoding constants. A miss always runs the live solver.
export const FORMAT = 0x31545350; // PST1
export const SCALE = 16384;       // bind-space units per metre
export const BLOCK = 9;           // independent seek points at 120 Hz
export const CLIP = new URL('./anim/flare-arm8legs-tissue.bin', import.meta.url);

function mix(h, x) { return Math.imul(h ^ x, 16777619); }
export function skinHash(geometry) {
  let h = 2166136261;
  const a = geometry.attributes;
  for (const attr of [a.position, a.skinIndex, a.skinWeight, a.dqsW, geometry.index]) {
    const v = attr.array;
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    for (const b of bytes) h = mix(h, b);
  }
  return h >>> 0;
}
const joints = ['pelvis','spineLower','spineUpper','torso','neck','head',
  ...['left','right'].flatMap(s => ['Scapula','UpperArm','Forearm','Hand','Thigh','Shin','Foot','Toe'].map(j => s+j))];
export function poseHash(bones) {
  let h = 2166136261;
  for (const name of joints) {
    const q = bones[name]?.quaternion;
    if (!q) continue;
    for (const x of [q.x,q.y,q.z,q.w]) h = mix(h, Math.round(x*1e6));
  }
  return mix(h, Math.round((bones.torso.userData.scapula03 || 0)*1e6)) >>> 0;
}

export function readClip(buffer, hash, vertexCount) {
  const view = new DataView(buffer);
  const u32 = i => view.getUint32(i, true);
  const frames = u32(8), n = u32(12);
  if (u32(0) !== FORMAT || u32(4) !== hash || frames !== 162 || !n || n > vertexCount)
    throw Error('Motion cache does not match the body');
  const ids = new Uint16Array(buffer, 16, n);
  if (ids.at(-1) >= vertexCount || ids.some((id,i) => i && ids[i-1] >= id)) throw Error('Invalid motion vertices');
  const table = 16 + 2*n, dataStart = table + 20*frames;
  let offset = dataStart;
  const rows = Array.from({length:frames}, (_, f) => {
    const at = table + 20*f, size = u32(at+4);
    const [l,r,bend] = [8,12,16].map(i => view.getFloat32(at+i,true));
    if (size < 3*n || size > 9*n || ![l,r,bend].every(t=>t>=0 && t<=1)) throw Error('Invalid motion row');
    const bytes = new Uint8Array(buffer, offset, size);
    offset += size;
    return { frame:f, hash:u32(at), bytes, turns:[l,r], bend };
  });
  if (offset !== buffer.byteLength) throw Error('Invalid motion length');

  // The file stores spatial differences of frame deltas, one axis at a time.
  // Keep only one decoded frame plus the packed bytes, including during seeks.
  const values = new Int16Array(n*3);
  let last = -1;
  function decode(frame) {
    const start = frame - frame % BLOCK;
    if (last < start || last > frame) { values.fill(0); last = start-1; }
    for (let f = last+1; f <= frame; f++) {
      const bytes = rows[f].bytes;
      let p = 0;
      for (let axis=0; axis<3; axis++) {
        let delta = 0;
        for (let k=axis; k<values.length; k+=3) {
          const b = bytes[p++];
          delta += b === 128 ? (bytes[p++] | (bytes[p++]<<8)) << 16 >> 16 : b << 24 >> 24;
          values[k] += delta;
        }
      }
      if (p !== bytes.length) throw Error('Invalid motion sample');
    }
    last = frame;
    return values;
  }
  return { ids, rows, decode };
}

export function createPlaybackCache({bones, skinned}, playback) {
  const mesh = skinned.filter(m=>!m.userData.wardrobe && !m.userData.__outline)[1];
  const position = mesh.geometry.attributes.position;
  const hash = skinHash(mesh.geometry);
  let clip, saved, values, applied = null, failed = false;
  const ready = (async () => {
    if (typeof DecompressionStream !== 'function') return false;
    const response = await fetch(CLIP);
    if (!response.ok) return false;
    const unpacked = response.body.pipeThrough(new DecompressionStream('gzip'));
    clip = readClip(await new Response(unpacked).arrayBuffer(), hash, position.count);
    saved = new Float32Array(3*clip.ids.length);
    return true;
  })().catch(error => {
    console.warn('Motion cache unavailable, using live skinning', error);
    return false;
  });
  return {
    ready,
    get applied() { return applied; },
    sample() {
      if (!clip || failed) return null;
      const row = clip.rows[playback()];
      if (!row || row.hash !== poseHash(bones)) return null;
      if (row !== applied) {
        try { values = clip.decode(row.frame); }
        catch { failed = true; return null; }
      }
      return row;
    },
    apply(row) {
      const p = position.array;
      for (let i=0; i<clip.ids.length; i++) {
        const base = 3*clip.ids[i];
        for (let k=0;k<3;k++) {
          saved[3*i+k] = p[base+k];
          p[base+k] += values[3*i+k]/SCALE;
        }
      }
      position.needsUpdate = true;
      applied = row;
    },
    restore() {
      if (!applied) return;
      const p = position.array;
      for (let i=0; i<clip.ids.length; i++) {
        const base = 3*clip.ids[i];
        for (let k=0;k<3;k++) p[base+k] = saved[3*i+k];
      }
      position.needsUpdate = true;
      applied = null;
    },
  };
}
