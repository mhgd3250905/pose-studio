// Drag preview only. Keep the last solved torso correction in bind space,
// relative to the limb contacts underneath. Skinning then carries it along
// with the joints. Fade it locally as the pose leaves the solved region.
const smooth = t => (t = Math.max(0,Math.min(1,t)), t*t*(3-2*t));

function layer(attr) {
  const data = attr.array, saved = new data.constructor(data.length), delta = new Float64Array(data.length);
  const ids = new Uint32Array(attr.count);
  let count = 0;
  return {
    capture() { saved.set(data); },
    diff() {
      count = 0;
      for (let i=0;i<data.length;i+=3) {
        if (saved[i]===data[i] && saved[i+1]===data[i+1] && saved[i+2]===data[i+2]) continue;
        ids[count++] = i;
        for (let k=i;k<i+3;k++) delta[k] = saved[k]-data[k];
      }
    },
    apply(weights) {
      if (!count) return;
      for (let j=0;j<count;j++) {
        const i = ids[j], w = weights[i/3];
        for (let k=i;k<i+3;k++) {
          saved[k] = data[k];
          data[k] += delta[k]*w;
        }
      }
      attr.needsUpdate = true;
    },
    restore() {
      if (!count) return;
      for (let j=0;j<count;j++) {
        const i = ids[j];
        data[i] = saved[i];
        data[i+1] = saved[i+1];
        data[i+2] = saved[i+2];
      }
      attr.needsUpdate = true;
    },
  };
}

export function createEditPreview({bones, skinned}) {
  const mesh = skinned.filter(m=>!m.userData.wardrobe && !m.userData.__outline)[1];
  const {skeleton:sk,geometry:{attributes:{position,normal,toonN}}} = mesh;
  const bind = bones.pelvis.matrixWorld.clone().multiply(sk.boneInverses[sk.bones.indexOf(bones.pelvis)])
    .multiply(mesh.bindMatrix);
  const left = new Float32Array(position.count), upper = left.slice(), weights = left.slice();
  const p = bones.pelvis.position.clone();
  for (let i=0;i<position.count;i++) {
    p.fromBufferAttribute(position,i).applyMatrix4(bind);
    left[i] = smooth((p.x+.065)/.13);
    upper[i] = smooth((p.y-.86)/.25);
  }
  const joints = ['leftThigh','rightThigh','spineLower','spineUpper','torso'].map(id=>bones[id].quaternion);
  const reference = joints.map(q=>q.clone());
  let layers, scapula = 0;
  return {
    remember() {
      joints.forEach((q,i)=>reference[i].copy(q));
      scapula = bones.torso.userData.scapula03 || 0;
    },
    capture() {
      layers ??= [...new Set([position,normal,toonN].filter(Boolean))].map(layer);
      for (const l of layers) l.capture();
    },
    diff() { for (const l of layers) l.diff(); },
    apply() {
      // Drop the starting correction beyond ~50 degrees of hip rotation
      // or ~35 degrees at the spine. Blend across the saddle and waist.
      const [thighL,thighR,lumbar,spine,chest] = joints.map((q,i)=>q.angleTo(reference[i]));
      const sideL = 1-smooth(thighL/.87), sideR = 1-smooth(thighR/.87);
      const glide = Math.abs((bones.torso.userData.scapula03 || 0)-scapula);
      const back = 1-smooth(Math.max(lumbar,spine,chest,glide)/.61);
      for (let i=0;i<weights.length;i++) {
        const hip = sideR+(sideL-sideR)*left[i];
        weights[i] = hip+(back-hip)*upper[i];
      }
      for (const l of layers) l.apply(weights);
    },
    restore() { for (const l of layers) l.restore(); },
  };
}
