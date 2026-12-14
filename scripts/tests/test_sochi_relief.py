"""Unit tests for the pure parts of scripts/sochi-relief.py (no network, no files)."""
import importlib.util
from pathlib import Path

import numpy as np
import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "sochi-relief.py"


@pytest.fixture(scope="module")
def relief():
    spec = importlib.util.spec_from_file_location("sochi_relief", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_terrarium_roundtrip(relief):
    heights = np.array([[-12.5, 0.0, 0.00390625, 1234.75, 5642.0]], dtype=np.float32)
    rgb = relief.encode_terrarium(heights)
    assert rgb.dtype == np.uint8 and rgb.shape == (1, 5, 3)
    np.testing.assert_allclose(relief.decode_terrarium(rgb), heights, atol=1 / 256)


def test_fine_lonlat_spans_region(relief):
    lon, lat = relief.fine_lonlat(3361, 2881)
    assert len(lon) == 3361 and len(lat) == 2881
    assert lon[0] == pytest.approx(39.0) and lon[-1] == pytest.approx(40.4)
    assert lat[0] == pytest.approx(44.1) and lat[-1] == pytest.approx(43.3)


def test_coarse_aligns_with_fine(relief):
    y, x = np.mgrid[0:2881, 0:3361].astype(np.float32)
    fine = 3 * x + 2 * y
    coarse = relief.coarse_from_fine(fine)
    assert coarse.shape == (961, 1681) and coarse.dtype == np.int16
    # A symmetric low-pass is exact for a plane away from the borders; the
    # outermost samples see the edge extension, which matters nowhere visible.
    interior = coarse[2:-2, 2:-2].astype(np.float32)
    expected = fine[6:-6:3, 4:-4:2]
    np.testing.assert_allclose(interior, expected, atol=0.6)


def test_debump_removes_block_keeps_hill(relief):
    h = np.full((120, 120), 100.0, dtype=np.float32)
    h[20:24, 20:24] += 60.0
    mask = np.zeros_like(h, dtype=bool)
    mask[18:26, 18:26] = True
    yy, xx = np.mgrid[0:120, 0:120]
    hill = 200.0 * np.exp(-(((xx - 80) ** 2 + (yy - 80) ** 2) / (2 * 10.0 ** 2)))
    h += hill.astype(np.float32)
    out = relief.debump(h, mask, size_px=5)
    assert out[18:26, 18:26].max() <= 101.0
    np.testing.assert_array_equal(out[~mask], h[~mask])


def test_railway_station_has_a_flat_foundation_and_preserves_surroundings(relief):
    pad = relief.railway_station_pad()
    x = round((39.7280116 - relief.WEST) * relief.LON_RATE)
    y = round((relief.NORTH - 43.5917093) * relief.LAT_RATE)
    assert pad[y, x] and not pad[y + 20, x + 20]
    h = np.full((relief.ROWS, relief.COLS), 18.0, dtype=np.float32)
    h[y, x] = 55.0
    h[y + 20, x + 20] = 75.0
    out = relief.level_railway_station(h)
    assert np.unique(out[pad]).tolist() == [18.0]
    assert out[y + 20, x + 20] == 75.0


def test_offshore_dsm_is_level_but_inland_heights_survive(relief):
    coast = np.array([[0, 0, 128, 200], [0, 0, 0, 130]], dtype=np.uint8)
    ground = np.full((3, 5), 4.5, dtype=np.float32)
    ground[1, 2] = 900
    result = relief.level_sea(ground, coast)
    assert result.dtype == ground.dtype
    assert result[1, 2] == 900
    assert result[0, 2] == result[0, 4] == result[2, 4] == 0
    np.testing.assert_array_equal(result[:, :2], ground[:, :2])


def test_tile_view_pads_edge(relief):
    h = np.arange(300 * 300, dtype=np.float32).reshape(300, 300)
    tile = relief.tile_view(h, 1, 1, tile=256)
    assert tile.shape == (256, 256)
    np.testing.assert_array_equal(tile[:44, :44], h[256:300, 256:300])
    np.testing.assert_array_equal(tile[44:, :44], np.broadcast_to(h[299, 256:300], (212, 44)))
    np.testing.assert_array_equal(tile[:44, 44:], np.broadcast_to(h[256:300, 299:300], (44, 212)))


def test_sea_tile_detection(relief):
    sea = np.zeros((256, 256), dtype=np.float32)
    assert relief.is_sea_tile(sea)
    sea[100, 100] = 3.0
    assert not relief.is_sea_tile(sea)
