// node tools/axes.mjs <glb>：小腿轴（足→小腿静止方向，6 位小数）供 at1 params
import { loadModel } from '../lib/rig.mjs'; const M = await loadModel(process.argv[2]);
for (const s of ['left', 'right']) { const v = M.restW[s + 'Shin'].clone().sub(M.restW[s + 'Foot']).normalize(); console.log(s, JSON.stringify([v.x, v.y, v.z].map(x => +x.toFixed(6)))); }
