// Adaptive quality tiers for the terrain scroll scene.
//
// The scene is decoration on a content page, so it must never be the reason a
// laptop's fan spins up or a phone drops frames while the reader is trying to
// read. Rather than shipping one budget and hoping, the scene measures the
// device once and picks a tier.
//
// The signals are deliberately coarse and cheap - there is no reliable way to
// ask a browser "how fast is your GPU", and a benchmark frame would itself cost
// more than it saves:
//
//   deviceMemory        - RAM in GB, rounded to a power of two. Absent on Safari
//                         and Firefox, so it can only ever downgrade, never gate.
//   hardwareConcurrency - logical cores. A 2-core machine is a netbook or a
//                         throttled VM; either way it should not be asked to
//                         displace 50k vertices.
//   coarse pointer      - a touch device, which is almost always both weaker and
//                         on battery.
//
// Every tier renders the SAME scene with the same materials. Only the sampling
// density changes, so there is no "low-quality version" to maintain separately.

export type QualityTier = 'low' | 'high';

export type QualityProfile = {
  readonly tier: QualityTier;
  /** Terrain plane subdivisions. Triangles = segX * segZ * 2. */
  readonly segX: number;
  readonly segZ: number;
  /** Heightmap output grid. Also the texture size uploaded to the GPU. */
  readonly hmWidth: number;
  readonly hmHeight: number;
  /** Web Mercator zoom for the DEM fetch. Each step down quarters the tile count. */
  readonly demZoom: number;
  /** Device-pixel-ratio clamp passed to the Canvas. */
  readonly maxDpr: number;
  /** Upper bound on rendered POI markers. */
  readonly maxMarkers: number;
};

// ~27k triangles, 9 DEM tiles, DPR 1.25. Sized so the whole scene costs less
// than the MapLibre canvas the same user will meet on /plan.
//
// Zoom 9 rather than 8 even on the low tier: at zoom 8 a DEM sample covers
// ~440 m, which is coarser than one mesh quad, so the terrain rendered as
// visible facets no matter how fine the mesh was. The fix for blockiness was
// better SOURCE data (9 small PNGs instead of 4), not more triangles - the mesh
// was never the bottleneck.
const LOW: QualityProfile = {
  tier: 'low',
  segX: 144,
  segZ: 106,
  hmWidth: 288,
  hmHeight: 213,
  demZoom: 9,
  maxDpr: 1.25,
  maxMarkers: 70,
};

// ~54.5k triangles, 9 DEM tiles. Still an order of magnitude under what a 2019
// integrated GPU handles comfortably; the ceiling here is taste, not capability.
const HIGH: QualityProfile = {
  tier: 'high',
  segX: 192,
  segZ: 142,
  hmWidth: 384,
  hmHeight: 284,
  demZoom: 9,
  maxDpr: 1.75,
  maxMarkers: 150,
};

export function detectQuality(): QualityProfile {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return LOW;
  }
  const nav = navigator as Navigator & { deviceMemory?: number };

  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4) {
    return LOW;
  }
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4) {
    return LOW;
  }
  if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) {
    return LOW;
  }
  return HIGH;
}

export { LOW as LOW_QUALITY, HIGH as HIGH_QUALITY };
