import { fetchSochiHeightmap, sampleHeightmap, type Heightmap } from './heightmap';
import { geoToUv } from './projection';

// One heightmap, shared by every 3D surface on the landing page.
//
// Currently one consumer (TerrainScrollScene's terrain mesh), but kept as a
// shared fetch rather than a component-local one: this DEM is also the source
// for any elevation transect or profile a future section might add, and a
// second consumer fetching independently would mean 9 more tile requests and
// a second megabyte of GPU-bound float data for identical numbers.
//
// A module-level promise (not a React cache) because a consumer can live in
// its own canvas and its own component subtree, each in a separate React
// render tree; the only thing they are guaranteed to share is the module
// registry.

let pending: Promise<Heightmap> | null = null;

export type SharedHeightmapOptions = {
  readonly zoom: number;
  readonly width: number;
  readonly height: number;
};

/**
 * Fetch-once, share-forever heightmap.
 *
 * The FIRST caller's options win. That is deliberate: the hero mounts first and
 * picks the resolution appropriate to the device, and a feature scene asking
 * later for a different size would otherwise trigger a second download to gain
 * detail nobody can see in a 240px box.
 *
 * A failed fetch clears the cache so a later caller can retry rather than
 * inheriting a permanently rejected promise.
 */
export function getSharedHeightmap(opts: SharedHeightmapOptions): Promise<Heightmap> {
  if (!pending) {
    pending = fetchSochiHeightmap({
      zoom: opts.zoom,
      width: opts.width,
      height: opts.height,
    }).catch((err: unknown) => {
      pending = null;
      throw err;
    });
  }
  return pending;
}

export type TransectPoint = {
  /** 0..1 along the transect. */
  readonly t: number;
  readonly elevationM: number;
};

/**
 * Sample real elevations along a straight line between two geographic points.
 *
 * This is what makes the feature-row profile honest: it is the actual terrain
 * under that line, read from the same DEM the hero renders, not a drawn
 * squiggle. The existing static visual deliberately carried no elevation figure
 * because there was no real route behind it - with a real transect there is
 * something real to show.
 */
export function sampleTransect(
  hm: Heightmap,
  from: { lng: number; lat: number },
  to: { lng: number; lat: number },
  samples: number,
): TransectPoint[] {
  const out: TransectPoint[] = [];
  for (let i = 0; i < samples; i += 1) {
    const t = samples === 1 ? 0 : i / (samples - 1);
    const lng = from.lng + (to.lng - from.lng) * t;
    const lat = from.lat + (to.lat - from.lat) * t;
    const { u, v } = geoToUv(lng, lat);
    out.push({ t, elevationM: sampleHeightmap(hm, u, v) });
  }
  return out;
}

// A real, named transect across the region: the Black Sea shore at Adler up to
// the Krasnaya Polyana basin. It crosses the full elevation range the product
// talks about, which is exactly the claim the feature row is making.
export const ADLER_TO_POLYANA = {
  from: { lng: 39.9256, lat: 43.4258, label: 'Адлер, берег' },
  to: { lng: 40.2065, lat: 43.6797, label: 'Красная Поляна' },
} as const;
