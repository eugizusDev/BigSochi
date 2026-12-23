"""The parts uploaded to the shared host must join back into the same archive."""

import hashlib
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infra/shared"))

import build


def test_parts_join_in_name_order(tmp_path: Path) -> None:
    source = tmp_path / "dem.pmtiles"
    source.write_bytes(bytes(i % 251 for i in range(build.PART_BYTES * 2 + 17)))
    atlas = tmp_path / "atlas"
    atlas.mkdir()
    (atlas / "relief-v1-7.part").write_bytes(b"left from a larger build")

    assert build.split_archive(source, atlas, "relief-v1-") == 3

    parts = sorted(atlas.glob("relief-v1-*.part"))
    joined = b"".join(part.read_bytes() for part in parts)
    assert joined == source.read_bytes()
    assert (atlas / "relief-v1.sha256").read_text() == hashlib.sha256(joined).hexdigest()


def test_refuses_names_php_would_sort_wrongly(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(build, "PART_BYTES", 1)
    source = tmp_path / "dem.pmtiles"
    source.write_bytes(b"x" * 11)
    with pytest.raises(ValueError, match="too many parts"):
        build.split_archive(source, tmp_path, "relief-v1-")
