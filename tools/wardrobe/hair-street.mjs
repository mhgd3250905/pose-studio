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
  // Enrich upper-back crown & whorl join so high-back views in light hair cover
  // the flat rear bases of forward-tilting crown spikes and seal the upper-left/center cap.
  for (const [pts, w, tw] of [
    [[[-34,196,  4],[-40,204,-24],[-46,188,-64],[-40,156,-92]], 22, -9],
    [[[-16,200,  2],[-20,210,-28],[-22,192,-70],[-16,156,-98]], 23, -6],
    [[[  0,202,  2],[  0,212,-30],[  2,194,-74],[  6,156,-102]], 23,  5],
    [[[ 18,200,  0],[ 24,208,-30],[ 28,190,-72],[ 30,154,-98]], 22, -7],
    [[[ 34,194, -4],[ 46,198,-32],[ 52,180,-68],[ 50,150,-92]], 21,  8],
    [[[-24,186,-16],[-32,196,-48],[-36,178,-84],[-30,148,-100]], 22, -8],
    [[[  6,188,-18],[ 10,198,-50],[ 14,178,-86],[ 18,148,-102]], 22,  7],
    [[[-50,178,-14],[-60,182,-46],[-62,162,-82],[-54,136,-94]], 20, -9],
    [[[ 50,178,-14],[ 62,180,-44],[ 66,160,-78],[ 60,136,-90]], 20,  8],
  ]) {
    ctx.addLock(col, pts.map(p => new ctx.T.Vector3(...p).multiplyScalar(.001)), {
      width: w * .001, thick: .0080, segs: 15, rootFraction: .74, taperPower: 1.42, twistDeg: tw,
    });
  }
  for(const [a,b] of [[-26,-43],[-13,-26],[-2,-12],[11,31],[26,54]]) {
    ctx.addLock(col,[point(a,131.5,-1.2),point(a,148,6.2),point(b,165,9.0),point(b,178,12.5)],
      {width:.022,thick:.0066,rootFraction:.74,twistDeg:b/3,taperPower:1.48});
  }
  // Low, broad under-bridge spikes sealing the Row 1 <-> Row 2 front-crown triangular valleys
  // and Row 2 <-> Row 3 center strip (12-18mm lower than outer crest tips -> outer silhouette intact!).
  for (const [pts, w, tw] of [
    [[[-42,148,66],[-48,174,56],[-54,194,24]], 22, -7],
    [[[-27,150,74],[-31,178,66],[-34,200,32]], 23, -6],
    [[[-12,152,78],[-14,182,70],[-12,204,36]], 24, -5],
    [[[  2,152,79],[  4,182,71],[  8,205,36]], 24,  5],
    [[[ 16,152,77],[ 20,180,68],[ 26,202,34]], 24,  6],
    [[[ 30,150,72],[ 36,176,62],[ 44,198,28]], 23,  7],
    [[[ 42,148,64],[ 50,174,52],[ 58,193,20]], 22,  8],
    // Uniform Row 2.5 crown spikes smoothly bridging Row 2 (y=216..221, z=32..36) and
    // Row 3 (y=235..239, z=-34..-37): eliminates both the side-profile saddle dip AND the
    // top-down horizontal valley strip so the entire crown reads crisp & evenly spaced!
    [[[-32,174,46],[-38,204,28],[-44,222, -6]], 21, -9],
    [[[-16,178,48],[-18,211,30],[-20,229, -4]], 22, -8],
    [[[  0,179,50],[  2,213,32],[  5,231, -2]], 22,  6],
    [[[ 16,178,48],[ 20,210,29],[ 26,228, -6]], 22,  9],
    [[[ 32,174,44],[ 40,202,26],[ 48,220,-10]], 21, -7],
    // Subtle low interstitial crown pads sealing roots directly under Row 2.5
    [[[ -9,173,54],[ -9,195,28],[ -8,208,-18]], 23, -5],
    [[[  9,173,54],[ 11,195,28],[ 14,208,-18]], 23,  5],
  ]) {
    ctx.addLock(col, pts.map(p => new ctx.T.Vector3(...p).multiplyScalar(.001)), {
      width: w * .001, thick: .0078, segs: 14, rootFraction: .74, taperPower: 1.50, twistDeg: tw, crest: .0011,
    });
  }
  for (const sign of [-1, 1]) {
    // Upper front-side crown shoulder & divergence bridges (both sides symmetric).
    for (const [pts, w, tw] of [
      [[[sign*36,166,48],[sign*46,193,30],[sign*56,209,-10]], 20,  9*sign],
      [[[sign*44,152,54],[sign*57,178,34],[sign*68,196, -6]], 21,  8*sign],
      [[[sign*52,154,36],[sign*66,176,12],[sign*76,190,-32]], 20, -7*sign],
      [[[sign*56,144,44],[sign*71,164,20],[sign*83,174,-26]], 20,  9*sign],
    ]) {
      ctx.addLock(col, pts.map(p => new ctx.T.Vector3(...p).multiplyScalar(.001)), {
        width: w * .001, thick: .0080, segs: 14, rootFraction: .68, taperPower: 1.48, twistDeg: tw, crest: .0010,
      });
    }
    // Broad overlapping temple-to-side scalp-conforming spikes sealing the lower-side pocket.
    for (const [a, y, b, h, c, k, w] of [
      [ 46,138, 62,151, 82,162, 18],
      [ 56,136, 74,146, 96,154, 18],
      [ 66,134, 86,142,110,145, 17],
    ]) {
      const path = [point(sign*a, y, .8), point(sign*b, h, 8.6), point(sign*c, k, 13.5)];
      ctx.addLock(col, path, {
        width: w * .001, thick: .0068, segs: 14, rootFraction: .64, twistDeg: 8*sign, taperPower: 1.42, crest: .0008,
      });
    }
    // azimuth and height at root, shoulder and tip, then width.
    for(const [a,y,b,h,c,k,w] of [
      [ 31,136, 46,152, 68,173,16],
      [ 41,137, 55,149, 83,165,17],
      [ 48,134, 67,145, 99,161,16],
      [ 60,132, 80,139,110,146,15],
      [ 73,130, 94,135,123,136,15],
      [ 86,125,107,129,134,123,14],
      [ 99,123,118,123,143,113,14],
      [113,128,130,116,148,101,14],
    ]) {
      const path=[point(sign*a,y,-.65),point(sign*b,h,7.4),point(sign*c,k+sign*1.6,13)];
      ctx.addLock(col,path,{width:w*.001,thick:.0058,rootFraction:.58,twistDeg:8*sign,taperPower:1.36});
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
      const a=atan2(x,z-8), start=131.2+1.4*abs(sin(a*4.5))+.6*sin(a*13);
      pts[0]=surface(a,start*.001,-.0015);
      pts.splice(1,0,surface(a+.16*(atan2(bx,bz-8)-a),(start+10)*.001,.0065));
    }
    ctx.addLock(tips,pts,{width:(front ? width+3.2 : width)*.001,thick:.0085,segs:14,rootFraction:front ? .62 : .50,
      taperPower:1.58,twistDeg:roll,crest:z < -23 ? 0 : .0013});
  }
  edgeLocks(ctx,tips,surface);
  const top={name:'hair_spiky',materialIndex:7,...ctx.finalizePart(tips,{radialBlend:.72})};
  return {spiky:[...buildBuzz(ctx,true).buzz,top]};
}
