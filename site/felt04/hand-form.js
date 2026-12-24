import * as T from '../vendor/three.module.min.js';

// In millimetres. The wrist is 228 mm along the forearm, palm facing +Z.
// Rows are distance along the arm, half-width, half-depth and two centre offsets.
const upper = [
  [-252,51,47,3,2],[-235,51,47,3,2],[-201,46,43,1,1],[-174,43,41,-1,1],
  [-132,45,42,1,1],[-97,44,41,3,2],[-67,40,38,2,1],[-30,35,35,-1,0],
  [-12,34,34,-2,0],[0,35,34,-1,0],
];
const lower = [
  [0,35,34,-1,0],[24,36,35,-1,0],[53,39,37,1,2],[82,38,35,2,3],
  [117,34,31,2,3],[162,28,25,1,2],[198,26,20,0,1],[215,26.4,18,-.35,0],[224,25.8,17,0,0],
  [231,26,16.9,0,0],[253,32,17,-1,0],[275,37,15,-2,-1],
  [296,41,14,0,-1],[307,41,13,1,-1],[314,38,12,4,-1],
];
const clamp = t=>Math.min(1,Math.max(0,t));
function section(rows,x){
  let i=0;
  while(i<rows.length-2 && rows[i+1][0]<x)i++;
  const a=rows[Math.max(i-1,0)],b=rows[i],c=rows[i+1],d=rows[Math.min(rows.length-1,i+2)];
  const span=c[0]-b[0], t=clamp((x-b[0])/span);
  return [1,2,3,4].map(j=>b[j]+(c[j]-b[j])*t*t*(3-2*t)+span*t*(1-t)*
    ((1-t)*(c[j]-a[j])/(c[0]-a[0])-t*(d[j]-b[j])/(d[0]-b[0])));
}
function join(a,b,k){
  const h=Math.max(0,k-Math.abs(a-b));
  return Math.min(a,b)-h*h/(4*k);
}
export function digits(pose){
  // MCP positions, three phalanx lengths, proximal and fingertip radii.
  const bases=[
    [94,30,0, [36,23,16],10.25,8.15],
    [98,10,-1,[39,26,18],10.45,8.4],
    [94,-10,0,[36,24,17],9.9,7.85],
    [84,-28,3,[29,18,14],8.8,6.9],
  ];
  const open=pose==='spread', curved=pose==='curl';
  const spread=open?[15,4,-8,-24]:curved?[8,1,-5,-12]:[10,2,-6,-17];
  const chains=bases.map(([x,y,z,lens,r,tip],i)=>{
    const chain=[[x-19,y*.86,z-1,r+1.45],[x,y,z,r]];
    const tilt=open?[0,4,8]:curved?[30+i*6,95+i*5,143+i*5]:[1+i*4,15+i*6,28+i*7];
    for(let j=0;j<3;j++){
      const a=tilt[j]*Math.PI/180,b=(spread[i]*(1-.17*j))*Math.PI/180;
      x+=lens[j]*Math.cos(a)*Math.cos(b);
      y+=lens[j]*Math.cos(a)*Math.sin(b);
      z+=lens[j]*Math.sin(a);
      chain.push([x,y,z,[r*.94,tip*1.02,tip][j]]);
    }
    return chain;
  });
  chains.push(curved?[[19,14,6,16],[37,32,13,16],[58,44,24,13],[72,47,40,11],[86,40,55,9.8]]:
    open?[[19,14,6,16],[39,33,9,16],[51,53,12,13],[66,72,14,11],[83,87,16,9.8]]:
      [[19,14,6,16],[37,31,10,16],[53,48,15,13],[73,64,22,11],[94,72,28,9.8]]);
  return chains;
}

