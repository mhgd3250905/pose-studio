// Procedural 3D Street-Dance & Hip-Hop Graffiti Art Stages for Pose Studio V4:
//   - battle-stage    (sceneIdx 5): Red Bull BC One / underground battle arena with 3D box-truss light rig,
//                                   volumetric spotlight cones, glowing split-LED battle deck & PA stacks
//   - graffiti-cypher (sceneIdx 6): Sweeping 230-deg curved wildstyle graffiti concrete underpass wall,
//                                   caged street lamps, 3D boombox/PA stack, milk crates & spray-paint cans
//   - neon-block      (sceneIdx 7): Spider-Verse / Bomb Rush Cyberfunk neon street-art diorama deck with
//                                   wet-puddle neon sheen, hazard-stripe curb & sculpted 3D neon-tube art
//
// All surround bowls and curved walls are single-sided inward-facing (FrontSide), so 360-deg orbits
// and wide zoomed-out cameras look cleanly through near walls with zero pop-in or blocking.
// All opaque `'photo-arch'` shaders preserve exact `void main() {`, `vec3 n = normalize(vN);`,
// `vec2 sh = evalPhysicalShadow(vWorldPos);` (where shadowed) and `gl_FragColor = vec4(col, 1.0);`
// anchors expected by site/world-lighting.js.

import {
  getGraffitiWallTexture,
  getBattleDeckTexture,
  getNeonFloorTexture,
} from './stage-graffiti.js';

