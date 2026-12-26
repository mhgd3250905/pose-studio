// Compare evaluated output frames. Evaluating a reference in the same rig includes
// its IK and joint limits. Independent world-space targets belong in checks.
import { motionFields, validateMotion, motionEvaluator, contactEvents } from './animation-constraints.mjs';

const fields = {
  ...motionFields,
  position: ['frame', 'joint', 'offset', 'target', 'toleranceMm'],
  pin: ['from', 'to', 'joint', 'offset', 'toleranceMm'],
  floor: ['from', 'to', 'toleranceMm'],
  rom: ['from', 'to'],
};

export function auditSchema(jointIds) {
  return {
    version: 2, frameRange: 'zero-based inclusive output frames', jointIds,
    surfaceParts: jointIds.map(id => id.replace(/Scapula$/, 'Shoulder')),
    surfaceUnits: 'mm above floor, negative below. Use sampled keys in frames[].surfaceMm.',
    checkFields: fields, optionalCheckId: 'unique nonempty string',
    eventFields: ['part','state','thresholdMm','earliest','latest'],
    examples: [
      {type:'angle', joints:['leftUpperArm','leftForearm','leftHand'], from:0,to:10,minDeg:175},
      {type:'height', part:'leftFoot', from:0,to:10,minMm:30},
      {type:'trend', joint:'pelvis', from:0,to:10,axis:'y',direction:'decreasing',toleranceMm:2,minTravelMm:50},
      {type:'turn', joints:['rightUpperArm','leftUpperArm'], from:0,to:10,plane:'xz',minDeg:85,maxDeg:95},
      {type:'contactOrder', from:0,to:10, events:[
        {part:'rightFoot',state:'touch',thresholdMm:2,earliest:3,latest:7},
        {part:'leftFoot',state:'lift',thresholdMm:10},
      ]},
    ],
  };
}

function object(value, allowed, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error(label + ' 需要对象');
  for (const key of Object.keys(value)) if (!allowed.includes(key)) throw Error(label + ' 不支持字段 ' + key);
}
function positive(value, label) {
  if (!Number.isFinite(value) || value <= 0) throw Error(label + ' 需要正数');
  return value;
}
function vector(value, label) {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite)) {
    throw Error(label + ' 需要三个有限数值，单位米');
  }
}
function parseIntent(intent, reference, frames) {
  const count = frames.length;
  const known = id => typeof id === 'string' && Object.hasOwn(frames[0].positions, id);
  const config = intent === undefined ? {} : intent;
  object(config, reference ? ['checks','joints','toleranceMm','toleranceDeg'] : ['checks'], 'intent');
  const spec = {};
  if (reference) {
    const joints = config.joints === undefined ? Object.keys(frames[0].positions) : config.joints;
    if (!Array.isArray(joints) || !joints.length || !joints.every(j => known(j) && Object.hasOwn(reference[0].positions, j))) {
      throw Error('intent.joints 需要两条序列共有的关节名称');
    }
    spec.reference = {
      joints,
      toleranceMm: positive(config.toleranceMm === undefined ? 10 : config.toleranceMm, 'toleranceMm'),
      toleranceDeg: positive(config.toleranceDeg === undefined ? 3 : config.toleranceDeg, 'toleranceDeg'),
    };
  }
  const checks = config.checks === undefined ? [] : config.checks;
  if (!Array.isArray(checks) || (intent !== undefined && !reference && !checks.length)) {
    throw Error('intent.checks 需要非空检查数组');
  }
  const ids = new Set();
  spec.checks = checks.map((c, i) => {
    const label = 'checks[' + i + ']';
    if (typeof c?.type !== 'string' || !Object.hasOwn(fields,c.type)) throw Error(label + '.type 无效');
    object(c, ['type', 'id', ...fields[c.type]], label);
    if (c.id !== undefined) {
      if (typeof c.id !== 'string' || !c.id.trim() || ids.has(c.id)) throw Error(label + '.id 需要唯一的非空字符串');
      ids.add(c.id);
    }
    const motion = Object.hasOwn(motionFields,c.type);
    if (!motion && fields[c.type].includes('joint') && !known(c.joint)) throw Error(label + '.joint 关节无效');
    if (c.offset !== undefined) vector(c.offset, label + '.offset');
    if (c.type === 'position') vector(c.target, label + '.target');
    if (!motion && c.type !== 'rom') positive(c.toleranceMm, label + '.toleranceMm');
    const from = c.type === 'position' ? c.frame : c.from;
    const to = c.type === 'position' ? c.frame : c.to;
    if (![from,to].every(Number.isSafeInteger) || from < 0 || from > to || to >= count || (c.type === 'pin' && from === to)) {
      throw Error(label + ' frame / from / to 帧号或区间无效，输出帧为 0..' + (count - 1));
    }
    if (motion) validateMotion(c,label,known,frames);
    return { ...c, from, to };
  });
  return spec;
}

