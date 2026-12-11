import { BufferAttribute, Float32BufferAttribute, SkinnedMesh, Vector3 } from 'three';
import {
  TOP_COLORS,
  BOTTOM_COLORS,
  FOOTWEAR_THEMES,
  OUTFIT_LOOKS,
  DEFAULT_WARDROBE_COLORS,
  isValidSlotColor,
  normalizeSlotColor,
} from './wardrobe-palettes.js';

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
  for (let i = 0; i < covered.length; i++) {
    torso.getVertexPosition(i, p).applyMatrix4(torso.matrixWorld);
    covered[i] = Math.abs(p.x) > .082 && Math.abs(p.x) < .19 && p.y > 1.157 && p.y < 1.299;
  }
  const ix = original.array, retained = [];
  for (let i = 0; i < ix.length; i += 3) {
    if (!(covered[ix[i]] && covered[ix[i + 1]] && covered[ix[i + 2]])) retained.push(ix[i], ix[i + 1], ix[i + 2]);
  }
  const dressed = new BufferAttribute(new ix.constructor(retained), 1);
  return top => g.setIndex(top === 'box-tee' ? dressed : original);
}

const WARDROBE_STORE = 'ps4-wardrobe';
const WARDROBE_COLOR_STORE = 'ps4-wardrobe-colors';

function hasOption(catalog, slot, id) {
  return catalog.slots[slot]?.some(e => e.id === id);
}

function readStoredSelection(catalog) {
  const q = new URLSearchParams(location.search);
  if (q.get('clean') === '1') return {};
  try {
    const raw = JSON.parse(localStorage.getItem(WARDROBE_STORE) || 'null');
    if (!raw || typeof raw !== 'object') return {};
    const out = {};
    for (const slot of Object.keys(slots)) {
      if (typeof raw[slot] === 'string' && hasOption(catalog, slot, raw[slot])) out[slot] = raw[slot];
    }
    return out;
  } catch { return {}; }
}

function saveStoredSelection(selection) {
  const q = new URLSearchParams(location.search);
  if (q.get('clean') === '1') return;
  try { localStorage.setItem(WARDROBE_STORE, JSON.stringify(selection)); } catch {}
}

function readStoredColors() {
  const q = new URLSearchParams(location.search);
  if (q.get('clean') === '1') return {};
  try {
    const raw = JSON.parse(localStorage.getItem(WARDROBE_COLOR_STORE) || 'null');
    if (!raw || typeof raw !== 'object') return {};
    const out = {};
    for (const slot of Object.keys(slots)) {
      if (isValidSlotColor(slot, raw[slot])) out[slot] = normalizeSlotColor(slot, raw[slot]);
    }
    return out;
  } catch { return {}; }
}

function saveStoredColors(colors) {
  const q = new URLSearchParams(location.search);
  if (q.get('clean') === '1') return;
  try { localStorage.setItem(WARDROBE_COLOR_STORE, JSON.stringify(colors)); } catch {}
}

function extractGarmentMeshes(gltf, liveMesh, slot, entry, visible) {
  const sourceMeshes = skinnedMeshes(gltf.scene);
  if (!sourceMeshes.length) throw new Error(`「${entry.name}」没有可绑定的衣物网格`);
  const correctives = new Map();
  const cfg = gltf.parser.json.extras?.wardrobe?.correctives;
  const bound = sourceMeshes.map(source => {
    const mesh = bindGarment(source, liveMesh, slot, entry);
    mesh.visible = visible;
    const prim = gltf.parser.associations.get(source)?.primitives;
    if (cfg && Number.isInteger(prim)) correctives.set(mesh, { prim, cfg });
    return mesh;
  });
  return { bound, correctives };
}

async function fetchBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.arrayBuffer();
}

function disposeGltfScene(scene) {
  scene?.traverse?.(o => {
    o.geometry?.dispose?.();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) m?.dispose?.();
  });
}

