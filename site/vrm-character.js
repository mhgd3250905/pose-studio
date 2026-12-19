// VRoid / VRM 1.0 character loader, validator, Studio-to-VRM bone mapper,
// proxy control rig, surface measurement, and GPU resource cleanup.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/meshopt_decoder.module.js';
import { VRM_MAPPING_VERSION } from './vrm-store.js';

const V3 = THREE.Vector3;
const Q4 = THREE.Quaternion;

export const CORE_BONE_SPECS = [
  { id: 'pelvis', vrm: 'hips', label: '骨盆', required: true },
  { id: 'spineLower', vrm: 'spine', label: '腰椎', required: true },
  { id: 'spineUpper', vrm: 'chest', label: '胸椎下段', required: false, fallbacks: ['spine'] },
  { id: 'torso', vrm: 'upperChest', label: '胸廓', required: false, fallbacks: ['chest', 'spine'] },
  { id: 'neck', vrm: 'neck', label: '颈', required: false, fallbacks: ['head'] },
  { id: 'head', vrm: 'head', label: '头', required: true },
  { id: 'leftScapula', vrm: 'leftShoulder', label: '左锁骨/肩胛', required: false, fallbacks: ['leftUpperArm'] },
  { id: 'leftUpperArm', vrm: 'leftUpperArm', label: '左肩', required: true },
  { id: 'leftForearm', vrm: 'leftLowerArm', label: '左肘', required: true },
  { id: 'leftHand', vrm: 'leftHand', label: '左腕/手', required: true },
  { id: 'rightScapula', vrm: 'rightShoulder', label: '右锁骨/肩胛', required: false, fallbacks: ['rightUpperArm'] },
  { id: 'rightUpperArm', vrm: 'rightUpperArm', label: '右肩', required: true },
  { id: 'rightForearm', vrm: 'rightLowerArm', label: '右肘', required: true },
  { id: 'rightHand', vrm: 'rightHand', label: '右腕/手', required: true },
  { id: 'leftThigh', vrm: 'leftUpperLeg', label: '左髋', required: true },
  { id: 'leftShin', vrm: 'leftLowerLeg', label: '左膝', required: true },
  { id: 'leftFoot', vrm: 'leftFoot', label: '左踝', required: true },
  { id: 'rightThigh', vrm: 'rightUpperLeg', label: '右髋', required: true },
  { id: 'rightShin', vrm: 'rightLowerLeg', label: '右膝', required: true },
  { id: 'rightFoot', vrm: 'rightFoot', label: '右踝', required: true },
];

export const FOREFOOT_BONE_SPECS = [
  { id: 'leftToe', vrm: 'leftToes', foot: 'leftFoot', label: '左前脚掌' },
  { id: 'rightToe', vrm: 'rightToes', foot: 'rightFoot', label: '右前脚掌' },
];

const STUDIO_PARENT = {
  spineLower: 'pelvis', spineUpper: 'spineLower', torso: 'spineUpper', neck: 'torso', head: 'neck',
  leftScapula: 'torso', leftUpperArm: 'leftScapula', leftForearm: 'leftUpperArm', leftHand: 'leftForearm',
  rightScapula: 'torso', rightUpperArm: 'rightScapula', rightForearm: 'rightUpperArm', rightHand: 'rightForearm',
  leftThigh: 'pelvis', leftShin: 'leftThigh', leftFoot: 'leftShin', leftToe: 'leftFoot',
  rightThigh: 'pelvis', rightShin: 'rightThigh', rightFoot: 'rightShin', rightToe: 'rightFoot',
};

const VRM_TO_STUDIO = Object.fromEntries([
  ...CORE_BONE_SPECS.map(s => [s.vrm, s.id]),
  ...FOREFOOT_BONE_SPECS.map(s => [s.vrm, s.id]),
]);

let threeVrmPromise = null;
async function getThreeVrm() {
  if (!threeVrmPromise) {
    threeVrmPromise = import('./vendor/libs/three-vrm.module.min.js');
  }
  return threeVrmPromise;
}

const r4 = x => Math.round(x * 1e4) / 1e4;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const worldPos = (node, out = new V3()) => node.getWorldPosition(out);