// JSON transport can turn NaN into null, which arithmetic would coerce to zero.
function validateSamples(rows) {
  for (const [i,row] of rows.entries()) {
    if (row.frame !== i) throw Error('动画回读帧号不连续');
    for (const [joint,point] of Object.entries(row.positions)) {
      vector(point,'F' + i + ' positions.' + joint);
    }
    for (const rotations of [row.rotations,row.worldRotations]) {
      for (const [joint,q] of Object.entries(rotations ?? {})) {
        if (!Array.isArray(q) || q.length !== 4 || !q.every(Number.isFinite) || Math.hypot(...q) < 1e-12) {
          throw Error('F' + i + ' 旋转数据无效 ' + joint);
        }
      }
    }
  }
}
const distanceMm = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]) * 1000;
function angleDeg(a,b) {
  // q and -q are the same orientation.
  const na = Math.hypot(...a), nb = Math.hypot(...b);
  const sign = a.reduce((sum,v,i) => sum + v*b[i], 0) < 0 ? -1 : 1;
  const chord = Math.hypot(...a.map((v,i) => v/na - sign*b[i]/nb));
  return Math.asin(Math.min(1,chord/2)) * 720 / Math.PI;
}
function anchor(row, {joint,offset}) {
  const p = row.positions[joint];
  if (!offset) return p;
  const [x,y,z,w] = row.worldRotations[joint];
  const [a,b,c] = offset;
  const u = 2*(y*c-z*b), v = 2*(z*a-x*c), r = 2*(x*b-y*a);
  return [p[0]+a+w*u+y*r-z*v, p[1]+b+w*v+z*u-x*r, p[2]+c+w*r+x*v-y*u];
}

