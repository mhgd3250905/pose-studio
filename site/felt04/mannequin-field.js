import {limbField} from './hand-form.js';
import {footField} from './foot-field.js';
import {headField} from './head-field.js';

// Measurements in mm above the floor. Each cross section contains the lateral
// centre, half width, front/back radius and sagittal centre. +Z is forward.
const trunk=[
  [914,0,145,96,-9],[941,0,147,97,-8],[980,0,146,95,-6],
  [1020,0,142,91,0],[1060,0,136,87,5],[1106,0,130,83,8],[1140,0,131,84,8],
  [1172,0,135,88,6],[1220,0,145,96,1],[1274,0,160,108,-3],
  [1315,0,168,111,-4],[1355,0,172,110,-5],[1390,0,173,100,-7],
  [1420,0,172,86,-9],[1442,0,160,72,-9],[1458,0,128,63,-9],
  [1475,0,91,56,-9],[1492,0,68,52,-8],[1512,0,57,50,-6],[1546,0,50,47,-1],
  [1571,0,49,48,1],[1602,0,53,49,1],[1621,0,53,49,1]
];
const leg=[
  [90,131,29,36,0],[116,130,31,36,0],[153,129,31,37,0],
  [195,127,34,41,-2],[242,123,41,49,-5],[291,119,49,58,-9],
  [337,114,54,62,-10],[374,111,54,59,-7],[410,108,50,52,-1],
  [451,106,47,49,7],[482,105,49,52,12],[506,104,49,53,13],
  [531,103,48,54,12],[562,101,54,61,11],[600,100,61,67,10],
  [653,98,68,75,8],[712,95,74,82,6],[773,91,79,89,0],
  [820,87,81,93,-5],[863,84,81,97,-8],[899,81,80,95,-10]
];
// Each thigh closes around its own hip pivot. Keep a gap at the
// symmetry plane so the legs can be meshed and rotated independently.
const freeLeg=[
  ...leg.filter(row=>row[0]<773),
  [773,90,79,88,0],[820,86,82,92,-4],[870,85,81,94,-7],
  [909,85,78,92,-8]
];
const arm=[
  [1110,221,34,35,-18],[1134,220,35,36,-19],[1160,216,35,38,-18],
  [1202,211,40,46,-13],[1248,207,44,52,-10],[1280,201,43,51,-9],
  [1310,200,42,49,-9],[1344,191,48,57,-8],[1376,180,55,63,-8],
  [1392,178,55,64,-7]
];
const bell=x=>Math.exp(-x*x);
const mix=(a,b,t)=>a+(b-a)*t;
function ease(a,b,x){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
}
function join(a,b,k){
  const t=Math.max(0,k-Math.abs(a-b));
  return Math.min(a,b)-t*t/(4*k);
}
function profile(rows,y){
  let i=0;
  while(i<rows.length-2&&rows[i+1][0]<y)i++;
  const a=rows[Math.max(0,i-1)],b=rows[i],c=rows[i+1],d=rows[Math.min(i+2,rows.length-1)];
  const span=c[0]-b[0],t=Math.min(1,Math.max(0,(y-b[0])/span));
  return [1,2,3,4].map(k=>mix(b[k],c[k],t*t*(3-2*t))+span*t*(1-t)*
    ((1-t)*(c[k]-a[k])/(c[0]-a[0])-t*(d[k]-b[k])/(d[0]-b[0])));
}
function limb(rows,y,top){
  const [cx,w,d,cz]=profile(rows,y);
  const cap=Math.max(0,y-rows.at(-1)[0])/top;
  return (x,z)=>{
    const u=(x-cx)/w,v=(z-cz)/d;
    return w*(Math.sqrt(u*u+v*v+cap*cap)-1);
  };
}
function torso(y,freeHips){
  const [,w,d,cz]=profile(trunk,y);
  const cap=Math.min(0,y-914)/(freeHips?111:77)+Math.max(0,y-1621)/24;
  const square=.37*ease(905,1020,y)*(1-ease(1390,1465,y));
  const chest=bell((y-1335)/56),rib=bell((y-1277)/21),pelvis=bell((y-905)/72);
  const blade=bell((y-1350)/87),abdomen=bell((y-1130)/108);
  const spine=ease(990,1100,y)*(1-ease(1390,1490,y));
  return (x,z)=>{
    const u=x/w, front=z>cz;
    let v=(z-cz)/d;
    if(u<1.18&&Math.abs(v)<1.55){
      // Broad, shallow relief only. No costume, face paint or anatomical markings.
      let relief;
      if(front){
        relief=chest*(12*bell((x-76)/58)-3.8*bell(x/16))-rib*3.5*bell((x-86)/57)
          +abdomen*(5.5*bell((x-39)/42)-2.1*bell(x/12));
        if(y>1360&&y<1460){
          const clavicle=1412+.19*x-4*Math.sin(x*.041);
          relief+=(6.6*bell((y-clavicle)/11)*bell((x-78)/76)-4*bell(x/20)*bell((y-1420)/17))*ease(1360,1380,y)*(1-ease(1443,1460,y));
        }
        relief+=3.4*bell((x-18-.19*(y-1450))/10)*bell((y-1500)/55)*ease(1415,1475,y)*(1-ease(1530,1580,y));
      }else{
        relief=blade*10.6*bell((x-94-.13*(y-1350))/51)-spine*7.5*bell(x/18)
          +pelvis*(12*bell((x-66)/52)-6*bell(x/23));
      }
      v=(z-cz)/(d+relief*ease(0,.75,Math.abs(v)));
    }
    const uv=u*u+v*v;
    return (Math.sqrt(uv-square*u*u*v*v/(.5+.5*uv)+cap*cap)-1)*d;
  };
}
function forearm(){
  const {f,nx,ny,nz,plane,x0,y0,z0,step}=limbField('lower','ease');
  function value(a,b,c){
    const i=(a-x0)/step,j=(b-y0)/step,k=(c-z0)/step;
    if(i<0||i>=nx-1||j<0||j>=ny-1||k<0||k>=nz-1)return 96;
    const x=i|0,y=j|0,z=k|0,p=x+nx*y+plane*z;
    const t=i-x,u=j-y,v=k-z;
    const row=l=>mix(f[l],f[l+1],t);
    return mix(mix(row(p),row(p+nx),u),mix(row(p+plane),row(p+plane+nx),u),v);
  }
  // The thumb points forward and inward. Let the fingers hang more vertically
  // than the elbow-to-wrist line, with no seam across the wrist.
  return y=>{
    const t=(1134-y)/254;
    const along=mix(228*t,228+(880-y)*.995,ease(.91,1.09,t));
    const cx=220+27*t-18*Math.max(0,t-1)**2;
    const cz=-19+38*t-15*Math.max(0,t-1)**2;
    const a=.32+.31*ease(.04,1,t),s=Math.sin(a),c=Math.cos(a);
    return (x,z)=>value(along,c*(z-cz)-s*(x-cx),-c*(x-cx)-s*(z-cz));
  };
}
// Preserve the approved transverse profiles on both sides of a hinge.
// The cap uses the same section as its rim and closes around the pivot.
function capped(field,y,pivot,length,radius){
  const end=(y-pivot)/length;
  return (x,z)=>{
    const d=Math.max(0,1+field(x,z)/radius);
    return (Math.sqrt(d*d+end*end)-1)*radius;
  };
}