export function limbField(part,pose,{palmOnly=false}={}){
  const arm=part==='upper', rows=arm?upper:lower;
  const step=arm?2.1:1.35, x0=arm?-320:palmOnly?202:-44, y0=-74,z0=-52;
  const nx=Math.ceil(((arm?45:palmOnly?352:435)-x0)/step),ny=Math.ceil(((arm?58:palmOnly?72:110)-y0)/step);
  const plane=nx*ny, nz=Math.ceil(((arm?55:palmOnly?50:117)-z0)/step);
  const f=new Float32Array(plane*nz);
  // Cross sections transition from oval to a flatter, arched palm.
  for(let i=0;i<nx;i++){
    const x=x0+step*i, [w,d,cy,cz]=section(rows,x);
    const cap=Math.min(0,x-(palmOnly?228:rows[0][0]))+Math.max(0,x-rows.at(-1)[0]);
    const end=arm&&x<0?51:x<0||arm?35:17;
    const flat=clamp((x-195)/83);
    for(let j=0;j<ny;j++){
      const u=(y0+j*step-cy)/w, uy=u*u;
      const arch=flat*(4*uy-1);
      for(let k=0;k<nz;k++){
        const v=(z0+k*step-cz-arch)/d;
        const q=uy+v*v-flat*.65*Math.min(1,uy)*Math.min(1,v*v);
        f[i+nx*j+plane*k]=(Math.sqrt(q+cap*cap/(end*end))-1)*d;
      }
    }
  }
  const chains=arm?[]:digits(pose);
  // Stamp tapered segments only into their local grid bounds. The two pads
  // at the heel are flattened in depth and roll into the base of the thumb.
  function segment(a,b,smooth,depth=1,pinch=0){
    const [x,y,z,r]=a, dx=b[0]-x,dy=b[1]-y,dz=(b[2]-z)/depth;
    const len2=dx*dx+dy*dy+dz*dz,margin=Math.max(r,b[3])+smooth+8;
    const box=[x0-228,y0,z0].map((o,ax)=>[
      Math.max(0,Math.floor((Math.min(a[ax],b[ax])-margin-o)/step)),
      Math.min([nx,ny,nz][ax],Math.ceil((Math.max(a[ax],b[ax])+margin-o)/step))]);
    for(let k=box[2][0];k<box[2][1];k++)for(let j=box[1][0];j<box[1][1];j++){
      const v=y0+j*step-y,w=(z0+k*step-z)/depth;
      for(let i=box[0][0];i<box[0][1];i++){
        const u=x0+i*step-228-x,t=clamp((u*dx+v*dy+w*dz)/len2);
        const radius=r+(b[3]-r)*t-pinch*4*t*(1-t);
        const dist=Math.sqrt((u-dx*t)**2+(v-dy*t)**2+(w-dz*t)**2)-radius;
        const index=i+nx*j+plane*k;
        f[index]=join(f[index],dist,smooth);
      }
    }
  }
  if(!arm){
    segment([22,8,9,15],[48,18,10,20],9,.62);
    segment([21,-14,7,13],[62,-24,8,13],9,.66);
    segment([79,-25,6,11],[89,26,6,11],7,.64);
    // The first web runs obliquely from the thumb into the index metacarpal.
    // On the separate palm, terminate the web at the mobile thumb base.
    const thumb=chains[4][palmOnly?1:2];
    segment([thumb[0],thumb[1]-5,thumb[2]-3,9],[80,31,1,8],8,.83);
    // Low dorsal knuckle contours, on a shallow arch across the palm.
    for(const [base,mcp] of chains.slice(0,4)){
      const [x,y,z]=mcp;
      segment([base[0]-8,y*.63,-11,7],[x-4,y,-8+.003*y*y,9],6,.71);
    }
    chains.forEach((c,i)=>{
      for(let j=1;j<(palmOnly?2:c.length);j++)segment(c[j-1],c[j],i===4?[0,10,7,4,2.5][j]:[0,7,4,1.55,1.25][j],1,j>1?.36:0);
    });
  }
  return {f,chains,nx,ny,nz,plane,x0,y0,z0,step};
}

export function form(part,pose){
  const {f,chains,nx,ny,nz,plane,x0,y0,z0,step}=limbField(part,pose);
  // One vertex per crossed cell, located at the mean of edge crossings.
  // Neighbouring cells form a quad around each sign-changing grid edge.
  const ids=new Int32Array(f.length), axes=[1,nx,plane], offsets=[0,1,nx,nx+1,plane,plane+1,plane+nx,plane+nx+1];
  const points=[],triangles=[],tones=[],normals=[];
  function sample(i,j,k){
    if(i<0||j<0||k<0||i>=nx-1||j>=ny-1||k>=nz-1)return 100;
    const a=i|0,b=j|0,c=k|0,p=a+b*nx+c*plane;
    const x=i-a,y=j-b,z=k-c;
    const row=h=>f[h]*(1-x)+f[h+1]*x;
    return (row(p)*(1-y)+row(p+nx)*y)*(1-z)+(row(p+plane)*(1-y)+row(p+plane+nx)*y)*z;
  }
  for(let k=0;k<nz-1;k++)for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){
    const p=i+nx*j+plane*k,inside=f[p]<0;
    let cross=false;
    for(let s=1;s<8;s++)if((f[p+offsets[s]]<0)!==inside){cross=true;break;}
    if(!cross)continue;
    let sx=0,sy=0,sz=0,count=0;
    for(let s=0;s<7;s++)for(let a=0;a<3;a++){
      if(s&(1<<a))continue;
      const d=f[p+offsets[s]],e=f[p+offsets[s]+axes[a]];
      if((d<0)===(e<0))continue;
      const t=d/(d-e);
      sx+=(s&1)+(a===0?t:0);
      sy+=((s>>1)&1)+(a===1?t:0);
      sz+=(s>>2)+(a===2?t:0);
      count++;
    }
    const u=i+sx/count,v=j+sy/count,w=k+sz/count;
    const x=x0+u*step,y=y0+v*step,z=z0+w*step;
    const n=new T.Vector3(sample(u+1,v,w)-sample(u-1,v,w),sample(u,v+1,w)-sample(u,v-1,w),
      sample(u,v,w+1)-sample(u,v,w-1)).normalize();
    let ao=0,blush=0;
    if(x>245){
      for(const h of [4,9,17]){
        const dist=sample(u+n.x*h,v+n.y*h,w+n.z*h);
        ao+=clamp(1-dist/(h*step)-.18)*.245*clamp((x-245)/32);
      }
      for(const c of chains){
        const [tx,ty,tz]=c.at(-1);
        blush=Math.max(blush,Math.exp(-((x-228-tx)**2+(y-ty)**2+(z-tz)**2)/430));
      }
    }
    const id=ids[p]=points.length/3;
    points.push(x,y,z);normals.push(n.x,n.y,n.z);
    tones.push(1-ao,blush,0);
    for(let a=0;a<3;a++){
      if(inside===(f[p+axes[a]]<0))continue;
      const b=axes[(a+1)%3],c=axes[(a+2)%3];
      const m=ids[p-b],q=ids[p-b-c],r=ids[p-c];
      if(inside)triangles.push(id,m,q,id,q,r);
      else triangles.push(id,r,q,id,q,m);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('color',new T.Float32BufferAttribute(tones,3));
  g.setIndex(triangles);
  return g;
}
