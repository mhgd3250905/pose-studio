// Head-local styles, fitted in the Next 04 rest frame (millimetres).
import * as T from './vendor/three.module.min.js';
import { sampleSurface } from './felt04/mannequin.js';
import { makeSlices } from './felt04/mannequin-field.js';
import { surfacePile } from './felt04/plush.js';
import { createSeamFusingMaterial } from './felt04-materials.js';

const smooth = (a,b,x) => T.MathUtils.smoothstep(x,a,b);
function join(a,b,k) {
  const h=Math.max(0,k-Math.abs(a-b));
  return Math.min(a,b)-h*h/(4*k);
}
function oval(x,y,z,a,b,c) {
  return (Math.sqrt((x/a)**2+(y/b)**2+(z/c)**2)-1)*Math.min(a,b,c);
}

function hairField(style) {
  const curls=style==='curls', swept=style==='quiff', double=style==='twin-buns';
  const locks=[];
  if (curls) {
    // Stagger the rows and vary each lobe deterministically, including the fringe.
    for (const [j,count] of [15,14,11,7,3].entries()) {
      for (let i=0;i<count;i++) {
        const a=2*Math.PI*(i+.48*j)/count;
        const t=.26+j*.302+.04*Math.sin(i*3.1+j);
        const x=81*Math.cos(t)*Math.sin(a), z=99*Math.cos(t)*Math.cos(a);
        locks.push([x,1691+91*Math.sin(t)+11*Math.cos(a)-6*Math.sin(i*4.2),z-6,23+4*Math.sin(i*7.9+j*3)]);
      }
    }
  }
  return y=>{
    const row=locks.filter(l=>Math.abs(l[1]-y)<l[3]+9);
    return (x,z)=>{
      const front=smooth(-58,61,z), side=Math.abs(x);
      const edge=1626+83*front+19*smooth(47,76,side)*(1-front);
      let cap=oval(x,y-1680,z+4,89,112,106);
      if (!curls && !swept) {
        const az=Math.atan2(x,z+7);
        const comb=az*14+Math.sin((y-1690)*.028)*2;
        cap+=1.75*Math.cos(comb)*smooth(12,65,Math.hypot(x,z+7));
      }
      const ear=oval(side-84,y-1645,z-7,20,36,23);
      cap=-join(-cap,y-edge-3*Math.cos(.055*x),12);
      cap=-join(-cap,ear,6);
      if (swept) {
        // Sweep across the brow, leaving a short, clean part on the opposite side.
        for (let i=0;i<5;i++) {
          const dx=x+12-i*3, dy=y-1725-i*14;
          const u=dx*.955+dy*.296, v=dy*.955-dx*.296+.0037*dx*dx;
          cap=join(cap,oval(u,v,z-77+i*17,70-i*2.7,17,28),4);
        }
        cap=join(cap,oval(x-59,y-1727-.43*(60-x),z-40,25,30,46),7);
      } else if (curls) {
        for (const [cx,cy,cz,r] of row) {
          if (Math.abs(x-cx)<r+8 && Math.abs(z-cz)<r+8)
            cap=join(cap,Math.sqrt((x-cx)**2+(y-cy)**2+(z-cz)**2)-r,7);
        }
      } else {
        const u=(double?side-68:x), v=y-(double?1770:1803), w=z+(double?48:64);
        const a=Math.atan2(w,u);
        const twist=2.6*Math.cos(8*a+.052*v)*smooth(8,36,Math.hypot(u,w));
        const bun=double ? oval(u,v,w,41,43,43) : oval(u,v,w,53,43,47);
        cap=join(cap,bun+twist,9);
      }
      return cap;
    };
  };
}

