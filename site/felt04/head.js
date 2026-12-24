import * as THREE from 'three';

// Local coordinates in the sculpt profiles are millimetres relative to the head bone.
const m = 0.001;
const tau = Math.PI * 2;
const pow = (x, n) => Math.sign(x) * Math.pow(Math.abs(x), n);

// Closed horizontal rings, sharing normals across the back seam. The first and
// last rings may be poles. Profiles run from chin to crown, facing +Z.
function surface(rows, cols, point) {
  const pos = [], uv = [], index = [];
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= cols; j++) {
      const [x, y, z] = point(i, tau * (j / cols - 0.5));
      pos.push(x * m, y * m, z * m);
      uv.push(j / cols, i / rows);
      if (i && j) {
        const d = i * (cols + 1) + j, a = d - cols - 2;
        index.push(a, a + 1, d, a, d, d - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i <= rows; i++) {
    const a = i * (cols + 1), b = a + cols;
    const v = new THREE.Vector3().fromBufferAttribute(n, a)
      .add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

function faceRing(y) {
  const h = (y - 58) / 106;
  const r = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(h), 2.4)), 1 / 2.4);
  return [96 * r * (1 + 0.045 * h), 94 * r];
}

function faceZ(x, y) {
  const [rx, rz] = faceRing(y);
  return 28 + rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
}