export function validateVrmBinary(bytes, fileName = '') {
  if (fileName && /\.vroid$/i.test(fileName)) {
    throw new Error('检测到 .vroid 编辑工程文件。请保留该工程以便后续修改，并在 VRoid Studio 中导出 VRM 1.0 (.vrm) 文件后再导入工作台。');
  }
  if (fileName && !/\.vrm$/i.test(fileName)) {
    throw new Error('请选择从 VRoid Studio 导出的 VRM 1.0 (.vrm) 文件（请另行保留可编辑的 .vroid 工程）。');
  }
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength < 20) {
    throw new Error('文件为空或已损坏，不是有效的 VRM 1.0 二进制文件。');
  }
  const dv = new DataView(bytes);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  const totalLength = dv.getUint32(8, true);
  if (magic !== 0x46546c67 || version !== 2) {
    throw new Error('文件头无效（非 glTF 2.0 / VRM 二进制格式），请确认文件未损坏。');
  }
  if (totalLength > bytes.byteLength || totalLength < 20) {
    throw new Error('VRM 文件内容不完整或已被截断，请重新导出后再导入。');
  }
  const chunkLen = dv.getUint32(12, true);
  const chunkType = dv.getUint32(16, true);
  if (chunkType !== 0x4E4F534A || 20 + chunkLen > bytes.byteLength) {
    throw new Error('VRM JSON 数据块损坏或缺失，无法解析角色信息。');
  }
  let json;
  try {
    const jsonText = new TextDecoder('utf-8').decode(new Uint8Array(bytes, 20, chunkLen));
    json = JSON.parse(jsonText);
  } catch {
    throw new Error('VRM JSON 元数据解析失败，文件可能已损坏。');
  }
  if (json.extensions?.VRM && !json.extensions?.VRMC_vrm) {
    throw new Error('检测到 VRM 0.x 格式，当前仅支持 VRM 1.0。请在 VRoid Studio 导出面板选择 VRM 1.0 重新导出。');
  }
  const vrmc = json.extensions?.VRMC_vrm;
  if (!vrmc || vrmc.specVersion !== '1.0') {
    throw new Error('未检测到有效的 VRM 1.0 扩展（VRMC_vrm 1.0）。当前仅支持标准 VRM 1.0 文件。');
  }
  const externalResources = [...(json.buffers || []), ...(json.images || [])].filter(
    res => res && typeof res.uri === 'string' && res.uri.trim() && !res.uri.startsWith('data:')
  );
  if (externalResources.length) {
    throw new Error('该 VRM 包含外部贴图或缓冲引用，仅支持贴图与数据全部内嵌的单个 .vrm 文件。');
  }
  if (!vrmc.humanoid || typeof vrmc.humanoid.humanBones !== 'object') {
    throw new Error('VRM 文件缺少人形骨骼定义（VRMC_vrm.humanoid.humanBones）。');
  }
  return json;
}

