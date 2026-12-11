import { BufferAttribute, Float32BufferAttribute, SkinnedMesh, Vector3 } from 'three';

const catalogUrl = new URL('./model/wardrobe/index.json', import.meta.url);
const slots = { top: { label: '上衣', region: 1 }, bottom: { label: '下装', region: 2 }, footwear: { label: '鞋', region: 3 } };
const none = Object.freeze({ id: 'none', name: '无' });

export function reportWardrobe(error = null) {
  window.dispatchEvent(new CustomEvent('pose-wardrobe', { detail: { error } }));
}

function assetUrl(file) {
  if (typeof file !== 'string' || !/^[a-z0-9_-]+\.glb$/i.test(file)) throw new Error('换装目录里的模型文件名无效');
  return new URL(file, catalogUrl).href;
}

function readCatalog(raw) {
  const body = typeof raw?.body === 'string' ? raw.body : raw?.body?.file;
  assetUrl(body);
  const choices = {}, defaults = {};
  for (const [slot, { label }] of Object.entries(slots)) {
    const entries = raw.slots?.[slot];
    if (!Array.isArray(entries) || !entries.length) throw new Error(`换装目录缺少${label}`);
    const ids = new Set([none.id]);
    choices[slot] = entries.filter(entry => entry?.id !== none.id).map(entry => {
      if (typeof entry?.id !== 'string' || !entry.id || ids.has(entry.id) || typeof entry.name !== 'string' || !entry.name.trim()) {
        throw new Error(`换装目录的${label}选项无效`);
      }
      assetUrl(entry.file);
      ids.add(entry.id);
      return Object.freeze({ id: entry.id, name: entry.name, file: entry.file });
    });
    const selected = raw.defaults?.[slot];
    if (!ids.has(selected)) throw new Error(`换装目录缺少默认${label}`);
    defaults[slot] = selected;
    choices[slot] = Object.freeze([...choices[slot], none]);
  }
  return Object.freeze({ body, slots: Object.freeze(choices), defaults: Object.freeze(defaults) });
}

function skinnedMeshes(root) {
  const meshes = [];
  root.updateMatrixWorld(true);
  root.traverse(mesh => { if (mesh.isSkinnedMesh) meshes.push(mesh); });
  return meshes;
}

const sameMatrix = (a, b) => a?.elements.every((value, i) => Math.abs(value - b?.elements[i]) <= 1e-6);

function sharesBind(source, body) {
  const a = source.skeleton, b = body.skeleton;
  return sameMatrix(source.bindMatrix, body.bindMatrix)
    && a.bones.length === b.bones.length
    && a.bones.every((bone, i) => bone.name === b.bones[i].name && sameMatrix(a.boneInverses[i], b.boneInverses[i]));
}

function bindGarment(source, body, slot, entry) {
  if (!sharesBind(source, body)) throw new Error(`「${entry.name}」与当前人体骨架不匹配`);
  const { geometry } = source;
  const count = geometry.getAttribute('position')?.count;
  const indices = geometry.getAttribute('skinIndex'), weights = geometry.getAttribute('skinWeight');
  if (!count || indices?.count !== count || weights?.count !== count || indices.itemSize !== 4 || weights.itemSize !== 4) {
    throw new Error(`「${entry.name}」缺少完整的蒙皮数据`);
  }
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 4; k++) {
      const index = indices.getComponent(i, k);
      if (index >= body.skeleton.bones.length || index < 0) throw new Error(`「${entry.name}」引用了无效骨骼`);
    }
  }
  if (!geometry.hasAttribute('_region')) {
    geometry.setAttribute('_region', new Float32BufferAttribute(new Float32Array(count).fill(slots[slot].region), 1));
  }
  if (!geometry.hasAttribute('_dqs')) geometry.setAttribute('_dqs', new Float32BufferAttribute(new Float32Array(count), 1));
  const mesh = new SkinnedMesh(geometry, source.material);
  mesh.name = `wardrobe-${slot}-${entry.id}`;
  mesh.userData.wardrobe = { slot, id: entry.id };
  // Attach each standalone mesh in the canonical rest space, using only the live
  // skeleton. No nodes from the clothing asset's armature enter the scene.
  mesh.matrix.copy(source.matrixWorld);
  mesh.matrixAutoUpdate = false;
  mesh.bind(body.skeleton, source.bindMatrix);
  return mesh;
}

