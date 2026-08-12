"""Import named tourist POIs from the local OSM extract into the catalogue.

WHY OSM AND NOT A COMPETITOR'S CATALOGUE: an aggregator's POI database is their
proprietary content - scraping it would breach their terms and contradict this
product's own content-authenticity policy (docs/design/06). OSM data is openly
licensed (ODbL) and we already download the extract to build tiles and the
routing graph, so this costs one osmium pass rather than a new dependency.

Prerequisites (run once, both already produce files under infra/data/osm):
    bash infra/scripts/prepare-osm.sh
    docker run --rm -v <repo>/infra/data/osm:/data stefda/osmium-tool \\
        osmium tags-filter /data/sochi.osm.pbf \\
        n/tourism=viewpoint,museum,attraction,artwork,camp_site,picnic_site \\
        n/natural=cave_entrance,beach,peak,spring n/waterway=waterfall \\
        n/historic n/amenity=restaurant,cafe nw/leisure=park,nature_reserve,garden \\
        -o /data/sochi-poi.osm.pbf --overwrite
    docker run --rm -v <repo>/infra/data/osm:/data stefda/osmium-tool \\
        osmium export /data/sochi-poi.osm.pbf -o /data/sochi-poi.geojson \\
        -c /data/export-config.json --overwrite

Usage:
    DATABASE_URL=... POI_GEOJSON=infra/data/osm/sochi-poi.geojson \\
        uv run --directory services/pipeline python -m pipeline.etl.osm_poi
"""

from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

import psycopg

from ..config import load_config
from ..models import NewPoi, PoiCategory, PoiTier

# Cyrillic -> latin for slugs. Place names are Russian; a slug must stay
# URL-safe and readable, which matters because these become SEO landing paths.
TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e",
    "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "shch",
    "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
}


def slugify(name: str) -> str:
    lowered = name.strip().lower()
    out = "".join(TRANSLIT.get(ch, ch) for ch in lowered)
    out = re.sub(r"[^a-z0-9]+", "-", out).strip("-")
    return out[:80]


# OSM tag -> (our category, our tier). Order matters: the first match wins, so
# the most specific natural features are checked before generic fallbacks.
#
# Tier rationale: waterfalls, caves and springs are the lesser-known nature the
# product deliberately promotes to spread visitors away from crowded anchors
# (docs/benchmarks.md, the Komoot Highlights mechanic). Everything else enters
# as 'standard'; 'anchor' stays a curated editorial decision, never automatic.
RULES: list[tuple[str, str, PoiCategory, PoiTier]] = [
    ("waterway", "waterfall", "waterfall", "gem"),
    ("natural", "cave_entrance", "cave", "gem"),
    ("natural", "spring", "other", "gem"),
    ("natural", "peak", "viewpoint", "standard"),
    ("natural", "beach", "beach", "standard"),
    ("tourism", "viewpoint", "viewpoint", "standard"),
    ("tourism", "museum", "museum", "standard"),
    ("tourism", "artwork", "museum", "standard"),
    ("tourism", "camp_site", "glamping", "standard"),
    ("tourism", "picnic_site", "park", "standard"),
    ("tourism", "attraction", "other", "standard"),
    ("leisure", "park", "park", "standard"),
    ("leisure", "garden", "park", "standard"),
    ("leisure", "nature_reserve", "park", "standard"),
    ("amenity", "restaurant", "restaurant", "standard"),
    ("amenity", "cafe", "restaurant", "standard"),
]


def classify(props: dict[str, str]) -> tuple[PoiCategory, PoiTier] | None:
    for key, value, category, tier in RULES:
        if props.get(key) == value:
            return category, tier
    # historic=* has many values; treat any of them as heritage.
    if "historic" in props:
        return "museum", "standard"
    return None


def _elevation(props: dict[str, str]) -> float | None:
    raw = props.get("ele")
    if raw is None:
        return None
    try:
        return float(raw)
    except ValueError:
        # OSM ele is free text in places ("1200 m", "ca. 300"). A bad value is
        # not a reason to drop an otherwise good POI.
        return None


