import * as T from 'three';
import { mergeGeometries } from '../vendor/addons/BufferGeometryUtils.js';
import { createShoe } from './shoe.js';

// The standing doll uses the original last and a closer camera. All additional
// tailoring happens in ankle-local millimetres before baking both feet together.
const V = T.Vector3, tau = Math.PI * 2;
const fabric = color => new T.MeshStandardMaterial({color, roughness:.92});

function ribbedSock() {
  const xyz=[], indices=[], uv=[];
  const rows=[[70,32],[94,35],[100,38],[107,43],[112,43],[121,42],[137,43],
    [153,43],[180,43],[194,44],[196,46],[205,46],[209,44],[210,41],[210,0]];
  const n=180;
  rows.forEach(([h,r],i)=>{
    for(let j=0;j<n;j++){
      const a=tau*j/n;
      const radius=r && r+1.12*Math.cos(30*a)+.44*Math.sin(5*a+h*.09);
      xyz.push(radius*Math.sin(a),h,1.03*radius*Math.cos(a));
      uv.push(j/n,i/(rows.length-1));
      if(i){
        const b=i*n+j,c=i*n+(j+1)%n;
        indices.push(b-n,c-n,b, b,c-n,c);
      }
    }
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function sneakers(){
  const pair=new T.Group();
  pair.name='Felt04.Sneakers';
  const pieces=new Map();
  const sock=fabric(0xf8e5c8), lace=fabric(0xffefd5), welt=fabric(0xc64232);
  const piping=fabric(0x922e2a), accent=fabric(0xd99f60);
  const eyelet=new T.MeshStandardMaterial({color:0xc69868,roughness:.6,metalness:.22});
  for(const side of [-1,1]){
    const transform=new T.Matrix4().makeRotationY(side*tau/36).setPosition(side*143,90,0);
    const add=(material,g)=>{
      if(!pieces.has(material))pieces.set(material,[]);
      pieces.get(material).push(g.applyMatrix4(transform));
    };
    const shoe=createShoe(fabric,side===1?'left':'right');
    for(const mesh of shoe.children) add(mesh.material,mesh.geometry.scale(1000,1000,1000));
    add(sock,ribbedSock().translate(0,-90,0));
    function cord(material,points,radius,closed=false){
      const path=new T.CatmullRomCurve3(points.map(p=>new V(...p)),closed);
      add(material,new T.TubeGeometry(path,points.length*5,radius,8,closed));
    }
    function stitches(points,radius=1){
      const path=new T.CatmullRomCurve3(points.map(p=>new V(...p)));
      const count=Math.ceil(path.getLength()/6.2);
      const up=new V(0,1,0);
      for(let k=0;k<count;k++){
        const a=path.getPointAt(k/count), b=path.getPointAt((k+.72)/count);
        const mid=a.clone().lerp(b,.5);
        const q=new T.Quaternion().setFromUnitVectors(up,b.sub(a).normalize());
        add(lace,new T.SphereGeometry(1,8,6).scale(radius,2.42,radius).applyQuaternion(q).translate(...mid.toArray()));
      }
    }
    const shift=z=>-side*Math.max(0,z-95)*.048;
    const rim=[[0,-65],[27,-60],[39,-54],[46,-45],[50,-30],[51,-12],[49,35],
      [50,58],[55,90],[58,122],[58,138],[57,152],[55,166],[51,180],[44,192],
      [34,201],[24,206],[14,209],[0,210]];
    const outline=rim.concat(rim.slice(1,-1).reverse().map(([x,z])=>[-x,z]));
    cord(piping,outline.map(([x,z])=>[x+shift(z),-73,z]),1.34,true);
    cord(lace,outline.map(([x,z])=>[x*.976+shift(z),-65,z]),1.56,true);
    // Rolled collar and two rows of topstitching at the toe cap.
    const ring=Array.from({length:36},(_,i)=>[43*Math.sin(tau*i/36),6,49*Math.cos(tau*i/36)-4]);
    cord(welt,ring,5.2,true);
    cord(piping,ring.map(([x,y,z])=>[x,y+3,z]),1.85,true);
    const toe=[[-51,-63],[-50,-49],[-42,-40],[-26,-35],[0,-32],[26,-35],[42,-40],[50,-49],[51,-63]];
    cord(lace,toe.map(([x,y])=>[x+shift(152),y,152]),2.25);
    stitches(toe.map(([x,y])=>[x+shift(146),y,146]));
    for(const s of [-1,1]){
      stitches([[39,-9,-42],[46,-12,-29],[47,-21,-10],[44,-30,15],[44,-39,40],
        [45,-35,57],[46,-29,74],[48,-30,91],[46,-38,116],[44,-44,133]]
        .map(([x,y,z])=>[x*s+shift(z),y,z]));
      // Eyelets set into the sloping vamp, followed by the crossed laces.
      const rows=[[58,7],[74,-1],[90,-11],[106,-20],[122,-27],[138,-31]];
      for(const [i,[z,y]] of rows.entries()){
        const x=s*33, depth=[8,7,5.5,5,4.2,3.8];
        add(eyelet,new T.TorusGeometry(5.5,1.8,8,20)
          .rotateX(-1.02).rotateZ(-s*.78).translate(x,y-depth[i],z-s*2));
        if(!i)continue;
        const [back,h]=rows[i-1];
        cord(lace,[[x,y-depth[i]-1,z-s*2],[s*21,y,z-5],[0,(y+h)/2+4+s*1.9,z-8],
          [-s*21,h-2,back+4],[-x,h-depth[i-1]-1,back+s*2]],3.15);
      }
      cord(lace,[[s*31,-4,57],[s*20,9,54],[0,15,56]],3.45);
      const lift=s*side;
      cord(lace,[[0,16,56],[s*21,21,53],[s*40,23+lift*3,56],[s*44,20+lift*3,65],
        [s*34,14,71],[s*19,14,67],[0,16,56]],3.55);
      cord(lace,[[0,15,56],[s*14,12,74],[s*28,4,82],[s*41,-8,87],
        [s*47,-22,87+lift*6],[s*48,-31,88+lift*6]],3.25);
      add(accent,new T.CylinderGeometry(3.1,2.65,9,12).translate(s*48,-33,88+lift*6));
    }
    add(lace,new T.SphereGeometry(1,20,12).scale(8,7,9).translate(0,16,57));
  }
  for(const [material,geometries] of pieces){
    const mesh=new T.Mesh(mergeGeometries(geometries),material);
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.name=material===sock?'Felt04.Socks':'Felt04.Canvas';
    pair.add(mesh);
  }
  return pair;
}
