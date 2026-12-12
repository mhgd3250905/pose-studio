// node tools/wardrobe/next03-neck-review.mjs [out/neck03/review] [--baseline]
import assert from 'node:assert/strict';
import {reviewNext03} from './next03-review-harness.mjs';

const args=process.argv.slice(2);
const out=args.find(a=>!a.startsWith('--'))||'out/neck03/review';
const queries={before:'?body=next3&neckSolver=original',after:'?body=next3'};

// Local Studio angles. Keep the T-pose fixed below the neck, with the
// same scale and viewpoint for each before/after pair.
function view(id,label,head,neck=0,options={}){
  const pose={head:Array.isArray(head)?head:[head,0,0],neck:[neck,0,0]};
  return {id,label,pose,hair:'none',dir:[1,0,0],target:[0,1.548,0],height:.39,...options};
}
const reference=[
  view('spiky','仰头 39° · 截图视角',-39,0,{hair:'spiky',dir:[1,.01,.028]}),
  view('side','同一姿势 · 隐藏头发',-39),
  view('rear','后颈近景 · 斜后方',-39,0,{
    dir:[.72,.20,-.86],target:[0,1.489,-.037],height:.215,
  }),
];
const angles=[
  view('h31','仰头 31°',-31),
  view('h60','仰头 60°',-60),
  view('n40','颈部后仰 40°',0,-40,{target:[0,1.513,-.065]}),
  view('both','颈部后仰 25° · 仰头 35°',-35,-25,{target:[0,1.520,-.050]}),
  view('turn','仰头 38° · 左转 34°',[-38,34,0]),
];

// The shared harness checks every local joint angle and compares both
// passes exactly. Also check the true pivots and Studio's rounded camera.
function checkFrame(key,frame,frames,rest){
  const {pose,joints,cam,actual}=frame;
  const [x,,,w]=pose.q.neck,cos=1-2*x*x,sin=2*x*w;
  const [,b,c]=rest.neck,dy=rest.head[1]-b,dz=rest.head[2]-c;
  const head=[rest.head[0],b+cos*dy-sin*dz,c+sin*dy+cos*dz];
  for(const [id,,p] of joints){
    const expected=id==='head'?head:rest[id];
    assert.ok(p.every((v,i)=>Math.abs(v-expected[i])<1e-7),key+' moved '+id);
  }
  if(key==='side'||key==='rear')assert.deepEqual(joints,frames.spiky.joints);
  assert.equal(actual.o,1);
  assert.equal(actual.f,cam.f);
  for(const k of ['p','t'])assert.ok(actual[k].every((v,i)=>Math.abs(v-cam[k][i])<.000051),key+' camera '+k);
}

await reviewNext03({
  out,queries,baseline:args.includes('--baseline'),size:{w:1080,h:900},
  shots:[...reference,...angles],checkFrame,
  boards:[
    ['compare','仰头时的后颈轮廓',reference],
    ['angles','头颈分开转动与组合后仰',angles],
  ],
});