function measureSurfaces(vrm, normBones, forefootPresent, rootScaleFallback = 1) {
  const raw = vrm.humanoid;
  const owners = new Map();
  const points = {
    head: [],
    leftHand: [], rightHand: [],
    leftFoot: [], rightFoot: [],
    leftToe: [], rightToe: [],
  };

  // Assign base extremities first, then let toes override foot subtree so toe pads
  // and ankle soles are measured cleanly on their own bones.
  const registerSubtree = (vrmKey, bucket) => {
    const node = raw.getRawBoneNode(vrmKey);
    if (!node) return;
    node.traverse(b => owners.set(b, bucket));
  };
  registerSubtree('head', 'head');
  registerSubtree('leftHand', 'leftHand');
  registerSubtree('rightHand', 'rightHand');
  registerSubtree('leftFoot', 'leftFoot');
  registerSubtree('rightFoot', 'rightFoot');
  if (forefootPresent.includes('leftToe')) registerSubtree('leftToes', 'leftToe');
  if (forefootPresent.includes('rightToe')) registerSubtree('rightToes', 'rightToe');

  vrm.scene.updateMatrixWorld(true);
  const v = new V3();
  let allMinY = Infinity;
  const seenPos = new Set();

  vrm.scene.traverse(m => {
    if (!m.isSkinnedMesh || !m.skeleton) return;
    const { position, skinIndex, skinWeight } = m.geometry.attributes;
    if (!position || !skinIndex || !skinWeight || seenPos.has(position)) return;
    seenPos.add(position);
    m.skeleton.update();
    for (let i = 0; i < position.count; i++) {
      let best = 0;
      let bestW = skinWeight.getComponent(i, 0);
      for (let k = 1; k < 4; k++) {
        const w = skinWeight.getComponent(i, k);
        if (w > bestW) { bestW = w; best = k; }
      }
      const bone = m.skeleton.bones[skinIndex.getComponent(i, best)];
      const bucket = bestW >= 0.45 ? owners.get(bone) : null;
      if (!bucket && i % 4 !== 0) continue;
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      if (Number.isFinite(v.y) && v.y < allMinY) allMinY = v.y;
      if (bucket) points[bucket].push(v.clone());
    }
  });

  const footPts = [...points.leftFoot, ...points.rightFoot, ...points.leftToe, ...points.rightToe];
  let soleMinY = Infinity;
  for (const p of footPts) if (p.y < soleMinY) soleMinY = p.y;
  if (!Number.isFinite(soleMinY)) soleMinY = Number.isFinite(allMinY) ? allMinY : 0;

  // Shift VRM scene vertically so T-pose soles stand accurately on y = 0.
  vrm.scene.position.y -= soleMinY;
  vrm.scene.updateMatrixWorld(true);
  const shift = p => new V3(p.x, p.y - soleMinY, p.z);
  for (const key of Object.keys(points)) {
    points[key] = points[key].map(shift);
  }

  const hipsPos = worldPos(normBones.hips);
  const vrmHipY = hipsPos.y;
  const scaleEst = Number.isFinite(vrmHipY) && vrmHipY > 0.2 ? vrmHipY / 0.963329 : rootScaleFallback;

  const tip = {};
  const pinOff = {};
  const palmOffsets = {};
  const forefootMeta = {};

  // Head top
  const headPos = worldPos(normBones.head);
  let headMaxY = -Infinity;
  for (const p of points.head) if (p.y > headMaxY) headMaxY = p.y;
  const headH = Number.isFinite(headMaxY) ? clamp(headMaxY - headPos.y, 0.12 * scaleEst, 0.36 * scaleEst) : 0.2 * scaleEst;
  tip.head = [0, r4(headH), 0];
  pinOff.head = [0, r4(headH), 0];

  // Left & Right hands
  for (const side of ['left', 'right']) {
    const id = side + 'Hand';
    const sign = side === 'left' ? 1 : -1;
    const handPos = worldPos(normBones[id]);
    const pts = points[id];
    let farX = 0;
    let minY = Infinity;
    let sumX = 0, sumZ = 0, palmCount = 0;
    for (const p of pts) {
      const dx = (p.x - handPos.x) * sign;
      if (dx > farX) farX = dx;
      if (p.y < minY) minY = p.y;
    }
    const lowBand = minY + 0.014 * scaleEst;
    for (const p of pts) {
      if (p.y <= lowBand) {
        sumX += p.x - handPos.x;
        sumZ += p.z - handPos.z;
        palmCount++;
      }
    }
    const tipX = farX > 0.03 ? clamp(farX * 0.72, 0.06 * scaleEst, 0.2 * scaleEst) : 0.09 * scaleEst;
    const palmX = palmCount ? clamp((sumX / palmCount) * sign, 0.02 * scaleEst, 0.12 * scaleEst) * sign : 0.055 * scaleEst * sign;
    const palmY = Number.isFinite(minY) ? clamp(minY - handPos.y, -0.055 * scaleEst, -0.008 * scaleEst) : -0.024 * scaleEst;
    const palmZ = palmCount ? clamp(sumZ / palmCount, -0.05 * scaleEst, 0.05 * scaleEst) : 0.015 * scaleEst;
    tip[id] = [r4(sign * tipX), 0, 0];
    pinOff[id] = [r4(palmX), r4(palmY), r4(palmZ)];
    palmOffsets[id] = [r4(palmX), r4(palmY), r4(palmZ)];
  }

  // Left & Right feet + optional forefoot toes
  for (const side of ['left', 'right']) {
    const footId = side + 'Foot';
    const toeId = side + 'Toe';
    const footPos = worldPos(normBones[footId]);
    const allFoot = [...points[footId], ...points[toeId]];
    let maxZ = -Infinity, soleSumZ = 0, soleCount = 0;
    for (const p of allFoot) {
      if (p.z > maxZ) maxZ = p.z;
      if (p.y <= 0.02 * scaleEst) {
        soleSumZ += p.z - footPos.z;
        soleCount++;
      }
    }
    const soleYOff = clamp(-footPos.y, -0.18 * scaleEst, -0.02 * scaleEst);
    const footPinZ = soleCount ? clamp(soleSumZ / soleCount, 0.0, 0.14 * scaleEst) : 0.05 * scaleEst;
    const footTipZ = Number.isFinite(maxZ) ? clamp(maxZ - footPos.z, 0.06 * scaleEst, 0.28 * scaleEst) : 0.12 * scaleEst;
    pinOff[footId] = [0, r4(soleYOff), r4(footPinZ)];
    tip[footId] = [0, r4(soleYOff), r4(footTipZ)];

    if (forefootPresent.includes(toeId)) {
      const toePos = worldPos(normBones[side + 'Toes']);
      const tPts = points[toeId];
      let tMaxZ = -Infinity, tSoleZ = 0, tSoleN = 0;
      for (const p of tPts) {
        if (p.z > tMaxZ) tMaxZ = p.z;
        if (p.y <= 0.025 * scaleEst) {
          tSoleZ += p.z - toePos.z;
          tSoleN++;
        }
      }
      const toeSoleY = clamp(-toePos.y, -0.12 * scaleEst, -0.005 * scaleEst);
      const toePinZ = tSoleN ? clamp(tSoleZ / tSoleN, -0.02 * scaleEst, 0.09 * scaleEst) : 0.02 * scaleEst;
      const toeTipZ = Number.isFinite(tMaxZ) ? clamp(tMaxZ - toePos.z, 0.035 * scaleEst, 0.16 * scaleEst) : 0.065 * scaleEst;
      forefootMeta[toeId] = {
        pin: [0, r4(toeSoleY), r4(toePinZ)],
        tip: [0, r4(toeSoleY), r4(toeTipZ)],
      };
    }
  }

  return { soleMinY, vrmHipPos: hipsPos.clone(), tip, pinOff, palmOffsets, forefootMeta };
}