function disposeMeshes(meshes) {
  for (const mesh of meshes || []) {
    mesh.removeFromParent();
    for (const child of mesh.children.slice()) {
      if (child.userData?.__outline) mesh.remove(child);
    }
    const geom = mesh.geometry;
    if (geom) {
      if (geom.morphAttributes) {
        delete geom.morphAttributes.position;
        delete geom.morphAttributes.normal;
      }
      geom.morphTargetsRelative = false;
      geom.dispose?.();
    }
    mesh.morphTargetInfluences = undefined;
    mesh.morphTargetDictionary = undefined;
    if (mesh.material && !Array.isArray(mesh.material)) {
      mesh.material.dispose?.();
    }
  }
}

function makeWardrobe({ catalog, selection, colors, variants, body, liveMesh, loader, onChange, onGarmentLoaded, onGarmentUnloaded, onColorChange, coverage }) {
  const entryMap = Object.fromEntries(Object.keys(slots).map(slot => [
    slot,
    new Map(catalog.slots[slot].map(e => [e.id, e])),
  ]));
  let loadingCount = 0;
  let lookSeq = 0;
  let parseChain = Promise.resolve();
  const slotSeq = { top: 0, bottom: 0, footwear: 0 };

  function evictSlot(slot, prevId) {
    if (!prevId || prevId === none.id) return;
    const prevMeshes = variants[slot].get(prevId);
    variants[slot].delete(prevId);
    if (!prevMeshes?.length) return;
    onGarmentUnloaded?.({ slot, id: prevId, meshes: prevMeshes });
    disposeMeshes(prevMeshes);
  }

  function applyColorValue(slot, value) {
    if (!Object.hasOwn(slots, slot)) throw new Error('无效的换装槽位');
    if (!isValidSlotColor(slot, value)) throw new Error(`无效的${slots[slot].label}配色: ${value}`);
    const next = normalizeSlotColor(slot, value);
    if (colors[slot] === next) return false;
    colors[slot] = next;
    return true;
  }

  return Object.freeze({
    catalog,
    palettes: Object.freeze({
      top: TOP_COLORS,
      bottom: BOTTOM_COLORS,
      footwear: FOOTWEAR_THEMES,
      looks: OUTFIT_LOOKS,
    }),
    get selection() { return { ...selection }; },
    get colors() { return { ...colors }; },
    get busy() { return loadingCount > 0; },
    async setGarment(slot, id) {
      const slotMap = Object.hasOwn(entryMap, slot) && entryMap[slot];
      if (!slotMap?.has(id)) throw new Error('这个选项不属于当前衣物类别');
      const mySeq = ++slotSeq[slot];
      if (selection[slot] === id) return true;
      if (id === none.id) {
        evictSlot(slot, selection[slot]);
        selection[slot] = none.id;
        saveStoredSelection(selection);
        if (slot === 'top') coverage(none.id);
        onChange?.();
        reportWardrobe();
        return true;
      }
      const entry = entryMap[slot].get(id);
      if (!entry?.file) throw new Error('这个选项不属于当前衣物类别');

      loadingCount++;
      reportWardrobe();
      try {
        const buf = await fetchBuffer(assetUrl(entry.file));
        if (slotSeq[slot] !== mySeq) return false;
        const job = parseChain.then(async () => {
          if (slotSeq[slot] !== mySeq) return false;
          const prevId = selection[slot];
          evictSlot(slot, prevId);
          let gltf;
          try {
            gltf = await loader.parseAsync(buf, '');
          } catch (err) {
            if (prevId && prevId !== none.id) {
              selection[slot] = none.id;
              if (slot === 'top') coverage(none.id);
              onChange?.();
              reportWardrobe();
            }
            throw err;
          }
          if (slotSeq[slot] !== mySeq) {
            disposeGltfScene(gltf.scene);
            return false;
          }
          const { bound, correctives } = extractGarmentMeshes(gltf, liveMesh, slot, entry, true);
          body.scene.add(...bound);
          variants[slot].set(id, bound);
          selection[slot] = id;
          await onGarmentLoaded?.({ slot, id, meshes: bound, correctives });
          saveStoredSelection(selection);
          if (slot === 'top') coverage(id);
          onChange?.();
          reportWardrobe();
          return true;
        });
        parseChain = job.catch(() => {});
        return await job;
      } finally {
        loadingCount = Math.max(0, loadingCount - 1);
        reportWardrobe();
      }
    },
    setColor(slot, value) {
      const changed = applyColorValue(slot, value);
      if (!changed) return true;
      saveStoredColors(colors);
      onColorChange?.({ ...colors });
      reportWardrobe();
      return true;
    },
    async applyLook(lookId) {
      const look = OUTFIT_LOOKS.find(l => l.id === lookId);
      if (!look) throw new Error(`未知搭配预设: ${lookId}`);
      const myLook = ++lookSeq;
      let colorChanged = false;
      for (const slot of Object.keys(slots)) {
        if (look.colors?.[slot] && applyColorValue(slot, look.colors[slot])) colorChanged = true;
      }
      if (colorChanged) {
        saveStoredColors(colors);
        onColorChange?.({ ...colors });
      }
      for (const slot of Object.keys(slots)) {
        const targetId = look[slot];
        const entry = entryMap[slot].get(targetId);
        if (entry?.file && selection[slot] !== targetId) {
          fetch(assetUrl(entry.file)).catch(() => {});
        }
      }
      for (const slot of Object.keys(slots)) {
        if (lookSeq !== myLook) break;
        await this.setGarment(slot, look[slot]);
      }
      reportWardrobe();
      return { selection: { ...selection }, colors: { ...colors } };
    },
  });
}