export function evaluateFrames(frames, reference, intent, keyframeCount) {
  validateSamples(frames);
  if (reference) validateSamples(reference);
  const spec = parseIntent(intent, reference, frames);
  const summary = { keyframeCount, checkedFrames: 0, failedFrames: 0, firstFailure: null,
    worst: null, maxPositionMm: null, maxRotationDeg: null };
  const scores = [];
  // Keep per-rule failures even if another check dominates the same frame.
  const checkResults = spec.checks.map(({type,id},check) => ({check,type,id,status:'pass',failedFrames:0}));
  const motion = spec.checks.map((c,i) => Object.hasOwn(motionFields,c.type) && motionEvaluator(c,frames,checkResults[i]));
  for (const row of frames) {
    const { frame } = row;
    delete row.worst;
    delete row.failures;
    let worst = null;
    const record = (type, value, limit, details = {}) => {
      if (!Number.isFinite(value)) throw Error('F' + frame + ' 出现无效测量值 ' + type);
      const ratio = limit === 0 ? (value > 0 ? value+1 : 0) : value / limit;
      const rule = checkResults[details.check];
      if (!rule && worst && ratio <= worst.ratio) return;
      const hit = {frame,type,value,limit,ratio,...details};
      if (rule?.id !== undefined) hit.id = rule.id;
      if (!worst || ratio > worst.ratio) worst = hit;
      if (rule && ratio > 1) {
        (row.failures ??= []).push(hit);
        rule.status = 'fail';
        rule.firstFailure ??= hit;
        if (rule.lastFailedFrame !== frame) rule.failedFrames++;
        rule.lastFailedFrame = frame;
        if (!rule.worst || ratio > rule.worst.ratio) rule.worst = hit;
      }
    };
    if (reference) {
      const expected = reference[frame], ref = spec.reference;
      for (const joint of ref.joints) {
        const target = expected.positions[joint], actual = row.positions[joint];
        const diff = distanceMm(actual, target);
        const deg = angleDeg(row.rotations[joint],expected.rotations[joint]);
        summary.maxPositionMm = Math.max(summary.maxPositionMm, diff);
        summary.maxRotationDeg = Math.max(summary.maxRotationDeg, deg);
        record('positionMm', diff, ref.toleranceMm, {joint, target, actual});
        record('rotationDeg', deg, ref.toleranceDeg, {joint, target:expected.rotations[joint], actual:row.rotations[joint]});
      }
    }
    for (const [check,c] of spec.checks.entries()) {
      if (frame < c.from || frame > c.to) continue;
      if (motion[check]) {
        motion[check](row, (type,value,limit,details) => record(type,value,limit,{check,...details}));
      } else if (c.type === 'floor') {
        if (!Number.isFinite(row.minY)) throw Error('F' + frame + ' 缺少最低点');
        record('penetrationMm', Math.max(0,-row.minY*1000), c.toleranceMm, {check});
      } else if (c.type === 'rom') {
        record('romOverCount', row.romOverCount, 0, {check});
      } else {
        const actual = anchor(row,c);
        const target = c.type === 'pin' ? anchor(frames[c.from],c) : c.target;
        const mm = distanceMm(actual,target);
        checkResults[check].maxDistanceMm = Math.max(checkResults[check].maxDistanceMm ?? 0,mm);
        record(c.type+'Mm',mm,c.toleranceMm,{check,joint:c.joint,actual,target});
        // A drifting pin can be caused by an interpolated start point, even
        // when the later point is an authored key. Also try inserting the start.
        if (c.type === 'pin' && frame > c.from && mm > c.toleranceMm) {
          scores[c.from] = Math.max(scores[c.from],mm/c.toleranceMm);
        }
      }
    }
    scores.push(worst?.ratio ?? 0);
    row.status = !worst ? 'unchecked' : worst.ratio > 1 ? 'fail' : 'pass';
    if (!worst) continue;
    row.worst = worst;
    summary.checkedFrames++;
    if (row.status === 'fail') {
      summary.failedFrames++;
      summary.firstFailure ??= worst;
    }
    if (!summary.worst || worst.ratio > summary.worst.ratio) summary.worst = worst;
  }
  // A missed contact is reported at its deadline, which may be an authored key.
  // Also let repair insert the reference's earlier frame of first contact.
  if (reference) for (const result of checkResults) {
    if (result.type !== 'contactOrder' || !result.failedFrames) continue;
    const c = spec.checks[result.check];
    if (c.events.some(e => !Object.hasOwn(reference[c.from].surfaceMm ?? {},e.part))) continue;
    for (const [i,event] of contactEvents(c,reference).entries()) {
      if (result.events[i].reason && !event.reason) scores[event.frame] = Math.max(scores[event.frame],2);
    }
  }
  summary.status = !summary.checkedFrames ? 'unchecked' : summary.failedFrames ? 'fail' : 'pass';
  return { summary, scores, spec, checkResults };
}

