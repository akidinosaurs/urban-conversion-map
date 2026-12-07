"""Convert the archived Overpass response. No invented property attributes.
Run only when updating the snapshot; the web app has no build step.
"""
import collections
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
raw = json.loads((root / 'data/osm-source.json').read_text())
acquisition = json.loads((root / 'data/source-metadata.json').read_text())
features = []
skipped = 0
for element in raw['elements']:
    tags = element.get('tags', {})
    if element['type'] == 'node':
        if tags.get('railway') != 'station':
            continue
        kind = 'station'
        geometry = {'type': 'Point', 'coordinates': [element['lon'], element['lat']]}
    else:
        coords = [[p['lon'], p['lat']] for p in element.get('geometry', []) if 'lon' in p]
        if len(coords) < 2:
            skipped += 1
            continue
        closed = len(coords) >= 4 and coords[0] == coords[-1]
        if tags.get('amenity') == 'parking':
            kind = 'parking'
        elif 'building' in tags:
            kind = 'building'
        elif tags.get('leisure') == 'park':
            kind = 'park'
        elif 'highway' in tags:
            kind = 'road'
        elif tags.get('railway') == 'rail':
            kind = 'rail'
        else:
            kind = 'water'
        if kind in ['building', 'parking', 'park'] and not closed:
            skipped += 1
            continue
        geometry = {'type': 'Polygon', 'coordinates': [coords]} if closed and kind in ['building', 'parking', 'park'] else {'type': 'LineString', 'coordinates': coords}
    properties = {'id': f"{element['type']}/{element['id']}", 'kind': kind,
                  'source_url': f"https://www.openstreetmap.org/{element['type']}/{element['id']}",
                  'name': tags.get('name', ''), 'tags': tags}
    for key in ['parking', 'building', 'highway', 'height', 'building:levels', 'access']:
        if key in tags:
            properties[key] = tags[key]
    features.append({'type': 'Feature', 'geometry': geometry, 'properties': properties})

data = {'type': 'FeatureCollection', 'metadata': {
    'title': '武蔵小杉駅周辺 / OpenStreetMap地物スナップショット',
    'source': 'OpenStreetMap contributors', 'license': 'ODbL-1.0',
    'source_url': 'https://www.openstreetmap.org/copyright',
    'retrieved_at': acquisition['retrieved_at'],
    'osm_base_timestamp': raw.get('osm3s', {}).get('timestamp_osm_base'),
    'coverage_bbox': acquisition['coverage_bbox'],
    'origin': [139.6607166, 35.5766239], 'origin_name': 'JR武蔵小杉駅（OSM node/6449776501）',
    'evidence': 'OSM registrations, not current land ownership or cadastral parcels',
    'skipped_unclosed_or_missing_geometry': skipped,
    'counts': dict(collections.Counter(f['properties']['kind'] for f in features))
}, 'features': features}
encoded = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
(root / 'data/musashi-kosugi.geojson').write_text(encoded)
# A script wrapper of the identical snapshot supports file:// without fetch/CORS.
(root / 'data/default-data.js').write_text('window.URBAN_DEFAULT_DATA=' + encoded + ';\n')
print(json.dumps(data['metadata'], ensure_ascii=False, indent=2))
