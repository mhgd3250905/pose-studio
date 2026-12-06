// 站姿整形模拟：node tools/rsim.mjs <topo> <stand.bin> <stand.nbin> <params.json|json> <out-prefix>  → .bin/.nbin
import fs from 'node:fs'; import { readGlb, meshData } from '../lib/glb.mjs'; import { reshape } from '../lib/fair.mjs';
const [topo, bin, nbin, pj, op] = process.argv.slice(2); const g = await readGlb(topo); const P = meshData(g);
const F = new Float32Array(fs.readFileSync(bin).buffer.slice(0)), PN = new Float32Array(fs.readFileSync(nbin).buffer.slice(0));
const p = JSON.parse(pj.trim().startsWith('{') ? pj : fs.readFileSync(pj, 'utf8')); const r = reshape(P, F, PN, p);
fs.writeFileSync(op + '.bin', Buffer.from(r.F2.buffer)); fs.writeFileSync(op + '.nbin', Buffer.from(r.N2.buffer)); console.log(op, 'dmax mm', (r.dmax * 1000).toFixed(2), 'nPos', r.nPos, 'nNrm', r.nNrm);
