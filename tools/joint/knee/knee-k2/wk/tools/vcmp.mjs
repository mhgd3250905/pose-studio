import { readGlb } from '../lib/glb.mjs';
const a = await readGlb(process.argv[2]), b = await readGlb(process.argv[3]); let bad = 0; const n = Math.max(a.views.length, b.views.length);
for (let i = 0; i < n; i++) if (!a.views[i] || !b.views[i] || Buffer.compare(Buffer.from(a.views[i]), Buffer.from(b.views[i])) !== 0) bad++;
console.log('views', a.views.length, b.views.length, 'mismatch', bad);
