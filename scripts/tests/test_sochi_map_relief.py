"""Pure parts of scripts/sochi-map-relief.py; no network, no archive on disk."""
import importlib.util
from pathlib import Path

import numpy as np
import pytest

SPEC = importlib.util.spec_from_file_location(
    "sochi_map_relief", Path(__file__).resolve().parents[1] / "sochi-map-relief.py")
relief = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(relief)


def test_heights_survive_encoding_within_half_a_step():
    heights = np.array([[0.0, 0.1, 663.4, 2799.16, 5642.0]])
    np.testing.assert_allclose(relief.decode(relief.quantise(heights)), heights, atol=relief.STEP_M / 2)


def test_sea_noise_is_flattened():
    assert relief.decode(relief.quantise(np.array([[-3.6]])))[0, 0] == 0


def plane(lon, lat):
    return (lon - 39) * 500 + (lat - 43) * 300


def glo_plane():
    rows = np.arange(7200)[:, None]
    cols = np.arange(7200)[None, :]
    return plane(39 + cols / 3600, 45 - rows / 3600).astype(np.float32)


def test_tile_pixels_sit_on_their_mercator_position():
    x, y = relief.tile_of(40.2, 43.68, 12)
    tile = relief.local_tile(glo_plane(), np.zeros((5632, 5632), np.float32), 12, x, y)
    lon, lat = relief.pixel_centres(12, x, y)
    np.testing.assert_allclose(tile, plane(lon[None, :], lat[:, None]), atol=0.05)


def test_neighbouring_tiles_continue_the_slope_across_the_seam():
    source, empty = glo_plane(), np.zeros((5632, 5632), np.float32)
    x, y = relief.tile_of(40.2, 43.68, 12)
    left, right = (relief.local_tile(source, empty, 12, i, y) for i in (x, x + 1))
    inner = np.diff(left[:, -2:], axis=1)
    np.testing.assert_allclose(right[:, :1] - left[:, -1:], inner, atol=0.05)


def test_survey_is_extended_by_the_regional_mosaic():
    mosaic = np.full((5632, 5632), 700, np.float32)
    x, y = relief.tile_of(38.95, 44.2, 10)
    tile = relief.local_tile(np.zeros((7200, 7200), np.float32), mosaic, 10, x, y)
    lon, _ = relief.pixel_centres(10, x, y)
    assert tile[100, 0] == pytest.approx(700) and lon[0] < 39
    assert tile[100, -1] == 0 and lon[-1] > 39


def test_regional_tile_averages_and_pads_with_sea():
    mosaic = np.full((5632, 5632), 400, np.float32)
    inside = relief.region_tile(mosaic, 9, 310, 185)
    assert inside.shape == (256, 256) and np.all(inside == 400)
    edge = relief.region_tile(mosaic, 8, 153, 90)
    assert edge.min() == 0 and edge.max() == 400


def test_plan_is_unique_and_covers_the_survey():
    tiles = list(relief.plan())
    assert len(tiles) == len(set(tiles))
    for corner in ((39.0, 44.25), (40.9, 43.2), (40.2, 43.68)):
        assert (12, *relief.tile_of(*corner, 12)) in tiles
