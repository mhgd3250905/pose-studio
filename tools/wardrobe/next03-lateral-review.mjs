// node tools/wardrobe/next03-lateral-review.mjs [out/next03/lateral]
import {execFileSync} from 'node:child_process';
import {Euler,Quaternion,Vector3} from '../../site/vendor/three.module.min.js';
import {reviewNext03} from './next03-review-harness.mjs';

const beforeSources={};
for(const file of ['tissue-thigh','tissue-thigh-twist','tissue-glute','tissue-waist']){
  const path='/'+file+'.js';
  beforeSources[path]=execFileSync('git',['show','d1078ba:site'+path],{encoding:'utf8'});
}
const rad=Math.PI/180;
function leg(el,az,roll,side=-1){
  const h=el*rad,a=az*rad;
  const axis=new Vector3(side*Math.sin(a)*Math.sin(h),-Math.cos(h),Math.cos(a)*Math.sin(h));
  const q=new Quaternion().setFromUnitVectors(new Vector3(0,-1,0),axis);
  q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0,side,0),roll*rad));
  const e=new Euler().setFromQuaternion(q);
  return {[side<0?'rightThigh':'leftThigh']:[e.x/rad,e.y/rad,e.z/rad]};
}
function shot(id,label,pose,view=0){
  return {id,label,pose,dir:[Math.sin(view*rad),0,Math.cos(view*rad)],height:.435,target:[-.135,.964,0]};
}
const kick=leg(100,90,0);
const main=[
  shot('kick','右腿侧抬 100°',kick),
  {...shot('high','同姿势 · 斜上方',kick),height:.61,dir:[.28,1.25,.60],target:[-.125,.98,0]},
];
const range=[
  shot('low','侧抬 75°',leg(75,90,0)),
  shot('flat','侧抬 90°',leg(90,90,0)),
  shot('up','侧抬 110°',leg(110,90,0)),
  shot('deep','侧抬 120°',leg(120,90,0)),
];
const directions=[
  shot('forward','斜前抬腿 · 向外 45°',leg(100,45,0),45),
  shot('oblique','斜踢 122° · 自转 85°',leg(122,60,85)),
  shot('behind','略向后 · 自转 45°',leg(105,105,45),-15),
  {...shot('mirror','左腿 · 自转 −60°',leg(100,90,-60,1)),target:[.135,.964,0]},
];
const whole=[
  {...shot('pose','右腿侧抬 · 全身',kick),height:1.94,target:[-.03,.9,0],hair:'spiky'},
  {...shot('wide','双腿打开',{...leg(90,90,0),...leg(90,90,0,1)}),height:.64,target:[0,.95,0]},
  shot('back','侧抬 · 后方',kick,160),
];
const query='?body=next3';
await reviewNext03({out:process.argv[2]||'out/next03/lateral',beforeSources,
  queries:{before:query,after:query},size:{w:940,h:680},
  shots:[...main,...range,...directions,...whole],
  boards:[['compare','侧抬腿根轮廓',main],['range','逐步侧抬',range],
    ['directions','方向与自转',directions],['whole','全身、双腿与背面',whole]]});
