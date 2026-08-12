from __future__ import annotations

import time


def main() -> None:
    """Phase-0 idle worker: keeps the container alive. Real jobs (pSEO/GIS ETL)
    arrive in Phase 3 behind the FLAG_PSEO_PIPELINE feature flag."""
    print("[pipeline] Phase-0 idle worker ready", flush=True)
    while True:
        time.sleep(3600)


if __name__ == "__main__":
    main()
