import importlib.util
from pathlib import Path

import pytest


@pytest.fixture(scope="module")
def railway():
    script = Path(__file__).resolve().parents[1] / "sochi-railways.py"
    spec = importlib.util.spec_from_file_location("sochi_railways", script)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_shortest_follows_graph_and_retains_tunnel(railway):
    graph = {1: [(2, 1, 0), (3, 10, 0)],
             2: [(1, 1, 0), (3, 1, 1)],
             3: [(1, 10, 0), (2, 1, 1)]}
    assert railway.shortest(graph, 1, 3) == [(2, 0), (3, 1)]
    assert railway.shortest(graph, 1, 4) == []


def test_station_snapping_uses_one_continuous_route(railway):
    rail = railway.Railway()
    rail.nodes = {1: (0, 0), 2: (10000, 0), 3: (20000, 0), 4: (10000, 300)}
    rail.graph = {1: [(2, 100, 0)], 2: [(1, 100, 0), (3, 100, 1)],
                  3: [(2, 100, 1)], 4: []}
    # The closest vertex to B is on an isolated parallel line. It should not
    # send the train on a loop or cause a false disconnection.
    rail.stations = {"A": (0, 0), "B": (10000, 300), "C": (20000, 0)}
    route = rail.route(["A", "B", "C"])
    assert route["stops"] == [["A", 0], ["B", 1], ["C", 2]]
    assert route["points"][2][2] == 1
