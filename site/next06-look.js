// The athlete's textures and eye inserts are shared by all clips. Work on
// instance-owned materials, leaving the loader cache and bind pose intact.
import * as T from './vendor/three.module.min.js';

export const DEFAULT_06_LOOK = Object.freeze({
  body:'#f8bf21', shorts:'#1b2940', accent:'#ffbf1d', shoes:'#151e2f',
  eyes:'focus', tilt:0, openness:1, style:'original',
});
const eyeModes = ['focus','calm','sharp','closed','none'];

export function normalize06Look(value) {
  const look = {...DEFAULT_06_LOOK};
  if (!value || typeof value !== 'object') return look;
  for (const key of ['body','shorts','accent','shoes']) {
    const color = value[key];
    if (typeof color==='string' && /^#[0-9a-f]{6}$/i.test(color.trim())) look[key]=color.trim().toLowerCase();
  }
  if (value.style==='court-ink') look.style=value.style;
  if (eyeModes.includes(value.eyes)) look.eyes=value.eyes;
  for (const [key,min,max] of [['tilt',-15,15],['openness',.35,1.45]]) {
    const raw=value[key];
    const number=typeof raw==='string' && raw.trim() ? Number(raw) : raw;
    if (Number.isFinite(number)) look[key]=T.MathUtils.clamp(number,min,max);
  }
  return look;
}

// Work in the painted sRGB palette. Darker threads stay dark and lighter
// panels retain contrast even when the main colour is close to black.
function shade(sample,base,target) {
  return Math.round(sample<base ? target*sample/base :
    target+(sample-base)*(255-target)/(255-base || 1));
}
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));

// speed.png and shoe.png have only a few thousand distinct colours. Classify
// each once, then recolour the palette instead of doing a mask pass on every
// slider input. A normal sRGB texture also works outside Studio's shaders.
function paintMap(source,shoe) {
  const {width,height}=source.image;
  const canvas=document.createElement('canvas');
  canvas.width=width; canvas.height=height;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(source.image,0,0);
  const data=ctx.getImageData(0,0,width,height).data;
  const original=new Uint32Array(data.buffer), ids=new Uint16Array(original.length);
  const colors=[],index=new Map();
  for (let i=0;i<original.length;i++) {
    const pixel=original[i];
    let id=index.get(pixel);
    if (id===undefined) {
      id=colors.length;
      if (id>=65536) throw Error('Next 06 色图超出预期色板范围');
      index.set(pixel,id);
      const r=data[4*i],g=data[4*i+1],b=data[4*i+2];
      // Keep shoe laces, gold stamp, sole, white trim, print and cord intact.
      const key=shoe ? (r<120 && b<135 ? 'shoes' : null) :
        (r>210 && g>125 && b<90 ? 'accent' : b>=r && r<155 ? 'shorts' : null);
      colors.push({key,values:[r,g,b],pixel});
    }
    ids[i]=id;
  }
  const base={shorts:rgb(DEFAULT_06_LOOK.shorts),accent:rgb(DEFAULT_06_LOOK.accent),shoes:[28,30,36]};
  const bytes=new Uint8Array(colors.length*4),palette=new Uint32Array(bytes.buffer);
  const output=new Uint8Array(data.length),pixels=new Uint32Array(output.buffer);
  const texture=new T.DataTexture(output,width,height);
  for (const field of ['name','colorSpace','minFilter','magFilter','anisotropy','wrapS','wrapT',
    'flipY','generateMipmaps','channel']) texture[field]=source[field];
  return {
    texture,
    set(look) {
      const target={shorts:rgb(look.shorts),accent:rgb(look.accent),shoes:rgb(look.shoes)};
      colors.forEach(({key,values,pixel},i)=>{
        palette[i]=pixel;
        if (!key || look[key]===DEFAULT_06_LOOK[key]) return;
        for(let c=0;c<3;c++) bytes[4*i+c]=shade(values[c],base[key][c],target[key][c]);
      });
      for (let i=0;i<ids.length;i++) pixels[i]=palette[ids[i]];
      texture.needsUpdate=true;
    },
  };
}

// Local millimetres. Same head cross-section spline as the authored 05 eyes
// (out/next05-yellow/head.py). Columns: height, half-width, centre Z, depth,
// followed by their first derivatives. Only the eye band is needed.
const sections=[
  [1675,69,29,93,.287396,-.055840,.171954],
  [1700,75.3,28,96,.201262,-.016650,.093120],
  [1723,78.7,28,98,.101747,.004907,.076292],
  [1752,80.4,28,99.5,.021191,-.001195,.021710],
  [1776,79.5,28,98.8,-.128620,.000306,-.101575],
];
function faceZ(x,y) {
  const i=y<1700 ? 0 : y<1723 ? 1 : y<1752 ? 2 : 3;
  const a=sections[i],b=sections[i+1],h=b[0]-a[0],t=(y-a[0])/h;
  const blend=k=>a[k]+(b[k]-a[k])*t*t*(3-2*t)+h*t*(1-t)*((1-t)*a[k+3]-t*b[k+3]);
  return blend(2)+blend(3)*Math.sqrt(Math.max(.001,1-(x/blend(1))**2));
}

