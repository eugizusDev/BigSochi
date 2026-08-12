import type { StyleSpecification, LayerSpecification, ExpressionSpecification } from 'maplibre-gl';
import {
  ATTRIBUTION,
  DEM_TILE_URL,
  SATELLITE_TILE_URL,
  TERRAIN_TILE_URLS,
  type BasemapId,
} from '@bigsochi/domain';

// Styles are built in code, not shipped as static style.json files, so the tile
// origin comes from runtime config. A checked-in style.json would hardcode an
// origin and silently diverge between local, staging and production.
//
// Vector source layers must match services/tiles/schema.yml.
//
// Glyphs are self-hosted at the same origin as the tiles (nginx :8080/fonts/).
// The fontstack name must match the directory name exactly: MapLibre URL-encodes
// the name and fetches /{fontstack}/{range}.pbf. A mismatch returns 404 and text
// silently disappears - no error in the map, only a missing network request.
//
// Graceful degradation: when the glyph endpoint is unavailable MapLibre logs a
// console warning per failed range request but continues rendering geometry. The
// map remains usable without labels; only text is absent.

const demSource = {
  type: 'raster-dem' as const,
  tiles: [DEM_TILE_URL],
  encoding: 'terrarium' as const,
  tileSize: 256,
  maxzoom: 13,
  attribution: ATTRIBUTION.dem,
};

// Hillshade is what turns a flat schematic into terrain you can read. It fails
// soft: offline the DEM tiles simply do not arrive and the layer renders nothing.
//
// It sits BELOW landuse, which is then drawn semi-transparent, so the relief
// shows through the forest green. Hillshade painted on top instead washes the
// whole map out to grey.
const hillshadeLayer = {
  id: 'hillshade',
  type: 'hillshade' as const,
  source: 'dem',
  paint: {
    'hillshade-exaggeration': 0.5,
    'hillshade-shadow-color': '#41525c',
    'hillshade-highlight-color': '#ffffff',
    'hillshade-accent-color': '#6f8a80',
  },
};

// Derive the tiles server origin from the pmtiles URL so that glyphs, sprites,
// and any future static assets all resolve to the same host without hardcoding.
// pmtilesUrl is e.g. "http://localhost:8080/sochi.pmtiles"; we strip the path.
function tilesOrigin(pmtilesUrl: string): string {
  try {
    const u = new URL(pmtilesUrl);
    return `${u.protocol}//${u.host}`;
  } catch {
    // pmtilesUrl may be a bare path in test environments; fall back to empty
    // string so the glyphs URL becomes a relative path that still resolves.
    return '';
  }
}

// Label palette follows the "quiet basemap" rule (docs/design/02): text is
// slate/muted so that routes, markers, and POI colours dominate visually.
// Halo is white at a narrow width - just enough to lift the label off terrain.
const LABEL_COLOR = '#4a5c65';
// Road names sit one step lighter than place names so the settlement hierarchy
// stays dominant.
const ROAD_LABEL_COLOR = '#5a6b75';
const LABEL_HALO = '#ffffff';
const LABEL_HALO_WIDTH = 1.5;

// Place label layer. Sized by administrative importance so the hierarchy reads
// at a glance: city names appear earliest and largest, hamlets latest/smallest.
// Bold only for city/town; regular for smaller places.
function placeLabelLayers(): StyleSpecification['layers'] {
  return [
    {
      id: 'place-label-city',
      type: 'symbol' as const,
      source: 'bigsochi',
      'source-layer': 'place',
      minzoom: 5,
      maxzoom: 14,
      filter: ['==', ['get', 'kind'], 'city'],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Klokantech Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, 12, 10, 18],
        'text-max-width': 8,
      },
      paint: {
        'text-color': LABEL_COLOR,
        'text-halo-color': LABEL_HALO,
        'text-halo-width': LABEL_HALO_WIDTH,
      },
    },
    {
      id: 'place-label-town',
      type: 'symbol' as const,
      source: 'bigsochi',
      'source-layer': 'place',
      minzoom: 7,
      maxzoom: 15,
      filter: ['==', ['get', 'kind'], 'town'],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Klokantech Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 7, 10, 12, 14],
        'text-max-width': 8,
      },
      paint: {
        'text-color': LABEL_COLOR,
        'text-halo-color': LABEL_HALO,
        'text-halo-width': LABEL_HALO_WIDTH,
      },
    },
    {
      // Village and hamlet deliberately share one layer - they render
      // identically. The id names both so layer-visibility debugging is honest.
      id: 'place-label-village-hamlet',
      type: 'symbol' as const,
      source: 'bigsochi',
      'source-layer': 'place',
      minzoom: 9,
      maxzoom: 16,
      filter: ['in', ['get', 'kind'], ['literal', ['village', 'hamlet']]],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Klokantech Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10, 14, 13],
        'text-max-width': 8,
      },
      paint: {
        'text-color': LABEL_COLOR,
        'text-halo-color': LABEL_HALO,
        'text-halo-width': LABEL_HALO_WIDTH,
      },
    },
    {
      id: 'place-label-suburb',
      type: 'symbol' as const,
      source: 'bigsochi',
      'source-layer': 'place',
      minzoom: 11,
      maxzoom: 17,
      filter: ['==', ['get', 'kind'], 'suburb'],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Klokantech Noto Sans Regular'],
        'text-size': 11,
        'text-max-width': 8,
      },
      paint: {
        'text-color': LABEL_COLOR,
        'text-halo-color': LABEL_HALO,
        'text-halo-width': 1,
      },
    },
  ];
}

