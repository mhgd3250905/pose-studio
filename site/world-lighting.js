import * as THREE from './vendor/three.module.min.js';

const xyz = { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } };
const nonnegative = { type: 'number', minimum: 0 };
const spotSoftness = 0.24;
export const lightSchema = {
  type: 'array', maxItems: 8,
  description: '实景补光。position 和 target 为相对 world.origin 的坐标，单位米。保留原场景光影，不投射额外阴影。',
  items: {
    type: 'object', required: ['id', 'type'], additionalProperties: false,
    properties: {
      id: { type: 'string', pattern: '\\S' },
      type: { enum: ['point', 'directional', 'ambient', 'spot'] },
      position: { ...xyz, default: [2, 3, 2] },
      target: { ...xyz, default: [0, 1, 0], description: '平行光和聚光灯的照射目标，不能与 position 重合' },
      color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$', default: '#ffffff' },
      intensity: { ...nonnegative, default: 1 },
      distance: { ...nonnegative, default: 0, description: '点光源和聚光灯的照射距离，单位米，0 表示不限' },
      angle: { type: 'number', exclusiveMinimum: 0, maximum: 90, default: 35, description: '聚光灯光锥半角，单位度' },
    },
  },
};
const fields = lightSchema.items.properties;
const isXYZ = v => Array.isArray(v) && v.length === 3 && [v[0], v[1], v[2]].every(Number.isFinite);
const isStrength = x => Number.isFinite(x) && x >= 0;

function makeLight(item, ids) {
  const { id, type, position = fields.position.default, target = fields.target.default,
    color = fields.color.default, intensity = 1, distance = 0, angle = 35 } = item ?? {};
  if (typeof id !== 'string' || !id.trim() || ids.has(id)) throw new Error('world.lights 缺少 id 或 id 重复');
  ids.add(id);
  const check = (ok, key) => { if (!ok) throw new Error('world.lights[' + id + '] 无效字段 ' + key); };
  for (const key of Object.keys(item)) check(Object.hasOwn(fields, key), key);
  check(fields.type.enum.includes(type), 'type');
  check(isXYZ(position), 'position');
  check(isXYZ(target), 'target');
  check(typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color), 'color');
  check(isStrength(intensity), 'intensity');
  check(isStrength(distance), 'distance');
  check(Number.isFinite(angle) && angle > 0 && angle <= 90, 'angle');
  if (type === 'spot' || type === 'directional') check(position.some((v, i) => v !== target[i]), 'target 与 position 重合');

  let light;
  if (type === 'ambient') light = new THREE.AmbientLight(color, intensity);
  if (type === 'directional') light = new THREE.DirectionalLight(color, intensity);
  if (type === 'point') light = new THREE.PointLight(color, intensity, distance);
  if (type === 'spot') light = new THREE.SpotLight(color, intensity, distance, THREE.MathUtils.degToRad(angle), spotSoftness);
  light.name = id;
  light.position.fromArray(position);
  light.target?.position.fromArray(target);
  return light;
}

// Standard materials use the native lights. Studio's custom shaders already
// contain the set's painted key. Add only this rig's irradiance in view space.
const lighting = /* glsl */`
uniform vec4 uWorldSource[WORLD_LIGHTS]; // xyz = position or direction, w = 0 ambient, 1 sun, 2 point, 3 spot
uniform vec4 uWorldRGB[WORLD_LIGHTS];    // linear RGB * intensity, cutoff distance
uniform vec4 uWorldCone[WORLD_LIGHTS];   // direction towards spot, half angle
vec3 worldFill(vec3 base, vec3 N, vec3 P) {
  vec3 irradiance = vec3(0.);
  for (int i = 0; i < WORLD_LIGHTS; ++i) {
    vec4 src = uWorldSource[i], rgb = uWorldRGB[i];
    float weight = 1.;
    if (src.w > 0.) {
      vec3 L = src.xyz;
      if (src.w >= 2.) {
        vec3 delta = src.xyz - P;
        float d = length(delta);
        L = delta / max(d, 1.e-5);
        weight = 1. / max(d*d, .01);
        if (rgb.w > 0.) {
          float fade = 1. - pow(min(d / rgb.w, 1.), 4.);
          weight *= fade * fade;
        }
        if (src.w == 3.) {
          vec4 cone = uWorldCone[i];
          weight *= smoothstep(cos(cone.w), cos(cone.w * ${1 - spotSoftness}), dot(L, cone.xyz));
        }
      }
      weight *= max(dot(N, L), 0.);
    }
    irradiance += weight * rgb.xyz;
  }
  // Roll off highlights so nearby bulbs preserve the painted colour bands.
  vec3 diffuse = irradiance * .31831 * (max(base, vec3(0.)) + .05);
  return base + max(1. - base, vec3(0.)) * (1. - exp(-2. * diffuse));
}
`;

