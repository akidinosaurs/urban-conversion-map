# Data license

`data/osm-source.json`, `data/musashi-kosugi.geojson`, and `data/default-data.js` contain data © OpenStreetMap contributors, available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

See [OpenStreetMap copyright and attribution](https://www.openstreetmap.org/copyright). Converted snapshots and OSM-derived candidate exports retain this attribution and ODbL license. The CC BY 4.0 license on original project material does not replace the data license.

The archived Overpass response is the original source for this snapshot. Its database timestamp is preserved in the converted data. No geospatial feature in the default dataset was synthetically generated.

User-imported data retains its original licensing terms. Confirm those terms before publishing or redistributing it.

## PLATEAU building data

`data/plateau-buildings.geojson`, its JS wrapper, the archived catalog and tileset describe Kawasaki City’s 2022 PLATEAU building model. Source: Kawasaki City / MLIT Project PLATEAU. This application extracts and horizontally projects LOD1 3D Tiles and preserves source attribution and modification notices. See https://www.mlit.go.jp/plateau/site-policy/ for the applicable public-data terms and their CC BY 4.0 compatibility. These buildings are not OpenStreetMap-derived data.

## Public cadastral map subset

`data/cadastral-parcels.geojson`, its JS wrapper and archive metadata are derived from Ministry of Justice public cadastral map data, converted by amx-project and distributed by the NARO mirror. Source: https://github.com/amx-project/a-spec ; archive: https://habs.rad.naro.go.jp/spatial_data/amx/a.pmtiles . The subset retains the original data terms, with attribution and a notice of extraction, coordinate conversion and fragment merging. The MIT license on amx’s conversion software is not a new license on the original map data. The application’s CC BY 4.0 license does not replace source-data terms.

This amx-a archive covers only public-coordinate polygons available in parts of the study area. The original map survey and registry effective dates are not confirmed by the mirror metadata. It contains no owners or registered rights. Application IDs are not original Ministry of Justice parcel IDs. See [the source and method ledger](docs/public-layers.md).

## User-provided registry information

No actual owner or registered-rights records are bundled. Imported registry CSV records are processed only in the current tab, are not uploaded, and are excluded from public candidate exports. They retain the user’s original source terms.
