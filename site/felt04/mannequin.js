import * as T from '../vendor/three.module.min.js';
import {makeSlices} from './mannequin-field.js';

// Slice along Y, storing just the active pair of planes. X starts a half cell
// before the symmetry plane, so the two halves share a precise centre line.
export function mannequinGeometry(part='whole'){
  const slice=makeSlices(part);
  const first=part==='arm'?655:part==='core'?789:-9;
  const end=part==='arm'?1480:part==='leg'?1010:1816;
  return sampleSurface(slice,part,[0,326,first,end,-149,217],2,part!=='arm'&&part!=='leg',true);
}

export function sampleSurface(slice,part,bounds,step,mirror=false,legacy=false){
  const [startX,maxX,first,end,startZ,maxZ]=bounds;
  const nx=Math.ceil((maxX-startX)/step)+1,nz=Math.ceil((maxZ-startZ)/step)+1,plane=nx*nz;
  const axes=[1,nx,plane],corners=[0,1,nx,1+nx,plane,plane+1,plane+nx,plane+nx+1];
  const ids=new Int32Array(2*plane),values=new Float32Array(2*plane);
  const points=[],triangles=[];
  // A checkerboard sign pattern in the four corners of a grid face would
  // fuse two separate digits along a single edge. Preserve the air gap.
  function separate(a,b,c,d){
    const A=values[a]<0,B=values[b]<0;
    if(A===B||A!==(values[d]<0)||B!==(values[c]<0))return;
    const i=A?a:b,j=A?d:c;
    const q=i<plane?j:j<plane?i:values[i]>values[j]?i:j;
    values[q]=.12;
  }
  values.fill(200);
  for(let y=first;y<end;y+=step){
    const field=slice(y);
    values.copyWithin(0,plane);
    values.fill(200,plane);
    ids.copyWithin(0,plane);
    ids.fill(-1,plane);
    const width=!legacy?nx:y>1500?64:y<640?119:nx;
    const depth=!legacy||y<150?nz:151;
    for(let j=1;j<depth;j++)for(let i=0;i<width;i++){
      values[plane+j*nx+i]=field(startX+Math.abs(i-.5)*step,startZ+j*step);
    }
    if(!legacy||y<50||(y>660&&y<850)){
      for(let j=0;j<depth-1;j++)for(let i=1;i<width-1;i++){
        const p=i+j*nx;
        separate(p,p+1,p+plane,p+plane+1);
        separate(p,p+nx,p+plane,p+plane+nx);
        separate(p+plane,p+plane+1,p+plane+nx,p+plane+nx+1);
      }
    }
    for(let j=0;j<nz-1;j++)for(let i=0;i<nx-1;i++){
      const p=i+nx*j,inside=values[p]<0;
      if((values[p+1]<0)===inside && (values[p+nx]<0)===inside &&
         (values[p+nx+1]<0)===inside && (values[p+plane]<0)===inside &&
         (values[p+plane+1]<0)===inside && (values[p+plane+nx]<0)===inside &&
         (values[p+plane+nx+1]<0)===inside)continue;
      let sx=0,sz=0,sy=0,n=0;
      for(let c=0;c<7;c++)for(let a=0;a<3;a++){
        if(c&(1<<a))continue;
        const d=values[p+corners[c]],e=values[p+corners[c]+axes[a]];
        if((d<0)===(e<0))continue;
        const t=d/(d-e);
        sx+=(c&1)+(a===0?t:0);
        sz+=((c>>1)&1)+(a===1?t:0);
        sy+=(c>>2)+(a===2?t:0);
        n++;
      }
      const k=p+plane,id=ids[k]=points.length/3;
      points.push(i===0?0:startX+step*(i-.5+sx/n),y-step+step*sy/n,startZ+step*(j+sz/n));
      if(i===0)continue;
      for(let a=0;a<3;a++){
        if(inside===(values[p+axes[a]]<0))continue;
        const b=axes[(a+1)%3],c=axes[(a+2)%3];
        const u=ids[k-b],v=ids[k-c],w=ids[k-b-c];
        if(Math.min(u,v,w)<0)throw Error('Surface clipped near '+points.slice(-3));
        if(inside)triangles.push(id,v,w,id,w,u);
        else triangles.push(id,u,w,id,w,v);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setIndex(triangles);
  polish(g,part);
  return mirror?reflect(g):g;
}

function pair(part){
  const left=mannequinGeometry(part);
  const right=oppositeGeometry(left);
  left.userData.part=right.userData.part=part;
  return [left,right];
}

export function oppositeGeometry(left){
  const right=left.clone().scale(-1,1,1),tri=right.index.array;
  for(let i=0;i<tri.length;i+=3){
    const b=tri[i+1];tri[i+1]=tri[i+2];tri[i+2]=b;
  }
  return right;
}

export function shoulderParts(hips=false){
  const part=hips?'core':'torso',torso=mannequinGeometry(part);
  torso.userData.part=part;
  return [torso,...pair('arm'),...(hips?pair('leg'):[])];
}

// Share centreline vertices and normals to avoid a visible seam in the pile.
function reflect(right){
  const p=right.attributes.position,mirror=new Uint32Array(p.count);
  let count=p.count;
  for(let i=0;i<p.count;i++)mirror[i]=p.getX(i)===0?i:count++;
  const whole=new T.BufferGeometry();
  for(const key of ['position','normal','color']){
    const input=right.attributes[key],out=new T.Float32BufferAttribute(new Float32Array(3*count),3);
    out.array.set(input.array);
    for(let i=0;i<p.count;i++)out.setXYZ(mirror[i],input.getX(i)*(key==='color'?1:-1),input.getY(i),input.getZ(i));
    whole.setAttribute(key,out);
  }
  const src=right.index.array,dst=new Uint32Array(2*src.length);
  dst.set(src);
  for(let i=0;i<src.length;i+=3){
    dst[src.length+i]=mirror[src[i]];
    dst[src.length+i+1]=mirror[src[i+2]];
    dst[src.length+i+2]=mirror[src[i+1]];
  }
  whole.setIndex(new T.BufferAttribute(dst,1));
  return whole;
}

// Smooth the cell spacing without shrinking the soft edges at the finger tips.
function polish(g,part){
  const joined=part==='whole';
  const innerShade=part==='core'||part==='leg' ? .065 : .34;
  const p=g.attributes.position,indices=g.index.array,acc=new Float32Array(p.count*3),count=new Uint8Array(p.count);
  function pass(attr,amount,unit=false){
    acc.fill(0);count.fill(0);
    const v=attr.array;
    for(let j=0;j<indices.length;j++){
      const a=indices[j],b=indices[j+(j%3===2?-2:1)];
      count[a]++;count[b]++;
      for(let k=0;k<3;k++){acc[3*a+k]+=v[3*b+k];acc[3*b+k]+=v[3*a+k];}
    }
    for(let i=0;i<p.count;i++){
      const seam=p.getX(i)===0;
      for(let k=0;k<3;k++)v[i*3+k]+=amount*(acc[3*i+k]/count[i]-v[3*i+k]);
      if(seam)v[i*3]=0;
      if(unit){
        const r=Math.hypot(v[3*i],v[3*i+1],v[3*i+2])||1;
        for(let k=0;k<3;k++)v[3*i+k]/=r;
      }
    }
  }
  for(const a of [.56,.56,-.33,.57])pass(p,a);
  g.computeVertexNormals();
  for(let k=0;k<3;k++)pass(g.attributes.normal,.68,true);
  const c=new T.Float32BufferAttribute(new Float32Array(p.count*3),3);
  const bell=x=>Math.exp(-x*x);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const shadow=.34*bell((y-1528)/34)*bell(x/61)*bell((z-60)/43)
      +(joined ? .36 : 0)*bell((y-1270)/67)*bell((x-162)/26)*bell(z/59)
      +innerShade*bell((y-815)/60)*bell(x/40)*bell(z/76)
      +.45*bell(y/20)+.11*bell((x-78)/13)*bell((y-1637)/37);
    const ao=1-shadow;
    c.setXYZ(i,ao,ao,ao);
  }
  g.setAttribute('color',c);
}
