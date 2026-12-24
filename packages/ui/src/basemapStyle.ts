import type { StyleSpecification, LayerSpecification, ExpressionSpecification } from 'maplibre-gl';
import {
  ATTRIBUTION,
  SATELLITE_TILE_URL,
  TERRAIN_TILE_URLS,
  type BasemapId,
} from '@bigsochi/domain';
import { demSourceSpec } from './relief/demSource';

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

// The regional context is independent of the smaller flight DEM / routing graph.
const region = '/map/region-v1';
const regionalSource = { source: 'regional', 'source-layer': 'region' } as const;
const paths = ['track', 'path', 'footway', 'steps'];
const major = ['motorway', 'trunk', 'primary', 'secondary'];
const majorRoad: ExpressionSpecification = ['in', ['get', 'kind'], ['literal', major]];
const isPath: ExpressionSpecification = ['in', ['get', 'kind'], ['literal', paths]];
const streetWidth = (extra: number): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['zoom'],
  8,
  ['case', majorRoad, 1 + extra, 0],
  11,
  ['case', majorRoad, 2 + extra, 0.32 + extra * 0.25],
  14,
  ['case', majorRoad, 4.5 + extra, 2.2 + extra],
  18,
  14 + extra,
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

type LabelPalette = {
  readonly labelColor: string;
  readonly roadLabelColor: string;
  readonly haloColor: string;
  readonly haloWidth: number;
};

const LIGHT_LABELS: LabelPalette = {
  labelColor: '#4a5c65',
  roadLabelColor: '#5a6b75',
  haloColor: '#ffffff',
  haloWidth: 1.5,
};

const HUD_LABELS: LabelPalette = {
  labelColor: '#8fa0ab',
  roadLabelColor: '#6f818d',
  haloColor: '#090d10',
  haloWidth: 1.4,
};

// Place label layer. Sized by administrative importance so the hierarchy reads
// at a glance: city names appear earliest and largest, hamlets latest/smallest.
// Bold only for city/town; regular for smaller places.
function placeLabelLayers(palette: LabelPalette): StyleSpecification['layers'] {
  return [
    {
      id: 'place-label-city',
      type: 'symbol' as const,
      ...regionalSource,
      minzoom: 4,
      maxzoom: 14,
      filter: ['==', ['get', 'kind'], 'city'],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Klokantech Noto Sans Bold'],
        'symbol-sort-key': ['case', ['==', ['get', 'name'], 'Сочи'], 0, 1],
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, 12, 10, 18],
        'text-max-width': 8,
      },
      paint: {
        'text-color': palette.labelColor,
        'text-halo-color': palette.haloColor,
        'text-halo-width': palette.haloWidth,
      },
    },
    {
      id: 'place-label-town',
      type: 'symbol' as const,
      ...regionalSource,
      minzoom: 6,
      maxzoom: 15,
      filter: [
        'all',
        ['==', ['get', 'kind'], 'town'],
        [
          'any',
          ['>=', ['zoom'], 7],
          [
            'in',
            ['get', 'name'],
            ['literal', ['Туапсе', 'Гагра', 'Анапа', 'Геленджик', 'Горячий Ключ']],
          ],
        ],
      ],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Klokantech Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 7, 10, 12, 14],
        'text-max-width': 8,
      },
      paint: {
        'text-color': palette.labelColor,
        'text-halo-color': palette.haloColor,
        'text-halo-width': palette.haloWidth,
      },
    },
    {
      id: 'place-label-village',
      type: 'symbol',
      ...regionalSource,
      minzoom: 9,
      maxzoom: 16,
      filter: ['==', ['get', 'kind'], 'village'],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Klokantech Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10, 14, 13],
      },
      paint: {
        'text-color': palette.labelColor,
        'text-halo-color': palette.haloColor,
        'text-halo-width': palette.haloWidth,
      },
    },
    {
      id: 'place-label-hamlet',
      type: 'symbol' as const,
      source: 'bigsochi',
      'source-layer': 'place',
      minzoom: 9,
      maxzoom: 16,
      filter: ['==', ['get', 'kind'], 'hamlet'],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Klokantech Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10, 14, 13],
        'text-max-width': 8,
      },
      paint: {
        'text-color': palette.labelColor,
        'text-halo-color': palette.haloColor,
        'text-halo-width': palette.haloWidth,
      },
    },
    {
      id: 'place-label-suburb',
      type: 'symbol' as const,
      ...regionalSource,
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
        'text-color': palette.labelColor,
        'text-halo-color': palette.haloColor,
        'text-halo-width': 1,
      },
    },
  ];
}

