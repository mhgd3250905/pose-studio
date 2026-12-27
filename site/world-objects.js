// Keep this import resolvable by Node for the CLI's GLB preflight. The browser
// import map points "three" to the same module. Load the addons only for GLBs.
import * as THREE from './vendor/three.module.min.js';

export const MAX_GLB_BYTES = 32 * 1024 * 1024;
// The handle centre is the prop origin. Its +Z points toward the thumb.
// The wrist frame is specific to the Studio Next 03 grip, not the Hub rig.
export const gripSchema = {
  sides:['left','right'], diameter:.032, length:.165, axis:'+Z',
  description:'圆柱自动套用握把尺寸。group / glb 以握把中心为原点，沿局部 Z 轴制作，单位米。自动设置对应手的 grip 手型。',
};
function gripTransform(item) {
  const sign=item.grip==='left'?1:-1;
  const position=[sign*.066851,-.028429,0];
  const axis=new THREE.Vector3(sign*.20528,.02312,1).normalize();
  const rotation=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),axis);
  if (item.type==='cylinder') rotation.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI/2));
  return {position,rotation};
}
const finishes = {
  matte:  { color: '#b1bdc9', roughness: .76 },
  metal:  { color: '#b7c4d2', roughness: .32, metalness: .54 },
  wood:   { color: '#d99b61', roughness: .62 },
  rubber: { color: '#394354', roughness: .94 },
  glass:  { color: '#9ed6e5', roughness: .13, transparent: true, opacity: .38, depthWrite: false, side: THREE.DoubleSide },
};
export const objectSchema = {
  types: ['box', 'sphere', 'cylinder', 'cone', 'plane', 'torus', 'group', 'glb'],
  materials: Object.keys(finishes),
  required: ['id', 'type'],
  position: '局部坐标 [x,y,z] 米。几何体原点为中心，GLB 保留文件原点。',
  rotation: '局部 [x,y,z] XYZ 欧拉角，单位度。',
  scale: '正数 [x,y,z]，默认 [1,1,1]。子物体继承缩放。',
  size: '缩放前外包尺寸 [x,y,z] 米，默认 [1,1,1]。圆柱/锥沿 Y，圆环在 XY，地板在 XZ 忽略 y。GLB 缺省保持原尺寸，group 用 scale。',
  color: '#RRGGBB，覆盖材质底色。GLB 默认保留自带材质。',
  parent: '父物体 id，可前向引用。与 attach 互斥。',
  attach: '骨骼名，如 rightHand。位置和旋转相对骨骼，忽略场地原点偏移。',
  grip:gripSchema,
  src: 'glb 必填 props/name.glb，自包含 GLB 2.0，最大 32 MiB。支持 Meshopt，不支持 Draco 或必需的 KTX2。',
};

const inlineData = /^data:(?:image\/(?:png|jpeg|webp|avif)|application\/(?:octet-stream|gltf-buffer));base64,/i;