const STAGE_VS = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec3 vN;
varying vec2 vUv;
void main() {
  vUv = uv;
  vLocalPos = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldN = normalize(mat3(modelMatrix) * normal);
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// Reusable 3D volumetric spotlight cone / neon wash beam shader (AdditiveBlending, depthWrite: false).
const VOL_BEAM_VS = /* glsl */ `
varying vec3 vN;
varying vec3 vViewDir;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const VOL_BEAM_FS = /* glsl */ `
uniform vec3 uBeamCol;
uniform float uOpacity;
uniform float uSeed;
varying vec3 vN;
varying vec3 vViewDir;
varying vec2 vUv;
void main() {
  float ndv = abs(dot(normalize(vN), normalize(vViewDir)));
  float edge = pow(clamp(ndv, 0.0, 1.0), 1.85);
  float topFade = smoothstep(1.0, 0.86, vUv.y);
  float botFade = smoothstep(0.0, 0.52, vUv.y);
  float vFade = pow(clamp(vUv.y, 0.0, 1.0), 0.72) * topFade * botFade;
  float shafts = 0.84 + 0.16 * sin(vUv.x * 31.4159 + uSeed) * sin(vUv.x * 12.566 - uSeed * 0.7);
  float coreBoost = 1.0 + 0.45 * pow(clamp(ndv, 0.0, 1.0), 4.0) * smoothstep(0.35, 0.92, vUv.y);
  float alpha = edge * vFade * shafts * uOpacity;
  vec3 col = uBeamCol * coreBoost;
  gl_FragColor = vec4(col * alpha, alpha);
  #include <colorspace_fragment>
}
`;

// Reusable outer optical bloom halo for 3D neon glass tubes & LED perimeter rims (AdditiveBlending).
const NEON_HALO_FS = /* glsl */ `
uniform vec3 uGlowCol;
uniform float uIntensity;
varying vec3 vN;
varying vec3 vViewDir;
varying vec2 vUv;
void main() {
  float ndv = max(0.0, dot(normalize(vN), normalize(vViewDir)));
  float glow = pow(ndv, 2.35) * uIntensity;
  gl_FragColor = vec4(uGlowCol * glow, glow);
  #include <colorspace_fragment>
}
`;

// Reusable opaque 3D stage prop & hardware shader (truss steel, PA speakers, boombox, crates, spray cans, neon glass cores).
function buildStagePropFS(glsl) {
  return /* glsl */ `
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uEmissive;
uniform vec3 uLight;
uniform float uSpec;
uniform float uKind;    // 0=solid hardware/metal/wood, 1=speaker woofer/grill, 2=painted curb, 3=emissive neon/lens core
uniform float uDark;
uniform float uGroundY;
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec3 vN;
varying vec2 vUv;
${glsl.envNoise}
${glsl.stylizeEnv}

void main() {
  vec3 n = normalize(vN);
  vec3 wn = normalize(vWorldN);
  vec3 l = normalize(uLight);
  vec3 v = vec3(0.0, 0.0, 1.0);
  float ndl = dot(n, l);
  float ndv = max(0.0, dot(n, v));

  if (uKind > 2.5) {
    // 3: Emissive neon glass tube core / spotlight lens / LED bar (hot white center, saturated edge!)
    float core = pow(ndv, 1.45);
    vec3 hotCore = mix(uEmissive, max(uEmissive * 1.15, vec3(0.95, 0.96, 1.0)), core * 0.58);
    vec3 col = hotCore;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
    return;
  }

  float lit = smoothstep(-0.22, 0.55, ndl);
  float upF = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(uColB, uColA, 0.25 + 0.75 * lit);
  col *= 0.84 + 0.22 * upF;

  // Fine industrial surface micro-grain (subtle painted steel / tolex / concrete tooth).
  float grain = evn2(vWorldPos.xz * 26.0 + vec2(vWorldPos.y * 22.0)) - 0.5;
  col *= 1.0 + grain * 0.045;

  if (uKind > 1.5) {
    // 2: Weathered urban concrete curb with diagonal hazard yellow/black street paint wear
    float grime = efbm2(vWorldPos.xz * 6.5 + vec2(vWorldPos.y * 9.0));
    float stripe = step(0.0, sin((vLocalPos.x * 16.0 + vLocalPos.y * 12.0)));
    float paintWear = smoothstep(0.30, 0.72, grime);
    vec3 hazardY = vec3(0.82, 0.54, 0.025);
    vec3 hazardK = vec3(0.024, 0.026, 0.036);
    float sideMask = 1.0 - smoothstep(0.55, 0.85, abs(wn.y));
    vec3 paintCol = mix(hazardK, hazardY, stripe);
    col = mix(col * (0.76 + 0.36 * grime), paintCol * (0.68 + 0.45 * lit), sideMask * paintWear * 0.72);
  } else if (uKind > 0.5) {
    // 1: Perforated PA speaker grill / concentric acoustic woofer cone ridges
    float mesh = 0.5 + 0.5 * sin(vUv.x * 94.0) * sin(vUv.y * 94.0);
    float rad = length(vUv - 0.5) * 2.0;
    float rings = 0.5 + 0.5 * sin(rad * 28.0);
    col *= mix(0.76 + 0.28 * mesh, 0.80 + 0.24 * rings, smoothstep(0.95, 0.15, rad));
  }

  // Crisp metallic / glossy specular catch + subtle colored rim wrap so dark props read with 3D depth.
  if (uSpec > 0.01) {
    vec3 h = normalize(l + v);
    float sp = pow(max(0.0, dot(n, h)), 28.0) * uSpec;
    col += (uColA * 0.65 + vec3(0.32, 0.34, 0.38)) * sp;
  }
  float rim = pow(1.0 - ndv, 2.8) * (0.35 + 0.65 * upF);
  col += (uDark > 0.5 ? vec3(0.055, 0.115, 0.165) : vec3(0.08, 0.07, 0.055)) * rim;

  // Grounded contact AO near base floor elevation.
  float hAbove = max(0.0, vWorldPos.y - uGroundY);
  col *= mix(0.52, 1.0, smoothstep(0.0, 0.14, hAbove));

  col = stylizeStage(col, vWorldPos.xz * 1.4 + vec2(0.0, vWorldPos.y * 0.9), 0.08, 0.0, uDark);
  col += uEmissive;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
}

// ============================================================================
// STAGE 1: battle-stage (sceneIdx 5) — Underground Red Bull BC One Battle Arena
// ============================================================================
function buildBattleDeckFS(glsl) {
  return /* glsl */ `
uniform sampler2D tBattleDeck;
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
  float ang = atan(vLocalPos.z, vLocalPos.x);
  float upF = clamp(wn.y, 0.0, 1.0);

  // Classify battle deck bands:
  //   top marley dance deck + steel chamfer: y > -0.020
  //   recessed glowing perimeter LED tube:   -0.056 < y <= -0.020
  //   chunky chamfered steel truss skirt:    y <= -0.056
  float isTop = smoothstep(-0.0215, -0.0185, y);
  float isLed = (1.0 - isTop) * smoothstep(-0.0575, -0.0545, y);
  float isSkirt = clamp(1.0 - isTop - isLed, 0.0, 1.0);

  // Split arena LED color around perimeter: warm amber-gold front-left <-> electric cyan back-right + hot magenta transition!
  float splitT = smoothstep(-0.55, 0.55, sin(ang - 0.62));
  float magBand = exp(-sq((sin(ang - 0.62)) / 0.34));
  vec3 ledAmber = vec3(1.18, 0.50, 0.03);   // #FFB020 warm gold-amber
  vec3 ledCyan  = vec3(0.04, 0.88, 1.18);   // #00E5FF electric cyan
  vec3 ledMag   = vec3(1.10, 0.06, 0.34);   // #FF2E7A hot magenta accent
  vec3 ledHue = mix(ledAmber, ledCyan, splitT);
  ledHue = mix(ledHue, ledMag, magBand * 0.58);

  // 1) Top battle deck: crisp Canvas2D scuffed marley + graphic arena rings + overhead spotlight sheen
  // Invert Z -> V so Canvas2D top (v=1) maps to far -Z and bottom (v=0) maps to near +Z (text reads right-side-up!).
  vec2 deckUv = clamp(vec2(0.5 + vLocalPos.x / (1.48 * 2.0), 0.5 - vLocalPos.z / (1.48 * 2.0)), 0.002, 0.998);
  vec3 texCol = texture2D(tBattleDeck, deckUv).rgb;
  // Center overhead spotlight pool + subtle dual colored arena wash on marley floor
  float spotPool = mix(0.68, 1.16, exp(-sq(r / 1.18)));
  float leftWarm = exp(-sq(length(vLocalPos.xz - vec2(-0.58, 0.32)) / 0.95));
  float rightCool = exp(-sq(length(vLocalPos.xz - vec2(0.62, -0.28)) / 0.95));
  vec3 topCol = texCol * spotPool;
  topCol += vec3(0.055, 0.028, 0.006) * leftWarm;
  topCol += vec3(0.006, 0.044, 0.068) * rightCool;
  // Subtle glossy dance-marley sheen catching overhead arena beams
  vec3 viewW = normalize(cameraPosition - vWorldPos);
  vec3 reflW = reflect(-viewW, wn);
  float marleySpec = pow(max(0.0, dot(reflW, normalize(vec3(-0.35, 0.88, -0.32)))), 14.0);
  float marleySpec2 = pow(max(0.0, dot(reflW, normalize(vec3(0.42, 0.84, -0.34)))), 14.0);
  float scuffMod = 0.65 + 0.35 * efbm2(vLocalPos.xz * 7.5);
  topCol += vec3(0.11, 0.072, 0.028) * marleySpec * scuffMod * upF;
  topCol += vec3(0.022, 0.095, 0.135) * marleySpec2 * scuffMod * upF;
  // Crisp brushed dark-steel edge bevel around outer rim (r = 1.445..1.480)
  float rimSteel = smoothstep(1.438, 1.454, r);
  vec3 steelRim = vec3(0.055, 0.064, 0.082) * (0.70 + 0.55 * max(0.0, dot(wn, normalize(vec3(-0.36, 0.80, 0.48)))));
  topCol = mix(topCol, steelRim + ledHue * 0.08, rimSteel);

  // 2) Glowing recessed perimeter LED light-tube channel
  float tubeCore = smoothstep(0.0, 0.85, 1.0 - abs((y + 0.038) / 0.018));
  float ledSeg = 0.82 + 0.18 * smoothstep(-0.2, 0.4, sin(ang * 32.0));
  vec3 ledCol = mix(ledHue * 0.28, ledHue * 1.25 + vec3(0.22), tubeCore) * ledSeg;

  // 3) Chunky dark-steel truss skirt (y = -0.056..-0.220) with industrial vertical rib relief + LED bounce
  vec3 keyW = normalize(vec3(-0.36, 0.80, 0.48));
  float ndl = max(0.0, dot(wn, keyW));
  float ribs = 0.5 + 0.5 * sin(ang * 48.0);
  float boltBand = smoothstep(0.75, 0.95, ribs) * smoothstep(-0.18, -0.09, y) * (1.0 - smoothstep(-0.08, -0.06, y));
  vec3 skirtCol = vec3(0.018, 0.022, 0.032) * (0.72 + 0.55 * ndl + 0.18 * ribs);
  skirtCol += vec3(0.022, 0.026, 0.036) * boltBand;
  // Colored bounce from the LED light-tube directly onto the steel skirt below
  float ledBounce = exp(-sq((y + 0.065) / 0.065));
  skirtCol += ledHue * ledBounce * 0.18;
  skirtCol *= mix(0.55, 1.0, smoothstep(-0.220, -0.150, y));

  vec3 col = topCol * isTop + ledCol * isLed + skirtCol * isSkirt;

  // Full height-relative physical shadow + dual-scale sole contact AO on the battle deck!
  vec2 sh = evalPhysicalShadow(vWorldPos);
  float recvMask = smoothstep(0.35, 0.85, upF) * isTop;
  float shAmt = clamp((sh.x * uShadowStr + sh.y * uContactStr * (1.0 - sh.x * 0.30)) * 1.38 * recvMask, 0.0, 0.90);
  col = mix(col, col * vec3(0.24, 0.26, 0.34), shAmt * 0.82);

  vec3 styled = stylizeStage(col, vLocalPos.xz * 1.15, 0.04, shAmt, 1.0);
  // Keep vibrant arena deck graphics & emissive LED rim punchy across all 16 art styles!
  col = mix(styled, col, isLed * 0.88 + isTop * 0.26);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
}

function buildBattleBowlFS(glsl) {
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
  float ang = atan(vLocalPos.z, vLocalPos.x);
  float upF = clamp(wn.y, 0.0, 1.0);
  float wallH = smoothstep(0.6, 7.6, y);

  // Seamless dark underground concert-arena surround (zero horizon seam, matches SKY_FS #0A0D18 zenith!)
  vec3 floorDark = vec3(0.0046, 0.0062, 0.0128); // #0D101B velvety midnight navy
  vec3 wallMid   = vec3(0.0055, 0.0076, 0.0162);
  vec3 zenithCol = vec3(0.0032, 0.0046, 0.0108); // #0A0D18 match
  vec3 col = mix(wallMid, floorDark, smoothstep(0.0, 0.85, upF) * (1.0 - wallH * 0.65));
  col = mix(col, zenithCol, smoothstep(2.6, 8.6, y));

  // Subtle glossy arena concrete floor sheen + colored bounce reflections of the battle deck's split LED rim!
  float concreteTex = efbm2(vLocalPos.xz * 1.8) - 0.5;
  col *= 1.0 + concreteTex * 0.14 * upF;
  float splitT = smoothstep(-0.55, 0.55, sin(ang - 0.62));
  float magBand = exp(-sq(sin(ang - 0.62) / 0.36));
  vec3 ledCol = mix(vec3(0.95, 0.42, 0.04), vec3(0.03, 0.72, 0.96), splitT);
  ledCol = mix(ledCol, vec3(0.92, 0.06, 0.30), magBand * 0.52);
  float deckRefl = exp(-sq((r - 1.72) / 0.85)) * smoothstep(1.44, 1.62, r) * upF;
  col += ledCol * deckRefl * 0.085;

  // Heavy grounded drop-shadow immediately around the battle deck base (r = 1.48..2.22m)
  float dropAO = mix(0.18, 1.0, smoothstep(1.48, 2.25, r));
  col *= mix(1.0, dropAO, upF);

  // Atmospheric concert haze glow & soft distant arena rig bokeh lights along mid-horizon wall
  float wallBand = (1.0 - upF * 0.85) * smoothstep(-0.15, 1.25, y) * (1.0 - smoothstep(2.4, 5.8, y));
  float leftHaze = exp(-sq((vLocalPos.x + 2.8) / 3.4));
  float rightHaze = exp(-sq((vLocalPos.x - 2.8) / 3.4));
  col += vec3(0.085, 0.035, 0.008) * leftHaze * wallBand * 0.42;
  col += vec3(0.008, 0.052, 0.095) * rightHaze * wallBand * 0.48;
  col += vec3(0.062, 0.008, 0.038) * exp(-sq(vLocalPos.x / 2.6)) * wallBand * 0.28;

  // Soft out-of-focus distant arena light bokeh orbs (cleanly above horizon, zero sharp clutter)
  vec2 bGrid = vec2(ang * 7.5, y * 1.45);
  vec2 bId = floor(bGrid);
  vec2 bUv = fract(bGrid) - 0.5;
  float bSeed = evn2(bId * 1.73 + 3.1);
  vec2 bOff = vec2(evn2(bId + 11.4) - 0.5, evn2(bId + 27.9) - 0.5) * 0.48;
  float bDist = length(bUv - bOff);
  float bokeh = smoothstep(0.24, 0.06, bDist) * step(0.62, bSeed) * wallBand * (1.0 - smoothstep(1.8, 3.6, y));
  vec3 bCol = bSeed > 0.84 ? vec3(0.95, 0.48, 0.08) : (bSeed > 0.72 ? vec3(0.08, 0.78, 1.0) : vec3(0.92, 0.14, 0.46));
  col += bCol * bokeh * 0.085;

  // Seamless zenith blend above y = 5.4..8.8m
  col = mix(col, zenithCol, smoothstep(5.4, 8.8, y));

  vec2 sh = evalPhysicalShadow(vWorldPos);
  float shAmt = clamp((sh.x * uShadowStr + sh.y * uContactStr * 0.4) * smoothstep(0.6, 0.0, y + 0.22) * upF, 0.0, 0.65);
  col *= 1.0 - shAmt * 0.45;

  col = stylizeStage(col, vLocalPos.xz * 0.55 + vec2(0.0, y * 0.22), 0.12, shAmt, 1.0);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
}

// ============================================================================
// STAGE 2: graffiti-cypher (sceneIdx 6) — Underground Wildstyle Graffiti Wall
// ============================================================================
function buildGraffitiWallFS(glsl) {
  return /* glsl */ `
uniform sampler2D tGraffitiWall;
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
  float y = vLocalPos.y;
  float ang = atan(vLocalPos.x, -vLocalPos.z); // 0 directly behind dancer (-Z), - left, + right

  // Sample 2048x1024 wildstyle graffiti mural cleanly across y = 0..3.65m; raw concrete beam above 3.65m.
  vec2 mUv = vec2(vUv.x, clamp(y / 3.68, 0.002, 0.996));
  vec3 muralCol = texture2D(tGraffitiWall, mUv).rgb;

  // Raw weathered concrete above the mural line (y > 3.55..4.55m)
  float topConcMask = smoothstep(3.52, 3.74, y);
  float concN = efbm2(vec2(ang * 6.5, y * 3.8));
  vec3 upperConcrete = mix(vec3(0.072, 0.074, 0.082), vec3(0.118, 0.116, 0.112), concN);
  vec3 baseCol = mix(muralCol, upperConcrete, topConcMask);

  // Subtle concrete architectural surface relief & weathered spray-paint tooth
  float tooth = evn2(vec2(ang * 80.0, y * 22.0)) - 0.5;
  baseCol *= 1.0 + tooth * 0.032;

  // Golden-hour urban underpass lighting: warm diagonal afternoon sunbeam slash + cool street-sky fill
  vec3 sunW = normalize(vec3(-0.64, 0.56, 0.52));
  float ndl = dot(wn, sunW) * 0.5 + 0.5;
  float diagSlash = smoothstep(0.15, 0.72, sin((ang * 1.45 - y * 0.42) + 0.65));
  vec3 lightTint = mix(vec3(0.68, 0.74, 0.86), vec3(1.16, 1.04, 0.88), clamp(ndl * 0.72 + diagSlash * 0.35, 0.0, 1.0));
  vec3 col = baseCol * lightTint;

  // Warm downward cone pools from the 3 industrial caged street-lamps mounted high on the wall (-42, 0, +42 deg, y=3.30m)
  float lampPool = 0.0;
  for (int i = -1; i <= 1; i++) {
    float la = float(i) * 0.733; // +-42 deg
    float da = ang - la;
    float dy = max(0.0, 3.25 - y);
    float cone = exp(-sq(da / (0.18 + dy * 0.16))) * exp(-dy * 0.42) * smoothstep(3.45, 3.15, y);
    lampPool += cone;
  }
  col += baseCol * vec3(0.42, 0.28, 0.12) * lampPool * 0.85 + vec3(0.055, 0.034, 0.012) * lampPool * 0.55;

  // Subtle street-level curb grime / contact moisture AO (y = 0..0.38m) & soffit overhang shadow (y = 4.05..4.55m)
  col *= mix(0.56, 1.0, smoothstep(0.0, 0.36, y));
  col *= mix(1.0, 0.58, smoothstep(3.98, 4.52, y));

  // Soft physical shadow reception on wall (if character casts near wall at low angles)
  vec2 sh = evalPhysicalShadow(vWorldPos);
  float shAmt = clamp(sh.x * uShadowStr * 0.62 * smoothstep(3.2, 0.5, y), 0.0, 0.58);
  col = mix(col, col * vec3(0.52, 0.54, 0.64), shAmt);

  // Harmonize across art styles while preserving rich wildstyle graffiti chroma!
  vec3 styled = stylizeStage(col, vec2(ang * 2.4, y * 0.72), 0.10, shAmt, 0.0);
  col = mix(styled, col, 0.36);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
}

// ============================================================================
// STAGE 3: neon-block (sceneIdx 7) — Spider-Verse / Cyberfunk Neon Street Deck
// ============================================================================
function buildNeonDeckFS(glsl) {
  return /* glsl */ `
uniform sampler2D tNeonFloor;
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
  float ang = atan(vLocalPos.z, vLocalPos.x);
  float upF = clamp(wn.y, 0.0, 1.0);

  // Classify neon street diorama platform bands:
  //   top wet street-art asphalt deck:         y > -0.024
  //   chunky painted yellow/black street curb: -0.142 < y <= -0.024
  //   recessed glowing under-curb neon strip:  -0.174 < y <= -0.142
  //   grounded dark asphalt base footing:      y <= -0.174
  float isTop   = smoothstep(-0.0255, -0.0225, y);
  float isCurb  = (1.0 - isTop) * smoothstep(-0.1435, -0.1405, y);
  float isUnder = (1.0 - isTop - isCurb) * smoothstep(-0.1755, -0.1725, y);
  float isBase  = clamp(1.0 - isTop - isCurb - isUnder, 0.0, 1.0);

  // Alternating vibrant Spider-Verse cyan / hot-magenta / acid-gold neon perimeter hue
  float neonWave = sin(ang * 2.0 + 0.55);
  vec3 neonCyan = vec3(0.02, 0.90, 1.22);   // #00E5FF
  vec3 neonMag  = vec3(1.18, 0.05, 0.38);   // #FF2A85
  vec3 neonGold = vec3(1.14, 0.80, 0.04);   // #FFE02E
  vec3 underHue = mix(neonMag, neonCyan, smoothstep(-0.45, 0.45, neonWave));

  // 1) Top street-art asphalt deck sampling getNeonFloorTexture + wet-puddle neon reflections!
  // Invert Z -> V so Canvas2D top (v=1) maps to far -Z and bottom (v=0) maps to near +Z (text reads right-side-up!).
  vec2 deckUv = clamp(vec2(0.5 + vLocalPos.x / (1.46 * 2.0), 0.5 - vLocalPos.z / (1.46 * 2.0)), 0.002, 0.998);
  vec3 texCol = texture2D(tNeonFloor, deckUv).rgb;
  float poolLit = mix(0.76, 1.15, exp(-sq(r / 1.25)));
  vec3 topCol = texCol * poolLit;

  // Wet rain-puddle mask: darkens wet asphalt slightly & reflects bright cyan/magenta/gold neon pools!
  float puddleN = efbm2(vLocalPos.xz * 1.55 + vec2(2.4, -1.7));
  float puddleN2 = efbm2(vLocalPos.xz * 3.4 - vec2(1.2, 3.1));
  float wetMask = smoothstep(0.46, 0.66, puddleN * 0.72 + puddleN2 * 0.28) * smoothstep(1.38, 1.12, r) * upF;
  vec3 viewW = normalize(cameraPosition - vWorldPos);
  vec3 reflW = reflect(-viewW, wn);
  float fres = pow(1.0 - max(0.0, dot(wn, viewW)), 2.2);
  float reflCyan = pow(max(0.0, dot(reflW, normalize(vec3(-0.48, 0.52, -0.70)))), 5.0);
  float reflMag  = pow(max(0.0, dot(reflW, normalize(vec3(0.50, 0.50, -0.70)))), 5.0);
  float reflGold = pow(max(0.0, dot(reflW, normalize(vec3(-0.36, 0.68, -0.63)))), 9.0);
  topCol = mix(topCol, topCol * 0.72, wetMask * 0.55);
  topCol += (neonCyan * reflCyan * 0.34 + neonMag * reflMag * 0.34 + neonGold * reflGold * 0.22) * wetMask * (0.38 + 0.82 * fres);
  // Subtle general asphalt neon bounce sheen even outside puddles
  topCol += (neonCyan * 0.032 * smoothstep(0.6, -0.8, vLocalPos.x) + neonMag * 0.032 * smoothstep(-0.6, 0.8, vLocalPos.x)) * upF;

  // Beveled weathered concrete curb rim along r = 1.40..1.47
  float curbRim = smoothstep(1.39, 1.425, r);
  float stripeA = step(0.0, sin(ang * 24.0 + y * 28.0));
  vec3 bevelCol = mix(vec3(0.055, 0.052, 0.075), vec3(0.76, 0.58, 0.03), stripeA * 0.55);
  topCol = mix(topCol, bevelCol, curbRim * 0.82);

  // 2) Chunky painted urban street-curb vertical edge with diagonal yellow/black hazard stripes + neon drip accents!
  vec3 keyW = normalize(vec3(-0.48, 0.66, 0.58));
  float ndl = max(0.0, dot(wn, keyW));
  float hazard = step(0.0, sin(ang * 22.0 + y * 36.0));
  float wear = efbm2(vec2(ang * 14.0, y * 26.0));
  vec3 curbY = vec3(0.92, 0.66, 0.025);
  vec3 curbK = vec3(0.018, 0.018, 0.032);
  vec3 curbCol = mix(curbK, curbY, hazard) * (0.48 + 0.65 * ndl) * (0.78 + 0.34 * wear);
  // Subtle paint drips in neon pink/cyan along curb edge
  float dripNoise = efbm2(vec2(ang * 32.0, y * 8.0));
  float dripMask = smoothstep(0.68, 0.82, dripNoise) * smoothstep(-0.12, -0.03, y);
  curbCol = mix(curbCol, underHue * 0.55, dripMask * 0.62);
  // Under-curb neon bounce lighting the lower concrete lip
  curbCol += underHue * exp(-sq((y + 0.142) / 0.038)) * 0.24;

  // 3) Recessed glowing under-curb neon tube
  float uCore = smoothstep(0.0, 0.88, 1.0 - abs((y + 0.158) / 0.016));
  vec3 underCol = mix(underHue * 0.30, underHue * 1.32 + vec3(0.20), uCore);

  // 4) Dark asphalt footing grounded at y = -0.20
  vec3 baseCol = vec3(0.014, 0.012, 0.028) * (0.65 + 0.45 * ndl) + underHue * 0.14 * smoothstep(-0.20, -0.172, y);

  vec3 col = topCol * isTop + curbCol * isCurb + underCol * isUnder + baseCol * isBase;

  // Full height-relative physical shadow + dual-scale sole contact AO on the neon deck!
  vec2 sh = evalPhysicalShadow(vWorldPos);
  float recvMask = smoothstep(0.35, 0.85, upF) * isTop;
  float shAmt = clamp((sh.x * uShadowStr + sh.y * uContactStr * (1.0 - sh.x * 0.30)) * 1.38 * recvMask, 0.0, 0.90);
  col = mix(col, col * vec3(0.24, 0.20, 0.36), shAmt * 0.82);

  vec3 styled = stylizeStage(col, vLocalPos.xz * 1.15, 0.04, shAmt, 1.0);
  col = mix(styled, col, isUnder * 0.90 + isTop * 0.28 + isCurb * 0.24);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
}

function buildNeonBowlFS(glsl) {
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
  float ang = atan(vLocalPos.z, vLocalPos.x);
  float upF = clamp(wn.y, 0.0, 1.0);
  float wallH = smoothstep(0.5, 7.6, y);

  // Seamless Spider-Verse deep violet-indigo night cyclorama (matches SKY_FS #1A0E33 -> #0A0818!)
  vec3 floorCol  = vec3(0.0082, 0.0052, 0.0225); // deep indigo-asphalt
  vec3 midViolet = vec3(0.0145, 0.0068, 0.0380); // #1A0E33 mid horizon violet
  vec3 zenithCol = vec3(0.0038, 0.0032, 0.0125); // #0A0818 zenith match
  vec3 col = mix(midViolet, floorCol, smoothstep(0.0, 0.85, upF) * (1.0 - wallH * 0.65));
  col = mix(col, zenithCol, smoothstep(2.4, 8.6, y));

  // Wet outer night pavement texture + vibrant neon under-curb reflection pool around platform
  float wetPatch = smoothstep(0.36, 0.72, efbm2(vLocalPos.xz * 1.45 + 1.8));
  float neonWave = sin(ang * 2.0 + 0.55);
  vec3 underHue = mix(vec3(1.05, 0.06, 0.36), vec3(0.02, 0.82, 1.12), smoothstep(-0.45, 0.45, neonWave));
  float curbRefl = exp(-sq((r - 1.72) / 0.92)) * smoothstep(1.44, 1.62, r) * upF;
  col += underHue * curbRefl * (0.075 + 0.085 * wetPatch);

  // Heavy grounded drop-shadow immediately around the street-curb platform base
  float dropAO = mix(0.16, 1.0, smoothstep(1.47, 2.25, r));
  col *= mix(1.0, dropAO, upF);

  // Atmospheric Spider-Verse cyan/magenta horizon glow + subtle distant cyber-city bokeh orbs
  float wallBand = (1.0 - upF * 0.82) * smoothstep(-0.15, 1.15, y) * (1.0 - smoothstep(2.6, 6.2, y));
  float leftCyan = exp(-sq((vLocalPos.x + 2.4) / 3.2));
  float rightMag = exp(-sq((vLocalPos.x - 2.4) / 3.2));
  col += vec3(0.008, 0.078, 0.125) * leftCyan * wallBand * 0.56;
  col += vec3(0.115, 0.012, 0.058) * rightMag * wallBand * 0.56;

  // Whisper-subtle pop-art halftone dot shimmer inside the colored horizon glow (Spider-Verse signature!)
  vec2 hCell = fract(vec2(ang * 38.0, y * 10.5)) - 0.5;
  float hDot = smoothstep(0.28, 0.14, length(hCell)) * wallBand * (1.0 - smoothstep(1.8, 3.8, y));
  col += mix(vec3(0.012, 0.052, 0.082), vec3(0.075, 0.010, 0.042), smoothstep(-2.0, 2.0, vLocalPos.x)) * hDot * 0.32;

  // Distant soft cyber-city neon bokeh lights
  vec2 bGrid = vec2(ang * 8.0, y * 1.55);
  vec2 bId = floor(bGrid);
  vec2 bUv = fract(bGrid) - 0.5;
  float bSeed = evn2(bId * 2.13 + 5.7);
  vec2 bOff = vec2(evn2(bId + 9.2) - 0.5, evn2(bId + 19.7) - 0.5) * 0.46;
  float bokeh = smoothstep(0.24, 0.05, length(bUv - bOff)) * step(0.58, bSeed) * wallBand * (1.0 - smoothstep(2.0, 3.8, y));
  vec3 bCol = bSeed > 0.84 ? vec3(1.0, 0.78, 0.08) : (bSeed > 0.70 ? vec3(0.05, 0.85, 1.0) : vec3(1.0, 0.12, 0.48));
  col += bCol * bokeh * 0.095;

  col = mix(col, zenithCol, smoothstep(5.4, 8.8, y));

  vec2 sh = evalPhysicalShadow(vWorldPos);
  float shAmt = clamp((sh.x * uShadowStr + sh.y * uContactStr * 0.4) * smoothstep(0.6, 0.0, y + 0.20) * upF, 0.0, 0.65);
  col *= 1.0 - shAmt * 0.45;

  col = stylizeStage(col, vLocalPos.xz * 0.55 + vec2(0.0, y * 0.22), 0.12, shAmt, 1.0);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
}

// ============================================================================
// Geometry Builders (All normals/winding verified for Three.js r170 FrontSide)
// ============================================================================

// Single continuous seamless inward-facing cyclorama bowl (TOP -> DOWN -> INWARD winding => inward FrontSide + upward floor).
function makeSeamlessBowlGeo(THREE, floorY, flatR, filletR, topY, radialSegs = 80, filletSegs = 26) {
  const pts = [];
  const wallR = flatR + filletR;
  pts.push(new THREE.Vector2(wallR, topY));
  pts.push(new THREE.Vector2(wallR, floorY + filletR + (topY - floorY - filletR) * 0.5));
  for (let i = 0; i <= filletSegs; i++) {
    const t = i / filletSegs;
    const a = t * Math.PI * 0.5;
    pts.push(new THREE.Vector2(flatR + filletR * Math.cos(a), floorY + filletR * (1.0 - Math.sin(a))));
  }
  for (let i = 1; i <= 14; i++) {
    const t = i / 14;
    pts.push(new THREE.Vector2(flatR * (1.0 - t), floorY));
  }
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.computeVertexNormals();
  return geo;
}

// Outward-facing sculpted circular stage deck with recessed glowing perimeter channel (BOTTOM-OUTER -> UP -> INWARD winding).
function makeBattleDeckGeo(THREE) {
  const pts = [
    new THREE.Vector2(1.585, -0.220),
    new THREE.Vector2(1.565, -0.195),
    new THREE.Vector2(1.535, -0.145),
    new THREE.Vector2(1.500, -0.072),
    new THREE.Vector2(1.482, -0.056),
    new THREE.Vector2(1.452, -0.054),
    new THREE.Vector2(1.452, -0.022),
    new THREE.Vector2(1.482, -0.018),
    new THREE.Vector2(1.466, -0.005),
    new THREE.Vector2(1.445, -0.0012),
    new THREE.Vector2(1.05,  -0.0012),
    new THREE.Vector2(0.55,  -0.0012),
    new THREE.Vector2(0.0,   -0.0012),
  ];
  const geo = new THREE.LatheGeometry(pts, 88);
  geo.computeVertexNormals();
  return geo;
}

// Outward-facing sculpted urban street-curb neon platform (BOTTOM-OUTER -> UP -> INWARD winding).
function makeNeonDeckGeo(THREE) {
  const pts = [
    new THREE.Vector2(1.515, -0.200),
    new THREE.Vector2(1.490, -0.174),
    new THREE.Vector2(1.425, -0.172),
    new THREE.Vector2(1.425, -0.144),
    new THREE.Vector2(1.474, -0.140),
    new THREE.Vector2(1.474, -0.028),
    new THREE.Vector2(1.452, -0.008),
    new THREE.Vector2(1.422, -0.0012),
    new THREE.Vector2(1.02,  -0.0012),
    new THREE.Vector2(0.52,  -0.0012),
    new THREE.Vector2(0.0,   -0.0012),
  ];
  const geo = new THREE.LatheGeometry(pts, 88);
  geo.computeVertexNormals();
  return geo;
}

// Inward-facing 230-deg curved concrete graffiti wall centered at -Z, with optimal 3:4 & 16:9 UV mapping!
function makeCurvedGraffitiWallGeo(THREE, radius = 4.15, yMin = -0.002, yMax = 4.58, arcDeg = 230, segX = 96, segY = 10) {
  const halfRad = (arcDeg * 0.5) * Math.PI / 180;
  // Map u = 0..1 across 116 deg centered on -Z so 3:4 portrait frames bold left/right wildstyle pieces
  // around the center hero-pop mist, while 16:9 reveals the full 2048x1024 panorama and outer wings wrap cleanly!
  const uvSpanRad = 116 * Math.PI / 180;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let iy = 0; iy <= segY; iy++) {
    const ty = iy / segY;
    const y = yMin + (yMax - yMin) * ty;
    for (let ix = 0; ix <= segX; ix++) {
      const tx = ix / segX;
      const theta = -halfRad + tx * (halfRad * 2); // -115 deg (screen left) -> +115 deg (screen right)
      const s = Math.sin(theta), c = Math.cos(theta);
      positions.push(radius * s, y, -radius * c);
      normals.push(-s, 0, c); // strictly inward toward origin!
      uvs.push(0.5 + theta / uvSpanRad, ty);
    }
  }
  const stride = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // FrontSide CCW when viewed from inside (origin looking toward -Z):
      // v_a (left,bot), v_b (right,bot), v_d (right,top), v_c (left,top) -> (b-a)x(d-a) points inward (+Z at theta=0)!
      indices.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// Helper: orient a cylinder strut cleanly between two 3D points pA and pB.
function addStrut(parent, THREE, pA, pB, radius, mat, radialSegs = 6) {
  const dir = new THREE.Vector3().subVectors(pB, pA);
  const len = dir.length();
  if (len < 1e-4) return;
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, radialSegs, 1), mat);
  mesh.position.addVectors(pA, pB).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(mesh);
  return mesh;
}

// Helper: real 3D 4-chord box-truss beam/column with diagonal cross-bracing struts!
function addBoxTruss(parent, THREE, pA, pB, size, bays, mat) {
  const axis = new THREE.Vector3().subVectors(pB, pA);
  const len = axis.length();
  const dir = axis.clone().normalize();
  const refUp = Math.abs(dir.y) > 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(dir, refUp).normalize().multiplyScalar(size * 0.5);
  const v = new THREE.Vector3().crossVectors(dir, u).normalize().multiplyScalar(size * 0.5);
  const corners = [
    u.clone().add(v),
    u.clone().negate().add(v),
    u.clone().negate().sub(v),
    u.clone().sub(v),
  ];
  const chordR = size * 0.072;
  const braceR = size * 0.042;
  // 4 main steel chords
  for (const off of corners) {
    addStrut(parent, THREE, pA.clone().add(off), pB.clone().add(off), chordR, mat, 6);
  }
  // Cross-bays & alternating zigzag diagonal bracing on all 4 faces
  for (let i = 0; i <= bays; i++) {
    const base = pA.clone().lerp(pB, i / bays);
    for (let f = 0; f < 4; f++) {
      const c0 = base.clone().add(corners[f]);
      const c1 = base.clone().add(corners[(f + 1) % 4]);
      addStrut(parent, THREE, c0, c1, braceR, mat, 5);
    }
    if (i < bays) {
      const next = pA.clone().lerp(pB, (i + 1) / bays);
      for (let f = 0; f < 4; f++) {
        const flip = (i + f) % 2 === 0;
        const a0 = (flip ? base : next).clone().add(corners[f]);
        const b1 = (flip ? next : base).clone().add(corners[(f + 1) % 4]);
        addStrut(parent, THREE, a0, b1, braceR * 0.92, mat, 5);
      }
    }
  }
}

// Helper: orient a volumetric spotlight cone smoothly from source point -> target point.
function addVolBeam(parent, THREE, src, dst, rTop, rBot, mat) {
  const delta = new THREE.Vector3().subVectors(dst, src);
  const len = delta.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 26, 1, true), mat);
  mesh.position.addVectors(src, dst).multiplyScalar(0.5);
  // CylinderGeometry +Y is top (rTop), -Y is bottom (rBot), so align -Y toward dst (i.e. +Y toward src).
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), delta.normalize());
  mesh.renderOrder = 6;
  parent.add(mesh);
  return mesh;
}

// Helper: sculpted angled stage spotlight fixture (housing + yoke + barn-door + glowing lens + halo).
function addSpotlightFixture(parent, THREE, pos, target, housingMat, lensMat, haloMat) {
  const g = new THREE.Group();
  g.position.copy(pos);
  const aim = new THREE.Vector3().subVectors(target, pos).normalize();
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), aim);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.112, 0.24, 14), housingMat);
  g.add(body);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.116, 0.128, 0.055, 14), housingMat);
  collar.position.y = -0.135;
  g.add(collar);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.098, 16), lensMat);
  lens.position.y = -0.125;
  lens.rotation.x = Math.PI * 0.5;
  g.add(lens);
  const glowOrb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 10), haloMat);
  glowOrb.position.y = -0.14;
  glowOrb.renderOrder = 5;
  g.add(glowOrb);

  parent.add(g);
  return g;
}

// Helper: build a crisp 3D dual-layer neon glass tube (opaque hot core + additive outer bloom shell) along a curve.
function addNeonTube(parent, THREE, curve, coreR, haloR, segs, coreMat, haloMat) {
  const coreMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, coreR, 10, false), coreMat);
  parent.add(coreMesh);
  const haloMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, haloR, 10, false), haloMat);
  haloMesh.renderOrder = 5;
  parent.add(haloMesh);
}

// Helper: build a sharp-cornered polyline 3D neon sign (crown / lightning bolt) using smooth cylindrical segments + corner bulbs.
function addNeonPolyline(parent, THREE, points, coreR, haloR, coreMat, haloMat) {
  for (let i = 0; i < points.length - 1; i++) {
    addStrut(parent, THREE, points[i], points[i + 1], coreR, coreMat, 8);
    const halo = addStrut(parent, THREE, points[i], points[i + 1], haloR, haloMat, 8);
    if (halo) halo.renderOrder = 5;
  }
  for (const pt of points) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(coreR * 1.06, 8, 8), coreMat);
    cap.position.copy(pt);
    parent.add(cap);
    const hCap = new THREE.Mesh(new THREE.SphereGeometry(haloR * 1.05, 8, 8), haloMat);
    hCap.position.copy(pt);
    hCap.renderOrder = 5;
    parent.add(hCap);
  }
}

// Helper: build a classic 3D PA subwoofer / speaker cabinet with recessed woofer cone(s) & metallic accents.
function addSpeakerCabinet(parent, THREE, { w, h, d, bodyMat, grillMat, coneMat, trimMat, ledMat, dual = false }) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  box.position.y = h * 0.5;
  g.add(box);

  // Protective steel corner strips along front edges
  for (const sx of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.032, h + 0.008, 0.036), trimMat);
    strip.position.set(sx * (w * 0.5 - 0.012), h * 0.5, d * 0.5 - 0.008);
    g.add(strip);
  }
  // Recessed front acoustic grill plate
  const grill = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, h * 0.84, 0.022), grillMat);
  grill.position.set(0, h * 0.5, d * 0.5 + 0.004);
  g.add(grill);

  // Woofer driver cone(s) + metallic trim ring
  const ys = dual ? [h * 0.30, h * 0.70] : [h * 0.42];
  const rW = dual ? Math.min(w, h * 0.48) * 0.34 : w * 0.34;
  for (const wy of ys) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rW, rW * 0.11, 8, 22), trimMat);
    ring.position.set(0, wy, d * 0.5 + 0.018);
    g.add(ring);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(rW * 0.32, rW * 0.90, 0.035, 18), coneMat);
    cone.rotation.x = Math.PI * 0.5;
    cone.position.set(0, wy, d * 0.5 + 0.008);
    g.add(cone);
    const dust = new THREE.Mesh(new THREE.SphereGeometry(rW * 0.28, 12, 8), trimMat);
    dust.scale.set(1, 1, 0.45);
    dust.position.set(0, wy, d * 0.5 + 0.020);
    g.add(dust);
  }
  if (!dual) {
    // Upper horn tweeter slot
    const horn = new THREE.Mesh(new THREE.BoxGeometry(w * 0.48, h * 0.12, 0.026), coneMat);
    horn.position.set(0, h * 0.80, d * 0.5 + 0.012);
    g.add(horn);
  }
  if (ledMat) {
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.016, 0.014), ledMat);
    led.position.set(w * 0.32, h * 0.88, d * 0.5 + 0.014);
    g.add(led);
  }
  parent.add(g);
  return g;
}

// Helper: build a classic 80s/90s hip-hop portable boombox!
function addBoombox(parent, THREE, mats) {
  const g = new THREE.Group();
  const w = 0.56, h = 0.27, d = 0.16;
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.body);
  chassis.position.y = h * 0.5;
  g.add(chassis);
  // Chrome top bezel & side trim
  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.008, 0.024, d + 0.008), mats.chrome);
  topTrim.position.y = h - 0.010;
  g.add(topTrim);
  // Sculpted top carry handle
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.072, 0.024), mats.chrome);
    post.position.set(sx * 0.185, h + 0.034, 0);
    g.add(post);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.022, 0.026), mats.dark);
  bar.position.set(0, h + 0.068, 0);
  g.add(bar);
  // Twin recessed circular chrome-rimmed woofer speakers
  for (const sx of [-1, 1]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.011, 8, 22), mats.chrome);
    ring.position.set(sx * 0.175, h * 0.48, d * 0.5 + 0.005);
    g.add(ring);
    const woofer = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.082, 0.018, 18), mats.cone);
    woofer.rotation.x = Math.PI * 0.5;
    woofer.position.set(sx * 0.175, h * 0.48, d * 0.5 + 0.001);
    g.add(woofer);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), mats.chrome);
    cap.scale.set(1, 1, 0.45);
    cap.position.set(sx * 0.175, h * 0.48, d * 0.5 + 0.009);
    g.add(cap);
  }
  // Central cassette deck window + dual spools + glowing EQ VU bar
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.095, 0.014), mats.dark);
  deck.position.set(0, h * 0.36, d * 0.5 + 0.004);
  g.add(deck);
  for (const sx of [-0.032, 0.032]) {
    const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 12), mats.chrome);
    spool.rotation.x = Math.PI * 0.5;
    spool.position.set(sx, h * 0.36, d * 0.5 + 0.011);
    g.add(spool);
  }
  const vuStrip = new THREE.Mesh(new THREE.BoxGeometry(0.138, 0.022, 0.010), mats.vu);
  vuStrip.position.set(0, h * 0.72, d * 0.5 + 0.005);
  g.add(vuStrip);
  // Angled telescopic radio antenna
  addStrut(g, THREE, new THREE.Vector3(0.22, h, -0.04), new THREE.Vector3(0.35, h + 0.36, -0.08), 0.0045, mats.chrome, 6);
  parent.add(g);
  return g;
}

// Helper: build a 3D slatted urban plastic milk crate!
function addMilkCrate(parent, THREE, size, mat) {
  const g = new THREE.Group();
  const h = size * 0.88;
  const t = 0.022;
  const hw = size * 0.5 - t * 0.5;
  // 4 corner posts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(t * 1.35, h, t * 1.35), mat);
      post.position.set(sx * hw, h * 0.5, sz * hw);
      g.add(post);
    }
  }
  // Bottom solid deck + top/mid/bottom horizontal rails on all 4 sides
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(size, t, size), mat);
  bottom.position.y = t * 0.5;
  g.add(bottom);
  for (const ry of [h - t * 0.5, h * 0.54, h * 0.26]) {
    for (const sz of [-1, 1]) {
      const rX = new THREE.Mesh(new THREE.BoxGeometry(size, t * 0.85, t * 0.75), mat);
      rX.position.set(0, ry, sz * hw);
      g.add(rX);
    }
    for (const sx of [-1, 1]) {
      const rZ = new THREE.Mesh(new THREE.BoxGeometry(t * 0.75, t * 0.85, size), mat);
      rZ.position.set(sx * hw, ry, 0);
      g.add(rZ);
    }
  }
  // Vertical side ribs
  for (const off of [-size * 0.22, 0, size * 0.22]) {
    for (const sz of [-1, 1]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(t * 0.55, h * 0.85, t * 0.55), mat);
      rib.position.set(off, h * 0.46, sz * hw);
      g.add(rib);
    }
    for (const sx of [-1, 1]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(t * 0.55, h * 0.85, t * 0.55), mat);
      rib.position.set(sx * hw, h * 0.46, off);
      g.add(rib);
    }
  }
  parent.add(g);
  return g;
}

// Helper: build a detailed 3D street-art spray-paint can!
function addSprayCan(parent, THREE, bodyMat, capMat, metalMat) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.145, 14), bodyMat);
  body.position.y = 0.0725;
  g.add(body);
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.0372, 0.0372, 0.052, 14), capMat);
  label.position.y = 0.088;
  g.add(label);
  const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.036, 0.022, 14), metalMat);
  shoulder.position.y = 0.156;
  g.add(shoulder);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.035, 0.036, 14), capMat);
  cap.position.y = 0.178;
  g.add(cap);
  parent.add(g);
  return g;
}

// ============================================================================
// Main Factory Export
// ============================================================================
export function createDisplayStages({ THREE, sharedUniforms, glsl, registerMat }) {
  const stagePropFS = buildStagePropFS(glsl);

  const mkStageMat = (fragmentShader, extraUniforms = {}, opts = {}) => {
    const mat = new THREE.ShaderMaterial({
      name: 'photo-arch',
      side: opts.side ?? THREE.FrontSide,
      vertexShader: STAGE_VS,
      fragmentShader,
      defines: { ART_STYLE: 0 },
      uniforms: { ...sharedUniforms, ...extraUniforms },
      depthWrite: opts.depthWrite ?? true,
      transparent: opts.transparent ?? false,
    });
    registerMat(mat);
    return mat;
  };

  const mkPropMat = (colA, colB, { emissive = [0, 0, 0], spec = 0.12, kind = 0, dark = 1, groundY = 0 } = {}) => {
    const mat = new THREE.ShaderMaterial({
      name: 'photo-arch',
      side: THREE.FrontSide,
      vertexShader: STAGE_VS,
      fragmentShader: stagePropFS,
      defines: { ART_STYLE: 0 },
      uniforms: {
        ...sharedUniforms,
        uColA: { value: new THREE.Vector3(...colA) },
        uColB: { value: new THREE.Vector3(...colB) },
        uEmissive: { value: new THREE.Vector3(...emissive) },
        uSpec: { value: spec },
        uKind: { value: kind },
        uDark: { value: dark },
        uGroundY: { value: groundY },
      },
    });
    registerMat(mat);
    return mat;
  };

  const mkBeamMat = (col, opacity, seed = 0) => new THREE.ShaderMaterial({
    name: 'stage-fx',
    vertexShader: VOL_BEAM_VS,
    fragmentShader: VOL_BEAM_FS,
    uniforms: {
      uBeamCol: { value: new THREE.Vector3(...col) },
      uOpacity: { value: opacity },
      uSeed: { value: seed },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const mkHaloMat = (col, intensity = 0.42) => new THREE.ShaderMaterial({
    name: 'stage-fx',
    vertexShader: VOL_BEAM_VS,
    fragmentShader: NEON_HALO_FS,
    uniforms: {
      uGlowCol: { value: new THREE.Vector3(...col) },
      uIntensity: { value: intensity },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });

  // ==========================================================================
  // 1. battle-stage (sceneIdx 5) — 「街舞决战台」
  // ==========================================================================
  const battleGroup = new THREE.Group();
  battleGroup.name = 'DisplayStage · battle-stage';
  {
    const battleTex = getBattleDeckTexture(THREE);

    // Seamless dark arena cyclorama bowl grounded at y = -0.22m (inward FrontSide, zero horizon seam!)
    const arenaBowl = new THREE.Mesh(
      makeSeamlessBowlGeo(THREE, -0.22, 3.20, 2.80, 9.20, 84, 26),
      mkStageMat(buildBattleBowlFS(glsl)),
    );
    battleGroup.add(arenaBowl);

    // Flush-top battle deck (y = -0.0012, r = 1.48m) + glowing LED rim + dark-steel truss skirt
    const battleDeck = new THREE.Mesh(
      makeBattleDeckGeo(THREE),
      mkStageMat(buildBattleDeckFS(glsl), { tBattleDeck: { value: battleTex } }),
    );
    battleDeck.userData.__propOccluder = true;
    battleGroup.add(battleDeck);

    // Soft additive bloom halo hugging the deck's glowing split LED rim
    const rimHaloAmber = new THREE.Mesh(
      new THREE.TorusGeometry(1.485, 0.048, 10, 48, Math.PI * 1.02),
      mkHaloMat([1.12, 0.52, 0.06], 0.34),
    );
    rimHaloAmber.rotation.x = Math.PI * 0.5;
    rimHaloAmber.rotation.z = -Math.PI * 0.20;
    rimHaloAmber.position.y = -0.038;
    rimHaloAmber.renderOrder = 5;
    battleGroup.add(rimHaloAmber);

    const rimHaloCyan = new THREE.Mesh(
      new THREE.TorusGeometry(1.485, 0.048, 10, 48, Math.PI * 1.02),
      mkHaloMat([0.04, 0.85, 1.15], 0.34),
    );
    rimHaloCyan.rotation.x = Math.PI * 0.5;
    rimHaloCyan.rotation.z = Math.PI * 0.80;
    rimHaloCyan.position.y = -0.038;
    rimHaloCyan.renderOrder = 5;
    battleGroup.add(rimHaloCyan);

    // Materials for truss towers, spotlights & PA stacks
    const trussSteelMat = mkPropMat([0.044, 0.050, 0.066], [0.012, 0.015, 0.022], { spec: 0.36, dark: 1, groundY: -0.22 });
    const housingMat = mkPropMat([0.026, 0.030, 0.040], [0.008, 0.010, 0.016], { spec: 0.28, dark: 1, groundY: -0.22 });
    const grillMat = mkPropMat([0.028, 0.032, 0.042], [0.008, 0.010, 0.015], { spec: 0.20, kind: 1, dark: 1, groundY: -0.22 });
    const trimMat = mkPropMat([0.11, 0.125, 0.155], [0.032, 0.038, 0.050], { spec: 0.45, dark: 1, groundY: -0.22 });
    const lensGoldMat = mkPropMat([1, 1, 1], [1, 1, 1], { emissive: [1.30, 0.78, 0.18], kind: 3, dark: 1 });
    const lensCyanMat = mkPropMat([1, 1, 1], [1, 1, 1], { emissive: [0.12, 0.96, 1.32], kind: 3, dark: 1 });
    const lensMagMat  = mkPropMat([1, 1, 1], [1, 1, 1], { emissive: [1.26, 0.10, 0.44], kind: 3, dark: 1 });
    const haloGold = mkHaloMat([1.20, 0.70, 0.14], 0.45);
    const haloCyan = mkHaloMat([0.08, 0.92, 1.25], 0.45);
    const haloMag  = mkHaloMat([1.15, 0.10, 0.44], 0.42);

    // Twin 3D matte-black 4-chord box-truss towers at x = +-1.48, z = -2.42 (~2.96m clear center, bold 3:4 framing!)
    const tL = new THREE.Vector3(-1.48, -0.22, -2.42);
    const tR = new THREE.Vector3( 1.48, -0.22, -2.42);
    addBoxTruss(battleGroup, THREE, tL, new THREE.Vector3(-1.48, 4.18, -2.42), 0.28, 12, trussSteelMat);
    addBoxTruss(battleGroup, THREE, tR, new THREE.Vector3( 1.48, 4.18, -2.42), 0.28, 12, trussSteelMat);
    // Overhead truss bridge at y = 3.88m (cleanly above every camera view!)
    addBoxTruss(battleGroup, THREE, new THREE.Vector3(-1.72, 3.88, -2.42), new THREE.Vector3(1.72, 3.88, -2.42), 0.26, 11, trussSteelMat);
    // Heavy bolted steel truss base plates on y = -0.22m
    for (const bx of [-1.48, 1.48]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.04, 0.54), trussSteelMat);
      plate.position.set(bx, -0.20, -2.42);
      battleGroup.add(plate);
    }
    // Cantilevered upper-side spotlight booms (y = 2.62m) so 3:4 portrait shots frame concert rig hardware boldly!
    addStrut(battleGroup, THREE, new THREE.Vector3(-1.48, 2.62, -2.42), new THREE.Vector3(-1.10, 2.62, -2.26), 0.026, trussSteelMat, 8);
    addStrut(battleGroup, THREE, new THREE.Vector3(-1.48, 2.94, -2.42), new THREE.Vector3(-1.16, 2.62, -2.28), 0.016, trussSteelMat, 6);
    addStrut(battleGroup, THREE, new THREE.Vector3( 1.48, 2.62, -2.42), new THREE.Vector3( 1.10, 2.62, -2.26), 0.026, trussSteelMat, 8);
    addStrut(battleGroup, THREE, new THREE.Vector3( 1.48, 2.94, -2.42), new THREE.Vector3( 1.16, 2.62, -2.28), 0.016, trussSteelMat, 6);

    // 6 Sculpted Stage Spotlight Fixtures with warm gold, electric cyan & hot magenta lenses
    const dancerAim = new THREE.Vector3(0, 0.85, 0);
    addSpotlightFixture(battleGroup, THREE, new THREE.Vector3(-1.16, 2.58, -2.26), new THREE.Vector3(-0.08, 0.65, 0.08), housingMat, lensGoldMat, haloGold);
    addSpotlightFixture(battleGroup, THREE, new THREE.Vector3( 1.16, 2.58, -2.26), new THREE.Vector3( 0.08, 0.65, 0.08), housingMat, lensCyanMat, haloCyan);
    addSpotlightFixture(battleGroup, THREE, new THREE.Vector3(-1.02, 3.68, -2.30), new THREE.Vector3( 0.15, 0.55, -0.10), housingMat, lensGoldMat, haloGold);
    addSpotlightFixture(battleGroup, THREE, new THREE.Vector3(-0.38, 3.68, -2.30), new THREE.Vector3( 0.35, 0.70, -0.25), housingMat, lensMagMat,  haloMag);
    addSpotlightFixture(battleGroup, THREE, new THREE.Vector3( 0.38, 3.68, -2.30), new THREE.Vector3(-0.35, 0.70, -0.25), housingMat, lensCyanMat, haloCyan);
    addSpotlightFixture(battleGroup, THREE, new THREE.Vector3( 1.02, 3.68, -2.30), dancerAim, housingMat, lensMagMat, haloMag);

    // 4 Dramatic Volumetric Spotlight Cones (God-Rays!) boosted ~1.75x for unmistakable arena drama in 3:4 & 16:9!
    addVolBeam(battleGroup, THREE, new THREE.Vector3(-1.16, 2.54, -2.24), new THREE.Vector3( 0.28, -0.22, 0.44), 0.12, 1.32, mkBeamMat([1.18, 0.70, 0.18], 0.235, 1.1));
    addVolBeam(battleGroup, THREE, new THREE.Vector3( 1.16, 2.54, -2.24), new THREE.Vector3(-0.28, -0.22, 0.44), 0.12, 1.32, mkBeamMat([0.08, 0.88, 1.22], 0.245, 2.7));
    addVolBeam(battleGroup, THREE, new THREE.Vector3(-0.40, 3.66, -2.28), new THREE.Vector3( 0.62, -0.22, -0.18), 0.14, 1.50, mkBeamMat([1.14, 0.14, 0.48], 0.185, 4.3));
    addVolBeam(battleGroup, THREE, new THREE.Vector3( 0.40, 3.66, -2.28), new THREE.Vector3(-0.62, -0.22, -0.18), 0.14, 1.50, mkBeamMat([0.10, 0.80, 1.16], 0.185, 5.9));

    // Rear outer subwoofer stacks & angled floor wedge monitors (clean clearance around r=1.585m deck, visible in 3:4!)
    for (const [sx, ledM] of [[-1, lensGoldMat], [1, lensCyanMat]]) {
      const sub = addSpeakerCabinet(battleGroup, THREE, {
        w: 0.64, h: 0.86, d: 0.50,
        bodyMat: housingMat, grillMat, coneMat: housingMat, trimMat, ledMat: ledM, dual: true,
      });
      sub.position.set(sx * 1.48, -0.22, -1.56);
      sub.rotation.y = -sx * 0.56;

      // Angled stage floor wedge monitor beside the subwoofer facing the battle deck
      const wedgeGroup = new THREE.Group();
      wedgeGroup.position.set(sx * 1.24, -0.22, -1.32);
      wedgeGroup.rotation.y = -sx * 0.72;
      const wedgeBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.34), housingMat);
      wedgeBody.position.set(0, 0.14, 0);
      wedgeBody.rotation.x = -0.46;
      wedgeGroup.add(wedgeBody);
      const wedgeFace = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.024, 0.29), grillMat);
      wedgeFace.position.set(0, 0.245, 0.048);
      wedgeFace.rotation.x = 1.11;
      wedgeGroup.add(wedgeFace);
      const wedgeRing = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.010, 8, 18), trimMat);
      wedgeRing.position.set(0, 0.252, 0.056);
      wedgeRing.rotation.x = -0.46;
      wedgeGroup.add(wedgeRing);
      battleGroup.add(wedgeGroup);
    }
  }

  // ==========================================================================
  // 2. graffiti-cypher (sceneIdx 6) — 「嘻哈涂鸦墙」
  // ==========================================================================
  const cypherGroup = new THREE.Group();
  cypherGroup.name = 'DisplayStage · graffiti-cypher';
  {
    const wallTex = getGraffitiWallTexture(THREE);

    // Sweeping 230-deg curved urban concrete wildstyle graffiti wall (inward FrontSide, r = 4.15m)
    const graffitiWall = new THREE.Mesh(
      makeCurvedGraffitiWallGeo(THREE, 4.15, -0.002, 4.58, 230, 96, 10),
      mkStageMat(buildGraffitiWallFS(glsl), { tGraffitiWall: { value: wallTex } }),
    );
    cypherGroup.add(graffitiWall);

    // Architectural industrial materials for underpass framing & street props (grounded at y = 0)
    const concreteMat = mkPropMat([0.16, 0.155, 0.148], [0.065, 0.064, 0.068], { spec: 0.06, dark: 0, groundY: 0 });
    const curbMat     = mkPropMat([0.18, 0.175, 0.168], [0.072, 0.070, 0.074], { spec: 0.08, kind: 2, dark: 0, groundY: 0 });
    const ironMat     = mkPropMat([0.072, 0.076, 0.085], [0.022, 0.025, 0.032], { spec: 0.34, dark: 0, groundY: 0 });
    const pipeMat     = mkPropMat([0.24, 0.25, 0.27], [0.085, 0.092, 0.105], { spec: 0.42, dark: 0, groundY: 0 });
    const chromeMat   = mkPropMat([0.52, 0.54, 0.58], [0.16, 0.18, 0.22], { spec: 0.65, dark: 0, groundY: 0 });
    const tolexMat    = mkPropMat([0.042, 0.044, 0.052], [0.014, 0.016, 0.022], { spec: 0.18, dark: 0, groundY: 0 });
    const grillMat    = mkPropMat([0.052, 0.055, 0.065], [0.016, 0.018, 0.024], { spec: 0.16, kind: 1, dark: 0, groundY: 0 });
    const boomBodyMat = mkPropMat([0.22, 0.23, 0.26], [0.075, 0.082, 0.096], { spec: 0.38, dark: 0, groundY: 0 });
    const lampBulbMat = mkPropMat([1, 1, 1], [1, 1, 1], { emissive: [1.32, 0.72, 0.18], kind: 3, dark: 0 });
    const vuGlowMat   = mkPropMat([1, 1, 1], [1, 1, 1], { emissive: [1.05, 0.56, 0.08], kind: 3, dark: 0 });
    const lampHaloMat = mkHaloMat([1.15, 0.62, 0.14], 0.36);

    // Overhead concrete soffit beam lip + twin galvanized steel conduit pipes curving along upper wall
    const arcHalf = 115 * Math.PI / 180;
    const soffitPts = [];
    const pipePts1 = [], pipePts2 = [];
    for (let i = 0; i <= 36; i++) {
      const a = -arcHalf + (i / 36) * (arcHalf * 2);
      const s = Math.sin(a), c = Math.cos(a);
      soffitPts.push(new THREE.Vector3(4.06 * s, 4.44, -4.06 * c));
      pipePts1.push(new THREE.Vector3(4.09 * s, 3.60, -4.09 * c));
      pipePts2.push(new THREE.Vector3(4.09 * s, 3.74, -4.09 * c));
    }
    const soffitMesh = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(soffitPts), 48, 0.18, 6, false),
      concreteMat,
    );
    cypherGroup.add(soffitMesh);
    cypherGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pipePts1), 44, 0.024, 8, false), pipeMat));
    cypherGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pipePts2), 44, 0.020, 8, false), pipeMat));

    // Concrete expansion piers framing the outer ends of the 230-deg underpass wall
    for (const sgn of [-1, 1]) {
      const a = sgn * arcHalf;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.64, 0.42), concreteMat);
      pier.position.set(4.15 * Math.sin(a), 2.32, -4.15 * Math.cos(a));
      pier.rotation.y = -a;
      cypherGroup.add(pier);
    }

    // 3 Industrial Caged Warm Street-Lamp Sconces high on the curved wall (-42, 0, +42 deg, y = 3.30m)
    for (const deg of [-42, 0, 42]) {
      const a = deg * Math.PI / 180;
      const s = Math.sin(a), c = Math.cos(a);
      const lamp = new THREE.Group();
      lamp.position.set(4.12 * s, 3.32, -4.12 * c);
      lamp.rotation.y = -a;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.04), ironMat);
      lamp.add(plate);
      addStrut(lamp, THREE, new THREE.Vector3(0, 0.06, 0.02), new THREE.Vector3(0, 0.12, 0.34), 0.018, ironMat, 6);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.19, 0.11, 14), ironMat);
      shade.position.set(0, 0.07, 0.34);
      lamp.add(shade);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), lampBulbMat);
      bulb.position.set(0, -0.01, 0.34);
      lamp.add(bulb);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), lampHaloMat);
      halo.position.set(0, -0.02, 0.34);
      halo.renderOrder = 5;
      lamp.add(halo);
      cypherGroup.add(lamp);
    }

    // LEFT-BACK HERO PROP: Street PA Speaker Cabinet + Classic 80s/90s Hip-Hop Boombox perched on top!
    const leftStack = new THREE.Group();
    leftStack.position.set(-1.38, 0.0, -1.65);
    leftStack.rotation.y = 0.56;
    addSpeakerCabinet(leftStack, THREE, {
      w: 0.56, h: 0.72, d: 0.42,
      bodyMat: tolexMat, grillMat, coneMat: tolexMat, trimMat: chromeMat, ledMat: vuGlowMat, dual: false,
    });
    const boom = addBoombox(leftStack, THREE, {
      body: boomBodyMat, chrome: chromeMat, dark: tolexMat, cone: grillMat, vu: vuGlowMat,
    });
    boom.position.set(0.01, 0.72, 0.02);
    boom.rotation.y = -0.18;
    cypherGroup.add(leftStack);

    // RIGHT-BACK HERO PROP: Stacked Slatted Urban Milk Crates + Low Weathered Curb + 4 Colorful 3D Spray-Paint Cans!
    const crateBlueMat   = mkPropMat([0.055, 0.165, 0.39], [0.018, 0.052, 0.145], { spec: 0.14, dark: 0, groundY: 0 });
    const crateOrangeMat = mkPropMat([0.66, 0.165, 0.032], [0.24, 0.052, 0.012], { spec: 0.14, dark: 0, groundY: 0 });
    const canBodyMat     = mkPropMat([0.48, 0.50, 0.54], [0.16, 0.17, 0.20], { spec: 0.48, dark: 0, groundY: 0 });
    const capCyanMat     = mkPropMat([0.02, 0.76, 0.96], [0.01, 0.28, 0.40], { spec: 0.28, dark: 0, groundY: 0 });
    const capCoralMat    = mkPropMat([0.92, 0.08, 0.22], [0.36, 0.025, 0.08], { spec: 0.28, dark: 0, groundY: 0 });
    const capLimeMat     = mkPropMat([0.68, 0.92, 0.04], [0.26, 0.36, 0.02], { spec: 0.28, dark: 0, groundY: 0 });
    const capVioletMat   = mkPropMat([0.36, 0.10, 0.84], [0.12, 0.035, 0.32], { spec: 0.28, dark: 0, groundY: 0 });

    const rightCluster = new THREE.Group();
    rightCluster.position.set(1.38, 0.0, -1.56);
    rightCluster.rotation.y = -0.52;

    const crate1 = addMilkCrate(rightCluster, THREE, 0.40, crateBlueMat);
    crate1.position.set(0, 0, 0);
    const crate2 = addMilkCrate(rightCluster, THREE, 0.38, crateOrangeMat);
    crate2.position.set(0.02, 0.352, -0.01);
    crate2.rotation.y = 0.28;

    // Low weathered concrete street curb block beside the crates
    const curbBlock = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.24), curbMat);
    curbBlock.position.set(-0.22, 0.07, -0.34);
    curbBlock.rotation.y = 0.14;
    rightCluster.add(curbBlock);

    // 4 Detailed 3D Spray-Paint Cans (2 on crate, 1 resting tilted on curb, 1 on ground!)
    const can1 = addSprayCan(rightCluster, THREE, canBodyMat, capCyanMat, chromeMat);
    can1.position.set(-0.07, 0.686, 0.04);
    const can2 = addSprayCan(rightCluster, THREE, canBodyMat, capCoralMat, chromeMat);
    can2.position.set(0.08, 0.686, -0.04);
    const can3 = addSprayCan(rightCluster, THREE, canBodyMat, capLimeMat, chromeMat);
    can3.position.set(-0.42, 0.175, -0.32);
    can3.rotation.set(0.12, 0.4, 1.48); // lying tilted along the concrete curb!
    const can4 = addSprayCan(rightCluster, THREE, canBodyMat, capVioletMat, chromeMat);
    can4.position.set(-0.30, 0.0, 0.16);

    cypherGroup.add(rightCluster);
  }

  // ==========================================================================
  // 3. neon-block (sceneIdx 7) — 「霓虹涂鸦台」 (Spider-Verse / Cyberfunk)
  // ==========================================================================
  const neonGroup = new THREE.Group();
  neonGroup.name = 'DisplayStage · neon-block';
  {
    const neonTex = getNeonFloorTexture(THREE);

    // Seamless Spider-Verse indigo-violet cyclorama bowl grounded at y = -0.20m (zero horizon seam!)
    const neonBowl = new THREE.Mesh(
      makeSeamlessBowlGeo(THREE, -0.20, 3.20, 2.80, 9.20, 84, 26),
      mkStageMat(buildNeonBowlFS(glsl)),
    );
    neonGroup.add(neonBowl);

    // Flush-top wet street-art diorama deck (y = -0.0012, r = 1.46m) + hazard curb + glowing under-curb neon!
    const neonDeck = new THREE.Mesh(
      makeNeonDeckGeo(THREE),
      mkStageMat(buildNeonDeckFS(glsl), { tNeonFloor: { value: neonTex } }),
    );
    neonDeck.userData.__propOccluder = true;
    neonGroup.add(neonDeck);

    // Additive under-curb neon bloom halos
    const uHaloMag = new THREE.Mesh(
      new THREE.TorusGeometry(1.465, 0.052, 10, 48, Math.PI * 1.05),
      mkHaloMat([1.15, 0.06, 0.40], 0.36),
    );
    uHaloMag.rotation.x = Math.PI * 0.5;
    uHaloMag.rotation.z = 0.15;
    uHaloMag.position.y = -0.158;
    uHaloMag.renderOrder = 5;
    neonGroup.add(uHaloMag);

    const uHaloCyan = new THREE.Mesh(
      new THREE.TorusGeometry(1.465, 0.052, 10, 48, Math.PI * 1.05),
      mkHaloMat([0.03, 0.88, 1.20], 0.36),
    );
    uHaloCyan.rotation.x = Math.PI * 0.5;
    uHaloCyan.rotation.z = Math.PI + 0.15;
    uHaloCyan.position.y = -0.158;
    uHaloCyan.renderOrder = 5;
    neonGroup.add(uHaloCyan);

    // Shared Spider-Verse neon tube core & bloom halo materials
    const cyanCore  = mkPropMat([1, 1, 1], [1, 1, 1], { emissive: [0.08, 1.02, 1.38], kind: 3, dark: 1 });
    const magCore   = mkPropMat([1, 1, 1], [1, 1, 1], { emissive: [1.34, 0.08, 0.46], kind: 3, dark: 1 });
    const goldCore  = mkPropMat([1, 1, 1], [1, 1, 1], { emissive: [1.30, 0.90, 0.08], kind: 3, dark: 1 });
    const cyanHalo  = mkHaloMat([0.04, 0.92, 1.30], 0.42);
    const magHalo   = mkHaloMat([1.22, 0.08, 0.44], 0.42);
    const goldHalo  = mkHaloMat([1.18, 0.82, 0.06], 0.40);
    const frameMat  = mkPropMat([0.036, 0.034, 0.058], [0.010, 0.010, 0.020], { spec: 0.36, dark: 1, groundY: -0.20 });
    const cubeMat   = mkPropMat([0.048, 0.042, 0.085], [0.014, 0.012, 0.030], { spec: 0.25, dark: 1, groundY: -0.20 });
    const grillMat  = mkPropMat([0.034, 0.030, 0.060], [0.010, 0.010, 0.022], { spec: 0.18, kind: 1, dark: 1, groundY: -0.20 });

    // 1) GIANT BROKEN-CIRCLE CYBER-CYAN & HOT-MAGENTA STREET HALO ARC behind the dancer (poster framing!)
    const haloCenter = new THREE.Vector3(0, 1.44, -2.44);
    const mkArcCurve = (radius, a0Deg, a1Deg, zOff = 0, steps = 28) => {
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const a = (a0Deg + (a1Deg - a0Deg) * (i / steps)) * Math.PI / 180;
        pts.push(new THREE.Vector3(
          haloCenter.x + Math.cos(a) * radius,
          haloCenter.y + Math.sin(a) * radius,
          haloCenter.z + zOff,
        ));
      }
      return new THREE.CatmullRomCurve3(pts);
    };
    // Main upper-left cyan arc & lower-right magenta arc
    addNeonTube(neonGroup, THREE, mkArcCurve(1.38,  68, 212, 0),    0.024, 0.076, 36, cyanCore, cyanHalo);
    addNeonTube(neonGroup, THREE, mkArcCurve(1.38, -112, 32, 0),    0.024, 0.076, 36, magCore,  magHalo);
    // Offset outer secondary thin kinetic speed-arcs
    addNeonTube(neonGroup, THREE, mkArcCurve(1.54,   12,  82, -0.05), 0.015, 0.048, 24, cyanCore, cyanHalo);
    addNeonTube(neonGroup, THREE, mkArcCurve(1.54,  188, 252, -0.05), 0.015, 0.048, 24, magCore,  magHalo);

    // Sleek dark-steel mounting stanchions & standoffs anchoring the neon halo down to y = -0.20m
    for (const sx of [-1, 1]) {
      const px = sx * 1.46;
      addStrut(neonGroup, THREE, new THREE.Vector3(px, -0.20, -2.54), new THREE.Vector3(px, 2.72, -2.54), 0.030, frameMat, 8);
      addStrut(neonGroup, THREE, new THREE.Vector3(px, 1.44, -2.54), new THREE.Vector3(sx * 1.38, 1.44, -2.44), 0.018, frameMat, 6);
      addStrut(neonGroup, THREE, new THREE.Vector3(px, 2.20, -2.54), new THREE.Vector3(sx * 1.15, 2.20, -2.44), 0.014, frameMat, 6);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.036, 0.32), frameMat);
      foot.position.set(px, -0.182, -2.54);
      neonGroup.add(foot);
    }

    // 2) 3D GLOWING ACID-GOLD HIP-HOP 3-POINT CROWN (upper-left, tilted jaunty Basquiat swagger!)
    const crownGroup = new THREE.Group();
    crownGroup.position.set(-1.14, 2.28, -2.32);
    crownGroup.rotation.z = 0.22;
    const crownPts = [
      new THREE.Vector3(-0.30, -0.14, 0),
      new THREE.Vector3( 0.30, -0.14, 0),
      new THREE.Vector3( 0.34,  0.18, 0),
      new THREE.Vector3( 0.14,  0.00, 0),
      new THREE.Vector3( 0.00,  0.24, 0),
      new THREE.Vector3(-0.14,  0.00, 0),
      new THREE.Vector3(-0.34,  0.18, 0),
      new THREE.Vector3(-0.30, -0.14, 0),
    ];
    addNeonPolyline(crownGroup, THREE, crownPts, 0.020, 0.062, goldCore, goldHalo);
    neonGroup.add(crownGroup);
    addStrut(neonGroup, THREE, new THREE.Vector3(-1.46, 2.28, -2.54), new THREE.Vector3(-1.26, 2.28, -2.34), 0.014, frameMat, 6);

    // 3) 3D GLOWING ELECTRIC-CYAN LIGHTNING BOLT (upper-right!)
    const boltGroup = new THREE.Group();
    boltGroup.position.set(1.18, 2.16, -2.32);
    boltGroup.rotation.z = -0.16;
    const boltPts = [
      new THREE.Vector3( 0.14,  0.34, 0),
      new THREE.Vector3(-0.14,  0.04, 0),
      new THREE.Vector3( 0.06,  0.04, 0),
      new THREE.Vector3(-0.16, -0.34, 0),
    ];
    addNeonPolyline(boltGroup, THREE, boltPts, 0.022, 0.066, cyanCore, cyanHalo);
    neonGroup.add(boltGroup);
    addStrut(neonGroup, THREE, new THREE.Vector3(1.46, 2.16, -2.54), new THREE.Vector3(1.26, 2.16, -2.34), 0.014, frameMat, 6);

    // 4) FLANKING 3D NEON EQUALIZER PYLONS & STACKED STREET-ART SPEAKER CUBES at +-46 deg!
    const eqColors = [
      [cyanCore, cyanHalo],
      [cyanCore, cyanHalo],
      [cyanCore, cyanHalo],
      [magCore,  magHalo],
      [magCore,  magHalo],
      [goldCore, goldHalo],
      [goldCore, goldHalo],
    ];
    for (const sx of [-1, 1]) {
      const sideCluster = new THREE.Group();
      sideCluster.position.set(sx * 1.72, -0.20, -1.78);
      sideCluster.rotation.y = -sx * 0.66;

      // Bottom & slightly twisted upper graphic street-art speaker cubes with glowing neon woofer rings!
      const trimM = sx < 0 ? cyanCore : magCore;
      const trimH = sx < 0 ? cyanHalo : magHalo;
      const cube1 = addSpeakerCabinet(sideCluster, THREE, {
        w: 0.54, h: 0.54, d: 0.46,
        bodyMat: cubeMat, grillMat, coneMat: frameMat, trimMat: trimM, ledMat: goldCore, dual: false,
      });
      const cubeHalo1 = new THREE.Mesh(new THREE.TorusGeometry(0.184, 0.032, 8, 22), trimH);
      cubeHalo1.position.set(0, 0.227, 0.248);
      cubeHalo1.renderOrder = 5;
      cube1.add(cubeHalo1);

      const cube2 = addSpeakerCabinet(sideCluster, THREE, {
        w: 0.42, h: 0.42, d: 0.38,
        bodyMat: cubeMat, grillMat, coneMat: frameMat, trimMat: sx < 0 ? magCore : cyanCore, ledMat: null, dual: false,
      });
      cube2.position.set(0.02, 0.54, -0.02);
      cube2.rotation.y = sx * 0.22;

      // Vertical dark-steel neon equalizer light pylon right behind the speaker stack
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.48, 0.10), frameMat);
      pylon.position.set(sx * 0.16, 1.24, -0.34);
      sideCluster.add(pylon);
      for (let i = 0; i < eqColors.length; i++) {
        const [cM, hM] = eqColors[i];
        const barW = 0.24 + (i % 3 === 0 ? 0.08 : 0.0);
        const by = 0.42 + i * 0.27;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(barW, 0.056, 0.032), cM);
        bar.position.set(sx * 0.16, by, -0.28);
        sideCluster.add(bar);
        const barH = new THREE.Mesh(new THREE.BoxGeometry(barW + 0.06, 0.11, 0.06), hM);
        barH.position.set(sx * 0.16, by, -0.27);
        barH.renderOrder = 5;
        sideCluster.add(barH);
      }

      neonGroup.add(sideCluster);
    }

    // 5) 2 Translucent Angled Neon Atmospheric Light Wash Beams
    addVolBeam(neonGroup, THREE, new THREE.Vector3(-1.55, 3.35, -2.05), new THREE.Vector3( 0.22, -0.20, 0.30), 0.16, 1.40, mkBeamMat([0.04, 0.88, 1.24], 0.125, 1.7));
    addVolBeam(neonGroup, THREE, new THREE.Vector3( 1.55, 3.35, -2.05), new THREE.Vector3(-0.22, -0.20, 0.30), 0.16, 1.40, mkBeamMat([1.18, 0.08, 0.44], 0.125, 3.9));
  }

  return {
    'battle-stage': battleGroup,
    'graffiti-cypher': cypherGroup,
    'neon-block': neonGroup,
  };
}
