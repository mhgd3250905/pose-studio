import * as T from 'three';

const {sin,cos,PI,abs}=Math;
const V=T.Vector3;
const cols=56, neckCols=23, armRows=40;
const cotton=0xf9e7c9;

// Two panels share the same side and shoulder seams. Their open boundaries
// become the collar and the sleeve caps, including the underarm gusset.
export function pullover(){
  const shirt=new T.Group(),xyz=[],index=[],panels=[];
  function vertex(x,y,z){xyz.push(x,y,z);return xyz.length/3-1;}
  function read(i){return new V().fromArray(xyz,3*i);}
  function link(a,b,reverse=false,wrap=false){
    for(let i=0;i<a.length-(wrap?0:1);i++){
      const j=(i+1)%a.length;
      if(reverse)index.push(a[i],b[j],a[j],a[i],b[i],b[j]);
      else index.push(a[i],a[j],b[j],a[i],b[j],b[i]);
    }
  }
  function trim(path,r,col,closed=true,segments=180){
    const g=new T.TubeGeometry(new T.CatmullRomCurve3(path,closed),segments,r,6,closed);
    const m=new T.Mesh(g,new T.MeshStandardMaterial({color:col,roughness:1}));
    m.userData.noFuzz=true;
    shirt.add(m);
  }
  // Short raised threads trace the binding rather than a flat printed stripe.
  function ribbing(rows,amount,radius){
    const paths=rows.map(r=>new T.CatmullRomCurve3(r.map(read),true));
    const coords=[],idx=[],v=new V(),binormal=new V();
    for(let i=0;i<amount;i++){
      const t=i/amount,normal=paths[0].getTangent(t);
      const points=paths.map(path=>path.getPoint(t));
      const base=coords.length/3;
      for(let k=0;k<points.length;k++){
        const dir=points[Math.min(points.length-1,k+1)].clone().sub(points[Math.max(0,k-1)]);
        binormal.crossVectors(normal,dir).normalize();
        for(let j=0;j<5;j++){
          const a=j*2*PI/5,b=base+k*5+j,c=base+k*5+(j+1)%5;
          v.copy(points[k]).addScaledVector(normal,radius*cos(a)).addScaledVector(binormal,radius*sin(a));
          coords.push(v.x,v.y,v.z);
          if(k)idx.push(b-5,c-5,c,b-5,c,b);
        }
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(coords,3));g.setIndex(idx);g.computeVertexNormals();
    const m=new T.Mesh(g,new T.MeshStandardMaterial({color:0xffebce,roughness:1,side:T.DoubleSide}));
    m.userData.noFuzz=true;shirt.add(m);
  }
  const body=[
    [972,149,96],[966,162,104],[966,166,107],[970,168,109],[976,168,109],
    [981,167,108],[985,167,108],[987,165,106],[991,166,108],[1002,169,110],
    [1010,168,111],[1022,164,109],[1036,162,107],[1049,163,108],[1062,162,107],
    [1078,158,105],[1100,153,103],[1128,148,100],[1150,146,99],[1174,149,100],
    [1200,154,102],[1228,157,104],[1252,160,107],[1272,162,109],[1290,163,111],[1308,162,112],
  ];
  for(const face of [1,-1]){
    const grid=[];
    function row(fn){
      const strip=[];
      for(let j=-cols;j<=cols;j++){
        const shared=face<0 && ((abs(j)===cols && grid.length<body.length)
          || (abs(j)>=neckCols && grid.length===body.length+armRows-1));
        strip.push(shared?panels[0][grid.length][j+cols]:vertex(...fn(j*PI/(2*cols),j)));
      }
      if(grid.length)link(grid.at(-1),strip,face===-1);
      grid.push(strip);
    }
    for(const [y,w,d] of body)row(a=>{
      const fall=(1308-y)/342;
      const fold=sin(a*6+.013*y)+.7*sin(a*9-.018*y)+.46*sin(a*13+y*.022);
      const hang=fall*(sin(a*2.4-.6)*7+cos(a*5.2+.2)*4+sin(a)*3);
      const tuck=4.3*sin(6*a+y*.073)*Math.exp(-(((y-1028)/59)**2));
      const dr=fall*2.5*fold+tuck;
      return [(w+dr)*sin(a),y+hang,(d+dr+(face>0?3:0))*cos(a)*face];
    });
    for(let rowId=1;rowId<=armRows;rowId++)row((a,j)=>{
      const t=rowId/armRows, f=abs(j)/cols, s=Math.max(0,(abs(j)-neckCols)/(cols-neckCols));
      const arch=PI/2*Math.min(1,abs(j)/neckCols);
      const tx=Math.sign(j)*(73*sin(arch)+96*s);
      const ty=1488-29*s+10*s*s-7*s**4-(face===1?40:12)*cos(arch)**2;
      const tz=68*cos(arch),rise=sin(PI*t),blend=t*t;
      const x=(1-blend)*162*sin(a)+blend*tx+5*rise*sin(a);
      const y=1308+t*(ty-1308)+rise*10*(1-f*f);
      const base=(112+(face===1?3:0))*cos(a);
      const z=Math.sqrt((1-blend)*base**2+blend*tz**2+(83*f**2)**2*rise**1.22);
      return [x,y,face*z];
    });
    panels.push(grid);
  }
  const [front,back]=panels;
  const opening=front.at(-1).slice(cols-neckCols,cols+neckCols+1)
    .concat(back.at(-1).slice(cols-neckCols+1,cols+neckCols).reverse());
  let last=opening;
  const bands=[];
  for(const [scale,lift] of [[1.02,1],[1.027,4],[1.013,7],[.98,9],[.91,11],[.84,12],[.795,10],[.778,6],[.76,0],[.69,-7],[.6,-13]]){
    const ring=opening.map(i=>{
      const p=read(i);
      return vertex(p.x*scale,p.y+lift+(1-scale)*(1488-p.y)*.52,p.z*scale);
    });
    link(last,ring,false,true);
    last=ring;bands.push(ring);
  }
  ribbing(bands.slice(1,8),131,1.26);
  trim(bands[2].map(read),1.05,0xe6cda8);
  trim(bands[5].map(read),1.25,0xfff5de);
  function hem(row){
    return front[row].concat(back[row].slice(1,-1).reverse()).map(read);
  }
  trim(hem(5),1.07,0xe4ceaf);
  trim(hem(6),.85,0xfff3da);
  for(const side of [-1,1]){
    const col=side===1?2*cols:0;
    const hole=front.slice(-armRows-1).map(r=>r[col]).concat(back.slice(-armRows,-1).reverse().map(r=>r[col]));
    const axis=new V(.167*side,-.983,-.065).normalize();
    const out=new V(.986*side,.168,0).normalize();
    const depth=new V(0,-.066,1).normalize();
    const loops=[];
    last=hole;
    function loop(t,dh=0,dr=0){
      const ring=hole.map((id,j)=>{
        const theta=j*PI/armRows, u=-cos(theta),v=sin(theta);
        const a=read(id);
        const len=137+u*4+2.3*sin(3*theta);
        const width=60+1.6*sin(theta*4)+1.35*cos(theta*3);
        const d=new V(191*side,1406,0).addScaledVector(axis,len).addScaledVector(out,u*width)
          .addScaledVector(depth,v*(width+4));
        const b=a.clone().add(new V((40+25*u)*side,-14+u*2,10*v));
        const c=d.clone().addScaledVector(axis,-94).addScaledVector(out,7*u)
          .addScaledVector(depth,v*5);
        const q=1-t,fold=sin(PI*t)*(2.1*sin(theta*4+4*t)+1.6*cos(theta*7-5*t));
        const p=a.multiplyScalar(q**3).addScaledVector(b,3*q*q*t).addScaledVector(c,3*q*t*t)
          .addScaledVector(d,t**3).addScaledVector(axis,dh).addScaledVector(out,u*(dr+fold))
          .addScaledVector(depth,v*(dr+fold));
        return vertex(p.x,p.y,p.z);
      });
      link(last,ring,side===1,true);
      last=ring;loops.push(ring);
    }
    for(let i=1;i<=32;i++)loop(i/32);
    for(const [h,r] of [[2,-.9],[4,.4],[7,1.2],[10,1.1],[14,1.5],[18,2],[21,1],[23,-2],[22,-6],[18,-9],[8,-13],[-12,-30]])loop(1,h,r);
    ribbing(loops.slice(34,41),132,1.21);
    trim(loops[34].map(read),1.07,0xe9d3b2);
    trim(loops[38].map(read),1.15,0xffefd2);
    trim(loops[2].map(read),.98,0xeed9bb);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setIndex(index);
  g.computeVertexNormals();
  const m=new T.Mesh(g,new T.MeshStandardMaterial({color:cotton,roughness:1,side:T.DoubleSide}));
  m.name='Cotton';
  shirt.add(m);
  return shirt;
}
