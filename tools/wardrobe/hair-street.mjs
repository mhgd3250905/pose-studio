import { scalpSampler } from './hair-scalp.mjs';
import { buildBuzz } from './hair-buzz.mjs';
const { cos, sin, PI, abs, atan2 } = Math;
const tau=2*PI;
const sat = x => Math.max(0, Math.min(1, x));

// New street cuts use a single continuous surface. Each meridian follows
// the comb from the measured skin surface to the crown. The narrow buried
// rim shares its silhouette with the skin, never a raised vertical strip.
export function sculpt(ctx, { name, materialIndex, shape, radialBlend, line, sides=192, rows=60 }) {
  const { CRANIUM_CENTER: center, buildPartCollector, finalizePart, piecewiseLinear, ease } = ctx;
  const scalp = scalpSampler(ctx), col = buildPartCollector();
  const grain = col.groom = [];
  col.precise = true;
  function vertex(p, a, u, tone, edge) {
    const i=col.addVertex(p.x,p.y,p.z);
    // Angular phase is mirrored at the seam to avoid interpolation jumps.
    grain[i]=[Math.acos(cos(a))/PI,u,tone,edge].map(sat);
    return i;
  }
  const courses=[];
  for(let i=0;i<sides;i++) {
    const a=(i/sides-.5)*tau;
    const hairline=piecewiseLinear(abs(a)*180/PI,line)*.001;
    const y0=hairline + .0009*sin(13*a+.6)+.0006*sin(25*a-1)+.0005*sin(47*a+.2);
    const root=scalp(a,y0);
    const el0=atan2(y0-center.y,Math.hypot(root.x,root.z-center.z));
    const meridian=[vertex(scalp(a,y0,-.0014),a,0,0,0)];
    for(let r=0;r<rows;r++) {
      const t=r/rows;
      const {pos,phase=a,tone=.5,edge} = shape({a,t,el0,y0,scalp,root,center});
      meridian.push(vertex(pos,phase,t,tone,edge));
    }
    courses.push(meridian);
  }
  const crown=shape({a:0,t:1,el0:0,y0:0,center});
  const top=vertex(crown.pos,0,1,.5,1);
  const inside=vertex(center,0,0,0,0);
  for(let i=0;i<sides;i++){
    const left=courses[i],right=courses[(i+1)%sides];
    col.addTri(right[0],left[0],inside);
    for(let k=0;k<rows;k++) col.addQuad(left[k],right[k],right[k+1],left[k+1]);
    col.addTri(left[rows],right[rows],top);
  }
  return { name:'hair_'+name, materialIndex, ...finalizePart(col,{radialBlend}) };
}

// Read the old hair-v3r5 sweep as guides, dropping the old rim, lower
// layers and stray ends. The measurements are ring centres in head-local
// millimetres, adjusted for the new cropped sides. Each row gives the root,
// bend, tip, half-width and roll. Ends lean progressively farther back.
const crest = [
  // Temple to temple, with a small asymmetry in the forelock.
  [-46,135,64, -60,158,66, -74,183,40, 15,-12],
  [-36,137,79, -48,160,83, -56,183,70, 10, -8],
  [-23,134,87, -32,168,92, -27,201,70, 18,-13],
  [ -9,134,87,  -5,173,98,  11,211,72, 18, 13],
  [ 15,136,85,  27,168,95,  44,197,65, 17, 12],
  [ 37,136,78,  49,159,81,  58,183,62, 10, 17],
  [ 45,135,68,  62,157,65,  74,181,32, 14,  7],
  // Second row changes direction at the top of the forehead.
  [-34,160,55, -42,189,53, -49,209,25, 20,  4],
  [-13,166,65, -14,197,62,  -7,221,32, 20,-11],
  [ 14,164,67,  21,191,66,  31,216,36, 20, 11],
  [ 34,161,51,  42,185,54,  52,209,22, 18, -8],
  // The crown fans out and sweeps back.
  [-24,177, -2, -28,208,-20, -37,220,-68, 20, -7],
  [-15,179, 16, -17,215, -5, -19,235,-37, 20,-12],
  [  4,179, 24,   7,211,  8,  14,239,-34, 23,  6],
  [ 27,177,  9,  34,206, -9,  37,224,-43, 20, 16],
  [ 21,177,-15,  23,207,-37,  28,224,-75, 21, -8],
  [ -5,179,-20,  -6,210,-43,  -3,223,-86, 22, -4],
  [-52,162,-17, -61,187,-43, -70,195,-92, 19, -9],
  [-49,164, 14, -58,189, -1, -69,201,-42, 18, -6],
  [-38,167, 34, -47,196, 16, -54,217,-26, 18,-12],
  [ 38,165, 42,  46,190, 29,  55,209, -7, 19,  8],
  [ 53,160, 19,  66,186, -1,  75,206,-46, 20,  7],
  [ 54,161,-12,  64,181,-32,  72,193,-79, 21,  9],
  [-74,141,  0, -87,149,-28, -94,143,-74, 17, -6],
  [-66,143, 26, -81,160,  6, -88,163,-44, 16,-11],
  [ 64,142, 35,  78,158, 16,  90,169,-46, 16, 11],
  [ 74,137,  6,  88,148,-14,  93,153,-66, 16, -8],
  [ 72,137,-19,  84,142,-43,  88,135,-87, 14, 12],
  // Round the occiput into the undercut.
  [  6,187,-38,  10,178,-78,   4,157,-101, 18, 10],
  [-33,184,-27, -41,177,-66, -42,153,-96,  19, -8],
  [ 33,182,-37,  49,172,-65,  56,150,-88,  17, 12],
  [-14,183,-47, -14,170,-88,   6,137,-109, 23,-15],
  [ 20,183,-44,  31,173,-84,  42,147,-103, 21,  9],
  [-42,179,-36, -61,168,-69, -64,139,-94,  17,  7],
  [ 42,178,-35,  65,164,-63,  74,144,-81,  17, -8],
  [-44,164,-63, -39,151,-93, -22,116,-101, 19,-10],
  [-11,163,-77,   1,141,-99,  17,109,-104, 18,  6],
  [ 29,164,-69,  42,145,-90,  39,115,-99,  16, -4],
  [ 52,165,-45,  70,148,-69,  67,125,-81,  16,  9],
  [-56,154,-47, -71,140,-69, -62,118,-81,  16, -5],
  [ 72,160,-23,  87,145,-43,  85,127,-60,  13, -6],
  [-72,159,-25, -85,142,-48, -83,128,-65,  13,  8],
];

