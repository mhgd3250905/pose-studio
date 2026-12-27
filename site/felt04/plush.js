import * as T from '../vendor/three.module.min.js';

// All modes use the same envelope. On the arm the roots are 45% of the
// way out from the bone. Towards the palm the pile becomes short felt.
const vertex=`
attribute vec3 tint;
uniform float bend;
uniform float section;
uniform bool clay;
uniform bool covered;
uniform float fibreLength;
varying vec3 shade;
varying float alpha;
#ifdef PILE
attribute vec3 anchor;
attribute vec3 axis;
attribute vec4 seed;
#endif
void main(){
  #ifdef PILE
  vec3 p=anchor, n=axis;
  float t=position.y;
  #else
  vec3 p=position, n=normal;
  float t=1.;
  #endif
  alpha=1.;
  vec3 tone=tint;
  vec3 N=normalize(normalMatrix*n);
  vec3 point=p;
  float hand=smoothstep(160.,246.,p.x);
  float cuff=step(1.5,section);
  vec3 centre=vec3(section<.5?clamp(p.x,-252.,0.):max(0.,p.x),0.,0.);
  vec3 depth=mix(.55*(p-centre),.86*n,hand);
  depth=mix(depth,.6*n,cuff);
  float thick=1.-hand;
  float bright=1.;
  #ifdef PILE
  float phase=seed.x*6.283;
  vec3 l=normalize(cross(n,abs(n.x)<.85?vec3(1.,0.,0.):vec3(0.,0.,1.)));
  vec3 m=cross(l,n);
  float flow=sin(p.x*.23+p.y*.26)+sin(p.z*.48-p.x*.18)+.65*sin(dot(p,vec3(.64,-.25,.7)));
  vec3 along=cos(phase)*l+sin(phase)*m;
  vec3 across=sin(phase)*l-cos(phase)*m;
  vec3 comb=(vec3(1,0,0)-n.x*n)*(.8+.17*flow)+l*.33*flow;
  float fly=pow(seed.z,12.);
  float len=mix(1.38+1.98*thick,1.62,cuff)*(.64+.64*seed.y+.82*fly);
  if(section>2.5)len*=fibreLength;
  vec3 tip=(.8*along+comb)*len;
  vec3 curl=across*len*(.2+.32*seed.w);
  float lengthBias=(seed.y-.55)*.22+.075*fly+.035*flow;
  float radius;
  #ifdef DOWN
  float u=t;
  tip*=.48;curl*=.4;
  point=p-depth*(1.-u)+n*len*lengthBias*u+tip*u*u+curl*sin(3.14*u);
  vec3 dir=depth+n*len*lengthBias+2.*u*tip+3.14*curl*cos(3.14*u);
  radius=mix(.46,.69,thick)*(.84+.31*seed.w)*(1.-.96*u*u);
  bright=(.57+.45*u)*(.86+.24*seed.w);
  #else
  point=p+n*len*(-.05+(.53+lengthBias+.68*fly)*t-.32*t*t)+tip*t+curl*sin(4.1*t);
  vec3 dir=n*len*(.53+lengthBias+.68*fly-.64*t)+tip+curl*4.1*cos(4.1*t);
  radius=(.047+.048*seed.w+.014*thick)*(1.-.92*t);
  bright=(.75+.68*seed.w)*(.92+.39*t);
  if(section>2.5)radius*=1.33;
  alpha=.77-.42*t;
  #endif
  vec2 projected=(modelViewMatrix*vec4(dir,0.)).xy;
  vec2 offset=vec2(-projected.y,projected.x)/max(length(projected),.0001);
  vec4 world=modelViewMatrix*vec4(point,1.);
  world.xy+=offset*position.x*radius*length(modelViewMatrix[1].xyz);
  gl_Position=projectionMatrix*world;
  #else
  if(!clay)point-=depth;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
  if(!clay)bright=.83;
  #endif
  float edge=pow(1.-abs(N.z),2.);
  vec3 light=normalize(vec3(-.38,.82,.56));
  float soft=clamp(.48+.52*dot(N,light),0.,1.);
  float rim=pow(max(0.,dot(N,normalize(vec3(.38,.88,-.31)))),3.);
  float ao=tone.x;
  vec3 col=mix(vec3(.88,.387,.132),vec3(.95,.255,.115),tone.y*.62);
  if(cuff>.5){col=tone;ao=1.;}
  if(clay)col=vec3(.88,.75,.59);
  if(section<.5&&covered){
    ao*=1.-.43*smoothstep(117.,149.,-p.x);
  }
  if(section<1.5){
    vec3 d=section<.5?vec3(cos(bend),sin(bend),0.):vec3(-cos(bend),sin(bend),0.);
    float gap=length(p-d*max(0.,dot(p,d)))-35.;
    ao*=1.-.34*(1.-smoothstep(0.,24.,gap))*smoothstep(.5,1.8,bend);
  }
  vec3 illumination=vec3(.26,.215,.208)+vec3(1.02,1.,.98)*soft*soft;
  illumination+=vec3(.14,.085,.06)*max(-N.y,0.);
  vec3 velvet=(clay?vec3(.1):vec3(.54,.39,.24))*(.53*edge+rim);
  if(section>2.5)velvet*=.14+.86*sqrt(col);
  shade=(col*illumination+velvet)*bright*vec3(ao,.91*ao+.09*ao*ao,ao*ao*.24+.76*ao);
}`;
const fragment=`
varying vec3 shade;
varying float alpha;
void main(){
  gl_FragColor=vec4(shade,alpha);
  #include <colorspace_fragment>
}`;
function shader(section,uniforms,defines={}){
  return new T.ShaderMaterial({
    vertexShader:vertex,fragmentShader:fragment,defines,side:T.DoubleSide,
    transparent:!!defines.PILE&&!defines.DOWN,forceSinglePass:true,
    uniforms:{...uniforms,section:{value:section}},
  });
}
function pile(g,section,uniforms,down,coverage,dyed,trackRoots){
  const mesh=new T.InstancedBufferGeometry();
  const pts=[],idx=[],parts=down?4:5;
  for(let k=0;k<=parts;k++){
    pts.push(-1,k/parts,0,1,k/parts,0);
    if(k){const i=k*2;idx.push(i-2,i-1,i,i-1,i+1,i);}
  }
  mesh.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  mesh.setIndex(idx);
  let seed=289+section*37+Number(down)*547;
  function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  const index=g.index.array;
  const {position,normal}=g.attributes,color=dyed||g.attributes.color;
  const a=new T.Vector3(),b=a.clone(),c=a.clone();
  const areas=new Float32Array(index.length/3);
  let area=0;
  for(let j=0;j<index.length;j+=3){
    a.fromBufferAttribute(position,index[j]);
    b.fromBufferAttribute(position,index[j+1]).sub(a);
    c.fromBufferAttribute(position,index[j+2]).sub(a);
    area+=b.cross(c).length()*.5;
    areas[j/3]=area;
  }
  const density=coverage??(section===2?1:down?1.65:2.9);
  const count=Math.ceil(area*density);
  const anchor=new Float32Array(3*count),axis=new Float32Array(3*count);
  const tint=new Float32Array(3*count),noise=new Float32Array(4*count);
  // Optional CPU binding for the V4 sculpted garments. Store the source
  // face and barycentric coordinates until the deterministic LOD shuffle.
  const roots=trackRoots ? new Float32Array(count*3) : null;
  // Stratification by triangle area keeps the coverage even as the fingers bend.
  for(let i=0,j=0;i<count;i++){
    const target=(i+rnd())*area/count;
    while(areas[j]<target && j<areas.length-1)j++;
    const u=Math.sqrt(rnd()),v=u*rnd();
    if(roots){roots[3*i]=j;roots[3*i+1]=u;roots[3*i+2]=v;}
    function interp(buffer,out,unit){
      const attr=buffer.array;
      const x=3*index[j*3],y=3*index[j*3+1],z=3*index[j*3+2];
      for(let k=0;k<3;k++)out[3*i+k]=attr[x+k]*(1-u)+attr[y+k]*(u-v)+attr[z+k]*v;
      if(unit)a.fromArray(out,3*i).normalize().toArray(out,3*i);
    }
    interp(position,anchor);interp(normal,axis,true);interp(color,tint);
    for(let k=0;k<4;k++)noise[i*4+k]=rnd();
  }
  for(const [key,array] of Object.entries({anchor,axis,tint,seed:noise}))
    mesh.setAttribute(key,new T.InstancedBufferAttribute(array,key==='seed'?4:3));
  if(roots)mesh.setAttribute('roots04',new T.InstancedBufferAttribute(roots,3));
  mesh.instanceCount=count;
  const result=new T.Mesh(mesh,shader(section,uniforms,down?{PILE:1,DOWN:1}:{PILE:1}));
  result.frustumCulled=false;
  return result;
}
// The same fine curved filaments over a sewn garment with its own backing.
export function surfacePile(m,length,density,trackRoots=false){
  const g=m.geometry,src=g.attributes.color;
  const dye=new T.Float32BufferAttribute(new Float32Array(3*g.attributes.position.count),3);
  const color=new T.Color();
  for(let i=0;i<dye.count;i++){
    if(src&&m.material.vertexColors)color.fromBufferAttribute(src,i);
    else color.setRGB(1,1,1);
    color.multiply(m.material.color);
    dye.setXYZ(i,color.r,color.g,color.b);
  }
  return pile(g,3,{bend:{value:0},clay:{value:false},covered:{value:false},fibreLength:{value:length/1.62}},false,density,dye,trackRoots);
}
export function dress(g,section,uniforms){
  g.setAttribute('tint',g.attributes.color);
  const group=new T.Group();
  group.add(new T.Mesh(g,shader(section,uniforms)));
  if(section!==2)group.add(pile(g,section,uniforms,true));
  group.add(pile(g,section,uniforms,false));
  return group;
}
