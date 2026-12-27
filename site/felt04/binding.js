import * as T from 'three';
import {jointLight,lightSource} from './joint-light.js';
import {seatTravel,thighFill,hipFlexion} from './hips.js';
import {createRig,weights} from './articulation.js';

// One deformation for the surface, the shadow caster and each strand root.
// Dual quaternions preserve cross sections under twist. Blend in a little
// linear skinning where limbs fold so the inner side can compress.
function shaderSource(rig,split,hips,segmented,corrective){
  const count=rig.joints.length;
  return `${split?'#define SPLIT_SHOULDER':''}
    ${hips?'#define SPLIT_HIP':''}
    attribute vec3 joints04;
    attribute vec2 blend04;
    uniform vec4 real04[${count}], dual04[${count}];
    vec3 turn04(vec4 r,vec3 v){
      return v+2.*cross(r.xyz,r.w*v+cross(r.xyz,v));
    }
    vec3 displace04(vec4 r,vec4 d){
      return 2.*(r.w*d.xyz-d.w*r.xyz+cross(r.xyz,d.xyz));
    }
    vec3 move04(vec3 p,vec4 r,vec4 d){
      return turn04(r,p)+displace04(r,d);
    }
    ${segmented?lightSource(count):''}
    #ifdef SPLIT_HIP
    uniform vec3 seatLeft04,seatRight04;
    uniform vec3 fillLeft04,fillRight04;
    uniform vec2 flex04;
    // Recess just the lower arc into the overlap in deep hip flexion.
    // Keep the two sides independent and continuous through the centre.
    void tuck04(inout vec3 point,inout vec3 normal){
      float t=clamp((point.x+55.)/110.,0.,1.);
      float flex=mix(flex04.y,flex04.x,t*t*(3.-2.*t));
      if(flex==0.)return;
      vec2 radius=vec2(65.,63.);
      vec2 v=(point.yz-vec2(803.,-26.))/radius;
      float amount=12.5*exp(-dot(v,v));
      float rise=amount*flex;
      vec3 gradient=vec3(amount*(flex04.x-flex04.y)*6.*t*(1.-t)/110.,-2.*rise*v/radius);
      point.y+=rise;
      normal=normalize(normal-gradient*normal.y/(1.+gradient.y));
    }
    // Taper the thigh's own rounded cap into the lower pelvic contour.
    // No vertex crosses to the opposite leg or borrows pelvis weights.
    void thigh04(inout vec3 point,inout vec3 normal){
      float side=sign(point.x);
      vec3 fill=side>0.?fillLeft04:fillRight04;
      if(fill.z==0.)return;
      vec3 dir=vec3(fill.x,0.,fill.y);
      float height=dot(point-vec3(side*85.,910.,-8.),dir);
      float t=clamp((height-8.)/66.,0.,1.);
      float s=910.-point.y;
      float radius=fill.z*exp(-.005*s-s*s/13500.);
      float offset=radius*t*t*(3.-2.*t);
      vec3 slope=dir*radius*6.*t*(1.-t)/66.;
      slope.y+=offset*(.005+2.*s/13500.);
      point+=dir*offset;
      normal=normalize(normal-slope*dot(normal,dir)/(1.+dot(slope,dir)));
    }
    // A compact falloff keeps the top rim, centre and front anchored.
    // Apply the inverse-transpose of this displacement to the fibre axis.
    void follow04(inout vec3 point,inout vec3 normal){
      float side=sign(point.x);
      vec3 travel=side>0.?seatLeft04:seatRight04;
      vec3 radius=vec3(83.,126.,91.);
      vec3 v=(point-vec3(side*80.,858.,-95.))/radius;
      float w=max(0.,1.-dot(v,v));
      vec3 gradient=-4.*w*v/radius;
      point+=w*w*travel;
      normal=normalize(normal-gradient*dot(normal,travel)/(1.+dot(gradient,travel)));
    }
    // Approximate the two surfaces in their own bone frames. Only the
    // lighting normal and the fibre direction use this soft intersection.
    vec3 local04(vec3 p,vec4 q,vec4 d){
      return turn04(vec4(-q.xyz,q.w),p-displace04(q,d));
    }
    vec4 lobe04(vec3 v,vec3 radii,vec4 q){
      vec3 u=v/radii;
      vec3 gradient=u/radii;
      vec3 normal=gradient*inversesqrt(max(dot(gradient,gradient),1.e-12));
      return vec4(turn04(q,normal),(length(u)-1.)*radii.y);
    }
    vec4 combine04(vec4 a,vec4 b,float k){
      float f=clamp(.5+.5*(a.w-b.w)/k,0.,1.);
      vec4 c=mix(a,b,f); c.w-=k*f*(1.-f);
      return c;
    }
    vec4 leg04(vec3 p,int id,float side){
      vec4 q=real04[id];
      vec3 v=local04(p,q,dual04[id])-vec3(side*85.,909.,-8.);
      float along=clamp(-v.y,0.,180.);
      v+=vec3(-side*.052,1.,-.066)*along;
      return lobe04(v,vec3(78.,83.,92.),q);
    }
    vec3 hipNap04(vec3 p,vec3 n){
      const int id=${rig.byName.pelvis.index};
      vec4 q=real04[id];
      vec3 v=local04(p,q,dual04[id]);
      vec4 mid=lobe04(vec3(v.x,min(v.y-914.,0.),v.z+9.),vec3(148.,111.,98.),q);
      vec3 seat=vec3(73.,904.,-11.),radii=vec3(89.,98.,103.);
      vec4 side=combine04(lobe04(v-seat,radii,q),
                          lobe04(v-seat*vec3(-1.,1.,1.),radii,q),16.);
      vec4 trunk=combine04(mid,side,35.);
      ${segmented?`float apron=(1.-smoothstep(865.,994.,v.y))*smoothstep(-9.,63.,v.z);
      trunk.w+=apron*(12.+14.*smoothstep(4.,62.,abs(v.x)))*(1.-smoothstep(112.,152.,abs(v.x)));`:''}
      vec4 legs=combine04(leg04(p,${rig.sides[1].thigh.index},1.),
                          leg04(p,${rig.sides[0].thigh.index},-1.),15.);
      float weight=1.-smoothstep(${segmented?'29.,76.':'18.,61.'},abs(trunk.w-legs.w));
      vec3 gradient=combine04(trunk,legs,46.).xyz;
      vec3 nap=gradient*inversesqrt(max(dot(gradient,gradient),1.e-8));
      return normalize(mix(n,nap,weight*smoothstep(-.25,.26,dot(n,nap))));
    }
    #endif
    ${corrective?.source ?? ''}
    void pose04(inout vec3 p,inout vec3 n){
      #ifdef SPLIT_SHOULDER
        vec3 rest=p;
      #endif
      ivec3 id=ivec3(joints04);
      ${corrective?.apply ?? ''}
      vec3 w=vec3(1.-blend04.x-blend04.y,blend04);
      vec4 a=real04[id.x],b=real04[id.y],c=real04[id.z];
      vec4 u=dual04[id.x],v=dual04[id.y],h=dual04[id.z];
      vec4 r=a*w.x+b*w.y+c*w.z;
      float s=inversesqrt(max(dot(r,r),.0001));
      r*=s;
      vec4 d=(u*w.x+v*w.y+h*w.z)*s;
      // The low point of the axilla is far below the shoulder pivot in the
      // standing mesh. Carry it up with abduction to avoid a stretched fan.
      float axilla=0.;
      #ifndef SPLIT_SHOULDER
      if(p.y>1215. && p.y<1410. && abs(p.x)>100.){
        float angle=1.-abs(dot(a,b));
        float amount=smoothstep(.0,.23,angle);
        float lift=4.*w.y*(1.-w.y);
        axilla=lift*smoothstep(1215.,1250.,p.y)*(1.-smoothstep(1320.,1410.,p.y));
        p.y+=amount*axilla*(1396.-p.y)*.31;
      }
      #endif
      #ifdef SPLIT_HIP
        if(id.x==${rig.byName.pelvis.index}&&p.y<985.){
          if(p.z<0.)follow04(p,n);
          ${segmented?'tuck04(p,n);':''}
        }
        if(id.x==${rig.sides[1].thigh.index}||id.x==${rig.sides[0].thigh.index})thigh04(p,n);
      #endif
      vec3 q=move04(p,r,d);
      vec3 linear=w.x*move04(p,a,u)+w.y*move04(p,b,v)+w.z*move04(p,c,h);
      p=mix(q,linear,.19+.61*axilla);
      n=turn04(r,n);
      ${segmented?'n=light04(p,n);':''}
      #ifdef SPLIT_HIP
        if(rest.y>675.&&rest.y<1120.){
          float influence=smoothstep(675.,730.,rest.y)*(1.-smoothstep(1060.,1120.,rest.y));
          n=normalize(mix(n,hipNap04(p,n),influence));
        }
      #endif
      #ifdef SPLIT_SHOULDER
        // Both surfaces use the same local lighting frame at the shoulder.
        // Only normals (including fibre axes) change, never positions.
        if(rest.y>1250. && rest.y<1510. && abs(rest.x)>68.){
          float side=sign(rest.x);
          int index=side>0.?${rig.sides[1].collar.index}:${rig.sides[0].collar.index};
          vec4 collar=real04[index];
          vec3 local=turn04(vec4(-collar.xyz,collar.w),p-displace04(collar,dual04[index]));
          vec3 delta=vec3(local.x*side,local.yz)-vec3(166.,1396.,-8.);
          float blend=(1.-smoothstep(17.,63.,abs(delta.x)))*
                      (1.-smoothstep(57.,96.,abs(delta.y)))*
                      (1.-smoothstep(66.,99.,abs(delta.z)));
          float low=1.-smoothstep(-68.,-14.,delta.y);
          int upper=side>0.?${rig.sides[1].upper.index}:${rig.sides[0].upper.index};
          vec3 axis=turn04(vec4(-collar.xyz,collar.w),
            turn04(real04[upper],vec3(side*.151,-.988,-.042)));
          // Where the arm continues vertically, keep the pile flowing down
          // the cylinder rather than lighting the end of a sphere.
          float along=smoothstep(-14.,42.,sign(axis.y)*delta.y)*axis.y*axis.y;
          float flank=low*(1.-.56*along);
          float slope=delta.y*(1.-(.94-.21*low)*along);
          vec3 nap=vec3(side*(.19+.005*delta.x+.56*flank),slope/58.,delta.z/64.);
          ${corrective?.normal ?? ''}
          vec3 napNormal=turn04(collar,nap*inversesqrt(max(dot(nap,nap),.0001)));
          n=normalize(mix(n,napNormal,blend*smoothstep(-.4,.24,dot(n,napNormal))));
        }
      #endif
    }
  `;
}

