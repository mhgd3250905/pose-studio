import fs from 'fs'; import vm from 'vm';
const SITE=`${process.env.PS_JOINT}/finger-f1/site`;
const ctx={module:{},exports:{}}; vm.runInNewContext(fs.readFileSync(`${SITE}/vendor/libs/lz-string.min.js`,'utf8')+';this.LZ=typeof LZString!=="undefined"?LZString:module.exports;',ctx);
for (const f of process.argv.slice(2)) { let code=fs.readFileSync(f,'utf8').trim(); const m=code.match(/(PSA1\.|PS1\.)[A-Za-z0-9+\-$_]+/); code=m[0];
 const pre=code.startsWith('PSA1.')?5:4; let o=JSON.parse(ctx.LZ.decompressFromEncodedURIComponent(code.slice(pre))); if(o.kind==='asset'){console.log(JSON.stringify({name:o.name,tags:o.tags,note:o.note,base:o.base})); o=o.pose;}
 console.log(JSON.stringify(o)); }
