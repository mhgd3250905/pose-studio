// node tools/wardrobe/next03-pelvis-review.mjs [out/pelvis03/review] [--baseline]
import assert from 'node:assert/strict';
import {makeTable} from '../../site/rom.js';
import {reviewNext03} from './next03-review-harness.mjs';

const args=process.argv.slice(2);
const out=args.find(a=>!a.startsWith('--'))||'out/pelvis03/review';
const queries={before:'?body=next3&pelvisSolver=original',after:'?body=next3'};
const side=[1,0,0],reference=[1,.055,.11];
const main=46.5;
function view(id,label,dir,angle=main,settings={}){
  return {
    id,label,dir,pinSpine:true,pose:{pelvis:[-angle,0,0],spineLower:[angle,0,0]},
    height:.53,shift:[0,-.016,0],...settings,
  };
}

const full=view('full','按截图近似复现',reference,main,{
  size:{w:900,h:940},height:1.61,shift:[0,.034,.255],
});
const profile=view('side','正侧面',side);
const rear=view('rear','斜后方',[1,.085,-.83]);
const near=view('near','截图视角 · 腰髋近景',reference);
const front=view('front','斜前方',[1,.11,.78]);
const angles=[
  view('forward30','向前 30°',side,30),
  view('forward50','向前 50°',side,50),
  view('reverse30','反向 30°',side,-30),
];

// Body-fixed tests use Studio's local XYZ angles, with +X flexion and +Z right bend.
// Unlike the pelvis tests above, the pelvis stays in its T-pose position.
function trunk(id,label,pose,dir=side,height=.81,shift=[0,.258,0]){
  return {id,label,pose,dir,height,shift};
}

// The last two references have the same waist pivot and straight upper spine.
const waist={spineLower:[50,0,0]};
const screenshots=[
  trunk('chestReference','胸廓前屈约 32°',{torso:[32,0,0]},[1,.025,.045],.72,[0,.255,.06]),
  trunk('waistReference','腰椎前屈 50°',waist,[1,.025,.045],.93,[0,.154,.14]),
  trunk('waistOblique','腰椎前屈 · 斜前方',waist,[.78,.13,.62],1.13,[0,.036,.14]),
];
const bends=[
  trunk('rightBend','右侧屈',{spineLower:[0,0,19],spineUpper:[0,0,14],torso:[0,0,9]},[0,.05,1]),
  trunk('leftBend','左侧屈与前屈',{spineLower:[17,0,-17],spineUpper:[12,0,-13],torso:[8,0,-8]},[-.29,.08,1]),
  trunk('bendTurn','侧屈、后伸与转体',{spineLower:[-12,10,16],spineUpper:[-9,12,12],torso:[-6,8,8]},[.22,.09,-1]),
];

// Cover the Next 03 limits and the wider angles possible in imported clips.
const guard=makeTable({prof:'guard',nextBody:'next3'});
const legacy=makeTable({prof:'guard'});
const limits=[];
for(const joint of ['torso','spineUpper','spineLower']){
  const {ext,flex,lat:bend,rot:rotate}=guard[joint];
  for(const x of [-ext,flex,-legacy[joint].ext,legacy[joint].flex]){
    limits.push(trunk(joint+'-x'+x,joint+' X '+x+'°',{[joint]:[x,0,0]},side,.83,[0,.25,Math.sign(x)*.09]));
  }
  for(const sign of [-1,1]){
    limits.push(trunk(joint+'-z'+sign*bend,joint+' Z '+sign*bend+'°',{[joint]:[0,0,sign*bend]},[0,.04,1]));
    limits.push(trunk(joint+'-y'+sign*rotate,joint+' Y '+sign*rotate+'°',{[joint]:[0,sign*rotate,0]},[.46,.12,1]));
  }
}

const lower=limits.find(shot=>shot.id==='spineUpper-x35');
lower.label='胸椎下段前屈 35°';
const folds=[90,100,110].map(angle=>({
  id:'fold'+angle,label:'双腿 '+angle+'° · 腰椎 45°',dir:[1,.02,.04],size:{w:960,h:680},
  pose:{leftThigh:[-angle,0,0],rightThigh:[-angle,0,0],spineLower:[45,0,0]},height:.70,shift:[0,.09,.135]
}));
const shots=[full,profile,rear,near,front,...angles,...screenshots,...bends,...limits,...folds];
function checkFrame(key,frame,frames,rest){
  const shot=shots.find(s=>s.id===key);
  const fixed=shot.pinSpine?['spineLower','spineUpper','head','leftHand','rightHand']:
    ['pelvis','spineLower','leftThigh','rightThigh','leftFoot','rightFoot'];
  if(shot.pose.leftThigh)fixed.splice(fixed.indexOf('leftFoot'),2);
  if(!shot.pinSpine&&!shot.pose.spineLower){
    fixed.push('spineUpper');
    if(!shot.pose.spineUpper)fixed.push('torso');
  }
  for(const id of fixed){
    const position=frame.joints.find(([name])=>name===id)[2];
    assert.ok(position.every((v,i)=>Math.abs(v-rest[id][i])<1e-7),key+' moved '+id);
  }
}

await reviewNext03({
  out,queries,baseline:args.includes('--baseline'),size:{w:1100,h:690},
  shots,checkFrame,
  boards:[
    ['compare','骨盆转动 46.5°',[profile,rear]],
    ['full','骨盆转动 46.5°',[full]],
    ['detail','腰髋衔接',[near,front]],
    ['angles','骨盆转动范围',angles],
    ['spine','躯干前屈 · 按截图近似复现',screenshots],
    ['segments','胸廓、胸椎下段与腰椎',[screenshots[0],lower,screenshots[1]]],
    ['side','躯干组合侧屈',bends],
    ['fold','同时屈髋和弯腰',folds],
  ],
});
