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

// Analytical 3D value noise: returns vec4(value, d/dx, d/dy, d/dz) in a single
// 8-corner lookup so 3D fiber bump normals stay silky smooth without 2x2 quad blocks.
vec4 feltNoise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  vec3 du = 6.0 * f * (1.0 - f);
  float a  = h31(i + vec3(0.0, 0.0, 0.0));
  float b  = h31(i + vec3(1.0, 0.0, 0.0));
  float c  = h31(i + vec3(0.0, 1.0, 0.0));
  float d  = h31(i + vec3(1.0, 1.0, 0.0));
  float e  = h31(i + vec3(0.0, 0.0, 1.0));
  float f1 = h31(i + vec3(1.0, 0.0, 1.0));
  float g  = h31(i + vec3(0.0, 1.0, 1.0));
  float h  = h31(i + vec3(1.0, 1.0, 1.0));
  float k0 = a;
  float k1 = b - a;
  float k2 = c - a;
  float k3 = e - a;
  float k4 = a - b - c + d;
  float k5 = a - c - e + g;
  float k6 = a - b - e + f1;
  float k7 = -a + b + c - d + e - f1 - g + h;
  float val = k0 + k1 * u.x + k2 * u.y + k3 * u.z
            + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z;
  vec3 grad = du * vec3(
    k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z,
    k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x,
    k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y
  );
  return vec4(val, grad);
}

// Short, tapered, gently curved 3D wool micro-fibers (ZERO marble/contour loops).
// Each 3D cell hosts one slender fiber segment with tapered ends and organic curl.
// Returns vec2(fiberIntensity in [0,1], signedToneId in [-1,1]).
vec2 feltFiberSlab(vec3 p, mat3 basis, vec3 freq, float width, float seed) {
  vec3 q = (basis * p) * freq + vec3(seed * 13.7, seed * 7.3, seed * 19.1);
  // Subtle organic fiber curl along length axis (x)
  float curl = sin(q.x * 1.85 + seed * 6.2831) * 0.25;
  vec3 cell = floor(vec3(q.x * 0.34, q.y + curl, q.z - curl * 0.6));
  vec3 h = artHash33(cell + vec3(seed * 31.1, seed * 17.7, seed * 5.9));
  // Clean dense merino fiber scatter without clumping or muddiness
  float activeMask = smoothstep(0.20, 0.30, h.x);
  float u = fract(q.x * 0.34);
  float uShift = fract(u + h.y * 0.76);
  float taper = sin(clamp(uShift, 0.0, 1.0) * 3.14159265);
  taper = smoothstep(0.05, 0.52, taper);
  float cy = fract(q.y + curl) - (0.26 + 0.48 * h.y) + (uShift - 0.5) * (h.z - 0.5) * 0.56;
  float cz = fract(q.z - curl * 0.6) - (0.26 + 0.48 * h.z) + (uShift - 0.5) * (h.x - 0.5) * 0.56;
  float dist = length(vec2(cy, cz));
  float strand = (1.0 - smoothstep(width * 0.28, width, dist)) * taper * activeMask;
  float toneId = h.z * 2.0 - 1.0;
  return vec2(strand, toneId);
}

// Soft velvety 3D wool nap + analytical gradient for gentle plush micro-bump (clean, never blotchy).
vec4 feltVelvetNap(vec3 p) {
  vec4 n1 = feltNoise3D(p * 34.0 + vec3(2.1, 7.4, 5.3));
  vec4 n2 = feltNoise3D(p * 86.0 + vec3(13.7, 3.9, 11.2));
  float val = n1.x * 0.56 + n2.x * 0.44;
  vec3 grad = n1.yzw * (34.0 * 0.56) + n2.yzw * (86.0 * 0.44);
  return vec4(val, grad);
}

// Ultra-fine isotropic bead-blasted soft-touch matte vinyl grain (sub-millimeter powder finish).
vec4 vinylBeadGrain(vec3 p) {
  vec4 n1 = feltNoise3D(p * 520.0 + vec3(4.3, 11.7, 2.9));
  vec4 n2 = feltNoise3D(p * 1080.0 + vec3(19.1, 6.4, 15.2));
  float val = n1.x * 0.56 + n2.x * 0.44;
  vec3 grad = n1.yzw * (520.0 * 0.56) + n2.yzw * (1080.0 * 0.44);
  return vec4(val, grad);
}

// Surface-gradient bump mapping (Mikkelsen) using exact analytical 3D object-space
// gradient projected through the triangle's smooth screen-space Jacobian.
vec3 feltPerturbNormal(vec3 n, vec3 dPdx, vec3 dPdy, vec3 dOdx, vec3 dOdy, vec3 gradObj, float strength) {
  vec3 r1 = cross(dPdy, n);
  vec3 r2 = cross(n, dPdx);
  float det = dot(dPdx, r1);
  if (abs(det) < 1e-8) return n;
  float dhdx = dot(gradObj, dOdx);
  float dhdy = dot(gradObj, dOdy);
  vec3 surfGrad = (dhdx * r1 + dhdy * r2) / det;
  float mag = length(surfGrad);
  float maxTilt = 0.58;
  if (mag > maxTilt) surfGrad *= maxTilt / mag;
  return normalize(n - surfGrad * strength);
}
`;
