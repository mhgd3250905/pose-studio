import { sculpt } from './hair-street.mjs';

// Scalloped arcs around a single silhouette, with a smooth interior.
export function buildAfro(ctx) {
  const { T, ease, makeRng, skull } = ctx;
  const { sin, cos, PI, min, max, asin } = Math;
  const rnd = makeRng(4801);
  function patches(n,radius) {
    const centers=[];
    for(let i=0; i<n*20 && centers.length<n; i++) {
      const axis=skull.unitFromAzEl(2*PI*rnd(),asin(1-1.94*rnd()));
      if(centers.some(c=>axis.distanceToSquared(c.axis)<radius*radius*.46)) continue;
      centers.push({axis, peak:.58+rnd()*.42, spread:radius*(.82+.37*rnd())});
    }
    return dir => {
      let h=0;
      for(const {axis,peak,spread} of centers) {
        const d=(1-dir.dot(axis))*2/(spread*spread);
        if(d<1) h=max(h,peak*(1-d)*(1-d));
      }
      return h;
    };
  }
  const macro=patches(64,.394);
  // One continuous sweep from hairline through temples to crown. The
  // sides grow outward as they rise from above the ears, with no flat
  // underside and no separate band of short hair below the volume.
  const line=[[0,134],[14,136],[27,137],[37,134],[42,125],[48,110],
    [55,104],[62,94],[69,79],[76,91],[84,96],[93,97],[105,90],
    [117,72],[128,55],[145,43],[166,38],[180,36]];
  function shape({a,t,root}) {
    const waist=.435, u=min(1,t/waist);
    const e=(t-waist)*PI/(2*(1-waist));
    const dir=skull.unitFromAzEl(a,e);
    const clump=macro(dir);
    const relief=.015*clump;
    const v=max(0,e);
    const p=new T.Vector3(
      (.126+relief)*sin(a)*cos(v)+.003*sin(v),
      .166+(.101+relief)*sin(v),
      -.008+(.127+relief)*cos(a)*cos(v)
    );
    if(t<waist){
      const from=root.clone();
      const side=ease((Math.abs(a)-.62)/.86);
      const flare=1-(1-u**(1.08+.32*side))**2;
      const extra=(1-u)*(.015*clump*4*u*(1-u)+.00065);
      p.x=from.x+(p.x-from.x)*flare+sin(a)*extra;
      p.z=from.z+(p.z-from.z)*flare+cos(a)*extra;
      p.y=from.y+(p.y-from.y)*u;
    }
    return {pos:p,tone:clump,edge:min(1,t*8.3)};
  }
  const volume=sculpt(ctx,{name:'afro',materialIndex:8,shape,line,radialBlend:.82,sides:176,rows:64});
  return {afro:[volume]};
}
