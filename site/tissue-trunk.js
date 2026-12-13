// Elastic trunk on the Next 02 waist/rib loops. Linear tetrahedra share the
// centreline and the outer skin. A compliant volume constraint resists bulk
// changes, while neighbouring sectors can exchange pressure. Quasi-static:
// the input is always the present pose, never the previous frame's strain.
import { Vector3, Matrix4 } from 'three';

const sectors = 20, levels = 13, rings = 4*(levels-1)+1, stride = 120;
const count = levels*sectors;
const zeros = n => new Float64Array(n);
const vectors = n => Array.from({length:n}, () => new Vector3());
const smooth = x => (x = Math.min(1,Math.max(0,x)), x*x*(3-2*x));
const report = () => ({cells:0, restMl:0, beforeMl:0, afterMl:0, maxMm:0, strainBefore:0, strainAfter:0});

// Six times the signed volume of one tetrahedron.
function det(a,b,c,d) {
  const x=b.x-a.x, y=b.y-a.y, z=b.z-a.z, u=c.x-a.x, v=c.y-a.y, w=c.z-a.z;
  return (y*w-z*v)*(d.x-a.x)+(z*u-x*w)*(d.y-a.y)+(x*v-y*u)*(d.z-a.z);
}
function wedge(a,b,c,d,e,f) {
  return (det(a,b,c,d)+det(d,b,c,e)+det(d,e,c,f))/6;
}

function cage() {
  return {surface:vectors(count), axis:vectors(levels), volume:zeros(count-sectors)};
}

function measure(c,ref) {
  let total=0, error=0;
  for(let i=0;i<levels-1;i++) for(let k=0;k<sectors;k++) {
    const a=i*sectors+k,b=i*sectors+(k+1)%sectors,p=c.surface;
    const v=wedge(c.axis[i],p[a],p[b],c.axis[i+1],p[a+sectors],p[b+sectors]);
    total+=v;
    c.volume[a]=v;
    if(ref) error+=Math.abs(v-ref.volume[a]);
  }
  return {ml:Math.abs(total)*1e6,error:error*1e6};
}

