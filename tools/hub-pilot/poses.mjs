import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const studio = fileURLToPath(new URL('../../', import.meta.url));
const seedId = 'seed-kaige-airchair-a-01';

// Materialize a real Next 03 agent spec. Do not ship the personal library,
// photos, raw share code, or an opaque reference to a previous editor session.
async function exportAirChair(outputDir) {
  const library = JSON.parse(await readFile(path.join(studio, 'site/seed-assets.json'), 'utf8'));
  const seed = library.assets.find(a => a.id === seedId);
  if (seed?.base !== 'bboy-airchair-a' || !seed.code?.startsWith('PS1.')) {
    throw new Error('缺少 Air Chair A 静态姿势原件');
  }
  const file = path.join(outputDir, 'air-chair-a.json');
  const env = { ...process.env };
  if (!env.CHROMIUM_PATH && process.platform === 'win32') {
    const chrome = path.join(env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe');
    if (existsSync(chrome)) env.CHROMIUM_PATH = chrome;
  }
  // The original PS1 has lim=0. V4 resets this on import, changing the left
  // forearm on a second apply unless we retain that choice in this spec.
  const result = spawnSync(process.execPath, [
    path.join(studio, 'tools/pose-cli.mjs'), 'apply', '-', '--no-daemon', '--spec-out', file,
  ], { env, encoding: 'utf8', input: JSON.stringify({ code: seed.code, rom: { on: false } }), timeout: 150000 });
  if (result.error) throw result.error;
  if (result.status || !JSON.parse(result.stdout).ok) throw new Error('Air Chair A 导出失败 ' + result.stderr);
  const spec = JSON.parse(await readFile(file, 'utf8'));
  if (spec.base !== seed.base || !spec.pose?.leftForearm || spec.rom?.on !== false) {
    throw new Error('Air Chair A 导出未保留原始姿势或限位模式');
  }
}

async function reference(root, sourcePath) {
  const bytes = await readFile(path.join(root, sourcePath));
  return {
    data: JSON.parse(bytes.toString('utf8')),
    origin: { repository: '3D-Pose-Hub', path: sourcePath, sha256: createHash('sha256').update(bytes).digest('hex') },
  };
}

export async function buildPoses(hubRoot, outputDir) {
  const flare = await reference(hubRoot, 'runtime/public/coach/flare-sequence.json');
  const air = await reference(hubRoot, 'tools/airflare-r2-v39/track/breaking-airflare-r9g.json');
  if (flare.data.format !== 'flare-demonstration' || flare.data.version !== 1 || !flare.data.steps?.length) {
    throw new Error('无法识别地面 Flare 关键姿势');
  }
  const steps = flare.data.steps.map(({ id, name, phase, sourceStepNumber, mirrored, pose }) => {
    const hands = ['left', 'right'];
    if (!hands.every(side => typeof pose?.limbs?.[side]?.handLocked === 'boolean')) {
      throw new Error('Flare 缺少支撑手信息 ' + id);
    }
    // The labels describe the stage direction. Use the actual character's hand locks.
    const supportHands = hands.filter(side => pose.limbs[side].handLocked);
    return { id, name, phase, sourceStepNumber, mirrored, supportHands, pose };
  });
  const { id, name, model, fps, count, phases, frames } = air.data;
  if (id !== 'breaking-airflare' || !(fps > 0) || !frames?.length || frames.length !== count ||
      !frames.every(f => f.p?.length === 3 && f.q?.pelvis?.length === 4 && Array.isArray(f.lock))) {
    throw new Error('Air Flare 主轨帧数据不完整');
  }
  await mkdir(outputDir, { recursive: true });
  await exportAirChair(outputDir);
  const common = { format: 'pose-hub-breaking-reference@1', usage: 'reference-only' };
  await writeFile(path.join(outputDir, 'flare.ref.json'), JSON.stringify({
    ...common, id: 'flare', origin: flare.origin, name: flare.data.title,
    revision: flare.data.revision?.name, period: flare.data.period,
    guide: '首尾重复用于闭环。supportHands 为人物自身的支撑手，依据 handLocked 判断。保留原 IK 目标和关节方向。',
    steps,
  }, null, 2) + '\n');
  await writeFile(path.join(outputDir, 'air-flare.ref.json'), JSON.stringify({
    ...common, id, origin: air.origin, name, revision: 'r9g', model, fps, count,
    guide: '主轨含起势、三圈与收势。phases 的 f 是从零开始的帧号。p、q、lock 保留原轨道数据，不含 AF 辅助形变骨，不能直接用作 Next 03 的 animate 配方。',
    phases, frames,
  }) + '\n');
}
