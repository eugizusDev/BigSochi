# C4 - Containers & Packages

How the monorepo maps onto running containers and shared packages.

```mermaid
flowchart TB
  subgraph apps["apps/"]
    web["web (Next.js 15)<br/>App Router + BFF Route Handlers"]
  end

  subgraph packages["packages/ (internal TS)"]
    domain["domain<br/>Result, zod entities"]
    dbpkg["db<br/>Drizzle schema, geo SQL, anonymize"]
    routing["routing-client<br/>GraphHopper client"]
    config["config<br/>env + feature flags"]
    ui["ui<br/>CityMap, PoiCard"]
  end

  subgraph services["services/ (containers)"]
    gh["graphhopper"]
    tiles["tiles (PMTiles/nginx)"]
    pipe["pipeline (Python/uv)"]
  end

  pg[("postgres + postgis")]

  web --> domain
  web --> dbpkg
  web --> routing
  web --> config
  web --> ui
  dbpkg --> domain
  routing --> domain
  ui --> domain
  config --> domain
  web --> gh
  web --> tiles
  dbpkg --> pg
  pipe --> pg
```

Dependency rule: everything points inward to `domain` (pure, no I/O). Effects
(DB, HTTP, engines) live at the edges (`db`, `routing-client`, Route Handlers,
pipeline).