function litVariant(source, uniforms, count) {
  let { vertexShader, fragmentShader } = source;
  if (source.name === 'photo-floor') {
    // Apply before contact shadows, atmospheric fade and paper effects.
    fragmentShader = fragmentShader.replace('vec2 sh = evalPhysicalShadow(vWorldPos);', `
      col = worldFill(col, viewMatrix[1].xyz, (viewMatrix * vec4(vWorldPos, 1.)).xyz);
      vec2 sh = evalPhysicalShadow(vWorldPos);`);
  } else if (source.name === 'photo-arch') {
    vertexShader = 'varying vec3 vFillPos;\n' + vertexShader.replace('void main() {',
      'void main() { vFillPos = (modelViewMatrix * vec4(position, 1.)).xyz;');
    fragmentShader = 'varying vec3 vFillPos;\n' + fragmentShader.replaceAll('gl_FragColor = vec4(col, 1.0);',
      'gl_FragColor = vec4(worldFill(col, n, vFillPos), 1.0);');
  } else {
    // Body, footwear, dynamically loaded garments and hair share this output.
    fragmentShader = fragmentShader.replace('gl_FragColor = vec4(lit, 1.0);',
      'gl_FragColor = vec4(worldFill(lit, n, -vV), 1.0);');
  }
  return new THREE.ShaderMaterial({
    name: source.name, side: source.side, vertexShader, fragmentShader: lighting + fragmentShader,
    defines: { ...source.defines, WORLD_LIGHTS: count },
    uniforms: { ...source.uniforms, ...uniforms },
  });
}

export function createWorldLights(items = []) {
  if (!Array.isArray(items) || items.length > lightSchema.maxItems) throw new Error('world.lights 最多支持 ' + lightSchema.maxItems + ' 盏灯');
  const ids = new Set();
  const lights = items.map(item => makeLight(item, ids)).filter(light => light.intensity > 0);
  const root = new THREE.Group();
  root.name = 'Pose Studio · lights';
  root.visible = false;
  for (const light of lights) {
    root.add(light);
    if (light.target) root.add(light.target);
  }
  const vectors = () => ({ value: lights.map(() => new THREE.Vector4()) });
  const uniforms = { uWorldSource: vectors(), uWorldRGB: vectors(), uWorldCone: vectors() };
  const pos = new THREE.Vector3(), dir = new THREE.Vector3();
  const variants = new Map();

  // Garments can be unloaded while the same rig stays active.
  function releaseVariant({ target }) {
    target.removeEventListener('dispose', releaseVariant);
    variants.get(target)?.material.dispose();
    variants.delete(target);
  }

  function apply({ cam, scene }) {
    if (!lights.length || root.parent?.visible === false) return;
    root.updateWorldMatrix(true, true);
    cam.updateWorldMatrix(true, false);
    const view = cam.matrixWorldInverse;
    lights.forEach((light, i) => {
      const { color, intensity } = light;
      pos.setFromMatrixPosition(light.matrixWorld);
      if (light.target) {
        dir.setFromMatrixPosition(light.target.matrixWorld).sub(pos).negate().transformDirection(view);
        uniforms.uWorldCone.value[i].set(dir.x, dir.y, dir.z, light.angle ?? 0);
      }
      if (light.isDirectionalLight) pos.copy(dir);
      else pos.applyMatrix4(view);
      const type = light.isAmbientLight ? 0 : light.isDirectionalLight ? 1 : light.isPointLight ? 2 : 3;
      uniforms.uWorldSource.value[i].set(pos.x, pos.y, pos.z, type);
      uniforms.uWorldRGB.value[i].set(color.r * intensity, color.g * intensity, color.b * intensity, light.distance ?? 0);
    });

    // Swap only for the render. Keep the original uniforms (including the
    // shadow render targets) and rebuild variants on art or wardrobe changes.
    const swaps = [];
    scene.traverseVisible(mesh => {
      const source = mesh.material;
      if (!mesh.isMesh || !source?.isShaderMaterial || !source.visible || source.transparent) return;
      if (!(source.uniforms.uLight && source.uniforms.uBase) && source.name !== 'photo-floor' && source.name !== 'photo-arch') return;
      let entry = variants.get(source);
      if (!entry || entry.version !== source.version) {
        entry?.material.dispose();
        entry = { version: source.version, material: litVariant(source, uniforms, lights.length) };
        source.addEventListener('dispose', releaseVariant);
        variants.set(source, entry);
      }
      swaps.push(mesh, source, entry.material);
    });
    for (let i = 0; i < swaps.length; i += 3) swaps[i].material = swaps[i + 2];
    root.visible = true;
    return () => {
      root.visible = false;
      for (let i = 0; i < swaps.length; i += 3) swaps[i].material = swaps[i + 1];
    };
  }
  function dispose() {
    root.removeFromParent();
    root.clear();
    for (const light of lights) light.dispose();
    for (const target of variants.keys()) releaseVariant({ target });
  }
  return { root, apply, dispose };
}