function captureThumbnail(vrm, normBones, renderer, rawRender, rootScale) {
  // Prefer embedded VRM meta thumbnail if present and decoded cleanly.
  const img = vrm.meta?.thumbnailImage;
  if (img && (img.naturalWidth || img.width) > 0 && (img.naturalHeight || img.height) > 0) {
    try {
      const c = document.createElement('canvas');
      c.width = 160; c.height = 160;
      const g = c.getContext('2d');
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const sc = Math.max(160 / iw, 160 / ih);
      const dw = iw * sc, dh = ih * sc;
      g.drawImage(img, (160 - dw) / 2, (160 - dh) / 2, dw, dh);
      return c.toDataURL('image/webp', 0.86);
    } catch {}
  }
  if (!renderer || !rawRender) return null;

  // Render an isolated bust portrait off-screen using the shared WebGLRenderer.
  const size = 160;
  const rt = new THREE.WebGLRenderTarget(size, size, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const tmpScene = new THREE.Scene();
  tmpScene.background = new THREE.Color(0x232630);
  const hemi = new THREE.HemisphereLight(0xfffeff, 0x9aa2b6, 1.55);
  const dir = new THREE.DirectionalLight(0xfffaf6, 1.35);
  dir.position.set(1.5, 3.2, 2.8);
  tmpScene.add(hemi, dir);

  const prevParent = vrm.scene.parent;
  const prevVis = vrm.scene.visible;
  const prevTgt = renderer.getRenderTarget();
  const prevPR = renderer.getPixelRatio();
  const prevCC = renderer.getClearColor(new THREE.Color());
  const prevCA = renderer.getClearAlpha();
  const prevAC = renderer.autoClear;
  const prevViewport = new THREE.Vector4();
  const prevScissor = new THREE.Vector4();
  const prevScissorTest = renderer.getScissorTest();
  renderer.getViewport(prevViewport);
  renderer.getScissor(prevScissor);

  try {
    vrm.scene.visible = true;
    tmpScene.add(vrm.scene);
    vrm.scene.updateMatrixWorld(true);
    const head = worldPos(normBones.head);
    const s = rootScale || 1;
    const cam = new THREE.PerspectiveCamera(26, 1, 0.02, 20);
    const target = head.clone().add(new V3(0, 0.05 * s, 0));
    cam.position.copy(target).add(new V3(0.12 * s, 0.02 * s, 0.85 * s));
    cam.lookAt(target);
    cam.updateMatrixWorld(true);

    renderer.setRenderTarget(rt);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size, size);
    renderer.autoClear = true;
    renderer.setClearColor(0x232630, 1);
    renderer.clear();
    rawRender(tmpScene, cam);

    const pixels = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    const idata = g.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const srcRow = (size - 1 - y) * size * 4;
      const dstRow = y * size * 4;
      idata.data.set(pixels.subarray(srcRow, srcRow + size * 4), dstRow);
    }
    g.putImageData(idata, 0, 0);
    return c.toDataURL('image/webp', 0.86);
  } catch (err) {
    console.warn('VRM thumbnail capture failed', err);
    return null;
  } finally {
    tmpScene.remove(vrm.scene);
    if (prevParent) prevParent.add(vrm.scene);
    vrm.scene.visible = prevVis;
    renderer.setRenderTarget(prevTgt);
    renderer.setPixelRatio(prevPR);
    renderer.setClearColor(prevCC, prevCA);
    renderer.autoClear = prevAC;
    renderer.setViewport(prevViewport);
    renderer.setScissor(prevScissor);
    renderer.setScissorTest(prevScissorTest);
    rt.dispose();
  }
}