// Read the same chunks as GLTFLoader, rejecting duplicate JSON/BIN chunks.
export function validateGLB(input) {
  const view = ArrayBuffer.isView(input)
    ? new DataView(input.buffer, input.byteOffset, input.byteLength) : new DataView(input);
  const length = view.byteLength;
  const u32 = offset => view.getUint32(offset, true);
  if (length > MAX_GLB_BYTES) throw new Error('GLB 超过 32 MiB');
  if (length < 20 || u32(0) !== 0x46546c67 || u32(4) !== 2 || u32(8) !== length || u32(16) !== 0x4e4f534a)
    throw new Error('GLB 2.0 文件头或长度无效');
  let json, binLength;
  for (let p = 12; p < length;) {
    if (p + 8 > length) throw new Error('GLB 数据块不完整');
    const bytes = u32(p), type = u32(p + 4);
    if (bytes % 4 || p + 8 + bytes > length) throw new Error('GLB 数据块长度无效');
    if (type === 0x4e4f534a) {
      if (p !== 12) throw new Error('GLB 重复 JSON 块');
      const chunk = new Uint8Array(view.buffer, view.byteOffset + p + 8, bytes);
      json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(chunk));
    } else if (type === 0x004e4942) {
      if (binLength !== undefined) throw new Error('GLB 重复 BIN 块');
      binLength = bytes;
    }
    p += 8 + bytes;
  }
  if (json?.asset?.version !== '2.0') throw new Error('需要 GLB 2.0');
  for (const entries of [json.buffers, json.images]) {
    if (entries === undefined) continue;
    if (!Array.isArray(entries)) throw new Error('GLB 资源列表无效');
    for (const { uri } of entries) {
      if (uri !== undefined && (typeof uri !== 'string' || !inlineData.test(uri)))
        throw new Error('只支持自包含 GLB，禁止外部资源 URI');
    }
  }
  const buffer = json.buffers?.[0];
  if (buffer && buffer.uri === undefined && (!binLength || !Number.isInteger(buffer.byteLength) || buffer.byteLength <= 0 || buffer.byteLength > binLength))
    throw new Error('GLB 内嵌数据不完整');
  if (json.extensionsUsed?.includes('KHR_draco_mesh_compression') || json.extensionsRequired?.includes('KHR_texture_basisu'))
    throw new Error('当前未安装 Draco / KTX2 解码器，请导出普通或 Meshopt 压缩的 GLB');
  if (!json.scenes?.[json.scene ?? 0] || !json.meshes?.length) throw new Error('GLB 缺少场景或网格');
}

function validateObjects(objects, bones) {
  if (!Array.isArray(objects)) throw new Error('world.objects 需要数组');
  const ids = new Map();
  for (const item of objects) {
    if (typeof item?.id !== 'string' || !item.id.trim()) throw new Error('world.objects 需要非空 id');
    const { id, type, color, material, parent, attach, src } = item;
    const fail = msg => { throw new Error('world.objects[' + id + '] ' + msg); };
    for (const field of Object.keys(item)) {
      if (!['id','type','position','rotation','scale','size','color','material','parent','attach','grip','src'].includes(field)) fail('未知字段 '+field);
    }
    if (item.grip!==undefined) {
      if (!gripSchema.sides.includes(item.grip) || !bones[item.grip+'Hand']?.isObject3D) fail('grip 需要 left 或 right');
      if (!['cylinder','group','glb'].includes(type)) fail('grip 支持 cylinder、group、glb');
      for (const key of ['position','rotation','scale','size','parent','attach']) {
        if (item[key]!==undefined) fail('grip 已固定握把尺寸和挂点，不能指定 '+key);
      }
    }
    if (type!=='glb' && src!==undefined) fail('仅 glb 可指定 src');
    if (ids.has(id)) fail('id 重复');
    ids.set(id, item);
    if (!objectSchema.types.includes(type)) fail('type 无效');
    if (material !== undefined && !objectSchema.materials.includes(material)) fail('material 无效');
    if (color !== undefined && (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color))) fail('color 需要 #RRGGBB');
    if (parent !== undefined && attach !== undefined) fail('parent 与 attach 互斥');
    if (attach !== undefined && (typeof attach !== 'string' || !Object.hasOwn(bones, attach) || !bones[attach]?.isObject3D))
      fail('attach 骨骼无效 ' + attach);
    if (type === 'glb' && (typeof src !== 'string' || !/^props\/[\w-][\w.-]*\.glb$/i.test(src))) fail('src 需要 props/name.glb');
    if (type === 'group' && item.size !== undefined) fail('group 请用 scale 设置缩放');
    for (const key of ['position', 'rotation', 'scale', 'size']) {
      const v = item[key];
      if (v === undefined) continue;
      if (!Array.isArray(v) || v.length !== 3 || ![v[0], v[1], v[2]].every(Number.isFinite))
        fail(key + ' 需要 [x,y,z] 三个有限数值');
      if ((key === 'size' || key === 'scale') && v.some((n, i) => n <= 0 && !(key === 'size' && type === 'plane' && i === 1 && n === 0)))
        fail(key + ' 需要正数');
    }
  }
  const done = new Set();
  for (const item of objects) {
    const path = new Set();
    for (let node = item; !done.has(node); node = ids.get(node.parent)) {
      if (path.has(node)) throw new Error('world.objects parent 循环引用 ' + node.id);
      path.add(node);
      if (node.parent === undefined) break;
      if (!ids.has(node.parent)) throw new Error('world.objects[' + node.id + '] parent 不存在 ' + node.parent);
    }
    for (const node of path) done.add(node);
  }
}

