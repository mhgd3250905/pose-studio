import { BufferAttribute, Float32BufferAttribute, SkinnedMesh, Vector3 } from 'three';
import { localStorage, isNextStudio } from './studio-state.js';
import {
  TOP_COLORS,
  BOTTOM_COLORS,
  FOOTWEAR_THEMES,
  OUTFIT_LOOKS,
  NEXT3_LOOKS,
  DEFAULT_WARDROBE_COLORS,
  isValidSlotColor,
  normalizeSlotColor,
} from './wardrobe-palettes.js?v=next3';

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

const nextCuts = new Set(['tank', 'box-tee', 'shorts', 'barrel-pants']);
const nextAssets = { next: 'body-next.glb', next2: 'body-next2.glb', next3: 'body-next3.glb', next4: 'body-next4.glb' };
function garmentUrl(catalog, entry) {
  if (entry.fit === 'next3') return new URL(`next3/${entry.file}`, catalogUrl).href;
  // Next 03 retains the older samples alongside its dedicated cuts.
  if ((catalog.body === nextAssets.next2 || catalog.body === nextAssets.next3) &&
      (nextCuts.has(entry.id) || entry.id === 'low-sneakers')) {
    return new URL(`next2/${entry.id}.glb`, catalogUrl).href;
  }
  return catalog.body === nextAssets.next && nextCuts.has(entry.id)
    ? new URL(`next/${entry.id}.glb`, catalogUrl).href : assetUrl(entry.file);
}

