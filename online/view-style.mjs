import { NEXT_ART_MODES } from '../site/art-catalog.js';
import { HAIR_STYLE_IDS, HAIR_COLORS, CAP_COLORS } from '../site/hair-catalog.js';
import { isValidSlotColor, normalizeSlotColor } from '../site/wardrobe-palettes.js';
import garments from '../site/model/wardrobe/index.json' with { type: 'json' };

// Only resolved values from inspect().spec can be published. Never echo
// input (including IDs) in errors or copy arbitrary keys into the result.
function check(ok) {
  if (!ok) throw new Error('作品造型或场景数据无效');
}
function record(value) {
  check(value && typeof value === 'object' && !Array.isArray(value));
  return value;
}
function choice(value, options) {
  check(options.includes(value));
  return value;
}

const clothing = {};
for (const slot of ['top','bottom','footwear']) {
  clothing[slot] = ['none', ...[...garments.next3[slot], ...garments.slots[slot]].map(item => item.id)];
}
function cleanWardrobe(input) {
  const { colors } = record(input);
  const result = { colors: {} };
  for (const [slot, items] of Object.entries(clothing)) {
    result[slot] = choice(input[slot], items);
    const color = record(colors)[slot];
    check(isValidSlotColor(slot, color));
    result.colors[slot] = normalizeSlotColor(slot, color);
  }
  return result;
}

export function cleanLook(input) {
  const { art, scene, wardrobe, hair, face } = record(input);
  const { style, color, cap } = record(hair);
  const { eye, mouth, brow } = record(face);
  check(typeof cap === 'string' && (CAP_COLORS.some(x => x.id === cap) || /^#?[a-f0-9]{6}$/i.test(cap)));
  return {
    art: choice(art, NEXT_ART_MODES),
    scene: choice(scene, ['dancehall','rooftop','court','stage','battle-stage','graffiti-cypher','neon-block','felt-stage','suede-dohyo']),
    wardrobe: cleanWardrobe(wardrobe),
    hair: { style: choice(style, HAIR_STYLE_IDS), color: choice(color, HAIR_COLORS.map(x => x.id)), cap },
    // face-expr.js imports Three. Keep only its expression IDs here.
    face: {
      eye: choice(eye, ['dot','happy','wink','focus','wide','closed','fierce','dizzy','glare','rage','teary','cry']),
      mouth: choice(mouth, ['none','smile','grin','smirk','open','flat','grit','cat','frown','shout','wobble','wail']),
      brow: choice(brow, ['flat','up','angry','sad','none']),
    },
  };
}

function xyz(v) {
  check(Array.isArray(v) && v.length === 3);
  const result = [v[0], v[1], v[2]];
  check(result.every(n => Number.isFinite(n) && Math.abs(n) <= 1e6));
  return result;
}
function hex(value) {
  check(typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value));
  return value;
}
function indexItems(items, limit, prefix) {
  check(Array.isArray(items) && items.length <= limit);
  const ids = new Map();
  for (const item of items) {
    const { id } = record(item);
    check(typeof id === 'string' && id.trim() && !ids.has(id));
    ids.set(id, prefix + ids.size);
  }
  return ids;
}

const bones = ['pelvis','spineLower','spineUpper','torso','neck','head'];
for (const side of ['left','right']) {
  for (const part of ['Scapula','UpperArm','Forearm','Hand','Thigh','Shin','Patella','Foot','Toe']) {
    bones.push(side + part);
  }
  for (const [part, count] of [['ForearmTwist',6],['WristBend',2],['ShoulderBlend',3],['HipBlend',5]]) {
    for (let i=1; i<=count; ++i) bones.push(side + part + i);
  }
}

function cleanObjects(items) {
  // Public playback has a geometry budget in addition to the document byte limit.
  const ids = indexItems(items, 256, 'o');
  const objects = items.map(item => {
    const type = choice(item.type, ['box','sphere','cylinder','cone','plane','torus','group']);
    check(item.src === undefined);
    const out = { id: ids.get(item.id), type };
    if (item.color !== undefined) out.color = hex(item.color);
    if (item.material !== undefined) out.material = choice(item.material, ['matte','metal','wood','rubber','glass']);
    if (item.grip !== undefined) {
      check(type === 'group' || type === 'cylinder');
      check(['parent','attach','position','rotation','size','scale'].every(k => item[k] === undefined));
      out.grip = choice(item.grip, ['left','right']);
    }
    if (item.parent !== undefined) {
      check(item.attach === undefined && ids.has(item.parent));
      out.parent = ids.get(item.parent);
    }
    if (item.attach !== undefined) out.attach = choice(item.attach, bones);
    for (const key of ['position','rotation','scale','size']) {
      if (item[key] === undefined) continue;
      out[key] = xyz(item[key]);
      if (key === 'size' || key === 'scale') {
        check(key !== 'size' || type !== 'group');
        check(out[key].every((n,i) => n > 0 || (key === 'size' && type === 'plane' && i === 1 && n === 0)));
      }
    }
    return out;
  });
  const parents = new Map(objects.map(o => [o.id, o.parent]));
  for (const object of objects) {
    const path = new Set();
    for (let id = object.id; id !== undefined; id = parents.get(id)) {
      check(!path.has(id));
      path.add(id);
    }
  }
  return objects;
}

function cleanLights(items) {
  const ids = indexItems(items, 8, 'l');
  return items.map(item => {
    const type = choice(item.type, ['ambient','directional','point','spot']);
    const out = { id: ids.get(item.id), type };
    if (item.color !== undefined) out.color = hex(item.color);
    if (item.position !== undefined) out.position = xyz(item.position);
    if (item.target !== undefined) out.target = xyz(item.target);
    if (type === 'directional' || type === 'spot') {
      const target = out.target ?? [0,1,0];
      check((out.position ?? [2,3,2]).some((n,i) => n !== target[i]));
    }
    for (const key of ['intensity','distance','angle']) {
      const n = item[key];
      if (n === undefined) continue;
      check(Number.isFinite(n) && (key === 'angle' ? n > 0 && n <= 90 : n >= 0 && n <= 1e6));
      out[key] = n;
    }
    return out;
  });
}

export function cleanWorld(input) {
  if (input == null) return null;
  const { origin, background, objects, lights } = record(input);
  const world = {};
  if (origin !== undefined) world.origin = xyz(origin);
  if (background != null) world.background = hex(background);
  if (objects !== undefined) world.objects = cleanObjects(objects);
  if (lights !== undefined) world.lights = cleanLights(lights);
  return world;
}
