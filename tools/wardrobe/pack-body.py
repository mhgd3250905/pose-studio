"""Pack the Blender-authored body with the canonical head, arms, hands and rig.

python tools/wardrobe/pack-body.py CANONICAL.glb BLENDER_SOURCE.glb BODY.json OUTPUT.glb

BLENDER_SOURCE.glb is the lossless Meshopt-decoded copy made with
tools/joint/forefoot/prepare-blender-source.mjs.
"""
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import struct
import sys

import numpy as np


DTYPES = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}


class Model:
    def __init__(self, source):
        magic, version, length, size, kind = struct.unpack_from('<4sIII4s', source)
        if (magic, version, length, kind) != (b'glTF', 2, len(source), b'JSON'):
            raise ValueError('Expected a binary glTF 2.0 canonical model')
        self.document = json.loads(source[20:20 + size])
        self.data = memoryview(source)[28 + size:]
        self.accessors = self.document['accessors']
        self.views = self.document['bufferViews']
        self.document['accessors'] = []
        self.document['bufferViews'] = []
        self.reused_accessors = {}
        self.reused_views = {}
        self.binary = bytearray()

    def append(self, data):
        self.binary.extend(bytes((-len(self.binary)) % 4))
        offset = len(self.binary)
        self.binary.extend(data)
        return offset

    def view(self, data, **fields):
        entry = {'buffer': 0, 'byteOffset': self.append(data), 'byteLength': len(data), **fields}
        self.document['bufferViews'].append(entry)
        return len(self.document['bufferViews']) - 1

    def accessor(self, **fields):
        self.document['accessors'].append(fields)
        return len(self.document['accessors']) - 1

    def old_data(self, view):
        if view.get('buffer') != 0:
            raise ValueError('Expected an embedded source buffer view')
        start = view.get('byteOffset', 0)
        return self.data[start:start + view['byteLength']]

    def copy_view(self, idx):
        if idx not in self.reused_views:
            source = deepcopy(self.views[idx])
            compressed = source.get('extensions', {}).get('EXT_meshopt_compression')
            if compressed is not None:
                compressed['byteOffset'] = self.append(self.old_data(compressed))
            else:
                source['byteOffset'] = self.append(self.old_data(source))
            self.document['bufferViews'].append(source)
            self.reused_views[idx] = len(self.document['bufferViews']) - 1
        return self.reused_views[idx]

    def copy_accessor(self, idx):
        if idx not in self.reused_accessors:
            a = deepcopy(self.accessors[idx])
            if 'bufferView' in a:
                a['bufferView'] = self.copy_view(a['bufferView'])
            if 'sparse' in a:
                for field in a['sparse']['indices'], a['sparse']['values']:
                    field['bufferView'] = self.copy_view(field['bufferView'])
            self.reused_accessors[idx] = self.accessor(**a)
        return self.reused_accessors[idx]

    def copy_primitive(self, primitive):
        copy = deepcopy(primitive)
        copy['indices'] = self.copy_accessor(copy['indices'])
        copy['attributes'] = {k: self.copy_accessor(v) for k, v in copy['attributes'].items()}
        copy['targets'] = [{k: self.copy_accessor(v) for k, v in m.items()} for m in copy['targets']]
        return copy

    def old_sparse(self, index):
        a = self.accessors[index]
        if (a.get('bufferView') is not None or a['componentType'] != 5126 or a['type'] != 'VEC3'):
            raise ValueError('Expected a sparse canonical VEC3 morph accessor')
        out = np.zeros((a['count'], 3), dtype='<f4')
        if 'sparse' in a:
            sparse = a['sparse']
            idx, val = sparse['indices'], sparse['values']
            indices = np.frombuffer(self.old_data(self.views[idx['bufferView']]), DTYPES[idx['componentType']],
                                    count=sparse['count'], offset=idx.get('byteOffset', 0))
            deltas = np.frombuffer(self.old_data(self.views[val['bufferView']]), '<f4',
                                   count=sparse['count'] * 3, offset=val.get('byteOffset', 0)).reshape(-1, 3)
            out[indices] = deltas
        return out

    def write(self, filename):
        self.binary.extend(bytes((-len(self.binary)) % 4))
        self.document['buffers'][0]['byteLength'] = len(self.binary)
        text = json.dumps(self.document, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        text += b' ' * ((-len(text)) % 4)
        header = struct.pack('<4sIII4s', b'glTF', 2, 28 + len(text) + len(self.binary), len(text), b'JSON')
        filename.write_bytes(header + text + struct.pack('<I4s', len(self.binary), b'BIN\0') + self.binary)


def body_primitive(model, decoded, body, source_skin, cfg):
    pos = np.array(body['position'], dtype='<f4').reshape(-1, 3)
    count = len(pos)
    nrm = np.array(body['normal'], dtype='<f4').reshape(count, 3)
    joints = np.array(body['joints'], dtype='u1').reshape(count, 4)
    weights = np.array(body['weights'], dtype='<f4').reshape(count, 4)
    indices = np.array(body['triangles'], dtype='<u4')
    source_id = np.asarray(body['seamSource'])
    source_amount = np.asarray(body['seamFactor'], dtype='<f4')
    seam = np.flatnonzero(source_amount > 0)
    assert count > 20000 and indices.max() < count and len(indices) % 3 == 0
    assert np.isfinite(pos).all() and np.isfinite(nrm).all()
    assert np.all((joints < 56) & (weights >= 0)) and np.allclose(weights.sum(axis=1), 1, atol=.004)

    def attr(array, shape, component, extents=False, target=34962):
        fields = {'min': array.min(axis=0).tolist(), 'max': array.max(axis=0).tolist()} if extents else {}
        return model.accessor(bufferView=model.view(array.tobytes(), target=target), componentType=component,
                              count=len(array), type=shape, **fields)

    def sparse(delta):
        nonzero = np.any(delta != 0, axis=1)
        ids = seam[nonzero].astype('<u4')
        values = delta[nonzero]
        if len(ids) == 0:
            return None
        field = {'count': len(ids), 'indices': {'bufferView': model.view(ids.tobytes()), 'componentType': 5125},
                 'values': {'bufferView': model.view(values.tobytes())}}
        return model.accessor(type='VEC3', componentType=5126, count=count, sparse=field,
                              min=np.minimum(0, values.min(axis=0)).tolist(), max=np.maximum(0, values.max(axis=0)).tolist())

    skin_tint = np.broadcast_to(np.array([.173, .185, .203, 1], dtype='<f4'), (count, 4))
    attributes = {'POSITION': attr(pos, 'VEC3', 5126, extents=True), 'NORMAL': attr(nrm, 'VEC3', 5126),
                  'JOINTS_0': attr(joints, 'VEC4', 5121), 'WEIGHTS_0': attr(weights, 'VEC4', 5126),
                  '_REGION': model.accessor(componentType=5126, count=count, type='SCALAR'),
                  '_DQS': attr(np.array(body['dqs'], dtype='<f4'), 'SCALAR', 5126),
                  'COLOR_0': attr(skin_tint, 'VEC4', 5126)}
    zero = model.accessor(type='VEC3', componentType=5126, count=count, min=[0, 0, 0], max=[0, 0, 0])
    targets = [{'POSITION': zero} for _ in source_skin['targets']]
    for name in ('corrS', 'corrS3', 'corrP', 'corrSF'):
        info = cfg.get(name)
        if not info or 0 not in info['prims']:
            continue
        any_morph = False
        for slot in range(info['offset'], info['offset'] + len(info['targets'])):
            for axis, index in source_skin['targets'][slot].items():
                delta = decoded.old_sparse(index)[source_id[seam]] * source_amount[seam, None]
                addr = sparse(delta)
                if addr is not None:
                    any_morph = True
                    targets[slot][axis] = addr
        if any_morph:
            info['prims'].append(1)
    return {'attributes': attributes, 'indices': attr(indices, 'SCALAR', 5125, target=34963),
            'material': 0, 'mode': 4, 'targets': targets}


def main():
    source, study, authored, output = map(Path, sys.argv[1:])
    if source.resolve() == output.resolve():
        raise ValueError('Provide a destination distinct from the canonical asset')
    raw = source.read_bytes()
    body = json.loads(authored.read_text(encoding='utf-8'))
    if body['hash'] != hashlib.sha256(raw).hexdigest():
        raise ValueError('The Blender body was authored against a different canonical asset')
    model = Model(raw)
    decoded = Model(study.read_bytes())
    if decoded.accessors != model.accessors or decoded.document['meshes'] != model.document['meshes']:
        raise ValueError('Use a lossless decoded copy of the exact canonical asset')
    document = model.document
    mesh = document['meshes'][0]
    extras = document['extras']
    hand = extras['handShapes']['prim']
    source_skin = mesh['primitives'][0]
    source_hand = mesh['primitives'][hand]
    remap = {0: 0, hand: 2}
    cfg = extras['jointFix']
    for name, info in list(cfg.items()):
        if not isinstance(info, dict) or 'targets' not in info:
            continue
        if 'prim' in info:
            if info['prim'] in remap:
                info['prim'] = remap[info['prim']]
            else:
                del cfg[name]
        elif 'prims' in info:
            info['prims'] = [remap[p] for p in info['prims'] if p in remap]
            if not info['prims']:
                del cfg[name]
    extras['handShapes']['prim'] = 2
    extras['wardrobeBody'] = {'schemaVersion': 1, 'skin': [0, 1, 2], 'reconstructed': 1,
                              'canonicalSha256': body['hash'], 'legacyReferenceSha256': body['legacyHash']}
    mesh['primitives'] = [model.copy_primitive(source_skin), body_primitive(model, decoded, body, source_skin, cfg),
                          model.copy_primitive(source_hand)]
    document['materials'] = [document['materials'][source_skin['material']]]
    for p in mesh['primitives']:
        p['material'] = 0
    for skin in document['skins']:
        skin['inverseBindMatrices'] = model.copy_accessor(skin['inverseBindMatrices'])
    assert not document.get('animations') and not document.get('images'), 'Expected a geometry-only canonical asset'
    model.write(output)
    print(f'{output}: {output.stat().st_size:,} bytes, 3 skin primitives, 56 joints')


if __name__ == '__main__':
    main()
