# C4 - System Context

Who uses BigSochi and what it depends on.

```mermaid
flowchart TB
  tourist(["Tourist (B2C)"])
  business(["Local business (B2B)"])

  subgraph system["BigSochi platform"]
    web["Web PWA + BFF<br/>(Next.js)"]
    db[("PostgreSQL + PostGIS<br/>source of truth")]
    gh["GraphHopper<br/>routing + elevation"]
    tiles["PMTiles host<br/>(nginx)"]
    pipe["Python pipeline<br/>(ETL / pSEO)"]
  end

  osm[("OpenStreetMap<br/>Geofabrik extracts")]
  llm["Foreign LLM APIs<br/>(OpenAI / Anthropic)"]

  tourist --> web
  business -. "Phase 5" .-> web
  web --> db
  web --> gh
  web --> tiles
  pipe --> db
  pipe -. "depersonalized POI JSON only" .-> llm
  gh --> osm
  tiles --> osm
```

Key boundary: personal data never leaves the Russian-hosted DB; only depersonalized
POI JSON crosses the border to foreign LLMs (ADR-007).
