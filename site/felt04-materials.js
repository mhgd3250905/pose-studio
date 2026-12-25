// Seam-Fusing Material Suite for Next 04 independent mannequin.
// Exploits Next 04's shared continuous joint normal field (light04 + hipNap04 + SPLIT_SHOULDER)
// across 4 matte/soft-boundary materials so overlapping 9+30 shells visually fuse into one body:
//   0: wool-felt     (手工毛毡 · 精修版：三平面毛纹 + 均匀洗牌微纤维，保留温暖手作绒晕)
//   1: flocked-suede (麂皮植绒：0 毛丝开销、细腻短绒肌理 + 柔和丝绒掠射光，浅底层次极稳)
//   2: sculpt-clay   (素烧陶泥：0 毛丝开销、哑光矿砂微粒 + 包裹漫反射，如手捏融接泥坯)
//   3: soft-wax      (柔雾软蜡：0 毛丝开销、磨砂半透蜡质 + 次表面暖色透光散射，润泽消缝)

import * as THREE from './vendor/three.module.min.js';

export const FELT04_MATERIALS = Object.freeze([
  { id: 'wool-felt',     mode: 0, name: '手工毛毡', short: '毛毡',   usesPile: true,  color: 0xe9cfaa, sub: '三平面羊毛纹与真实微纤维绒晕（经典默认）', sw: 'linear-gradient(135deg,#f6e6cc 0%,#e5c89e 58%,#a9855e 100%)' },
  { id: 'flocked-suede', mode: 1, name: '麂皮植绒', short: '植绒',   usesPile: false, color: 0xe5cbb0, sub: '细腻短绒丝绒掠射光，零长毛丝开销、60fps 丝滑', sw: 'linear-gradient(135deg,#f4e5d4 0%,#d7b593 58%,#8d6a4c 100%)' },
  { id: 'sculpt-clay',   mode: 2, name: '素烧陶泥', short: '陶泥',   usesPile: false, color: 0xddd0be, sub: '哑光矿砂颗粒与包裹漫反射，重叠如手捏泥坯融接', sw: 'linear-gradient(135deg,#eee4d6 0%,#cbbba6 58%,#7c6d5c 100%)' },
  { id: 'soft-wax',      mode: 3, name: '柔雾软蜡', short: '软蜡',   usesPile: false, color: 0xf0e1ce, sub: '次表面暖色散射与亲肤磨砂玉感，柔和吃掉接缝影', sw: 'linear-gradient(135deg,#fff3e4 0%,#ebc7a6 55%,#c47d5a 100%)' },
].map(Object.freeze));

export const FELT04_MAT_IDS = Object.freeze(FELT04_MATERIALS.map(m => m.id));
export const FELT04_MAT_MAP = Object.freeze(Object.fromEntries(FELT04_MATERIALS.map(m => [m.id, m])));

export function normalizeFelt04Material(id) {
  const k = String(id || '').toLowerCase().trim();
  if (FELT04_MAT_MAP[k]) return k;
  if (k === 'felt' || k === 'wool') return 'wool-felt';
  if (k === 'suede' || k === 'velvet' || k === 'flocked') return 'flocked-suede';
  if (k === 'clay' || k === 'bisque' || k === 'plaster') return 'sculpt-clay';
  if (k === 'wax' || k === 'silicone' || k === 'sss') return 'soft-wax';
  return 'wool-felt';
}

// Seamless 512x512 multi-band fiber/micro-grain tile shared across all 4 seam-fusing modes.
let sharedNapTex = null;
function getNapTexture() {
  if (sharedNapTex) return sharedNapTex;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  let seed = 12371;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  const bytes = new Uint8Array(512 * 512 * 4).fill(255);
  for (let band = 0; band < 3; band++) {
    g.fillStyle = '#505050'; g.fillRect(0, 0, 512, 512); g.lineCap = 'round';
    const scale = [1.25, 2.8, 0.64][band];
    for (let i = 0; i < 45000 / (scale * scale); i++) {
      const x = rand() * 512, y = rand() * 512, a = rand() * Math.PI * 2;
      const l = (4 + rand() * 15) * scale, dx = l * Math.cos(a), dy = l * Math.sin(a), k = rand() - 0.5;
      g.lineWidth = (0.7 + rand() * 2) * scale;
      g.strokeStyle = rand() < 0.57 ? 'rgba(255,255,255,.49)' : 'rgba(0,0,0,.43)';
      for (const ox of [0, x < 64 ? 512 : -512]) for (const oy of [0, y < 64 ? 512 : -512]) {
        if ((ox && x >= 64 && x < 448) || (oy && y >= 64 && y < 448)) continue;
        const u = x + ox, v = y + oy;
        g.beginPath(); g.moveTo(u, v);
        g.quadraticCurveTo(u + dx * 0.5 + dy * k, v + dy * 0.5 - dx * k, u + dx, v + dy);
        g.stroke();
      }
    }
    const px = g.getImageData(0, 0, 512, 512).data;
    for (let i = 0; i < bytes.length; i += 4) bytes[i + band] = px[i];
  }
  const tile = new THREE.DataTexture(bytes, 512, 512);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.generateMipmaps = true;
  tile.magFilter = THREE.LinearFilter;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.needsUpdate = true;
  sharedNapTex = tile;
  return tile;
}

/**
 * Create a unified seam-fusing MeshStandardMaterial driven by shared uniforms
 * (`uFeltMode`, `uFeltBaseCol`) so switching between all 4 materials is instant (0 ms,
 * zero shader recompile) while keeping binding.js's vertex deformation & normal fusion intact.
 */