function reshape({mesh,geometry,material,visible},look) {
  const {eyes,tilt,openness}=look;
  mesh.visible=visible && eyes!=='none';
  const {position,normal}=mesh.geometry.attributes;
  const source=geometry.attributes.position;
  if (material.name==='Eye white') {
    const dark=eyes==='closed';
    mesh.material.color.copy(dark ? new T.Color('#15161a') : material.color);
    mesh.material.emissive.copy(material.emissive).multiplyScalar(dark ? 0 : 1);
    mesh.material.roughness=dark ? .74 : material.roughness;
  }
  if (eyes==='none' || (eyes==='focus' && tilt===0 && openness===1)) {
    position.copyArray(source.array);
    normal.copyArray(geometry.attributes.normal.array);
  } else {
    const slope=Math.tan(T.MathUtils.degToRad(tilt));
    for (let i=0;i<source.count;i++) {
      const x=Math.abs(source.getX(i))*1000, y=source.getY(i)*1000, z=source.getZ(i)*1000;
      const dx=x-39.5, edge=(dx/24)**2;
      const rise=y-1722-.13*dx;
      let lift=.13*dx, height=1;
      if (eyes==='calm')  { lift=-.045*dx-3.8*edge; height=1.09; }
      if (eyes==='sharp') { lift=.32*dx+1.1*edge; height=.71; }
      if (eyes==='closed'){ lift=.045*dx+4.4*edge-2.2; height=.118; }
      const newY=1722+lift+slope*dx+rise*height*openness;
      // Preserve the actual insert depth, including its buried return wall.
      const newZ=faceZ(x,newY)+(z-faceZ(x,y))*(eyes==='closed' ? .65 : 1);
      position.setY(i,newY*.001);
      position.setZ(i,newZ*.001);
    }
    mesh.geometry.computeVertexNormals();
  }
  position.needsUpdate=normal.needsUpdate=true;
  mesh.geometry.computeBoundingSphere();
  mesh.geometry.computeBoundingBox();
}

export function create06Look(root) {
  const parts=[],eyes=[],copies=new Map(),paint=new Map();
  const names=['Body','Track shorts','Turned edges','Suede 04','Eye outline','Eye white'];
  root.traverse(mesh=>{
    const {material,geometry,visible}=mesh;
    if (!mesh.isMesh || !names.includes(material?.name)) return;
    const part={mesh,material,geometry,visible};
    parts.push(part);
    if (!copies.has(material)) copies.set(material,material.clone());
    mesh.material=copies.get(material);
    if (material.name.startsWith('Eye ')) {
      mesh.geometry=geometry.clone();
      eyes.push(part);
    }
  });
  let prev={...DEFAULT_06_LOOK},disposed=false;
  function apply(value) {
    if (disposed) return;
    const look=normalize06Look(value);
    for (const [source,material] of copies) {
      if (source.name==='Body' && prev.body!==look.body) {
        if (look.body===DEFAULT_06_LOOK.body) material.color.copy(source.color);
        else material.color.set(look.body);
      }
      if (source.name==='Turned edges' && prev.shorts!==look.shorts) {
        if (look.shorts===DEFAULT_06_LOOK.shorts) material.color.copy(source.color);
        else material.color.set(look.shorts).multiplyScalar(.52);
      }
      const shoe=source.name==='Suede 04';
      if (!source.map || (!shoe && source.name!=='Track shorts')) continue;
      const keys=shoe ? ['shoes'] : ['shorts','accent'];
      if (keys.every(k=>look[k]===prev[k])) continue;
      if (keys.every(k=>look[k]===DEFAULT_06_LOOK[k])) material.map=source.map;
      else {
        if (!paint.has(source.map)) paint.set(source.map,paintMap(source.map,shoe));
        const map=paint.get(source.map);
        map.set(look);
        material.map=map.texture;
      }
    }
    if (look.eyes!==prev.eyes || look.tilt!==prev.tilt || look.openness!==prev.openness) {
      for (const eye of eyes) reshape(eye,look);
    }
    prev=look;
  }
  function dispose() {
    if (disposed) return;
    disposed=true;
    for (const {mesh,material,geometry,visible} of parts) {
      if (mesh.geometry!==geometry) mesh.geometry.dispose();
      mesh.geometry=geometry;
      mesh.material=material;
      mesh.visible=visible;
    }
    for (const material of copies.values()) material.dispose();
    for (const map of paint.values()) map.texture.dispose();
  }
  return {apply,dispose};
}
