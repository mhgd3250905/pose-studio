import * as T from 'three';
import { createHead } from './head.js';

// Standalone portrait. Bake shared head geometry to world mm before sampling
// wool, including the small unit spheres used for the eyes, ears and stitches.
const satin=/\.(Eye|Smile|Brow|Catchlight|Embroidery)$/;
const tau=Math.PI*2;
const clamp=T.MathUtils.clamp;

function embroidery(head) {
  const thread=new T.MeshStandardMaterial({color:0x4a2921,roughness:.86});
  const cream=new T.MeshStandardMaterial({color:0xffebd9,roughness:.55});
  const light=new T.SphereGeometry(1,12,8);
  const xyz=[], normals=[], index=[];
  // Embroidered thread winds around the original soft cords, following each
  // curving stitch and sinking into the backing on its far side.
  for(const mesh of [...head.children]){
    if(mesh.name==='Felt04.Eye'){
      mesh.scale.x *= 1.08;
      mesh.scale.y *= 1.04;
      mesh.position.y += .001;
      const glint=new T.Mesh(light,cream);
      glint.name='Felt04.Catchlight';
      glint.position.copy(mesh.position).add(new T.Vector3(-.0019,.0031,.0037).applyQuaternion(mesh.quaternion));
      glint.scale.set(.00134,.00148,.00094);
      glint.quaternion.copy(mesh.quaternion);
      head.add(glint);
    }
    const g=mesh.geometry;
    if(!satin.test(mesh.name)||!g.parameters.path)continue;
    const {path,radius}=g.parameters;
    const turns=Math.round(path.getLength()/.0024);
    const n=new T.Vector3(), p=n.clone(), q=n.clone(), tangent=n.clone();
    for(let i=0;i<=turns*10;i++){
      const u=i/(turns*10), a=u*turns*tau;
      const centre=path.getPointAt(u);
      path.getTangentAt(u,tangent);
      p.set(0,0,1).cross(tangent).normalize();
      q.crossVectors(tangent,p);
      n.copy(p).multiplyScalar(Math.cos(a)).addScaledVector(q,Math.sin(a));
      centre.addScaledVector(n,radius*.935);
      const start=xyz.length/3;
      for(let j=0;j<6;j++){
        const angle=tau*j/6;
        const normal=p.copy(n).multiplyScalar(Math.cos(angle)).addScaledVector(tangent,Math.sin(angle));
        normals.push(normal.x,normal.y,normal.z);
        xyz.push(...q.copy(centre).addScaledVector(normal,.00061).toArray());
        if(i){
          const b=start+j, c=start+(j+1)%6;
          index.push(b-6,b,c,b-6,c,c-6);
        }
      }
    }
  }
  const stitches=new T.BufferGeometry();
  stitches.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  stitches.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  stitches.setIndex(index);
  const trim=new T.Mesh(stitches,thread);
  trim.name='Felt04.Embroidery';
  head.add(trim);
}

function finish(geo,id,tint) {
  const p=geo.attributes.position, c=geo.attributes.color;
  const rgb=new Float32Array(3*p.count);
  const color=new T.Color(), detail=new T.Color();
  for(let i=0;i<p.count;i++){
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    color.copy(tint);
    if(c)color.multiply(detail.fromBufferAttribute(c,i));
    if(id==='Felt04.Face') {
      // Warm felt at the cheek and a slight darkening where the brim meets it.
      const blush=Math.exp(-(((Math.abs(x)-51)/21)**2+((y-1637)/15)**2))*clamp(z/55,0,1);
      color.g*=1-.11*blush;
      color.b*=1-.04*blush;
      color.multiplyScalar(1-.19*clamp((y-1676)/30,0,1));
    } else if(id==='Felt04.Ear') {
      const warmth=Math.exp(-(((Math.abs(x)-92)/7)**2+((y-1647)/11)**2));
      color.g*=1-.32*warmth;
      color.b*=1-.14*warmth;
    } else if(id.endsWith('Yarn')) {
      // Subtle marling in the red yarn, fixed to the rest surface.
      const strand=.055*Math.sin(1.7*x+z*.44+1.3*y)*Math.sin(.57*y-.12*z);
      color.multiplyScalar(.97+strand);
    } else if(id==='Felt04.Hair'||id==='Felt04.Sideburn') {
      const grain=Math.sin(54*Math.atan2(x,z-20)+y*.046);
      color.multiplyScalar(.82+.13*grain);
    }
    color.toArray(rgb,i*3);
  }
  geo.setAttribute('color',new T.BufferAttribute(rgb,3));
}

export function portrait() {
  const original=createHead(color=>new T.MeshStandardMaterial({color,roughness:1}));
  embroidery(original);
  original.getObjectByName('Felt04.Beanie').scale.x=.965;
  original.position.set(0,1606.6,-6.6);
  original.scale.set(925,970,950);
  original.updateMatrixWorld(true);
  const wool=new T.MeshStandardMaterial({vertexColors:true,roughness:1});
  const floss=new T.MeshStandardMaterial({vertexColors:true,roughness:.77});
  const bead=new T.MeshStandardMaterial({vertexColors:true,roughness:.45});
  const head=new T.Group();
  head.name='Portrait';
  original.traverse(source=>{
    if(!source.isMesh)return;
    const id=source.name;
    const geo=source.geometry.clone().applyMatrix4(source.matrixWorld);
    finish(geo,id,source.material.color);
    const mesh=new T.Mesh(geo,id==='Felt04.Eye'?bead:satin.test(id)?floss:wool);
    mesh.name=id;
    mesh.userData.noFuzz=satin.test(id);
    mesh.castShadow=mesh.receiveShadow=true;
    head.add(mesh);
  });
  return head;
}