export function createSeamFusingMaterial(sharedUniforms, fuzz = 0.8) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  mat.vertexColors = true;
  const woolTex = getNapTexture();

  mat.onBeforeCompile = shader => {
    shader.uniforms.woolTex = { value: woolTex };
    shader.uniforms.amount = { value: fuzz };
    shader.uniforms.uFeltMode = sharedUniforms.uFeltMode;
    shader.uniforms.uFeltBaseCol = sharedUniforms.uFeltBaseCol;

    shader.vertexShader = `varying vec3 woolP, woolN;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      woolP = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
      woolN = normal;
    `);

    shader.fragmentShader = `varying vec3 woolP, woolN;
      uniform sampler2D woolTex;
      uniform float amount;
      uniform float uFeltMode;
      uniform vec3 uFeltBaseCol;
    ` + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= uFeltBaseCol;
        vec3 mixW = pow(abs(woolN), vec3(5.0));
        mixW /= max(dot(mixW, vec3(1.0)), 0.00001);

        float texScale = uFeltMode < 0.5 ? 2.14 : (uFeltMode < 1.5 ? 4.85 : (uFeltMode < 2.5 ? 6.6 : 8.2));
        vec3 u = woolP * texScale;
        vec3 nap = mixW.x * texture2D(woolTex, u.yz, -0.65).rgb +
                   mixW.y * texture2D(woolTex, u.xz, -0.65).rgb +
                   mixW.z * texture2D(woolTex, u.xy, -0.65).rgb;
        float pile = dot(nap - 0.5, vec3(0.45, 0.26, 0.29));

        if (uFeltMode < 0.5) {
          // 0: Wool Felt (R89 nap contrast)
          diffuseColor.rgb *= 1.0 + amount * pile * 0.40;
        } else if (uFeltMode < 1.5) {
          // 1: Flocked Suede (fine dense tactile micro-nap)
          diffuseColor.rgb *= 1.0 + pile * 0.22;
        } else if (uFeltMode < 2.5) {
          // 2: Matte Sculpting Clay / Bisque stoneware (subtle warm mineral micro-speckle)
          float grain = (nap.b - 0.5) * 0.16 + (nap.r - 0.5) * 0.06;
          diffuseColor.rgb *= 1.0 + grain;
        } else {
          // 3: Soft Matte Wax / Frosted Silicone (ultra-fine silk micro-tooth)
          diffuseColor.rgb *= 1.0 + (nap.b - 0.5) * 0.055;
        }
      `)
      .replace('#include <opaque_fragment>', `
        vec3 nView = normalize(normal);
        vec3 vDir = normalize(vViewPosition);
        float ndv = clamp(dot(nView, vDir), 0.0, 1.0);
        float rimSoft = pow(1.0 - ndv, 2.7);

        if (uFeltMode < 0.5) {
          // 0: Wool Felt — plush velvet grazing halo + gentle contour crispness on light/transparent backdrops
          outgoingLight += amount * (0.02 + sqrt(diffuseColor.rgb) * 0.21) * rimSoft * (1.0 + pile);
          outgoingLight += amount * max(pile, 0.0) * 0.023;
          outgoingLight *= 1.0 - 0.045 * pow(1.0 - ndv, 4.2);
        } else if (uFeltMode < 1.5) {
          // 1: Flocked Suede — strong velvety sheen melts overlapping shells without needing 3D strands
          float sheen = pow(1.0 - ndv, 2.05);
          vec3 sheenCol = mix(diffuseColor.rgb * 1.15, vec3(0.99, 0.93, 0.86), 0.42);
          outgoingLight = mix(outgoingLight, outgoingLight * 0.94 + diffuseColor.rgb * 0.08, 0.45);
          outgoingLight += sheenCol * sheen * (0.34 + 0.14 * pile);
          outgoingLight += max(pile, 0.0) * 0.018;
        } else if (uFeltMode < 2.5) {
          // 2: Sculpting Clay / Bisque — wrapped matte diffuse + gentle dusty chalky grazing edge
          float chalkRim = pow(1.0 - ndv, 3.0);
          vec3 clayBounce = diffuseColor.rgb * vec3(0.96, 0.92, 0.88);
          outgoingLight = outgoingLight * 0.93 + clayBounce * 0.11;
          outgoingLight += vec3(0.94, 0.90, 0.84) * chalkRim * 0.16;
        } else {
          // 3: Soft Wax / Frosted Silicone — analytic subsurface scattering (warm apricot terminator glow)
          vec3 keyDir = normalize(vec3(-0.52, 0.62, 0.58));
          float ndl = dot(nView, keyDir);
          // Warm subsurface bleed peaking right across the light-shadow terminator
          float termBand = exp(-4.8 * ndl * ndl);
          float backScatter = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.35) * (0.45 + 0.55 * smoothstep(-0.6, 0.4, -ndl));
          vec3 sssTint = vec3(0.96, 0.50, 0.31);
          outgoingLight = outgoingLight * 0.92 + diffuseColor.rgb * vec3(0.11, 0.085, 0.072);
          outgoingLight += diffuseColor.rgb * sssTint * termBand * 0.24;
          outgoingLight += mix(diffuseColor.rgb, vec3(1.0, 0.84, 0.72), 0.55) * backScatter * 0.30;
        }
        #include <opaque_fragment>
      `);
  };

  return mat;
}
