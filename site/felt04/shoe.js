import * as THREE from 'three';
import { mergeGeometries } from '../vendor/addons/BufferGeometryUtils.js';

// Sections along the foot, in mm: z, outsole half-width, top of vamp.
const sections = [
  [-65, 0, -61], [-63, 17, -49], [-60, 27, -28], [-54, 39, -4],
  [-45, 46, 9], [-30, 50, 12], [-12, 51, 11], [8, 50, 10],
  [30, 49, 11], [45, 49, 12], [58, 50, 7], [74, 52, -1],
  [90, 55, -11], [106, 57, -20], [122, 58, -27], [138, 58, -31],
  [152, 57, -32], [166, 55, -33], [180, 51, -35], [192, 44, -39],
  [201, 34, -43], [206, 24, -52], [209, 14, -62], [210, 0, -69],
];
const pow = (x, e) => Math.sign(x) * Math.pow(Math.abs(x), e);

export function createShoe(fabric, side) {
  const shoe = new THREE.Group();
  shoe.name = 'Felt04.' + side + 'Shoe';
  const red = fabric(0xb43632), cream = fabric(0xffefcf, 0.7);
  const rubber = fabric(0xeed5ad, 0.25), tread = fabric(0xc59b6c, 0.2);
  const groups = new Map([[red, []], [cream, []], [rubber, []], [tread, []]]);
  const shift = z => Math.max(0, z - 95) * (side === 'left' ? -0.048 : 0.048);
  function loft(mat, rows, sole) {
    const xyz = [], uv = [], indices = [];
    const n = 40;
    rows.forEach(([z,w,h], i) => {
      const top = sole ? -63 : h, base = sole ? -89 : -73;
      const e = sole ? 0.38 : 0.77;
      for (let k = 0; k < n; k++) {
        const a = k * Math.PI * 2 / n;
        const y = pow(Math.sin(a), e);
        const width = sole ? w : w * (0.91 - 0.052 * y);
        xyz.push(shift(z) + width * pow(Math.cos(a), e), (top + base + y * (top - base)) / 2, z);
        uv.push(k / n, (z + 65) / 275);
        if (i) {
          const j = i*n + k, next = i*n + (k+1)%n;
          indices.push(j-n, next-n, j, j, next-n, next);
        }
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    groups.get(mat).push(geo);
  }
  function cord(mat, points, radius, flatten = 1, loop = false) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), loop);
    const geo = new THREE.TubeGeometry(curve, points.length*3, radius, 8, loop);
    if (flatten !== 1) {
      const y = points[0][1];
      geo.translate(0,-y,0).scale(1,flatten,1).translate(0,y,0);
    }
    groups.get(mat).push(geo);
  }
  loft(rubber, sections, true);
  loft(red, sections.slice(0, 17), false);
  loft(cream, sections.slice(16), false);
  const opening = Array.from({length: 12}, (_,i) => {
    const a = Math.PI*i/6;
    return [36*Math.sin(a), 6, 43*Math.cos(a)-3];
  });
  cord(red, opening, 7, 1, true);
  for (let i = 9; i <= 14; i++) {
    const [z,,y] = sections[i];
    cord(cream, [[-31,y-13,z+3],[-23,y-3,z+1],[0,y+2,z],[23,y-3,z-1],[31,y-13,z-3]], 4.1);
  }
  for (const s of [-1, 1]) {
    cord(cream, [[30*s,-15,-49],[39*s,-17,-41],[45*s,-22,-25],[46*s,-31,0],[45*s,-46,38],
      [46*s,-46,56],[47*s,-37,76],[50*s,-38,95],[48*s,-45,120],[44*s,-53,140]], 6);
  }
  for (const [z, w] of sections.slice(4, 20)) {
    const x = shift(z);
    cord(tread, [[x-w*.77,-88,z],[x-w*.42,-88,z-5],[x,-88,z+2],
      [x+w*.42,-88,z-5],[x+w*.77,-88,z]], 4, 0.5);
  }
  for (const [mat, pieces] of groups) {
    const mesh = new THREE.Mesh(mergeGeometries(pieces).scale(.001,.001,.001), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    shoe.add(mesh);
  }
  return shoe;
}