export function segmentSlices(part){
  if(part==='trunk'){
    const core=makeSlices('core');
    return y=>{
      const field=core(y);
      if(y>=994)return field;
      // Recess the anterior socket over each femur. The narrow centre and
      // rear stay with the pelvis while the thigh owns the front plane.
      const reach=1-ease(865,994,y);
      return (x,z)=>{
        const rim=.56+.44*ease(4,62,x);
        const front=ease(-9,63,z);
        const outer=ease(96,148,x)*ease(-81,-4,z)*(1-ease(0,68,z));
        return field(x,z)+reach*(rim*front*32+outer*10);
      };
    };
  }
  if(part==='upper'){
    const armField=makeSlices('arm');
    return y=>y>=1134?armField(y):capped(armField(1134),y,1134,36,35);
  }
  if(part==='elbow')return forearm();
  const legField=makeSlices('leg');
  if(part==='thigh'){
    return y=>{
      if(y<494)return capped(legField(494),y,494,51,51);
      const field=legField(y);
      if(y<737)return field;
      const amount=ease(737,883,y);
      return (x,z)=>{
        const front=ease(0,65,z)*amount;
        const d=field(x,z-front*4);
        const cap=85*(Math.sqrt(((x-85)/78)**2+((y-910)/93)**2+((z+8)/95)**2)-1);
        return mix(d,join(d,cap,6),amount*ease(-32,20,z));
      };
    };
  }
  if(part==='knee'){
    return y=>{
      // Only the thigh carries the patella. A second copy on the shin
      // would rotate below it and form two bumps when the knee bends.
      if(y>437){
        const socket=limb([[437,108,50,52,4],[465,105,49,50,8],[494,104,48,48,10]],y,48);
        if(y>=494)return socket;
        const calf=legField(y),fade=ease(437,494,y);
        return (x,z)=>mix(calf(x,z),socket(x,z),fade);
      }
      return legField(y);
    };
  }
  throw Error('Unknown segment '+part);
}

