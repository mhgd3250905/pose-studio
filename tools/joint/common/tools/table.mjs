// node table.mjs cmp.json A B：关键指标对照
import fs from 'node:fs'; const [f, A, B] = process.argv.slice(2); const R = JSON.parse(fs.readFileSync(f, 'utf8'));
const vis = { lShoulder: '1', rShoulder: '1', lHip: '2', rHip: '2' };
for (const pid of Object.keys(R[A])) { const row = [pid.padEnd(32)];
  for (const k of ['lShoulder', 'rShoulder', 'lHip', 'rHip']) { const a = R[A][pid][k], b = R[B][pid][k]; const ca = a.crease[vis[k]], cb = b.crease[vis[k]];
    row.push(`${k} 体积${(a.worst.area * 100).toFixed(0)}→${(b.worst.area * 100).toFixed(0)}% 外尖${ca.vex999.toFixed(0)}→${cb.vex999.toFixed(0)}(${ca.vex30}→${cb.vex30}) 内折${ca.cav45}→${cb.cav45} 翻${ca.flips}→${cb.flips}`); }
  console.log(row.join(' | ')); }
