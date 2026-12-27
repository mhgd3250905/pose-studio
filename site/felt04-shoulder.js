// The shoulder socket stays on the collar. When the arm rises, the opposite
// pole of its rounded end must roll into that socket instead of sticking out.
// Compute a displacement in humerus rest coordinates, leaving pivots/IK intact.
import { Vector3, Quaternion, MathUtils } from './vendor/three.module.min.js';

const axis = new Vector3(40,-262,-11).normalize();
const low = -36, high = 94;
export function shoulderShader04(rig) {
  const [right,left] = rig.sides;
  const uniforms = { rollL04:{value:new Vector3()}, rollR04:{value:new Vector3()} };
  uniforms.reach04 = {value:new Vector3()};
  const inv = new Quaternion(), dir = new Vector3();
  rig.updateShoulders = () => {
    for (const {upper,sign} of rig.sides) {
      const q=upper.bone.quaternion;
      dir.set(axis.x*sign,axis.y,axis.z).applyQuaternion(q);
      const lift=MathUtils.smoothstep(dir.y,0.12,0.96);
      const reach=MathUtils.smoothstep(dir.z,0.2,0.95);
      uniforms.reach04.value[sign>0 ? 'x' : 'y'] = reach;
      const amount=32*lift + 36*reach*(1-lift);
      const roll = sign>0 ? uniforms.rollL04 : uniforms.rollR04;
      roll.value.set(-sign*amount,4*reach,4*reach).applyQuaternion(inv.copy(q).invert());
    }
  };
  rig.shoulderRoll = uniforms;
  return { uniforms,
    source:`uniform vec3 rollL04,rollR04,reach04;
    void socket04(inout vec3 p,inout vec3 n){
      float side=sign(p.x);
      float reach=side>0.?reach04.x:reach04.y;
      vec3 radius=vec3(105.,107.,116.);
      vec3 v=(p-vec3(side*198.,1378.,-30.))/radius;
      float w=max(0.,1.-dot(v,v));
      vec3 shift=vec3(-side*5.,2.,4.)*reach;
      p+=shift*w*w;
      vec3 gradient=-4.*w*v/radius;
      n=normalize(n-gradient*dot(n,shift)/(1.+dot(gradient,shift)));
    }
    void roll04(inout vec3 p,inout vec3 n,float side,vec3 shift){
      vec3 dir=normalize(vec3(side*40.,-262.,-11.));
      float h=dot(p-vec3(side*180.,1396.,-8.),dir);
      float t=clamp((h-(${low}.))/${high-low}.,0.,1.);
      p+=shift*(1.-t*t*(3.-2.*t));
      // Inverse transpose of the shear, for lighting and strand normals.
      vec3 gradient=dir*(-6.*t*(1.-t)/${high-low}.);
      n=normalize(n-gradient*dot(n,shift)/(1.+dot(gradient,shift)));
    }`,
    // Beyond the socket blend, preserve the underside of a reaching arm.
    normal:`float reach=side>0.?reach04.x:reach04.y;
      float alongReach=dot(vec3(delta.x*side,delta.yz),axis);
      blend*=1.-reach*smoothstep(18.,83.,alongReach);
    `,
    apply:`if (id.x==${left.upper.index}) roll04(p,n,1.,rollL04);
           if (id.x==${right.upper.index}) roll04(p,n,-1.,rollR04);
           if (id.x==${rig.byName.chest.index} && p.y>1270.) socket04(p,n);`,
  };
}

export function correctShoulder04(p,rig,id) {
  if (!rig.shoulderRoll) return;
  if (id===rig.byName.chest.index) {
    const side=Math.sign(p.x);
    const reach=side>0 ? rig.shoulderRoll.reach04.value.x : rig.shoulderRoll.reach04.value.y;
    const w=Math.max(0,1-((p.x-side*198)/105)**2-((p.y-1378)/107)**2-((p.z+30)/116)**2);
    const k=reach*w*w;
    p.x-=side*5*k; p.y+=2*k; p.z+=4*k;
    return;
  }
  const left=id===rig.byName.leftUpperArm.index, side=left?1:-1;
  const h=(side*p.x-180)*axis.x+(p.y-1396)*axis.y+(p.z+8)*axis.z;
  const shift=left ? rig.shoulderRoll.rollL04 : rig.shoulderRoll.rollR04;
  p.addScaledVector(shift.value,1-MathUtils.smoothstep(h,low,high));
}
