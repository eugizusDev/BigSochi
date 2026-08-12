"""ETL: load OSM-derived named places into the `place` table for geocoding.

Corpus decision (see docs/adr):
  - Photon requires 64 GB RAM -> rejected for this 3.8 GB host.
  - Nominatim needs a dedicated container and is poor at typeahead -> rejected.
  - In-house approach: osmium-tool filters sochi.osm.pbf -> GeoJSON -> Postgres.
    pg_trgm (already installed) handles fuzzy autocomplete queries.

Prerequisites before running this script:
  1. Run osmium tags-filter to produce sochi-places.osm.pbf:
       docker run --rm -v <data>:/data stefda/osmium-tool \\
         tags-filter /data/osm/sochi.osm.pbf \\
         n/name=* n/place=* n/amenity=* n/tourism=* n/natural=* n/leisure=* \\
         -o /data/osm/sochi-places.osm.pbf
  2. Export to GeoJSON (point geometries only):
       docker run --rm -v <data>:/data stefda/osmium-tool \\
         export /data/osm/sochi-places.osm.pbf \\
         -o /data/osm/sochi-places.geojson \\
         --geometry-types=point \\
         --attributes=id,type
  3. Create the place table by applying migration 0002_place_search.sql.
  4. Set PLACES_GEOJSON env var (or pass --geojson flag) to the exported file.

The script is idempotent: it truncates the table before re-loading so repeated
runs on a refreshed export never produce duplicates.
"""

from __future__ import annotations

import json
import os
import sys
from collections.abc import Iterator
from dataclasses import dataclass

import psycopg

from ..config import load_config

_TAG_PRIORITY: list[str] = ["place", "amenity", "tourism", "natural", "leisure"]

# Feature coordinates must fall within this rough bounding box for Greater Sochi.
# osmium-tool does not clip output to an exact region, so stray nodes that
# reference the PBF area but sit outside our service area are silently dropped.
_MIN_LNG = 38.9
_MAX_LNG = 40.4
_MIN_LAT = 43.3
_MAX_LAT = 44.1


@dataclass(frozen=True)
class PlaceRow:
    name: str
    name_ru: str | None
    kind: str | None
    lng: float
    lat: float


def _extract_kind(props: dict[str, object]) -> str | None:
    """Return the first matched OSM tag value from the priority list, or None."""
    for tag in _TAG_PRIORITY:
        value = props.get(tag)
        if isinstance(value, str):
            return value
    return None


def _iter_places(geojson_path: str) -> Iterator[PlaceRow]:
    """Parse a GeoJSON FeatureCollection and yield well-formed PlaceRow objects.

    Malformed features (missing geometry, wrong type, out-of-bounds) are
    silently skipped so a single bad node does not abort the whole import.
    """
    with open(geojson_path, encoding="utf-8") as fh:
        fc = json.load(fh)

    features: list[object] = fc.get("features", [])
    for feat in features:
        if not isinstance(feat, dict):
            continue
        props: object = feat.get("properties") or {}
        if not isinstance(props, dict):
            continue
        geom: object = feat.get("geometry")
        if not isinstance(geom, dict):
            continue
        if geom.get("type") != "Point":
            continue

        coords: object = geom.get("coordinates")
        if not isinstance(coords, list) or len(coords) < 2:
            continue
        lng, lat = float(coords[0]), float(coords[1])
        if not (_MIN_LNG <= lng <= _MAX_LNG and _MIN_LAT <= lat <= _MAX_LAT):
            continue

        name: object = props.get("name")
        if not isinstance(name, str) or not name.strip():
            continue

        name_ru_raw: object = props.get("name:ru")
        name_ru = name_ru_raw if isinstance(name_ru_raw, str) and name_ru_raw.strip() else None

        yield PlaceRow(
            name=name.strip(),
            name_ru=name_ru,
            kind=_extract_kind(props),
            lng=lng,
            lat=lat,
        )


_INSERT_SQL = """
    insert into place (name, name_ru, kind, geom)
    values (
        %(name)s,
        %(name_ru)s,
        %(kind)s,
        ST_SetSRID(ST_MakePoint(%(lng)s, %(lat)s), 4326)
    )
"""

_BATCH_SIZE = 500


def load_places(conn: psycopg.Connection, geojson_path: str) -> int:
    """Truncate and re-populate the place table. Returns the number of rows inserted."""
    count = 0
    with conn.cursor() as cur:
        cur.execute("truncate table place restart identity")
        batch: list[dict[str, object]] = []
        for row in _iter_places(geojson_path):
            batch.append(
                {
                    "name": row.name,
                    "name_ru": row.name_ru,
                    "kind": row.kind,
                    "lng": row.lng,
                    "lat": row.lat,
                }
            )
            if len(batch) >= _BATCH_SIZE:
                cur.executemany(_INSERT_SQL, batch)
                count += len(batch)
                batch = []

        if batch:
            cur.executemany(_INSERT_SQL, batch)
            count += len(batch)

    conn.commit()
    return count


def main() -> None:
    geojson_path = os.environ.get("PLACES_GEOJSON")
    if not geojson_path:
        print(
            "ERROR: PLACES_GEOJSON environment variable must point to the osmium-exported "
            "GeoJSON file (see script docstring for osmium-tool commands).",
            file=sys.stderr,
        )
        sys.exit(1)

    config = load_config()
    with psycopg.connect(config.database_url) as conn:
        written = load_places(conn, geojson_path)
    print(f"[pipeline] loaded {written} places from {geojson_path}", flush=True)


if __name__ == "__main__":
    main()
