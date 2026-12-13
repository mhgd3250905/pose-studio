import numpy as np,wave,subprocess
from math import pi
sr=48000
length=12*sr
a=np.zeros((length,2));rng=np.random.default_rng(181)
def put(start,w,pan=0):
 i=int(start*sr);k=max(0,-i);i=max(0,i);w=w[k:k+length-i]
 a[i:i+len(w)] += w[:,None]*np.sqrt([1-pan,1+pan])
def time(s):return np.arange(round(sr*s))/sr
def noise(t,f):
 x=np.arange(len(t))*f/sr
 return np.interp(x,np.arange(int(x[-1])+2),rng.normal(size=int(x[-1])+2))
def bell(start,key,amp,pan,decay):
 t=time(3.2);f=440*2**((key-69)/12)
 w=(np.sin(2*pi*f*t)+.23*np.sin(2*pi*f*2.01*t)*np.exp(-5*t)+.19*np.sin(2*pi*f*3.99*t)*np.exp(-11*t))*np.exp(-decay*t)*(1-np.exp(-210*t))
 put(start,w*amp,pan);put(start+.239,w*.21*amp,-pan)
for n in range(36):
 t=time(.28);v=n/3+.007
 w=(.17*np.sin(2*pi*(82*t+2.7*(1-np.exp(-44*t))))*np.exp(-24*t)+.21*noise(t,900)*np.exp(-31*t)+.052*noise(t,10800)*np.exp(-23*t))*(1-np.exp(-600*t))
 put(v,w,.12*(-1)**n)
 put(v+.125,noise(t,5200)*np.exp(-500*(t-.04)**2)*.012)
for j,chord in enumerate([[50,57,64,66,69,76],[47,54,62,66,71,78],[43,50,59,62,69,74],[45,52,61,64,69,76]]):
 t=time(4)
 for u,k in enumerate(chord[:4]):
  f=440*2**((k-69)/12)
  put(j*3-.42,(np.sin(2*pi*t*f)+.4*np.sin(2*pi*t*(f+1.1)))*np.sin(pi*t/4)**1.5*.033,(u-2)*.21)
 for n,u in enumerate([2,3,4,5,3,4]):
  bell(j*3+n*.5,chord[u],.055 if n%2 else .085,(u-3)*.23,2.1)
 if j:
  t=time(1.34)
  put(j*3-.67,(noise(t,1800)*.066+noise(t,230)*.135+noise(t,12000)*.017)*np.exp(-15*(t-.6)**2))
  for n,k in enumerate([69,74,76,81,86]):bell(j*3-.18+n*.07,k,.055,.6-n*.3,2.65)
t=time(12)
a*=np.clip(np.minimum(t*28,(12-t)*2.8),0,1)[:,None]
with wave.open('score.wav','wb') as w:
 w.setparams((2,2,sr,0,'NONE',''));w.writeframes((np.tanh(a*1.55)*31000).astype('<i2').tobytes())
subprocess.run('ffmpeg -y -loglevel error -i silent.mp4 -i score.wav -c:v copy -c:a aac -b:a 192k -movflags +faststart Portal-Run.mp4'.split(),check=True)
