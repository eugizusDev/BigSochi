from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from pipeline.models import NewPoi

SEED_PATH = Path(__file__).resolve().parent.parent / "pipeline" / "data" / "sochi_pois.json"


def test_valid_poi_defaults() -> None:
    poi = NewPoi(slug="x", name="X", category="viewpoint", lng=39.9, lat=43.6)
    assert poi.status == "published"
    assert poi.source == "seed"


def test_rejects_out_of_range_latitude() -> None:
    with pytest.raises(ValidationError):
        NewPoi(slug="x", name="X", category="viewpoint", lng=39.9, lat=200)


def test_seed_data_all_valid_and_in_bounds() -> None:
    raw = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    pois = [NewPoi.model_validate(item) for item in raw]
    assert len(pois) >= 10
    for poi in pois:
        assert 38.9 <= poi.lng <= 40.4
        assert 43.3 <= poi.lat <= 44.1