// Road name labels along the line geometry. Symbol placement 'line' makes
// MapLibre follow the road's curvature and repeat the name at intervals.
// Only shown at higher zooms where individual roads are legible.
function makeRoadLabelLayer(palette: LabelPalette, minzoom = 13): LayerSpecification {
  return {
    id: 'road-label',
    type: 'symbol',
    source: 'bigsochi',
    'source-layer': 'transportation',
    minzoom,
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
      'text-color': palette.roadLabelColor,
      'text-halo-color': palette.haloColor,
      'text-halo-width': palette.haloWidth,
    },
  };
}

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
        attribution: `${ATTRIBUTION.osm} · ${ATTRIBUTION.dem}`,
      },
      regional: {
        type: 'vector',
        url: `pmtiles://${globalThis.location?.origin ?? origin}${region}/context.pmtiles`,
        attribution: ATTRIBUTION.osm,
      },
      coast: { type: 'geojson', data: `${region}/black-sea.geojson`, attribution: 'Natural Earth' },
      seaName: { type: 'geojson', data: { type: 'Point', coordinates: [38.79, 43.03] } },
      ridge: {
        type: 'image',
        url: `${region}/hills.webp`,
        // Terrarium z10: [614, 636) by [363, 385), pixel edges in Web Mercator.
        coordinates: [
          [35.859375, 46.31658418],
          [43.59375, 46.31658418],
          [43.59375, 40.71395583],
          [35.859375, 40.71395583],
        ],
      },
      dem: demSourceSpec(),
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#f4f2e9' } },
      {
        id: 'ridge',
        type: 'raster',
        source: 'ridge',
        paint: {
          'raster-opacity': ['interpolate', ['linear'], ['zoom'], 8, 1, 11, 0.84, 14, 0.25, 16, 0],
        },
      },
      // The painted relief above is a 110 m picture and blurs up close. From
      // here on the 30 m heights draw the ridges; below zoom 11 none are loaded.
      {
        id: 'hillshade',
        type: 'hillshade',
        source: 'dem',
        minzoom: 11,
        paint: {
          'hillshade-shadow-color': '#3d5a55',
          'hillshade-highlight-color': '#fffdf2',
          'hillshade-accent-color': '#5b7a70',
          'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 11, 0.2, 12.5, 0.5, 16, 0.4],
          'hillshade-illumination-direction': 315,
        },
      },
      {
        id: 'landuse',
        type: 'fill',
        source: 'bigsochi',
        'source-layer': 'landuse',
        paint: {
          'fill-color': '#78b884',
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 9, 0, 12, 0.26, 15, 0.39],
        },
      },
      { id: 'sea', type: 'fill', source: 'coast', paint: { 'fill-color': '#90c8d2' } },
      {
        id: 'surf',
        type: 'line',
        source: 'coast',
        paint: {
          'line-color': '#ecfffb',
          'line-width': 5,
          'line-opacity': 0.6,
        },
      },
      { id: 'shoreline', type: 'line', source: 'coast', paint: { 'line-color': '#56b2c1' } },
      {
        id: 'region-lakes',
        type: 'fill',
        ...regionalSource,
        filter: ['==', ['get', 'kind'], 'lake'],
        paint: { 'fill-color': '#90c8d2' },
      },
      {
        id: 'region-rivers',
        type: 'line',
        ...regionalSource,
        filter: ['==', ['get', 'kind'], 'river'],
        paint: {
          'line-color': '#5baabb',
          'line-opacity': 0.72,
          'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.45, 10, 1.15, 14, 2.2],
        },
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
        minzoom: 10,
        paint: {
          'line-color': '#58afc3',
          'line-width': ['match', ['get', 'kind'], 'river', 1.5, 0.55],
        },
      },
      {
        id: 'region-roads',
        type: 'line',
        ...regionalSource,
        filter: ['in', ['get', 'kind'], ['literal', [...major, 'tertiary']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            5,
            0.45,
            9,
            ['case', majorRoad, 1.45, 0.68],
            13,
            ['case', majorRoad, 3, 1.8],
          ],
          'line-color': ['case', majorRoad, '#d6a86a', '#fffaf0'],
          'line-opacity': 0.82,
        },
      },
      {
        id: 'road-casing',
        minzoom: 9,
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
        minzoom: 9,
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
        id: 'trails',
        type: 'line',
        minzoom: 12,
        source: 'bigsochi',
        'source-layer': 'transportation',
        filter: isPath,
        paint: {
          'line-color': '#845e42',
          'line-dasharray': [2, 2],
          'line-opacity': 0.58,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.45, 16, 1.4],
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
      makeRoadLabelLayer(LIGHT_LABELS),
      {
        id: 'sea-label',
        type: 'symbol',
        source: 'seaName',
        minzoom: 5,
        maxzoom: 10,
        layout: {
          'text-field': 'ЧЁРНОЕ МОРЕ',
          'text-font': ['Klokantech Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 5, 10, 9, 15],
          'text-letter-spacing': 0.19,
          'text-max-width': 20,
          'text-rotate': 16,
        },
        paint: { 'text-color': '#225364' },
      },
      ...placeLabelLayers(LIGHT_LABELS),
    ],
  };
}