// Knitted stockinette. Each loop has two diagonal arms travelling through the
// soft backing. A single indexed mesh contains all the stitches of one piece.
function knitting(profile, columns, courses, width) {
  const pos = [], normals = [], shade = [], index = [];
  const knots = profile.map(([r,y]) => new THREE.Vector3(r,y,0));
  const path = new THREE.CatmullRomCurve3(knots);
  const gathered = knots.at(-1).x < 10;
  const step = tau / columns;
  const sides = 7, rings = 6;
  const p = new THREE.Vector3(), tangent = p.clone(), axis = p.clone();
  const radial = p.clone(), cross = p.clone(), n = p.clone();

  for (let row = 0; row < courses; row++) {
    // Gather stitches towards the crown and avoid a dense knot at the pole.
    const count = row === courses-1 && gathered ? columns/2 : columns;
    for (let col = 0; col < count; col++) {
      const seed = Math.sin(32.7*row + 47.1*col);
      const start = tau * col / count + step * (0.026 * seed + 0.035 * row);
      const dye = 0.95 + 0.055 * Math.sin(6.8*col + row*19.2);
      for (const s of [-1,1]) {
        const points = [];
        for (let i = 0; i <= rings; i++) {
          const t = i / rings, v = (row + t*1.26 - .13 + .035*seed) / courses;
          const u = THREE.MathUtils.clamp(v, 0, 1);
          const profilePt = path.getPointAt(u);
          const slope = path.getTangentAt(u);
          const r = profilePt.x;
          const thickness = width * Math.min(1, r / (2.5 * count)) * (1 + .055 * seed);
          const slant = gathered ? .025 + .41*t - .045*Math.sin(t*tau) : .11 + .26*t;
          const a = start + tau / count * s * slant;
          const loop = (-1.5 + 2.1 * Math.sin(Math.PI*t)**.5) * thickness;
          const xyz = knitPoint(r + loop*slope.y, profilePt.y - loop*slope.x, a);
          points.push({centre:new THREE.Vector3(...xyz), thickness, a, slope});
        }
        for (let i = 0; i <= rings; i++) {
          const {centre, thickness, a, slope} = points[i];
          tangent.subVectors(points[Math.min(i+1,rings)].centre, points[Math.max(i-1,0)].centre).normalize();
          radial.set(Math.sin(a)*slope.y,-slope.x,Math.cos(a)*slope.y);
          cross.crossVectors(tangent,radial).normalize();
          axis.crossVectors(cross,tangent);
          const base = pos.length/3;
          for (let j = 0; j < sides; j++) {
            const angle = tau*j/sides;
            n.copy(axis).multiplyScalar(Math.cos(angle)).addScaledVector(cross,Math.sin(angle));
            p.copy(centre).addScaledVector(n,thickness);
            pos.push(p.x*m,p.y*m,p.z*m);
            normals.push(n.x,n.y,n.z);
            const ao = dye*(0.78 + 0.22*Math.cos(angle));
            shade.push(ao,ao,ao);
            if (!i) continue;
            const b = base+j, c = base+(j+1)%sides;
            index.push(b-sides,c-sides,c,b-sides,c,b);
          }
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals,3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(shade,3));
  g.setIndex(index);
  return g;
}

function knitPoint(r, y, a) {
  const lift = (1.9*Math.sin(3*a) + 0.8*Math.sin(7*a+1.2)) * r/110;
  r *= 1 + .011*Math.cos(4*a+y*.015) + .006*Math.sin(11*a);
  return [r*Math.sin(a) - .056*y, y+lift, r*Math.cos(a)];
}

export function createHead(fabric) {
  const head = new THREE.Group();
  head.name = 'Felt04.Head';
  const skin = fabric(0xf2b175);
  const hair = fabric(0x30201e);
  const thread = fabric(0x321c1b, 0.35);
  const cap = fabric(0x922d29);
  const cuff = fabric(0xa1342a);
  function add(name, geo, material, parent = head) {
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = 'Felt04.' + name;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const sphere = new THREE.SphereGeometry(1, 24, 16);
  function oval(name, mat, x, y, z, rx, ry, rz) {
    const mesh = add(name, sphere, mat);
    mesh.position.set(x * m, y * m, z * m);
    mesh.scale.set(rx * m, ry * m, rz * m);
    return mesh;
  }
  const face = surface(48, 72, (i, a) => {
    const y = 58 - 106 * Math.cos(Math.PI * i / 48);
    const [rx, rz] = faceRing(y);
    const waviness = .006 * Math.sin(a * 6 + y * .04) * Math.sin(a);
    return [rx * Math.sin(a)*(1+waviness), y, 28 + rz * Math.cos(a)*(1+waviness)];
  });
  const faceMat = fabric(0xf2b175);
  faceMat.vertexColors = true;
  const cheeks = [], points = face.attributes.position;
  for(let i=0; i<points.count; i++) {
    const x = Math.abs(points.getX(i)) - .056, y = points.getY(i) - .031;
    const tint = points.getZ(i) > 0 ? Math.exp(-((x/.022)**2 + (y/.013)**2)) : 0;
    cheeks.push(1 + tint*.08, 1 - tint*.33, 1 - tint*.18);
  }
  face.setAttribute('color', new THREE.Float32BufferAttribute(cheeks,3));
  add('Face', face, faceMat);

  // Rounded hairline slips under the cuff in front, tapering to a short nape.
  add('Hair', surface(18, 88, (i, a) => {
    const f = Math.cos(a);
    const bottom = 10 + 100 * Math.pow((f + 1) * 0.5, 1.5);
    const y = bottom + (158 - bottom) * i / 18;
    const [rx, rz] = faceRing(y);
    const extra = [-3, 6, 9][i] ?? 10;
    return [(rx + extra) * Math.sin(a), y, 28 + (rz + extra) * f];
  }), hair);

  // Each embroidered stroke follows the rounded cheek, even in profile.
  function stitch(name, points, radius) {
    const path = points.map(([x, y]) => new THREE.Vector3(x * m, y * m, faceZ(x, y) * m));
    add(name, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 18, radius * m, 8), thread);
    for (const p of [path[0], path.at(-1)]) oval(name, thread, p.x/m, p.y/m, p.z/m, radius, radius, radius);
  }
  for (const s of [-1, 1]) {
    oval('Sideburn', hair, 89 * s, 83, 64, 12, 28, 13).rotation.x = 0.22;
    oval('Ear', skin, 96 * s, 44, 38, 14, 20, 12);
    oval('Eye', thread, 38 * s, 56, faceZ(38, 56), 5.8, 9.5, 4.2).rotation.y = 0.4 * s;
    stitch('Brow', [[s * 21, 80+s], [s * 37, 86+s], [s * 50, 87], [s * 55, 85]], 4.6);
  }
  stitch('Smile', [[-19, 15], [-12, 11], [0, 9], [13, 12], [24, 22]], 2.7);

  // Vertical knitted channels converge at the crown. A denser, rolled cuff
  // has its own stitch count and a slightly lighter strand of the same yarn.
  const beanie = new THREE.Group();
  beanie.name = 'Felt04.Beanie';
  beanie.position.set(0, 0.096, 0.024);
  beanie.rotation.set(-0.13, 0, 0.065);
  head.add(beanie);
  const crown = [[0,4],[101,4],[105,9],[106,18],[104,34],[101,54],
    [95,72],[86,88],[74,101],[61,111],[47,118],[31,123],[14,126],[0,127]];
  const brim = [[99,1],[103,-4],[110,-5],[114,-4],[116,0],[116,5],
    [115,9],[115,21],[116,26],[115,31],[111,34],[104,34],[99,31],[99,1]];
  const roll = [[102,32],[108,30],[113,31],[116,34],[116,37],[114,40],[109,41],[103,39],[102,32]];
  add('Roll', surface(roll.length-1, 128, (i,a) => knitPoint(...roll[i],a)), fabric(0xb13b34), beanie);
  function knit(name, profile, range, count, rows, width, mat, yarnHex) {
    const base = surface(profile.length - 1, 128, (i,a) => knitPoint(...profile[i],a));
    add(name, base, mat, beanie);
    const yarn = fabric(yarnHex);
    yarn.vertexColors = true;
    add(name+'Yarn', knitting(range, count, rows, width), yarn, beanie);
  }
  knit('Knit', crown, crown.slice(4), 32, 10, 4.65, cap, 0xc93d34);
  knit('Cuff', brim, brim.slice(3,11), 46, 2, 4.1, cuff, 0xd9483b);
  return head;
}
