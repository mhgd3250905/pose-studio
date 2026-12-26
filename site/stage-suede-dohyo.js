// Blender-Crafted 3D Flocked-Suede Kokugikan Ground Stage ("国技馆麂皮台" / suede-dohyo, sceneIdx 9):
//   - Seamless deep twilight-indigo velvet cyclorama bowl (inward FrontSide, zero horizon seam, 360° orbit safe)
//   - Loads site/model/stages/kokugikan-suede.glb (14.5k base tris, 880 KB, Blender 5.3 glTF 2.0 native multi-material
//     concentric circular battle floor + sand-suede Dohyo plinth + Hinoki corner Andon lanterns + Red/Blue/Front steps
//     + flanking PA speaker stacks, vertical banners, rear floor wash lights & side Judges' bench)
//   - Converts GLB PBR materials into 'photo-arch' Flocked-Suede shaders with powdery velvet grazing sheen,
//     micro-nap grain, real-time contact-hardening dancer shadow (evalPhysicalShadow) & world-lighting.js anchors.

const STAGE_GLB_SCALE = 0.56;
const STAGE_GLB_Y = -0.0012;
const STAGE_FLOOR_Y = -0.35;

function buildSuedeBowlFS(glsl) {
  return /* glsl */ `
uniform float uScene;
uniform float uArt;
uniform vec3 uLight;
uniform vec3 uShadowCol;
uniform float uShadowStr;
uniform float uContactStr;
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec3 vN;
varying vec2 vUv;
${glsl.envNoise}
${glsl.shadowCommon}
${glsl.stylizeEnv}

void main() {
  vec3 n = normalize(vN);
  vec3 wn = normalize(vWorldN);
  float r = length(vLocalPos.xz);
  float y = vLocalPos.y;
  float upF = clamp(wn.y, 0.0, 1.0);
  float wallH = smoothstep(0.6, 8.2, y);

  // Seamless velvety dusk-indigo suede studio backdrop (matches SKY_FS sceneIdx 9 cleanly!)
  vec3 floorCol  = vec3(0.022, 0.027, 0.046);
  vec3 midSlate  = vec3(0.017, 0.022, 0.040);
  vec3 zenithCol = vec3(0.008, 0.011, 0.024);
  vec3 col = mix(midSlate, floorCol, smoothstep(0.0, 0.85, upF) * (1.0 - wallH * 0.70));
  col = mix(col, zenithCol, smoothstep(2.6, 9.2, y));

  // Subtle tactile suede cyclorama micro-nap
  float nap = (efbm2(vLocalPos.xz * 1.4 + vec2(0.0, y * 0.7)) - 0.5) * 0.14
            + (evn2(vLocalPos.xz * 24.0 + vec2(y * 18.0)) - 0.5) * 0.04;
  col *= 1.0 + nap * (0.45 + 0.55 * upF);

  // Soft warm/crimson/cobalt bounce halo around the raised square Dohyo plinth base (half-size ~2.75m)
  float sqD = max(abs(vLocalPos.x), abs(vLocalPos.z));
  float dropAO = mix(0.28, 1.0, smoothstep(2.65, 3.65, sqD));
  col *= mix(1.0, dropAO, upF);
  float warmRim = exp(-sq((sqD - 2.95) / 0.85)) * smoothstep(2.45, 2.78, sqD) * upF;
  col += vec3(0.055, 0.040, 0.024) * warmRim;

  // Restrained crimson (left/west) and royal-blue (right/east) velvet gallery haze on distant backdrop curve
  float wallBand = (1.0 - upF * 0.85) * smoothstep(-0.20, 1.6, y) * (1.0 - smoothstep(3.2, 7.2, y));
  col += vec3(0.036, 0.008, 0.012) * exp(-sq((vLocalPos.x + 2.8) / 3.6)) * wallBand * 0.55;
  col += vec3(0.008, 0.022, 0.052) * exp(-sq((vLocalPos.x - 2.8) / 3.6)) * wallBand * 0.55;

  col = mix(col, zenithCol, smoothstep(6.0, 9.8, y));

  vec2 sh = evalPhysicalShadow(vWorldPos);
  float shAmt = clamp((sh.x * uShadowStr + sh.y * uContactStr * 0.35) * smoothstep(0.6, 0.0, y - ${STAGE_FLOOR_Y.toFixed(2)}) * upF, 0.0, 0.55);
  col *= 1.0 - shAmt * 0.35;

  col = stylizeStage(col, vLocalPos.xz * 0.45 + vec2(0.0, y * 0.2), 0.10, shAmt, 1.0);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
}

function buildSuedeGlbFS(glsl) {
  return /* glsl */ `
uniform float uScene;
uniform float uArt;
uniform vec3 uLight;
uniform vec3 uShadowCol;
uniform float uShadowStr;
uniform float uContactStr;
uniform vec3 uBaseCol;
uniform vec3 uSheenCol;
uniform vec3 uEmissive;
uniform float uRough;
uniform float uSheenW;
uniform float uIsEmissive;
uniform float uRecvShadow;
uniform float uHasNormal;
uniform sampler2D tNormal;
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec3 vN;
varying vec2 vUv;
${glsl.envNoise}
${glsl.shadowCommon}
${glsl.stylizeEnv}

void main() {
  vec3 n = normalize(vN);
  vec3 wn = normalize(vWorldN);
  vec3 l = normalize(uLight);
  vec3 v = vec3(0.0, 0.0, 1.0);
  float ndv = max(0.0, dot(n, v));

  if (uIsEmissive > 0.5) {
    // Warm paper Andon lanterns & recessed suede cove / step LED bars
    float core = pow(ndv, 1.25);
    vec3 em = mix(uEmissive * 0.88, max(uEmissive * 1.18, vec3(0.96, 0.92, 0.84)), core * 0.42);
    vec3 col = em;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
    return;
  }

  // Subtle suede micro-nap normal perturbation (uses packed GLB normal texture when present + analytic velvet tooth)
  vec3 micro = vec3(0.0);
  if (uHasNormal > 0.5) {
    vec3 nm = texture2D(tNormal, vUv).xyz * 2.0 - 1.0;
    micro = vec3(nm.xy * 0.12, 0.0);
  }
  vec3 sn = normalize(n + micro);
  float ndl = dot(sn, l);
  float upF = clamp(wn.y, 0.0, 1.0);

  // Soft powdery suede wrap diffuse (matches Next 04 flocked-suede!)
  float wrapNdl = clamp((ndl + 0.38) / 1.38, 0.0, 1.0);
  float lit = smoothstep(0.02, 0.92, wrapNdl);
  float hemi = 0.62 + 0.38 * (wn.y * 0.5 + 0.5);

  // Dual-scale brushed suede nap cloud + fine velvet micro-grain
  float napCloud = efbm2(vWorldPos.xz * 2.6 + vec2(vWorldPos.y * 3.1)) - 0.5;
  float flockTooth = evn2(vWorldPos.xz * 56.0 + vec2(vWorldPos.y * 48.0)) - 0.5;
  vec3 albedo = uBaseCol * (1.0 + napCloud * 0.13 + flockTooth * 0.045);

  // Warm overhead key + subtle cool indigo shadow fill
  vec3 keyLight = vec3(1.06, 1.01, 0.93) * (0.28 + 0.84 * lit);
  vec3 ambFill  = mix(vec3(0.16, 0.18, 0.28), vec3(0.32, 0.31, 0.34), hemi);
  vec3 col = albedo * (keyLight * 0.82 + ambFill * 0.58);

  // Signature Flocked-Suede powdery velvet grazing sheen (zero plastic specular glare!)
  float grazing = pow(1.0 - ndv, 2.35) * (0.38 + 0.62 * upF) * uSheenW;
  col += uSheenCol * grazing * 0.24;

  // Subtle matte broad specular only on lower-roughness champagne-gold trim
  if (uRough < 0.78) {
    vec3 h = normalize(l + v);
    float sp = pow(max(0.0, dot(sn, h)), 16.0) * (0.80 - uRough) * 0.55;
    col += (uBaseCol * 0.6 + vec3(0.35, 0.30, 0.20)) * sp;
  }

  // Subtle crimson/cobalt side atmosphere grazing on flanking props
  float sideRed  = smoothstep(0.4, -2.6, vWorldPos.x) * (1.0 - upF * 0.55);
  float sideBlue = smoothstep(-0.4, 2.6, vWorldPos.x) * (1.0 - upF * 0.55);
  col += vec3(0.045, 0.010, 0.012) * sideRed * 0.55;
  col += vec3(0.010, 0.026, 0.060) * sideBlue * 0.55;

  // Grounded contact AO near studio floor base & Dohyo deck contact
  float hBase = max(0.0, vWorldPos.y - ${STAGE_FLOOR_Y.toFixed(2)});
  col *= mix(0.62, 1.0, smoothstep(0.0, 0.16, hBase));

  // Full height-aware physical dancer shadow + dual-scale sole contact AO on the battle floor & Dohyo deck!
  vec2 sh = evalPhysicalShadow(vWorldPos);
  float recvMask = smoothstep(0.35, 0.85, upF) * uRecvShadow * smoothstep(-0.24, -0.02, vWorldPos.y);
  float shAmt = clamp((sh.x * uShadowStr + sh.y * uContactStr * (1.0 - sh.x * 0.30)) * 1.32 * recvMask, 0.0, 0.88);
  vec3 shadowTint = mix(col * vec3(0.26, 0.28, 0.38), uShadowCol * 0.85, 0.35);
  col = mix(col, shadowTint, shAmt * 0.82);

  vec3 styled = stylizeStage(col, vWorldPos.xz * 1.05, 0.04, shAmt, 1.0);
  col = mix(styled, col, 0.54);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
}

export function createSuedeDohyoStage({
  THREE,
  STAGE_VS,
  sharedUniforms,
  glsl,
  registerMat,
  makeSeamlessBowlGeo,
}) {
  const suedeGroup = new THREE.Group();
  suedeGroup.name = 'DisplayStage · suede-dohyo';

  // 1) Immediate seamless twilight-indigo velvet cyclorama bowl (ready synchronously, 360° orbit safe!)
  const bowlMat = new THREE.ShaderMaterial({
    name: 'photo-arch',
    side: THREE.FrontSide,
    vertexShader: STAGE_VS,
    fragmentShader: buildSuedeBowlFS(glsl),
    defines: { ART_STYLE: 0 },
    uniforms: { ...sharedUniforms },
  });
  registerMat(bowlMat);
  const bowlMesh = new THREE.Mesh(
    makeSeamlessBowlGeo(THREE, STAGE_FLOOR_Y, 4.40, 3.20, 10.6, 84, 26),
    bowlMat,
  );
  suedeGroup.add(bowlMesh);

  // 2) Lazy-loaded Blender GLB stage root (site/model/stages/kokugikan-suede.glb)
  const glbHost = new THREE.Group();
  glbHost.name = 'KokugikanSuedeGLB';
  glbHost.scale.setScalar(STAGE_GLB_SCALE);
  glbHost.position.set(0, STAGE_GLB_Y, 0);
  suedeGroup.add(glbHost);

  const suedeGlbFS = buildSuedeGlbFS(glsl);
  const matCache = new Map();
  let loadPromise = null;
  let loaded = false;

  // Placeholder 1x1 neutral normal texture for materials without a normal map
  const flatNormalTex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  flatNormalTex.needsUpdate = true;

  function convertGlbMaterial(srcMat, recvShadow) {
    const cacheKey = `${srcMat?.uuid || 'default'}_${recvShadow ? 1 : 0}`;
    if (matCache.has(cacheKey)) return matCache.get(cacheKey);

    const base = srcMat?.color ? [srcMat.color.r, srcMat.color.g, srcMat.color.b] : [0.5, 0.45, 0.4];
    const em = srcMat?.emissive ? [srcMat.emissive.r, srcMat.emissive.g, srcMat.emissive.b] : [0, 0, 0];
    const emStr = srcMat?.emissiveIntensity ?? 1.0;
    const isEmissive = (em[0] + em[1] + em[2]) * emStr > 0.12;
    const rough = Number.isFinite(srcMat?.roughness) ? srcMat.roughness : 0.86;
    const sheenCol = srcMat?.sheenColor
      ? [srcMat.sheenColor.r, srcMat.sheenColor.g, srcMat.sheenColor.b]
      : base.map(c => Math.min(1, c * 1.25 + 0.07));
    const sheenW = Number.isFinite(srcMat?.sheen) ? srcMat.sheen : 0.82;
    const nMap = srcMat?.normalMap || null;
    if (nMap) {
      nMap.wrapS = THREE.RepeatWrapping;
      nMap.wrapT = THREE.RepeatWrapping;
    }

    const mat = new THREE.ShaderMaterial({
      name: 'photo-arch',
      side: THREE.FrontSide,
      vertexShader: STAGE_VS,
      fragmentShader: suedeGlbFS,
      defines: { ART_STYLE: 0 },
      uniforms: {
        ...sharedUniforms,
        uBaseCol: { value: new THREE.Vector3(...base) },
        uSheenCol: { value: new THREE.Vector3(...sheenCol) },
        uEmissive: { value: new THREE.Vector3(em[0] * Math.min(1.8, emStr), em[1] * Math.min(1.8, emStr), em[2] * Math.min(1.8, emStr)) },
        uRough: { value: rough },
        uSheenW: { value: sheenW },
        uIsEmissive: { value: isEmissive ? 1.0 : 0.0 },
        uRecvShadow: { value: recvShadow ? 1.0 : 0.0 },
        uHasNormal: { value: nMap ? 1.0 : 0.0 },
        tNormal: { value: nMap || flatNormalTex },
      },
    });
    registerMat(mat);
    matCache.set(cacheKey, mat);
    return mat;
  }

  function ensureReady(onLoaded) {
    if (loaded) return Promise.resolve(false);
    if (!loadPromise) {
      loadPromise = (async () => {
        const { GLTFLoader } = await import('./vendor/addons/GLTFLoader.js');
        const url = new URL('./model/stages/kokugikan-suede.glb', import.meta.url).href;
        const gltf = await new GLTFLoader().loadAsync(url);
        const root = gltf.scene;
        root.traverse(obj => {
          if (!obj.isMesh) return;
          obj.userData.__noPick = true;
          const lname = (obj.name || '').toLowerCase();
          const isDeck = lname.includes('battle_floor') || lname.includes('dohyo_square') || lname.includes('tawara') || lname.includes('shikiri') || lname.includes('cardinal_tick') || lname.includes('floor_center');
          if (isDeck) obj.userData.__propOccluder = true;
          if (Array.isArray(obj.material)) {
            obj.material = obj.material.map(m => convertGlbMaterial(m, isDeck));
          } else {
            obj.material = convertGlbMaterial(obj.material, isDeck);
          }
          obj.castShadow = false;
          obj.receiveShadow = false;
        });
        glbHost.add(root);
        loaded = true;
        onLoaded?.();
        return true;
      })().catch(err => {
        loadPromise = null;
        console.warn('[suede-dohyo] stage GLB load failed:', err);
        return false;
      });
    }
    return loadPromise;
  }

  suedeGroup.userData.ensureReady = ensureReady;
  return suedeGroup;
}
