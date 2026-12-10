"""Pack Blender hand keys and optionally rebake the open-hand basis.

python pack-hand-shapes.py INPUT.glb SHAPES.npz OUTPUT.glb [HAND.json]

The snapshot is required for archives with open_position and open_normal deltas.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct

import numpy as np


NAMES = [side + 'Hand' + shape for side in ('left', 'right') for shape in ('Relaxed', 'Support', 'Fist')]


def vectors(value, count, name):
    if value.shape != (count, 3) or not np.isfinite(value).all():
        raise ValueError(f'{name} requires {count} finite VEC3 values')
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('shapes', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('snapshot', type=Path, nargs='?')
    args = parser.parse_args()
    source, shapes, output = args.source, args.shapes, args.output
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
    source_hash = hashlib.sha256(original).hexdigest()
    if str(morphs['hash']) != source_hash:
        raise ValueError('The morphs were authored for a different input GLB')

    root = document['meshes'][0]
    primitives = root['primitives']
    hand = int(morphs['prim'])
    if not 0 <= hand < len(primitives):
        raise ValueError('Invalid hand primitive')
    hand_primitive = primitives[hand]
    slots = len(hand_primitive['targets'])
    old_names = root['extras']['targetNames']
    if len(old_names) != slots or any(len(primitive['targets']) != slots for primitive in primitives):
        raise ValueError('Unexpected source morph layout')
    extras = document['extras']
    installed = extras.get('handShapes')
    if installed is None:
        if any(name in old_names for name in NAMES):
            raise ValueError('Hand targets already exist without handShapes metadata')
        offset, names = slots, NAMES
    else:
        offset, names = installed['offset'], installed['names']
        if (installed['prim'] != hand or not isinstance(offset, int) or offset < 0
                or sorted(names) != sorted(NAMES) or old_names[offset:offset + len(names)] != names):
            raise ValueError('Invalid installed handShapes layout')

    def view(data, **options):
        binary.extend(bytes((-len(binary)) % 4))
        document['bufferViews'].append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(data), **options})
        binary.extend(data)
        return len(document['bufferViews']) - 1

    def add_accessor(spec):
        document['accessors'].append(spec)
        return len(document['accessors']) - 1

    def sparse_accessor(count, delta=None):
        spec = {'componentType': 5126, 'count': count, 'type': 'VEC3', 'min': [0, 0, 0], 'max': [0, 0, 0]}
        if delta is not None:
            idx = np.flatnonzero(np.linalg.norm(delta, axis=1) > 1e-6).astype('<u2')
            if len(idx):
                values = delta[idx].astype('<f4')
                spec['min'] = np.minimum(0, values.min(axis=0)).tolist()
                spec['max'] = np.maximum(0, values.max(axis=0)).tolist()
                spec['sparse'] = {'count': len(idx),
                                  'indices': {'bufferView': view(idx.tobytes()), 'componentType': 5123},
                                  'values': {'bufferView': view(values.tobytes())}}
        return add_accessor(spec)

    attributes = hand_primitive['attributes']
    count = document['accessors'][attributes['POSITION']]['count']
    if count > 65536:
        raise ValueError('Hand primitive does not fit 16-bit sparse indices')

    def rebake(attribute, field, delta_name):
        spec = document['accessors'][attributes[attribute]]
        if (spec['type'], spec['count'], spec['componentType'], spec.get('normalized')) != ('VEC3', count, 5122, True):
            raise ValueError(f'Unsupported v6j base {attribute} layout')
        base = vectors(np.asarray(snapshot[field]).reshape(-1, 3), count, field)
        value = base + vectors(morphs[delta_name], count, delta_name)
        encoded = np.rint(value * 32767)
        # A rotated quantized unit normal can overshoot by one integer before rounding.
        limit = 32768 if attribute == 'NORMAL' else 32767
        if np.any(np.abs(encoded) > limit):
            raise ValueError(f'Open-hand {attribute} exceeds the normalized accessor range')
        # Keep four-byte vertex alignment and the original normalized signed-short representation.
        packed = np.zeros((count, 4), dtype='<i2')
        packed[:, :3] = np.clip(encoded, -32767, 32767)
        attributes[attribute] = add_accessor({**spec,
            'bufferView': view(packed.tobytes(), byteStride=8, target=34962), 'byteOffset': 0,
            'min': packed[:, :3].min(axis=0).tolist(), 'max': packed[:, :3].max(axis=0).tolist(),
        })

    open_fields = {'open_position', 'open_normal'}
    if installed is not None or args.snapshot or open_fields.intersection(morphs.files):
        if args.snapshot is None or not open_fields.issubset(morphs.files):
            raise ValueError('Rebaking the open hand requires both open-hand deltas and the source snapshot')
        snapshot = json.loads(args.snapshot.read_text(encoding='utf-8'))
        if (snapshot['hash'], snapshot['primitive'], snapshot['count']) != (source_hash, hand, count):
            raise ValueError('The snapshot is for a different input GLB or primitive')
        rebake('POSITION', 'bindPositions', 'open_position')
        rebake('NORMAL', 'normals', 'open_normal')

    targets = []
    for name in names:
        pos, nrm = name + '_position', name + '_normal'
        targets.append({'POSITION': sparse_accessor(count, vectors(morphs[pos], count, pos)),
                        'NORMAL': sparse_accessor(count, vectors(morphs[nrm], count, nrm))})
    hand_primitive['targets'][offset:offset + len(names)] = targets
    if installed is None:
        for primitive in primitives:
            if primitive is hand_primitive:
                continue
            zero = sparse_accessor(document['accessors'][primitive['attributes']['POSITION']]['count'])
            primitive['targets'].extend({'POSITION': zero} for _ in names)
        root['weights'] = root.get('weights', [0.] * slots) + [0.] * len(names)
        old_names.extend(names)
        extras['handShapes'] = {'prim': hand, 'offset': offset, 'names': names}
    binary.extend(bytes((-len(binary)) % 4))
    assert binary[:len(old_binary)] == old_binary
    document['buffers'][0]['byteLength'] = len(binary)
    text = json.dumps(document, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    text += b' ' * ((-len(text)) % 4)
    header = struct.pack('<4sIII4s', b'glTF', 2, 28 + len(text) + len(binary), len(text), b'JSON')
    output.write_bytes(header + text + struct.pack('<I4s', len(binary), b'BIN\0') + binary)
    print(f'{output}: {len(names)} hand shapes at slot {offset}, {output.stat().st_size - len(original):,} additional bytes')


if __name__ == '__main__':
    main()
