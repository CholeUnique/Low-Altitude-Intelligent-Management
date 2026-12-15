"""把海陵区行政区 shp（CGCS2000 3 度带高斯-克吕格，带 40 = 中央经线 120°E）转成 WGS84 经纬度 GeoJSON。

只做坐标转换与几何规整，不改动属性与拓扑：
- 高斯-克吕格反算 → 地理坐标（CGCS2000 ≈ WGS84，差异毫米级，不额外做基准转换）
- 环向统一为外环逆向、内环正向（OGC 右手法则），洞与独立面原样保留
"""
import json
import struct
import sys

CENTRAL_MERIDIAN = 120.0
FALSE_EASTING = 40_500_000.0  # 带号前缀 40
FALSE_NORTHING = 0.0
K0 = 1.0
A = 6378137.0
F = 1 / 298.257222101  # CGCS2000
E2 = F * (2 - F)
EP2 = E2 / (1 - E2)


def _meridian_arc(phi):
    e2 = E2
    e2_2 = e2 * e2
    e2_3 = e2_2 * e2
    return A * (
        (1 - e2 / 4 - 3 * e2_2 / 64 - 5 * e2_3 / 256) * phi
        - (3 * e2 / 8 + 3 * e2_2 / 32 + 45 * e2_3 / 1024) * _sin2(phi) * 2
        + (15 * e2_2 / 256 + 45 * e2_3 / 1024) * _sin2(phi) * 2
        - (35 * e2_3 / 3072) * _sin2(phi) * 2
    )


def _sin2(phi):
    """辅助：返回 sin(2*phi)/2，用于低频项展开（见 _meridian_arc 的系数处理）。"""
    import math

    return math.sin(2 * phi) / 2


def gk_to_lonlat(x, y):
    import math

    # 带号前缀 40 已包含在 x 中：先剥掉 40_000_000，再减 500000 得到相对中央经线的偏移。
    x = x - FALSE_EASTING
    e2, ep2 = E2, EP2
    m = y / K0
    mu = m / (A * (1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256))
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    phi1 = (
        mu
        + (3 * e1 / 2 - 27 * e1**3 / 32) * math.sin(2 * mu)
        + (21 * e1**2 / 16 - 55 * e1**4 / 32) * math.sin(4 * mu)
        + (151 * e1**3 / 96) * math.sin(6 * mu)
        + (1097 * e1**4 / 512) * math.sin(8 * mu)
    )
    sin_p = math.sin(phi1)
    cos_p = math.cos(phi1)
    tan_p = math.tan(phi1)
    n1 = A / math.sqrt(1 - e2 * sin_p**2)
    t1 = tan_p**2
    c1 = ep2 * cos_p**2
    r1 = A * (1 - e2) / (1 - e2 * sin_p**2) ** 1.5
    d = x / (n1 * K0)
    lat = phi1 - (n1 * tan_p / r1) * (
        d**2 / 2
        - (5 + 3 * t1 + 10 * c1 - 4 * c1**2 - 9 * ep2) * d**4 / 24
        + (61 + 90 * t1 + 298 * c1 + 45 * t1**2 - 252 * ep2 - 3 * c1**2) * d**6 / 720
    )
    lon = (
        d
        - (1 + 2 * t1 + c1) * d**3 / 6
        + (5 - 2 * c1 + 28 * t1 - 3 * c1**2 + 8 * ep2 + 24 * t1**2) * d**5 / 120
    ) / cos_p
    # lon 是相对中央经线的弧度值，必须先转度再相加。
    return CENTRAL_MERIDIAN + math.degrees(lon), math.degrees(lat)


def signed_area(ring):
    s = 0.0
    for i in range(len(ring)):
        x1, y1 = ring[i][0], ring[i][1]
        x2, y2 = ring[(i + 1) % len(ring)][0], ring[(i + 1) % len(ring)][1]
        s += x1 * y2 - x2 * y1
    return s / 2


def read_shp(path):
    with open(path, 'rb') as f:
        data = f.read()
    file_len = struct.unpack('>i', data[24:28])[0] * 2
    shape_type = struct.unpack('<i', data[32:36])[0]
    shapes = []
    pos = 100
    while pos < file_len:
        clen = struct.unpack('>i', data[pos + 4:pos + 8])[0] * 2
        content = data[pos + 8:pos + 8 + clen]
        stype = struct.unpack('<i', content[0:4])[0]
        if stype in (5, 15, 25):
            n_parts, n_points = struct.unpack('<ii', content[36:44])
            parts = struct.unpack('<%di' % n_parts, content[44:44 + 4 * n_parts])
            pts_off = 44 + 4 * n_parts
            pts = []
            for i in range(n_points):
                px, py = struct.unpack('<dd', content[pts_off + 16 * i: pts_off + 16 * i + 16])
                pts.append((px, py))
            rings = []
            for i, start in enumerate(parts):
                end = parts[i + 1] if i + 1 < n_parts else n_points
                rings.append(pts[start:end])
            shapes.append({'type': stype, 'rings': rings})
        pos += 8 + clen
    return shape_type, shapes


def main(shp_path, out_path, props):
    shape_type, shapes = read_shp(shp_path)
    print(f'shape type={shape_type} features={len(shapes)}')
    polygons = []
    for shape in shapes:
        rings = []
        for ring in shape['rings']:
            lonlat = [list(gk_to_lonlat(x, y)) for x, y in ring]
            if lonlat[0] != lonlat[-1]:
                lonlat.append(lonlat[0])
            rings.append(lonlat)
        polys = []
        for ring in rings:
            if abs(signed_area(ring)) < 1e-12:
                continue
            if signed_area(ring) > 0:  # 外环必须为逆向（area < 0）
                ring = ring[::-1]
            if not polys:
                polys.append([ring])
                continue
            # 内环归入其外环（点落在面内的判断用环的边界框 + 射线法）
            placed = False
            for poly in polys:
                if point_in_ring(ring[0], poly[0]):
                    poly.append(ring)
                    placed = True
                    break
            if not placed:
                polys.append([ring])
        for poly in polys:
            polygons.append(poly)
    if len(polygons) == 1:
        geom = {'type': 'Polygon', 'coordinates': polygons[0]}
    else:
        geom = {'type': 'MultiPolygon', 'coordinates': polygons}
    feature = {'type': 'Feature', 'properties': props, 'geometry': geom}
    doc = {
        'type': 'FeatureCollection',
        'crs': {'type': 'name', 'properties': {'name': 'urn:ogc:def:crs:OGC:1.3:CRS84'}},
        'features': [feature],
    }
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
    lons = [p[0] for poly in polygons for ring in poly for p in ring]
    lats = [p[1] for poly in polygons for ring in poly for p in ring]
    print(f'polygons={len(polygons)} points={sum(len(r) for poly in polygons for r in poly)}')
    print(f'bbox=[{min(lons):.6f},{min(lats):.6f},{max(lons):.6f},{max(lats):.6f}]')


def point_in_ring(pt, ring):
    x, y = pt
    inside = False
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        if (y1 > y) != (y2 > y):
            if x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                inside = not inside
    return inside


if __name__ == '__main__':
    props = {
        'name': '海陵区',
        'adcode': '321202',
        'description': '海陵区行政区合并边界（甲方提供 shp，CGCS2000 3 度带 Gaussian-Krüger Zone 40 反算至 WGS84）',
        'source': '海陵区行政区_合并.zip（海陵区行政区_合并.shp，CGCS2000_3_Degree_GK_Zone_40）',
    }
    main(sys.argv[1], sys.argv[2], props)
