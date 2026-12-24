// Imperative half of the relief tools: sources, layers and camera. React state
// lives in useRelief; everything here is safe to call again after setStyle has
// wiped the custom layers.
import type maplibregl from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import { isDarkBasemap, type BasemapId, type LngLat } from '@bigsochi/domain';
import { CAMERA } from '../motionTokens';
import { demArchive } from './demProtocol';
import { DEM_BOUNDS, DEM_MIN_ZOOM, demSourceSpec } from './demSource';
import { loadContours } from './loadContours';
import type { SectionEnds } from './section';

const TERRAIN_SOURCE = 'relief-terrain';
const CONTOUR_SOURCE = 'relief-contours';
const SECTION_SOURCE = 'relief-section';
const CONTOUR_LAYERS = ['contour-minor', 'contour-major', 'contour-label'] as const;
// Enough to read the ridges at a glance without turning hills into needles.
export const EXAGGERATION = 1.25;
const TILT = { pitch: 60, maxPitch: 72, flatMaxPitch: 60, minZoom: 11.4 } as const;

const SKY = {
  light: {
    'sky-color': '#a9cfe0',
    'horizon-color': '#eef3ee',
    'fog-color': '#eef3ee',
    'sky-horizon-blend': 0.6,
    'horizon-fog-blend': 0.6,
    'fog-ground-blend': 0.75,
  },
  dark: {
    'sky-color': '#0b1216',
    'horizon-color': '#17242c',
    'fog-color': '#0b1216',
    'sky-horizon-blend': 0.6,
    'horizon-fog-blend': 0.6,
    'fog-ground-blend': 0.75,
  },
} as const;

type InkTheme = { readonly line: string; readonly label: string; readonly halo: string };
const CONTOUR_INK: Record<'paper' | 'hud' | 'photo', InkTheme> = {
  paper: { line: '#9a6a35', label: '#7a4f22', halo: '#ffffff' },
  hud: { line: '#7fb7d6', label: '#a9d5ea', halo: '#0b0f12' },
  photo: { line: '#fff3c9', label: '#fff8e2', halo: '#1c2a22' },
};

const moveDuration = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? CAMERA.reduced.duration
    : CAMERA.easeFocus.duration;

export function raiseTerrain(map: maplibregl.Map, basemap: BasemapId, animate: boolean): void {
  if (!map.getSource(TERRAIN_SOURCE)) map.addSource(TERRAIN_SOURCE, demSourceSpec());
  map.setMaxPitch(TILT.maxPitch);
  map.setTerrain({ source: TERRAIN_SOURCE, exaggeration: EXAGGERATION });
  map.setSky(isDarkBasemap(basemap) ? SKY.dark : SKY.light);
  if (map.getPitch() >= TILT.pitch / 2) return;
  const camera = { pitch: TILT.pitch, zoom: Math.max(map.getZoom(), TILT.minZoom) };
  if (animate) map.easeTo({ ...camera, duration: moveDuration() });
  else map.jumpTo({ pitch: camera.pitch });
}

export function flattenTerrain(map: maplibregl.Map, stillFlat: () => boolean): void {
  const level = () => map.easeTo({ pitch: 0, bearing: 0, duration: moveDuration() });
  // Lower the camera first: dropping the mesh under a tilted view makes it jump.
  // Another move (a drag, a new fit) may cut the descent short, so only a level
  // camera ends it.
  const settle = () => {
    if (!stillFlat()) return void map.off('moveend', settle);
    if (map.isMoving()) return;
    if (map.getPitch() > 0.5) return void level();
    map.off('moveend', settle);
    map.setTerrain(null);
    map.setMaxPitch(TILT.flatMaxPitch);
    if (map.getSource(TERRAIN_SOURCE)) map.removeSource(TERRAIN_SOURCE);
  };
  map.on('moveend', settle);
  level();
}

function inkFor(basemap: BasemapId): InkTheme {
  if (basemap === 'satellite') return CONTOUR_INK.photo;
  return basemap === 'hud' ? CONTOUR_INK.hud : CONTOUR_INK.paper;
}

