// node tools/wardrobe/next03-roll-review.mjs [out/roll03/review] [--baseline]
// Compare the two Next 03 hip solvers in Studio, with identical GLB, joints and camera.
import {readFileSync} from 'node:fs';
import {reviewNext03} from './next03-review-harness.mjs';

const args=process.argv.slice(2);
const out=args.find(a=>!a.startsWith('--'))||'out/roll03/review';
const baseline=args.includes('--baseline');
const size={w:1200,h:660};
const queries={before:'?body=next3&hipSolver=original',after:'?body=next3'};
const right=[-1,0,0],front=[0,0,1];
const poses=[
  {id:'roll90',label:'外旋 90° · 脚尖朝镜头',dir:right,pose:{rightThigh:[-90,0,0]},roll:90},
  {id:'roll0',label:'不旋转 · 脚尖朝上',dir:right,pose:{rightThigh:[-90,0,0]}},
  {id:'standingTurn',label:'站立外旋 90°',dir:front,roll:90},
  {id:'quarter',label:'站姿后斜视角',dir:[.85,.07,-1]},
  {id:'user',label:'按截图近似复现',dir:[.975,.209,.079],pose:{leftThigh:[67.84,-141.58,-123.63],rightThigh:[-10.54,-94.13,11.93]}},
  {id:'side90',label:'侧抬腿 90°',dir:front,pose:{rightThigh:[0,0,-90]}},
  {id:'tuck',label:'双腿深收',dir:right,pose:{leftThigh:[-124,0,12],rightThigh:[-124,0,-12],
    leftShin:[142,0,0],rightShin:[142,0,0],spineLower:[8,0,0],spineUpper:[12,0,0],torso:[12,0,0]}},
  {id:'airChair',label:'Air Chair A',dir:[-.83,.1,1],code:readFileSync('tests/fixtures/kaige-airchair-a-01.txt','utf8')},
];
const folds=[
  {id:'oblique',label:'斜前方 · 平抬',dir:[-.80,.34,.61],pose:{rightThigh:[-90,0,0]},close:true},
  {id:'high',label:'斜前方 · 高抬 105°',dir:[-.81,.22,.58],pose:{rightThigh:[-105,0,0]},close:true},
];
const deep=[
  {id:'raise120',label:'直腿上抬 120°',dir:right,pose:{rightThigh:[-120,0,0]}},
  {id:'raise140',label:'直腿上抬 140°',dir:right,pose:{rightThigh:[-140,0,0]}},
  {id:'raise140front',label:'140° 斜前方',dir:[-.86,.13,.50],pose:{rightThigh:[-140,0,0]}},
  {id:'raise160',label:'直腿上抬 160°',dir:right,pose:{rightThigh:[-160,0,0]}},
];
const shots=[...poses,...folds,...deep,...poses.slice(0,2).map(p=>({...p,id:p.id+'-hip',close:true}))];

function framing(shot){
  if(shot.code)return {fit:true};
  if(shot.close)return {height:.39,shift:[0,-.016,.146]};
  if(shot.id.startsWith('roll'))return {height:.68,shift:[0,-.068,.385]};
  if(shot.id.startsWith('raise'))return {height:3.4*Math.tan(11*Math.PI/180),target:[0,1.046,.154]};
  if(shot.id==='side90')return {height:.77,shift:[-.44,-.085,0]};
  if(shot.id==='tuck')return {height:.83,shift:[0,-.107,.154]};
  return {height:.49,shift:[0,-.072,shot.id==='user' ? .034 : 0]};
}

function checkFrame(key,frame,frames){
  if(key!=='roll0')return;
  for(const joint of ['rightThigh','rightShin']){
    const pivot=f=>f.joints.find(([id])=>joint===id)[2];
    if(!pivot(frame).every((x,i)=>Math.abs(x-pivot(frames.roll90)[i])<1e-7))throw Error('Shifted pivot');
  }
}

await reviewNext03({
  out,baseline,queries,size,checkFrame,
  shots:shots.map(shot=>({...shot,...framing(shot)})),
  boards:[
    ['compare','右腿向前抬平',poses.slice(0,2)],
    ['standing','站姿与高抬腿',poses.slice(2,5)],
    ['more','侧抬、屈髋与手撑',poses.slice(5)],
    ['contact','直腿高抬',[deep[0],deep[1],deep[2]]],
    ['profile','大腿根部侧面',[{id:'roll0-hip',label:'平抬 90°'},deep[1]]],
    ['limit','大角度检查',[deep[1],deep[3]]],
    ['crease','髋前接触',[{id:'roll0-hip',label:'侧面 · 平抬'},...folds]],
  ],
});
