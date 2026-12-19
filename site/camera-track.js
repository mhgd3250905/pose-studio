// 运镜只取决于采样时间和该帧关节位置，跳帧、倒放和导出缩略图无需重放。
const eases = ['linear', 'in', 'out', 'inout'];
export const cameraTrackSchema = {
  keys: '可选。每键 t 为动作时间轴上的秒数，不能重复。p、target、f、roll 至少填一项，省略的沿用前值。首键前从初始机位插值，末键后保持。',
  p: '相机位置 [x,y,z]，单位米',
  target: '注视点 [x,y,z]，单位米',
  f: '视场角，单位度，大于 0 且小于 180',
  roll: '可选。荷式斜拍角度，单位度，范围 -28 到 28，在相邻镜头键之间平滑插值',
  ease: eases.slice(),
  follow: '可选关节 ID。p 和 target 改为沿世界坐标轴相对该关节的偏移，默认看向关节并保留初始视线方向和距离。',
  orbit: '可选。全程绕当前注视点沿世界 Y 轴匀速转动的总度数，正值从 +Z 转向 +X。单独传 { "orbit": 360 } 可环绕一周。',
  wave: '可选。竖直波浪起伏幅度（米，0 到 1.5），首尾平滑衔接，常与 orbit: 360 搭配实现子弹时间波浪环拍。',
  example: { follow: 'pelvis', keys: [
    { t: 0, p: [0, 0.4, 4], target: [0, 0.2, 0] },
    { t: 1, p: [0, 0.3, 2.5], f: 32, ease: 'inout' },
  ] },
};

