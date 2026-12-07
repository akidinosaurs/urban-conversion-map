"""Acquire only Musashi-kosugi from public PLATEAU / MOJ-derived archives.

Development-only dependencies: requests numpy shapely pyproj DracoPy pmtiles
mapbox-vector-tile. Cached downloads live outside the published repository.
Usage: python scripts/fetch-public-layers.py plateau|parcels
"""
import concurrent.futures
import datetime
import functools
import gzip
import hashlib
import json
import math
from pathlib import Path
import struct
import sys
from urllib.parse import urljoin

import requests

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path('/tmp/urban-public-layer-cache')
CACHE.mkdir(exist_ok=True)
BBOX = [139.648, 35.565, 139.672, 35.584]
API = 'https://api.plateauview.mlit.go.jp/datacatalog/graphql'
PARCEL_URL = 'https://habs.rad.naro.go.jp/spatial_data/amx/a.pmtiles'


def download(url):
    cache = CACHE / hashlib.sha256(url.encode()).hexdigest()
    if not cache.exists():
        response = requests.get(url, timeout=60)
        response.raise_for_status()
        cache.write_bytes(response.content)
    return cache.read_bytes()


def write(name, variable, features, metadata):
    metadata['retrieved_at'] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
    metadata['coverage_bbox'] = BBOX
    metadata['count'] = len(features)
    data = {'type': 'FeatureCollection', 'metadata': metadata, 'features': features}
    encoded = json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    (ROOT / f'data/{name}.geojson').write_text(encoded)
    (ROOT / f'data/{name}.js').write_text(f'window.{variable}=' + encoded + ';\n')
    print(name, len(features), 'features;', len(encoded.encode()), 'bytes', flush=True)


