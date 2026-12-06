// node tools/tf2-build.mjs <in.glb> <params.json> <out.glb>：只改 JSON 块——extras.jointFix 里 params.jointFix 的各键（整段替换/新增）、
//   params.nodeExtras（{ 节点名: { 键: 值 } }，合并进 json.nodes[i].extras，GLTFLoader 会放进该骨的 userData）、version 加 params.versionSuffix；BIN 块逐字节保留。
import fs from 'node:fs';
const [inf, pf, of] = process.argv.slice(2); const buf = fs.readFileSync(inf); const P = JSON.parse(fs.readFileSync(pf, 'utf8'));
if (buf.readUInt32LE(0) !== 0x46546C67) throw Error('not glb'); const jl = buf.readUInt32LE(12); if (buf.readUInt32LE(16) !== 0x4E4F534A) throw Error('chunk0 not JSON');
const json = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8').replace(/[\s\0]+$/, '')); const rest = buf.subarray(20 + jl);
const jf = json.extras.jointFix; if (jf.version.includes(P.versionSuffix)) throw Error('already ' + P.versionSuffix);
for (const [k, v] of Object.entries(P.jointFix || {})) jf[k] = v;
for (const [nm, ex] of Object.entries(P.nodeExtras || {})) { const nd = json.nodes.find(n => n.name === nm); if (!nd) throw Error('no node ' + nm); nd.extras = { ...(nd.extras || {}), ...ex }; }
jf.version = jf.version + P.versionSuffix;
let s = Buffer.from(JSON.stringify(json), 'utf8'); const pad = (4 - s.length % 4) % 4; s = Buffer.concat([s, Buffer.alloc(pad, 0x20)]);
const head = Buffer.alloc(20); head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + s.length + rest.length, 8); head.writeUInt32LE(s.length, 12); head.writeUInt32LE(0x4E4F534A, 16);
fs.writeFileSync(of, Buffer.concat([head, s, rest])); console.log(of, 20 + s.length + rest.length, 'B');