function geometry({ type, grip, size = [1, 1, 1] }) {
  if (grip) return new THREE.CylinderGeometry(gripSchema.diameter/2,gripSchema.diameter/2,gripSchema.length,48);
  const [x, y, z] = size;
  switch (type) {
    case 'box': return new THREE.BoxGeometry(x, y, z);
    case 'sphere': return new THREE.SphereGeometry(.5, 48, 32).scale(x, y, z);
    case 'cylinder': return new THREE.CylinderGeometry(.5, .5, y, 48).scale(x, 1, z);
    case 'cone': return new THREE.ConeGeometry(.5, y, 48).scale(x, 1, z);
    case 'torus': return new THREE.TorusGeometry(.4, .1, 20, 64).scale(x, y, z * 5);
    case 'plane': {
      const plane = new THREE.PlaneGeometry(x, z).rotateX(-Math.PI / 2);
      const vertices = plane.attributes.position;
      for (let i = 0; i < vertices.count; i++) vertices.setY(i, 0);
      return plane;
    }
  }
}

// Periodic bands + fine pores. Deterministic so rerendering a spec is stable.
function woodGrain() {
  const w = 512, h = 256, pixels = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x * 2 * Math.PI / w, v = y * 2 * Math.PI / h;
      const grain = v * 26 + 2 * Math.sin(u + v * 3) + .6 * Math.sin(2 * u - v * 5);
      const value = 218 + 15 * Math.sin(grain) + 9 * Math.sin(grain * 2) + 7 * Math.sin(x * 78.23 + y * 29.7);
      pixels.set([value + 5, value, value - 9, 255], 4 * (y * w + x));
    }
  }
  const map = new THREE.DataTexture(pixels, w, h);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export async function loadGLB(src) {
  const response = await fetch(new URL(src, import.meta.url), { mode: 'same-origin', redirect: 'error' });
  if (!response.ok) throw new Error(src + ' 加载失败 HTTP ' + response.status);
  if (Number(response.headers.get('content-length')) > MAX_GLB_BYTES) throw new Error('GLB 超过 32 MiB');
  return parseGLB(await response.arrayBuffer());
}

async function parseGLB(bytes) {
  validateGLB(bytes);
  const { GLTFLoader } = await import('./vendor/addons/GLTFLoader.js');
  const { MeshoptDecoder } = await import('./vendor/addons/meshopt_decoder.module.js');
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => {
    if (url.startsWith('blob:') || inlineData.test(url)) return url;
    throw new Error('GLB 禁止外部资源');
  });
  return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, '');
}