function fields(value, path, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${path} 需要对象`);
  const bad = Object.keys(value).find(k => !allowed.includes(k));
  if (bad !== undefined) throw new Error(`${path} 不支持字段 ${bad}`);
}

function vector(v, path) {
  if (!Array.isArray(v) || v.length !== 3 || ![v[0], v[1], v[2]].every(Number.isFinite)) {
    throw new Error(`${path} 需要三个有限坐标值`);
  }
  return v.slice();
}

function direction(p, target, path) {
  const d = p.map((x, i) => x - target[i]);
  const length = Math.hypot(...d);
  if (!Number.isFinite(length)) throw new Error(`${path} 相机距离超出范围`);
  if (!length) throw new Error(`${path} 相机位置和目标不能重合`);
  return d.map(x => x / length);
}

// 与动作序列一致，缓动定义在到达的关键帧上。
function eased(u, ease) {
  if (ease === 'in') return u * u;
  if (ease === 'out') return 1 - (1 - u) ** 2;
  if (ease === 'inout') return u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2;
  return u;
}

export function createCameraTrack(track, initialCamera, { start, end, joints }) {
  fields(track, 'cameraTrack', ['keys', 'follow', 'orbit', 'wave']);
  const { keys = [], follow, orbit = 0, wave = 0 } = track;
  if (!Number.isFinite(start) || start < 0 || !Number.isFinite(end) || end <= start) {
    throw new Error('cameraTrack 需要有效的起止时间');
  }
  if (follow !== undefined && (typeof follow !== 'string' || !joints.includes(follow))) {
    throw new Error('cameraTrack.follow 需要有效关节 ID');
  }
  if (!Number.isFinite(orbit)) throw new Error('cameraTrack.orbit 必须是有限度数');
  if (!Number.isFinite(wave) || wave < 0 || wave > 1.5) throw new Error('cameraTrack.wave 须为 0 到 1.5 的有限米数');
  if (!Array.isArray(keys) || (track.keys !== undefined && !keys.length)) {
    throw new Error('cameraTrack.keys 需要非空数组');
  }
  if (!keys.length && !follow && !orbit && !wave) throw new Error('cameraTrack 需要 keys、follow、orbit 或 wave');

  const { f, o, l, r, fl } = initialCamera;
  const p = vector(initialCamera.p, 'cameraTrack 初始机位.p');
  const target = vector(initialCamera.t, 'cameraTrack 初始机位.t');
  if (!Number.isFinite(f) || f <= 0 || f >= 180) throw new Error('cameraTrack 初始机位.f 视场角无效');
  const initRoll = Number.isFinite(r) ? r : 0;
  const initial = { t: start, f, roll: initRoll, p: follow ? p.map((x, i) => x - target[i]) : p,
    target: follow ? [0, 0, 0] : target };
  let prevDir = direction(p, target, 'cameraTrack 初始机位');
  const sorted = Array.from(keys, (key, i) => {
    const path = `cameraTrack.keys[${i}]`;
    fields(key, path, ['t', 'p', 'target', 'f', 'roll', 'ease']);
    if (!Number.isFinite(key.t) || key.t < start || key.t > end) throw new Error(`${path}.t 必须在 ${start} 到 ${end} 秒之间`);
    if (key.p === undefined && key.target === undefined && key.f === undefined && key.roll === undefined) {
      throw new Error(`${path} 需要 p、target、f 或 roll`);
    }
    if (key.ease !== undefined && !eases.includes(key.ease)) throw new Error(`${path}.ease 无效`);
    if (key.f !== undefined && !(Number.isFinite(key.f) && key.f > 0 && key.f < 180)) throw new Error(`${path}.f 视场角无效`);
    if (key.roll !== undefined && !(Number.isFinite(key.roll) && Math.abs(key.roll) <= 28)) throw new Error(`${path}.roll 须在 -28 到 28 度之间`);
    return { key, path };
  }).sort((a, b) => a.key.t - b.key.t);

  const frames = [];
  if (sorted[0]?.key.t !== start) frames.push(initial);
  for (const { key, path } of sorted) {
    const prev = frames.at(-1) ?? initial;
    if (frames.length && prev.t === key.t) throw new Error(`${path}.t 与其他镜头关键帧重复`);
    const frame = {
      t: key.t, ease: key.ease, f: key.f ?? prev.f, roll: key.roll ?? prev.roll,
      p: key.p === undefined ? prev.p : vector(key.p, path + '.p'),
      target: key.target === undefined ? prev.target : vector(key.target, path + '.target'),
    };
    const dir = direction(frame.p, frame.target, path);
    // 两端的相对向量反向时，线性插值必经原点，缓动只会改变穿过的时间。
    if (frames.length && dir.every((x, i) => Math.abs(x + prevDir[i]) < 1e-12)) {
      throw new Error(`${path} 插值时相机位置和目标会重合，请改用 orbit 或增加中间机位`);
    }
    prevDir = dir;
    frames.push(frame);
  }

  return function sample(time, getJoint) {
    if (!Number.isFinite(time)) throw new Error('cameraTrack 采样时间必须为有限数值');
    const t = Math.max(start, Math.min(end, time));
    let i = 0;
    while (i + 1 < frames.length && frames[i + 1].t <= t) i++;
    const a = frames[i], b = frames[i + 1] ?? a;
    const u = a === b ? 0 : eased((t - a.t) / (b.t - a.t), b.ease);
    const lerp = (x, y) => x * (1 - u) + y * u;
    const pos = a.p.map((x, i) => lerp(x, b.p[i]));
    const aim = a.target.map((x, i) => lerp(x, b.target[i]));
    const phase = (t - start) / (end - start);
    const degrees = (orbit * phase) % 360;
    if (degrees) {
      const angle = degrees * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
      const x = pos[0] - aim[0], z = pos[2] - aim[2];
      pos[0] = aim[0] + x * c + z * s;
      pos[2] = aim[2] + z * c - x * s;
    }
    if (wave) {
      const baseY = pos[1];
      const lift = baseY < 0.45
        ? (0.5 - 0.5 * Math.cos(phase * Math.PI * 2)) * wave
        : Math.sin(phase * Math.PI * 2) * wave;
      pos[1] = fl ? Math.max(0.045, baseY + lift) : baseY + lift;
    }
    if (follow) {
      const origin = vector(getJoint?.(follow), 'cameraTrack.follow ' + follow);
      for (let j = 0; j < 3; j++) {
        pos[j] += origin[j];
        aim[j] += origin[j];
      }
    }
    direction(pos, aim, 'cameraTrack');
    const roll = lerp(a.roll, b.roll);
    return {
      p: pos, t: aim, f: lerp(a.f, b.f),
      ...(o ? { o } : {}),
      ...(l ? { l } : {}),
      ...(Math.abs(roll) > 0.01 ? { r: +roll.toFixed(2) } : {}),
      ...(fl ? { fl } : {}),
    };
  };
}