def plateau():
    import DracoPy
    import numpy as np
    from pyproj import Transformer
    from shapely import set_precision
    from shapely.geometry import Polygon, box, mapping
    from shapely.ops import unary_union

    query = '{datasets(input:{areaCodes:["14133"],includeTypes:["bldg"]}){id name year openDataUrl ... on PlateauDataset{items{id name url format lod}}}}'
    response = requests.post(API, json={'query': query}, timeout=40)
    response.raise_for_status()
    catalog = response.json()
    dataset = next(d for d in catalog['data']['datasets'] if d['id'] == 'd_14133_bldg')
    item = next(d for d in dataset['items'] if d['lod'] == 1)
    tileset_url = item['url']
    tileset = json.loads(download(tileset_url))
    target = box(*BBOX)
    selections = []

    def walk(node):
        bounds = node.get('content', {}).get('boundingVolume', node.get('boundingVolume', {})).get('region')
        if bounds and not box(*[math.degrees(v) for v in bounds[:4]]).intersects(target):
            return
        if node.get('transform'):
            raise ValueError('Unexpected tile transform: extend converter rather than misalign geometry')
        if node.get('content'):
            selections.append(urljoin(tileset_url, node['content'].get('uri', node['content'].get('url'))))
        for child in node.get('children', []):
            walk(child)
    walk(tileset['root'])
    ecef_to_geo = Transformer.from_crs(4978, 4979, always_xy=True)

    def convert(url):
        payload = download(url)
        magic, version, length, fj, fb, bj, bb = struct.unpack('<4s6I', payload[:28])
        assert magic == b'b3dm' and version == 1 and length == len(payload)
        batch = json.loads(payload[28+fj+fb:28+fj+fb+bj])
        glb = payload[28+fj+fb+bj+bb:]
        assert glb[:4] == b'glTF'
        json_length = struct.unpack('<I', glb[12:16])[0]
        gltf = json.loads(glb[20:20+json_length])
        assert not any('matrix' in n or 'translation' in n or 'rotation' in n or 'scale' in n for n in gltf['nodes'])
        binary = glb[28+json_length:]
        out = []
        for mesh in gltf['meshes']:
            for primitive in mesh['primitives']:
                draco = primitive['extensions']['KHR_draco_mesh_compression']
                view = gltf['bufferViews'][draco['bufferView']]
                offset = view.get('byteOffset', 0)
                decoded = DracoPy.decode(binary[offset:offset+view['byteLength']])
                ids = next(a['data'] for a in decoded.attributes if a['unique_id'] == draco['attributes']['_BATCHID']).reshape(-1)
                points = np.asarray(decoded.points, dtype=float)
                # glTF Y-up -> 3D Tiles Z-up, then CESIUM_RTC ECEF translation.
                points = np.column_stack((points[:,0], -points[:,2], points[:,1]))
                points += gltf['extensions']['CESIUM_RTC']['center']
                longitude, latitude, altitude = ecef_to_geo.transform(points[:,0], points[:,1], points[:,2])
                coords = np.column_stack((longitude, latitude))
                faces = np.asarray(decoded.faces)
                assert np.all(ids[faces[:,0]] == ids[faces[:,1]]) and np.all(ids[faces[:,0]] == ids[faces[:,2]])
                for batch_id in sorted(set(ids.tolist())):
                    bid = int(batch_id)
                    triangles = []
                    for face in faces[ids[faces[:,0]] == bid]:
                        triangle = Polygon(coords[face])
                        # Discard vertical wall projections and centimetre-scale slivers.
                        if triangle.area > 2e-12:
                            triangle = set_precision(triangle, 1e-7)
                            if not triangle.is_empty:
                                triangles.append(triangle)
                    if not triangles:
                        continue
                    shape = unary_union(triangles)
                    if not shape.intersects(target):
                        continue
                    if shape.geom_type not in ['Polygon', 'MultiPolygon']:
                        continue
                    attributes = batch.get('attributes', [])[bid]
                    detail = (attributes.get('uro:BuildingDetailAttribute') or [{}])[0]
                    identity = (attributes.get('uro:BuildingIDAttribute') or [{}])[0]
                    gml_id = batch['gml_id'][bid]
                    height = attributes.get('bldg:measuredHeight')
                    if not isinstance(height,(float,int)) or not 0 < height <= 500:
                        height = None
                    floors = attributes.get('bldg:storeysAboveGround')
                    if not isinstance(floors,(float,int)) or not 0 < floors <= 150:
                        floors = None
                    props = {
                        'id': 'plateau/' + gml_id, 'kind': 'building', 'source': 'PLATEAU',
                        'source_url': dataset['openDataUrl'], 'source_year': dataset['year'],
                        'source_tile': url.rsplit('/',1)[-1], 'gml_id': gml_id, 'building_id': identity.get('uro:buildingID'),
                        'name': attributes.get('gml:name', ''), 'usage': attributes.get('bldg:usage'),
                        'height': height, 'height_source': 'bldg:measuredHeight' if height is not None else None,
                        'building:levels': floors,
                        'survey_year': detail.get('uro:surveyYear'),
                        'structure': detail.get('uro:buildingStructureType'),
                        'footprint_area_attribute_m2': detail.get('uro:buildingFootprintArea'),
                        'geometry_method': 'LOD1 horizontal projection, coordinates snapped to 1e-7 degree',
                    }
                    out.append({'type': 'Feature', 'properties': props, 'geometry': mapping(shape)})
        print('converted', url.rsplit('/', 1)[-1], len(out), flush=True)
        return out

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        groups = list(executor.map(convert, selections))
    features = {f['properties']['id']: f for group in groups for f in group}
    (ROOT / 'data/plateau-catalog.json').write_text(json.dumps(catalog, ensure_ascii=False, indent=2))
    (ROOT / 'data/plateau-tileset.json').write_text(json.dumps(tileset, ensure_ascii=False, separators=(',', ':')))
    write('plateau-buildings', 'URBAN_PLATEAU_DATA', sorted(features.values(), key=lambda f:f['properties']['id']), {
        'title': 'PLATEAU 川崎市中原区 建築物モデル 2022 / 武蔵小杉抽出',
        'source': '国土交通省 Project PLATEAU・川崎市', 'source_url': dataset['openDataUrl'],
        'catalog_api': API, 'dataset_id': dataset['id'], 'source_year': dataset['year'],
        'tileset_url': tileset_url, 'license': 'CC-BY-4.0', 'lod': 1,
        'method': '3D Tiles LOD1 projected to WGS84, not cadastral parcel boundaries',
        'tile_urls': selections,
    })


