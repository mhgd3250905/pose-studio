// node tools/nt2-build.mjs <in.glb（st1，含 nt1 neckTwist）> <params.json> <out.glb>：只改 JSON 块 extras.jointFix.neckTwist（整段替换）与 version 后缀，BIN 块逐字节保留
import fs from 'node:fs';
const [inf, pf, of] = process.argv.slice(2); const buf = fs.readFileSync(inf); const P = JSON.parse(fs.readFileSync(pf, 'utf8'));
if (buf.readUInt32LE(0) !== 0x46546C67) throw Error('not glb'); const jl = buf.readUInt32LE(12); if (buf.readUInt32LE(16) !== 0x4E4F534A) throw Error('chunk0 not JSON');
const json = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8').replace(/[\s\0]+$/, '')); const rest = buf.subarray(20 + jl);
const jf = json.extras.jointFix; if (!jf.neckTwist || jf.neckTwist.mode !== 'cap') throw Error('base must have nt1 neckTwist (mode cap)'); if (jf.version.includes(P.versionSuffix)) throw Error('already ' + P.versionSuffix);
jf.neckTwist = P.neckTwist; jf.version = jf.version + P.versionSuffix;
let s = Buffer.from(JSON.stringify(json), 'utf8'); const pad = (4 - s.length % 4) % 4; s = Buffer.concat([s, Buffer.alloc(pad, 0x20)]);
const head = Buffer.alloc(20); head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + s.length + rest.length, 8); head.writeUInt32LE(s.length, 12); head.writeUInt32LE(0x4E4F534A, 16);
fs.writeFileSync(of, Buffer.concat([head, s, rest])); console.log(of, 20 + s.length + rest.length, 'B');
