# ADR-016: Offline tiles via a Range-slicing service worker

- Status: Accepted
- Date: 2026-08-01
- Reversibility: easy

## Context

The mountain cluster has no reliable cellular coverage, so offline maps are a
product requirement, not a nicety. MapLibre reads PMTiles with HTTP **Range**
requests. Cache Storage cannot answer a Range request: it replays the stored
200 response in full, and the PMTiles reader then mis-parses the archive. So
"just cache the file" does not work.

ADR-005 anticipated the OPFS plugin. The archive turned out to be ~13 MB, which
is small enough for a simpler approach with no extra dependency.

## Decision

`apps/web/public/sw.js` caches the archive once and answers Range requests
itself:

- `install`/`activate` keep the worker narrow - it intercepts only `.pmtiles`
  requests and navigations. Everything else, including Next.js dev traffic,
  passes straight through.
- On a `.pmtiles` request it reads the cached archive (memoised in worker
  memory to avoid re-reading 13 MB per range), parses `Range: bytes=a-b`, and
  returns a real `206` with `Content-Range`. Missing cache falls through to network.
- A `postMessage` API drives download with progress, status, and clear, so the
  UI can show a real progress bar rather than a spinner of unknown length.

## Consequences

- Verified end to end: with the tile container stopped, a Range probe returned
  `206 bytes 0-6/13336060` with the `PMTiles` magic bytes and the map rendered.
- 13 MB sits in Cache Storage; the user opts in and can delete it.
- Only the schematic layer works offline (ADR-015).
- If the archive grows past a few tens of MB, revisit: OPFS with
  `FileSystemSyncAccessHandle` gives true random access without holding the
  whole file in memory.
