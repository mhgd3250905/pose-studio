// Horizontal sections of the actual bind-pose head. Angles run from +Z
// towards +X. Both y and the *horizontal* allowance are in metres.
export function scalpSampler({ T, bodyGltf, CRANIUM_CENTER: center }) {
  const degree = Math.PI / 180;
  const sectors = 72, sector = 2 * Math.PI / sectors, band = .004;
  const bins = new Map();
  const key = (j, i) => j * sectors + ((i % sectors) + sectors) % sectors;
  const azimuth = p => Math.atan2(p.x - center.x, p.z - center.z);
  const unwrap = a => Math.atan2(Math.sin(a), Math.cos(a));

  // Bins are only a broad phase. Retain triangles, never quantised radii.
  bodyGltf.scene.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const head = mesh.skeleton.bones.findIndex(b => b.name === 'head');
    if (head < 0) return;
    const toHead = new T.Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[head], mesh.bindMatrix);
    const { position } = mesh.geometry.attributes;
    const index = mesh.geometry.index?.array;
    const vertices = new Array(position.count), p = new T.Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(toHead);
      if (p.y > 0 && p.y < .2 && Math.hypot(p.x - center.x, p.z - center.z) < .15) vertices[i] = p.clone();
    }
    for (let k = 0; k < (index?.length ?? vertices.length); k += 3) {
      const a = vertices[index?.[k] ?? k], b = vertices[index?.[k+1] ?? k+1], c = vertices[index?.[k+2] ?? k+2];
      if (!a || !b || !c) continue;
      const start = azimuth(a), ab = unwrap(azimuth(b) - start), ac = unwrap(azimuth(c) - start);
      const left = Math.floor((start + Math.min(0, ab, ac)) / sector);
      const right = Math.floor((start + Math.max(0, ab, ac)) / sector);
      const lo = Math.floor(Math.min(a.y, b.y, c.y) / band), hi = Math.floor(Math.max(a.y, b.y, c.y) / band);
      for (let j = lo; j <= hi; j++) for (let i = left; i <= right; i++) {
        const id = key(j, i);
        if (!bins.has(id)) bins.set(id, []);
        bins.get(id).push(a, b, c);
      }
    }
  });

  const ray = new T.Ray(), hit = new T.Vector3();
  function rayRadius(az, y) {
    ray.origin.set(center.x, y, center.z);
    ray.direction.set(Math.sin(az), 0, Math.cos(az));
    const tri = bins.get(key(Math.floor(y / band), Math.floor(az / sector)));
    let r = Infinity;
    for (let i = 0; i < (tri?.length ?? 0); i += 3) {
      if (ray.intersectTriangle(tri[i], tri[i+1], tri[i+2], false, hit)) r = Math.min(r, hit.distanceTo(ray.origin));
    }
    return r;
  }
  function radius(az, y) {
    let r = rayRadius(az, y);
    // At an exact mesh vertex adjacent triangles can both reject the
    // boundary hit through rounding. Retry a few nanometres away.
    if (!Number.isFinite(r)) r = rayRadius(az + 1e-7, y + 1e-8);
    if (!Number.isFinite(r)) throw new Error(`Head surface missed at az=${az}, y=${y}`);
    return r;
  }

  // Below the top of the pinna, even the first hit may be the ear.
  // Join the temple and occiput with their measured endpoint tangents.
  function section(az, y) {
    const a = Math.abs(az), sign = Math.sign(az);
    const front = 76 * degree, back = 108 * degree;
    if (a <= front || a >= back || y >= .082) return radius(az, y);
    const r0 = radius(sign * front, y), r1 = radius(sign * back, y);
    const span = back - front, h = 2 * degree;
    const m0 = (r0 - radius(sign * (front - h), y)) * span / h;
    const m1 = (radius(sign * (back + h), y) - r1) * span / h;
    const t = (a - front) / span, s = 1 - t;
    const r = r0 + (r1 - r0) * t*t*(3 - 2*t) + s*t*(s*m0 - t*m1);
    if (y <= .077) return r;
    const blend = (y - .077) / .005;
    return r + (radius(az, y) - r) * blend*blend*(3 - 2*blend);
  }

  return (az, y, offset = 0) => {
    const a = unwrap(az);
    // Round off facet boundaries without losing the forehead silhouette.
    const da = 1.5 * degree, dy = .0015;
    const r = offset + .4 * section(a, y) + .15 * (
      section(a - da, y) + section(a + da, y) + section(a, y - dy) + section(a, y + dy));
    return new T.Vector3(center.x + Math.sin(a) * r, y, center.z + Math.cos(a) * r);
  };
}
