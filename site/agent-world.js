import { Color, Group } from 'three';
import { buildObjects, objectSchema } from './world-objects.js';
import { createWorldLights, lightSchema } from './world-lighting.js';

export const worldSchema = {
  origin: '[x,y,z] world metres, default [0,0,0]. Props and lights are local to this origin.',
  background: 'optional #RRGGBB replaces the built-in set with a solid background',
  objects: objectSchema, lights: lightSchema,
  patch: 'Merge by id. {id,remove:true} deletes one entry. [] clears that list. world:null clears the set.',
};
const isRecord = o => o && typeof o === 'object' && !Array.isArray(o);
function mergeList(key, previous, items) {
  if (!Array.isArray(items)) throw new Error('world.'+key+' 需要数组');
  if (!items.length) return [];
  const index = new Map(previous.map(item=>[item.id,item]));
  const seen = new Set();
  for (const item of items) {
    if (!isRecord(item) || typeof item.id!=='string' || !item.id.trim() || seen.has(item.id)) {
      throw new Error('world.'+key+' 缺少 id 或 id 重复');
    }
    seen.add(item.id);
    if (item.remove===true) {
      if (Object.keys(item).length!==2 || !index.delete(item.id)) throw new Error('world.'+key+' 无法删除 '+item.id);
    } else {
      const merged = {...index.get(item.id), ...item};
      if (key==='objects') {
        for (const field of ['parent','attach','grip']) if (merged[field]===null) delete merged[field];
      }
      index.set(item.id, merged);
    }
  }
  return [...index.values()];
}

function normalize(input, previous) {
  if (input===null) return null;
  if (!isRecord(input)) throw new Error('world 需要对象或 null');
  for (const key of Object.keys(input)) if (!Object.hasOwn(worldSchema,key) || key==='patch') throw new Error('无效 world 字段 '+key);
  const result=structuredClone(previous ?? {});
  if ('origin' in input) {
    if (!Array.isArray(input.origin) || input.origin.length!==3 || !input.origin.every(Number.isFinite)) throw new Error('world.origin 需要三个有限坐标');
    result.origin=input.origin.slice();
  }
  if ('background' in input) {
    if (input.background===null) delete result.background;
    else if (typeof input.background==='string' && /^#[0-9a-f]{6}$/i.test(input.background)) result.background=input.background;
    else throw new Error('world.background 需要 #RRGGBB 或 null');
  }
  for (const key of ['objects','lights']) if (key in input) result[key]=mergeList(key,result[key]||[],input[key]);
  return result;
}

// A replacement is built off-scene. A bad model or invalid edit cannot
// destroy the current set. Late completions never replace a newer edit.
export function createAgentWorld(scene,bones,changed) {
  let current=null, generation=0, pending=null;
  const snapshot=()=>current ? {world:structuredClone(current.spec)} : {};
  async function replace(input, patch=false, focus) {
    const spec=normalize(input,patch?current?.spec:null);
    if (focus && !spec?.objects?.some(item=>item.id===focus)) throw new Error('camera.focus 未找到物体 '+focus);
    const seq=++generation;
    if (JSON.stringify(spec)===JSON.stringify(current?.spec ?? null)) return;
    let next=null;
    if (spec) {
      const root=new Group();
      root.name='Pose Studio · world';
      root.position.fromArray(spec.origin ?? [0,0,0]);
      const lights=createWorldLights(spec.lights ?? []);
      let objects;
      try { objects=await buildObjects(spec.objects ?? [],{bones}); }
      catch(error) { lights.dispose(); throw error; }
      root.add(objects.root,lights.root);
      const dispose=()=>{ root.removeFromParent(); objects.dispose(); lights.dispose(); };
      if (seq!==generation) { dispose(); return; }
      root.updateMatrixWorld(true);
      next={spec,root,objects,lights,dispose,background:spec.background?new Color(spec.background):null};
    }
    current?.dispose();
    current=next;
    if (current) scene.add(current.root);
    changed();
  }
  function load(input,patch,focus) {
    const request=replace(input,patch,focus);
    pending=request;
    const done=()=>{ if(pending===request) pending=null; };
    request.then(done,done);
    return request;
  }
  return {
    load, snapshot,
    async ready(){ while(pending) await pending; },
    get active(){return !!current;},
    get grips(){return (current?.spec.objects ?? []).filter(o=>o.grip).map(o=>o.grip);},
    get origin(){return current?.spec.origin;},
    get background(){return current?.background;},
    update(){current?.objects.update();},
    inspect(){
      if (!current) return null;
      return {origin:current.root.position.toArray(),background:current.spec.background,
        objects:current.objects.inspect(),lights:structuredClone(current.spec.lights??[])};
    },
    render(renderer,cam,toonCtrl) {
      const restore=current?.lights.apply({cam,scene});
      const paper=!!current?.background && scene.background===current.background && window.__ssOutline?.paperBg;
      if (paper) window.__ssOutline.paperBg=false;
      try { renderer.render(scene,cam); }
      finally {
        if (paper) window.__ssOutline.paperBg=true;
        restore?.();
      }
    },
    hide() {
      const old=current;
      if (old) old.root.visible=false;
      return ()=>{if(old)old.root.visible=true;};
    },
  };
}
