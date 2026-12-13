window.prepare=function(w){
const {THREE:T,wp,agentSampleSequenceTime,renderView,bones}=studioBridge
const h=w*9/16, canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
const g=canvas.getContext('2d'), V=(...a)=>new T.Vector3(...a), scene=new T.Scene(),cam=new T.PerspectiveCamera(46,w/h,.03,1500),r=new T.WebGLRenderer({antialias:true})
r.setSize(w,h)
const {sin,cos,PI,exp,sqrt,atan2}=Math,rad=PI/180
let state=198625
const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
const vertexShader=`
varying vec3 p,N; varying vec3 col;
void main(){
 vec4 world=instanceMatrix*vec4(position,1.);
 col=instanceColor; p=world.xyz;N=normal;
 gl_Position=projectionMatrix*viewMatrix*world;
}`
const frag=`
varying vec3 p,N,col;
float hash(vec2 p){vec3 p3=fract(p.xyx*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
void main(){
 vec3 v=p-cameraPosition;float d=length(v); v/=d;
 vec3 L=normalize(vec3(.61,.32,1.));float sun=max(0.,dot(L,v));
 float sunlit=dot(N,L),warm=smoothstep(.1,.65,sunlit);
 float seed=col.x; float type=col.y;
 float x=p.x*N.z+p.z*N.x;
 float band=smoothstep(-50.,26.,p.y);
 vec3 shadow=mix(vec3(.047,.114,.215),vec3(.27,.46,.60),seed);
 vec3 light=mix(vec3(.75,.45,.33),vec3(1.,.86,.68),seed);
 vec3 wall=mix(shadow,light,warm);
 vec3 c=wall;
 if(type<.1 && abs(N.y)<.5){
  vec2 u=vec2(x/(1.45+floor(seed*4.)*.38),(p.y+seed*5.)/3.55);
  vec2 f=fract(u),ix=floor(u);float tint=hash(ix+seed),slat=hash(vec2(ix.y,seed));
  float sky=smoothstep(-.38,.4,-v.y+.16+sin(1.6*x*.1+seed*13.)*.08);
  vec3 glass=mix(vec3(.038,.115,.208),vec3(.39,.69,.77),sky)*(.68+.43*seed);
  glass+=vec3(.51,.31,.18)*pow(1.-abs(dot(v,N)),3.);
  glass=mix(glass,vec3(1.,.70,.39),pow(max(0.,dot(reflect(v,N),L)),39.));
  glass*=.72+.23*tint+.16*slat;
  if(tint>.94)glass=mix(glass,vec3(1.,.795,.45),.85);
  if(f.y<.11||f.x<.042)glass*=.54;
  if(f.y>.81&&tint<.48)glass*=1.22;
  float mull=seed>.67?.15:.05;
  float strip=seed<.33?.31:.14;
  if(f.y>strip&&f.x>mull)c=glass;
  if(f.y<.045)c*=.48;
  if(mod(ix.y,9.)==1.&&seed<.56&&f.y<.3)c=wall*.5;
  if(mod(ix.x,5.)==1.&&seed>.44&&f.x<.22)c=wall*1.13;
  c=mix(c,wall*.68,smoothstep(125.,320.,d)*.74);
 }else if(type<.1){
  vec2 a=fract(p.xz/3.6);c=vec3(.44,.48,.51)*(.82+seed*.32);if(min(a.x,a.y)<.022)c*=.86;
 }else if(type<.25){c=wall*(.66+N.y*.31);}
 else if(type<.35){c=vec3(1.,.54,.19);}
 else if(type<.45){c=vec3(.94,.99,.99);}
 else if(type<.55){c=vec3(.10,.17,.23);float lane=abs(mod(p.x+1.75,3.5)-1.75);if(lane<.092 && mod(p.z,5.)<2.9)c+=.29;if(abs(p.x)<.13)c=vec3(.94,.59,.19);}
 else c=col;
 c*=mix(.47,1.,band);
 c+=vec3(.19,.084,.031)*pow(sun,8.);
 vec3 fog=mix(vec3(.63,.79,.88),vec3(1.,.83,.68),pow(sun,4.));
 float haze=1.-exp(-d*.0062);
 gl_FragColor=vec4(mix(c,fog,haze),1.);
}`
const cubes=[]
function box(x,y,z,sx,sy,sz,seed,type=0){cubes.push([x,y,z,sx,sy,sz,seed,type])}
const floor=-81
function tower(x,z,sx,sz,top,seed){
 const height=top-floor
 box(x,floor+height/2,z,sx,height,sz,seed)
 box(x,top,z,sx+.38,.62,sz+.38,seed,.2)
 box(x,top+1.7,z,sx*.55,3.4,sz*.43,seed*.75,.2)
 for(let i=-1;i<=1;i++)box(x+i*sx*.17,top+3.85,z,sx*.12,1,sz*.35,.46,.2)
 if(rand()>.52){
 const a=7+rand()*12
 box(x,top+a*.5+3,z,.19,a,.19,.3,.2);box(x,top+a+3,z,.33,.52,.33,1,.3)
 }
 if(Math.abs(x)<80){
 for(let j=-1;j<=1;j+=2){
  box(x+j*sx*.477,top-height*.5,z,sx*.035,height,sz+.55,seed,.2)
  box(x,top-height*.5,z+j*sz*.482,sx+.45,height,.47,seed,.2)
 }
 if(seed>.45)for(let y=top-14;y>floor;y-=17.75)box(x,y,z,sx+.9,.42,sz+.9,seed,.2)
 }
}
const R=36,phi=.512, speed=14,half=R*sin(phi),L=half*2+1.6*speed
function anchor(i){return V(i%2?11:-11,35.7, i*L+half+speed*.69)}
for(let i=-5;i<11;i++){
 for(const side of [-1,1]){
  const A=anchor(i), main=Math.sign(A.x)===side
  tower(side*(main?23:26),A.z,24,24,main?40+rand()*13:rand()*68-36,rand())
  tower(side*(21+rand()*8),A.z+L*.51,18,18,rand()*73-43,rand())
  if(main){
   for(let j of [-1,1])box(A.x,A.y+j*.95,A.z,.38,.13,19,.7,.4)
   box(A.x,A.y,A.z,.44,1.84,1.84,.1,.2)
   box(A.x-side*.22,A.y,A.z,.13,.79,.79,.1,.3)
  }
 }
}
for(let i=-11;i<=17;i++)for(let k=1;k<10;k++)for(let s of [-1,1]){
 let x=s*(28+34*k),z=i*36+rand()*7
 tower(x,z,19+rand()*11,18+rand()*11,rand()*112-47+(rand()>.84?44:0),rand())
}
box(0,floor-2,100,1000,1,1000,.3,.2)
box(0,floor,110,19,.33,850,.5,.5)
for(let z=-200;z<500;z+=8)for(let x of [-6,-2,2,6])if(rand()<.46){
 box(x,floor+.8,z,1.8,1.3,4.2,rand(),[.2,.3,.4][Math.floor(rand()*3)])
 box(x,floor+1.47,z,1.74,.37,2.3,.25,.2)
}
for(let z of [-8,51,113,165,217,273]){
 box(0,-27,z,56,2.7,5,.32,.2)
 box(0,-25.6,z,56,.32,5.2,.2,.3)
 for(let x=-20;x<=20;x+=4)box(x,-26.9,z,.45,2.5,5.12,.77,.2)
}
const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.ShaderMaterial({vertexShader,fragmentShader:frag}),cubes.length)
cubes.forEach(([x,y,z,sx,sy,sz,seed,type],i)=>{
 mesh.setMatrixAt(i,new T.Matrix4().makeScale(sx,sy,sz).setPosition(x,y,z))
 mesh.setColorAt(i,new T.Color(seed,type,0))
})
scene.add(mesh)
const sky=new T.Mesh(new T.SphereGeometry(870,48,24),new T.ShaderMaterial({side:T.BackSide,vertexShader:`
varying vec3 pos; void main(){pos=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,fragmentShader:`
varying vec3 pos;
void main(){vec3 v=normalize(pos-cameraPosition);float s=max(0.,dot(v,normalize(vec3(.61,.32,1.))));
vec3 c=mix(vec3(.96,.89,.78),vec3(.18,.54,.84),smoothstep(-.11,.78,v.y));
c+=vec3(1.,.54,.24)*(.34*pow(s,6.)+.63*pow(s,60.)+smoothstep(.9991,.9993,s));
gl_FragColor=vec4(c,1.);
}`}))
scene.add(sky)
function path(t){
 const i=Math.floor(t/3.8),u=t-i*3.8-1.79,A=anchor(i),m=Math.min(Math.abs(u),1.1),a=m*phi/1.1,air=Math.abs(u)-m
 const x=-(i%2?1:-1)*2.55*cos(u*PI/3.8),y=R*(1-cos(a))+air*(7.848-4.905*air)
 return V(x,y,A.z+Math.sign(u)*(R*sin(a)+speed*air))
}
// Time, azimuth, elevation, distance, vertical FOV, roll, look height, forward framing
const track=[
 [0,-13,17,3.25,48,-5,.24,.32],[.5,-40,3,3.48,46,-8,.37,.41],[1.6,-103,-13,4.7,44,4,.21,.55],[2.65,-124,8,4.1,51,12,.27,.6],
 [3.32,-149,31,4.9,55,6,.13,.42],[4.19,-150,-7,5.4,68,-7,1.24,.28],[4.6,-153,-12,5.6,68,-4,1.45,.26],[5.72,-203,-4,6.2,53,-11,.19,.55],
 [6.6,-237,26,5,47,-5,.05,.41],[7.5,-260,52,5.6,53,6,.05,.32],[8.29,-299,24,4.1,47,13,.26,.26],[9.38,-342,-8,4.07,43,-4,.25,.1],
 [10.36,-389,6,3.8,50,-10,.14,.38],[11.04,-440,12,4.5,46,4,.16,.22],[11.74,-482,32,4.2,54,16,.2,.32],
 [12.48,-519,11,5.1,53,5,.19,.23],[13.26,-574,-11,4.2,46,-14,.23,.32],[14.14,-597,-2,4.9,48,-8,.2,.44],[15.2,-547,19,8.1,57,2,.02,.75]
]
function camera(t){
 let i=0
 while(i<track.length-2&&track[i+1][0]<t)i++
 const a=track[Math.max(0,i-1)],b=track[i],c=track[i+1],d=track[Math.min(track.length-1,i+2)]
 const l=c[0]-b[0],u=(t-b[0])/l
 return b.map((v,k)=>v+(c[k]-v)*u*u*(3-2*u)+l*u*(1-u)*((1-u)*(c[k]-a[k])/(c[0]-a[0])-u*(d[k]-v)/(d[0]-b[0])))
}
const clamp=x=>Math.min(1,Math.max(0,x)),smooth=x=>clamp(x)**2*(3-2*clamp(x))
function project(v){const a=v.clone().project(cam);return [(1+a.x)*w/2,(1-a.y)*h/2,a.z]}
function drawLine(hand,A,u,t){
 const shot=clamp((u-.45)/.24), loose=clamp((u-2.89)/.42), tip=hand.clone().lerp(A,shot)
 const start=hand.clone().lerp(tip,loose**1.45)
 const pts=[]
 for(let j=0;j<=70;j++){
 let f=j/70,p=start.clone().lerp(tip,f)
 const slack=sin(f*PI)*((1-smooth((u-.53)/.27))*.43+loose*2)
 p.y-=slack*(1+.18*sin(f*18-t*29));p.x+=slack*.28*sin(f*16-t*36)
 const q=project(p);if(q[2]>1||q[2]<-1)break
 pts.push(q)
 }
 if(pts.length<2)return
 g.save();g.lineCap='round';g.lineJoin='round';g.globalAlpha=1-loose
 for(let [width,color] of [[10,'rgba(104,226,255,.2)'],[6,'rgba(28,58,95,.75)'],[3.7,'white']]){
 g.beginPath()
 for(let [x,y] of pts)g.lineTo(x,y)
 g.strokeStyle=color;g.lineWidth=width*w/1920;g.stroke()
 }
 let [x,y]=pts.at(-1)
 if(u<.9){
 g.translate(x,y);g.scale(w/1920,w/1920);g.strokeStyle='white';g.fillStyle='white'
 g.beginPath();g.arc(0,0,shot<1?5:4,0,PI*2);g.fill()
 if(shot===1){
 const f=clamp((u-.69)/.21)
 g.globalAlpha=1-f;g.lineWidth=2.4
 for(let j=0;j<9;j++){g.rotate(PI*2/9);g.beginPath();g.moveTo(3+16*f,0);g.lineTo(8+29*f,0);g.stroke()}
 }}
 g.restore()
}
window.draw=i=>{
 const t=i/30,idx=Math.floor(t/3.8),u=t-idx*3.8,P=path(t),A=anchor(idx)
 agentSampleSequenceTime(t)
 const root=wp('pelvis')
 const [_,az,el,dist,fov,roll,look,lead]=camera(t)
 const offset=V(sin(az*rad)*cos(el*rad),sin(el*rad),cos(az*rad)*cos(el*rad)).multiplyScalar(dist)
 function setCamera(origin,far){
 cam.fov=fov;cam.far=far;cam.updateProjectionMatrix()
 cam.position.copy(origin).add(offset);cam.lookAt(origin.clone().add(V(0,look,lead)));cam.rotateZ(roll*rad);cam.updateMatrixWorld()
 }
 const samples=w>1200?5:3
 for(let j=0;j<samples;j++){
 const tm=t+(j-(samples-1)*.5)*.011/(samples-1)
 const [,a,e,l,f,roll2,y,z]=camera(tm),O=path(tm)
 cam.fov=f;cam.far=1490;cam.updateProjectionMatrix()
 cam.position.copy(O).addScaledVector(V(sin(a*rad)*cos(e*rad),sin(e*rad),cos(a*rad)*cos(e*rad)),l)
 cam.lookAt(O.add(V(0,y,z)));cam.rotateZ(roll2*rad);cam.updateMatrixWorld()
 r.render(scene,cam)
 g.globalAlpha=1/(j+1)
 g.drawImage(r.domElement,0,0)
 }
 g.globalAlpha=1
 setCamera(P,1490)
 // Align raised arm to the finite anchor, then use the actual hand bone for the strand.
 const side=idx%2?'left':'right',arm=bones[side+'UpperArm'],wrist=side+'Hand'
 if(u>.3&&u<3.13){
 const pos=wp(side+'UpperArm'),from=wp(wrist).sub(pos).normalize(),to=A.clone().sub(P).add(root).sub(pos).normalize()
 const q=new T.Quaternion().setFromUnitVectors(from,to),local=arm.parent.getWorldQuaternion(new T.Quaternion())
 const correction=new T.Quaternion().slerp(q,smooth((u-.3)/.17)*(1-smooth((u-2.85)/.28))*.94)
 arm.quaternion.premultiply(local.clone().invert().multiply(correction).multiply(local))
 bones.pelvis.updateWorldMatrix(true,true)
 }
 const hand=wp(wrist).addScaledVector(wp(wrist).sub(wp(side+'Forearm')).normalize(),.055)
 if(u>.45&&u<3.31)drawLine(hand.clone().sub(root).add(P),A,u,t)
 setCamera(root,100)
 const actor=renderView({w,h,cam,transparent:true,anno:false}).canvas
 g.drawImage(actor,0,0)
 actor.width=actor.height=1
 const vignette=g.createRadialGradient(w/2,h/2,h*.28,w/2,h/2,w*.61)
 vignette.addColorStop(0,'rgba(8,29,46,0)');vignette.addColorStop(1,'rgba(8,25,45,.32)')
 g.fillStyle=vignette;g.fillRect(0,0,w,h)
 return canvas.toDataURL('image/jpeg',.976)
}
}
