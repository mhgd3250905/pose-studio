"""Append Blender hand keys while retaining the source GLB's compressed body data.

python pack-hand-shapes.py INPUT.glb SHAPES.npz OUTPUT.glb
"""
import hashlib
import json
from pathlib import Path
import struct
import sys

import numpy as np


NAMES = [side + 'Hand' + shape for side in ('left', 'right') for shape in ('Relaxed', 'Support', 'Fist')]


def main():
    source, shapes, output = map(Path, sys.argv[1:])
    if source.resolve() == output.resolve():
        raise ValueError('Provide a separate output GLB')
    original = source.read_bytes()
    magic, version, length, size, kind = struct.unpack_from('<4sIII4s', original)
    if (magic, version, length, kind) != (b'glTF', 2, len(original), b'JSON'):
        raise ValueError('Expected a glTF 2.0 binary model')
    document = json.loads(original[20:20 + size])
    old_binary = original[28 + size:]
    binary = bytearray(old_binary)
    morphs = np.load(shapes, allow_pickle=False)
    if str(morphs['hash']) != hashlib.sha256(original).hexdigest():
        raise ValueError('The morphs were authored for a different input GLB')

    root = document['meshes'][0]
    primitives = root['primitives']
    hand = int(morphs['prim'])
    offset = len(primitives[hand]['targets'])
    old_names = root['extras']['targetNames']
    if len(old_names) != offset or any(name in old_names for name in NAMES):
        raise ValueError('Unexpected source morph layout')

    def view(data):
        binary.extend(bytes((-len(binary)) % 4))
        document['bufferViews'].append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(data)})
        binary.extend(data)
        return len(document['bufferViews']) - 1

    def accessor(count, delta=None):
        spec = {'componentType': 5126, 'count': count, 'type': 'VEC3', 'min': [0, 0, 0], 'max': [0, 0, 0]}
        if delta is not None:
            if delta.shape != (count, 3) or not np.isfinite(delta).all():
                raise ValueError('Invalid Blender shape data')
            idx = np.flatnonzero(np.linalg.norm(delta, axis=1) > 1e-6).astype('<u2')
            values = delta[idx].astype('<f4')
            spec['min'] = np.minimum(0, values.min(axis=0)).tolist()
            spec['max'] = np.maximum(0, values.max(axis=0)).tolist()
            spec['sparse'] = {'count': len(idx),
                              'indices': {'bufferView': view(idx.tobytes()), 'componentType': 5123},
                              'values': {'bufferView': view(values.tobytes())}}
        document['accessors'].append(spec)
        return len(document['accessors']) - 1

    for i, primitive in enumerate(primitives):
        if len(primitive['targets']) != offset:
            raise ValueError('Inconsistent morph layout across mesh primitives')
        count = document['accessors'][primitive['attributes']['POSITION']]['count']
        if i == hand:
            if count >= 65536:
                raise ValueError('Hand primitive does not fit 16-bit sparse indices')
            for name in NAMES:
                primitive['targets'].append({'POSITION': accessor(count, morphs[name + '_position']),
                                             'NORMAL': accessor(count, morphs[name + '_normal'])})
        else:
            zero = accessor(count)
            primitive['targets'].extend({'POSITION': zero} for _ in NAMES)
    root['weights'] = root.get('weights', [0.] * offset) + [0.] * len(NAMES)
    old_names.extend(NAMES)
    document['extras']['handShapes'] = {'prim': hand, 'offset': offset, 'names': NAMES}
    binary.extend(bytes((-len(binary)) % 4))
    assert binary[:len(old_binary)] == old_binary
    document['buffers'][0]['byteLength'] = len(binary)
    text = json.dumps(document, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    text += b' ' * ((-len(text)) % 4)
    header = struct.pack('<4sIII4s', b'glTF', 2, 28 + len(text) + len(binary), len(text), b'JSON')
    output.write_bytes(header + text + struct.pack('<I4s', len(binary), b'BIN\0') + binary)
    print(f'{output}: {len(NAMES)} hand shapes, {output.stat().st_size - len(original):,} additional bytes')


if __name__ == '__main__':
    main()
