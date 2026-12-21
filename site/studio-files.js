// Single source for the workbench's download envelopes and local CLI imports.
export const studioKinds = {
  pose: ['当前姿势', 'apply', '当前帧的身体和双手，不含造型、场景和机位'],
  hand: ['双手手型', 'hand', '左右手预设及自定义指节角度'],
  look: ['人物造型', 'look', '体型、服装、配色、发型、表情和画风'],
  object: ['所选物品', 'object', '包含所选物品的下级部件和上级变换'],
  world: ['场景与灯光', 'world', '场景、背景、灯光和全部物品'],
  camera: ['静态机位', 'camera', '位置、目标、视场角和投影方式'],
  'camera-track': ['运镜轨迹', 'camera', '已载入序列的机位和运镜'],
  animation: ['动画', 'animate', '已载入的动作序列，不含造型、场景和机位'],
  project: ['完整工程', 'project', '当前帧、造型、场景、灯光、机位和已载入序列'],
};
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);

// A downloaded V5 pose contains local quaternions and its original Studio code.
// Never interpret those quaternions as an Euler patch or mine a multi-pose backup.
export function studioCode(text) {
  const raw = text.trim();
  if (!raw) throw new Error('分享码文件为空');
  if (!raw.startsWith('{') && !raw.startsWith('[')) return raw;
  const pose = JSON.parse(raw);
  if (pose?.format !== 'pose-studio-v5pose@1' || typeof pose.code !== 'string' || !/^PSA?1\.[\w+$-]+$/.test(pose.code.trim())) {
    throw new Error('需要单条 PS1 / PSA1 分享码，或带 code 的 pose-studio-v5pose@1 文件');
  }
  return pose.code.trim();
}

export function readStudioFile(text, purpose = 'apply') {
  const raw = text.replace(/^\uFEFF/, '');
  const item = JSON.parse(raw);
  if (!record(item)) throw new Error('需要一个 JSON 对象');
  if (item.format === 'pose-studio-v5pose@1') {
    if (purpose !== 'apply') throw new Error('V5 静态姿势请使用 apply 或 patch');
    return { code: studioCode(raw) };
  }
  if (!Object.hasOwn(item,'payload') && !(item.type && item.format)) return item;
  const {type, format, payload} = item;
  if (!Object.hasOwn(studioKinds,type) || studioKinds[type][1] !== format || !record(payload)) {
    throw new Error('工作台文件的 type、format 与 payload 不匹配');
  }
  if (purpose === 'world') {
    if (!['world','object','project'].includes(type) || !Object.hasOwn(payload,'world')) {
      throw new Error('--world 需要场景、物品或包含场景的工程');
    }
  } else if (purpose === 'animate') {
    if (type === 'camera-track' && payload.cameraTrack) {
      const {camera, cameraTrack, duration, start} = payload;
      return {camera, cameraTrack, duration, keyframes:[{t:start ?? 0}]};
    }
    if (type !== 'animation' && !(type === 'project' && payload.sequence)) {
      throw new Error('animate 需要动画、运镜或包含序列的工程');
    }
  } else if (type === 'animation' || type === 'camera-track' || payload.sequence) {
    throw new Error('动画或运镜文件请使用 animate');
  }
  return payload;
}
