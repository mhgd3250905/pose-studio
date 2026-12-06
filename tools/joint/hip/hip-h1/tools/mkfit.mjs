// 常规 fit 8 姿势（= regress 的 fit 组，jobs-final-c15.json）→ 带 sides 的姿势表
import fs from 'fs'; import * as T from 'three'; const V = `${process.env.PS_JOINT}`;
const qE = e => new T.Quaternion().setFromEuler(new T.Euler(...e.map(x => x * Math.PI / 180), 'XYZ')).toArray();
const fit = JSON.parse(fs.readFileSync(V + '/qa/jobs-final-c15.json', 'utf8')).filter(j => j.pose || j.base).map(j => { const base = j.base ? JSON.parse(fs.readFileSync(V + '/wrist-wb/site/anim/' + j.base + '-v3r3.json', 'utf8')) : null;
  const q = { ...(base ? base.frames[0].q : {}) }; for (const [k, v] of Object.entries(j.pose?.q || {})) q[k] = v; for (const [k, v] of Object.entries(j.pose?.e || {})) q[k] = qE(v); return { id: j.id, set: 'F', q, p: j.pose?.p || (base ? base.frames[0].p : [0, 0.96, 0]), sides: ['left', 'right'] }; });
fs.writeFileSync(process.argv[2], JSON.stringify(fit)); console.log(fit.map(f => f.id).join(' '));