export async function loadVrmCharacter({
  bytes,
  fileName = 'character.vrm',
  renderer = null,
  rawRender = null,
  nativePelvisRest,
}) {
  const json = validateVrmBinary(bytes, fileName);
  const { VRMLoaderPlugin, VRMUtils } = await getThreeVrm();

  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => {
    if (!/^(blob:|data:)/.test(url)) {
      throw new Error('不允许加载外部资源引用：' + url);
    }
    return url;
  });

  const loader = new GLTFLoader(manager);
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.register(parser => new VRMLoaderPlugin(parser));

  let gltf;
  try {
    gltf = await loader.parseAsync(bytes.slice(0), '');
  } catch (err) {
    throw new Error('VRM 模型解析失败：' + (err?.message || String(err)));
  }

  const vrm = gltf?.userData?.vrm;
  if (!vrm || !vrm.humanoid) {
    if (gltf?.scene) VRMUtils.deepDispose(gltf.scene);
    throw new Error('未能解析出 VRM 1.0 人形骨架，请确认导出设置正确。');
  }

  const disposeNow = () => {
    try { VRMUtils.deepDispose(vrm.scene); } catch {}
  };

  try {
    const humanoid = vrm.humanoid;
    const normBones = {};
    const rawBones = {};
    const missingRequired = [];

    for (const spec of CORE_BONE_SPECS) {
      const norm = humanoid.getNormalizedBoneNode(spec.vrm);
      const raw = humanoid.getRawBoneNode(spec.vrm);
      if (norm && raw) {
        normBones[spec.vrm] = norm;
        rawBones[spec.vrm] = raw;
      } else if (spec.required) {
        missingRequired.push(`${spec.vrm}（${spec.label}）`);
      }
    }
    if (missingRequired.length) {
      throw new Error('角色缺少必要人形骨骼，无法导入：' + missingRequired.join('、'));
    }

    const forefootPresent = [];
    for (const spec of FOREFOOT_BONE_SPECS) {
      const norm = humanoid.getNormalizedBoneNode(spec.vrm);
      const raw = humanoid.getRawBoneNode(spec.vrm);
      const rawFoot = rawBones[spec.foot];
      if (norm && raw && raw !== rawFoot) {
        normBones[spec.vrm] = norm;
        rawBones[spec.vrm] = raw;
        forefootPresent.push(spec.id);
      }
    }

    // Build anatomical merge chains and disabled/merged joint records.
    const mergeChains = {};
    const mergedInto = {};
    const coverage = [];
    let corePresent = 0;

    for (const spec of CORE_BONE_SPECS) {
      let targetVrm = normBones[spec.vrm] ? spec.vrm : null;
      if (targetVrm) {
        corePresent++;
        coverage.push({ studioId: spec.id, vrmBone: spec.vrm, label: spec.label, status: 'mapped', target: spec.id });
      } else {
        targetVrm = (spec.fallbacks || []).find(k => normBones[k]) || null;
        if (!targetVrm) {
          throw new Error(`角色缺少骨骼 ${spec.vrm}（${spec.label}）且无可合并的相邻骨骼。`);
        }
        const hostStudioId = VRM_TO_STUDIO[targetVrm];
        mergedInto[spec.id] = hostStudioId;
        coverage.push({ studioId: spec.id, vrmBone: spec.vrm, label: spec.label, status: 'merged', target: hostStudioId });
      }
      (mergeChains[targetVrm] ??= []).push(spec.id);
    }

    for (const spec of FOREFOOT_BONE_SPECS) {
      const present = forefootPresent.includes(spec.id);
      if (present) {
        mergeChains[spec.vrm] = [spec.id];
        coverage.push({ studioId: spec.id, vrmBone: spec.vrm, label: spec.label, status: 'mapped', target: spec.id });
      } else {
        coverage.push({ studioId: spec.id, vrmBone: spec.vrm, label: spec.label, status: 'hidden', target: spec.foot });
      }
    }

    const disabledJoints = new Set(Object.keys(mergedInto));

    // Reset to canonical normalized T-pose and keep original bind matrices untouched.
    humanoid.resetNormalizedPose();
    humanoid.update();
    vrm.nodeConstraintManager?.update();
    vrm.scene.updateMatrixWorld(true);

    vrm.scene.traverse(obj => {
      if (obj.isMesh) {
        obj.frustumCulled = false;
        obj.castShadow = true;
      }
    });

    const measured = measureSurfaces(vrm, normBones, forefootPresent);
    const nativeHipY = nativePelvisRest?.y > 0.2 ? nativePelvisRest.y : 0.963329;
    const vrmHipY = measured.vrmHipPos.y;
    if (!Number.isFinite(vrmHipY) || vrmHipY < 0.25 || vrmHipY > 2.6) {
      throw new Error(`角色骨盆高度异常（${Number.isFinite(vrmHipY) ? vrmHipY.toFixed(3) : 'NaN'} m），请检查 VRM 单位与 T 姿。`);
    }
    const rootScale = vrmHipY / nativeHipY;

    // Build Studio-canonical proxy control skeleton at VRM's exact T-pose joint world positions.
    // Every active proxy bone shares the exact world pivot and world orientation of its
    // normalized VRM bone, even when optional bones are merged.
    const targetWorldPos = {};
    for (const spec of CORE_BONE_SPECS) {
      if (normBones[spec.vrm]) targetWorldPos[spec.id] = worldPos(normBones[spec.vrm]);
    }
    for (const spec of FOREFOOT_BONE_SPECS) {
      if (normBones[spec.vrm]) targetWorldPos[spec.id] = worldPos(normBones[spec.vrm]);
    }
    // Missing parent-merged trunk bones share their parent's world pivot; missing child-merged
    // bones (neck -> head, scapula -> upperArm) sit at their child's world pivot so the active
    // child stays at VRM's exact world position with zero-length offset.
    if (!targetWorldPos.spineUpper) targetWorldPos.spineUpper = targetWorldPos.spineLower.clone();
    if (!targetWorldPos.torso) targetWorldPos.torso = targetWorldPos.spineUpper.clone();
    if (!targetWorldPos.neck) targetWorldPos.neck = targetWorldPos.head.clone();
    if (!targetWorldPos.leftScapula) targetWorldPos.leftScapula = targetWorldPos.leftUpperArm.clone();
    if (!targetWorldPos.rightScapula) targetWorldPos.rightScapula = targetWorldPos.rightUpperArm.clone();

    const proxyRoot = new THREE.Group();
    proxyRoot.name = 'Pose Studio · VRM Proxy Rig';
    const proxyBones = {};
    const orderedIds = [...CORE_BONE_SPECS.map(s => s.id), ...forefootPresent];

    for (const id of orderedIds) {
      const node = new THREE.Object3D();
      node.name = id;
      const parentId = STUDIO_PARENT[id];
      if (!parentId) {
        node.position.copy(targetWorldPos[id]);
        proxyRoot.add(node);
      } else {
        const parentNode = proxyBones[parentId];
        node.position.copy(targetWorldPos[id]).sub(targetWorldPos[parentId]);
        parentNode.add(node);
      }
      proxyBones[id] = node;
    }
    proxyRoot.updateMatrixWorld(true);

    const pelvisRest = proxyBones.pelvis.position.clone();
    const restWorld = {};
    for (const id of orderedIds) {
      restWorld[id] = worldPos(proxyBones[id]).toArray().map(r4);
    }

    const boneAxes = {
      upperArm: proxyBones.leftForearm.position.toArray(),
      forearm: proxyBones.leftHand.position.toArray(),
      thigh: proxyBones.leftShin.position.toArray(),
      shin: proxyBones.leftFoot.position.toArray(),
    };

    const mergeEntries = Object.entries(mergeChains).map(([vrmKey, studioIds]) => ({
      vrmKey,
      node: normBones[vrmKey],
      chain: studioIds.map(id => proxyBones[id]),
    }));

    const vrmHips = normBones.hips;
    const _tmpQ = new Q4();
    const _tmpP = new V3();

    function sync() {
      proxyRoot.updateMatrixWorld(true);
      proxyBones.pelvis.getWorldPosition(_tmpP);
      vrm.scene.updateMatrixWorld(false);
      vrmHips.parent.updateWorldMatrix(true, false);
      vrmHips.position.copy(vrmHips.parent.worldToLocal(_tmpP));

      for (let i = 0; i < mergeEntries.length; i++) {
        const entry = mergeEntries[i];
        const chain = entry.chain;
        if (chain.length === 1) {
          entry.node.quaternion.copy(chain[0].quaternion);
        } else {
          _tmpQ.identity();
          for (let k = 0; k < chain.length; k++) _tmpQ.multiply(chain[k].quaternion);
          entry.node.quaternion.copy(_tmpQ);
        }
      }

      humanoid.update();
      vrm.nodeConstraintManager?.update();
      vrm.scene.updateMatrixWorld(true);
    }

    // Off-scene trial pose verification before switching the live stage.
    const trialPoseCheck = () => {
      proxyBones.pelvis.position.y += 0.02;
      proxyBones.leftUpperArm.quaternion.setFromEuler(new THREE.Euler(0, 0, -0.6, 'XYZ'));
      proxyBones.leftForearm.quaternion.setFromEuler(new THREE.Euler(0, -0.8, 0, 'XYZ'));
      proxyBones.rightThigh.quaternion.setFromEuler(new THREE.Euler(-0.5, 0, 0, 'XYZ'));
      proxyBones.rightShin.quaternion.setFromEuler(new THREE.Euler(0.75, 0, 0, 'XYZ'));
      if (proxyBones.leftToe) proxyBones.leftToe.quaternion.setFromEuler(new THREE.Euler(-0.35, 0, 0, 'XYZ'));
      sync();

      for (const [vrmKey, node] of Object.entries(normBones)) {
        if (!node.matrixWorld.elements.every(Number.isFinite)) {
          throw new Error(`试摆校验失败：标准化骨骼 ${vrmKey} 世界矩阵无效`);
        }
        const rawNode = rawBones[vrmKey];
        if (!rawNode.matrixWorld.elements.every(Number.isFinite)) {
          throw new Error(`试摆校验失败：蒙皮骨骼 ${vrmKey} 世界矩阵无效`);
        }
      }
      const pElbow = worldPos(proxyBones.leftForearm);
      const vElbow = worldPos(normBones.leftLowerArm);
      if (pElbow.distanceTo(vElbow) > 0.002) {
        throw new Error(`试摆校验失败：左肘控制点与角色骨骼偏差过大（${(pElbow.distanceTo(vElbow) * 100).toFixed(2)} cm）`);
      }

      // Restore neutral T-pose
      proxyBones.pelvis.position.copy(pelvisRest);
      for (const id of orderedIds) proxyBones[id].quaternion.identity();
      sync();
    };
    trialPoseCheck();

    // Build raw-bone -> active Studio joint mapping for GPU picking & CPU surface sampling.
    const rawBoneToStudioId = new Map();
    for (const spec of CORE_BONE_SPECS) {
      const raw = rawBones[spec.vrm];
      if (raw) rawBoneToStudioId.set(raw, mergedInto[spec.id] || spec.id);
    }
    for (const spec of FOREFOOT_BONE_SPECS) {
      const raw = rawBones[spec.vrm];
      if (raw) rawBoneToStudioId.set(raw, forefootPresent.includes(spec.id) ? spec.id : spec.foot);
    }

    const resolveNodeToStudioId = node => {
      for (let cur = node; cur; cur = cur.parent) {
        const hit = rawBoneToStudioId.get(cur);
        if (hit) return hit;
      }
      return 'pelvis';
    };

    function buildPickingAndSampling(JIDX) {
      const vrmSkinned = [];
      const vrmRigidPick = [];
      const vrmPickSet = new Set();
      const vrmSamples = [];
      const seenSkinnedGeom = new Set();
      let totalVerts = 0;

      vrm.scene.traverse(obj => {
        if (obj.isSkinnedMesh && obj.geometry?.attributes?.position) {
          totalVerts += obj.geometry.attributes.position.count;
        }
      });
      const sampleStride = totalVerts > 55000 ? 5 : totalVerts > 36000 ? 4 : 3;

      vrm.scene.traverse(obj => {
        if (!obj.isMesh || !obj.geometry?.attributes?.position) return;
        const g = obj.geometry;
        if (obj.isSkinnedMesh && obj.skeleton && g.attributes.skinIndex && g.attributes.skinWeight) {
          if (seenSkinnedGeom.has(g)) {
            obj.geometry = g.clone();
          }
          const geom = obj.geometry;
          seenSkinnedGeom.add(geom);
          const Sk = geom.attributes.skinIndex;
          const Sw = geom.attributes.skinWeight;
          const boneJoints = obj.skeleton.bones.map(b => {
            const sid = resolveNodeToStudioId(b);
            return JIDX[sid] ?? 0;
          });
          const pickArr = new Float32Array(Sk.count);
          const idx = [], jid = [];
          for (let i = 0; i < Sk.count; i++) {
            let bi = 0, bw = -1;
            for (let k = 0; k < 4; k++) {
              const w = Sw.getComponent(i, k);
              if (w > bw) { bw = w; bi = Sk.getComponent(i, k); }
            }
            const ji = boneJoints[bi] ?? 0;
            pickArr[i] = ji;
            if (i % sampleStride === 0) {
              idx.push(i);
              jid.push(ji);
            }
          }
          geom.setAttribute('pickJ', new THREE.BufferAttribute(pickArr, 1));
          vrmSkinned.push(obj);
          vrmPickSet.add(obj);
          vrmSamples.push({ mesh: obj, idx: Int32Array.from(idx), jid: Int8Array.from(jid), rigid: false });
        } else if (!obj.isSkinnedMesh) {
          const sid = resolveNodeToStudioId(obj);
          const ji = JIDX[sid] ?? JIDX.head ?? 0;
          const count = g.attributes.position.count;
          g.setAttribute('pickJ', new THREE.BufferAttribute(new Float32Array(count).fill(ji), 1));
          const idx = [], jid = [];
          for (let i = 0; i < count; i += sampleStride) { idx.push(i); jid.push(ji); }
          vrmRigidPick.push(obj);
          vrmPickSet.add(obj);
          vrmSamples.push({ mesh: obj, idx: Int32Array.from(idx), jid: Int8Array.from(jid), rigid: true });
        }
      });

      return { skinned: vrmSkinned, rigidPick: vrmRigidPick, pickSet: vrmPickSet, samples: vrmSamples };
    }

    const thumb = captureThumbnail(vrm, normBones, renderer, rawRender, rootScale);
    const metaName = String(vrm.meta?.name || '').trim()
      || String(fileName || '').replace(/\.vrm$/i, '').trim()
      || 'VRoid 角色';
    const materialCount = Array.isArray(json.materials) ? json.materials.length : 0;
    const boneSummary = {
      corePresent,
      coreTotal: CORE_BONE_SPECS.length,
      forefoot: forefootPresent.slice(),
      merged: Object.entries(mergedInto).map(([id, target]) => ({ id, target })),
      materialCount,
      mappingVersion: VRM_MAPPING_VERSION,
      rootScale: r4(rootScale),
      hipHeightCm: +(vrmHipY * 100).toFixed(2),
    };

    const unsupportedCapabilities = [
      '自研衣柜换装（保留 VRM 原装）',
      '自研发型与漫画表情（保留 VRM 原发型与面部）',
      '自研画风滤镜（保留 VRM 原 MToon 材质）',
      '独立手指编辑与手型预设（数据保留，切回 Next 03 恢复）',
      'Next 03 肩胛滑移与软组织修形（数据保留，切回 Next 03 恢复）',
    ];

    let disposed = false;
    function dispose() {
      if (disposed) return;
      disposed = true;
      vrm.scene.removeFromParent();
      proxyRoot.removeFromParent();
      VRMUtils.deepDispose(vrm.scene);
    }

    return {
      kind: 'vrm',
      name: metaName,
      specVersion: '1.0',
      mappingVersion: VRM_MAPPING_VERSION,
      vrm,
      root: vrm.scene,
      proxyRoot,
      bones: proxyBones,
      normBones,
      rawBones,
      pelvisRest,
      restWorld,
      rootScale,
      boneAxes,
      tip: measured.tip,
      pinOff: measured.pinOff,
      palmOffsets: measured.palmOffsets,
      forefootMeta: measured.forefootMeta,
      forefootPresent,
      mergedInto,
      disabledJoints,
      coverage,
      boneSummary,
      unsupportedCapabilities,
      thumb,
      caps: {
        wardrobe: false,
        hair: false,
        face: false,
        fingers: false,
        scapula03: false,
        artStyles: false,
        tissue: false,
        forefoot: {
          leftToe: forefootPresent.includes('leftToe'),
          rightToe: forefootPresent.includes('rightToe'),
        },
      },
      sync,
      buildPickingAndSampling,
      dispose,
    };
  } catch (err) {
    disposeNow();
    throw err;
  }
}
