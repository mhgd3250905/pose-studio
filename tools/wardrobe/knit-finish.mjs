// Uniform-width folded cuffs and crew binding. Distances in _FINISH are measured in rest metres.
export function prepareKnitFinish(T, spec, world, edges, slack) {
  const box = spec.id === 'box-tee', collarWidth = box ? .018 : .014, cuffWidth = box ? .030 : .021;
  const sleeve = spec.sleeveEnd ?? .305;
  const edgeType = i => {
    const p = world[i];
    if (p.y > 1.35 && Math.abs(p.x) < .136) return 'collar';
    if (p.y > 1.27 && Math.abs(Math.abs(p.x) - sleeve) < .001) return 'cuff';
    return null;
  };
  const trim = new Map(), neck = new Set();
  for (const e of edges) {
    const kind = edgeType(e.a);
    if (!kind || kind !== edgeType(e.b)) continue;
    trim.set(e, kind);
    if (kind === 'collar') { neck.add(e.a); neck.add(e.b); }
  }
  if (neck.size < 80 || ![...trim.values()].includes('cuff')) throw new Error('Could not identify both neck and sleeve openings');
  const centerZ = -.005;
  const angle = p => Math.atan2(p.x, p.z - centerZ);
  const neckTargets = [...neck].map(i => {
    const p = world[i], a = angle(p), u = Math.sin(a), v = Math.cos(a);
    // The actual inner opening is one band-width inside this outer seam (C1 oval matching body.glb trapezius).
    const target = new T.Vector3((box ? .110 : .106) * u,
      1.471 - (box ? .064 : .066) * Math.max(0, v) ** 1.85 - .022 * Math.max(0, -v) ** 1.85,
      centerZ + (v > 0 ? (box ? .110 : .108) : .085) * v);
    return { p, d: target.sub(p).sub(slack[i]) };
  });
  for (let i=0; i<world.length; i++) {
    const p=world[i];
    if (p.y > 1.26 && Math.abs(p.x)<.226) {
      let weight = 0; const delta = new T.Vector3(); let dist2 = Infinity;
      for (const n of neckTargets) dist2 = Math.min(dist2, p.distanceToSquared(n.p));
      if (dist2 < .090**2) {
        // Interpolate adjacent boundary samples when moving the surrounding shoulder surface.
        for (const n of neckTargets) {
          const d2=p.distanceToSquared(n.p)-dist2;
          if (d2 > .016**2) continue;
          const w=Math.exp(-d2/(.007**2)); weight+=w;delta.addScaledVector(n.d,w);
        }
        const t = Math.min(1, Math.sqrt(dist2)/.090), fade=1-t*t*(3-2*t);
        slack[i].addScaledVector(delta,fade/weight);
      }
    }
    // Make room for the folded cuff without changing the intended sleeve length.
    if (!box && p.y>1.25) {
      // Reserve radial clearance for the actual upper arm, including the back of the deltoid.
      const t=Math.min(1,Math.max(0,(Math.abs(p.x)-.155)/.090)), growth=.016*t*t*(3-2*t);
      const radial=new T.Vector3(0,p.y-1.359,p.z+.012).normalize();
      slack[i].addScaledVector(radial,growth);
    }
    const distance=sleeve-Math.abs(p.x);
    if(p.y>1.22 && distance>=-.002 && distance<.085) {
      const t=Math.max(0,Math.min(1,distance/.085));
      slack[i].x-=Math.sign(p.x)*cuffWidth*(1-t*t*(3-2*t));
    }
  }
  function extend(vertices, indices, rim, eased, inv, localNormal) {
    const rails = new Map();
    function rail(i,kind) {
      const key=i+':'+kind;
      if (rails.has(key)) return rails.get(key);
      const w=kind==='collar'?collarWidth:cuffWidth, chan=kind==='collar'?0:1;
      const at = (d) => chan===0 ? [d,1] : [1,d];
      const original=vertices[i], inner=vertices[rim.get(i)];
      original.finish=at(w);inner.finish=at(w);
      const p=eased[i],a=angle(p),su=Math.sin(a),cv=Math.cos(a);
      // The collar rises against the slope of the neck. A cylindrical cuff advances along the arm.
      const advance=kind==='collar'
        ? new T.Vector3(-su,.36+.34*Math.max(0,cv),-cv).normalize()
        : new T.Vector3(Math.sign(p.x),-.033,-.018).normalize();
      const outward=kind==='collar'
        ? new T.Vector3(su*.44,1,cv*(cv>0?.85:.55)).normalize()
        : new T.Vector3(0,p.y-1.355,p.z+.012).normalize();
      const normal=outward.clone().applyMatrix3(localNormal).normalize().toArray();
      const add=(fraction,height,back=false)=>{
        const delta=advance.clone().multiplyScalar(w*fraction).addScaledVector(outward,height).applyMatrix3(inv);
        const base=back?inner:original;
        const v={...base,shift:delta.add(new T.Vector3(...base.shift)).toArray(),tangentNormal:normal,finish:at(w*(1-fraction))};
        if(back)v.inside=true;
        return vertices.push(v)-1;
      };
      // At the seam the knit rises onto the body surface, rolls around the edge, then returns inside.
      const r=[i,add(.12,.0011),add(.35,.00135),add(.82,.00135),add(.98,.0007),
        add(1,-.0001),add(.98,-.0005,true),add(.68,-.0003,true),rim.get(i)];
      rails.set(key,r);return r;
    }
    for(const [e,kind] of trim) {
      const a=rail(e.a,kind),b=rail(e.b,kind);
      for(let j=1;j<a.length;j++)indices.push(b[j-1],a[j-1],a[j],b[j-1],a[j],b[j]);
    }
  }
  return {trim,extend,collarWidth,cuffWidth};
}