/** Resolves once the lines are on the map, or at once if no longer wanted. */
export async function showContours(
  map: maplibregl.Map,
  basemap: BasemapId,
  stillWanted: () => boolean,
): Promise<void> {
  const { registerContourProtocol } = await loadContours();
  if (!stillWanted() || map.getSource(CONTOUR_SOURCE)) return;
  registerContourProtocol(demArchive());
  map.addSource(CONTOUR_SOURCE, {
    type: 'vector',
    tiles: ['bscontour://{z}/{x}/{y}'],
    minzoom: DEM_MIN_ZOOM + 1,
    maxzoom: 15,
    bounds: DEM_BOUNDS,
  });
  const ink = inkFor(basemap);
  // Under roads and labels: contours describe the ground, not the network.
  const below = ['region-roads', 'road'].find((id) => map.getLayer(id));
  const source = { source: CONTOUR_SOURCE, 'source-layer': 'contours' } as const;
  map.addLayer(
    {
      id: 'contour-minor',
      type: 'line',
      ...source,
      filter: ['all', ['>', ['get', 'ele'], 0], ['==', ['get', 'level'], 0]],
      paint: { 'line-color': ink.line, 'line-opacity': 0.34, 'line-width': 0.7 },
    },
    below,
  );
  map.addLayer(
    {
      id: 'contour-major',
      type: 'line',
      ...source,
      filter: ['all', ['>', ['get', 'ele'], 0], ['==', ['get', 'level'], 1]],
      paint: { 'line-color': ink.line, 'line-opacity': 0.74, 'line-width': 1.25 },
    },
    below,
  );
  map.addLayer({
    id: 'contour-label',
    type: 'symbol',
    ...source,
    filter: ['all', ['>', ['get', 'ele'], 0], ['==', ['get', 'level'], 1]],
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 320,
      'text-field': ['concat', ['to-string', ['get', 'ele']], ' м'],
      'text-font': ['Klokantech Noto Sans Regular'],
      'text-size': 11,
      'text-max-angle': 28,
    },
    paint: { 'text-color': ink.label, 'text-halo-color': ink.halo, 'text-halo-width': 1.4 },
  });
}

export function hideContours(map: maplibregl.Map): void {
  for (const id of CONTOUR_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(CONTOUR_SOURCE)) map.removeSource(CONTOUR_SOURCE);
}

export function drawSectionLine(
  map: maplibregl.Map,
  ends: SectionEnds | null,
  basemap: BasemapId,
): void {
  const dark = isDarkBasemap(basemap);
  const data = {
    type: 'FeatureCollection' as const,
    features: ends
      ? [
          {
            type: 'Feature' as const,
            properties: {},
            geometry: {
              type: 'LineString' as const,
              coordinates: [
                [ends.a.lng, ends.a.lat],
                [ends.b.lng, ends.b.lat],
              ],
            },
          },
        ]
      : [],
  };
  const source = map.getSource(SECTION_SOURCE) as GeoJSONSource | undefined;
  if (source) {
    source.setData(data);
    return;
  }
  if (!ends) return;
  map.addSource(SECTION_SOURCE, { type: 'geojson', data });
  map.addLayer({
    id: 'section-casing',
    type: 'line',
    source: SECTION_SOURCE,
    paint: { 'line-color': dark ? '#080d11' : '#ffffff', 'line-width': 5.5, 'line-opacity': 0.8 },
  });
  map.addLayer({
    id: 'section-line',
    type: 'line',
    source: SECTION_SOURCE,
    paint: {
      'line-color': dark ? '#ffd37a' : '#0c2029',
      'line-width': 2.4,
      'line-dasharray': [2.2, 1.5],
    },
  });
}

/** A first cut across the part of the map that no panel covers. */
export function sectionAcrossView(
  map: maplibregl.Map,
  padding: number | maplibregl.PaddingOptions,
): SectionEnds {
  const pad =
    typeof padding === 'number'
      ? { left: padding, right: padding, top: padding, bottom: padding }
      : { left: 0, right: 0, top: 0, bottom: 0, ...padding };
  const { clientWidth, clientHeight } = map.getContainer();
  const width = Math.max(120, clientWidth - pad.left - pad.right);
  const y = pad.top + Math.max(60, clientHeight - pad.top - pad.bottom) / 2;
  const at = (share: number): LngLat => {
    const { lng, lat } = map.unproject([pad.left + width * share, y]);
    return { lng, lat };
  };
  return { a: at(0.18), b: at(0.82) };
}