// Road name labels along the line geometry. Symbol placement 'line' makes
// MapLibre follow the road's curvature and repeat the name at intervals.
// Only shown at higher zooms where individual roads are legible.
// MapLibre's layer types are a deep union TypeScript cannot infer through plain
// object/array literals, so this well-formed layer is asserted rather than
// widened to `any` (same approach as poiLayers.ts).
const roadLabelLayer: LayerSpecification = {
  id: 'road-label',
  type: 'symbol',
  source: 'bigsochi',
  'source-layer': 'transportation',
  minzoom: 13,
  layout: {
    'symbol-placement': 'line',
    'text-field': ['get', 'name'] as unknown as ExpressionSpecification,
    'text-font': ['Klokantech Noto Sans Regular'],
    'text-size': [
      'interpolate',
      ['linear'],
      ['zoom'],
      13,
      10,
      17,
      13,
    ] as unknown as ExpressionSpecification,
    'text-max-angle': 30,
    'symbol-spacing': 350,
  },
  paint: {
    'text-color': ROAD_LABEL_COLOR,
    'text-halo-color': LABEL_HALO,
    'text-halo-width': LABEL_HALO_WIDTH,
  },
};

function schematic(pmtilesUrl: string): StyleSpecification {
  const origin = tilesOrigin(pmtilesUrl);
  // Glyph URL template. MapLibre replaces {fontstack} and {range} at runtime,
  // fetching only the 256-codepoint blocks it actually needs for visible text.
  const glyphsUrl = `${origin}/fonts/{fontstack}/{range}.pbf`;

  return {
    version: 8,
    name: 'BigSochi Schematic',
    glyphs: glyphsUrl,
    sources: {
      bigsochi: {
        type: 'vector',
        url: `pmtiles://${pmtilesUrl}`,
        attribution: ATTRIBUTION.osm,
      },
      dem: demSource,
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#eef2f4' } },
      hillshadeLayer,
      {
        id: 'landuse',
        type: 'fill',
        source: 'bigsochi',
        'source-layer': 'landuse',
        paint: { 'fill-color': '#8fbf86', 'fill-opacity': 0.42 },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'bigsochi',
        'source-layer': 'water',
        paint: { 'fill-color': '#9dc3d4' },
      },
      {
        id: 'waterway',
        type: 'line',
        source: 'bigsochi',
        'source-layer': 'waterway',
        paint: { 'line-color': '#9dc3d4', 'line-width': 1.2 },
      },
      {
        id: 'road-casing',
        type: 'line',
        source: 'bigsochi',
        'source-layer': 'transportation',
        paint: {
          'line-color': '#c9d2d7',
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.2, 14, 6, 18, 20],
        },
      },
      {
        id: 'road',
        type: 'line',
        source: 'bigsochi',
        'source-layer': 'transportation',
        paint: {
          'line-color': '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 14, 4, 18, 16],
        },
      },
      {
        id: 'building',
        type: 'fill',
        source: 'bigsochi',
        'source-layer': 'building',
        minzoom: 13,
        paint: { 'fill-color': '#e0e5e8', 'fill-outline-color': '#ccd3d8' },
      },
      // Labels sit above geometry so they are never obscured by fill or line layers.
      roadLabelLayer,
      ...placeLabelLayers(),
    ],
  };
}

function satellite(pmtilesUrl: string): StyleSpecification {
  return {
    version: 8,
    name: 'BigSochi Satellite',
    sources: {
      imagery: {
        type: 'raster',
        tiles: [SATELLITE_TILE_URL],
        tileSize: 256,
        maxzoom: 19,
        attribution: ATTRIBUTION.esri,
      },
      bigsochi: {
        type: 'vector',
        url: `pmtiles://${pmtilesUrl}`,
        attribution: ATTRIBUTION.osm,
      },
    },
    layers: [
      { id: 'imagery', type: 'raster', source: 'imagery' },
      // Our own road geometry stays on top: imagery alone makes trails and
      // service roads unreadable, and the route has to sit on something legible.
      {
        id: 'road',
        type: 'line',
        source: 'bigsochi',
        'source-layer': 'transportation',
        minzoom: 11,
        paint: {
          'line-color': '#ffffff',
          'line-opacity': 0.5,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.4, 16, 2.5],
        },
      },
    ],
  };
}

function terrain(): StyleSpecification {
  return {
    version: 8,
    name: 'BigSochi Terrain',
    sources: {
      topo: {
        type: 'raster',
        tiles: [...TERRAIN_TILE_URLS],
        tileSize: 256,
        maxzoom: 17,
        attribution: `${ATTRIBUTION.opentopo}, ${ATTRIBUTION.osm}`,
      },
    },
    layers: [{ id: 'topo', type: 'raster', source: 'topo' }],
  };
}

export function buildBasemapStyle(pmtilesUrl: string, id: BasemapId = 'schematic') {
  if (id === 'satellite') {
    return satellite(pmtilesUrl);
  }
  if (id === 'terrain') {
    return terrain();
  }
  return schematic(pmtilesUrl);
}
