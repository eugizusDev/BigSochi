import type { StyleSpecification, LayerSpecification, ExpressionSpecification } from 'maplibre-gl';
import {
  ATTRIBUTION,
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

// From the same DEM as the eagle. A local image also means an unavailable
// external DEM server can no longer delay the initial map load / route reveal.
const paths = ['track', 'path', 'footway', 'steps'];
const major = ['motorway', 'trunk', 'primary', 'secondary'];
const majorRoad: ExpressionSpecification = ['in', ['get', 'kind'], ['literal', major]];
const isPath: ExpressionSpecification = ['in', ['get', 'kind'], ['literal', paths]];
const streetWidth = (extra: number): ExpressionSpecification => [
  'interpolate', ['linear'], ['zoom'],
  8, ['case', majorRoad, 1 + extra, 0],
  11, ['case', majorRoad, 2 + extra, 0.32 + extra * 0.25],
  14, ['case', majorRoad, 4.5 + extra, 2.2 + extra],
  18, 14 + extra,
];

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
      coast: { type: 'geojson', data: '/map/sea.geojson', attribution: 'NASA SRTM' },
      ridge: {
        type: 'image', url: '/map/ridge.webp',
        coordinates: [[39, 44.1], [40.4, 44.1], [40.4, 43.3], [39, 43.3]],
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#f6f1e4' } },
      { id: 'ridge', type: 'raster', source: 'ridge', paint: {
        'raster-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0.79, 11, 0.57, 14, 0.13, 16, 0],
      } },
      {
        id: 'landuse',
        type: 'fill',
        source: 'bigsochi',
        'source-layer': 'landuse',
        paint: { 'fill-color': '#78b884', 'fill-opacity': 0.36 },
      },
      { id: 'sea', type: 'fill', source: 'coast', paint: { 'fill-color': '#8dcede' } },
      { id: 'surf', type: 'line', source: 'coast', paint: {
        'line-color': '#ecfffb', 'line-width': 5, 'line-opacity': 0.6,
      } },
      { id: 'shoreline', type: 'line', source: 'coast', paint: { 'line-color': '#56b2c1' } },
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
        paint: { 'line-color': '#58afc3', 'line-width': ['match', ['get', 'kind'], 'river', 2, 0.6] },
      },
      {
        id: 'road-casing',
        filter: ['!', isPath],
        type: 'line',
        source: 'bigsochi',
        'source-layer': 'transportation',
        paint: {
          'line-color': ['case', majorRoad, '#d6ac72', '#c4caba'],
          'line-width': streetWidth(1.35),
        },
      },
      {
        id: 'road',
        filter: ['!', isPath],
        type: 'line',
        source: 'bigsochi',
        'source-layer': 'transportation',
        paint: {
          'line-color': ['case', majorRoad, '#ffe6ad', '#ffffff'],
          'line-width': streetWidth(0),
        },
      },
      {
        id: 'trails', type: 'line', minzoom: 12, source: 'bigsochi',
        'source-layer': 'transportation', filter: isPath,
        paint: { 'line-color': '#845e42', 'line-dasharray': [2, 2], 'line-opacity': 0.58,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.45, 16, 1.4] },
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
    glyphs: `${tilesOrigin(pmtilesUrl)}/fonts/{fontstack}/{range}.pbf`,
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

function terrain(pmtilesUrl: string): StyleSpecification {
  return {
    version: 8,
    name: 'BigSochi Terrain',
    glyphs: `${tilesOrigin(pmtilesUrl)}/fonts/{fontstack}/{range}.pbf`,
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
    return terrain(pmtilesUrl);
  }
  return schematic(pmtilesUrl);
}