export function bindStudy(model, makeLight = jointLight, makeCorrective){
  const rig=createRig();
  const {segmented}=model.userData;
  const corrective=makeCorrective?.(rig);
  const header=shaderSource(rig,model.userData.split,false,segmented,corrective);
  const hipHeader=model.userData.hips?shaderSource(rig,true,true,segmented,corrective):null;
  const uniforms={real04:{value:rig.rotations},dual04:{value:rig.duals}};
  if(corrective)Object.assign(uniforms,corrective.uniforms);
  if(model.userData.hips){
    const left=new T.Vector3(),right=new T.Vector3();
    uniforms.seatLeft04={value:left};
    uniforms.seatRight04={value:right};
    const fillLeft=new T.Vector3(),fillRight=new T.Vector3();
    uniforms.fillLeft04={value:fillLeft};
    uniforms.fillRight04={value:fillRight};
    const flex=new T.Vector2();
    uniforms.flex04={value:flex};
    rig.follow=true;
    rig.updateSeat=()=>{
      const l=rig.byName.leftThigh.bone.quaternion,r=rig.byName.rightThigh.bone.quaternion;
      if(segmented)flex.set(hipFlexion(l),hipFlexion(r));
      thighFill(l,1,fillLeft,flex.x);
      thighFill(r,-1,fillRight,flex.y);
      if(rig.follow){
        seatTravel(rig.byName.leftThigh.bone.quaternion,left);
        seatTravel(rig.byName.rightThigh.bone.quaternion,right);
      }else{
        left.setScalar(0);right.setScalar(0);
      }
    };
  }
  function apply(shader,depth,source){
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=source+shader.vertexShader.replace('void main() {',`void main() {
      vec3 moved04=position, norm04=normal;
      pose04(moved04,norm04);`)
      .replace('#include <begin_vertex>','vec3 transformed=moved04;');
    if(!depth)shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',
      '#include <beginnormal_vertex>\n objectNormal=norm04;');
  }
  const mark=segmented?makeLight(rig,uniforms):null;
  const regularKey=model.userData.split?'felt04-split':'felt04-dq';
  for(const body of model.children){
    const hip=hipHeader&&['leg','core'].includes(body.geometry.userData.part);
    const source=hip?hipHeader:header,key=(hip?'felt04-hips':regularKey)+(segmented?'-all':'');
    const pile=body.children[0];
    weights(rig,body.geometry);
    weights(rig,pile.geometry,true);
    mark?.(body.geometry);mark?.(pile.geometry,true);
    body.frustumCulled=false;
    const before=body.material.onBeforeCompile;
    body.material.onBeforeCompile=shader=>{before(shader);apply(shader,false,source);};
    body.material.customProgramCacheKey=()=>key;
    body.material.needsUpdate=true;
    body.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
    body.customDepthMaterial.onBeforeCompile=shader=>apply(shader,true,source);
    body.customDepthMaterial.customProgramCacheKey=()=>key;
    Object.assign(pile.material.uniforms,uniforms);
    pile.material.vertexShader=source+pile.material.vertexShader.replace(
      'vec3 p=anchor, n=axis;', 'vec3 p=anchor, n=axis; pose04(p,n);');
    pile.material.needsUpdate=true;
  }
  rig.setPile=visible=>{
    for(const body of model.children)body.children[0].visible=visible;
  };
  return rig;
}
