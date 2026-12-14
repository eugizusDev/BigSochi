import json
import math
import re
from pathlib import Path


ATLAS = Path(__file__).parents[2] / "apps/web/prototypes/polet/atlas.json"


def test_survey_ids_and_coordinates_are_safe_to_persist():
    rows = json.loads(ATLAS.read_bytes())
    ids = set()
    for key, kind, lng, lat, name in rows:
        assert re.fullmatch(r"[nw]\d+", key) and key not in ids
        ids.add(key)
        assert kind and name.strip() == name and name.isprintable()
        # Great-circle distance via the dot product, independent of the clipper.
        a, b = map(math.radians, (lat, 43.6))
        cosine = math.sin(a) * math.sin(b) + math.cos(a) * math.cos(b) * math.cos(math.radians(lng - 39.73))
        assert 6371 * math.acos(min(1, cosine)) <= 400


def test_atlas_keeps_all_three_regions_and_distinct_homonyms():
    rows = json.loads(ATLAS.read_bytes())
    # A regional refresh must retain the north-eastern endpoint, the Black
    # Sea coast and separate stations named after the settlements they serve.
    for name, kind, lng, lat in [
        ("Сочи", "city", 39.723, 43.585),
        ("Сочи", "station", 39.728, 43.591),
        ("Орлиные скалы", "peak", 39.823, 43.56),
        ("Моздок", "town", 44.654, 43.736),
        ("Батуми", "city", 41.636, 41.651),
    ]:
        assert any(n == name and k == kind and abs(x - lng) < .02 and abs(y - lat) < .02
                   for _, k, x, y, n in rows)