// Insertion changes implicit key times. Only insert into explicitly timed
// keys on the motion grid, never into holds or over an authored key.
function keyMap(seq, info, frames, dense) {
  const keys = new Map(), start = info.holdStartFrames, count = info.motionFrames;
  const first = frames[start].t, span = frames[start+count-1].t - first;
  if (!(span > 0)) throw Error('--repair-out 需要具有时间跨度的序列');
  for (const key of seq.keyframes) {
    const index = Math.round((key.t-first)/span*(count-1)) + start;
    if (!Number.isFinite(key.t) || index < start || index >= start+count ||
        Math.abs(frames[index].t-key.t) > 1e-6 || keys.has(index)) {
      throw Error('--repair-out 要求每个关键帧有明确的 t 且对应一个不同的输出帧');
    }
    keys.set(index,key);
  }
  if (dense && keys.size !== count) throw Error('--repair-out 的 --reference 必须为每个运动帧提供一个目标姿势');
  if (!keys.has(start) || !keys.has(start+count-1)) throw Error('--repair-out 序列需要首尾姿势');
  return keys;
}

function additions(keys, scores) {
  const ids = [...keys.keys()].sort((a,b) => a-b), picked = [];
  for (let k=1; k<ids.length; k++) {
    let peak = 1, index;
    for (let i=ids[k-1]+1; i<ids[k]; i++) {
      if (scores[i] > peak) { peak = scores[i]; index = i; }
    }
    if (index !== undefined) picked.push(index);
  }
  return picked;
}

export async function auditAnimation(rpc, input, opts, {reference, intent, repair}) {
  async function sample(seq) {
    const info = await rpc('loadSequence', {seq,opts:{...opts,audit:true}});
    const warnings = [...(info.warnings || []), ...info.keyframes.flatMap(k =>
      (k.warnings || []).map(message => 'keyframes[' + k.index + '] ' + message))];
    const frames = [];
    for (let start=0; start<info.totalFrames; start+=64) {
      const count = Math.min(64,info.totalFrames-start);
      const rows = await rpc('sampleSequenceFrames', {start,count});
      if (rows.length !== count || rows.some((r,i) => r.frame !== start+i)) throw Error('动画回读帧号不连续');
      frames.push(...rows);
    }
    return { info, frames, warnings };
  }

  const goal = reference && await sample(reference);
  let seq = input, current = await sample(seq);
  const {info} = current;
  if (goal && ['fps','motionFrames','holdStartFrames','holdEndFrames'].some(k => info[k] !== goal.info[k])) {
    throw Error('--reference 与输入的 fps、运动帧数和首尾停留帧数必须相同');
  }
  const targets = repair && keyMap(reference,goal.info,goal.frames,true);
  const keys = repair && keyMap(seq,info,current.frames,false);
  const history = [];
  for (;;) {
    const {summary,scores,spec,checkResults} = evaluateFrames(current.frames,goal?.frames,intent,current.info.keyframeCount);
    const warnings = { reference:goal?.warnings ?? [], input:current.warnings };
    const blocked = summary.checkedFrames > 0 && (warnings.reference.length || warnings.input.length);
    if (blocked) summary.status = 'fail';
    history.push(summary);
    const add = repair && !blocked && summary.status === 'fail' ? additions(keys,scores) : [];
    if (!add.length || history.length > 12) {
      const stop = blocked ? 'solverWarnings' : !repair || summary.status !== 'fail' ? undefined :
        add.length ? 'roundLimit' : 'noMissingKey';
      const audit = {version:1, fps:info.fps, totalFrames:info.totalFrames,
        ...summary, history, stop, warnings, spec, checkResults};
      return {seq,info:current.info, audit, frames:current.frames};
    }
    summary.addedFrames = add;
    for (const frame of add) {
      // Only the pose comes from the reference. Keep the candidate's timebase.
      keys.set(frame,{...targets.get(frame),t:current.frames[frame].t});
    }
    seq = {...input, keyframes:[...keys.values()].sort((a,b) => a.t-b.t)};
    current = await sample(seq);
  }
}