function hudStreetWidth(extra: number): ExpressionSpecification {
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    8,
    ['case', majorRoad, 0.7 + extra, 0],
    11,
    ['case', majorRoad, 1.45 + extra, 0.3 + extra * 0.2],
    14,
    ['case', majorRoad, 3.2 + extra, 1.25 + extra],
    18,
    9.5 + extra,
  ];
}

// Tactical HUD dark basemap: desaturated charcoal hillshade ridges,
// muted emerald-moss green valleys/parks, hairline road grids, and high
// contrast headroom reserved for routes and telemetry markers.
function hud(pmtilesUrl: string): StyleSpecification {
  const origin = tilesOrigin(pmtilesUrl);
  const glyphsUrl = `${origin}/fonts/{fontstack}/{range}.pbf`;

  return {
    version: 8,
    name: 'BigSochi Tactical HUD',
    glyphs: glyphsUrl,
    sources: {
      bigsochi: {
        type: 'vector',
        url: `pmtiles://${pmtilesUrl}`,
        attribution: `${ATTRIBUTION.osm} · ${ATTRIBUTION.dem}`,
      },
      regional: {
        type: 'vector',
        url: `pmtiles://${globalThis.location?.origin ?? origin}${region}/context.pmtiles`,
        attribution: ATTRIBUTION.osm,
      },
      coast: { type: 'geojson', data: `${region}/black-sea.geojson`, attribution: 'Natural Earth' },
      seaName: { type: 'geojson', data: { type: 'Point', coordinates: [38.79, 43.03] } },
      dem: demSourceSpec(),
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#0b0f12' } },
      {
        id: 'hillshade',
        type: 'hillshade',
        source: 'dem',
        paint: {
          'hillshade-shadow-color': '#040709',
          'hillshade-highlight-color': '#627380',
          'hillshade-accent-color': '#0e171d',
          'hillshade-exaggeration': 0.8,
          'hillshade-illumination-direction': 315,
        },
      },
      {
        id: 'landuse',
        type: 'fill',
        source: 'bigsochi',
        'source-layer': 'landuse',
        paint: {
          'fill-color': '#2b663b',
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0.14, 12, 0.28, 15, 0.36],
        },
      },
      { id: 'sea', type: 'fill', source: 'coast', paint: { 'fill-color': '#070c10' } },
      {
        id: 'surf',
        type: 'line',
        source: 'coast',
        paint: { 'line-color': '#132631', 'line-width': 5, 'line-opacity': 0.65 },
      },
      { id: 'shoreline', type: 'line', source: 'coast', paint: { 'line-color': '#2c424f' } },
      {
        id: 'region-lakes',
        type: 'fill',
        ...regionalSource,
        filter: ['==', ['get', 'kind'], 'lake'],
        paint: { 'fill-color': '#09151d' },
      },
      {
        id: 'region-rivers',
        type: 'line',
        ...regionalSource,
        filter: ['==', ['get', 'kind'], 'river'],
        paint: {
          'line-color': '#1d495b',
          'line-opacity': 0.72,
          'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.45, 10, 1.0, 14, 1.8],
        },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'bigsochi',
        'source-layer': 'water',
        paint: { 'fill-color': '#09151d' },
      },
      {
        id: 'waterway',
        type: 'line',
        source: 'bigsochi',
        'source-layer': 'waterway',
        minzoom: 10,
        paint: {
          'line-color': '#214f61',
          'line-width': ['match', ['get', 'kind'], 'river', 1.3, 0.5],
        },
      },
      {
        id: 'region-roads',
        type: 'line',
        ...regionalSource,
        filter: ['in', ['get', 'kind'], ['literal', [...major, 'tertiary']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            5,
            0.4,
            9,
            ['case', majorRoad, 1.15, 0.55],
            13,
            ['case', majorRoad, 2.3, 1.2],
          ],
          'line-color': ['case', majorRoad, '#7e909c', '#45545f'],
          'line-opacity': 0.72,
        },
      },
      {
        id: 'road-casing',
        minzoom: 9,
        filter: ['!', isPath],
        type: 'line',
        source: 'bigsochi',
        'source-layer': 'transportation',
        paint: {
          'line-color': '#070b0e',
          'line-opacity': 0.78,
          'line-width': hudStreetWidth(0.95),
        },
      },
      {
        id: 'road',
        minzoom: 9,
        filter: ['!', isPath],
        type: 'line',
        source: 'bigsochi',
        'source-layer': 'transportation',
        paint: {
          'line-color': ['case', majorRoad, '#a0b2bf', 'rgba(220, 232, 240, 0.25)'],
          'line-width': hudStreetWidth(0),
        },
      },
      {
        id: 'trails',
        type: 'line',
        minzoom: 11,
        source: 'bigsochi',
        'source-layer': 'transportation',
        filter: isPath,
        paint: {
          'line-color': '#86aa49',
          'line-dasharray': [2, 2],
          'line-opacity': 0.62,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.45, 16, 1.4],
        },
      },
      {
        id: 'building',
        type: 'fill',
        source: 'bigsochi',
        'source-layer': 'building',
        minzoom: 13,
        paint: { 'fill-color': '#131b21', 'fill-outline-color': '#233039' },
      },
      makeRoadLabelLayer(HUD_LABELS, 14),
      {
        id: 'sea-label',
        type: 'symbol',
        source: 'seaName',
        minzoom: 5,
        maxzoom: 10,
        layout: {
          'text-field': 'ЧЁРНОЕ МОРЕ',
          'text-font': ['Klokantech Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 5, 10, 9, 14],
          'text-letter-spacing': 0.22,
          'text-max-width': 20,
          'text-rotate': 16,
        },
        paint: { 'text-color': '#2b4452' },
      },
      ...placeLabelLayers(HUD_LABELS),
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
  if (id === 'hud') {
    return hud(pmtilesUrl);
  }
  if (id === 'satellite') {
    return satellite(pmtilesUrl);
  }
  if (id === 'terrain') {
    return terrain(pmtilesUrl);
  }
  return schematic(pmtilesUrl);
}