// Carry the sweep all the way down to the temple and nape. The root
// layer is fitted to the actual skull. The upper locks overlap it.
function edgeLocks(ctx, col, surface) {
  const point=(az,y,r)=>surface(az*PI/180,y*.001,r*.001);
  // Under the crown, stagger a second course of swept locks across
  // the join between the raised crest and the descending back layer.
  for(let i=0;i<14;i++) {
    const a=74+16*i;
    const direction=a<180 ? 1 : -1;
    const end=138+6*sin(i*2.3);
    const path=[ctx.skull.skullPoint((a-13*direction)*PI/180,1.13,.0075),
      point(a-8*direction,171,12),point(a,156,10),point(a+7*direction,end,8)];
    ctx.addLock(col,path,{width:.021,thick:.006,rootFraction:.73,
      twistDeg:10*direction,taperPower:1.42});
  }
  for(const [a,b] of [[-26,-43],[-13,-26],[-2,-12],[11,31],[26,54]]) {
    ctx.addLock(col,[point(a,134,-.4),point(a,150,5.6),point(b,165,8.4),point(b,178,12)],
      {width:.014,thick:.0054,rootFraction:.54,twistDeg:b/3,taperPower:1.6});
  }
  for(const sign of [-1,1]) {
    // azimuth and height at root, shoulder and tip, then half-width.
    for(const [a,y,b,h,c,k,w] of [
      [ 31,136, 46,152, 68,173,11],
      [ 41,137, 55,149, 83,165,13],
      [ 48,134, 67,145, 99,161,11],
      [ 60,132, 80,139,110,146,10],
      [ 73,130, 94,135,123,136,10],
      [ 86,125,107,129,134,123,10],
      [ 99,123,118,123,143,113,10],
      [113,128,130,116,148,101,11],
    ]) {
      const path=[point(sign*a,y,-.65),point(sign*b,h,7.4),point(sign*c,k+sign*1.6,13)];
      ctx.addLock(col,path,{width:w*.001,thick:.0054,rootFraction:.31,twistDeg:8*sign,taperPower:1.36});
    }
  }
  // Follow the curvature behind the ears, dropping the ends to slightly
  // different heights so the silhouette doesn't form a straight strip.
  for(const [az,drop,swing,w] of [
    [112,112,22,13],[126,108,19,14],[139,99,14,14],[151,103,9,14],
    [164,94,8,15],[175,101,7,14],[190,92,3,15],[200,102,-2,15],
    [213,95,-6,14],[226,109,-12,14],[240,108,-17,13],[251,115,-22,12],
  ]) {
    const dir=az<180?1:-1;
    const path=[point(az-swing,drop+53,3.5),point(az-.55*swing,drop+28,8.2),
      point(az-.15*swing,drop+10,7.3),point(az,drop,5.8)];
    ctx.addLock(col,path,{width:(w+2)*.001,thick:.0059,rootFraction:.62,twistDeg:-11*dir,taperPower:1.21});
  }
}

export function buildStreet(ctx) {
  const {T}=ctx;
  const tips=ctx.buildPartCollector();
  const surface=scalpSampler(ctx);
  for(const [x,y,z,bx,by,bz,tx,ty,tz,width,roll] of crest) {
    const pts=[[x,y,z],[bx,by,bz],[tx,ty,tz]].map(p=>new T.Vector3(...p).multiplyScalar(.001));
    // Place the first ring on the measured forehead, following the cut
    // line beneath it. The curved second ring merges into the tall tips.
    const front=y<143 && z>55;
    if(front) {
      const a=atan2(x,z-8), start=132.9+1.8*abs(sin(a*4.5))+.77*sin(a*13);
      pts[0]=surface(a,start*.001,-.001);
      pts.splice(1,0,surface(a+.16*(atan2(bx,bz-8)-a),(start+10)*.001,.0062));
    }
    ctx.addLock(tips,pts,{width:width*.001,thick:.0085,segs:14,rootFraction:front ? .43 : .44,
      taperPower:1.62,twistDeg:roll,crest:z < -23 ? 0 : .0013});
  }
  edgeLocks(ctx,tips,surface);
  const top={name:'hair_spiky',materialIndex:7,...ctx.finalizePart(tips,{radialBlend:.72})};
  return {spiky:[...buildBuzz(ctx,true).buzz,top]};
}
