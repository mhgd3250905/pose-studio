import {writeFileSync} from 'node:fs'
const keyframes=[]
const look={art:'court-ink',scene:'rooftop',wardrobe:{look:'flow-03',colors:{top:'#ffaf14',bottom:'#0d3746',footwear:'panda'}},hair:{style:'spiky',color:'black'},face:{eye:'focus',mouth:'flat',brow:'angry'}}
for(let i=0;i<4;i++){
 const s=i%2?1:-1, a=s>0?'left':'right', b=s>0?'right':'left'
 function key(t,label,pitch,twist,bank,flex,reach,free,leg,kick,hand='grip',other='open'){
 const pose={pelvis:[pitch,s*twist,s*bank],spineLower:[flex*.42,-s*twist*.5,s*3],spineUpper:[flex*.33,-s*twist*.6,0],torso:[flex*.25,-s*twist*.45,0],neck:[-Math.min(29,(pitch+flex)*.48+7),s*7,0],head:[-Math.min(24,(pitch+flex)*.35+5),s*5,-s*bank*.43]}
 function side(id,m,[x,y,z,e,w=0],[hip,knee,ab,foot]){
 pose[id+'Scapula']=[0,-m*4,m*(z>32?12:2)]
 pose[id+'UpperArm']=[x,y*m,z*m]
 pose[id+'Forearm']=[0,-m*e,0]
 pose[id+'Hand']=[0,0,m*w]
 pose[id+'Thigh']=[hip,m*9,m*ab]
 pose[id+'Shin']=[knee,0,0]
 pose[id+'Foot']=[foot,0,0]
 }
 side(a,s,reach,leg);side(b,-s,free,kick)
 keyframes.push({t:+(3.8*i+t).toFixed(3),label:label+' '+(i+1),pose,hands:{[a]:hand,[b]:other}})
 }
 const d=[0,17,10,25],h=[-98,110,24,12],v=i%3*7
 key(0,'展翼',44,18,-13,10,[-22,-27,-21,48],[8,12,5,12],[-67,94,22,20],[-4,43,17,28],'open')
 key(.31,'瞄准',42,12,-7,4,[-10,-29,6,66,14],[16,6,-22,15],[-53,80,24,15],[6,41,12,26],'open')
 key(.46,'射出',34,6,-5,3,[-6,-14,54,6,14],[20,10,-35,21],[-42,74,20,24],[12,32,12,28],'open')
 key(.69,'绷紧',19,3,-7,-5,[7,-9,59,5],[22,3,-46,13],[-25,61,16,25],[14,24,11,30])
 key(1.1,'下坠',6,-5,-9,-10,[15,-7,61,3],[26,6,-53,16],[7,54,13,31],[13,22,8,31])
 key(1.66,'掠过',-9,-14,-10,-6,[12,-6,64,3],[19,4,-59,27],[10,34,8,32],[-20-v,35,11,25])
 key(2.04,'提膝',-28,-18,-5,9,[11,-8,62,5],[-16,-6,-51,52],[-12,42,14,26],[-58-v,63,22,9])
 key(2.51,'上挑',-46,-19,3,21,[6,-8,61,10],[-32,-16,-31,71],[-35,56,14,20],[-81,84,26,3])
 key(2.89,'脱手',-53,-12,6,24,[4,-4,52,20],[-28,-18,-21,52],[-41,63,18,17],[-84,94,26,14],'open')
 key(3.18,'收腹',-24,-9,14,36,[12,1,22,26],[-35,-19,-14,44],[-68,102,20,23],[-95,114,27,18],'open')
 key(3.49,'腾空',15,-17,19,21,[13,4,14,17],[-18,-15,-2,28],[-33,73,16,27],[-87,114,24,21],'open')
}
keyframes.push({...keyframes[0],t:15.2})
// A forward somersault off the third release and a delayed fourth reach.
const flip=(t,angle,bend,spread)=>{
 const k=keyframes.find(x=>x.t===t),p=k.pose
 p.pelvis=[angle,3,8]
 for(let [side,m] of [['left',1],['right',-1]]){
 p[side+'Thigh']=[-bend+(m>0?0:8),m*7,m*16]
 p[side+'Shin']=[bend+19,0,0]
 p[side+'UpperArm']=[-24,-m*17,-m*spread]
 p[side+'Forearm']=[0,-m*31,0]
 }
}
flip(10.78,9,90,33)
flip(11.09,128,107,57)
flip(11.4,-97,96,40)
flip(11.71,1,58,2)
let anticipation=structuredClone(keyframes.find(x=>x.t===11.71))
anticipation.t=11.54;anticipation.pose.pelvis[0]=-44
keyframes.push(anticipation)
keyframes.sort((a,b)=>a.t-b.t)
const seq={title:'Slipstream',base:'base-tpose',fps:30,duration:15.2,rom:{on:true,profile:'guard'},look,camera:{position:[-4.3,1.45,2],target:[0,1.1,0],fov:33},keyframes}
for(let [name,ks] of [['flight',keyframes],['study',keyframes.slice(0,12)]])writeFileSync(new URL(name+'.json',import.meta.url),JSON.stringify({...seq,keyframes:ks,duration:ks.at(-1).t},null,2))
