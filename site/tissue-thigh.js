// Next 03, quadriceps under flexion. Work in metres in the pelvis frame.
// Project the resting skin onto the moving normal of each femur. Recover
// only the lost thickness, leaving a compliant band at the inguinal fold.
import { Vector3, Matrix3, Matrix4, Quaternion } from 'three';

const vec=()=>new Vector3();
const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const stats=()=>({moved:0,maxMm:0,contacts:0,abdomenMm:0});

export function createThighTissue({bones,skinned,frames,hipPlane}) {
  const mesh=skinned.filter(m=>!m.userData.wardrobe&&!m.userData.__outline)[1];
  const {geometry:g,skeleton:sk}=mesh,pos=g.attributes.position;
  const bind=new Matrix4().multiplyMatrices(bones.pelvis.matrixWorld,sk.boneInverses[sk.bones.indexOf(bones.pelvis)])
    .multiply(mesh.bindMatrix);
  const centre=bones.pelvis.getWorldPosition(vec()),rot=new Quaternion(),inv=rot.clone();
  const a=vec(),b=vec(),c=vec(),origin=vec(),jac=new Matrix3();
  const p=vec(),axis=vec(),normal=vec(),world=vec();
  const sides=[bones.leftThigh,bones.rightThigh].map(bone=>({
    bone,hip:bone.getWorldPosition(vec()).sub(centre),
    waistRing:[],radiusSqSum:0,count:0,outer:[],nodes:[],belly:[],fold:[]
  }));
  const lookup=[],moved=[];
  for(let i=0;i<pos.count;i++) {
    const {x,y,z}=p.fromBufferAttribute(pos,i).applyMatrix4(bind);
    if(y<.55||y>1.32)continue;
    if(hipPlane && y>.64 && y<1.18) {
      // Reference the uncompressed waist and the free shaft on this body.
      // A single RMS radius avoids changing thickness with axial rotation.
      const side=sides[+(x<0)], h=y-centre.y-side.hip.y;
      if(Math.abs(h-.100)<.003)side.waistRing.push(p.clone().sub(centre).sub(side.hip));
      if(Math.abs(h+.150)<.015){
        side.radiusSqSum+=(x-centre.x-side.hip.x)**2+(z-centre.z-side.hip.z)**2;
        side.count++;
      }
      side.outer.push({i,mid:Math.abs(x),saved:vec()});
    }
    if(z<-.02)continue;
    const side=sides[+(x<0)];
    if(frames && z>0) {
      const weight=smooth((y-.682)/.063)*smooth((1.073-y)/.073)*
        smooth(z/.045)*smooth((Math.abs(x)-.012)/.038);
      const wide=smooth((y-.55)/.10)*smooth((1.32-y)/.135)*smooth(z/.057)*smooth((Math.abs(x)-.004)/.040);
      if(weight||wide)side.fold.push({i,y,weight,wide,saved:vec()});
    }
    if(y<.673||y>1.167)continue;
    if(y>.905 && z>.004) {
      const weight=smooth((y-.905)/.057)*smooth((1.167-y)/.070)*smooth(Math.abs(x)/.045);
      side.belly.push({i,weight,saved:vec()});
    }
    if(y>.905)continue;
    const radius=z-centre.z-side.hip.z;
    const weight=smooth((Math.abs(x)-.008)/.043)*smooth((radius+.003)/.069)*
      smooth((y-.684)/.07)*smooth((.905-y)/.073);
    const n={i,radius,weight,amount:0,near:[],saved:vec()};
    lookup[i]=n;
    side.nodes.push(n);
  }
  if(hipPlane)for(const side of sides){
    side.radius=side.count?Math.sqrt(side.radiusSqSum/side.count):0;
    side.bone.inward=vec();
  }
  const ix=g.index.array;
  for(let i=0;i<ix.length;i+=3)for(let k=0;k<3;k++){
    const n=lookup[ix[i+k]],other=lookup[ix[i+(k+1)%3]];
    if(n&&other)n.near.push(other);
  }
  // In a frame aligned with the bending femur, build the two opposing
  // depth fields. A rounded footprint interpolates the skin between rings.
  const size=48, pitch=.006;
  const ceiling=new Float64Array(size*size),surface=ceiling.slice();
  function sample(n,hip) {
    mesh.getVertexPosition(n.i,p).applyMatrix4(mesh.matrixWorld).sub(centre).applyQuaternion(inv).sub(hip);
    n.u=p.x/pitch+24;
    n.v=(p.z*normal.y-p.y*normal.z)/pitch+5;
    n.depth=p.dot(normal);
    return n.u>=2 && n.v>=2 && n.u<size-2 && n.v<size-2;
  }
  function stamp(n,field,z) {
    const x=Math.round(n.u),y=Math.round(n.v);
    for(let j=y-2;j<=y+2;j++)for(let i=x-2;i<=x+2;i++){
      const k=j*size+i;
      field[k]=Math.max(field[k],z-.00125*((i-n.u)**2+(j-n.v)**2));
    }
  }
  function pressure(n,field,z) {
    const x=Math.round(n.u),y=Math.round(n.v);
    let d=0;
    for(let j=y-1;j<=y+1;j++)for(let i=x-1;i<=x+1;i++){
      const overlap=field[j*size+i]+z+.005;
      if(overlap<=0)continue;
      const u=n.u-x,v=n.v-y;
      const w=(i===x?.75-u*u:.5*(.5+(i-x)*u)**2)*(j===y?.75-v*v:.5*(.5+(j-y)*v)**2);
      d+=overlap*w;
    }
    return d;
  }
  let report=stats();
  function restore(){
    if(!moved.length)return;
    // One vertex can receive both the pressure and the fold correction.
    for(let k=moved.length-1;k>=0;k--){
      const {i,saved}=moved[k];
      pos.setXYZ(i,saved.x,saved.y,saved.z);
    }
    pos.needsUpdate=true;
    moved.length=0;
  }
  function displace(n,amount){
    const i=n.i;
    mesh.applyBoneTransform(i,origin.set(0,0,0)).applyMatrix4(mesh.matrixWorld);
    a.set(1,0,0);b.set(0,1,0);c.set(0,0,1);
    for(const v of [a,b,c])mesh.applyBoneTransform(i,v).applyMatrix4(mesh.matrixWorld).sub(origin);
    jac.set(a.x,b.x,c.x,a.y,b.y,c.y,a.z,b.z,c.z);
    if(Math.abs(jac.determinant())<1e-8)return;
    n.saved.fromBufferAttribute(pos,i);
    p.copy(world).multiplyScalar(amount).applyMatrix3(jac.invert()).add(n.saved);
    pos.setXYZ(i,p.x,p.y,p.z);
    moved.push(n);
    report.maxMm=Math.max(report.maxMm,Math.abs(amount)*1000);
  }
  const lateral=vec(),out=vec();
  // Directional support through the hip, with a rounded 10 mm footprint
  // so the answer stays continuous between the waist ring's vertices.
  function extent(ring){
    let r=0;
    for(const v of ring)r=Math.max(r,v.dot(out)-v.dot(lateral)**2/.020);
    return r;
  }
  // t follows the femur, d points into the bend, x spans the crease.
  // A contact surface gives both tissues equal compression. Equate their
  // signed clearances d - radius = (reach*t - axis.y*d) - wall.
  // The old angle bisector through the pivot only holds for equal widths.
  function fitSection({bone,hip,outer,waistRing,radius:r0},load){
    const reach=Math.hypot(axis.x,axis.z);
    if(reach<1e-6)return;
    lateral.set(axis.z/reach,0,-axis.x/reach);
    out.set(axis.x/reach,0,axis.z/reach);
    normal.crossVectors(axis,lateral).normalize();
    bone.inward.copy(normal);
    if(!r0||!waistRing.length)return;
    const wall=extent(waistRing);
    for(const n of outer){
      mesh.getVertexPosition(n.i,p).applyMatrix4(mesh.matrixWorld).sub(centre).applyQuaternion(inv).sub(hip);
      const t=p.dot(axis);
      if(t<=.003||t>=.228)continue;
      const x=p.dot(lateral), d=p.dot(normal);
      const cap=r0-x*x/(2*r0), plane=(reach*t+r0-wall)/(1+axis.y);
      const target=.5*(plane+cap-Math.hypot(plane-cap,.010));
      const inner=smooth(n.mid/.016)*smooth((t-.003)/(.55*r0))*smooth((.218-t)/.073)*
        smooth((.082-Math.abs(x))/.054)*smooth((d+.080)/.075)*smooth((target+.032-d)/.030);
      const r=Math.hypot(d,x);
      const outerWeight=smooth(n.mid/.035)*smooth((t-.025)/.105)*smooth((.228-t)/.065)*
        smooth((.053-d)/.070)*smooth((.135-r)/.036)*smooth((r-.01)/.04);
      const width=r0+.010*smooth((.16-t)/.11);
      const radial=outerWeight*(width-r)*.66/(r||1);
      world.copy(normal).multiplyScalar(.975*inner*(target-d)+d*radial).addScaledVector(lateral,x*radial);
      const amount=world.length()*load;
      if(amount<1e-7)continue;
      world.normalize().applyQuaternion(rot);
      displace(n,amount);
    }
  }
  function update(){
    report=stats();
    bones.pelvis.getWorldPosition(centre);
    bones.pelvis.getWorldQuaternion(rot);
    inv.copy(rot).invert();
    for(const side of sides){
      const {bone,hip,nodes,belly}=side;
      axis.set(0,-1,0).applyQuaternion(bone.quaternion);
      const outward=bone.outward||0;
      if(outward)fitSection(side,outward);
      const load=(1-outward)*smooth(axis.z/.39)*smooth((.58-axis.y)/.37)*
        smooth((.68-Math.abs(axis.x))/.39);
      // The sagittal fold only carries pressure when the thigh is
      // facing the trunk. Leave wide splits to the pelvic bridge.
      const deep=frames ? (1-outward)*smooth((axis.y-.18)/.34)*smooth((.34-Math.abs(axis.x))/.25)*smooth((axis.z-.065)/.192) : 0;
      const bend=frames ? load*smooth((axis.z-.34)/.60)*smooth((.51-Math.abs(axis.x))/.22) : 0;
      if(frames)bone.fold=Math.max(bend,deep,outward);
      if(!load&&!deep)continue;
      normal.set(0,axis.z,-axis.y).normalize();
      world.copy(normal).applyQuaternion(rot);
      ceiling.fill(-Infinity);
      surface.fill(-Infinity);
      for(const n of belly) {
        n.inRange=sample(n,hip);
        if(n.inRange)stamp(n,ceiling,-n.depth);
      }
      for(const n of nodes) {
        n.amount=0;
        n.inRange=n.weight>0 && sample(n,hip);
        if(!n.inRange)continue;
        const loss=Math.max(0,n.radius-n.depth);
        const free=smooth((p.dot(axis)-.047)/.068);
        n.amount=load*n.weight*free*loss*.90;
        if(n.amount>.000002)stamp(n,surface,n.depth+n.amount);
      }
      for(let pass=0;pass<8;pass++) {
        for(const n of nodes) {
          let sum=0;
          for(const other of n.near)sum+=other.amount;
          n.next=n.inRange ? n.amount*.25+.75*sum/Math.max(1,n.near.length) : 0;
        }
        for(const n of nodes)n.amount=n.next;
      }
      // Split compression between the thigh and lower abdomen. Short
      // clearances consume the proposed expansion first.
      for(const n of nodes)if(n.amount>.000002) {
        const d=pressure(n,ceiling,n.depth+n.amount);
        const amount=n.amount-Math.min(n.amount,.92*d);
        if(amount>.000002)displace(n,amount);
        if(d>0)report.contacts++;
      }
      for(const n of belly)if(n.inRange) {
        const d=pressure(n,surface,-n.depth);
        const amount=n.weight*load*.004*Math.tanh(d/.021);
        if(amount>.000002)displace(n,amount);
        report.abdomenMm=Math.max(report.abdomenMm,amount*1000);
      }
      // Like the inner elbow, use one moving plane for both banks of
      // the fold. The asymmetry of the abdomen and thigh tilts the plane
      // towards the femur. Round its intersection with the thigh cap
      // (all distances in metres). Keep a residual gap on either bank.
      if(!frames || (!bend&&!deep))continue;
      const slope=.53-.48*axis.y, open=1-smooth((axis.y+.56)/.50);
      for(const n of side.fold){
        if(!deep && !n.weight)continue;
        sample(n,hip);
        const along=(n.v-5)*pitch;
        const lateral=Math.abs(p.x);
        const width=smooth((.087-lateral)/.066);
        const depth=smooth((n.depth+.027)/.051)*smooth((.129-n.depth)/.043);
        const reach=smooth((.213-along)/.052)*smooth((along-.005)/.042);
        const curvature=16.5-8.5*smooth((along-.120)/.046);
        const cap=.090-.0076*Math.tanh((along-.160)/.055)**2-curvature*lateral*lateral;
        const seam=.079+slope*(along-.080);
        const shape=.5*(seam+cap-Math.hypot(seam-cap,.007));
        // Before contact, let the abdomen move freely.
        const pull=1-open*smooth((n.depth-shape)/.012);
        const gap=shape-n.depth;
        // Bound inward travel on the abdominal bank, especially when
        // the torso is also bent or twisted over the raised thigh.
        const travel=gap>0 ? gap : .008*Math.tanh(gap/.008);
        let amount=.93*pull*bend*n.weight*width*depth*reach*travel;
        if(deep) {
          // For an acute fold, bisect the angle between the femur and
          // the upright pelvis in sagittal section (half-angle tangent).
          // Offset the two banks continuously across the shared skin.
          const plane=along*axis.z/(1+axis.y)+.0025*Math.tanh((n.y-.903)/.023);
          const front=smooth((n.depth+.077)/.080);
          const range=smooth((along-.013)/.050)*smooth((.35-along)/.09);
          const bank=smooth((n.y-.85)/.065);
          const outer=.090-8*lateral*lateral-.014*smooth((along-.16)/.16);
          const thigh=.5*(plane+outer-Math.hypot(plane-outer,.012));
          const target=thigh+bank*(plane-thigh);
          const delta=target-n.depth;
          const limit=delta<0 ? .069-.058*bank : .069;
          const response=limit*Math.tanh(delta/limit);
          amount+=(response*n.wide*front*range*width-amount)*deep;
        }
        if(Math.abs(amount)>.000002)displace(n,amount);
      }
    }
    report.moved=moved.length;
    if(moved.length)pos.needsUpdate=true;
  }
  function setEnabled(){restore();report=stats();}
  return {restore,update,setEnabled,get report(){return report;}};
}
