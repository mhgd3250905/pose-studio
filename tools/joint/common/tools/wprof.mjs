import { readGlb, meshData, rig, restPos } from './glb.mjs';
const g = await readGlb(process.argv[2]); const R=rig(g); const P=meshData(g);
const N=R.names; const ix=n=>N.indexOf(n);
function prof(side, child, axisFrom, axisTo, prims){
  const o=R.rest[ix(axisFrom)], h=R.rest[ix(axisTo)]; const a=h.map((x,i)=>x-o[i]); const L=Math.hypot(...a); const u=a.map(x=>x/L);
  const ci=ix(child); const bins={};
  for(const pi of prims){const p=P[pi]; const X=restPos(R,p);
    for(let i=0;i<p.pos.n;i++){ let wc=0, other={}; for(let c=0;c<4;c++){const j=p.J.arr[4*i+c],w=p.W.arr[4*i+c]; if(!w)continue; if(j===ci) wc+=w; else other[N[j]]=(other[N[j]]||0)+w;}
      const rel=[X[3*i]-o[0],X[3*i+1]-o[1],X[3*i+2]-o[2]]; const t=rel[0]*u[0]+rel[1]*u[1]+rel[2]*u[2];
      const r=Math.hypot(rel[0]-t*u[0],rel[1]-t*u[1],rel[2]-t*u[2]); if(r>0.12) continue;
      if(t<-0.12||t>0.2) continue; const b=Math.round(t*100/2)*2; (bins[b]=bins[b]||{n:0,s:0,min:1,max:0,o:{}}); const B=bins[b]; B.n++;B.s+=wc;B.min=Math.min(B.min,wc);B.max=Math.max(B.max,wc); for(const k in other) B.o[k]=(B.o[k]||0)+other[k];}}
  console.log('==',child, 'axis', axisFrom,'->',axisTo);
  for(const b of Object.keys(bins).map(Number).sort((x,y)=>x-y)){const B=bins[b]; console.log(String(b).padStart(4),'cm n',String(B.n).padStart(5),'mean',(B.s/B.n).toFixed(2),'min',B.min.toFixed(2),'max',B.max.toFixed(2), Object.entries(B.o).map(([k,v])=>k+':'+(v/B.n).toFixed(2)).join(' '));}
}
prof('l','leftUpperArm','leftUpperArm','leftForearm',[0,1]);
prof('l','leftThigh','leftThigh','leftShin',[2]);
