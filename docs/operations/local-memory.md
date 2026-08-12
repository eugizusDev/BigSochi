# Local memory runbook

Why the local dev server sometimes dies with **`Array buffer allocation failed`**,
what was changed to prevent it, and the order to reach for each lever.

This is about the **local Windows dev loop**. Production sizing lives in
[../deployment.md](../deployment.md); the two are different machines with
different budgets - do not copy the prod `-Xmx4g` graph-build flag into the
local stack (see "Common confusions" below).

## The failure

`Array buffer allocation failed` is a **V8 (Node.js) error**, not a JVM one. It
surfaced in the Next.js dev server while webpack's `PackFileCacheStrategy` tried
to serialise large buffers. The JVM equivalent would be
`java.lang.OutOfMemoryError`; GraphHopper was never the process that died.

The root cause is a **whole-machine budget** problem, not one greedy process:

| Consumer | Typical | Notes |
| --- | --- | --- |
| Windows baseline | ~2.0 GB | |
| Browser (testing) | 1.0-1.5 GB | Chrome/Edge |
| WSL2 VM (`vmmem`) | **up to ~3.5 GB** | default ceiling ~50% of host RAM |
| Docker Desktop (Windows procs) | ~0.3 GB | |
| Next.js dev server | 0.7-1.5 GB | webpack peaks highest |

On a **7.6 GB host** those overlap and the dev server loses. The measured
insult: the WSL VM was observed **holding ~2.3 GB while the containers inside it
used ~0.27 GB** - RAM claimed but idle, and unavailable to Node.

## What each container actually uses (measured 2026-08-03, `docker stats`)

| Service | Idle RSS | `-Xmx` / note | New `mem_limit` |
| --- | --- | --- | --- |
| graphhopper | 222 MiB | `-Xmx768m`, graph cache 28 MB reused | 1024m |
| postgres | 42 MiB | dev pool, default shared_buffers | 512m |
| tiles (nginx) | 6 MiB | static PMTiles over HTTP Range | 128m |
| pipeline | idle | spikes only during ETL | 512m |

Whole running stack: **~0.27 GB steady state**, hard-capped at **~1.7 GB**.

## The levers, highest impact first

### 1. Cap the WSL2 VM (biggest win)

The single change that most directly frees RAM for Node. Copy the template and
apply it:

```powershell
Copy-Item infra\wsl\.wslconfig.example $env:USERPROFILE\.wslconfig
pnpm infra:down        # stop the stack - the next step restarts the VM
wsl --shutdown
pnpm infra:up
```

Key settings ([infra/wsl/.wslconfig.example](../../infra/wsl/.wslconfig.example)):
`memory=3GB` (ceiling), `autoMemoryReclaim=gradual` (returns idle RAM to
Windows - the line that actually fixes the "holding 2.3 GB" symptom).

**This is global** - `.wslconfig` affects every WSL distro and Docker project on
the machine. The 3 GB cap is generous on purpose so other local stacks keep
working; drop toward 2 GB only if BigSochi is all you run. Reverting is deleting
the file and `wsl --shutdown`.

### 2. Run the dev server on Turbopack

```bash
pnpm --filter @bigsochi/web dev:turbo     # instead of `pnpm dev`
```

Turbopack (Rust) has **no webpack pack-file cache to serialise**, so it sidesteps
the exact failure above. Verified booting this project - middleware/CSP nonce,
`transpilePackages`, and the MapLibre dynamic import all compile; ready in ~4.5 s
vs ~8-16 s for webpack, and recompiles are sub-second. Use this as the default
local dev command on a memory-constrained machine.

The webpack `pnpm dev` path still works and now carries
`experimental.webpackMemoryOptimizations` (see lever 3) as a safety net.

### 3. `webpackMemoryOptimizations` (already on)

Set in [apps/web/next.config.mjs](../../apps/web/next.config.mjs). Makes webpack
hold far less during compilation - the targeted fix for the cache-serialisation
OOM if you stay on the webpack `dev` path. Always on; no action needed.

### 4. Per-container caps (already on)

Set in [infra/docker-compose.yml](../../infra/docker-compose.yml). Bound the
stack so a runaway graph import or a Postgres cache balloon cannot starve the
dev server. Applied automatically by `pnpm infra:up`.

### 5. Never build with the stack up

`next build` and the dev server together spike past the budget and have twice
crashed the whole WSL VM (every container exits 255). Before a production build:

```bash
docker stop bigsochi-graphhopper-1 bigsochi-tiles-1   # free ~250 MB + JVM ceiling
# then build; keep postgres up only if pages must prerender against the DB
```

Bring them back with `pnpm infra:up`. On this Windows host the standalone build
also fails at "Collecting build traces" with an `EPERM: symlink` - that is a
host permission limit, not a code defect; the Linux Docker image builds fine.

## Recommended local loop

```bash
pnpm infra:up                              # capped stack, ~0.27 GB
pnpm --filter @bigsochi/web dev:turbo      # low-memory dev server -> :3000
```

With the WSL cap applied, this leaves the Next dev server and browser room to
coexist on 7.6 GB without the V8 OOM.

## Housekeeping

A leftover **`infra/data/osm/south-fed-district.osm.pbf` (~297 MB)** may sit in
the data volume from an earlier session. The GraphHopper entrypoint prefers the
clipped `sochi.osm.pbf`, so the full-region file is unused. Safe to delete to
reclaim disk (it is re-downloadable if ever needed):

```bash
rm infra/data/osm/south-fed-district.osm.pbf
```

## Common confusions

- **"GraphHopper runs at `-Xmx4g`."** No - the local stack is `-Xmx768m` and
  measures 222 MiB. The `-Xmx4g` in [../deployment.md](../deployment.md) is the
  **production one-time graph build from the full federal-district extract**, on
  an 8-16 GB VM. Different machine, different job.
- **"The dev server OOM means Next needs more heap."** Raising
  `--max-old-space-size` lets V8 grow *further* before GC - the opposite of what
  a RAM-starved host needs. The fix is freeing RAM (lever 1) and shrinking the
  compiler's footprint (levers 2-3), not a bigger ceiling.
- **"I set `deploy.resources.limits` but nothing changed."** `docker compose`
  ignores `deploy.resources` outside swarm. Use `mem_limit` / `mem_reservation`,
  which is what the compose file now does.
