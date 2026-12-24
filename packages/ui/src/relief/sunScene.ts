// The shadow layer on the map: one canvas laid over the ground, repainted in
// place, so moving the time slider never reloads or flashes anything.
import type maplibregl from 'maplibre-gl';
import type { CanvasSource } from 'maplibre-gl';
import { isDarkBasemap, type BasemapId } from '@bigsochi/domain';
import { DEM_BOUNDS } from './demSource';
import { knownGround, type ShadePicture, type ViewBox } from './shadeGrid';
import type { Sun } from './sun';

const SOURCE = 'relief-shade';
const LAYER = 'relief-shade';
/** Everything that lies on the ground itself; roads, trails and names go on top. */
const GROUND: ReadonlySet<string> = new Set([
  'background',
  'ridge',
  'hillshade',
  'landuse',
  'sea',
  'surf',
  'shoreline',
  'region-lakes',
  'region-rivers',
  'water',
  'waterway',
  'imagery',
  'topo',
]);
const INK = { light: [16, 34, 58], dark: [0, 0, 0] } as const;
const OPACITY = { light: 0.46, dark: 0.62 } as const;
const HILLSHADE = {
  direction: 'hillshade-illumination-direction',
  anchor: 'hillshade-illumination-anchor',
} as const;
const STUDIO_LIGHT_DEG = 315;

export type Corners = [[number, number], [number, number], [number, number], [number, number]];

export const NIGHT: ShadePicture = { width: 1, height: 1, mask: Uint8ClampedArray.of(255) };
export const NIGHT_CORNERS: Corners = [
  [DEM_BOUNDS[0], DEM_BOUNDS[3]],
  [DEM_BOUNDS[2], DEM_BOUNDS[3]],
  [DEM_BOUNDS[2], DEM_BOUNDS[1]],
  [DEM_BOUNDS[0], DEM_BOUNDS[1]],
];

function paint(canvas: HTMLCanvasElement, { width, height, mask }: ShadePicture, dark: boolean) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D unavailable');
  const image = context.createImageData(width, height);
  const [r, g, b] = dark ? INK.dark : INK.light;
  // Whole pixels at once, alpha in the top byte: every device we run on is little-endian.
  const ink = (b << 16) | (g << 8) | r;
  const pixels = new Uint32Array(image.data.buffer);
  for (let i = 0; i < mask.length; i++) pixels[i] = ((mask[i] ?? 0) << 24) | ink;
  context.putImageData(image, 0, 0);
}

function layerAboveGround(map: maplibregl.Map): string | undefined {
  const order = map.getLayersOrder();
  return order[order.findLastIndex((id) => GROUND.has(id)) + 1];
}

export function showShade(
  map: maplibregl.Map,
  basemap: BasemapId,
  picture: ShadePicture,
  corners: Corners,
): void {
  const dark = isDarkBasemap(basemap);
  const existing = map.getSource(SOURCE) as CanvasSource | undefined;
  if (existing) {
    paint(existing.getCanvas(), picture, dark);
    // One frame of "playing" uploads the canvas; the rest of the time it is still.
    existing.play();
    existing.setCoordinates(corners);
    map.once('render', () => existing.pause());
    return;
  }
  const canvas = document.createElement('canvas');
  paint(canvas, picture, dark);
  map.addSource(SOURCE, { type: 'canvas', canvas, coordinates: corners, animate: false });
  map.addLayer(
    {
      id: LAYER,
      type: 'raster',
      source: SOURCE,
      paint: { 'raster-opacity': dark ? OPACITY.dark : OPACITY.light, 'raster-fade-duration': 0 },
    },
    layerAboveGround(map),
  );
}

export function hideShade(map: maplibregl.Map): void {
  if (map.getLayer(LAYER)) map.removeLayer(LAYER);
  if (map.getSource(SOURCE)) map.removeSource(SOURCE);
}

/** Turns the soft hill shading towards the real sun, or back to the map maker's. */
export function aimHillshade(map: maplibregl.Map, sun: Sun | null): void {
  if (!map.getLayer('hillshade')) return;
  const degrees = sun && sun.elevation > 0 ? (sun.azimuth * 180) / Math.PI : null;
  map.setPaintProperty('hillshade', HILLSHADE.anchor, degrees === null ? 'viewport' : 'map');
  map.setPaintProperty('hillshade', HILLSHADE.direction, degrees ?? STUDIO_LIGHT_DEG);
}

/**
 * What the camera sees. A tilted camera sees to the horizon, so the far side is
 * cut where the ground is too small on the screen to show a shadow.
 */
export function visibleBox(map: maplibregl.Map): ViewBox | null {
  const bounds = map.getBounds();
  const { lng, lat } = map.getCenter();
  const { clientWidth, clientHeight } = map.getContainer();
  const degreesPerPixel = 360 / (512 * 2 ** map.getZoom());
  const reach =
    Math.max(clientWidth, clientHeight) * (map.getPitch() > 1 ? 1.6 : 1) * degreesPerPixel;
  const reachLat = reach * Math.cos((lat * Math.PI) / 180);
  return knownGround(
    {
      west: bounds.getWest(),
      south: bounds.getSouth(),
      east: bounds.getEast(),
      north: bounds.getNorth(),
    },
    { west: lng - reach, south: lat - reachLat, east: lng + reach, north: lat + reachLat },
  );
}
