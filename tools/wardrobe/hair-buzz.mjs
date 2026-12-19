// Close crop for the common r3 head. Work in millimetres to keep the taper
// independent of the angle or the number of triangles around each temple.
const line = [
  [0,137], [16,137], [32,136.8], [46,136.8], [54,136.7], [59,136.5],
  [62,136], [64,133], [65,119], [66,112], [70,108], [82,105],
  [88,102], [94,96], [101,82], [106,75], [111,73], [115,78],
  [120,88], [126,93], [135,95], [150,94], [164,90], [172,84],
  [182,71], [192,59], [204,49], [220,42], [242,36], [263,33],
  [278,32], [287,32],
];

// The shortest distance to a hairline segment on the unrolled scalp keeps
// the feather even around the near-vertical corners of the forehead.
function border(a, height) {
  const x = 91 * Math.abs(a);
  const y = height + .23*Math.sin(5*a) + .14*Math.sin(11*a);
  let d2 = Infinity, sign = 1;
  for (let i = 1; i < line.length; i++) {
    const [x0,y0] = line[i-1], [x1,y1] = line[i];
    const dx = x1-x0, dy = y1-y0;
    if (x >= x0 && x <= x1 && (y-y0)*dx < (x-x0)*dy) sign = -1;
    const t = Math.min(1,Math.max(0,((x-x0)*dx + (y-y0)*dy)/(dx*dx + dy*dy)));
    d2 = Math.min(d2, (x-x0-dx*t)**2 + (y-y0-dy*t)**2);
  }
  return sign * Math.sqrt(d2);
}

// Match the two normal fields in toon-r6's smoothNormalsDual. The outline
// pass uses 12 iterations and the default cel lighting uses 48 more. Compute
// these on the uncut head, including the ears and face beyond the hairline.
function scalpNormals(T, src, idx) {
  const vertices = [...new Set(src.filter(Boolean))];
  for (const v of vertices) {
    v.tone = new T.Vector3();
    v.sum = new T.Vector3();
  }
  const ab = new T.Vector3(), ac = new T.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    const a = src[idx[i]], b = src[idx[i+1]], c = src[idx[i+2]];
    if (!a || !b || !c) continue;
    const face = ab.subVectors(b.p,a.p).cross(ac.subVectors(c.p,a.p));
    a.tone.add(face); b.tone.add(face); c.tone.add(face);
    a.neighbours.add(b).add(c);
    b.neighbours.add(c).add(a);
    c.neighbours.add(a).add(b);
  }
  for (const v of vertices) v.tone.normalize();
  for (let i = 1; i <= 60; i++) {
    for (const v of vertices) {
      v.sum.copy(v.tone);
      for (const other of v.neighbours) v.sum.add(other.tone);
    }
    for (const v of vertices) {
      v.tone.copy(v.sum).normalize();
      if (i === 12) v.base = v.tone.clone();
    }
  }
  for (const v of vertices) v.neighbours.clear();
}

