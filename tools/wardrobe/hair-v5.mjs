// Local coordinates in metres. Each lock is an asymmetric lens swept along its
// centreline. Transport the previous frame through bends to avoid twisted tips.
function lockBuilder({ T, CRANIUM_CENTER, ease }) {
  const sides = 10;
  const profile = Array.from({ length: sides }, (_, i) => {
    const a = i * Math.PI * 2 / sides;
    return [Math.cos(a), Math.sin(a)];
  });
  return function addLock(col, ctrlPts, {
    segs = 12, width = .019, thick = .008, twistDeg = 0,
    rootFraction = .5, taperPower = .8, crest = 0, backBias = .52,
  } = {}) {
    const curve = new T.CatmullRomCurve3(ctrlPts, false, 'centripetal');
    const out = new T.Vector3(), prev = new T.Vector3(), q = new T.Quaternion();
    const groom = col.groom ??= [];
    const shade = (col.pos.length * .61803398875) % 1;
    function vertex(p, x, u, front) {
      const i = col.addVertex(p.x, p.y, p.z);
      // Signed distance across the lock, root-to-tip, tone, exposed surface.
      groom[i] = [x * .5 + .5, u, shade, .27 + .69*front];
      return i;
    }
    const root = vertex(ctrlPts[0], 0, 0, 0);
    let ring;
    for (let s = 0; s < segs; s++) {
      const u = s / segs, p = curve.getPointAt(u), t = curve.getTangentAt(u);
      const radial = p.clone().sub(CRANIUM_CENTER).normalize();
      radial.addScaledVector(t, -radial.dot(t));
      if (s === 0) {
        out.copy(radial);
        if (out.lengthSq() < 1e-6) out.set(0, Math.abs(t.y) < .85 ? 1 : 0, Math.abs(t.y) < .85 ? 0 : 1).cross(t);
      } else {
        out.applyQuaternion(q.setFromUnitVectors(prev, t));
        if (out.dot(radial) > 0) out.lerp(radial, .25);
      }
      prev.copy(t);
      out.normalize();
      const up = out.clone().applyAxisAngle(t, twistDeg * u * Math.PI / 180);
      const side = new T.Vector3().crossVectors(up, t);
      const size = u < .38 ? rootFraction + (1 - rootFraction) * ease(u / .38)
        : Math.pow(1 - ((u - .38) / .62) ** 1.6, taperPower);
      p.addScaledVector(up, crest * Math.sin(u * Math.PI));
      const row = profile.map(([x,y]) => vertex(p.clone().addScaledVector(side, width * x * size)
        .addScaledVector(up, thick * size * y * (y > 0 ? 1 : backBias)), x, u, Math.max(0, y)));
      for (let k = 0; k < sides; k++) {
        const n = (k + 1) % sides;
        if (ring) col.addQuad(ring[k], ring[n], row[n], row[k]);
        else col.addTri(row[n], row[k], root);
      }
      ring = row;
    }
    const tip = vertex(ctrlPts.at(-1), 0, 1, .5);
    for (let k = 0; k < sides; k++) col.addTri(ring[k], ring[(k + 1) % sides], tip);
  };
}

export async function buildV5(ctx, only) {
  ctx.addLock = lockBuilder(ctx);
  const groups = {
    street: 'buildStreet', buzz: 'buildBuzz', afro: 'buildAfro',
    cuts: 'buildCuts', tied: 'buildTied', locs: 'buildLocs', curls: 'buildCurls',
  };
  if (only && !Object.hasOwn(groups, only)) throw new Error('Unknown group ' + only);
  const result = [];
  for (const [group, fn] of Object.entries(groups)) {
    if (only && only !== group) continue;
    const builder = await import('./hair-' + group + '.mjs');
    for (const [style, parts] of Object.entries(builder[fn](ctx))) result.push(['hair_' + style, parts]);
  }
  return result;
}
