// Style-side description of the height archive. Kept free of MapLibre imports
// so the style builder stays usable in tests and on the server.
import type { RasterDEMSourceSpecification } from 'maplibre-gl';

// Versioned path: the host caches static files for weeks.
export const DEM_URL = '/map/relief-v1/dem.pmtiles';
export const DEM_MIN_ZOOM = 7;
export const DEM_MAX_ZOOM = 12;
// The regional low zooms. scripts/sochi-map-relief.py writes the same window.
export const DEM_BOUNDS: [number, number, number, number] = [
  35.859375, 40.71395583, 43.59375, 46.31658418,
];
// Where the 30 m survey lives; elsewhere heights come from the regional tiles.
export const SURVEY_BOUNDS = { west: 39, south: 43.2, east: 40.9, north: 44.25 } as const;

export const DEM_ATTRIBUTION =
  'Рельеф: <a href="https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM">Copernicus DEM</a> © DLR, Airbus, ESA · Mapzen';

export function demSourceSpec(): RasterDEMSourceSpecification {
  return {
    type: 'raster-dem',
    tiles: ['bsdem://{z}/{x}/{y}'],
    tileSize: 256,
    encoding: 'terrarium',
    minzoom: DEM_MIN_ZOOM,
    maxzoom: DEM_MAX_ZOOM,
    bounds: DEM_BOUNDS,
    attribution: DEM_ATTRIBUTION,
  };
}
