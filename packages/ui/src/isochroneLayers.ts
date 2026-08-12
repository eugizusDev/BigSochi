import type maplibregl from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import type { Isochrone } from '@bigsochi/domain';

// Reachability overlay (docs/design/02 s.5, motion scenario B in 03 s.4).
export const ISO_SOURCE = 'iso-src';
export const ISO_FILL_LAYER = 'iso-fill';
export const ISO_LINE_LAYER = 'iso-line';

const FILL_OPACITY = 0.18;
const FADE_MS = 600;
const PULSE_CYCLES = 2;
const PULSE_MS = 900;
const ISO_COLOR = '#0284c7';

// Built per call: MapLibre's setData expects a mutable FeatureCollection, so a
// shared frozen literal cannot be reused here.
const emptyData = (): FeatureCollection => ({ type: 'FeatureCollection', features: [] });

export function ensureIsochroneLayers(map: maplibregl.Map): void {
  if (!map.getSource(ISO_SOURCE)) {
    map.addSource(ISO_SOURCE, { type: 'geojson', data: emptyData() });
  }
  if (!map.getLayer(ISO_FILL_LAYER)) {
    map.addLayer({
      id: ISO_FILL_LAYER,
      type: 'fill',
      source: ISO_SOURCE,
      paint: {
        'fill-color': ISO_COLOR,
        'fill-opacity': 0,
        // Declarative transition: switching the time budget cross-fades the
        // polygons instead of stacking them.
        'fill-opacity-transition': { duration: FADE_MS, delay: 0 },
      },
    });
  }
  if (!map.getLayer(ISO_LINE_LAYER)) {
    map.addLayer({
      id: ISO_LINE_LAYER,
      type: 'line',
      source: ISO_SOURCE,
      paint: {
        'line-color': ISO_COLOR,
        'line-width': 2,
        'line-blur': 6,
        'line-opacity': 0,
        'line-opacity-transition': { duration: FADE_MS, delay: 0 },
      },
    });
  }
}

export function clearIsochrone(map: maplibregl.Map): void {
  if (!map.getLayer(ISO_FILL_LAYER)) {
    return;
  }
  map.setPaintProperty(ISO_FILL_LAYER, 'fill-opacity', 0);
  map.setPaintProperty(ISO_LINE_LAYER, 'line-opacity', 0);
  const source = map.getSource(ISO_SOURCE) as GeoJSONSource | undefined;
  source?.setData(emptyData());
}

// Returns a cancel function for the edge pulse so callers can stop it on
// unmount or when the isochrone changes.
export function showIsochrone(
  map: maplibregl.Map,
  isochrone: Isochrone,
  reducedMotion: boolean,
): () => void {
  ensureIsochroneLayers(map);
  const source = map.getSource(ISO_SOURCE) as GeoJSONSource | undefined;
  source?.setData({
    type: 'Feature',
    properties: {},
    geometry: isochrone.geometry,
  });

  map.setPaintProperty(ISO_FILL_LAYER, 'fill-opacity', FILL_OPACITY);

  if (reducedMotion) {
    // Static outline instead of a pulse (docs/design/03 s.6).
    map.setPaintProperty(ISO_LINE_LAYER, 'line-opacity', 0.7);
    return () => undefined;
  }

  // Two pulses, then rest at the high value: an endless pulse competes with
  // the map for attention.
  const start = performance.now();
  const total = PULSE_MS * PULSE_CYCLES;
  let frame = 0;
  const tick = (now: number) => {
    const t = now - start;
    if (t >= total) {
      map.setPaintProperty(ISO_LINE_LAYER, 'line-opacity', 0.7);
      return;
    }
    const phase = (t % PULSE_MS) / PULSE_MS;
    const opacity = 0.4 + 0.3 * Math.sin(phase * Math.PI);
    map.setPaintProperty(ISO_LINE_LAYER, 'line-opacity', opacity);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}
