// 原髋 108 降采样（= regress-k2 ds 过滤）→ 带 sides 的姿势表
import fs from 'fs'; const V = `${process.env.PS_JOINT}`;
const sweep = JSON.parse(fs.readFileSync(V + '/qa/sweep-poses.json', 'utf8'));
const ds = sweep.filter(P => { const [f, a] = P.L; if (P.set === 'H1' || P.set === 'H2') return f % 30 === 0 && (a + 30) % 30 === 0; if (P.set === 'H3') { const [g, b] = P.R; return (f + g) % 90 === 0 && a !== 15; } return false; });
fs.writeFileSync(process.argv[2], JSON.stringify(ds.map(P => ({ ...P, sides: P.set === 'H1' ? ['left'] : ['left', 'right'] })))); console.log(ds.length);
