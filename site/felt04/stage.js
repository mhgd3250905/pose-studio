// Small dance studio. Distances in metres, floor at Y=0, performer faces +Z.
import * as THREE from 'three';

function canvasMap(w, h, paint, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  paint(ctx, random);
  const px = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < px.data.length; i += 4) {
    const noise = 12 * (random() - .5);
    for (let j = 0; j < 3; j++) px.data[i + j] += noise;
  }
  ctx.putImageData(px, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

// Cut-paper mural, with a tiny shadow between sheets and soft occlusion in the recess.
function mural(c, random) {
  c.fillStyle = '#ecdccc';
  c.fillRect(0, 0, 800, 1100);
  c.shadowColor = '#40261552';
  c.shadowOffsetY = 3;
  c.shadowBlur = 6;
  function disc(x, y, r, color) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  }
  disc(540, 365, 255, '#ed9270');
  for (let i = 0; i < 4; i++) {
    c.fillStyle = '#fec38e';
    c.fillRect(665 + i % 2 * 34, 365 + (i >> 1) * 34, 17, 17);
  }
  for (const [i, col] of ['#508078', '#e0c4a4', '#346864', '#e2c29f', '#204750'].entries())
    disc(10, 846, 555 - i * 58, col);
  for (const [i, col] of ['#e9b993', '#f3ddc3', '#75a499', '#2c5260'].entries()) {
    const y = i * 53;
    c.beginPath();
    c.moveTo(-10, 862 + y);
    c.bezierCurveTo(290, 635 + y, 510, 650 + y, 820, 565 + y + i * 30);
    c.lineTo(820, 1120);
    c.lineTo(-10, 1120);
    c.fillStyle = col;
    c.fill();
  }
  c.shadowBlur = c.shadowOffsetY = 0;
  c.shadowColor = 'transparent';
  for (let i = 0; i < 19000; ++i) {
    c.fillStyle = random() < .5 ? '#fffbf10b' : '#3f1d0a08';
    c.fillRect(random() * 800, random() * 1100, random() * 8, random() * 7);
  }
  for (const axis of [0, 1]) {
    const g = c.createLinearGradient(0, 0, axis ? 800 : 0, axis ? 0 : 1100);
    g.addColorStop(0, '#2e130876');
    g.addColorStop(.1, '#45200a05');
    g.addColorStop(.9, '#45200a05');
    g.addColorStop(1, '#2e130876');
    c.fillStyle = g;
    c.fillRect(0, 0, 800, 1100);
  }
}

function studioGlass(c) {
  const sky = c.createLinearGradient(0, 0, 0, 768);
  sky.addColorStop(0, '#839ca5');
  sky.addColorStop(.25, '#ced9dd');
  sky.addColorStop(.65, '#c2d0d3');
  sky.addColorStop(1, '#9caeaf');
  c.fillStyle = sky;
  c.fillRect(0, 0, 512, 768);
  c.save();
  c.rotate(.37);
  c.fillStyle = '#fffff15c';
  for (const x of [105, 154, 345, 397]) c.fillRect(x, -256, x % 2 ? 31 : 58, 690);
  c.restore();
  const shade = c.createLinearGradient(0, 0, 512, 0);
  shade.addColorStop(0, '#152b327a');
  shade.addColorStop(.09, '#152b3200');
  shade.addColorStop(.91, '#152b3200');
  shade.addColorStop(1, '#152b327a');
  c.fillStyle = shade;
  c.fillRect(0, 0, 512, 768);
  for (const y of [0, 199, 413, 628]) {
    const bevel = c.createLinearGradient(0, y, 0, y + 11);
    bevel.addColorStop(0, '#13232952');
    bevel.addColorStop(1, '#13232900');
    c.fillStyle = bevel;
    c.fillRect(0, y, 512, 11);
  }
}

function parquet(c, random) {
  c.fillStyle = '#ab7f5d';
  c.fillRect(0, 0, 2048, 2048);
  for (let y = 0; y < 2048; y += 32) {
    for (let x = -random() * 510; x < 2048; x += 512) {
      c.fillStyle = ['#deac85', '#cf9972', '#d8a47c', '#d5a582', '#e4b78e'][Math.floor(random() * 5)];
      c.fillRect(x, y, 511, 31);
      c.fillStyle = '#fff3d183';
      c.fillRect(x, y, 511, 1);
      for (let f = 0; f < 36; f++) {
        const u = x + random() * 400, v = y + random() * 31;
        c.fillStyle = f % 2 ? '#6e301219' : '#ffefc924';
        c.fillRect(u, v, 8 + random() * 148, random() * 2);
      }
    }
  }
  const shade = c.createLinearGradient(0, 628, 0, 770);
  shade.addColorStop(0, '#4126109b');
  shade.addColorStop(.22, '#4126103e');
  shade.addColorStop(1, '#41261000');
  c.fillStyle = shade;
  c.fillRect(0, 600, 2048, 185);
  // Baked contact for the bench and the sports bag.
  c.save();
  c.translate(729, 718);
  c.scale(1, .27);
  const shadow = c.createRadialGradient(0, 0, 8, 0, 0, 141);
  shadow.addColorStop(0, '#2d180bd9');
  shadow.addColorStop(1, '#2d180b00');
  c.fillStyle = shadow;
  c.fillRect(-145, -145, 290, 290);
  c.restore();
}