async function fetchGarment(catalog, entry, retry = false, signal) {
  const url = garmentUrl(catalog, entry);
  if (catalog.transfer) {
    const [res,codec]=await Promise.all([
      fetch(url.replace(/\.glb$/,'.bin'),{cache:retry?'reload':'default',signal}),
      import('./body-transfer.js'),
    ]);
    if (!res.ok) throw new Error('HTTP '+res.status);
    return codec.restoreBody(await res.arrayBuffer(),true);
  }
  const res = await fetch(url, { cache: retry ? 'reload' : 'default', signal });
  // A partial preview may have the body before all four cuts are available.
  if (entry.fit !== 'next3' && url !== assetUrl(entry.file) &&
      (res.status === 404 || res.headers.get('content-type')?.includes('text/html'))) {
    return fetchBuffer(assetUrl(entry.file), signal);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.arrayBuffer();
}

function readCatalog(raw,transfer) {
  const body = typeof raw?.body === 'string' ? raw.body : raw?.body?.file;
  assetUrl(body);
  const choices = {}, defaults = {};
  for (const [slot, { label }] of Object.entries(slots)) {
    const entries = raw.slots?.[slot];
    if (!Array.isArray(entries) || !entries.length) throw new Error(`换装目录缺少${label}`);
    const dedicated = body === nextAssets.next3 ? raw.next3?.[slot] ?? [] : [];
    const ids = new Set([none.id]);
    choices[slot] = [...dedicated, ...entries].filter(entry => entry?.id !== none.id).map(entry => {
      if (typeof entry?.id !== 'string' || !entry.id || ids.has(entry.id) || typeof entry.name !== 'string' || !entry.name.trim()) {
        throw new Error(`换装目录的${label}选项无效`);
      }
      assetUrl(entry.file);
      ids.add(entry.id);
      const cut = { id: entry.id, name: entry.name, file: entry.file };
      if (dedicated.includes(entry)) cut.fit = 'next3';
      if (entry.fullBody) cut.fullBody = true;
      return Object.freeze(cut);
    });
    const preferred = NEXT3_LOOKS[0][slot];
    const selected = dedicated.length && ids.has(preferred) ? preferred : raw.defaults?.[slot];
    if (!ids.has(selected)) throw new Error(`换装目录缺少默认${label}`);
    defaults[slot] = selected;
    choices[slot] = Object.freeze([...choices[slot], none]);
  }
  return Object.freeze({ body, slots: Object.freeze(choices), defaults: Object.freeze(defaults), transfer });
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
  const bInverses = b.userData?.canonicalBoneInverses || b.boneInverses;
  return sameMatrix(source.bindMatrix, body.bindMatrix)
    && a.bones.length === b.bones.length
    && a.bones.every((bone, i) => bone.name === b.bones[i].name && sameMatrix(a.boneInverses[i], bInverses[i]));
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
  return makeGarmentMesh(body, geometry, source.material, source.matrixWorld, source.bindMatrix, {
    slot, id: entry.id, ...(entry.fullBody ? { fullBody: true } : {}),
  });
}

function makeGarmentMesh(body, geometry, material, matrix, bindMatrix, wardrobe) {
  const mesh = new SkinnedMesh(geometry, material);
  mesh.name = `wardrobe-${wardrobe.slot}-${wardrobe.id}`;
  mesh.userData.wardrobe = wardrobe;
  // Attach each standalone mesh in the canonical rest space, using only the live
  // skeleton. No nodes from the clothing asset's armature enter the scene.
  mesh.matrix.copy(matrix);
  mesh.matrixAutoUpdate = false;
  mesh.bind(body.skeleton, bindMatrix);
  return mesh;
}

const ease = t => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

const TOP_COVERAGE = {
  'fitted-tee': { sleeveX: 0.293, hemY: 0.972, waistCutY: 1.007, frontDrop: 0.060, backDrop: 0.026 },
  'fitted-tank': { hemY: 0.972, waistCutY: 1.007, frontDrop: 0.111, backDrop: 0.052, armholeY: 1.243 },
  'fitted-long': { sleeveX: 0.610, hemY: 0.972, waistCutY: 1.007, frontDrop: 0.060, backDrop: 0.026 },
  'puffer-jacket': { sleeveX: 0.610, hemY: 0.948, waistCutY: 0.990, frontDrop: 0.015, backDrop: 0.012 },
  'oversized-long': { sleeveX: 0.610, hemY: 0.900, waistCutY: 0.955, frontDrop: 0.056, backDrop: 0.024 },
  jumpsuit: { fullBody: true, sleeveX: 0.610, hemY: 0.115, legY: 0.142, waistCutY: 99, frontDrop: 0.016, backDrop: 0.014 },
  tank: { sleeveX: 0, hemY: 0.967, waistCutY: 1.008, frontDrop: 0.088, backDrop: 0.048, tank: true },
  tee: { sleeveX: 0.278, hemY: 0.979, waistCutY: 1.012, frontDrop: 0.066, backDrop: 0.020 },
  'box-tee': { sleeveX: 0.370, hemY: 0.984, waistCutY: 1.012, frontDrop: 0.064, backDrop: 0.020 },
  raglan: { sleeveX: 0.460, hemY: 0.954, waistCutY: 1.006, frontDrop: 0.068, backDrop: 0.020 },
  sweatshirt: { sleeveX: 0.590, hemY: 0.973, waistCutY: 1.010, frontDrop: 0.064, backDrop: 0.020 },
  jacket: { sleeveX: 0.590, hemY: 0.967, waistCutY: 1.010, frontDrop: 0.066, backDrop: 0.020 },
};
const TOP_FALLBACK = { sleeveX: 0.270, hemY: 0.980, waistCutY: 1.012, frontDrop: 0.066, backDrop: 0.020 };

const BOTTOM_COVERAGE = {
  'loose-pants': { legY: 0.147 },
  'parachute-pants': { legY: 0.115 },
  'baggy-denim': { legY: 0.115 },
  'loose-shorts': { legY: 0.641 },
  shorts: { legY: 0.582 },
  'barrel-pants': { legY: 0.218 },
  joggers: { legY: 0.172, bootCutY: 0.205 },
  'cargo-pants': { legY: 0.172 },
  'denim-pants': { legY: 0.175 },
  'track-pants': { legY: 0.122 },
  'wide-pants': { legY: 0.122 },
};
const BOTTOM_FALLBACK = { legY: 0.580 };

const FOOTWEAR_COVERAGE = {
  'flow-shoes': { topY: 0.078, vampY: 0.092 },
  'retro-runner': { topY: 0.076, vampY: 0.088 },
  'court-af': { topY: 0.082, vampY: 0.095 },
  'shell-toe': { topY: 0.078, vampY: 0.092 },
  'low-sneakers': { topY: 0.082, vampY: 0.096 },
  'chunky-runners': { topY: 0.098, vampY: 0.112 },
  'high-tops': { topY: 0.130, vampY: 0.140 },
  boots: { topY: 0.198, vampY: 0.205 },
};
const FOOTWEAR_FALLBACK = { topY: 0.080, vampY: 0.094 };

function specFor(map, fallback, id) {
  if (!id || id === none.id) return null;
  return map[id] || fallback;
}

// Masks skin triangles deeply covered by active garments plus buried waistband/boot-cuff
// bottom overlaps via reusable index buffers (0 extra GPU allocation per switch, ?bodymask=0 disables).
function createCoverageMasker(body, meshes, variants, fixed = false) {
  const enabled = fixed || new URLSearchParams(location.search).get('bodymask') !== '0';
  const p = new Vector3();
  const bodyParts = [];
  const sk = meshes[0]?.skeleton;
  body.scene.updateMatrixWorld(true);
  const restSkinMats = sk
    ? sk.bones.map((b, bi) => b.matrixWorld.clone().multiply(sk.boneInverses[bi]))
    : [];

  for (const mesh of meshes) {
    const prim = body.parser.associations.get(mesh)?.primitives;
    if (prim !== 0 && prim !== 1) continue;
    const g = mesh.geometry, original = g?.index, posAttr = g?.attributes?.position;
    if (!original || !posAttr) continue;
    const count = posAttr.count;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld);
      pos[3 * i] = p.x;
      pos[3 * i + 1] = p.y;
      pos[3 * i + 2] = p.z;
    }
    const maskedArray = new original.array.constructor(original.array.length);
    const maskedAttr = new BufferAttribute(maskedArray, 1);
    mesh.userData.__origIndex = original;
    bodyParts.push({
      prim,
      geometry: g,
      original,
      raw: original.array,
      maskedArray,
      maskedAttr,
      pos,
      count,
      covered: new Uint8Array(count),
      culled: 0,
      total: original.array.length / 3,
    });
  }

  let lastBottom = { culled: 0, total: 0 };

  function ensureBottomCache(mesh) {
    if (mesh.userData.__maskCache) return mesh.userData.__maskCache;
    const g = mesh.geometry, original = g?.index, posAttr = g?.attributes?.position;
    if (!original || !posAttr) return null;
    const skIdx = g.attributes.skinIndex, skWt = g.attributes.skinWeight;
    const count = posAttr.count;
    const posY = new Float32Array(count);
    const bindV = new Vector3(), tmpV = new Vector3(), accV = new Vector3();
    for (let i = 0; i < count; i++) {
      bindV.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.bindMatrix);
      accV.set(0, 0, 0);
      if (skIdx && skWt && restSkinMats.length) {
        for (let k = 0; k < 4; k++) {
          const wk = skWt.getComponent(i, k);
          if (wk <= 0) continue;
          accV.addScaledVector(tmpV.copy(bindV).applyMatrix4(restSkinMats[skIdx.getComponent(i, k)]), wk);
        }
      } else {
        accV.copy(bindV);
      }
      accV.applyMatrix4(mesh.bindMatrixInverse).applyMatrix4(mesh.matrix);
      posY[i] = accV.y;
    }
    const maskedArray = new original.array.constructor(original.array.length);
    const cache = {
      original,
      raw: original.array,
      maskedArray,
      maskedAttr: new BufferAttribute(maskedArray, 1),
      posY,
      count,
      covered: new Uint8Array(count),
    };
    mesh.userData.__maskCache = cache;
    return cache;
  }

  function apply(selection = {}) {
    const topSpec = enabled ? specFor(TOP_COVERAGE, TOP_FALLBACK, selection.top) : null;
    const botSpec = enabled ? specFor(BOTTOM_COVERAGE, BOTTOM_FALLBACK, selection.bottom) : null;
    const legY = variants.bottom.get(selection.bottom)?.[0]?.userData.wardrobe.legY ?? botSpec?.legY;
    const shoeSpec = enabled ? specFor(FOOTWEAR_COVERAGE, FOOTWEAR_FALLBACK, selection.footwear) : null;
    const bridgeWaist = !!(topSpec && (botSpec || topSpec.fullBody));
    const bridgeAnkle = !!(botSpec && shoeSpec && botSpec.legY <= shoeSpec.topY + 0.055);
    const bridgeSuitAnkle = !!(topSpec?.fullBody && shoeSpec && topSpec.legY <= shoeSpec.topY + 0.068);

    for (const part of bodyParts) {
      const { prim, geometry, original, raw, maskedArray, maskedAttr, pos, count, covered } = part;
      const mayCover = enabled && (prim === 0 ? !!topSpec : !!(topSpec || botSpec || shoeSpec));
      if (!mayCover) {
        if (geometry.index !== original) geometry.setIndex(original);
        geometry.setDrawRange(0, Infinity);
        part.culled = 0;
        continue;
      }

      for (let i = 0; i < count; i++) {
        const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2], ax = Math.abs(x);
        let hit = false;
        if (topSpec) {
          const minY = bridgeWaist ? 0.94 : topSpec.hemY + 0.032;
          if (y >= minY && y <= 1.452) {
            const dz = z + 0.005, r = Math.hypot(x, dz) || 1e-5, cv = dz / r;
            const yRim = 1.456
              - topSpec.frontDrop * Math.pow(Math.max(0, cv), 1.85)
              - topSpec.backDrop * Math.pow(Math.max(0, -cv), 1.85);
            if (topSpec.armholeY) {
              // Taper inside the low armhole before reaching the exposed
              // side of the ribs. Leave skin under both edges of each strap.
              const armX = 0.101 + 0.066 * (1 - ease((y - topSpec.armholeY + 0.046) / 0.055));
              hit = ax < armX && y < yRim - 0.026;
            } else if (topSpec.tank) {
              if (y < yRim - 0.026) {
                const armX = 0.160 + 0.072 * (1 - ease((y - 1.245) / 0.135)) - 0.012 * ease((z + 0.014) / 0.085);
                if (ax < armX - 0.026) hit = true;
              }
            } else {
              const belowCollar = y < yRim - 0.024 || (Math.hypot(x / 0.118, dz / 0.115) > 1.0 && y < 1.448);
              if (belowCollar && ax < topSpec.sleeveX) hit = true;
            }
          }
        }
        if (!hit && topSpec?.fullBody) {
          const minY = bridgeSuitAnkle ? 0.0 : topSpec.legY;
          if (y >= minY && y <= 1.05 && ax < 0.22) hit = true;
        }
        if (!hit && botSpec) {
          const maxY = bridgeWaist ? 1.05 : 0.985;
          const minY = bridgeAnkle ? 0.0 : legY;
          if (y >= minY && y <= maxY && ax < 0.22) hit = true;
        }
        if (!hit && shoeSpec) {
          if (y < shoeSpec.topY || (y < shoeSpec.vampY && z > 0.025)) hit = true;
        }
        covered[i] = hit ? 1 : 0;
      }

      let out = 0;
      for (let i = 0; i < raw.length; i += 3) {
        const a = raw[i], b = raw[i + 1], c = raw[i + 2];
        if (covered[a] && covered[b] && covered[c]) continue;
        maskedArray[out++] = a;
        maskedArray[out++] = b;
        maskedArray[out++] = c;
      }
      if (out === raw.length) {
        if (geometry.index !== original) geometry.setIndex(original);
        geometry.setDrawRange(0, Infinity);
        part.culled = 0;
      } else {
        maskedAttr.needsUpdate = true;
        if (geometry.index !== maskedAttr) geometry.setIndex(maskedAttr);
        geometry.setDrawRange(0, out);
        part.culled = (raw.length - out) / 3;
      }
    }

    let botCulled = 0, botTotal = 0;
    const botMeshes = selection.bottom && selection.bottom !== none.id ? variants.bottom.get(selection.bottom) : null;
    if (botMeshes?.length) {
      const hasWaistMask = !!(enabled && topSpec);
      const bootCutY = enabled && selection.footwear === 'boots' && botSpec?.bootCutY ? botSpec.bootCutY : -1;
      for (const mesh of botMeshes) {
        const cache = ensureBottomCache(mesh);
        if (!cache) continue;
        const g = mesh.geometry;
        const triTotal = cache.raw.length / 3;
        botTotal += triTotal;
        if (!hasWaistMask && bootCutY < 0) {
          if (g.index !== cache.original) g.setIndex(cache.original);
          g.setDrawRange(0, Infinity);
          continue;
        }
        const { posY, covered, raw, maskedArray, maskedAttr, count } = cache;
        const waistCutY = topSpec?.waistCutY ?? 99;
        for (let i = 0; i < count; i++) {
          const y = posY[i];
          covered[i] = ((hasWaistMask && y > waistCutY) || (bootCutY >= 0 && y < bootCutY)) ? 1 : 0;
        }
        let out = 0;
        for (let i = 0; i < raw.length; i += 3) {
          const a = raw[i], b = raw[i + 1], c = raw[i + 2];
          if (covered[a] && covered[b] && covered[c]) continue;
          maskedArray[out++] = a;
          maskedArray[out++] = b;
          maskedArray[out++] = c;
        }
        if (out === raw.length) {
          if (g.index !== cache.original) g.setIndex(cache.original);
          g.setDrawRange(0, Infinity);
        } else {
          maskedAttr.needsUpdate = true;
          if (g.index !== maskedAttr) g.setIndex(maskedAttr);
          g.setDrawRange(0, out);
          botCulled += (raw.length - out) / 3;
        }
      }
    }
    lastBottom = { culled: botCulled, total: botTotal };
  }

  return {
    apply,
    stats: () => ({
      enabled,
      body: bodyParts.map(({ prim, culled, total }) => ({ prim, culled, total })),
      bottom: { ...lastBottom },
    }),
  };
}

