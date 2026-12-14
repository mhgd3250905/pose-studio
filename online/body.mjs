import { createHash } from 'node:crypto';

export const bodySource='model/wardrobe/body-next3.glb';
export const bodyTransfer='model/wardrobe/body-next3.bin';

// Only transpose complete, uncompressed rows of the embedded BIN chunk.
// Skip Meshopt streams, interleaved accessors and bytes we don't recognise.
function rows(glb) {
  const jsonEnd=20+glb.readUInt32LE(12);
  const doc=JSON.parse(glb.toString('utf8',20,jsonEnd));
  const start=jsonEnd+8;
  if (glb.toString('ascii',0,4)!=='glTF' || glb.readUInt32LE(8)!==glb.length ||
      glb.toString('ascii',jsonEnd+4,start)!=='BIN\0' || glb.readUInt32LE(jsonEnd)!==glb.length-start)
    throw Error('模型容器无效');
  const blocks=new Map();
  function add(id,count) {
    if (id===undefined || !count) return;
    const view=doc.bufferViews[id];
    if (view.buffer!==0 || view.extensions) return;
    const offset=start+(view.byteOffset??0), size=view.byteLength, stride=size/count;
    if (!Number.isInteger(stride) || stride<1 || stride>64 || offset<start || offset+size>glb.length) return;
    if (view.byteStride && view.byteStride!==stride) return;
    blocks.set(id,{offset,size,stride});
  }
  for (const a of doc.accessors) {
    if (!a.byteOffset) add(a.bufferView,a.count);
    if (a.sparse) {
      add(a.sparse.indices.bufferView,a.sparse.count);
      add(a.sparse.values.bufferView,a.sparse.count);
    }
  }
  return [...blocks.values()].sort((a,b)=>a.offset-b.offset);
}

// PSB1: block count, original SHA-256, then (offset, length, stride) triples.
// Group the same byte of adjacent vertices and keep their modulo-256 deltas.
// Floats are never interpreted, rounded or converted to a different format.
export function packBody(glb) {
  const blocks=rows(glb);
  const header=40+12*blocks.length;
  const packed=Buffer.allocUnsafe(header+glb.length);
  packed.write('PSB1');
  packed.writeUInt32LE(blocks.length,4);
  createHash('sha256').update(glb).digest().copy(packed,8);
  glb.copy(packed,header);
  let end=0;
  for (const [i,{offset,size,stride}] of blocks.entries()) {
    if (offset<end) throw Error('模型数据区间重叠');
    end=offset+size;
    packed.writeUInt32LE(offset,40+i*12);
    packed.writeUInt32LE(size,44+i*12);
    packed.writeUInt32LE(stride,48+i*12);
    let dest=header+offset;
    for (let column=0;column<stride;column++) {
      let previous=0;
      for (let pos=offset+column;pos<end;pos+=stride) {
        packed[dest++]=glb[pos]-previous;
        previous=glb[pos];
      }
    }
  }
  return packed;
}
