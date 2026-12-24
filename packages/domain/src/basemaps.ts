// Basemap registry. Lives in domain (plain strings, no deps) because BOTH the
// map styles and the CSP middleware must agree on these origins - a mismatch
// silently blocks tiles with no JS error, only a CSP violation in the network tab.

export type BasemapId = 'schematic' | 'hud' | 'satellite' | 'terrain';

export type BasemapMeta = {
  readonly id: BasemapId;
  readonly label: string;
  readonly hint: string;
  // Only the self-hosted vector archive can be taken offline; raster basemaps
  // are third-party and far too large to bundle.
  readonly offlineCapable: boolean;
};

export const BASEMAPS: readonly BasemapMeta[] = [
  {
    id: 'schematic',
    label: 'Схема',
    hint: 'Сочи и окрестности в радиусе 200 км. Работает офлайн после скачивания.',
    offlineCapable: true,
  },
  {
    id: 'hud',
    label: 'HUD',
    hint: 'Тёмный тактический рельеф: обесцвеченные хребты, лесные коридоры и контрастные треки. Работает офлайн.',
    offlineCapable: true,
  },
  {
    id: 'satellite',
    label: 'Спутник',
    hint: 'Снимки Esri World Imagery. Только онлайн.',
    offlineCapable: false,
  },
  {
    id: 'terrain',
    label: 'Рельеф',
    hint: 'OpenTopoMap: горизонтали и тропы. Только онлайн.',
    offlineCapable: false,
  },
];

export const isDarkBasemap = (id: BasemapId): boolean => id === 'hud' || id === 'satellite';

export const isBasemapOfflineCapable = (id: BasemapId): boolean =>
  BASEMAPS.find((b) => b.id === id)?.offlineCapable ?? false;

// Terrarium DEM (Mapzen / AWS Open Data) drives hillshade and 3D terrain.
export const DEM_TILE_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export const SATELLITE_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

export const TERRAIN_TILE_URLS = [
  'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
  'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
  'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
];

// Every third-party host the map may reach. Consumed by the CSP builder.
export const BASEMAP_ORIGINS: readonly string[] = [
  'https://s3.amazonaws.com',
  'https://server.arcgisonline.com',
  'https://a.tile.opentopomap.org',
  'https://b.tile.opentopomap.org',
  'https://c.tile.opentopomap.org',
];

export const ATTRIBUTION = {
  osm: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
  esri: 'Esri, Maxar, Earthstar Geographics',
  opentopo: '(c) OpenTopoMap (CC-BY-SA)',
  dem: 'Elevation: Mapzen / AWS Open Data',
} as const;