const WARDROBE_STORE = 'ps4-wardrobe';
const WARDROBE_COLOR_STORE = 'ps4-wardrobe-colors';

function hasOption(catalog, slot, id) {
  return catalog.slots[slot]?.some(e => e.id === id);
}

// Keep legacy slots at the top level so r3 settings and the reset button
// still work. Next 03 has its own garments and colours in the same keys.
function storedValues(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch { return {}; }
}

function readStored(catalog, key) {
  if (new URLSearchParams(location.search).get('clean') === '1') return {};
  const stored = storedValues(key);
  const values = catalog.body === nextAssets.next3 ? stored.next3 : stored;
  const out = {};
  for (const slot of Object.keys(slots)) {
    const value = values?.[slot];
    if (typeof value !== 'string') continue;
    if (key === WARDROBE_COLOR_STORE) {
      if (isValidSlotColor(slot, value)) out[slot] = normalizeSlotColor(slot, value);
    } else if (hasOption(catalog, slot, value)) out[slot] = value;
  }
  return out;
}

function saveStored(catalog, key, values) {
  if (new URLSearchParams(location.search).get('clean') === '1') return;
  const stored = storedValues(key);
  if (catalog.body === nextAssets.next3) stored.next3 = values;
  else Object.assign(stored, values);
  try { localStorage.setItem(key, JSON.stringify(stored)); } catch {}
}

