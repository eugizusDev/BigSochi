from __future__ import annotations

import json

import psycopg

from .models import NewPoi

_UPSERT_SQL = """
    insert into poi
        (slug, name, category, geom, elevation_m, description, factual_attrs,
         tier, status, source)
    values
        (%(slug)s, %(name)s, %(category)s,
         ST_SetSRID(ST_MakePoint(%(lng)s, %(lat)s), 4326),
         %(elevation_m)s, %(description)s, %(factual_attrs)s::jsonb,
         %(tier)s, %(status)s, %(source)s)
    on conflict (slug) do update set
        name = excluded.name,
        category = excluded.category,
        geom = excluded.geom,
        elevation_m = excluded.elevation_m,
        description = excluded.description,
        factual_attrs = excluded.factual_attrs,
        tier = excluded.tier,
        status = excluded.status,
        source = excluded.source
"""


def connect(database_url: str) -> psycopg.Connection:
    return psycopg.connect(database_url)


def upsert_pois(conn: psycopg.Connection, pois: list[NewPoi]) -> int:
    """Idempotently insert/update POIs by slug. Returns the number written."""
    count = 0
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
                    "source": poi.source,
                },
            )
            count += 1
    conn.commit()
    return count
