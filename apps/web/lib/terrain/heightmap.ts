import { SOCHI_BOUNDS, DEM_TILE_URL } from '@bigsochi/domain';

// Terrarium DEM -> Float32Array heightmap for the 3D hero.
//
// Source is the same AWS Open Data bucket MapLibre already uses for hillshade on
// this site, which matters twice over: the origin is ALREADY in the CSP
// (img-src + connect-src in middleware.ts), and the bucket is already known to
// send permissive CORS headers - without those, the canvas readback below would
// taint and throw.
//
// Terrarium encoding packs metres into RGB:
//     elevation = (R * 256 + G + B / 256) - 32768
// The -32768 offset is what allows below-sea-level values; it is not optional.

const TERRARIUM_OFFSET = 32768;

// Zoom 9 covers the Sochi bbox in a 3x3 tile grid (9 requests, ~768x768 px of
// samples, roughly 220 m per sample at this latitude). Zoom 8 needs only 4 tiles
// and is what the low-quality tier uses; zoom 10 would be 30 tiles for detail no
// one can see behind a headline. For a hero background the ridge LINES matter,
// not the gullies.
//
// Zoom and output grid are parameters rather than constants so the quality tier
// (components/hero3d/quality.ts) can trade fidelity for bandwidth and GPU memory
// on a weak device without a second code path.
export type HeightmapOptions = {
  readonly zoom?: number;
  readonly width?: number;
  readonly height?: number;
  readonly signal?: AbortSignal;
};

const DEFAULT_ZOOM = 9;
// Aspect matches the true ground aspect (~1.356) so the terrain is not
// stretched; see projection.ts for the metres-per-degree derivation.
const DEFAULT_WIDTH = 384;
const DEFAULT_HEIGHT = 284;

export type Heightmap = {
  /** Row-major, length width*height. Row 0 is the SOUTH edge (uv.v = 0). */
  readonly data: Float32Array;
  readonly width: number;
  readonly height: number;
  readonly minElevation: number;
  readonly maxElevation: number;
  /** False when one or more tiles failed and their area is flat-filled. */
  readonly complete: boolean;
};

// --- Web Mercator tile math ------------------------------------------------

export function lngToTileX(lng: number, z: number): number {
  return ((lng + 180) / 360) * 2 ** z;
}

export function latToTileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z;
}

export function tileXToLng(x: number, z: number): number {
  return (x / 2 ** z) * 360 - 180;
}