function extractGarmentMeshes(gltf, liveMesh, slot, entry) {
  const sourceMeshes = skinnedMeshes(gltf.scene);
  if (!sourceMeshes.length) throw new Error(`「${entry.name}」没有可绑定的衣物网格`);
  const correctives = new Map();
  const meta = gltf.parser.json.extras?.wardrobe;
  if (entry.fit === 'next3' && (meta?.fit !== entry.fit || meta.id !== entry.id || meta.slot !== slot)) {
    throw new Error(`「${entry.name}」与 Next 03 服装目录不匹配`);
  }
  const cfg = meta?.correctives;
  const bound = sourceMeshes.map(source => {
    const mesh = bindGarment(source, liveMesh, slot, entry);
    if (meta?.fit === 'next' || meta?.fit === 'next2' || meta?.fit === 'next3') {
      mesh.userData.wardrobe.fit = meta.fit;
      if (slot === 'bottom' && Number.isFinite(meta.legY)) mesh.userData.wardrobe.legY = meta.legY;
    }
    const prim = gltf.parser.associations.get(source)?.primitives;
    if (cfg && Number.isInteger(prim)) correctives.set(mesh, { prim, cfg });
    return mesh;
  });
  return { bound, correctives };
}

async function fetchBuffer(url, signal) {
  const res = await fetch(url, { signal });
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
    mesh.userData.__maskCache = null;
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
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) m?.dispose?.();
  }
}

