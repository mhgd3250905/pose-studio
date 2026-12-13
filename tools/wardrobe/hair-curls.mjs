// Loose S waves with lifted tips. Distances in the sketches are mm.
export function buildCurls(ctx) {
  const { T, skull, ease, makeRng, buildPartCollector, addScalpCap, addLock,
    anatomicalHairlineEl, finalizePart } = ctx;
  const { sin, cos, PI } = Math;
  const v = (x,y,z) => new T.Vector3(x * .001,y * .001,z * .001);
  function liner(col, lift) {
    addScalpCap(col, {
      naz: 64, nel: 17,
      hairlineEl: a => anatomicalHairlineEl(a,{
        frontY: .14, templeY:.113, sideburnY:.069, earArchY:.095, behindEarY:.053, napeY:.027,
      }),
      offsetFn(a,e,f) {
        return .003 + ease(f * 2.4) * (.001 * lift + .002 * cos(e) * sin(5*a + 4*f));
      },
    });
  }
  function curly() {
    const col = buildPartCollector();
    liner(col,13);
    const wave = (w,t,tilt,...points) => addLock(col,points.map(p=>v(...p)),{
      segs: points.length*3-1, width: w*.00089, thick:t*.00080, rootFraction:.28,
      taperPower:1.13, twistDeg:tilt, backBias:.8,
    });
    // A low cropped nape. Curl direction and length change along the swirl.
    const rng = makeRng(819);
    for (const [n,y,base,span,size,phase] of [
      [9,108,39,1.32,17,0], [13,151,82,1.95,21,.4], [11,188,127,2.01,25,-.2],
    ]) {
      for(let i=0;i<n;i++) {
        const a = PI + span * (2*(i+.5+phase*.26)/n - 1);
        const q = (i%3===0 ? -1 : 1) * (.078 + rng()*.088);
        const ear = ease((Math.abs(a-PI)-.66)/.75);
        const bottom = base + ear*(n===9?47:14) + rng()*12-6;
        function p(delta,u,gap) {
          const az=a+delta, yy=y+(bottom-y)*u;
          const pt=skull.skullPoint(az,skull.elForTargetY(az,yy*.001,gap*.001),gap*.001);
          return [pt.x*1e3, yy, pt.z*1e3];
        }
        wave(size*(.76+.32*rng()),n===9?4:7,110*q,
          p(-.7*q,0,6),p(.2*q,.24,18),p(.78*q,.52,20+rng()*4),
          p(-.22*q,.84,n===9?10:15),p(.16*q,.96,n===9?9:15),p(.89*q,1.14,n===9?8:19));
      }
    }
    // All the waves grow from one whorl, just behind the crown. The arc
    // between two turns has to be wider than the lock to keep its inside
    // from folding over. A few narrow ends peel off before the fringe.
    for(const side of [-1,1]) {
      const sweep=(w,t,twist,...pts)=>wave(w,t,side*twist,...pts.map(([x,y,z])=>[side*x,y+(side===1?0:4),z]));
      sweep(11,4,-23,[68,123,43],[83,99,46],[80,78,40],[76,66,45],[77,62,49]);
      sweep(18,7,27,[48,167,26],[75,166,55],[90,146,59],[85,122,53],[83,105,60],[92,94,63]);
      sweep(9,4,31,[64,162,36],[92,139,53],[91,117,44],[88,98,53],[97,91,58]);
      sweep(17,7,12,[35,175,-2],[80,170,26],[101,146,19],[94,124,11],[96,111,16],[105,104,19]);
      sweep(9,4,-31,[77,148,16],[98,136,34],[96,118,40],[101,105,36],[104,102,27]);
      sweep(23,8,-25,[0,181,-32],[43,192,14],[79,178,19],[89,156,-1],[102,147,-10],[109,149,-22]);
      sweep(13,5,-23,[47,177,2],[68,187,-7],[84,172,-22],[92,157,-23],[107,155,-29]);
    }
    // Swept fringe, left to right. Open S-bends with uneven fine tails.
    wave(20,8,28,[0,182,-14],[-40,198,19],[-72,174,48],[-83,149,60],[-76,133,70],[-84,107,65]);
    wave(14,6,21,[-6,180,-12],[-57,191,16],[-82,161,40],[-86,133,47],[-97,118,43],[-105,118,32]);
    wave(21,7,-25,[-9,180,-14],[-4,203,27],[-40,189,67],[-60,163,83],[-55,142,93],[-58,122,88],[-74,114,76]);
    wave(14,6,-13,[-32,183,30],[-60,184,58],[-73,154,79],[-60,133,91],[-58,115,90],[-69,96,76]);
    wave(7,4,-14,[-43,172,60],[-57,150,93],[-47,132,101],[-52,112,99],[-66,105,91]);
    wave(23,8,19,[11,177,-27],[10,207,22],[-7,191,77],[-32,159,108],[-26,139,111],[-30,121,106],[-45,114,98]);
    wave(11,5,26,[-15,181,54],[-35,171,95],[-43,147,111],[-37,124,110],[-47,93,97]);
    wave(6,3,18,[-17,174,73],[-36,164,109],[-35,141,117],[-36,125,113],[-48,111,107]);
    wave(20,8,-21,[12,181,-12],[39,196,39],[25,181,86],[1,157,113],[4,127,117],[-6,109,110],[-18,111,102]);
    wave(10,4,-10,[17,181,65],[6,168,109],[-8,147,119],[-6,128,118],[-17,119,111]);
    wave(6,3,18,[-3,159,97],[-12,150,115],[-10,128,117],[-16,108,111]);
    wave(23,9,-25,[13,177,-13],[53,192,18],[62,174,64],[42,157,99],[37,140,106],[49,125,98],[63,128,81]);
    wave(17,7,-16,[0,177,-11],[37,200,30],[45,178,86],[23,151,111],[22,131,114],[27,115,110],[22,96,106]);
    wave(9,4,-21,[37,181,49],[53,163,94],[43,147,112],[37,134,115],[40,116,111],[55,109,97]);
    wave(19,7,23,[22,183,-5],[64,182,33],[79,158,65],[65,135,94],[65,107,90],[75,89,75]);
    wave(6,3,20,[60,166,47],[83,153,70],[75,135,88],[72,113,88],[85,98,78]);
    // A low crest with a few wind-lifted wisps.
    wave(16,7,-12,[-29,179,-36],[-39,200,1],[-26,207,38],[-30,197,64],[-56,177,81],[-60,157,94]);
    wave(12,6,12,[22,180,-34],[4,212,2],[-1,204,50],[-25,183,90],[-25,166,111]);
    wave(7,3,11,[22,181,-30],[10,205,9],[2,206,41],[-15,192,76],[-27,184,90]);
    wave(7,3,-24,[-20,175,17],[-48,199,35],[-69,181,61],[-72,160,82],[-57,135,99]);
    wave(6,3,19,[10,177,18],[33,192,65],[29,172,99],[12,148,113],[12,127,118],[19,111,117]);
    wave(9,4,8,[58,155,61],[76,157,74],[67,134,98],[69,118,96],[84,109,76]);
    wave(5,3,-10,[58,129,71],[67,121,84],[68,96,75],[65,81,69]);
    return [{name:'hair_curly',materialIndex:0,...finalizePart(col,{radialBlend:.40})}];
  }

  return {curly:curly()};
}