export function buildBuzz({T, bodyGltf, CRANIUM_CENTER, ease, buildPartCollector, finalizePart}, undercut = false) {
  const opts = typeof undercut === 'object' && undercut ? undercut : { undercut: !!undercut };
  const isUndercut = !!opts.undercut;
  const frontRecessMm = opts.frontRecess ?? 0;
  const centerRecessMm = opts.centerRecess ?? 0;
  const crownCap = opts.crownCap ?? 1;
  const center = CRANIUM_CENTER.clone().multiplyScalar(1000);
  const col = buildPartCollector();
  col.groom = [];
  const mix = (a,b,t) => a + (b-a)*t;
  const ramp = (a,b,x) => ease((x-a)/(b-a));
  const samples = [], lookup = new Map();
  function point(p) {
    const key = p.toArray().map(x=>Math.round(x*100)).join('/');
    let sample = lookup.get(key);
    if (!sample) {
      const a = Math.atan2(p.x,p.z-center.z);
      const frontHide = (frontRecessMm ? frontRecessMm*(1-ramp(.68,1.15,Math.abs(a))) : 0)
        + (centerRecessMm ? centerRecessMm*(1-ramp(.28,.62,Math.abs(a))) : 0);
      const hairline = (isUndercut ? 4.4*(1-ramp(.55,1.2,Math.abs(a)))+1.2*Math.cos(a*5) : 0) - frontHide;
      sample = {p, angle:Math.abs(a), distance:border(a,p.y+hairline), neighbours:new Set()};
      lookup.set(key,sample);
    }
    return sample;
  }
  function emit(v) {
    if (v.index !== undefined) return v.index;
    const {p, angle, distance:d} = v;
    const side = ramp(.57,1.19,angle), back = ramp(1.85,2.72,angle);
    const fade = ramp(mix(70,35,back),mix(149,123,back),p.y);
    const density = mix(1,isUndercut ? .25+.75*ramp(65,132,p.y) : .13+.87*fade,side);
    const edge = Math.min(1,Math.max(0, .5+(d-3.2)/24));
    // Submerge the last row. Only a fraction of a millimetre stands proud
    // in the fade, while the rounded top retains a six-millimetre nap.
    const top = ramp(100,176,p.y)*crownCap;
    const lift = Math.max(-1,Math.min(.32,(d-.25)*.083))
      + density*(1.6+4.1*top)*ramp(0,22,d);
    const n = p.clone().sub(center).normalize();
    const q = p.clone().addScaledVector(n,lift).multiplyScalar(.001);
    const i = v.index = col.addVertex(q.x,q.y,q.z);
    samples[i] = v;

    // The side plane rises to a pointed corner at the forehead, then
    // sweeps down behind the ear. Positive distance is the solid top.
    // Let the long locks break the shaved boundary instead of drawing
    // a second dark strip below them. The standalone buzz stays straight.
    const under = isUndercut ? 16*ramp(.68,1.23,angle) : 0;
    const corner = 136 - 39*ramp(.89,2.94,angle)+under;
    const plane = Math.max((.721-angle)*99,p.y-corner);
    col.groom[i] = [density,edge,Math.min(1,Math.max(0,.5+plane/72)),isUndercut?1:0];
    return i;
  }
  function tri(a,b,c) {
    if (Math.max(a.distance,b.distance,c.distance) < -3) return;
    col.addTri(emit(a),emit(b),emit(c));
    a.neighbours.add(b).add(c);
    b.neighbours.add(c).add(a);
    c.neighbours.add(a).add(b);
  }

  // Subdivide only the skull. Using bind-space triangle midpoints here keeps
  // even the shortest stubble registered to the skin through a head rotation.
  function mid(a,b) {
    const v = point(a.p.clone().lerp(b.p,.5));
    v.base ??= a.base.clone().lerp(b.base,.5).normalize();
    v.tone ??= a.tone.clone().lerp(b.tone,.5).normalize();
    return v;
  }
  bodyGltf.scene.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const {skeleton, geometry} = mesh;
    const joint = skeleton.bones.findIndex(b => b.name === 'head');
    if (joint < 0) return;
    const toHead = skeleton.boneInverses[joint].clone().multiply(mesh.bindMatrix);
    const {position,skinIndex,skinWeight} = geometry.attributes;
    const src = [];
    for (let i = 0; i < position.count; i++) {
      let weight = 0;
      for (let k = 0; k < 4; k++) {
        if (skinIndex.getComponent(i,k) === joint) weight += skinWeight.getComponent(i,k);
      }
      if (weight < .05) continue;
      const p = new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(toHead).multiplyScalar(1000);
      src[i] = point(p);
      src[i].scalp = weight >= .999 && p.y > 15 && !(Math.abs(p.x)>82 && p.y<90 && Math.abs(p.z)<27);
    }
    if (!src.length) return;
    const idx = geometry.index.array;
    scalpNormals(T,src,idx);
    for (let i = 0; i < idx.length; i += 3) {
      const a = src[idx[i]], b = src[idx[i+1]], c = src[idx[i+2]];
      if (!a?.scalp || !b?.scalp || !c?.scalp || Math.max(a.distance,b.distance,c.distance) < -7) continue;
      const ab = mid(a,b), bc = mid(b,c), ca = mid(c,a);
      tri(a,ab,ca); tri(ab,b,bc); tri(ca,bc,c); tri(ab,bc,ca);
    }
  });
  if (!samples.length) throw new Error('Missing head geometry for the close crop');

  // Relax the crown, leaving the hairline and fade locked to the original face.
  const relax = (array, passes, strength, normals = false) => {
    const average = new T.Vector3(), value = new T.Vector3(), other = new T.Vector3();
    for (let pass = 0; pass < passes; pass++) {
      const prev = array.slice();
      for (const {index:i, neighbours, distance} of samples) {
        const k = strength * (normals ? 1 : ramp(6,25,distance));
        if (!k) continue;
        average.set(0,0,0);
        for (const v of neighbours) average.add(other.fromArray(prev,3*v.index));
        value.fromArray(prev,3*i).lerp(average.divideScalar(neighbours.size),k);
        if (normals) value.normalize();
        value.toArray(array,3*i);
      }
    }
  };
  relax(col.pos,2,.29);
  const part = finalizePart(col,{radialBlend:.16});
  relax(part.normal,4,.58,true);
  const outer = new T.Vector3();
  for (const {index:i, base, tone, distance} of samples) {
    const blend = ramp(4,27,distance)*ramp(.18,.92,col.groom[i][0]);
    outer.fromArray(part.normal,3*i);
    base.lerp(outer,blend).normalize().toArray(part.normal,3*i);
    tone.lerp(outer,blend).normalize().toArray(part._oln,3*i);
  }
  return {buzz:[{name:'hair_buzz',materialIndex:6,...part}]};
}
