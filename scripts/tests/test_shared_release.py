"""The parts uploaded to the shared host must join back into the same archive."""

import hashlib
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "infra/shared"))

import build


def test_numbered_parts_join_into_the_same_archive(tmp_path: Path) -> None:
    source = tmp_path / "dem.pmtiles"
    source.write_bytes(bytes(i % 251 for i in range(build.PART_BYTES * 2 + 17)))
    atlas = tmp_path / "atlas"
    atlas.mkdir()
    (atlas / "relief-v1-7.part").write_bytes(b"left from a larger build")

    assert build.split_archive(source, atlas, "relief-v1-") == 3

    sha, count = (atlas / "relief-v1.sha256").read_text().split()
    assert len(list(atlas.glob("relief-v1-*.part"))) == int(count) == 3
    joined = b"".join((atlas / f"relief-v1-{i}.part").read_bytes() for i in range(int(count)))
    assert joined == source.read_bytes()
    assert sha == hashlib.sha256(joined).hexdigest()
