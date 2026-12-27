import * as T from 'three';
import { ART_NOISE, OL2, smoothNormalsDual } from './toon-r6.js';
import { artIndex } from './art-catalog.js';
import { muscleSheet } from './next06-strokes.js';

const art=artIndex('court-ink');
const light=new T.Vector3(-.70,.84,.38);
const shade=['#76411a','#433633','#282039','#151923'];

const vertexShader=/* glsl */`
  #include <common>
  #include <skinning_pars_vertex>
  attribute vec3 toonN;
  varying vec3 vBind, vN;
  varying vec2 vUV;
  void main(){
    vBind=position;
    vUV=uv;
    vec3 objectNormal=toonN;
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    vN=normalize(transformedNormal);
    #include <begin_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
  }
`;

const fragmentShader=/* glsl */`
  uniform vec3 uLight, uColor, uShade;
  varying vec3 vBind, vN;
  varying vec2 vUV;
  #ifdef FABRIC_MAP
    uniform sampler2D uMap;
  #endif
  #ifdef ATHLETE_06
    uniform sampler2D frontLines, backLines;
  #endif
  ${ART_NOISE}
  void main(){
    vec3 alb=uColor, shc=uShade;
    #ifdef FABRIC_MAP
      alb=texture2D(uMap,vUV).rgb;
      shc=alb*vec3(.59,.53,.74);
    #endif
    shc=mix(shc,alb*vec3(.78,.64,.70),.55);
    vec3 n=normalize(vN);
    if(!gl_FrontFacing)n=-n;
    float nl=dot(n,normalize(uLight));
    vec3 lit=printColor(alb,shc,n,n,vec3(0.,0.,1.),nl,vBind,vec3(1.),vec3(1.),vec3(0.,1.,0.),vec3(0.),vec2(0.),REGION);
    #ifdef ATHLETE_06
      // The arms, legs and trunk have different depths in the original A pose.
      vec3 mm=vBind*1000.;
      vec2 st=(mm.xy+vec2(512.,-94.))/vec2(1024.,1536.);
      float arm=smoothstep(171.,226.,abs(mm.x));
      float split=mix(5.,mix(-61.,-14.,smoothstep(1270.,1480.,mm.y)),arm);
      split=mix(mix(-60.,-20.,smoothstep(432.,655.,mm.y)),split,smoothstep(710.,800.,mm.y));
      float facing=smoothstep(split-6.,split+14.,mm.z);
      vec2 mask=mix(texture2D(backLines,st).rg,texture2D(frontLines,st).rg,facing);
      // Keep the lit chest open. Lighter, interrupted lines recede in the
      // shaded planes, including when the user has changed the skin colour.
      float torso=(1.-smoothstep(1532.,1590.,mm.y))*smoothstep(960.,1080.,mm.y);
      lit-=torso*max(vec3(0.),lit-alb*vec3(1.055,1.1,1.)-.009)*.61;
      float key=smoothstep(.70,1.04,dot(lit,alb)/max(.001,dot(alb,alb)));
      vec3 warm=alb*vec3(.635,.442,.53)+vec3(.024,.009,.005);
      vec3 under=lit*vec3(.828,.702,.79);
      lit=mix(lit,mix(under,min(lit,warm),key),mask.g);
      vec3 ink=lit*vec3(.287,.183,.50)+vec3(.047,.017,.009);
      float brush=(1.-pow(1.-clamp(mask.r,0.,1.),1.63))*(.50+.50*key)*(1.-.63*mask.g);
      lit=mix(lit,min(lit,ink),brush);
    #endif
    gl_FragColor=vec4(lit,1.);
    #include <colorspace_fragment>
  }
`;

function smoothBody(geo) {
  // Compute broader cel lighting across the torso only. Restore the original
  // normals for picking, outlines and switching back to the original material.
  const {normal,position}=geo.attributes;
  geo.setAttribute('normal',normal.clone());
  const fine=smoothNormalsDual(geo,1,3);
  const wide=smoothNormalsDual(geo,1,17);
  geo.setAttribute('normal',normal);
  for(let i=0;i<position.count;i++){
    const y=position.getY(i),x=Math.abs(position.getX(i));
    const amount=T.MathUtils.smoothstep(y,.94,1.16)
      *(1-T.MathUtils.smoothstep(y,1.49,1.59))
      *(1-T.MathUtils.smoothstep(x,.152,.26));
    for(let j=i*3;j<i*3+3;j++)fine[j]+=(wide[j]-fine[j])*amount;
  }
  return new T.BufferAttribute(fine,3);
}

export function create06Ink(root,toonCtrl){
  const entries=[],meshes=[];
  // Two pixels per mm keeps a tapered 2 mm ink stroke legible at 4K.
  const front=muscleSheet(false,2),back=muscleSheet(true,2);
  root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    const geo=mesh.geometry,orig=mesh.material,name=orig.name;
    const body=name==='Body',eye=name.startsWith('Eye '),shoe=name==='Suede 04';
    const region=body||eye?0:shoe?3:2;
    const {position,normal}=geo.attributes,n=position.count;
    const weights=new Float32Array(4*n),lines=new Float32Array(n);
    for(let i=0;i<n;i++){
      const x=Math.abs(position.getX(i)),y=position.getY(i);
      weights[4*i+region]=1;
      const bodyWeight=y>1.59 ? .81 : x>.56 && y<1.24 ? .53 : 1;
      const weight=eye ? .18 : body ? bodyWeight : shoe ? .77 : .92;
      lines[i]=weight*.0044/Math.max(OL2.frac,1e-6);
    }
    geo.setAttribute('toonW',new T.BufferAttribute(weights,4));
    geo.setAttribute('olW',new T.BufferAttribute(lines,1));
    geo.setAttribute('toonN',body?smoothBody(geo):normal);
    const ink=eye ? new T.MeshBasicMaterial({side:orig.side}) : new T.ShaderMaterial({
      name:'Next 06 · court-ink',side:orig.side,vertexShader,fragmentShader,
      defines:{ART_STYLE:art,REGION:region,...(body?{ATHLETE_06:1}:{}),...(orig.map?{FABRIC_MAP:1}:{})},
      uniforms:{
        uLight:{value:light},uColor:{value:orig.color},uShade:{value:new T.Color(shade[region])},
        ...(orig.map?{uMap:{value:orig.map}}:{}),
        ...(body?{frontLines:{value:front},backLines:{value:back}}:{}),
      },
    });
    entries.push({mesh,orig,ink,eye});
    meshes.push(mesh);
  });
  let active=false;
  function restoreMaterials(){
    for(const {mesh,orig} of entries)mesh.material=orig;
  }
  function apply(enabled,look){
    if(enabled!==active){
      toonCtrl?.setGuestOutline(enabled?{meshes,art,shade,light}:null);
      active=enabled;
    }
    if(!enabled)return;
    for(const {mesh,orig,ink,eye} of entries){
      if(eye)ink.color.set(orig.name==='Eye white' && look.eyes!=='closed'?'#fffcf3':'#21191f');
      else if(ink.uniforms.uMap)ink.uniforms.uMap.value=orig.map;
      mesh.material=ink;
    }
  }
  function dispose(){
    restoreMaterials();
    if(active)toonCtrl?.setGuestOutline(null);
    for(const {ink} of entries)ink.dispose();
    front.dispose();back.dispose();
  }
  return {apply,restoreMaterials,dispose};
}