export async function buildObjects(objects, { bones = {}, localFiles } = {}) {
  validateObjects(objects, bones);
  const root = new THREE.Group(), nodes = new Map(), bindings = [];
  const resources = new Set(), images = new Set();
  let grain;

  function makeMaterial({ type, material = 'matte', color }) {
    const options = { ...finishes[material] };
    if (color) options.color = color;
    if (material === 'wood') options.map = grain ??= woodGrain();
    if (type === 'plane') options.side = THREE.DoubleSide;
    return new THREE.MeshStandardMaterial(options);
  }

  function collect(obj) {
    if (obj.geometry) resources.add(obj.geometry);
    if (obj.skeleton) resources.add(obj.skeleton);
    if (obj.isInstancedMesh) resources.add(obj);
    for (const mat of [obj.material].flat()) {
      if (!mat || resources.has(mat)) continue;
      resources.add(mat);
      for (const texture of Object.values(mat)) {
        if (!texture?.isTexture) continue;
        resources.add(texture);
        if (texture.image?.close) images.add(texture.image);
      }
    }
  }

  function dispose() {
    root.removeFromParent();
    root.clear();
    for (const resource of resources) resource.dispose();
    for (const image of images) image.close();
    resources.clear();
    images.clear();
    nodes.clear();
    bindings.length = 0;
  }

  const inverse = new THREE.Matrix4();
  function update() {
    root.updateWorldMatrix(true, false);
    if (bindings.length) inverse.copy(root.matrixWorld).invert();
    for (const { node, bone, local } of bindings) {
      bone.updateWorldMatrix(true, false);
      node.matrix.multiplyMatrices(inverse, bone.matrixWorld).multiply(local);
    }
    root.updateWorldMatrix(false, true);
  }

  function inspect() {
    update();
    return Array.from(nodes, ([id, node]) => {
      const position = new THREE.Vector3().setFromMatrixPosition(node.matrixWorld);
      const box = new THREE.Box3().setFromObject(node, true);
      if (box.isEmpty()) box.set(position, position);
      return { id, position: position.toArray(), min: box.min.toArray(), max: box.max.toArray(), size: box.getSize(new THREE.Vector3()).toArray() };
    });
  }

  try {
    for (const item of objects) {
      const node = new THREE.Group();
      node.name = item.id;
      if (item.grip) {
        const {position,rotation}=gripTransform(item);
        node.position.fromArray(position);
        node.quaternion.copy(rotation);
      }
      if (item.position) node.position.fromArray(item.position);
      if (item.rotation) node.rotation.set(...item.rotation.map(THREE.MathUtils.degToRad));
      if (item.scale) node.scale.fromArray(item.scale);
      node.updateMatrix();
      node.matrixAutoUpdate = false;
      nodes.set(item.id, node);
      const attach=item.grip ? item.grip+'Hand' : item.attach;
      if (attach) bindings.push({ node, bone: bones[attach], local: node.matrix.clone() });
      if (item.type === 'glb') {
        const file = localFiles?.get(item.src);
        if (file && file.size > MAX_GLB_BYTES) throw new Error('GLB 超过 32 MiB');
        const { scene, scenes, animations } = file ? await parseGLB(await file.arrayBuffer()) : await loadGLB(item.src);
        // Keep clip bindings on the original root. World props remain static.
        scene.animations = animations;
        for (const s of scenes) s.traverse(collect);
        const lights = [];
        scene.traverse(obj => {
          if (obj.isLight) lights.push(obj);
          if (obj.isMesh && item.material) {
            obj.material = makeMaterial(item);
            collect(obj);
          } else if (item.color) {
            for (const mat of [obj.material].flat()) mat?.color?.set(item.color);
          }
        });
        for (const light of lights) light.removeFromParent();
        scene.updateWorldMatrix(true, true);
        const box = new THREE.Box3().setFromObject(scene, true);
        const size = box.getSize(new THREE.Vector3());
        if (box.isEmpty() || !size.toArray().every(Number.isFinite)) throw new Error(item.src + ' 无可用几何体');
        if (item.size) {
          if (size.toArray().includes(0)) throw new Error(item.src + ' 存在零厚度，请用 scale');
          scene.scale.multiply(new THREE.Vector3(...item.size).divide(size));
        }
        node.add(scene);
      } else if (item.type !== 'group') {
        const mesh = new THREE.Mesh(geometry(item), makeMaterial(item));
        collect(mesh);
        node.add(mesh);
      }
    }
    for (const { id, parent } of objects) (nodes.get(parent) ?? root).add(nodes.get(id));
    root.traverse(o=>{
      if (o.isMesh && o.material?.depthWrite && !o.material.transparent && !o.material.alphaTest)
        o.userData.__propOccluder=true;
    });
    update();
    return { root, update, inspect, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
