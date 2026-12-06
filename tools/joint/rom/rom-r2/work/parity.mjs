import * as P0 from '../../rom-r1/rom.mjs';
import * as N from '../site/rom.js';
const T = N.makeTable();
let rnd = 12345; const rand = () => { rnd = (rnd * 1103515245 + 12345) % 2147483648; return rnd / 2147483648; };
const rq = s => { const e = [(rand()*2-1)*s,(rand()*2-1)*s,(rand()*2-1)*s]; return N.eulerToQ(e); };
let maxd = {}, n = 0;
for (let k = 0; k < 3000; k++) {
  const P = {}; for (const id of N.LIMITED) P[id] = rq(k % 3 === 0 ? 40 : k % 3 === 1 ? 90 : 170);
  const Q3 = Object.fromEntries(Object.entries(P).map(([i, q]) => [i, new P0.T.Quaternion(q.x, q.y, q.z, q.w)]));
  const a = P0.checkPose(Q3), b = N.checkPose(P, T);
  for (const id of N.LIMITED) { const d = Math.abs(a[id].worst - b[id].worst); if (d > (maxd[id] || 0)) maxd[id] = d; }
  n++;
}
console.log('poses', n); console.log(Object.entries(maxd).map(([k, v]) => k + ':' + v.toFixed(4)).join(' '));
