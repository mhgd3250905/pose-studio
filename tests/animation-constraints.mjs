// Synthetic Studio samples. Joint centres use metres, surface clearances use mm.
import assert from 'node:assert/strict';
import { auditAnimation, evaluateFrames } from '../tools/animation-audit.mjs';

function evaluate(samples, ...checks) {
  const frames = samples.map(({ positions = {}, surfaceMm = {} }, frame) => ({ frame, positions, surfaceMm }));
  return evaluateFrames(frames, null, { checks }, frames.length).summary;
}
function pass(samples, ...checks) {
  assert.equal(evaluate(samples, ...checks).status, 'pass', JSON.stringify(checks));
}
function fail(samples, check, frame) {
  const result = evaluate(samples, check);
  assert.equal(result.status, 'fail', JSON.stringify(check));
  if (frame !== undefined) assert.equal(result.firstFailure.frame, frame, JSON.stringify(check));
}
function invalid(samples, ...checks) {
  for (const check of checks) assert.throws(() => evaluate(samples, check), JSON.stringify(check));
}

// The elbow is the middle joint. Include both boundaries of the frame interval.
const arm = [[0,-1,0], [1,0,0], [0,1,0]].map(leftHand => ({
  positions: { leftUpperArm: [0,1,0], leftForearm: [0,0,0], leftHand },
}));
const joints = ['leftUpperArm', 'leftForearm', 'leftHand'];
const angle = { type: 'angle', id: 'elbow', joints, from: 0, to: 1, minDeg: 90 };
pass(arm, angle, { type: 'angle', joints, from: 1, to: 2, maxDeg: 90 });
fail(arm, { ...angle, minDeg: 91 }, 1);
fail(arm, { ...angle, to: 2 }, 2);
invalid(arm, {...angle,id:''});
assert.throws(() => evaluate(arm,angle,angle), /id/);
const noVector = structuredClone(arm);
noVector[1].positions.leftHand[1] = null;
invalid(noVector,angle,{type:'height',joint:'leftHand',from:0,to:1,maxMm:1});
invalid(arm, { ...angle, joints: joints.slice(1) }, { ...angle, minDeg: undefined },
  { ...angle, maxDeg: 80 }, { ...angle, from: -1 }, { ...angle, to: 3 });

// The same part's surface can touch while its joint centre is still well above ground.
const track = [300,100,102,104,0].map((mm, i) => ({
  positions: { leftHand: [i * .125, mm / 1000, -i * .25] },
  surfaceMm: { leftHand: [60,45,30,15,0][i] },
}));
const height = { type: 'height', joint: 'leftHand', from: 1, to: 3, minMm: 100, maxMm: 104 };
const surface = { type: 'height', part: 'leftHand', from: 4, to: 4, maxMm: 0 };
pass(track, height, surface, { ...surface, from: 1, to: 1, maxMm: 45 });
fail(track, { ...height, minMm: 101 }, 1);
fail(track, { ...surface, from: 3 }, 3);
invalid(track, { ...height, part: 'leftHand' }, { ...surface, part: 'unknown' },
  { type: 'height', from: 0, to: 1, joint: 'leftHand' });

// Two consecutive 2 mm reversals create a 4 mm excursion from the running minimum.
const down = { type: 'trend', joint: 'leftHand', from: 0, to: 4, direction: 'decreasing',
  toleranceMm: 4, minTravelMm: 300 };
const rising = { ...down, direction: 'increasing', axis: 'x', toleranceMm: 0, minTravelMm: 500 };
const lowering = { type: 'trend', part: 'leftHand', from: 1, to: 4, direction: 'decreasing',
  toleranceMm: 0, minTravelMm: 45 };
pass(track, down, rising, lowering, { ...down, axis: 'z', minTravelMm: 1000 });
fail(track, { ...down, toleranceMm: 3 });
fail(track, { ...down, to: 3, minTravelMm: 198 }); // net 196 mm, peak travel 200 mm
fail(track, { ...rising, direction: 'decreasing' });
invalid(track, { ...lowering, axis: 'x' }, { ...down, minTravelMm: 0 },
  { ...down, toleranceMm: -1 }, { ...rising, direction: 'up' });

