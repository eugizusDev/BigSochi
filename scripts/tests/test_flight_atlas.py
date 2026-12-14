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


def test_survey_references_and_relative_positions_survive_an_atlas_refresh():
    survey = json.loads(ATLAS.with_name("survey.json").read_bytes())
    towns = {key for key, kind, _, _, _ in json.loads(ATLAS.read_bytes())
             if kind in {"city", "town", "village"}}
    coast = {"site:" + s for s in ("Аше", "Лоо", "Лазаревское", "Адлер", "Хоста", "Мацеста")}
    villages = survey["villages"]
    assert len(villages) == len(towns) + len(coast)
    assert {row[0] for row in villages} == towns | coast
    sochi = coast | {"n34043670", "n5331358171"}  # Sochi and Krasnaya Polyana, not their namesakes.
    assert sochi <= towns | coast
    ids, kinds = set(), set()
    for key, area, radius, points in villages:
        assert 0 <= area < len(survey["districts"])
        district = survey["districts"][area]
        if key in sochi:
            assert district == "городской округ Сочи" and points
        for obj, kind, dx, dy, name in points:
            assert re.fullmatch(r"[nw]\d+", obj) and obj not in ids
            assert math.hypot(dx * .805, dy * 1.112) <= radius + 1
            assert len(name) <= 54
            ids.add(obj)
            kinds.add(kind)
    assert kinds == {"school", "kinder", "clinic", "pharmacy", "post", "shop", "fuel", "bank",
                     "townhall", "culture", "sport", "sawmill", "apiary", "building", "roadworks",
                     "memorial", "temple"}
    rivers = dict(survey["rivers"])
    assert len(rivers) == len(survey["rivers"])
    assert all(name and len(samples) >= 2 for name, samples in rivers.items())
    assert {"Кубань", "Мзымта", "Сочи"} <= rivers.keys()
    assert all(34 < x < 46 and 39 < y < 48 for samples in rivers.values() for x, y in samples)
