// Geometry shared by the flight relief build (scripts/sochi-relief.py) and the
// browser: the fine Copernicus grid, its 256-sample tiles and the coarse grid.
// Scene units are kilometres, +X east, +Z south, origin at the region centre.

export const REGION = { west: 39.0, east: 40.4, south: 43.3, north: 44.1 } as const;

// 1.5" lon x 1" lat: ~33.5 m x 30.9 m at 43.7 N.
export const FINE = {
  lonRate: 2400, latRate: 3600, tile: 256, cols: 3361, rows: 2881, tilesX: 14, tilesY: 12,
} as const;

// terrain.i16: 3" in both axes; every coarse sample coincides with a fine one.
export const COARSE = { cols: 1681, rows: 961 } as const;

export function sceneSize(): { widthKm: number; depthKm: number } {
  const { west, east, south, north } = REGION;
  return {
    widthKm: (east - west) * 111.32 * Math.cos(((north + south) * Math.PI) / 360),
    depthKm: (north - south) * 111.132,
  };
}

const { widthKm, depthKm } = sceneSize();

/** Fractional fine-grid sample coordinates of a scene point (may fall outside the grid). */
export function fineCoord(xKm: number, zKm: number): { fx: number; fy: number } {
  return { fx: (xKm / widthKm + 0.5) * (FINE.cols - 1), fy: (zKm / depthKm + 0.5) * (FINE.rows - 1) };
}

/** Fractional coarse-grid sample coordinates of a scene point (may fall outside the grid). */
export function coarseCoord(xKm: number, zKm: number): { cx: number; cy: number } {
  return { cx: (xKm / widthKm + 0.5) * (COARSE.cols - 1), cy: (zKm / depthKm + 0.5) * (COARSE.rows - 1) };
}