function bevelBox(w, h, d, r) {
  const geo = new THREE.BoxGeometry(w, h, d, 8, 8, 8);
  const {position, normal} = geo.attributes;
  const corner = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  const lo = corner.clone().negate(), p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    q.copy(p).clamp(lo, corner);
    p.sub(q).normalize();
    normal.setXYZ(i, p.x, p.y, p.z);
    q.addScaledVector(p, r);
    position.setXYZ(i, q.x, q.y, q.z);
  }
  return geo;
}

export function createStage() {
  const studio = new THREE.Group();
  const wall = new THREE.Group();
  wall.name = 'studio-wall';
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.2),
    new THREE.MeshStandardMaterial({map: canvasMap(2048, 2048, parquet, 41), roughness: .79}));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  studio.add(floor, wall);
  const materials = new Map();
  const dark = 0x27343b, wood = 0xc28a61, brass = 0xce9469, aqua = 0x446b6c;
  function add(geometry, color, x, y, z) {
    if (!materials.has(color)) materials.set(color, color.isMaterial ? color :
      new THREE.MeshStandardMaterial({color, roughness: .86}));
    const mesh = new THREE.Mesh(geometry, materials.get(color));
    mesh.receiveShadow = true;
    mesh.position.set(x, y, z);
    wall.add(mesh);
    return mesh;
  }
  function box(x, y, z, w, h, d, color, r = 0) {
    return add(r ? bevelBox(w,h,d,r) : new THREE.BoxGeometry(w,h,d), color, x,y,z);
  }
  const muralMat = new THREE.MeshStandardMaterial({map: canvasMap(800,1100,mural,63), roughness: .98});
  const glass = new THREE.MeshStandardMaterial({map: canvasMap(512,768,studioGlass,73), roughness: .48, emissive: 0x232f39});
  const lamp = new THREE.MeshStandardMaterial({color: 0xffefd6, emissive: 0xffddb5, emissiveIntensity: .68});
  add(new THREE.PlaneGeometry(1.6,2.2), muralMat, 0,1.1,-1.4);
  box(0,1.9,-1.53,7.2,3.8,.2,0x557b7a);
  box(0,.048,-1.365,7.2,.096,.09,0x594537);
  box(0,.1,-1.35,7.2,.014,.09,wood);
  for (const s of [-1,1]) {
    box(1.58*s,1.14,-1.396,1.54,2.12,.027,glass);
    for (const y of [.48,1.06,1.64,2.2]) box(1.58*s,y,-1.35,1.6,.026,.062,0x576264);
    for (const x of [.805,1.62,2.36]) {
      box(x*s,1.14,-1.335,.067,2.2,.148,dark);
      box(x*s,1.13,-1.253,.042,2.17,.018,0x465058);
    }
    box(.855*s,2.292,-1.252,1.31,.06,.235,0x625347);
    box(.855*s,2.266,-1.238,1.22,.037,.194,lamp);
  }
  box(0,2.245,-1.34,7.2,.127,.154,dark);
  box(0,2.39,-1.316,7.2,.126,.226,wood);
  box(0,2.441,-1.20,7.2,.007,.006,0xe4af83);

  // A miniature portable cassette deck, perched on the bench.
  const x = -1.037;
  box(x,.329,-1.14,.674,.046,.282,wood,.009);
  box(x,.287,-1.14,.638,.044,.235,dark);
  for (const side of [-1,1]) {
    box(x + .27*side,.14,-1.14,.026,.28,.19,dark);
    box(x + .27*side,.018,-1.14,.052,.036,.24,0x3e4c4c,.01);
  }
  box(x,.426,-1.123,.325,.149,.14,dark,.028);
  box(x,.425,-1.048,.307,.128,.016,0x90664c,.007);
  box(x,.425,-1.038,.298,.119,.014,0x354446,.006);
  box(x,.552,-1.122,.217,.014,.023,dark);
  for (const s of [-1,1]) {
    box(x+s*.102,.52,-1.122,.013,.071,.023,dark);
    const sx = x+s*.099;
    add(new THREE.TorusGeometry(.040,.006,8,32),brass,sx,.425,-1.028);
    add(new THREE.CylinderGeometry(.035,.035,.009,24),0x1e2a2e,sx,.425,-1.029).rotation.x = Math.PI/2;
    add(new THREE.TorusGeometry(.014,.004,8,24),0x536363,sx,.425,-1.021);
    box(x+s*.062,.503,-1.091,.026,.01,.023,brass);
  }
  box(x,.408,-1.03,.068,.048,.01,brass);
  box(x,.408,-1.024,.054,.031,.01,0x645144);
  box(x,.457,-1.03,.081,.009,.01,0xefca90);
  box(x,.096,-1.056,.401,.185,.215,aqua,.076);
  for (const s of [-1,1]) {
    box(x+s*.088,.099,-1.056,.019,.198,.225,0x283f42,.009);
    box(x+s*.088,.1,-.939,.021,.025,.01,brass);
  }
  return studio;
}