// Per-body LRU. Keep only validated Next 03 CPU templates, never the GLTF
// parser, armature, renderer meshes or runtime picking / mask attributes.
function createGarmentCache() {
  const limit = 5 * 1024 * 1024, items = new Map();
  let used = 0;
  function drop(entry) {
    const item = items.get(entry);
    if (!item) return;
    items.delete(entry);
    used -= item.bytes;
    for (const part of item.parts) {
      part.geometry.dispose();
      part.material.dispose();
    }
  }
  function remember(entry, { bound, correctives }) {
    if (entry.fit !== 'next3' || correctives.size) return;
    let bytes = 0;
    for (const { geometry, material } of bound) {
      if (Object.keys(geometry.morphAttributes).length || Array.isArray(material) ||
          Object.values(material).some(v => v?.isTexture)) return;
      for (const attr of [geometry.index, ...Object.values(geometry.attributes)]) {
        if (!attr) continue;
        if (attr.isInterleavedBufferAttribute) return;
        bytes += attr.array.byteLength;
      }
    }
    if (bytes > limit) return;
    drop(entry);
    while (items.size >= 6 || used + bytes > limit) drop(items.keys().next().value);
    const parts = bound.map(m => ({
      geometry: m.geometry.clone(), material: m.material.clone(), wardrobe: { ...m.userData.wardrobe },
      matrix: m.matrix.clone(), bindMatrix: m.bindMatrix.clone(),
    }));
    items.set(entry, { parts, bytes });
    used += bytes;
  }
  function get(entry) {
    const item = items.get(entry);
    if (!item) return null;
    items.delete(entry);
    items.set(entry, item);
    return item.parts;
  }
  return { get, remember, drop };
}

function instantiateGarment(parts, body) {
  const bound = parts.map(p => makeGarmentMesh(body, p.geometry.clone(), p.material.clone(),
    p.matrix, p.bindMatrix, { ...p.wardrobe }));
  return { bound, correctives: new Map() };
}

async function parseGarment(loader, buf, liveMesh, slot, entry, cache, signal) {
  const gltf = await loader.parseAsync(buf, '');
  try {
    const garment = extractGarmentMeshes(gltf, liveMesh, slot, entry);
    if (!signal?.aborted) cache?.remember(entry, garment);
    return garment;
  } catch (error) {
    disposeGltfScene(gltf.scene);
    throw error;
  }
}

