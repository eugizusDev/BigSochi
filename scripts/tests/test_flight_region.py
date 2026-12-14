import importlib.util
import struct
from pathlib import Path

import numpy as np
from PIL import Image

spec = importlib.util.spec_from_file_location("region", Path(__file__).parents[1] / "flight-region.py")
region = importlib.util.module_from_spec(spec)
spec.loader.exec_module(region)
spec = importlib.util.spec_from_file_location("imagery", Path(__file__).parents[1] / "flight_imagery.py")
imagery = importlib.util.module_from_spec(spec)
spec.loader.exec_module(imagery)
spec = importlib.util.spec_from_file_location("layers", Path(__file__).parents[1] / "sochi-layers.py")
layers = importlib.util.module_from_spec(spec)
spec.loader.exec_module(layers)
spec = importlib.util.spec_from_file_location("buildings", Path(__file__).parents[1] / "sochi-buildings.py")
buildings = importlib.util.module_from_spec(spec)
spec.loader.exec_module(buildings)


def test_height_tags_do_not_turn_addresses_into_100_storey_towers():
    assert buildings.number("192/1А") == 0
    assert buildings.number("4;6") == 0
    assert buildings.number("12,5 м") == 12.5
    assert buildings.number("31 m") == 31


def test_avenues_follow_bends_without_overplanting_surveyed_stems():
    points = list(buildings.avenue([(0, 0), (3, 0), (3, 0), (3, 12)]))
    assert points == [(0, 0), (3, 4.5), (3, 12)]
    data = buildings.Buildings()
    data.plant(3, 5, buildings.species({"genus": "Jubaea"}), 9)
    for x, z in points:
        data.plant(x, z, 0, 0, 1)
    assert list(struct.iter_unpack("<iiBBB", data.trees)) == [
        (12, 20, 3, 9, 0), (0, 0, 0, 0, 1), (12, 48, 0, 0, 1)]


def test_street_vectors_preserve_bridge_orientation_and_long_spans():
    points = [(39.7, 43.7), (39.7, 43.7), (39.7, 43.75), (39.699, 43.75)]
    record = layers.road_record(points, "primary", {"bridge": "yes"})
    assert struct.unpack_from("<iiHBB", record) == (0, 0, 3, 120, 6)
    steps = np.frombuffer(record, "<i2", offset=12).reshape(-1, 2)
    np.testing.assert_array_equal(steps.sum(axis=0), [round(-.01*layers.EAST_M), -55566])
    assert not layers.road_record(points, "primary", {"tunnel": "yes"})
    assert not layers.road_record(points, "pedestrian", {"area": "yes"})
    assert not layers.road_record(points[:2], "footway", {})


def test_street_profile_excludes_sidewalks_and_obeys_measured_width():
    width, flags = layers.road_profile("trunk", {"lanes": "3", "oneway": "yes", "width": "10,6 m"})
    assert width == 10.6 and flags & 2 and (flags >> 3) & 7 == 3 and flags & 64
    assert layers.road_profile("footway", {"lanes": "2"}) == (2, 1)
    assert layers.road_profile("secondary", {"lanes": "1;2", "width": "35 ft"}) == (10, 2)
    assert layers.road_profile("raceway", {"sport": "motor", "oneway": "yes"}) == (13, 192)
    assert layers.road_profile("raceway", {"sport": "karting", "width": "5.5"}) == (5.5, 128)


def test_street_distances_are_metric_and_join_across_tile_edges():
    # A 10 m road on the tile boundary and an 8 m cross street. Non-square
    # texels ensure we measure perpendicular distances in metres on both axes.
    lines = [(10, [(1, -1), (1, 2)]), (8, [(-1, 3.5/8), (2, 3.5/8)])]
    left, right = [layers.stroke_field(lines, (x, 0), np.array([2, 4]), size=8) for x in (0, 1)]
    np.testing.assert_array_equal(left, right[:, ::-1])
    assert left[7, :].tolist() == [0, 0, 32, 64, 96, 128, 159, 191]
    assert left[:, 0].tolist() == [0, 64, 128, 191, 128, 64, 0, 0]
    assert left[3, -1] == 191


