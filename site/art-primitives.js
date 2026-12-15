// Reusable GLSL shading primitives for graphic, editorial and print styles.
// Pure WebGL1/WebGL2-safe GLSL (no uint/texelFetch). Included only by styles
// that opt into graphic primitives so legacy shader compilation stays lean.
export const ART_PRIMITIVES_GLSL = /* glsl */ `
float luma709(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float hardStepAA(float v, float edge, float softness) {
  float w = max(softness, min(0.024, fwidth(v) * 0.58));
  return smoothstep(edge - w, edge + w, v);
}

// Luminance-stratified hard-stepped 3-tier graphic ramp.
vec3 chromaticRamp3(float l, vec2 cuts, float sharp, vec3 darkCol, vec3 midCol, vec3 litCol) {
  float m1 = hardStepAA(l, cuts.x, sharp);
  float m2 = hardStepAA(l, cuts.y, sharp);
  return mix(mix(darkCol, midCol, m1), litCol, m2);
}

// Broad, flat, hard-edged geometric side-light ribbon driven by an off-axis
// counter-key direction plus subtle view-grazing wrap (never a blurry Fresnel halo).
float splitRimPlane(vec3 n, vec3 v, vec3 rimDir, float nl, float width, float sharp) {
  float side = dot(n, normalize(rimDir));
  float graze = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  float field = side + 0.16 * pow(graze, 1.35) - 0.08 * max(nl, 0.0);
  return hardStepAA(field, 1.0 - width, sharp);
}

// Hard-cut Blinn-Phong half-vector specular glint.
float graphicSpec(vec3 n, vec3 v, vec3 l, float thr, float sharp) {
  vec3 h = normalize(normalize(l) + normalize(v));
  float nh = max(dot(n, h), 0.0);
  return hardStepAA(nh, thr, sharp);
}

// Seam-free 3D Voronoi cell distance for organic scalloped/tuft terminators.
vec3 artHash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float artVoronoi3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d1 = 8.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 o = artHash33(i + g) * 0.72 + 0.14;
        vec3 r = g + o - f;
        d1 = min(d1, dot(r, r));
      }
    }
  }
  return sqrt(d1);
}

// Hard-edged anisotropic scalloped/tuft boundary displacement strictly localized
// to the shadow terminator (nl near 0). Stretched along the crown hair-flow axis
// with a sharp ridge harmonic so transitions read as swept hair tufts, not bubbles.
float scallopTerminator(float nl, vec3 objPos, float scale, float amp) {
  if (abs(nl) > 0.56 || amp <= 0.0) return nl;
  float env = exp(-(nl * nl) / 0.12);
  vec3 flowPos = vec3(objPos.x * 1.55, objPos.y * 0.68, objPos.z * 0.70);
  float c1 = 1.0 - smoothstep(0.10, 0.64, artVoronoi3(flowPos * scale));
  float c2 = 1.0 - smoothstep(0.12, 0.66, artVoronoi3(flowPos * vec3(2.15, 1.45, 1.55) * scale + vec3(7.3, 13.1, 4.7)));
  float ridge = abs(fract(dot(flowPos, vec3(1.15, -0.45, 0.65)) * scale * 0.42 + c1 * 0.55) - 0.5) * 2.0;
  float tuft = (pow(c1, 1.25) * 0.56 + c2 * 0.24 + (1.0 - ridge) * 0.20) - 0.46;
  return nl + tuft * amp * env;
}

// Crisp screen-space rotated circular halftone dot screen for print styles.
float halftoneBreakup(vec2 fragCoord, float tone, float spacing, float angle) {
  float ca = cos(angle);
  float sa = sin(angle);
  vec2 rot = vec2(fragCoord.x * ca - fragCoord.y * sa, fragCoord.x * sa + fragCoord.y * ca);
  vec2 cell = fract(rot / max(spacing, 2.0)) - 0.5;
  float dist = length(cell) * 1.41421356;
  float radius = sqrt(clamp(tone, 0.0, 1.0)) * 0.96;
  float aa = clamp(1.35 / max(spacing, 2.0), 0.04, 0.28);
  return 1.0 - smoothstep(radius - aa, radius + aa, dist);
}

// 3D bind-space angular flat-brush gouache cells (rock-solid during camera orbits).
// Returns vec2(cellId, edgeFactor): cellId is constant across each faceted brush patch.
vec2 artFlatBrushCell(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  vec3 bestId = i;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 cell = i + g;
        vec3 o = artHash33(cell) * 0.68 + 0.16;
        vec3 r = g + o - f;
        // Blend Chebyshev + Euclidean distance for crisp, angular flat-bristle facets.
        float cheb = max(abs(r.x), max(abs(r.y) * 0.88, abs(r.z)));
        float d = cheb * 0.62 + length(r) * 0.38;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          bestId = cell;
        } else if (d < d2) {
          d2 = d;
        }
      }
    }
  }
  vec3 h = artHash33(bestId + vec3(17.3, 5.1, 29.7));
  float edge = smoothstep(0.0, 0.14, d2 - d1);
  return vec2(h.x, edge * h.y);
}

// Reusable 3D surface-locked painterly flat-brush primitive.
// Returns vec2(toneOffset in [-0.5, 0.5], bounceDab in [0.0, 1.0]).
// Never swims when rotating the camera because all coordinates are in 3D bind space.
vec2 brushFacet3D(vec3 objPos, vec3 n, vec3 stretch) {
  // Subtle diagonal shear so flat-brush strokes feel hand-painted rather than axis-aligned.
  vec3 q = vec3(objPos.x + 0.14 * objPos.y, objPos.y - 0.10 * objPos.x, objPos.z + 0.12 * objPos.y);
  vec2 broad = artFlatBrushCell(q * stretch);
  vec3 q2 = vec3(objPos.x - 0.16 * objPos.y, objPos.y + 0.12 * objPos.z, objPos.z - 0.10 * objPos.x);
  vec2 detail = artFlatBrushCell(q2 * (stretch * vec3(1.75, 1.45, 1.75)) + vec3(9.4, 3.7, 14.2));
  // Quantized flat-brush tone offset + crisp localized sky-bounce dab mask.
  float toneOff = (broad.x * 0.68 + detail.x * 0.32) - 0.5;
  float dab = smoothstep(0.60, 0.66, broad.x * 0.55 + detail.x * 0.45) * smoothstep(0.06, 0.22, broad.y + 0.35);
  return vec2(toneOff, dab);
}

// Razor-thin 2D cel shadow-boundary contour ("阴影色指线") with clamped fwidth
// so oblique grazing surfaces never bloom into thick black blotches.
float shadowEdgeInk(float signedDist, float widthPx) {
  float fw = max(fwidth(signedDist), 0.004);
  float band = clamp(fw * widthPx, 0.008, 0.032);
  return 1.0 - smoothstep(band * 0.45, band, abs(signedDist));
}
`;