// Rotate a vector about a translating origin. Cross the atan2 branch cut twice.
function spin(plane, degrees) {
  return degrees.map((deg, i) => {
    const pelvis = [3 + i, -4, 5], head = [...pelvis];
    const axes = [...plane].map(c => 'xyz'.indexOf(c));
    if (deg === null) head[3 - axes[0] - axes[1]] += 1; // nonzero 3D vector, zero projection
    else {
      head[axes[0]] += Math.cos(deg * Math.PI / 180);
      head[axes[1]] += Math.sin(deg * Math.PI / 180);
    }
    return { positions: { pelvis, head } };
  });
}
const turn = { type: 'turn', joints: ['pelvis','head'], plane: 'xz', from: 0, to: 8,
  minDeg: 719.9, maxDeg: 720.1 };
const twice = spin('xz', [170,-100,-10,80,170,-100,-10,80,170]);
pass(twice, turn);
pass(spin('xz',[2,92]), {...turn,to:1,minDeg:90,maxDeg:90});
fail(twice, { ...turn, minDeg: -721, maxDeg: -719 });
for (const plane of ['xy','yz']) {
  const reverse = { ...turn, plane, from: 1, to: 3, minDeg: -61, maxDeg: -59 };
  pass(spin(plane, [-100,-170,160,130]), reverse);
}
const ambiguous = { ...turn, to: 1, minDeg: -181, maxDeg: 181 };
fail(spin('xz', [0,180]), ambiguous);
fail(spin('xz', [0,null]), ambiguous);
invalid(twice, { ...turn, plane: 'zx' }, { ...turn, joints: ['head'] });

// Equality counts as touch, not lift. A later valid event cannot hide an early one.
const contacts = [[7,5,3], [3,5,3], [2,6,3], [2,5,2], [2,6,2]].map(
  ([rightUpperArm, leftHand, torso]) => ({ surfaceMm: { rightUpperArm, leftHand, torso } }));
const shoulder = { part: 'rightUpperArm', state: 'touch', thresholdMm: 3 };
const release = { part: 'leftHand', state: 'lift', thresholdMm: 5 };
const back = { part: 'torso', state: 'touch', thresholdMm: 2 };
const order = (...events) => ({ type: 'contactOrder', from: 0, to: 4, events });
pass(contacts, order({ ...shoulder, earliest: 1, latest: 1 }, release, back));
pass(contacts, { ...order(shoulder, release), from: 3 }); // first match in the window
fail(contacts, order(release, shoulder));
fail(contacts, order({ ...shoulder, thresholdMm: 2 }, release)); // both first match F2
fail(contacts, order(shoulder, { ...release, earliest: 3 }));
fail(contacts, order(shoulder, { ...release, latest: 1 }));
fail(contacts, order(shoulder, { ...release, thresholdMm: 6 }));
invalid(contacts, order(shoulder), order(shoulder, { ...back, thresholdMm: -1 }),
  order(shoulder, { ...release, state: 'hover' }));
pass(contacts, order(release, {...release,state:'touch'},release));
invalid(contacts, order(release,release));

// Missing contact at an authored deadline can be fixed only at an earlier gap.
// The two bodies have identical joint centres, so only events can trigger repair.
{
  const reference = {keyframes:[{t:0},{t:1},{t:2}]};
  const sample = {keyframes:[{t:0},{t:2}]};
  const intent = {checks:[{type:'contactOrder',from:0,to:2,events:[
    {part:'leftFoot',state:'touch',thresholdMm:2},
    {part:'rightFoot',state:'touch',thresholdMm:2},
  ]}]};
  let keys;
  const rpc = async (method,{seq}) => {
    if (method === 'loadSequence') {
      keys = seq.keyframes;
      return {totalFrames:3,motionFrames:3,holdStartFrames:0,holdEndFrames:0,
        keyframeCount:keys.length,keyframes:keys,fps:1};
    }
    return [0,1,2].map(frame => ({frame,t:frame,positions:{pelvis:[0,1,0]},rotations:{pelvis:[0,0,0,1]},surfaceMm:{
      leftFoot:frame === 1 && keys.length === 3 ? 0 : 6, rightFoot:frame === 2 ? 0 : 10,
    }}));
  };
  const {audit} = await auditAnimation(rpc,sample,{}, {reference,intent,repair:true});
  assert.equal(audit.history[0].firstFailure.reason,'missing');
  assert.deepEqual(audit.history[0].addedFrames,[1]);
  assert.equal(audit.status,'pass');
  assert.deepEqual(audit.checkResults[0].events.map(e=>e.frame),[1,2]);
}

console.log('Animation constraints passed: angle, height, trend, turn and contact order');
