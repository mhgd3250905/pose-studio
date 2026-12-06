// 静止网格侧面剖面：每 5 mm 高度带内各图元 |x| 最大（左右分开）及该点 z
import { readGlb, meshData, rig, restPos } from '../lib/glb.mjs';
const g = await readGlb(process.argv[2]); const R = rig(g); const P = meshData(g); const prims=[0,1,2];
const Y0=+ (process.argv[3]||0.95), Y1=+(process.argv[4]||1.25), dy=0.005;
const rows=[];
for (let y=Y0;y<Y1;y+=dy){const r=[y.toFixed(3)];for(const pi of prims){const X=restPos(R,P[pi]);let L=-1,Rr=-1,zl=0,zr=0;for(let i=0;i<P[pi].pos.n;i++){const yy=X[3*i+1];if(yy<y||yy>=y+dy)continue;const x=X[3*i];if(Math.abs(X[3*i+2])>0.2)continue;if(x>L){L=x;zl=X[3*i+2]}if(-x>Rr){Rr=-x;zr=X[3*i+2]}} r.push(L>0?`${(L*1000).toFixed(1)}@${(zl*1000).toFixed(0)}`:'-', Rr>0?(Rr*1000).toFixed(1):'-');}rows.push(r.join('\t'));}
console.log('y\tskinL\tskinR\tshirtL\tshirtR\tpantsL\tpantsR');console.log(rows.join('\n'));
