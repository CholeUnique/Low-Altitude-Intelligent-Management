"""Build the small map GLB from the supplied DJI FPV model.

Requires numpy and fast-simplification (build tools only).
Usage: python scripts/prepare-drone-model.py input.glb
The source is never modified. Materials/attribution are retained; UV textures,
text and fine mesh detail are unnecessary for a 72-pixel map marker.
"""
import copy
import json
from pathlib import Path
import struct
import sys

import numpy as np
import fast_simplification


def prepare(source, target):
    original = Path(source).read_bytes()
    json_length = struct.unpack_from('<I', original, 12)[0]
    gltf = json.loads(original[20:20 + json_length])
    binary = original[28 + json_length:]

    def read(index):
        accessor = gltf['accessors'][index]
        view = gltf['bufferViews'][accessor['bufferView']]
        dtype = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[accessor['componentType']]
        width = {'SCALAR': 1, 'VEC3': 3}[accessor['type']]
        offset = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        return np.ndarray((accessor['count'], width), dtype=dtype, buffer=binary,
                          offset=offset, strides=(view.get('byteStride', np.dtype(dtype).itemsize * width), np.dtype(dtype).itemsize)).copy()

    groups = {}
    motor_points = []
    original_faces = 0

    def visit(index, parent, motor=False):
        nonlocal original_faces
        node = gltf['nodes'][index]
        motor = motor or node.get('name') == 'Cylinder.165_32'
        matrix = parent @ np.array(node.get('matrix', np.eye(4).T.flatten())).reshape(4, 4).T
        if 'mesh' in node:
            for primitive in gltf['meshes'][node['mesh']]['primitives']:
                points = read(primitive['attributes']['POSITION']).astype(np.float64)
                points = points @ matrix[:3, :3].T + matrix[:3, 3]
                if motor:
                    motor_points.append(points.copy())
                faces = read(primitive['indices']).reshape(-1, 3)
                original_faces += len(faces)
                # Weld split normals before decimation, retaining separate materials.
                points, mapping = np.unique(np.round(points, 7), axis=0, return_inverse=True)
                faces = mapping[faces]
                if len(faces) > 100:
                    points, faces = fast_simplification.simplify(points, faces.astype(np.int32),
                                                               target_count=max(48, int(len(faces) * .025)))
                material = primitive.get('material', 0)
                groups.setdefault(material, []).append((points, faces))
        for child in node.get('children', []):
            visit(child, matrix, motor)

    for root in gltf['scenes'][gltf.get('scene', 0)]['nodes']:
        visit(root, np.eye(4))

    all_points = np.concatenate([p for entries in groups.values() for p, _ in entries])
    center = (all_points.min(0) + all_points.max(0)) / 2
    scale = 2 / np.ptp(all_points, axis=0).max()
    output = {'asset': copy.deepcopy(gltf['asset']), 'scene': 0, 'scenes': [{'nodes': [0]}],
              'nodes': [{'mesh': 0, 'name': 'DJI FPV map model'}], 'meshes': [{'primitives': []}],
              'materials': [], 'accessors': [], 'bufferViews': [], 'buffers': []}
    output['asset']['generator'] = 'prepare-drone-model.py; reduced geometry, baked transforms, no textures'
    motors = np.concatenate(motor_points)
    hubs = []
    for x in [-1, 1]:
        for z in [-1, 1]:
            quadrant = motors[(motors[:, 0] * x > 0) & ((motors[:, 2] - np.mean(motors[:, 2])) * z > 0)]
            hubs.append((quadrant.min(0) + quadrant.max(0)) / 2)
    hubs = np.array(hubs)
    front, rear = hubs[[1, 3]].mean(0), hubs[[0, 2]].mean(0)
    output['asset']['extras']['mapMarker'] = {
        'pivot': ((hubs.mean(0) - center) * scale).tolist(),
        'levelPitchDegrees': float(np.degrees(np.arctan2(front[1] - rear[1], front[2] - rear[2]))),
        'forwardAxis': '+Z', 'anchor': 'centre of four motor hubs',
    }
    data = bytearray()

    def write(array, component_type, value_type, target_type):
        while len(data) % 4:
            data.append(0)
        offset = len(data)
        data.extend(array.tobytes())
        view = len(output['bufferViews'])
        output['bufferViews'].append({'buffer': 0, 'byteOffset': offset, 'byteLength': array.nbytes, 'target': target_type})
        accessor = {'bufferView': view, 'componentType': component_type, 'count': len(array), 'type': value_type}
        if value_type == 'VEC3':
            accessor.update(min=array.min(0).tolist(), max=array.max(0).tolist())
        output['accessors'].append(accessor)
        return len(output['accessors']) - 1

    face_count = 0
    for material_index, entries in groups.items():
        points, triangles, offset = [], [], 0
        for vertices, faces in entries:
            points.append(vertices)
            triangles.append(faces + offset)
            offset += len(vertices)
        vertices = ((np.concatenate(points) - center) * scale).astype('<f4')
        faces = np.concatenate(triangles)
        assert len(vertices) <= 65535, 'Material group exceeds 16-bit index capacity'
        face_count += len(faces)
        normals = np.zeros_like(vertices)
        cross = np.cross(vertices[faces[:, 1]] - vertices[faces[:, 0]], vertices[faces[:, 2]] - vertices[faces[:, 0]])
        for column in range(3):
            np.add.at(normals, faces[:, column], cross)
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-10)
        material = copy.deepcopy(gltf['materials'][material_index])
        pbr = material.setdefault('pbrMetallicRoughness', {})
        if pbr.pop('baseColorTexture', None):
            pbr['baseColorFactor'] = [.12, .14, .16, 1]
        # A lit thumbnail needs no expensive mirror/transparency passes.
        pbr['metallicFactor'] = min(.35, pbr.get('metallicFactor', 0))
        pbr['roughnessFactor'] = max(.45, pbr.get('roughnessFactor', .5))
        output['materials'].append(material)
        output['meshes'][0]['primitives'].append({
            'attributes': {'POSITION': write(vertices, 5126, 'VEC3', 34962),
                           'NORMAL': write(normals.astype('<f4'), 5126, 'VEC3', 34962)},
            'indices': write(faces.astype('<u2').reshape(-1), 5123, 'SCALAR', 34963),
            'material': len(output['materials']) - 1})

    while len(data) % 4:
        data.append(0)
    output['buffers'] = [{'byteLength': len(data)}]
    encoded = json.dumps(output, separators=(',', ':')).encode()
    encoded += b' ' * (-len(encoded) % 4)
    result = struct.pack('<III', 0x46546C67, 2, 28 + len(encoded) + len(data))
    result += struct.pack('<II', len(encoded), 0x4E4F534A) + encoded
    result += struct.pack('<II', len(data), 0x004E4942) + data
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(result)
    print(f'{len(original):,} -> {len(result):,} bytes; {original_faces:,} -> {face_count:,} triangles')


if __name__ == '__main__':
    prepare(sys.argv[1], Path(__file__).resolve().parents[1] / 'src/assets/models/drone-map.glb')
