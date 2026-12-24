import * as T from 'three';

// Cotton fleece track trousers, in millimetres. The upper half is cut on
// the centre line. Below the fork each half continues as a complete leg.
const tau=Math.PI*2, arc=64, count=80;
const {sin,cos,exp}=Math;
const mix=T.MathUtils.lerp, smooth=T.MathUtils.smoothstep;
const bell=x=>exp(-x*x);
const cloth=color=>new T.MeshStandardMaterial({color,roughness:1});
const vec=(x,y,z)=>new T.Vector3(x,y,z);

// y, centre X, half width, half depth, centre Z
const pattern=[
  [175,143,55,54,0],[194,142,60,59,0],[211,141,66,65,0],
  [237,139,69,70,-1],[275,137,69,70,-4],[350,133,73,75,-7],
  [410,129,75,76,-4],[462,124,75,75,2],[509,120,78,78,8],
  [580,114,82,82,6],[670,108,85,89,2],[740,102,87,96,-2],
  [810,92,92,102,-4],[850,90,90,107,-5],[900,87,87,107,-4],
  [960,78,78,100,0],[994,73,73,91,0],[1030,71,71,89,0]
];
function dimensions(y){
  let i=1;
  while(i<pattern.length-1&&pattern[i][0]<y)i++;
  const a=pattern[i-1],b=pattern[i],t=(y-a[0])/(b[0]-a[0]);
  return a.map((v,j)=>mix(v,b[j],t));
}
function tailor(y,j,side){
  const [,cx,w,d,z]=dimensions(y);
  const a=tau*(j/count-.15), x=sin(a), front=cos(a);
  const twist=side*6;
  const fold=(h,s,k)=>bell((y-h-s*x-twist)/k);
  const relief=(1+.2*sin(3*a+y*.025)) * (
    5.6*fold(222,11,16)-3.1*fold(245,15,10)+2.8*fold(267,-11,20)
    +(.55-.39*front)*(4.4*fold(467,-21,21)-2.5*fold(493,-17,13)+3*fold(510,18,18))
    +2.5*fold(737,-20,23)-1.3*fold(764,-24,14));
  const r=relief+1.05*sin(3*a+.009*y)+.72*sin(5*a-.006*y+side)+.34*cos(8*a+y*.011);
  const lower=vec(cx+(w+r)*x,y,z+(d+r)*front);
  if(y<728)return lower;
  const hip=y>=815?1:smooth(y,728,815);
  const t=Math.PI*j/arc;
  const u=sin(t),f=cos(t);
  const dip=36*exp(-Math.max(0,y-815)/38);
  const upper=j>arc?vec(0,y,z+(d-dip)*(-1+2*(j-arc)/(count-arc)))
    :vec((cx+w)*u,y,z+(d-dip*bell(u*3.25))*f);
  lower.lerp(upper,hip);
  // Ease the two inseams apart with a round arch. The gap shrinks with
  // the square root of distance to the saddle, so its tangent is horizontal.
  if(y<815){
    const rise=815-y;
    lower.x+=Math.sqrt(8*rise)*exp(-rise/61)*hip*smooth(-x,.4,.92);
  }
  const scale=smooth(lower.x,0,56)*(1-smooth(lower.x,117,174));
  const diagonal=y-.42*lower.x-twist;
  lower.z+=scale*front*(2.3*bell((diagonal-797)/19)-1.5*bell((diagonal-774)/14));
  return lower;
}

