// node tools/wardrobe/next03-oblique-review.mjs [out/next03/oblique]
import {Euler,Quaternion,Vector3} from '../../site/vendor/three.module.min.js';
import {reviewNext03} from './next03-review-harness.mjs';

const out=process.argv[2]||'out/next03/oblique';
const rad=Math.PI/180;
function kick(id,label,elevation,azimuth,roll,view=0,side=-1){
  const a=azimuth*rad,b=elevation*rad;
  const axis=new Vector3(side*Math.sin(a)*Math.sin(b),-Math.cos(b),Math.cos(a)*Math.sin(b));
  const q=new Quaternion().setFromUnitVectors(new Vector3(0,-1,0),axis);
  q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0,side,0),roll*rad));
  const e=new Euler().setFromQuaternion(q);
  return {id,label,pose:{[side<0?'rightThigh':'leftThigh']:[e.x/rad,e.y/rad,e.z/rad]},
    target:[side*.125,.96,0],height:.50,dir:[Math.sin(view*rad),0,Math.cos(view*rad)]};
}
const close=kick('kick','右腿斜踢 · 正面',122,60,85);
const stride={...close,id:'pose',label:'按截图重摆',target:[-.125,1.038,0],height:1.15,hair:'spiky'};
const angles=[
  kick('inside','同姿势 · 斜侧面',122,60,85,40),
  kick('rear','同姿势 · 后侧',122,60,85,150),
  kick('mirror','左腿 · 镜像',122,60,85,0,1),
];
const tests=[
  kick('measure','上抬 120° · 向右 55°',120,55,0),
  kick('level','向右前方平抬',90,55,0),
  kick('side','纯侧抬 115°',115,90,0),
  kick('front','正前平抬 · 侧面',90,0,0,-90),
];
tests.at(-1).target=[0,.924,.122];
const deep=[145,150,155].map(el=>kick('deep'+el,'上抬 '+el+'° · 向右 55°',el,55,0,32));
const shots=[stride,close,...angles,...tests,...deep];
const boards=[['compare','右前方高踢',[stride,close]],['angles','不同视角与左右镜像',angles],['checks','抬腿方向对照',tests],['deep','深屈髋压力测试',deep]];
await reviewNext03({out,shots,boards,size:{w:968,h:720},
  queries:{before:'?body=next3&hipSolver=sagittal',after:'?body=next3'}});
