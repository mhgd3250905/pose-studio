import {writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const cd=fileURLToPath(new URL('.',import.meta.url))
const hz=48000,samples=hz*15.2
const {sin,cos,exp,PI,sqrt}=Math,tau=2*PI
let seed=669
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648-1)
const out=[new Float32Array(samples),new Float32Array(samples)]
function place(i,v,p){
 if(i>=0&&i<samples){out[0][i]+=v*sqrt(.5-p*.49);out[1][i]+=v*sqrt(.5+p*.49)}
}
// Two cascaded lowpasses and a rolling low cut, swept independently per passing surface
function air(start,len,amp,lo,hi,pan,drift,envelope){
 let a=0,b=0,c=0
 for(let i=0;i<len*hz;i++){
 const t=i/hz,u=t/len,f=lo*(hi/lo)**u,w=1-exp(-tau*f/hz)
 a+=w*(random()-a);b+=w*(a-b);c+=w*.29*(b-c)
 place(Math.round(start*hz)+i,amp*(b-c)/sqrt(w)*(envelope?envelope(u):sin(PI*u)**2),pan+drift*u)
 }
}
for(let i=-4;i<=17;i+=1){
 air(i,3.5,.038,133,268,random()*.85,0)
 air(i+.3,2.3,.012,1200,290,random()*.86,0)
}
for(let j=0;j<4;j++){
 let k=j*3.8,s=j%2?1:-1
 air(k-.06,.56,.065,490,1800,-.44*s,.68*s)
 const snap=u=>(1-exp(-140*u))*exp(-6.5*u)
 air(k+.45,.18,.75,7400,830,.3*s,.18*s,snap)
 air(k+.46,.28,.32,2200,7800,.46*s,-.58*s)
 air(k+.47,.26,.26,1230,160,-.31*s,.47*s)
 air(k+.685,.23,.57,4100,760,.13*s,.11*s,snap)
 air(k+.7,.36,.47,684,115,.21*s,-.15*s,snap)
 for(let i=0;i<hz*.83;i++){
 const t=i/hz,phase=tau*(t*(57+2*j)+1.27*(1-exp(-92*t)))
 place(Math.round((k+.69)*hz)+i,.52*exp(-13*t)*sin(phase)+.17*exp(-9*t)*sin(phase*3.04),.14*s)
 const bend=tau*(t*185+9*(1-exp(-26*t)))
 place(Math.round((k+.45)*hz)+i,.16*exp(-21*t)*(sin(bend*2.13)+.35*sin(bend*3.7)),.3*s)
 }
 air(k+.47,2.61,.21,295,91,s*.46,-s*.92)
 air(k+1.19,1.28,.16,1450,270,-s*.78,s*1.55)
 air(k+1.38,.64,.11,3700,610,s*.76,-s*1.48)
 air(k+1.7,.97,.14,520,133,s*.31,-s*.97)
 air(k+2.88,.29,.36,2600,800,-s*.14,-s*.42,snap)
 air(k+2.89,.35,.12,2510,4900,-s*.29,-s*.32)
}
air(10.59,.87,.24,640,153,-.74,1.59)
air(11.1,.56,.13,2660,410,.89,-1.62)
const buf=Buffer.alloc(samples*4)
for(let i=0;i<samples;i++){
 for(let ch=0;ch<2;ch++){
 let v=out[ch][i]
 for(let [gap,mix] of [[3031,.24],[5101,.13],[8713,.075],[13187,.044]])if(i>=gap)v+=mix*out[1-ch][i-gap]
 const fade=Math.min(1,i/4200,(samples-i)/13440)
 buf.writeInt16LE(Math.round(30300*fade*Math.tanh(1.44*v)),i*4+ch*2)
 }
}
execFileSync('ffmpeg',['-loglevel','error','-y','-f','s16le','-ar','48000','-ac','2','-i','pipe:0',cd+'foley.wav'],{input:buf})
