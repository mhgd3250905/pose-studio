import { loadModel } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]); for (const pi of [1,2]) { const p = M.P[pi], ix = p.idx.arr, X = p.X; let f = 0, b = 0;
for (let t = 0; t < ix.length; t += 3) { const a = ix[t], bb = ix[t+1], c = ix[t+2]; const cz = (X[3*a+2]+X[3*bb+2]+X[3*c+2])/3, cy=(X[3*a+1]+X[3*bb+1]+X[3*c+1])/3, cx=(X[3*a]+X[3*bb]+X[3*c])/3; if (cy < 0.8 || cy > 1.1 || cz < 0.08 || Math.abs(cx) > 0.08) continue;
 const u=[X[3*bb]-X[3*a],X[3*bb+1]-X[3*a+1],X[3*bb+2]-X[3*a+2]], v=[X[3*c]-X[3*a],X[3*c+1]-X[3*a+1],X[3*c+2]-X[3*a+2]]; const nz=u[0]*v[1]-u[1]*v[0]; if (nz>0) f++; else b++; } console.log(pi,'front-facing +z',f,'-z',b); }