export function trousers(){
  const group=new T.Group();
  group.name='Navy joggers';
  const navy=cloth(0x292a46), roll=cloth(0x494963), pipe=cloth(0x343552), thread=cloth(0x53516b);
  function add(name,g,mat){
    const m=new T.Mesh(g,mat);
    m.name=name;
    if(mat===pipe||mat===thread)m.userData.noFuzz=true;
    m.castShadow=m.receiveShadow=true;
    group.add(m);
  }
  function cord(name,line,radius,mat,loop=false){
    const path=new T.CatmullRomCurve3(line,loop);
    add(name,new T.TubeGeometry(path,line.length*2,radius,7,loop),mat);
  }
  const points=[],indices=[],adj=[],weld=new Map(), rows=[];
  function quad(a,b,c,d,side){
    if(side>0)indices.push(a,b,c,a,c,d);
    else indices.push(a,c,b,a,d,c);
    for(const [i,j] of [[a,b],[b,c],[c,d],[d,a]]){adj[i].add(j);adj[j].add(i);}
  }
  for(const side of [1,-1]){
    const rings=[];
    for(let y=175;y<=1030;y+=5){
      const loop=[];
      const n=y<=815?count:arc+1;
      for(let j=0;j<n;j++){
        const v=tailor(y,j,side);
        const join=y>=815&&(j===0||j>=arc);
        const key=y+':'+j;
        if(join&&weld.has(key))loop.push(weld.get(key));
        else {
          v.x=join?0:side*v.x;
          if(join)weld.set(key,points.length);
          loop.push(points.length);
          points.push(v);adj.push(new Set());
        }
      }
      if(rings.length){
        const prev=rings.at(-1);
        for(let j=0;j<(y<=815?count:arc);j++){
          const k=(j+1)%n;
          quad(prev[j],prev[k],loop[k],loop[j],side);
        }
      }
      rings.push(loop);
    }
    rows.push(rings);
  }
  // Smooth across the welded saddle, never across the gap between legs.
  const temp=points.map(p=>p.clone());
  for(let pass=0;pass<14;pass++){
    points.forEach((p,i)=>{
      if(pass>3&&(p.y<720||p.y>930))return;
      const avg=temp[i].set(0,0,0);
      adj[i].forEach(k=>avg.add(points[k]));
      avg.multiplyScalar(1/adj[i].size);
      avg.lerp(p,.55);
    });
    points.forEach((p,i)=>p.copy(temp[i]));
  }
  const g=new T.BufferGeometry().setFromPoints(points);
  g.setIndex(indices);g.computeVertexNormals();
  add('Trouser shell',g,navy);
  for(const rings of rows){
    const side=Math.sign(points[rings[0][32]].x);
    function stitch(y,j,lift){
      const k=Math.floor(j), row=rings[(y-175)/5];
      const a=row[k], b=row[k+1];
      const normal=vec().fromBufferAttribute(g.attributes.normal,a);
      return points[a].clone().lerp(points[b],j-k).addScaledVector(normal,lift);
    }
    const seam=[],pocket=[],topstitch=[];
    for(let y=195;y<=985;y+=5){
      seam.push(stitch(y,32.5,.08));
      if(y>=825){
        const u=(y-825)/160, j=30-15*u**1.28;
        pocket.push(stitch(y,j,.55));
        topstitch.push(stitch(y,j-.85,.42));
      }
    }
    cord('Outseam',seam,1.32,pipe);
    cord('Pocket welt',pocket,3.35,pipe);
    cord('Pocket topstitch',topstitch,.84,thread);

    const at=(a,y,r)=>{
      const wobble=.63*sin(a*3+.1*y)+.45*cos(a*5);
      const v=r+wobble+.28*cos(54*a);
      return vec(side*(143+v*sin(a)),y+2.1*sin(a+side)+.54*sin(a*3),v*cos(a));
    };
    const bands=[[197,53],[194,51],[165,49],[156,50],[152,54],[151,58],
      [152,63],[154,66],[158,68],[169,68.5],[181,68.7],[192,69.2],
      [197,68],[201,65],[202,61],[201,58],[198,55]];
    const pos=[],ix=[],n=216;
    bands.forEach(([h,r],i)=>{
      for(let j=0;j<n;j++){
        pos.push(at(tau*j/n,h,r));
        const b=i*n+j,c=i*n+(j+1)%n;
        if(i)ix.push(...(side>0?[b-n,c-n,c,b-n,c,b]:[b-n,c,c-n,b-n,b,c]));
      }
    });
    const hem=new T.BufferGeometry().setFromPoints(pos);
    hem.setIndex(ix);hem.computeVertexNormals();
    add('Rolled cuff',hem,roll);
    cord('Cuff binding',Array.from({length:72},(_,i)=>at(tau*i/72,193,69)),.95,thread,true);
  }
  return group;
}
