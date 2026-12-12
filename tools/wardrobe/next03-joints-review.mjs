// node tools/wardrobe/next03-joints-review.mjs out/next03/joints [--baseline] [--knee]
import {reviewNext03} from './next03-review-harness.mjs';
const args=process.argv.slice(2),out=args.find(a=>!a.startsWith('--'))||'out/next03/joints';
const yaw=(id,label,neck,head=[0,0,0])=>({id,label,pose:{neck,head},target:[0,1.509,0],
  dir:[0,.03,1],height:.355,hair:'spiky'});
const turns=[
  yaw('neck75','转颈 75°',[0,-75,0]),
  yaw('neck85','转颈 85°',[0,85,0]),
  yaw('incline','转颈 75° · 后仰 10°',[-10,-75,0]),
];
function leg(side,angle,twist=0,oblique=0){
  const sign=side==='left'?1:-1;
  return {id:side+angle,label:(sign===1?'左':'右')+'膝 '+angle+'°'+(twist?' · 小腿外转 '+twist+'°':''),
    pose:{[sign===1?'rightThigh':'leftThigh']:[36,0,0],[side+'Thigh']:[-angle/2,0,0],[side+'Shin']:[angle,twist*sign,0]},
    pivot:side+'Shin',shift:[0,0,-.066],dir:[sign,.025,oblique],height:.31};
}
const knees=[leg('left',85),leg('right',100),leg('left',125),leg('right',145,15,-.33)];
const action={id:'stride',label:'双腿前后分开 · 两膝分别弯曲',pose:{
  pelvis:[17,0,0],torso:[10,0,0],neck:[-15,20,0],head:[-8,10,0],
  leftThigh:[52,0,7],leftShin:[84,0,0],leftFoot:[0,0,0],
  rightThigh:[-69,0,-6],rightShin:[99,0,0],rightFoot:[25,0,0],
  leftUpperArm:[-15,52,-28],leftForearm:[0,-72,0],rightUpperArm:[-10,43,-14],rightForearm:[0,60,-61]},
  target:[0,.915,0],height:1.96,dir:[1,.04,.47],hair:'spiky'};
const boards=[['knees','膝窝弧度与贴合',knees],['pose','双膝弯曲', [action]]];
if(!args.includes('--knee'))boards.unshift(['neck','头颈扭转',turns]);
const shots=boards.flatMap(b=>b[2]);
if(!args.includes('--knee'))boards.push(['summary','转头与屈膝',[turns[0],knees[0],knees[1]]]);
await reviewNext03({out,baseline:args.includes('--baseline'),size:{w:920,h:720},boards,
  shots,queries:{before:'?body=next3&yawSolver=original&kneeSolver=original',after:'?body=next3'}});
