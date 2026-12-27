// Cut the existing closed shells in rest space. No second skin underneath,
// no time-dependent simulation, and no edits to rig lengths or joint angles.
import { MathUtils, Vector3 } from './vendor/three.module.min.js';
const ramp = (a,b,y) => MathUtils.smoothstep(y,a,b);
const bell = x => Math.exp(-x*x);
const tops = new Set(['mock-neck','cropped-jacket','wrap-top']);
const bottoms = new Set(['cigarette','tailored','bootcut']);

// The two shells meeting at a joint share the same cutting line. Fitting a
// section to that line avoids copying the calf and knee bulges into the cloth.
function section(v, cx, cz, width, depth, amount, crease = 0) {
  if (!amount) return;
  const side = Math.sign(v.x);
  const x = Math.abs(v.x)-cx, z = v.z-cz;
  const theta = Math.atan2(z/depth,x/width);
  const targetX = width*Math.cos(theta);
  const dart = crease*bell(targetX/10)*Math.sign(z);
  v.x += side*(targetX-x)*amount;
  v.z += (depth*Math.sin(theta)+dart-z)*amount;
}

function cut(v, part, bone, top, bottom) {
  const {x,y,z}=v, ax=Math.abs(x);
  const tank=top==='mock-neck', jacket=top==='cropped-jacket';
  if (part==='leg') {
    if (!bottom || y<78 || y>932) return;
    const thigh=bone.endsWith('Thigh');
    const slim=bottom==='cigarette', straight=bottom==='tailored';
    const cuff=slim ? 127 : straight ? 99 : 84;
    const hem=slim ? 43 : straight ? 62 : 76;
    const knee=slim ? 54 : straight ? 64 : 55;
    const seat=ramp(465,832,y), fall=1-ramp(cuff,510,y);
    const width=knee+(81-knee)*seat+(hem-knee)*fall;
    const depth=62+30*seat+((slim?47:straight?64:74)-62)*fall;
    // Leave the returning end caps intact under the overlapping shell.
    const blend=thigh ? ramp(450,485,y)*(1-ramp(800,932,y))
                      : ramp(cuff-6,cuff+6,y)*(1-ramp(503,550,y));
    const cx=104+(494-y)*(thigh ? .049 : .061);
    const cz=10-17*seat-10*fall;
    section(v,cx,cz,width,depth,blend,(straight?4:2.3)*(1-ramp(734,860,y)));
    return;
  }
  if (part==='arm') {
    if (!top || tank || y<883 || y>1405) return;
    const upper=bone.endsWith('UpperArm');
    const cx=220+(1134-y)*(upper?40/262:27/254);
    const cz=-19+(1134-y)*(upper?-11/262:38/254);
    const sleeve=ramp(889,901,y)*(1-ramp(1262,1390,y));
    const blend=upper ? ramp(1104,1132,y) : 1-ramp(1136,1169,y);
    const width=26+12*ramp(880,1134,y)+10*ramp(1134,1320,y)+(jacket?7:0);
    const depth=width+2+4*ramp(1120,1260,y);
    section(v,cx,cz,width,depth,blend*sleeve*(jacket?1:.75));
    return;
  }
  if (part!=='core') return;
  if (bottom && y<1054) {
    const waist=ramp(812,941,y)*(1-ramp(1018,1054,y));
    const belt=ramp(984,992,y)*(1-ramp(1020,1028,y));
    // Bridge the outer hip into the waistband without a step at the
    // junction of the pelvis and thigh shells.
    const hip=.023*bell((y-929)/45);
    v.x*=1+.021*waist+.019*belt-hip;
    v.z*=1+.039*waist+.028*belt;
  }
  if (!top || y<988 || y>1521) return;
  const front=ramp(-16,59,z);
  const band=ramp(1000,1050,y)*(1-ramp(1380,1456,y));
  if (jacket) {
    const crop=ramp(1022,1038,y)*(1-ramp(1370,1450,y));
    const shape=12+8*bell((y-1122)/135);
    const dart=bell((ax-91-.15*(y-1155))/10);
    const collar=ramp(1445,1480,y)*(1-ramp(1498,1513,y));
    v.x*=1+shape*crop/154+.23*collar;
    v.z*=1+shape*crop/113+.25*collar;
    if (z>27) v.z+=(3.6*bell(x/11)-2*dart)*ramp(1026,1044,y)*(1-ramp(1455,1500,y));
  } else if (tank) {
    const collar=ramp(1458,1485,y)*(1-ramp(1511,1521,y));
    v.x*=1+.023*band+.11*collar;
    v.z*=1+.036*band+.12*collar;
  } else {
    // A diagonal double layer at the wrap edge, fitted through the waist.
    const fold=bell((y-1331+1.48*x)/27);
    v.x*=1+.033*band;
    v.z*=1+.057*band;
    v.z+=front*(5*fold+2*bell((y-1118+.46*x)/25))*band;
  }
}

function refitPile(g, pile, roots) {
  const indices=g.index.array;
  const normal=new Vector3();
  for (const [source,target] of [['position','anchor'],['normal','axis']]) {
    const src=g.attributes[source].array, attr=pile.attributes[target], dst=attr.array;
    for (let k=0;k<roots.length;k+=3) {
      const i=roots[k]*3, u=roots[k+1], v=roots[k+2];
      const a=3*indices[i], b=3*indices[i+1], c=3*indices[i+2];
      for (let j=0;j<3;j++) dst[k+j]=src[a+j]*(1-u)+src[b+j]*(u-v)+src[c+j]*v;
      if (target==='axis') normal.fromArray(dst,k).normalize().toArray(dst,k);
    }
    attr.needsUpdate=true;
  }
}

export function createTailor04(meshes) {
  const pieces=meshes.filter(m=>m.geometry.userData.part!=='finger').map(m=>{
    const g=m.geometry, pile=m.children[0].geometry;
    const roots=pile.attributes.roots04.array;
    pile.deleteAttribute('roots04');
    return {g,pile,roots};
  });
  let prevTop=null,prevBottom=null;
  return (topId,bottomId)=>{
    const top=tops.has(topId)?topId:null, bottom=bottoms.has(bottomId)?bottomId:null;
    if (top===prevTop && bottom===prevBottom) return;
    const v=new Vector3();
    for (const piece of pieces) {
      const {g,pile,roots}=piece, {part,bone}=g.userData;
      if ((part==='arm' && top===prevTop) || (part==='leg' && bottom===prevBottom)) continue;
      const {position,normal}=g.attributes;
      piece.rest ??= position.clone();
      piece.norm ??= normal.clone();
      const changed=[];
      position.copyArray(piece.rest.array);
      for (let i=0;i<position.count;i++) {
        v.fromBufferAttribute(piece.rest,i);
        cut(v,part,bone,top,bottom);
        if (v.x!==piece.rest.getX(i) || v.z!==piece.rest.getZ(i)) {
          position.setXYZ(i,v.x,v.y,v.z);
          changed.push(i);
        }
      }
      if (changed.length) {
        g.computeVertexNormals();
        const shaped=normal.clone();
        normal.copyArray(piece.norm.array);
        for (const i of changed) normal.setXYZ(i,shaped.getX(i),shaped.getY(i),shaped.getZ(i));
      } else normal.copyArray(piece.norm.array);
      position.needsUpdate=normal.needsUpdate=true;
      g.computeBoundingSphere();
      refitPile(g,pile,roots);
    }
    prevTop=top; prevBottom=bottom;
  };
}