function makeWardrobe({ catalog, selection, colors, variants, failures, body, liveMesh, loader, cache, meshCorrectives, onChange, onGarmentLoaded, onGarmentUnloaded, onColorChange, coverage, deferInitial }) {
  const entryMap = Object.fromEntries(Object.keys(slots).map(slot => [
    slot,
    new Map(catalog.slots[slot].map(e => [e.id, e])),
  ]));
  // Avoid offering presets for files absent from a stale or partial catalog.
  const presets = catalog.body === nextAssets.next3 ? NEXT3_LOOKS : OUTFIT_LOOKS;
  const looks = Object.freeze(presets.filter(look => Object.keys(slots).every(slot => entryMap[slot].has(look[slot]))));
  let loadingCount = 0;
  let inspect = deferInitial;
  let deferred = deferInitial, restoring = null, wantOutfit = false;
  function updateCoverage() {
    for (const slot of Object.keys(slots)) {
      const garments = variants[slot].get(selection[slot]);
      for (const m of garments || []) m.visible = !inspect;
    }
    coverage.apply(inspect ? {} : selection);
  }
  let parseChain = Promise.resolve();
  const pending = new Map();

  function showInspection(value) {
    inspect = value;
    updateCoverage();
    onChange?.();
    reportWardrobe();
  }

  // Keep the complete body visible until every selected piece is bound. A
  // changed selection supersedes that slot, a failed restore can be retried.
  async function restoreSelection(controller) {
    await Promise.resolve(); // The same UI click can also select a different garment.
    while (wantOutfit) {
      const missing = Object.entries(selection).filter(([slot, id]) => !variants[slot].has(id));
      if (!missing.length) {
        deferred = false;
        showInspection(false);
        return true;
      }
      const results = await Promise.allSettled(missing.map(([slot, id]) => controller.setGarment(slot, id, true)));
      for (const [i, result] of results.entries()) {
        const [slot, id] = missing[i];
        if (wantOutfit && selection[slot] === id && result.status === 'rejected') throw result.reason;
      }
    }
    return false;
  }

  function releaseGarment(slot, id, meshes) {
    for (const mesh of meshes) meshCorrectives.delete(mesh);
    try {
      onGarmentUnloaded?.({ slot, id, meshes });
    } catch (error) {
      console.warn('Garment cleanup failed', id, error);
    } finally {
      disposeMeshes(meshes);
    }
  }

  function evictSlot(slot, prevId) {
    if (!prevId || prevId === none.id) return;
    const prevMeshes = variants[slot].get(prevId);
    variants[slot].delete(prevId);
    if (prevMeshes?.length) releaseGarment(slot, prevId, prevMeshes);
  }

  async function replaceGarment(slot, entry, restoringSlot, retry, signal) {
    const { id } = entry;
    try {
      if (signal.aborted) return false;
      const parts = !retry && cache?.get(entry);
      const buf = parts ? null : await fetchGarment(catalog, entry, retry, signal);
      if (signal.aborted) return false;
      const job = parseChain.then(async () => {
        if (signal.aborted) return false;
        // Keep the old mesh and mask in place until its replacement has
        // been registered. The outline pass needs a visible mesh at setup.
        const { bound, correctives } = parts ? instantiateGarment(parts, liveMesh)
          : await parseGarment(loader, buf, liveMesh, slot, entry, cache, signal);
        if (signal.aborted) {
          disposeMeshes(bound);
          return false;
        }
        body.scene.add(...bound);
        try {
          await onGarmentLoaded?.({ slot, id, meshes: bound, correctives });
        } catch (err) {
          releaseGarment(slot, id, bound);
          throw err;
        }
        if (signal.aborted) {
          releaseGarment(slot, id, bound);
          return false;
        }
        evictSlot(slot, selection[slot]);
        variants[slot].set(id, bound);
        selection[slot] = id;
        if (slot === 'top' && entry.fullBody && !restoringSlot) {
          const pendBot = pending.get('bottom');
          if (pendBot && pendBot.id !== none.id) {
            pendBot.controller.abort();
            pending.delete('bottom');
          }
          if (selection.bottom !== none.id) {
            evictSlot('bottom', selection.bottom);
            selection.bottom = none.id;
          }
        }
        if (!restoringSlot) saveStored(catalog, WARDROBE_STORE, selection);
        updateCoverage();
        onChange?.();
        reportWardrobe();
        return true;
      });
      parseChain = job.catch(() => {});
      return await job;
    } catch (error) {
      if (signal.aborted) return false;
      cache?.drop(entry);
      failures.set(slot, entry);
      console.warn('Garment change failed', id, error);
      throw error;
    } finally {
      if (!signal.aborted) pending.delete(slot);
      loadingCount--;
      reportWardrobe();
    }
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
      looks,
    }),
    get selection() { return { ...selection }; },
    get colors() { return { ...colors }; },
    get failedGarments() { return Array.from(failures, ([slot, entry]) => ({ slot, id: entry.id, name: entry.name })); },
    get incompleteCatalog() { return looks.length < presets.length; },
    get busy() { return loadingCount > 0; },
    get inspecting() { return inspect; },
    inspectBody(value) {
      if (catalog.body === nextAssets.next4) return false;
      wantOutfit = !value;
      if (deferred && wantOutfit) {
        restoring ??= restoreSelection(this).finally(() => { restoring = null; });
        return restoring;
      }
      showInspection(!!value);
    },
    get coverageStats() { return coverage.stats(); },
    async setGarment(slot, id, restoringSlot = false) {
      if (catalog.body === nextAssets.next4) return false;
      const slotMap = Object.hasOwn(entryMap, slot) && entryMap[slot];
      if (!slotMap?.has(id)) throw new Error('这个选项不属于当前衣物类别');
      if (deferred && !restoringSlot && selection[slot] === id) return true;
      const previous = pending.get(slot);
      if (previous?.id === id) return previous.job;
      previous?.controller.abort();
      pending.delete(slot);
      const retry = failures.get(slot)?.id === id;
      failures.delete(slot);
      if (selection[slot] === id && variants[slot].has(id)) {
        if (slot === 'top' && entryMap.top.get(id)?.fullBody && !restoringSlot && selection.bottom !== none.id) {
          evictSlot('bottom', selection.bottom);
          selection.bottom = none.id;
          saveStored(catalog, WARDROBE_STORE, selection);
          updateCoverage();
          onChange?.();
          reportWardrobe();
        }
        return true;
      }
      let exitSuitJob = null;
      if (slot === 'bottom' && id !== none.id && !restoringSlot) {
        const activeTop = pending.get('top')?.id ?? selection.top;
        if (entryMap.top.get(activeTop)?.fullBody) {
          const fallbackTop = catalog.defaults.top && !entryMap.top.get(catalog.defaults.top)?.fullBody
            ? catalog.defaults.top : none.id;
          exitSuitJob = this.setGarment('top', fallbackTop);
        }
      }
      if (id === none.id || (deferred && !restoringSlot)) {
        evictSlot(slot, selection[slot]);
        selection[slot] = id;
        saveStored(catalog, WARDROBE_STORE, selection);
        updateCoverage();
        onChange?.();
        reportWardrobe();
        if (exitSuitJob) await exitSuitJob;
        return true;
      }
      const entry = slotMap.get(id);
      if (!entry?.file) throw new Error('这个选项不属于当前衣物类别');

      // Give same-tick preset / manual clicks a chance to settle before I/O.
      const controller = new AbortController();
      const job = Promise.resolve().then(() => replaceGarment(slot, entry, restoringSlot, retry, controller.signal));
      pending.set(slot, { id, controller, job });
      loadingCount++;
      reportWardrobe();
      if (exitSuitJob) {
        const [res] = await Promise.all([job, exitSuitJob]);
        return res;
      }
      return job;
    },
    setColor(slot, value) {
      if (catalog.body === nextAssets.next4) return false;
      const changed = applyColorValue(slot, value);
      if (!changed) return true;
      saveStored(catalog, WARDROBE_COLOR_STORE, colors);
      onColorChange?.({ ...colors });
      reportWardrobe();
      return true;
    },
    // An individual project may come from a different garment catalog.
    // Apply supported pieces independently, allowing absent slots to stay put.
    async restoreOutfit(saved) {
      if (catalog.body === nextAssets.next4) return;
      const jobs = [];
      for (const slot of Object.keys(slots)) {
        const id = saved[slot], color = saved.colors?.[slot];
        if (entryMap[slot].has(id)) jobs.push(this.setGarment(slot, id));
        if (isValidSlotColor(slot, color)) this.setColor(slot, color);
      }
      const results = await Promise.allSettled(jobs);
      const failed = results.find(result => result.status === 'rejected');
      if (failed) throw failed.reason;
    },
    async applyLook(lookId) {
      if (catalog.body === nextAssets.next4) return false;
      const look = looks.find(l => l.id === lookId);
      if (!look) throw new Error(`未知搭配预设: ${lookId}`);
      let colorChanged = false;
      for (const slot of Object.keys(slots)) {
        if (look.colors?.[slot] && applyColorValue(slot, look.colors[slot])) colorChanged = true;
      }
      if (colorChanged) {
        saveStored(catalog, WARDROBE_COLOR_STORE, colors);
        onColorChange?.({ ...colors });
      }
      // Reserve every slot immediately. A later click supersedes that slot
      // even if a different garment from the preset is still downloading.
      // parseChain continues to bind one garment at a time.
      const results = await Promise.allSettled(Object.keys(slots).map(slot => this.setGarment(slot, look[slot])));
      reportWardrobe();
      const failed = results.find(result => result.status === 'rejected');
      if (failed) throw failed.reason;
      return { selection: { ...selection }, colors: { ...colors } };
    },
  });
}

