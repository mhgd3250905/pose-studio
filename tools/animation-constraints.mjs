// Motion constraints operate on evaluated frames, with fresh state for each repair pass.
export const motionFields = {
  angle: ['from','to','joints','minDeg','maxDeg'],
  height: ['from','to','joint','part','minMm','maxMm'],
  trend: ['from','to','joint','part','axis','direction','toleranceMm','minTravelMm'],
  turn: ['from','to','joints','plane','minDeg','maxDeg'],
  contactOrder: ['from','to','events'],
};

const axes = 'xyz';
const degrees = 180 / Math.PI;
const eventFields = ['part','state','thresholdMm','earliest','latest'];

export function validateMotion(c, label, known, frames) {
  function require(ok, message) {
    if (!ok) throw Error(label + ' ' + message);
  }
  function bounds(lo, hi, angle = false) {
    const low = c[lo], high = c[hi];
    require((low !== undefined || high !== undefined) &&
      [low,high].every(v => v === undefined || (Number.isFinite(v) && (!angle || (v >= 0 && v <= 180)))) &&
      !(low > high), lo + ' / ' + hi + ' 需要至少一个有效边界，且下限不大于上限');
  }
  function part(id) {
    require(typeof id === 'string' && Object.hasOwn(frames[c.from].surfaceMm ?? {}, id),
      '缺少表面采样 ' + id + '，请检查 --audit-out 中的 surfaceMm');
  }
  if (['trend','turn','contactOrder'].includes(c.type)) require(c.to > c.from, '需要至少两帧');
  if (c.type === 'angle' || c.type === 'turn') {
    const n = c.type === 'angle' ? 3 : 2;
    require(Array.isArray(c.joints) && c.joints.length === n && new Set(c.joints).size === n &&
      c.joints.every(known), 'joints 需要 ' + n + ' 个不同的有效关节');
    bounds('minDeg','maxDeg',c.type === 'angle');
    if (c.type === 'turn') require(['xy','xz','yz'].includes(c.plane), 'plane 可用 xy、xz、yz');
  } else if (c.type === 'contactOrder') {
    require(Array.isArray(c.events) && c.events.length >= 2, 'events 至少需要两个事件');
    const states = new Map();
    for (const [i,e] of c.events.entries()) {
      const field = 'events[' + i + ']';
      require(e && typeof e === 'object' && !Array.isArray(e) && Object.keys(e).every(k => eventFields.includes(k)), field + ' 包含无效字段');
      part(e.part);
      require(['touch','lift'].includes(e.state) && states.get(e.part) !== e.state, field + ' 同一部位应交替使用 touch 和 lift');
      states.set(e.part,e.state);
      require(Number.isFinite(e.thresholdMm) && e.thresholdMm >= 0, field + '.thresholdMm 需要非负数');
      const lo = e.earliest === undefined ? c.from : e.earliest;
      const hi = e.latest === undefined ? c.to : e.latest;
      require(Number.isSafeInteger(lo) && Number.isSafeInteger(hi) &&
        c.from <= lo && lo <= hi && hi <= c.to, field + ' earliest / latest 区间无效');
    }
  } else {
    require((c.part === undefined) !== (c.joint === undefined), '请指定 joint 或 part 其中一项');
    if (c.part !== undefined) part(c.part);
    else require(known(c.joint), 'joint 关节无效');
    if (c.type === 'height') bounds('minMm','maxMm');
    else {
      require(c.axis === undefined || ['x','y','z'].includes(c.axis), 'axis 可用 x、y、z');
      require(c.part === undefined || (c.axis ?? 'y') === 'y', '表面只能测量 y 轴高度');
      require(['increasing','decreasing'].includes(c.direction), 'direction 可用 increasing 或 decreasing');
      require(Number.isFinite(c.toleranceMm) && c.toleranceMm >= 0, 'toleranceMm 需要非负数');
      require(Number.isFinite(c.minTravelMm) && c.minTravelMm > 0, 'minTravelMm 需要正数');
    }
  }
}

function surface(row, part) {
  const value = row.surfaceMm?.[part];
  if (!Number.isFinite(value)) throw Error('F' + row.frame + ' 缺少表面采样 ' + part);
  return value;
}

function difference(row, a, b) {
  return row.positions[a].map((x,i) => x-row.positions[b][i]);
}

