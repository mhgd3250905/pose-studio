// Run the expensive encoders once on the development machine. The HTTP service
// only reads this optional cache. No user documents, HTML or API payloads.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, brotliDecompressSync, constants, gzipSync, gunzipSync } from 'node:zlib';
import { bodySource, packBody } from './body.mjs';
import { garments } from './view-assets.mjs';
import { restoreBody } from '../site/body-transfer.js';

const output=fileURLToPath(new URL('../out/studio-assets/',import.meta.url));
const hash=data=>createHash('sha256').update(data).digest();
export const assetKey=(source,model)=> (model?'psb1-':'text-')+hash(source).toString('hex');

// The first 32 bytes protect against truncation or corruption in transit to
// the host. The file name binds the entry to the exact uncompressed source.
export function prepared(key,encoding,dir=output) {
  try {
    const file=readFileSync(join(dir,key+'.'+encoding));
    const bytes=file.subarray(32);
    if (bytes.length && hash(bytes).equals(file.subarray(0,32))) return bytes;
  } catch (error) {
    if (error.code!=='ENOENT') throw error;
  }
}

export async function prepare(source,model,dir=output) {
  const key=assetKey(source,model);
  let input;
  mkdirSync(dir,{recursive:true});
  const sizes={};
  for (const encoding of ['br','gzip']) {
    const existing=prepared(key,encoding,dir);
    const br=encoding==='br';
    input??=model?packBody(source):source;
    const bytes=existing??(br?brotliCompressSync(input,{params:{
      [constants.BROTLI_PARAM_QUALITY]:model?6:11,
    }}):gzipSync(input,{level:model?4:9}));
    const copy=br?brotliDecompressSync(bytes):gunzipSync(bytes);
    if (!input.equals(copy)) throw Error('预压缩内容与源文件不符');
    if (model && !source.equals(Buffer.from(await restoreBody(copy.buffer.slice(copy.byteOffset,copy.byteOffset+copy.length)))))
      throw Error('模型还原校验失败');
    if (!existing) writeFileSync(join(dir,key+'.'+encoding),Buffer.concat([hash(bytes),bytes]),{flag:'wx'});
    sizes[encoding]=bytes.length;
  }
  return sizes;
}

if (import.meta.main) {
  const site=fileURLToPath(new URL('../site/',import.meta.url));
  const portal=fileURLToPath(new URL('./public/',import.meta.url));
  let count=0,total=0;
  for (const root of [site,portal]) {
    for (const file of readdirSync(root,{recursive:true,withFileTypes:true})) {
      if (!file.isFile() || !/\.(js|css)$/.test(file.name)) continue;
      const source=readFileSync(join(file.parentPath,file.name));
      if (source.length<1024) continue;
      const size=await prepare(source,false);
      count++;
      total+=size.br+size.gzip;
    }
  }
  console.log('Verified programs and styles:',count);
  for (const file of [bodySource,...garments]) {
    const size=await prepare(readFileSync(join(site,file)),true);
    total+=size.br+size.gzip;
    console.log(file,size);
  }
  console.log('Verified encoded bytes:',total);
}
