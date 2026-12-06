// 由蒙皮权重算每个顶点的接触属性 (w, s)；build 与 CPU 量测共用
import { T } from './rig.mjs';
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const JOINTS = {
  hip: ['left', 'right'].map(s => ({ key: s + 'Hip', parent: 'pelvis', child: s + 'Thigh', tip: s + 'Shin', blend: s + 'HipBlend', fam: /^(Thigh|Shin|Foot|Patella)$/, side: s, other: (s === 'left' ? 'right' : 'left') })),
  shoulder: ['left', 'right'].map(s => ({ key: s + 'Shoulder', parent: s + 'Scapula', child: s + 'UpperArm', tip: s + 'Forearm', blend: s + 'ShoulderBlend', fam: /^(UpperArm|Forearm|Hand|ForearmTwist\d+|WristBend\d+)$/, side: s, other: (s === 'left' ? 'right' : 'left') })),
};
export const JC_FALL = { hip: [0.16, 0.30], shoulder: [0.12, 0.24] };
// names: 骨名数组；X 静止位置；J/Wt：每顶点 4 个骨索引与权重（0..1）；restW；→ Float32Array 4n
export function jcAttr(kind, names, restW, X, Jarr, Warr, n, fall = JC_FALL[kind]) {
  const out = new Float32Array(4 * n); const JS = JOINTS[kind];
  const cls = JS.map(J => names.map(nm => { if (nm.startsWith(J.blend)) return { f: +nm.slice(J.blend.length) / 4 };
    if (nm.startsWith(J.side) && J.fam.test(nm.slice(J.side.length))) return { f: 1 };
    if (nm.startsWith(J.other) && (J.fam.test(nm.slice(J.other.length)) || nm.startsWith(J.other + (kind === 'hip' ? 'HipBlend' : 'ShoulderBlend')))) return { ex: 1 };
    return { f: 0 }; }));
  for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const J = JS[j]; let s = 0, ex = 0, tot = 0;
    for (let c = 0; c < 4; c++) { const w = Warr[4 * i + c]; if (!w) continue; const C = cls[j][Jarr[4 * i + c]]; tot += w; if (C.ex) ex += w; else s += w * C.f; }
    const own = tot - ex; const H = restW[J.child]; const d = Math.hypot(X[3 * i] - H.x, X[3 * i + 1] - H.y, X[3 * i + 2] - H.z);
    const w = own > 0 ? (1 - sstep(fall[0], fall[1], d)) * sstep(0, 1, own / tot) : 0;
    out[4 * i + 2 * j] = w; out[4 * i + 2 * j + 1] = own > 0 ? s / own : 0; }
  return out;
}
