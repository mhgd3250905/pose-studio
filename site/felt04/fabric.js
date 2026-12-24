import * as T from 'three';

// Each channel has a different job: curved tufts, their height and a finer
// yarn. Wrap every stroke at the tile edges for seamless projection.
function nap() {
  const c=document.createElement('canvas');
  c.width=c.height=512;
  const g=c.getContext('2d');
  let seed=12371;
  const rand=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const bytes=new Uint8Array(512*512*4).fill(255);
  for(let band=0;band<3;band++){
    g.fillStyle='#505050';g.fillRect(0,0,512,512);g.lineCap='round';
    const scale=[1.25,2.8,.64][band];
    for(let i=0;i<45000/(scale*scale);i++){
      const x=rand()*512,y=rand()*512,a=rand()*Math.PI*2;
      const l=(4+rand()*15)*scale, dx=l*Math.cos(a),dy=l*Math.sin(a),k=rand()-.5;
      g.lineWidth=(.7+rand()*2)*scale;
      g.strokeStyle=rand()<.57?'rgba(255,255,255,.49)':'rgba(0,0,0,.43)';
      for(const ox of [0,x<64?512:-512])for(const oy of [0,y<64?512:-512]){
        if((ox&&x>=64&&x<448)||(oy&&y>=64&&y<448))continue;
        const u=x+ox,v=y+oy;
        g.beginPath(); g.moveTo(u,v);
        g.quadraticCurveTo(u+dx*.5+dy*k,v+dy*.5-dx*k,u+dx,v+dy);
        g.stroke();
      }
    }
    const px=g.getImageData(0,0,512,512).data;
    for(let i=0;i<bytes.length;i+=4)bytes[i+band]=px[i];
  }
  const tile=new T.DataTexture(bytes,512,512);
  tile.wrapS=tile.wrapT=T.RepeatWrapping;
  tile.generateMipmaps=true;tile.magFilter=T.LinearFilter;
  tile.minFilter=T.LinearMipmapLinearFilter;tile.needsUpdate=true;
  return tile;
}
const wool=nap();
const layers=8;
export function fabric(hex, fuzz=1, deforming=false, loft=0) {
  const mat=new T.MeshStandardMaterial({color:hex,roughness:1});
  mat.defines={};
  if(deforming)mat.defines.FELT_SPINE=1;
  if(loft)mat.defines.NAP_LAYERS=layers;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.woolTex={value:wool};
    shader.uniforms.amount={value:fuzz};
    shader.uniforms.loft={value:loft};
    shader.vertexShader=`varying vec3 woolP,woolN;
      varying float layer;
      uniform float loft;
      #ifdef FELT_SPINE
        attribute vec3 restP,restN;
      #endif
    `+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      #ifdef FELT_SPINE
        woolP=restP; woolN=restN;
      #else
        woolP=position*vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz));
        woolN=normal;
      #endif
      layer=0.;
      #ifdef NAP_LAYERS
        layer=float(gl_InstanceID+1)/float(NAP_LAYERS);
        transformed+=normal*loft*layer;
      #endif
    `);
    shader.fragmentShader='varying vec3 woolP,woolN; varying float layer; uniform sampler2D woolTex; uniform float amount;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec3 mixW=pow(abs(woolN),vec3(5.));
        mixW/=max(dot(mixW,vec3(1.)),.00001);
        vec3 u=woolP*2.14;
        // A small bias along the nap bends the tufts between layers.
        u+=layer*vec3(.002,-.007,.0025);
        vec3 nap=mixW.x*texture2D(woolTex,u.yz,-.75).rgb+
                 mixW.y*texture2D(woolTex,u.xz,-.75).rgb+
                 mixW.z*texture2D(woolTex,u.xy,-.75).rgb;
        float pile=dot(nap-.5,vec3(.45,.26,.29));
        #ifdef NAP_LAYERS
          float h=dot(nap,vec3(.49,.25,.26));
          if(h<.27+.49*layer)discard;
        #endif
        diffuseColor.rgb*=1.+amount*pile*.40;`)
        .replace('#include <opaque_fragment>',`
          float velvet=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.7);
          outgoingLight+=amount*(.02+sqrt(diffuseColor.rgb)*.21)*velvet*(1.+pile);
          outgoingLight+=amount*max(pile,0.)*.023;
          #ifdef NAP_LAYERS
            outgoingLight+=layer*(.045*sqrt(diffuseColor.rgb)+.024*velvet);
          #endif
          #include <opaque_fragment>`);
  };
  return mat;
}

// Shells share the live positions and normals. They are visual only, so the
// picker and support solver keep a single copy of each garment surface.
export function fleece(mesh,thickness){
  const src=mesh.geometry;
  const geo=new T.InstancedBufferGeometry();
  geo.index=src.index;
  for(const [name,attr] of Object.entries(src.attributes))geo.setAttribute(name,attr);
  geo.instanceCount=layers;
  const mat=fabric(mesh.material.color,1.1,!!src.attributes.restP,thickness);
  mat.vertexColors=mesh.material.vertexColors;
  const cover=new T.Mesh(geo,mat);
  cover.name='Felt04.Pile';
  cover.userData.feltPile=true;
  cover.frustumCulled=false;
  cover.receiveShadow=true;
  mesh.add(cover);
}

// Individual downy fibres extend past the denser nap. Store the barycentric
// roots for flexible surfaces, avoiding a new distribution on every pose.
export function flock(mesh,density=37000,length=.005) {
  const {position:p,normal:n}=mesh.geometry.attributes,idx=mesh.geometry.index;
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),w=a.clone();
  const roots=[],tips=[];
  let seed=137;
  const rand=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  for(let t=0;t<(idx?.count??p.count);t+=3){
    const i=idx?idx.getX(t):t,j=idx?idx.getX(t+1):t+1,k=idx?idx.getX(t+2):t+2;
    a.fromBufferAttribute(p,i); b.fromBufferAttribute(p,j).sub(a); c.fromBufferAttribute(p,k).sub(a);
    const count=Math.floor(rand()+density*.5*w.crossVectors(b,c).length());
    for(let z=0;z<count;z++){
      let u=rand(),q=rand();
      if(u+q>1){u=1-u;q=1-q;}
      const l=length*(.34+rand()**2);
      roots.push(i,j,k,1-u-q,u,q,l,(rand()-.5)*length,(rand()-.5)*length,(rand()-.5)*length);
      tips.push(0,0,0,0,0,0);
    }
  }
  const g=new T.BufferGeometry(),pos=new T.Float32BufferAttribute(tips,3);
  g.setAttribute('position',pos);
  const line=new T.LineSegments(g,new T.LineBasicMaterial({color:mesh.material.color.clone().lerp(new T.Color(0xffebd2),.17),transparent:true,opacity:.23,depthWrite:false}));
  line.frustumCulled=false;
  mesh.add(line);
  function update(){
    const P=p.array,N=n.array,A=pos.array;
    for(let r=0,s=0;r<roots.length;r+=10,s+=6){
      const i=roots[r]*3,j=roots[r+1]*3,k=roots[r+2]*3,x=roots[r+3],y=roots[r+4],z=roots[r+5];
      for(let m=0;m<3;m++){
        A[s+m]=P[i+m]*x+P[j+m]*y+P[k+m]*z;
        A[s+m+3]=A[s+m]+(N[i+m]*x+N[j+m]*y+N[k+m]*z)*roots[r+6]+roots[r+7+m];
      }
    }
    pos.needsUpdate=true;
  }
  update();
  return update;
}
