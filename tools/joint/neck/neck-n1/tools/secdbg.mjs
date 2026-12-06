// 颈截面调试：node tools/secdbg.mjs <glb> x,y,z ...
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, ...ps] = process.argv.slice(2); const M = await loadModel(mf);
const qx = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ'));
const p = M.P[0]; const I = p.idx.arr; const C0 = M.restW.neck;
const keep = []; for (let t = 0; t < I.length; t += 3) { const c = [0,1,2].map(e => (p.X[3*I[t]+e] + p.X[3*I[t+1]+e] + p.X[3*I[t+2]+e]) / 3); if (Math.hypot(c[0]-C0.x, c[1]-C0.y, c[2]-C0.z) <= 0.22) keep.push(t); }
for (const s of ps) { const [x, y, z] = s.split(',').map(Number); const L = { neck: qx(x, y, z) };
  const { out, W } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0] }); const Y = out[0];
  const A = new T.Vector3().setFromMatrixPosition(W.neck), B = new T.Vector3().setFromMatrixPosition(W.head); const ax = B.clone().sub(A); const l = ax.length(); ax.normalize();
  const res = []; for (const st of [0.0, 0.1, 0.25, 0.4, 0.5]) { const p0 = A.clone().addScaledVector(ax, st * l); const n = ax; const u = new T.Vector3(1, 0, 0); u.sub(n.clone().multiplyScalar(n.dot(u))).normalize(); const w = n.clone().cross(u);
    const pts = []; let far = 0; const d = i => (Y[3*i]-p0.x)*n.x + (Y[3*i+1]-p0.y)*n.y + (Y[3*i+2]-p0.z)*n.z;
    for (const t of keep) { const vv = [I[t], I[t+1], I[t+2]], sv = vv.map(d); if ((sv[0] > 0 && sv[1] > 0 && sv[2] > 0) || (sv[0] < 0 && sv[1] < 0 && sv[2] < 0)) continue;
      for (let e = 0; e < 3; e++) { const a = vv[e], b = vv[(e+1)%3], sa = sv[e], sb = sv[(e+1)%3]; if ((sa > 0) === (sb > 0)) continue; const k = sa / (sa - sb);
        const X = Y[3*a] + k*(Y[3*b]-Y[3*a]) - p0.x, Yy = Y[3*a+1] + k*(Y[3*b+1]-Y[3*a+1]) - p0.y, Z = Y[3*a+2] + k*(Y[3*b+2]-Y[3*a+2]) - p0.z; if (X*X+Yy*Yy+Z*Z > 0.0064) { far++; continue; } pts.push([X*u.x+Yy*u.y+Z*u.z, X*w.x+Yy*w.y+Z*w.z]); } }
    const ex = pts.length ? [Math.min(...pts.map(q => q[0])), Math.max(...pts.map(q => q[0])), Math.min(...pts.map(q => q[1])), Math.max(...pts.map(q => q[1]))].map(v => (v*100).toFixed(1)) : [];
    res.push(`s${st}: n${pts.length} far${far} ext[${ex}]`); }
  console.log(s, 'neckP', A.toArray().map(v=>v.toFixed(3)), 'len', l.toFixed(3), res.join(' | ')); }
