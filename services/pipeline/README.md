# Pipeline service (Python 3.13 / uv)

The data/LLM/GIS ETL side of the platform. At Phase 0 it does exactly one useful
thing - seed ~10 real Sochi POIs into PostGIS - plus an idle worker so the
container stays up. The heavy pSEO/LLM work (Phase 3) lands here behind
`FLAG_PSEO_PIPELINE`.

## Local dev

```bash
uv sync --directory services/pipeline           # install deps
uv run --directory services/pipeline pytest      # run tests
uv run --directory services/pipeline python -m pipeline.etl.seed   # seed POIs
```

Or from the repo root: `pnpm etl:seed`, `pnpm py:test`, `pnpm py:lint`.

## 152-FZ boundary

This service is the only place that will call foreign LLM APIs. It must send only
depersonalized POI JSON across the border - never user personal data (which lives
solely in `user_account`). See `docs/adr/007-data-localization-152fz.md`.