// Each part has its own cursor. Looking for the shoulder only AFTER finding
// the hand would incorrectly accept an early shoulder landing.
export function contactEvents(c, frames) {
  const next = new Map();
  let previous;
  return c.events.map(e => {
    let frame = null, heightMm = null;
    for (let i = next.get(e.part) ?? c.from; i <= c.to; i++) {
      const y = surface(frames[i], e.part);
      if (e.state === 'touch' ? y <= e.thresholdMm : y > e.thresholdMm) {
        frame = i;
        heightMm = y;
        break;
      }
    }
    next.set(e.part, frame === null ? c.to + 1 : frame + 1);
    const reason = frame === null ? 'missing' : frame < (e.earliest ?? c.from) ? 'early' :
      frame > (e.latest ?? c.to) ? 'late' : frame <= previous ? 'outOfOrder' : undefined;
    if (frame !== null) previous = Math.max(previous ?? -1,frame);
    return {...e, frame, heightMm, reason};
  });
}

// Emit actual measurements and a nonnegative excess. A positive excess is
// scored against zero by the same mechanism as ROM violations.
export function motionEvaluator(c, frames, result) {
  const joints = c.joints;
  const point = c.part ? {part:c.part} : {joint:c.joint};
  const measure = row => c.part ? surface(row,c.part) : row.positions[c.joint][axes.indexOf(c.axis ?? 'y')] * 1000;
  if (c.type === 'contactOrder') result.events = contactEvents(c,frames);
  let start, peak, prev, turn = 0, invalid;
  return (row, report) => {
    const i = row.frame;
    function range(type, actual, min, max, details) {
      if (!Number.isFinite(actual)) throw Error('F' + i + ' 无效测量值 ' + type);
      const excess = Math.max(0,(min ?? -Infinity)-actual,actual-(max ?? Infinity));
      if (c.type === 'angle' || c.type === 'height') {
        if (!result.low || actual < result.low.value) result.low = {frame:i,value:actual};
        if (!result.high || actual > result.high.value) result.high = {frame:i,value:actual};
      }
      // Suppress roundoff at inclusive boundaries (e.g. 89.99999999999999°).
      report(type,excess <= 1e-9 ? 0 : excess,0,{...details,actual,min,max});
    }
    if (c.type === 'angle') {
      const [a,b,d] = joints;
      const u = difference(row,a,b), v = difference(row,d,b);
      if (Math.min(Math.hypot(...u),Math.hypot(...v)) < 1e-8) return report('angleDeg',1,0,{joints,reason:'zeroLength'});
      const dot = u.reduce((sum,x,k) => sum + x*v[k],0);
      const cross = Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]);
      const angle = Math.atan2(cross,dot) * degrees;
      range('angleDeg',angle,c.minDeg,c.maxDeg,{joints});
    } else if (c.type === 'height') {
      range('heightMm',measure(row),c.minMm,c.maxMm,point);
    } else if (c.type === 'trend') {
      const y = measure(row) * (c.direction === 'increasing' ? 1 : -1);
      if (i === c.from) start = peak = y;
      peak = Math.max(peak,y);
      const travel = y-start;
      result.maxBacktrackMm = Math.max(result.maxBacktrackMm ?? 0,peak-y);
      range('backtrackMm',peak-y,0,c.toleranceMm,{...point,travelMm:travel});
      if (i === c.to) {
        result.travelMm = travel;
        range('travelMm',travel,c.minTravelMm,undefined,point);
      }
    } else if (c.type === 'turn') {
      const [a,b] = c.plane;
      const v = difference(row,joints[1],joints[0]);
      const x = v[axes.indexOf(a)], y = v[axes.indexOf(b)];
      const current = Math.atan2(y,x);
      const delta = current - (prev ?? current);
      const step = Math.atan2(Math.sin(delta),Math.cos(delta)) * degrees;
      if (!Number.isFinite(step) || Math.hypot(x,y) < 1e-8 || Math.abs(step) >= 180-1e-8) {
        invalid = true;
        return report('turnDeg',1,0,{joints,reason:'ambiguousProjection'});
      }
      prev = current;
      turn += step;
      if (i === c.to && !invalid) {
        result.turnDeg = turn;
        range('turnDeg',turn,c.minDeg,c.maxDeg,{joints,plane:c.plane});
      }
    } else {
      for (const [event,e] of result.events.entries()) {
        if (i !== (e.frame ?? e.latest ?? c.to)) continue;
        const excess = e.reason === 'early' ? e.earliest-i : e.reason === 'late' ? i-e.latest : e.reason ? 1 : 0;
        report('contactOrder',excess,0,{event,part:e.part,state:e.state,actual:e.frame,reason:e.reason});
      }
    }
  };
}
