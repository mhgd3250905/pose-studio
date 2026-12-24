import * as T from '../vendor/three.module.min.js';

// Give the two caps the same light field. Each bone stores a rest pivot,
// the local tangent through the hinge, its parent, and a falloff radius.
export function jointLight(rig,uniforms){
  const pivots=rig.joints.map(()=>new T.Vector4(0,0,0,0));
  const directions=rig.joints.map(()=>new T.Vector4(0,0,0,0));
  const nearby=new Map();
  function add(j,r,axis){
    const p=j.rest;
    pivots[j.index].set(p.x,p.y,p.z,r);
    axis.normalize();
    directions[j.index].set(axis.x,axis.y,axis.z,j.parent.index);
    for(const key of [j.id,j.parent.id]){
      if(!nearby.has(key))nearby.set(key,[]);
      nearby.get(key).push(j.index);
    }
  }
  for(const s of rig.sides){
    add(s.elbow,36,s.wrist.rest.clone().sub(s.upper.rest));
    add(s.knee,53,s.heel.rest.clone().sub(s.thigh.rest));
  }
  uniforms.pivot04={value:pivots};uniforms.tangent04={value:directions};
  return (g,pile=false)=>{
    const joints=nearby.get(g.userData.bone)||[];
    const p=g.attributes[pile?'anchor':'position'];
    const ids=new Uint8Array(p.count);
    for(let i=0;i<p.count;i++){
      let d=Infinity;
      for(const id of joints){
        const v=pivots[id];
        const score=((p.getX(i)-v.x)**2+(p.getY(i)-v.y)**2+(p.getZ(i)-v.z)**2)/(v.w*v.w);
        if(score<d){d=score;ids[i]=id;}
      }
    }
    const Attribute=pile?T.InstancedBufferAttribute:T.BufferAttribute;
    g.setAttribute('hinge04',new Attribute(ids,1));
  };
}

export const lightSource=count=>`
  attribute float hinge04;
  uniform vec4 pivot04[${count}], tangent04[${count}];
  vec3 light04(vec3 p,vec3 n){
    if(hinge04<.5)return n;
    int i=int(hinge04);
    vec4 pivot=pivot04[i],axis=tangent04[i];
    vec3 v=p-move04(pivot.xyz,real04[i],dual04[i]);
    if(dot(v,v)>4.*pivot.w*pivot.w)return n;
    vec3 a=-turn04(real04[int(axis.w)],axis.xyz),b=turn04(real04[i],axis.xyz);
    float u=max(0.,dot(v,a)),w=max(0.,dot(v,b));
    float k=smoothstep(-.45,.45,(w-u)/pivot.w);
    vec3 radial=v-mix(u*a,w*b,k);
    vec3 target=radial*inversesqrt(max(.001,dot(radial,radial)));
    float nearRing=1.-smoothstep(.08,.94,abs(w-u)/pivot.w);
    float nearPivot=1.-smoothstep(1.1,1.85,length(v)/pivot.w);
    float facing=smoothstep(-.38,.34,dot(n,target));
    return normalize(mix(n,target,.96*nearRing*nearPivot*facing));
  }
`;