export function makeSlices(part='whole'){
  const armOnly=part==='arm',legOnly=part==='leg',freeHips=part==='core';
  const trunkOnly=part==='torso'||freeHips;
  const hand=trunkOnly||legOnly?null:forearm(),sn=Math.sin(Math.PI/20),cs=Math.cos(Math.PI/20);
  return y=>{
    const core=torso(y,freeHips),thigh=legOnly?limb(freeLeg,y,83):limb(leg,y,116);
    const upper=limb(arm,y,armOnly?59:53),lower=hand?.(y);
    const atHip=ease(770,905,y),atShoulder=ease(1294,1440,y);
    const legFade=ease(120,211,y)*(1-ease(752,890,y));
    const calf=bell((y-351)/78),patella=bell((y-492)/28);
    const quad=bell((y-672)/125),shin=bell((y-341)/129),inner=bell((y-558)/44);
    const triceps=bell((y-1260)/78),deltoid=bell((y-1375)/56);
    // Ease the occiput into the nape in mm. Keep the existing jaw and ear profile.
    const occiput=(11*bell((y-1578)/22)-2*bell((y-1639)/24))*ease(1690,1650,y);
    const nape=32*ease(1520,1555,y)*ease(1632,1580,y);
    return (x,z)=>{
      let dist=200;
      if(!armOnly&&!freeHips&&y<1110&&x<225){
        if(y<=90)dist=footField((x-131)*cs-z*sn,y,z*cs+(x-131)*sn);
        else{
          let dz=z,dx=x;
          if(legFade>0){
            const offset=x-(139-.06*y);
            const rear=calf*(6.7*bell((offset+21)/23)+2.6*bell((offset-18)/18));
            const front=patella*8*bell(offset/25)+quad*6.7*bell((offset-6)/35)
              +inner*6*bell((offset+25)/22)+shin*3.2*bell((offset+7)/13);
            dz+=legFade*mix(rear,-front,ease(-28,29,z));
            dx+=legFade*(inner*3.6*bell((offset+38)/24)-quad*3.6*bell((offset-41)/24));
          }
          dist=thigh(dx,dz);
          if(y<115)dist=mix(footField((x-131)*cs-z*sn,y,z*cs+(x-131)*sn),dist,ease(90,115,y));
        }
      }
      if(legOnly)return dist;
      if(!armOnly&&y>800&&y<1650&&x<297){
        const mid=core(x,z);
        dist=join(mid,dist,12+40*atHip);
        if(freeHips&&y<1050){
          const hip=85*(Math.sqrt(((x-73)/89)**2+((y-904)/98)**2+((z+11)/103)**2)-1);
          dist=join(mid,hip,21);
        }
        // Round the clavicle end inside the deltoid. This volume follows
        // the collar, never the rotation of the humerus.
        if(trunkOnly&&y>1290&&y<1500&&x>48){
          const socket=53*(Math.sqrt(((x-148)/54)**2+((y-1396)/57)**2+((z+8)/67)**2)-1);
          dist=join(dist,socket,26);
        }
      }
      if(!trunkOnly&&y>660&&y<1501&&x>75){
        let side=200;
        if(y>1110){
          const flex=triceps*bell((x-204)/24);
          const cap=deltoid*bell((x-211)/26);
          side=upper(x-cap*2,z+mix(3.2,-4.8,ease(-28,19,z))*flex-cap*2);
        }
        if(y<1160&&x>124){
          const fore=lower(x,z);
          side=y<1111?fore:mix(fore,side,ease(1111,1151,y));
        }
        dist=armOnly?side:join(dist,side,7+37*atShoulder);
      }
      if(!armOnly&&y>=1510&&x<132){
        const rear=ease(-18,-54,z)*ease(69,26,Math.abs(x));
        dist=join(dist,headField(x/1.055,y+23,z-5+rear*occiput),20+rear*nape);
      }
      return dist;
    };
  };
}
