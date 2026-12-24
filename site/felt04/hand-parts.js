import {digits,limbField} from './hand-form.js';

// Right-handed coordinates in mm. Model the positive-X hand and let the
// body builder mirror it. Pivots follow the same rest transform as createRig.
const sin=Math.sin(.63),cos=Math.cos(.63);
const chains=digits('ease').map(chain=>chain.slice(1).map(([u,v,w,r])=>{
  const y=880-u/.995,t=(1134-y)/254;
  return [220+27*t-18*(t-1)**2-v*sin-w*cos,y,-19+38*t-15*(t-1)**2+v*cos-w*sin,r];
}));
function segment(part){
  if(!/^digit[0-4][0-2]$/.test(part))throw new Error('Invalid hand part: '+part);
  const chain=chains[+part[5]],k=+part[6];
  return [chain[k],chain[k+1]];
}

export function handBounds(part){
  if(part==='wrist')return [205,287,767,901,-15,72];
  const [a,b]=segment(part);
  return [0,1,2].flatMap(i=>[
    Math.floor(Math.min(a[i]-a[3],b[i]-b[3]))-3,
    Math.ceil(Math.max(a[i]+a[3],b[i]+b[3]))+3
  ]);
}

const mix=(a,b,t)=>a+(b-a)*t;
function palm(){
  const {f,nx,ny,nz,plane,x0,y0,z0,step}=limbField('lower','ease',{palmOnly:true});
  return y=>{
    const t=(1134-y)/254, cx=220+27*t-18*(t-1)**2, cz=-19+38*t-15*(t-1)**2;
    const u=(228+(880-y)*.995-x0)/step, i=Math.floor(u),tx=u-i;
    if(i<0||i>=nx-1)return ()=>96;
    const row=p=>mix(f[p],f[p+1],tx);
    return (x,z)=>{
      const v=((z-cz)*cos-(x-cx)*sin-y0)/step;
      const w=(-(x-cx)*cos-(z-cz)*sin-z0)/step;
      if(v<0||v>=ny-1||w<0||w>=nz-1)return 96;
      const j=v|0,k=w|0,p=i+j*nx+k*plane;
      return mix(mix(row(p),row(p+nx),v-j),mix(row(p+plane),row(p+plane+nx),v-j),w-k);
    };
  };
}

export function handPart(part){
  if(part==='wrist')return palm();
  const [a,b]=segment(part), dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
  const len2=dx*dx+dy*dy+dz*dz;
  // Concentric ends overlap under flexion. A tenth of a millimetre of
  // clearance keeps the two rounded caps from sharing a visible surface.
  const start=a[3]-.1;
  return y=>{
    const v=y-a[1];
    return (x,z)=>{
      const u=x-a[0],w=z-a[2];
      const t=Math.max(0,Math.min(1,(u*dx+v*dy+w*dz)/len2));
      const h=t*t*(3-2*t);
      const radius=mix(start,b[3],h)-.36*16*h*h*(1-h)*(1-h);
      return Math.sqrt((u-dx*t)**2+(v-dy*t)**2+(w-dz*t)**2)-radius;
    };
  };
}
