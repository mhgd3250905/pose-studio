import * as T from '../vendor/three.module.min.js';

// Standalone sleeve study, in millimetres. +X points towards the elbow.
// The two meshes use the same dye attribute so flyaway fibres can sample it.
const tau = 2*Math.PI;
const cream = new T.Color(0xffebce), rib = new T.Color(0xfbe0ba);
const red = new T.Color(0xb63c31);
const path = new T.CatmullRomCurve3([
  [-310,0],[-309,13],[-305,26],[-298,38],[-286,49],[-271,56],
  [-256,60],[-232,61.5],[-208,60],[-193,61],[-181,59],[-174,55.5]
].map(([x,r])=>new T.Vector3(x,r,0)));

function at(x,r,a) {
  const k = r/60;
  const wave = .92*Math.sin(3*a + x*.023) + .42*Math.sin(7*a - x*.05);
  r += k*(wave + .35*Math.sin(4*a + x*.085));
  return new T.Vector3(x + k*(.64*Math.sin(3*a) + .25*Math.cos(5*a)),r*Math.sin(a),r*Math.cos(a));
}

function batch() {
  const xyz=[], colors=[], indices=[], normals=[];
  function point(p, color, light, n) {
    xyz.push(p.x,p.y,p.z);
    colors.push(color.r*light,color.g*light,color.b*light);
    if(n) normals.push(n.x,n.y,n.z);
  }
  function bridge(count, reverse) {
    const offset=xyz.length/3-count;
    for(let i=0;i<count;i++){
      const a=offset+i, b=offset+(i+1)%count;
      if(reverse) indices.push(a-count,b-count,b, a-count,b,a);
      else indices.push(a-count,a,b, a-count,b,b-count);
    }
  }
  function mesh(name) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setIndex(indices);
    if(normals.length) g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    else g.computeVertexNormals();
    const result=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:1}));
    result.castShadow=result.receiveShadow=true;
    result.name=name;
    return result;
  }
  return {point, bridge, mesh};
}

const ribs=56;
function welt(a) {
  return .95*Math.cos(ribs*a) - .16*Math.cos(2*ribs*a);
}

function backing() {
  const base=batch(), count=ribs*5;
  function row(x,r,relief,color,shade) {
    for(let j=0;j<count;j++){
      const a=tau*j/count, reliefAt=relief*welt(a);
      base.point(at(x,r+reliefAt,a),color,shade+.09*reliefAt);
    }
  }
  for(let i=0;i<=42;i++){
    const v=path.getPointAt(i/42);
    row(v.x,v.y,0,cream,.72);
    if(i)base.bridge(count,false);
  }
  // Tucked return hides the cut edge from every viewing direction.
  const returnRows=[[-173,56,0],[-172,57,.4],[-171,58,.8],[-169,58.5,1],
    [-166,58.5,1],[-162,58,1],[-158,57.5,1],[-153,57,1],[-148,56.5,1],
    [-145,56,.9],[-143,55,.6],[-142,53,.3],[-142,51,0],
    [-143,48,0],[-145,44,0],[-146,40,0],[-146,0,0]];
  for(const [x,r,relief] of returnRows){
    row(x,r,relief,rib,r<49?.68:.86);
    base.bridge(count,false);
  }
  return base.mesh('Sleeve.Backing');
}

function stitches() {
  const yarn=batch();
  const p=new T.Vector3(), n=p.clone(), side=p.clone(), up=p.clone(), tangent=p.clone();
  function strand(points, color, segments, shade) {
    for(let i=0;i<points.length;i++){
      const {center,radial,radius}=points[i];
      tangent.subVectors(points[Math.min(i+1,points.length-1)].center,points[Math.max(i-1,0)].center).normalize();
      side.crossVectors(tangent,radial).normalize();
      up.crossVectors(side,tangent);
      for(let j=0;j<segments;j++){
        const a=tau*j/segments;
        n.copy(up).multiplyScalar(Math.cos(a)).addScaledVector(side,Math.sin(a));
        p.copy(center).addScaledVector(n,radius);
        yarn.point(p,color,shade*(.82+.18*Math.cos(a)),n);
      }
      if(i)yarn.bridge(segments,true);
    }
  }
  const rows=24;
  for(let row=0;row<rows;row++){
    const count=row<3?12:row<6?24:42;
    for(let col=0;col<count;col++){
      const wobble=Math.sin(8.17*col+17.7*row);
      const dye=.98+.035*Math.sin(4.7*col-1.6*row);
      for(const s of [-1,1]){
        const points=[];
        for(let i=0;i<=5;i++){
          const t=i/5, u=T.MathUtils.clamp((row+t*1.32-.16+.04*wobble)/rows,0,1);
          const v=path.getPointAt(u), slope=path.getTangentAt(u);
          const a=tau/count*(col+.025*wobble+s*(.05+.39*t-.035*Math.sin(t*tau)));
          const radius=2.12*Math.min(1,v.y/count*.79)*(1+.04*wobble);
          const lift=radius*(-1.36+2.03*Math.sqrt(Math.sin(Math.PI*t)));
          const radial=new T.Vector3(-slope.y,slope.x*Math.sin(a),slope.x*Math.cos(a));
          const center=at(v.x,v.y,a).addScaledVector(radial,lift);
          points.push({center,radial,radius});
        }
        strand(points,cream,5,dye);
      }
    }
  }
  // Smaller ribs on the turned hem follow the arm along its length.
  for(let col=0;col<ribs;col++){
    for(let row=0;row<4;row++){
      for(const s of [-1,1]){
        const points=[];
        for(let i=0;i<=4;i++){
          const t=i/4, x=-172+7*(row+1.25*t-.12);
          const a=tau*(col+s*(.08+.16*t))/ribs;
          const radius=1.42;
          const tuck=Math.max(0,x+147)*.53+Math.max(0,-171-x)*.56;
          const r=58.5-.096*(x+169)+welt(a)-1.55+2.45*Math.sin(t*Math.PI)-tuck;
          const radial=new T.Vector3(.096,Math.sin(a),Math.cos(a)).normalize();
          points.push({center:at(x,r,a),radial,radius});
        }
        strand(points,cream,5,.99);
      }
    }
  }
  // Fine contrast courses scallop over each raised rib.
  for(const x of [-160,-153]){
    const points=[];
    for(let i=0;i<=ribs*6;i++){
      const a=tau*i/(ribs*6);
      const r=58.5-.096*(x+169)+2.04+.93*welt(a);
      const center=at(x+.24*Math.sin(ribs*a),r,a);
      points.push({center,radial:new T.Vector3(0,Math.sin(a),Math.cos(a)),radius:1.19});
    }
    strand(points,red,6,1);
  }
  return yarn.mesh('Sleeve.Stitches');
}

export function createCuff() {
  const sleeve=new T.Group();
  sleeve.name='Sleeve';
  sleeve.add(backing(),stitches());
  return sleeve;
}
