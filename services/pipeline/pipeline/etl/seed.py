from __future__ import annotations

import json
from importlib.resources import files

from ..config import load_config
from ..db import connect, upsert_pois
from ..models import NewPoi


def load_seed() -> list[NewPoi]:
    raw = json.loads(
        files("pipeline.data").joinpath("sochi_pois.json").read_text(encoding="utf-8"),
    )
    return [NewPoi.model_validate(item) for item in raw]


def main() -> None:
    config = load_config()
    pois = load_seed()
    with connect(config.database_url) as conn:
        written = upsert_pois(conn, pois)
    print(f"[pipeline] seeded {written} POIs", flush=True)


if __name__ == "__main__":
    main()