// Only the covered side-chest panels, measured on the independent body's
// reconstructed torso in bind pose. Do not cut around the neck, arms or hem.
function boxTeeCoverage(body, meshes) {
  const prim = body.parser.json.extras?.wardrobeBody?.reconstructed;
  const torso = Number.isInteger(prim) && meshes.find(m => body.parser.associations.get(m)?.primitives === prim);
  if (!torso?.geometry?.index) return () => {};
  const g = torso.geometry, original = g.index, p = new Vector3();
  const covered = new Uint8Array(g.attributes.position.count);
  for (let i=0; i<covered.length; i++) {
    torso.getVertexPosition(i,p).applyMatrix4(torso.matrixWorld);
    covered[i] = Math.abs(p.x) > .082 && Math.abs(p.x) < .19 && p.y > 1.157 && p.y < 1.299;
  }
  const ix = original.array, retained = [];
  for (let i=0; i<ix.length; i+=3) {
    if (!(covered[ix[i]] && covered[ix[i+1]] && covered[ix[i+2]])) retained.push(ix[i], ix[i+1], ix[i+2]);
  }
  const dressed = new BufferAttribute(new ix.constructor(retained), 1);
  return top => g.setIndex(top === 'box-tee' ? dressed : original);
}

const WARDROBE_STORE = 'ps4-wardrobe';

function readStoredSelection(variants) {
  const q = new URLSearchParams(location.search);
  if (q.get('clean') === '1') return {};
  try {
    const raw = JSON.parse(localStorage.getItem(WARDROBE_STORE) || 'null');
    if (!raw || typeof raw !== 'object') return {};
    const out = {};
    for (const [slot, options] of Object.entries(variants)) {
      if (typeof raw[slot] === 'string' && options.has(raw[slot])) out[slot] = raw[slot];
    }
    return out;
  } catch { return {}; }
}

function saveStoredSelection(selection) {
  const q = new URLSearchParams(location.search);
  if (q.get('clean') === '1') return;
  try { localStorage.setItem(WARDROBE_STORE, JSON.stringify(selection)); } catch {}
}

function makeWardrobe(catalog, variants, onChange, coverage) {
  const selection = { ...catalog.defaults, ...readStoredSelection(variants) };
  const query = new URLSearchParams(location.search);
  for (const [slot, options] of Object.entries(variants)) {
    if (options.has(query.get(slot))) selection[slot] = query.get(slot);
    for (const [id, meshes] of options) for (const mesh of meshes) mesh.visible = id === selection[slot];
  }
  return Object.freeze({
    catalog,
    get selection() { return { ...selection }; },
    get busy() { return false; },
    async setGarment(slot, id) {
      const options = Object.hasOwn(variants, slot) && variants[slot];
      if (!options?.has(id)) throw new Error('这个选项不属于当前衣物类别');
      if (selection[slot] === id) return true;
      for (const mesh of options.get(selection[slot])) mesh.visible = false;
      for (const mesh of options.get(id)) mesh.visible = true;
      selection[slot] = id;
      saveStoredSelection(selection);
      if (slot === 'top') coverage(id);
      onChange?.();
      reportWardrobe();
      return true;
    },
  });
}

export async function prepareWardrobe({ loader, onChange }) {
  const response = await fetch(catalogUrl);
  if (!response.ok) throw new Error('暂时无法读取换装目录');
  const catalog = readCatalog(await response.json());
  const [body, ...apparel] = await Promise.all([
    loader.loadAsync(assetUrl(catalog.body)),
    ...Object.entries(catalog.slots).flatMap(([slot, entries]) => entries.filter(e => e.file).map(async entry => {
      const gltf = await loader.loadAsync(assetUrl(entry.file));
      return { gltf, slot, entry };
    })),
  ]);
  const baseMeshes = skinnedMeshes(body.scene);
  const liveMesh = baseMeshes[0];
  if (!liveMesh || baseMeshes.some(mesh => mesh.skeleton !== liveMesh.skeleton)) throw new Error('完整人体必须使用同一副骨架');
  const variants = Object.fromEntries(Object.keys(slots).map(slot => [slot, new Map([[none.id, []]])]));
  const meshCorrectives = new Map(), allMeshes = [];
  for (const { gltf, slot, entry } of apparel) {
    const sourceMeshes = skinnedMeshes(gltf.scene);
    if (!sourceMeshes.length) throw new Error(`「${entry.name}」没有可绑定的衣物网格`);
    const bound = sourceMeshes.map(source => {
      const mesh = bindGarment(source, liveMesh, slot, entry);
      const prim = gltf.parser.associations.get(source)?.primitives;
      const cfg = gltf.parser.json.extras?.wardrobe?.correctives;
      if (cfg && Number.isInteger(prim)) meshCorrectives.set(mesh, { prim, cfg });
      allMeshes.push(mesh);
      return mesh;
    });
    variants[slot].set(entry.id, bound);
  }
  const coverage = boxTeeCoverage(body, baseMeshes);
  const controller = makeWardrobe(catalog, variants, onChange, coverage);
  body.scene.add(...allMeshes);
  return { body, controller, meshCorrectives, applyCoverage: () => coverage(controller.selection.top) };
}