export async function prepareWardrobe({ loader, nextBody, inspectOnLoad, onChange, onGarmentLoaded, onGarmentUnloaded, onColorChange, fixedOutfit }) {
  const response = await fetch(catalogUrl, { cache: 'no-cache' });
  if (!response.ok) throw new Error('暂时无法读取换装目录');
  const raw = await response.json();
  const transfer = nextBody === 'next3' && !!(window.__STUDIO_ONLINE__ || fixedOutfit);
  const catalog = readCatalog(nextBody ? { ...raw, body: nextAssets[nextBody] } : raw,transfer);

  // A published outfit is complete. Never merge it with local choices or URL overrides.
  const query = fixedOutfit ? null : new URLSearchParams(location.search);
  const opening=transfer && window.__STUDIO_ONLINE__?.initialOutfit;
  const selection = { ...catalog.defaults, ...(!fixedOutfit && readStored(catalog, WARDROBE_STORE)) };
  const colors = { ...DEFAULT_WARDROBE_COLORS, ...(!fixedOutfit && readStored(catalog, WARDROBE_COLOR_STORE)) };
  for (const [slot, qKey] of [['top', 'topc'], ['bottom', 'botc'], ['footwear', 'shoec']]) {
    const id = fixedOutfit ? fixedOutfit[slot] : opening?.[slot] ?? query.get(slot);
    const color = fixedOutfit ? fixedOutfit.colors?.[slot] : query.get(qKey);
    if (hasOption(catalog, slot, id)) selection[slot] = id;
    else if (fixedOutfit) throw new Error('展示服装不在目录中');
    if (isValidSlotColor(slot, color)) colors[slot] = normalizeSlotColor(slot, color);
    else if (fixedOutfit) throw new Error('展示服装配色无效');
  }

  const deferInitial = !fixedOutfit && (nextBody === 'next4' || ((nextBody === 'next2' || nextBody === 'next3') && inspectOnLoad));
  const initialRequests = deferInitial ? [] : Object.keys(slots).map(slot => {
    const id = selection[slot];
    const entry = catalog.slots[slot].find(e => e.id === id);
    return entry?.file ? { slot, entry } : null;
  }).filter(Boolean);

  const loading=transfer ? (await import('./body-transfer.js')).startLoading() : null;
  loading?.outfit(initialRequests.length);
  const bodyRequest=loading?.body;
  if (loading) delete loading.body;
  const [bodyBuf, apparelBufs] = await Promise.all([
    transfer ? bodyRequest ?? loading.read(fetch(new URL('body-next3.bin',catalogUrl))) : fetchBuffer(assetUrl(catalog.body)),
    Promise.allSettled(initialRequests.map(async ({ entry }) => {
      const data=await fetchGarment(catalog,entry);
      loading?.piece();
      return data;
    })),
  ]);

  loading?.stage('scene');
  const body = await loader.parseAsync(bodyBuf, '');

  const baseMeshes = skinnedMeshes(body.scene);
  const shape = body.parser.json.extras?.nextBody;
  if ([2, 3, 4].includes(shape?.version) && baseMeshes[0]) {
    baseMeshes[0].userData.bodyHead = true;
    if (shape.version === 3 && shape.faceSurface) baseMeshes[0].userData.faceSurface = shape.faceSurface;
  }
  const liveMesh = baseMeshes[0];
  if (!liveMesh || baseMeshes.some(mesh => mesh.skeleton !== liveMesh.skeleton)) throw new Error('完整人体必须使用同一副骨架');

  const variants = Object.fromEntries(Object.keys(slots).map(slot => [slot, new Map([[none.id, []]])]));
  const cache = !fixedOutfit && isNextStudio && nextBody === 'next3' ? createGarmentCache() : null;
  const meshCorrectives = new Map(), failures = new Map(), initialMeshes = [];
  for (const [i, result] of apparelBufs.entries()) {
    const { slot, entry } = initialRequests[i];
    try {
      if (result.status === 'rejected') throw result.reason;
      const { bound, correctives } = await parseGarment(loader, result.value, liveMesh, slot, entry, cache);
      for (const [mesh, corr] of correctives) meshCorrectives.set(mesh, corr);
      initialMeshes.push(...bound);
      variants[slot].set(entry.id, bound);
    } catch (error) {
      if (fixedOutfit) throw error;
      // One missing GLB must not disable the entire wardrobe or change the
      // selected body. Do not overwrite the saved outfit on a failed load.
      console.warn('Initial garment unavailable', entry.id, error);
      failures.set(slot, entry);
      selection[slot] = none.id;
    }
  }

  const coverage = createCoverageMasker(body, baseMeshes, variants, !!fixedOutfit);
  if (initialMeshes.length) body.scene.add(...initialMeshes);
  if (fixedOutfit) return { body, colors, meshCorrectives, applyCoverage: () => coverage.apply(selection) };
  const controller = makeWardrobe({
    catalog,
    selection,
    colors,
    variants,
    failures,
    body,
    liveMesh,
    loader,
    cache,
    meshCorrectives,
    onChange,
    onGarmentLoaded,
    onGarmentUnloaded,
    onColorChange,
    coverage,
    deferInitial,
  });

  return { body, controller, meshCorrectives, applyCoverage: () => coverage.apply(controller.inspecting ? {} : controller.selection) };
}