export function createTrunkTissue({bones,skinned,version=2,segments,watchCollar=false}) {
  const mesh=skinned.filter(m=>!m.userData.wardrobe && !m.userData.__outline)[1];
  const position=mesh.geometry.attributes.position, sk=mesh.skeleton;
  const bind=new Matrix4().multiplyMatrices(bones.pelvis.matrixWorld,sk.boneInverses[sk.bones.indexOf(bones.pelvis)])
    .multiply(mesh.bindMatrix);
  const rest=cage(), live=cage(), work=cage();
  const rows=[], origin=vectors(rings), p=new Vector3(), r=new Vector3();
  // Identify the ring IDs by height. Their storage order changes at the
  // junction between the rib loft and the lower torso.
  const [first,end] = segments?.pelvis ?? [0,position.count];
  for(let i=first;i<end;i++) {
    p.fromBufferAttribute(position,i).applyMatrix4(bind);
    const y=(p.y-.960)/.005,h=Math.round(y);
    if(h<0 || h>=rings || Math.abs(h-y)>.02) continue;
    if(!rows[h]) rows[h]=[];
    rows[h].push(i);
    origin[h].add(r.fromBufferAttribute(position,i));
  }
  for(let h=0;h<rings;h++) {
    if(rows[h]?.length!==stride) throw new Error('Next 02 trunk ring missing at '+(960+5*h)+' mm');
    origin[h].multiplyScalar(1/stride);
  }
  function sample(c,posed) {
    for(let i=0;i<levels;i++) {
      const axis=c.axis[i].set(0,0,0);
      for(let k=0;k<sectors;k++) {
        const j=rows[i*4][k*stride/sectors], v=c.surface[i*sectors+k];
        if(posed) mesh.getVertexPosition(j,v).applyMatrix4(mesh.matrixWorld);
        else v.fromBufferAttribute(position,j).applyMatrix4(bind);
        axis.add(v);
      }
      axis.multiplyScalar(1/sectors);
    }
  }
  sample(rest,false);
  const restMl=measure(rest).ml;
  if(!(restMl>1000) || rest.volume.some(v=>v*rest.volume[0]<=0)) throw new Error('Invalid elastic trunk');
  const saved=zeros(rings*stride*3), alpha=zeros(count), step=zeros(count);
  const last=new Map(), watch=[...(watchCollar?['neck','head']:[]),'spineLower','spineUpper','torso','leftThigh','rightThigh',
    ...['left','right'].flatMap(s=>['Scapula','UpperArm','Forearm','Hand','Shin','Foot'].map(k=>s+k))].map(k=>bones[k]);
  let dirty=false, needed=true, stats=report(), slots=[], lastScapula=0;
  function restore() {
    if(!dirty) return;
    for(let h=1;h<rings-1;h++) for(let k=0;k<stride;k++) {
      const t=3*(h*stride+k);
      position.setXYZ(rows[h][k],saved[t],saved[t+1],saved[t+2]);
    }
    dirty=false;
    position.needsUpdate=true;
  }
  // Remove the elastic layer before the other contact solvers sample or
  // rewrite the surface. Save their new positions just before reapplication.
  function prepare(beforeRestore, force = false) {
    const scapula=version===3 ? bones.torso.userData.scapula03||0 : 0;
    needed=force || scapula!==lastScapula || watch.some(b=>!last.has(b) || !b.quaternion.equals(last.get(b))) ||
      skinned.length!==slots.length || skinned.some((m,i)=>m!==slots[i]);
    if(!needed) return false;
    beforeRestore?.();
    restore();
    lastScapula=scapula;
    for(const b of watch) last.set(b,b.quaternion.clone());
    slots=skinned.slice();
    return true;
  }
  function update() {
    if(!needed) return;
    needed=false;
    stats=report();
    bones.pelvis.updateWorldMatrix(true,true);
    sample(live,true);
    const before=measure(live,rest);
    Object.assign(stats,{cells:rest.volume.length,restMl,beforeMl:before.ml,afterMl:before.ml,
      strainBefore:before.error/restMl,strainAfter:before.error/restMl});
    if(stats.strainBefore<.00001) return;
    // Varying radius couples two adjacent rings. Average the four incident
    // cell pressures, regularise with a surface shear term, and pin both
    // ends. The 10% bound prevents a collapsed wedge from ballooning.
    // With abducted thighs, a compressed pelvic rim can account for nearly
    // all the error. Localize the pressure instead of dilating the ribs.
    let local=0, asymmetry=0;
    if(version===3) {
      const left=p.set(0,-1,0).applyQuaternion(bones.leftThigh.quaternion).x;
      const right=p.set(0,-1,0).applyQuaternion(bones.rightThigh.quaternion).x;
      let lower=0;
      for(let j=0;j<3*sectors;j++) lower+=Math.abs(live.volume[j]-rest.volume[j]);
      const share=lower*1e6/before.error;
      local=smooth((Math.max(left,-right)-.38)/.34)*smooth((share-.70)/.20)*smooth(stats.strainBefore/.004);
      asymmetry=left+right;
    }
    const lowerBand=i=>1-smooth((i-1)/2);
    const bias=i=>(1-local)*smooth(i/3)*smooth((levels-1-i)/3)+local*lowerBand(i);
    alpha.fill(0);
    for(let i=0;i<levels;i++) work.axis[i].copy(live.axis[i]);
    work.volume.set(live.volume);
    for(let pass=0;pass<10;pass++) {
      for(let i=1;i<levels-1;i++) for(let k=0;k<sectors;k++) {
        const j=i*sectors+k, left=i*sectors+(k+sectors-1)%sectors, right=i*sectors+(k+1)%sectors;
        const ref=rest.volume,vol=work.volume;
        const strain=1-.25*(vol[j]/ref[j]+vol[left]/ref[left]+vol[j-sectors]/ref[j-sectors]+vol[left-sectors]/ref[left-sectors]);
        const lap=.25*(alpha[left]+alpha[right]+alpha[j+sectors]+alpha[j-sectors])-alpha[j];
        const mobility=smooth(i/(3-2*local))*smooth((levels-1-i)/3);
        const change=.17*strain+.52*lap-.04*alpha[j];
        step[j]=.10*mobility*Math.tanh((alpha[j]+change)/.10);
      }
      alpha.set(step);
      for(let j=0;j<count;j++) {
        const axis=live.axis[Math.floor(j/sectors)];
        work.surface[j].copy(live.surface[j]).sub(axis).multiplyScalar(1+alpha[j]).add(axis);
      }
      measure(work);
    }
    // Pressure also propagates through the connected core. Estimate the
    // residual with the same capped, deformed cage and solve for a common
    // radial dilation. The end sections remain pinned.
    // A unilateral lift also shifts pressure laterally. Limit this to the
    // two mobile rings nearest the hips and leave the central line alone.
    if(local) for(let j=sectors;j<count-sectors;j++) {
      alpha[j]+=.014*local*asymmetry*rest.surface[j].x/.120*lowerBand(Math.floor(j/sectors));
      const axis=live.axis[Math.floor(j/sectors)];
      work.surface[j].copy(live.surface[j]).sub(axis).multiplyScalar(1+alpha[j]).add(axis);
    }
    let common=0;
    for(let pass=0;pass<(local?5:2);pass++) {
      const volume=measure(work).ml;
      // Smaller pressure support needs a larger gain. Fade the extra
      // iterations in continuously as the load moves to the lower rings.
      const gain=.67/(1-.844*local);
      const correction=Math.max(-.035,Math.min(.035,gain*(1-volume/restMl)))*(pass<2?1:local);
      common+=correction;
      for(let i=1;i<levels-1;i++) for(let k=0;k<sectors;k++) {
        const j=i*sectors+k;
        const extra=common*bias(i);
        work.surface[j].copy(live.surface[j]).sub(live.axis[i]).multiplyScalar(1+alpha[j]+extra).add(live.axis[i]);
      }
    }
    for(let i=1;i<levels-1;i++) for(let k=0;k<sectors;k++) {
      const j=i*sectors+k;
      alpha[j]=Math.max(-.11,Math.min(.11,alpha[j]+common*bias(i)));
    }
    // C1 reconstruction over the 120 skin vertices per ring. The pressure
    // vanishes with the strain, so release restores the exact original pose.
    for(let h=1;h<rings-1;h++) for(let k=0;k<stride;k++) {
      const id=rows[h][k],t=3*(h*stride+k);
      const y=h/4,x=k*sectors/stride,ay=Math.round(y),ax=Math.round(x);
      let delta=0;
      for(let i=-1;i<=1;i++) for(let u=-1;u<=1;u++) {
        const row=ay+i;
        if(row<=0 || row>=levels-1) continue;
        const a=y-ay,b=x-ax;
        const wy = i===0 ? .75-a*a : .5*(.5+i*a)**2;
        const wx = u===0 ? .75-b*b : .5*(.5+u*b)**2;
        delta+=wy*wx*alpha[row*sectors+(ax+u+sectors)%sectors];
      }
      delta*=smooth(h/4)*smooth((rings-1-h)/4);
      p.fromBufferAttribute(position,id).toArray(saved,t);
      r.subVectors(p,origin[h]).multiplyScalar(delta);
      stats.maxMm=Math.max(stats.maxMm,1000*r.length()*bind.elements[0]);
      position.setXYZ(id,p.x+r.x,p.y+r.y,p.z+r.z);
    }
    dirty=true;
    position.needsUpdate=true;
    sample(work,true);
    const after=measure(work,rest);
    stats.afterMl=after.ml;
    stats.strainAfter=after.error/restMl;
  }
  function setEnabled() { restore(); last.clear(); stats=report(); }
  return {prepare,update,setEnabled,get report(){return stats;}};
}