def _iter_raw_features(path: Path) -> list[dict[str, object]]:
    """osmium export emits either a FeatureCollection or an RS-delimited
    GeoJSON text sequence depending on version and flags. Handle both rather
    than pinning behaviour we do not control."""
    text = path.read_text(encoding="utf-8")
    stripped = text.lstrip()
    if stripped.startswith(('{"type":"FeatureCollection"', '{ "type"')):
        document = json.loads(text)
        features = document.get("features")
        return features if isinstance(features, list) else []

    features: list[dict[str, object]] = []
    for line in text.splitlines():
        cleaned = line.strip().lstrip("\x1e")
        if cleaned:
            features.append(json.loads(cleaned))
    return features


def read_features(path: Path) -> list[NewPoi]:
    seen_slugs: set[str] = set()
    pois: list[NewPoi] = []

    for feature in _iter_raw_features(path):
        geometry = feature.get("geometry") or {}
        if geometry.get("type") != "Point":
            continue

        props: dict[str, str] = feature.get("properties") or {}
        name = props.get("name:ru") or props.get("name")
        if not name:
            continue

        classified = classify(props)
        if classified is None:
            continue
        category, tier = classified

        coordinates = geometry["coordinates"]
        lng, lat = coordinates[0], coordinates[1]

        base = slugify(name)
        if not base:
            continue
        slug = base
        suffix = 2
        while slug in seen_slugs:
            slug = f"{base}-{suffix}"
            suffix += 1
        seen_slugs.add(slug)

        pois.append(
            NewPoi(
                slug=slug,
                name=name,
                category=category,
                lng=lng,
                lat=lat,
                elevation_m=_elevation(props),
                description=props.get("description"),
                factual_attrs={},
                tier=tier,
                source="osm",
            )
        )
    return pois


# Curated rows (source='seed') are editorial decisions and must survive a
# re-import: the WHERE clause makes the upsert touch OSM-sourced rows only.
_UPSERT_SQL = """
    insert into poi
        (slug, name, category, geom, elevation_m, description, factual_attrs,
         tier, status, source)
    values
        (%(slug)s, %(name)s, %(category)s,
         ST_SetSRID(ST_MakePoint(%(lng)s, %(lat)s), 4326),
         %(elevation_m)s, %(description)s, %(factual_attrs)s::jsonb,
         %(tier)s, %(status)s, 'osm')
    on conflict (slug) do update set
        name = excluded.name,
        category = excluded.category,
        geom = excluded.geom,
        elevation_m = excluded.elevation_m,
        description = excluded.description,
        tier = excluded.tier
    where poi.source = 'osm'
"""


def upsert(conn: psycopg.Connection, pois: list[NewPoi]) -> int:
    written = 0
    with conn.cursor() as cur:
        for poi in pois:
            cur.execute(
                _UPSERT_SQL,
                {
                    "slug": poi.slug,
                    "name": poi.name,
                    "category": poi.category,
                    "lng": poi.lng,
                    "lat": poi.lat,
                    "elevation_m": poi.elevation_m,
                    "description": poi.description,
                    "factual_attrs": json.dumps(poi.factual_attrs),
                    "tier": poi.tier,
                    "status": poi.status,
                },
            )
            written += 1
    conn.commit()
    return written


def main() -> None:
    source = Path(os.environ.get("POI_GEOJSON", "infra/data/osm/sochi-poi.geojson"))
    if not source.exists():
        print(f"[osm-poi] missing export: {source}", file=sys.stderr)
        print("[osm-poi] see this module's docstring for the osmium commands", file=sys.stderr)
        raise SystemExit(1)

    config = load_config()
    pois = read_features(source)
    if not pois:
        print("[osm-poi] no usable features found", file=sys.stderr)
        raise SystemExit(1)

    by_tier: dict[str, int] = {}
    for poi in pois:
        by_tier[poi.tier] = by_tier.get(poi.tier, 0) + 1

    with psycopg.connect(config.database_url) as conn:
        written = upsert(conn, pois)

    print(f"[osm-poi] imported {written} POIs: {by_tier}", flush=True)


if __name__ == "__main__":
    main()