export function tileYToLat(y: number, z: number): number {
  const n = Math.PI - (2 * Math.PI * y) / 2 ** z;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

const TILE_PX = 256;

async function fetchTile(
  x: number,
  y: number,
  zoom: number,
  signal?: AbortSignal,
): Promise<ImageBitmap | null> {
  const url = DEM_TILE_URL.replace('{z}', String(zoom))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
  try {
    // fetch + createImageBitmap rather than <img>: it surfaces a real HTTP error
    // instead of a bare onerror with no status, and the resulting bitmap is
    // already decoded off the main thread. CORS mode is explicit so a missing
    // ACAO header fails loudly here rather than silently tainting the canvas
    // three lines later.
    const res = await fetch(url, { mode: 'cors', signal });
    if (!res.ok) {
      return null;
    }
    return await createImageBitmap(await res.blob());
  } catch {
    // AbortError included: the caller unmounted, and a null tile is handled.
    return null;
  }
}

/**
 * Fetch and decode the Sochi DEM into a heightmap.
 *
 * Fail-soft by contract: a tile that 404s or times out leaves its region at sea
 * level rather than rejecting, because a hero with one flat patch is a far
 * better outcome than no hero. `complete` reports whether that happened.
 *
 * Browser-only - uses fetch, createImageBitmap and a 2D canvas readback.
 */
export async function fetchSochiHeightmap(opts: HeightmapOptions = {}): Promise<Heightmap> {
  const ZOOM = opts.zoom ?? DEFAULT_ZOOM;
  const OUT_WIDTH = opts.width ?? DEFAULT_WIDTH;
  const OUT_HEIGHT = opts.height ?? DEFAULT_HEIGHT;
  const signal = opts.signal;

  const x0 = Math.floor(lngToTileX(SOCHI_BOUNDS.minLng, ZOOM));
  const x1 = Math.floor(lngToTileX(SOCHI_BOUNDS.maxLng, ZOOM));
  // Tile Y grows southward, so the NORTH edge yields the smaller index.
  const y0 = Math.floor(latToTileY(SOCHI_BOUNDS.maxLat, ZOOM));
  const y1 = Math.floor(latToTileY(SOCHI_BOUNDS.minLat, ZOOM));

  const cols = x1 - x0 + 1;
  const rows = y1 - y0 + 1;

  const mosaicW = cols * TILE_PX;
  const mosaicH = rows * TILE_PX;

  const canvas =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(mosaicW, mosaicH)
      : Object.assign(document.createElement('canvas'), { width: mosaicW, height: mosaicH });
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
    | OffscreenCanvasRenderingContext2D
    | CanvasRenderingContext2D
    | null;
  if (!ctx) {
    throw new Error('heightmap: 2d context unavailable');
  }

  const tiles = await Promise.all(
    Array.from({ length: cols * rows }, (_, i) =>
      fetchTile(x0 + (i % cols), y0 + Math.floor(i / cols), ZOOM, signal),
    ),
  );

  let complete = true;
  tiles.forEach((bmp, i) => {
    if (!bmp) {
      complete = false;
      return;
    }
    ctx.drawImage(bmp, (i % cols) * TILE_PX, Math.floor(i / cols) * TILE_PX);
    bmp.close();
  });

  const px = ctx.getImageData(0, 0, mosaicW, mosaicH).data;

  // Geographic extent the mosaic actually covers (tile-aligned, so slightly
  // larger than the bbox). Resampling below maps bbox uv -> mosaic pixel.
  // Only the longitude span is needed: longitude is linear in Web Mercator, so
  // a pixel column maps by simple ratio. Latitude is NOT linear, so rows are
  // projected per-row below via latToTileY rather than interpolated.
  const mosaicMinLng = tileXToLng(x0, ZOOM);
  const mosaicMaxLng = tileXToLng(x1 + 1, ZOOM);

  const data = new Float32Array(OUT_WIDTH * OUT_HEIGHT);
  let min = Infinity;
  let max = -Infinity;

  for (let row = 0; row < OUT_HEIGHT; row += 1) {
    // Row 0 is the SOUTH edge so the array indexes directly by uv.v, matching
    // the plane's baked orientation (see projection.ts).
    const v = row / (OUT_HEIGHT - 1);
    const lat = SOCHI_BOUNDS.minLat + v * (SOCHI_BOUNDS.maxLat - SOCHI_BOUNDS.minLat);
    // Mercator is non-linear in latitude, so the row must be projected, not
    // lerped - a linear map would drift by kilometres at the bbox edges.
    const mercY = latToTileY(lat, ZOOM);
    const py = Math.min(mosaicH - 1, Math.max(0, Math.round((mercY - y0) * TILE_PX)));

    for (let col = 0; col < OUT_WIDTH; col += 1) {
      const u = col / (OUT_WIDTH - 1);
      const lng = SOCHI_BOUNDS.minLng + u * (SOCHI_BOUNDS.maxLng - SOCHI_BOUNDS.minLng);
      const fx = ((lng - mosaicMinLng) / (mosaicMaxLng - mosaicMinLng)) * mosaicW;
      const px_ = Math.min(mosaicW - 1, Math.max(0, Math.round(fx)));

      const o = (py * mosaicW + px_) * 4;
      // `?? 0` rather than a bounds assertion: an out-of-range read here means a
      // tile was missing, which decodes to sea level - the same outcome as the
      // clamp below, and not worth throwing over.
      const elev =
        (px[o] ?? 0) * 256 + (px[o + 1] ?? 0) + (px[o + 2] ?? 0) / 256 - TERRARIUM_OFFSET;
      // A failed tile leaves transparent black, which decodes to -32768. Clamp
      // those to sea level so a missing tile is flat, not a bottomless pit.
      const safe = elev < -500 ? 0 : elev;

      data[row * OUT_WIDTH + col] = safe;
      if (safe < min) min = safe;
      if (safe > max) max = safe;
    }
  }

  return {
    // Smoothed before it ever reaches the GPU - see smooth() for why this
    // cannot be a sampler setting.
    data: smooth(data, OUT_WIDTH, OUT_HEIGHT, 2),
    width: OUT_WIDTH,
    height: OUT_HEIGHT,
    minElevation: Number.isFinite(min) ? min : 0,
    maxElevation: Number.isFinite(max) ? max : 0,
    complete,
  };
}

// Separable box blur, run twice. Two box passes approximate a Gaussian closely
// enough for this and cost a fraction of a real kernel.
//
// This exists because the GPU cannot do it for us: the heightmap is R32Float,
// which WebGPU declares non-filterable, so the sampler is pinned to NEAREST and
// every heightmap texel becomes a visible facet on the mesh. Smoothing the data
// once on the CPU (a few ms over ~100k floats) buys the soft ridgelines that
// linear filtering would otherwise have given for free.
//
// Terrain detail is not lost, only the sampling grid: the DEM's own resolution
// is already coarser than one mesh quad, so the facets were an artefact of the
// source grid rather than real relief.
function smooth(data: Float32Array, width: number, height: number, passes: number): Float32Array {
  const n = data.length;
  // Three locally-allocated buffers, ping-ponged. The input is copied rather
  // than aliased so `data` is never mutated under the caller.
  let src = new Float32Array(n);
  src.set(data);
  const tmp = new Float32Array(n);
  let dst = new Float32Array(n);

  for (let p = 0; p < passes; p += 1) {
    // Horizontal: src -> tmp. Weights are 1-2-1 (hence * 0.25).
    for (let y = 0; y < height; y += 1) {
      const row = y * width;
      for (let x = 0; x < width; x += 1) {
        const l = src[row + Math.max(0, x - 1)] ?? 0;
        const c = src[row + x] ?? 0;
        const r = src[row + Math.min(width - 1, x + 1)] ?? 0;
        tmp[row + x] = (l + c + c + r) * 0.25;
      }
    }
    // Vertical: tmp -> dst.
    for (let y = 0; y < height; y += 1) {
      const up = Math.max(0, y - 1) * width;
      const dn = Math.min(height - 1, y + 1) * width;
      const row = y * width;
      for (let x = 0; x < width; x += 1) {
        const u = tmp[up + x] ?? 0;
        const c = tmp[row + x] ?? 0;
        const d = tmp[dn + x] ?? 0;
        dst[row + x] = (u + c + c + d) * 0.25;
      }
    }
    // dst now holds this pass's result; make it the next pass's input.
    const swap = src;
    src = dst;
    dst = swap;
  }
  return src;
}

/** Bilinear-free nearest sample by normalised uv. Used to ground POI markers. */
export function sampleHeightmap(hm: Heightmap, u: number, v: number): number {
  const col = Math.min(hm.width - 1, Math.max(0, Math.round(u * (hm.width - 1))));
  const row = Math.min(hm.height - 1, Math.max(0, Math.round(v * (hm.height - 1))));
  return hm.data[row * hm.width + col] ?? 0;
}