// _GROOM.y runs from 0 to 1 along each spike or strand of a two-ply
// braid. Fit the root rings only, leaving the free tips intact.
function fitLocks03(source,braided) {
  const groom=source?.attributes._groom;
  if (!groom) throw Error('未载入 Next 03 '+(braided?'散开脏辫':'刺猬头')+'发束');
  const g=new T.BufferGeometry();
  const pos=source.attributes.position.clone();
  const color=new T.BufferAttribute(new Float32Array(pos.count*3),3);
  const scalp=makeSlices('core');
  const center=new T.Vector3(0,1680,-5), root=new T.Vector3(), point=new T.Vector3();
  g.setIndex(source.index.clone());
  g.setAttribute('position',pos);
  g.setAttribute('color',color);
  if (braided) {
    g.scale(960,1070,1020).translate(0,1594,-10);
    // Bring the front row down to the hairline of the taller 04 forehead.
    for(let i=0;i<pos.count;i++) {
      const t=smooth(12,82,pos.getZ(i));
      pos.setY(i,pos.getY(i)-10*t);
      pos.setZ(i,pos.getZ(i)+5*t);
    }
  } else g.scale(1000,1000,1000).translate(0,1590,-10);
  const offset=new T.Vector3();
  for(let i=0;i<pos.count;i++) {
    const u=groom.getY(i);
    if (i===0 || (groom.getY(i-1)===1 && (!braided || u===0))) {
      root.fromBufferAttribute(pos,i);
      // Sink each root 3 mm into the sculpt, avoiding gaps at the temples and nape.
      let lo=0, hi=1;
      for(let n=0;n<11;n++) {
        const t=(lo+hi)/2;
        point.lerpVectors(root,center,t);
        if (scalp(point.y)(Math.abs(point.x),point.z)>-3) lo=t;
        else hi=t;
      }
      offset.subVectors(center,root).multiplyScalar(hi);
    }
    point.fromBufferAttribute(pos,i).addScaledVector(offset,1-smooth(0,.68,u));
    pos.setXYZ(i,point.x,point.y,point.z);
    const tone=(.68+.42*smooth(0,.85,u))*(.93+.14*groom.getZ(i));
    color.setXYZ(i,tone,tone,tone);
  }
  g.computeVertexNormals();
  g.userData.part='hair';
  return g;
}

export function sculptHair04(style,spikes03,dreads03) {
  if (style==='spiky') return fitLocks03(spikes03,false);
  if (style==='dreads') return fitLocks03(dreads03,true);
  if (!['quiff','curls','topknot','twin-buns'].includes(style)) return null;
  const g=sampleSurface(hairField(style),'hair',[-132,132,1600,1860,-150,133],3);
  g.userData.part='hair';
  return g;
}

export function createHair04(rig, uniforms, finishPile, spikes03, dreads03) {
  const head=rig.byName.head;
  const cache=new Map();
  const mat=createSeamFusingMaterial(uniforms,.8,5);
  mat.customProgramCacheKey=()=> 'felt04-hair';
  let active;
  function build(id) {
    const g=sculptHair04(id,spikes03,dreads03);
    if (!g) return null;
    const mesh=new T.Mesh(g,mat);
    mesh.name='Felt04.Hair.'+id;
    mesh.frustumCulled=false;
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.scale.setScalar(.001);
    mesh.position.copy(head.rest).multiplyScalar(-.001);
    head.bone.add(mesh);
    const pile=surfacePile(mesh,4.55,.60);
    pile.userData.partId=5;
    finishPile(pile,4049);
    mesh.add(pile);
    const entry={mesh,pile,count:pile.geometry.instanceCount};
    cache.set(id,entry);
    return entry;
  }
  return {
    set(id) {
      const next=cache.get(id) || build(id);
      if (active) active.mesh.visible=false;
      active=next;
      if (active) active.mesh.visible=true;
    },
    get geometry() { return active?.mesh.geometry; },
    setPileState(show,lod) {
      if (!active) return;
      active.pile.visible=show;
      if (show) active.pile.geometry.instanceCount=Math.round(active.count*lod);
    },
    dispose() {
      for (const {mesh,pile} of cache.values()) {
        mesh.removeFromParent();
        mesh.geometry.dispose(); pile.geometry.dispose(); pile.material.dispose();
      }
      mat.dispose();
      cache.clear();
    },
  };
}
