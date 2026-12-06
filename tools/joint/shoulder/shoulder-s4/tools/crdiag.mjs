// 压扁三角形（面积 < 静止 25%）在上臂局部 (s, r, a) 的分布 + 静止位置（相对枢轴 mm）
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; WA.on = true; WA.mode = 'sepa';
const [mf, pf, pid, side = 'left'] = process.argv.slice(2); const M = await loadModel(mf); const P = JSON.parse(fs.readFileSync(pf)).find(p => p.id === pid); const sg = side === 'left' ? 1 : -1;
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); const { out, W } = skinAll(M, L, [0, 0.9633286653284275, 0.0082285], { mask: M.dqsMask, prims: [0, 1] });
const A = new T.Vector3().setFromMatrixPosition(W[side + 'UpperArm']), B = new T.Vector3().setFromMatrixPosition(W[side + 'Forearm']); const ax = B.clone().sub(A); const l = ax.length(); ax.normalize();
const Rinv = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().extractRotation(W[side + 'UpperArm'])).invert(); const P0 = M.restW[side + 'UpperArm'];
const area = (X, a, b, c) => { const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; return Math.hypot(u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]) / 2; };
const H = {}; const rows = [];
for (const pi of [0, 1]) { const p = M.P[pi], X = p.X, Y = out[pi], I = p.idx.arr; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t], I[t+1], I[t+2]]; const cr = [0, 1, 2].map(k => (X[3*a+k] + X[3*b+k] + X[3*c+k]) / 3); if (sg * cr[0] <= 0.02) continue;
  const cy = new T.Vector3((Y[3*a]+Y[3*b]+Y[3*c])/3, (Y[3*a+1]+Y[3*b+1]+Y[3*c+1])/3, (Y[3*a+2]+Y[3*b+2]+Y[3*c+2])/3); if (cy.distanceTo(A) > 0.13) continue; const A0 = area(X, a, b, c), A1 = area(Y, a, b, c); if (!(A1 < 0.25 * A0)) continue;
  const y = cy.clone().sub(A); const s = y.dot(ax) / l; const rv = y.clone().addScaledVector(ax, -y.dot(ax)); const el = rv.clone().applyQuaternion(Rinv); const ang = (Math.atan2(el.z, el.y) * 180 / Math.PI + 360) % 360;
  const key = `s${(Math.floor(s * 10) / 10).toFixed(1)} a${Math.floor(ang / 45) * 45}`; H[key] = (H[key] || 0) + 1; rows.push([pi, s, rv.length(), ang, (sg * (cr[0] - P0.x)) * 1000, (cr[1] - P0.y) * 1000, (cr[2] - P0.z) * 1000]); } }
console.log('总', rows.length); console.log(Object.entries(H).sort((a, b) => b[1] - a[1]).slice(0, 20).map(e => e.join(':')).join('  '));
const q = (k) => { const v = rows.map(r => r[k]).sort((a, b) => a - b); return [0.1, 0.5, 0.9].map(f => v[Math.floor(f * (v.length - 1))].toFixed(3)).join('/'); };
console.log('s', q(1), 'r', q(2), 'ang', q(3), '静止 外/上/前 mm', q(4), q(5), q(6));
