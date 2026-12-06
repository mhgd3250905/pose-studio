import fs from 'node:fs'; import { loadModel, skinAll, T, corrWW } from '../lib/rig.mjs';
const P = JSON.parse(fs.readFileSync('/tmp/p3.json'))[1]; const A = await loadModel(process.argv[2]), B = await loadModel(process.argv[3]);
const mk = () => { const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); return L; };
console.log('w', corrWW(B, mk())); const a = skinAll(A, mk(), [0, 0.9633, 0.0082], { mask: A.dqsMask, prims: [1] }).out[1], b = skinAll(B, mk(), [0, 0.9633, 0.0082], { mask: B.dqsMask, prims: [1] }).out[1];
let mx = 0; for (let i = 0; i < a.length; i++) mx = Math.max(mx, Math.abs(a[i] - b[i])); console.log('max diff mm', mx * 1000);