def parcels():
    import mapbox_vector_tile
    from pmtiles.reader import Reader
    from shapely.geometry import shape, box, mapping
    from shapely.ops import transform, unary_union

    @functools.lru_cache(maxsize=150)
    def get_bytes(offset, length):
        key = CACHE / ('amx-' + str(offset) + '-' + str(length))
        if not key.exists():
            r = requests.get(PARCEL_URL, headers={'Range': f'bytes={offset}-{offset+length-1}'}, timeout=45)
            r.raise_for_status()
            assert r.status_code == 206 and len(r.content) == length
            assert r.headers.get('Content-Range', '').startswith(f'bytes {offset}-')
            key.write_bytes(r.content)
        return key.read_bytes()

    reader = Reader(get_bytes)
    header = reader.header()
    archive_metadata = reader.metadata()
    z = header['max_zoom']
    n = 2 ** z
    def tile(lon, lat):
        return int((lon+180)/360*n), int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n)
    x0,y1 = tile(BBOX[0], BBOX[1]); x1,y0 = tile(BBOX[2], BBOX[3])
    target = box(*BBOX)
    groups = {}
    requested = []
    for x in range(x0, x1+1):
        for y in range(y0, y1+1):
            tile_bytes = reader.get(z,x,y)
            requested.append([z,x,y])
            if not tile_bytes:
                continue
            data = mapbox_vector_tile.decode(gzip.decompress(tile_bytes))
            layer = data.get('fude')
            if not layer:
                continue
            extent = layer['extent']
            # mapbox_vector_tile defaults to bottom-left coordinates (y-up).
            def to_geo(px, py, pz=None):
                lon = (x+px/extent)/n*360-180
                lat = math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+1-py/extent)/n))))
                return lon,lat
            for feature in layer['features']:
                props = feature['properties']
                if '公共座標' not in str(props.get('座標系', '')):
                    continue
                geom = transform(to_geo,shape(feature['geometry']))
                if not geom.intersects(target):
                    continue
                # Original archive omits 筆ID. Do not invent an official cadastral ID.
                identity = '|'.join(str(props.get(k,'')) for k in ['市区町村コード','大字コード','丁目コード','小字コード','予備コード','地図名','地図番号','地番'])
                groups.setdefault(identity, {'properties':props,'shapes':[]})['shapes'].append(geom)
            print('parcel tile',x,y,flush=True)
    features=[]
    for key, group in groups.items():
        geom=unary_union(group['shapes'])
        if geom.geom_type not in ['Polygon','MultiPolygon']:
            continue
        props=group['properties']
        identifier='moj/'+hashlib.sha256(key.encode()).hexdigest()[:18]
        features.append({'type':'Feature','geometry':mapping(geom),'properties':{
            'id':identifier,'kind':'parcel','source':'MOJ / amx-project',
            'source_url':'https://github.com/amx-project/a-spec',
            'parcel_number':str(props.get('地番','')), 'locality':str(props.get('大字名','')),
            'town':str(props.get('大字名','')), 'chome':str(props.get('丁目名','')), 'municipality':str(props.get('市区町村名','')), 'municipality_code':str(props.get('市区町村コード','')),
            'coordinate_system':props.get('座標系'), 'map_number':props.get('地図番号'),
            'accuracy':props.get('精度区分'), 'original_attributes':props,
            'id_note':'Application ID; the upstream vector tiles omit original 筆ID',
        }})
    write('cadastral-parcels','URBAN_PARCEL_DATA',features,{
        'title':'法務省登記所備付地図・amx 公共座標の筆 / 武蔵小杉抽出',
        'source':'法務省・amx-project・農研機構ミラー', 'source_url':'https://github.com/amx-project/a-spec',
        'archive_url':PARCEL_URL, 'source_year':None,'archive_spec_history_year':2023,'license':'Original MOJ map data terms; amx attribution retained',
        'archive_version_note':'AMX specification last data changelog: 2023-02-09. Original map survey and registry effective dates are not confirmed by the mirror metadata.',
        'tiles':requested,'zoom':z,'coordinate_note':'Only 公共座標; MVT geometry is quantized and tile fragments merged',
        'ownership_included':False,
    })
    (ROOT/'data/cadastral-archive-metadata.json').write_text(json.dumps(archive_metadata,ensure_ascii=False,indent=2))


if __name__ == '__main__':
    {'plateau':plateau,'parcels':parcels}[sys.argv[1]]()