def test_offshore_distance_sees_the_beach_in_the_neighbouring_tile():
    # The coast crosses the left tile 8 m before its east edge. Even the
    # all-water right tile needs the correct distance to drive the breakers.
    coast = [(.75, -10), (10, -10), (10, 10), (.75, 10)]
    tiles = [np.asarray(layers.coast_field(coast, (x, 0), (4, 6), size=8)) for x in (0, 1)]
    signed = np.hstack(tiles)[4] * (128/255) - 32
    np.testing.assert_allclose(signed, np.arange(-22, 42, 4), atol=.3)


def test_inland_water_preserves_islands_and_crosses_the_tile_edge():
    def square(x, y, side):
        return np.array([(x, y), (x+side, y), (x+side, y+side), (x, y+side), (x, y)])

    pond = [[square(.25, .15, .95), square(.5, .5, .25)]]
    tiles = [layers.water_field(pond, (i, 0), np.array([4, 4]), 32) for i in (0, 1)]
    field = np.hstack(tiles)
    assert field[10, 7] < 128 < field[10, 8]
    assert field[20, 20] == 0
    assert field[20, 31] == field[20, 32] == 255
    assert field[20, 45] == 0


def test_building_shadow_extends_to_neighbour_without_erasing_rgb():
    block = [[np.array([(.6, .2), (1, .2), (1, .8), (.6, .8), (.6, .2)])]]
    tiles = [layers.contact_field(block, (i, 0), np.array([5., 6.]), 32) for i in (0, 1)]
    alpha = np.hstack(tiles)
    assert alpha.min() >= 127
    assert alpha[16, 25] < alpha[16, 32] < alpha[16, 34] < alpha[16, 52] == 255


def test_surveys_cover_the_flight_circle_but_skip_distant_corners():
    for lon, lat in [(39.73, 47.18), (44.65, 43.6), (34.8, 43.6), (39.73, 40.01)]:
        assert region.near_flight(lon, lat)
    assert not region.near_flight(32.1, 38.1)


def test_preserves_peak_and_land_cover_in_one_pixel(tmp_path):
    heights = np.array([[0, -6, 5642.3], [12.5, 2831, 1]], dtype=np.float32)
    cover = np.array([[80, 80, 70], [50, 60, 10]], dtype=np.uint8)
    path = tmp_path / "tile.png"
    region.write_png(path, heights, cover)
    pixels = np.asarray(Image.open(path), dtype=np.int32)
    assert (pixels[:, :, 0] * 256 + pixels[:, :, 1]).tolist() == [[0, 0, 5642], [12, 2831, 1]]
    np.testing.assert_array_equal(pixels[:, :, 2], cover)


def test_cog_cover_sample_is_north_up_and_aligned_to_degree_edges():
    # A miniature three-degree footprint with one class per square degree.
    cover = np.arange(9).reshape(3, 3).repeat(5, 0).repeat(5, 1)
    for south in range(42, 45):
        for west in range(39, 42):
            tile = region.cover_degree(cover, south, west, 4)
            assert tile.shape == (4, 4)
            assert np.all(tile == (44 - south) * 3 + west - 39)


def test_missing_satellite_samples_follow_water_and_snow_masks(tmp_path):
    path = tmp_path / "dem.png"
    region.write_png(path, np.array([[0, 4000], [100, 400]]), np.array([[80, 60], [10, 70]]))
    photo = Image.new("RGB", (6, 6))
    photo.putpixel((0, 0), (12, 14, 17))
    result = np.asarray(imagery.fill_nodata(photo, path))
    assert tuple(result[0, 0]) == (12, 14, 17)
    assert result[1, 1, 2] > result[1, 1, 0]
    assert result[1, 4].min() > 200 and result[4, 4].min() > 200
    assert result[4, 1, 1] > result[4, 1, 2]


def test_fractional_lake_edge_survives_webp_without_turning_snow_into_water(tmp_path):
    terrain, mask = tmp_path / "dem.png", tmp_path / "water.png"
    region.write_png(terrain, np.array([[0, 900, 2600, 3000]]), np.full((1, 4), 80))
    Image.fromarray(np.array([[255, 128, 255, 255]], np.uint8)).save(mask)
    pixels = np.array([[[22, 54, 75], [59, 87, 67], [28, 54, 68], [227, 222, 220]]], np.uint8)
    photo = imagery.pack_water(Image.fromarray(pixels), mask, terrain)
    photo.save(tmp_path / "lake.webp", quality=86, method=3)
    with Image.open(tmp_path / "lake.webp") as result:
        assert np.asarray(result.getchannel("A")).tolist() == [[127, 191, 127, 255]]