export async function prepareWardrobe({ loader, onChange, onGarmentLoaded, onGarmentUnloaded, onColorChange }) {
  const response = await fetch(catalogUrl);
  if (!response.ok) throw new Error('暂时无法读取换装目录');
  const catalog = readCatalog(await response.json());

  const query = new URLSearchParams(location.search);
  const selection = { ...catalog.defaults, ...readStoredSelection(catalog) };
  for (const slot of Object.keys(slots)) {
    const qVal = query.get(slot);
    if (qVal && hasOption(catalog, slot, qVal)) selection[slot] = qVal;
  }

  const colors = { ...DEFAULT_WARDROBE_COLORS, ...readStoredColors() };
  for (const [slot, qKey] of [['top', 'topc'], ['bottom', 'botc'], ['footwear', 'shoec']]) {
    const qVal = query.get(qKey);
    if (qVal && isValidSlotColor(slot, qVal)) colors[slot] = normalizeSlotColor(slot, qVal);
  }

  const initialRequests = Object.keys(slots).map(slot => {
    const id = selection[slot];
    const entry = catalog.slots[slot].find(e => e.id === id);
    return entry?.file ? { slot, entry } : null;
  }).filter(Boolean);

  const [bodyBuf, ...apparelBufs] = await Promise.all([
    fetchBuffer(assetUrl(catalog.body)),
    ...initialRequests.map(async ({ slot, entry }) => ({
      buf: await fetchBuffer(assetUrl(entry.file)),
      slot,
      entry,
    })),
  ]);

  const body = await loader.parseAsync(bodyBuf, '');
  const initialApparel = [];
  for (const { buf, slot, entry } of apparelBufs) {
    initialApparel.push({
      gltf: await loader.parseAsync(buf, ''),
      slot,
      entry,
    });
  }

  const baseMeshes = skinnedMeshes(body.scene);
  const liveMesh = baseMeshes[0];
  if (!liveMesh || baseMeshes.some(mesh => mesh.skeleton !== liveMesh.skeleton)) throw new Error('完整人体必须使用同一副骨架');

  const variants = Object.fromEntries(Object.keys(slots).map(slot => [slot, new Map([[none.id, []]])]));
  const meshCorrectives = new Map(), initialMeshes = [];
  for (const { gltf, slot, entry } of initialApparel) {
    const { bound, correctives } = extractGarmentMeshes(gltf, liveMesh, slot, entry, true);
    for (const [mesh, corr] of correctives) meshCorrectives.set(mesh, corr);
    initialMeshes.push(...bound);
    variants[slot].set(entry.id, bound);
  }

  const coverage = boxTeeCoverage(body, baseMeshes);
  body.scene.add(...initialMeshes);
  const controller = makeWardrobe({
    catalog,
    selection,
    colors,
    variants,
    body,
    liveMesh,
    loader,
    onChange,
    onGarmentLoaded,
    onGarmentUnloaded,
    onColorChange,
    coverage,
  });

  return { body, controller, meshCorrectives, applyCoverage: () => coverage(controller.selection.top) };
}
