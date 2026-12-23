// Which heights a shadow picture of the current view needs, and the picture
// itself. Two grids: a fine one under the view, and a coarse one that reaches
// towards the sun for the ridges outside it.
import type { LngLat } from '@bigsochi/domain';
import { TILE_SIZE, type DemArchive } from './demArchive';
import { DEM_BOUNDS, DEM_MAX_ZOOM, DEM_MIN_ZOOM } from './demSource';
import { shadeMask, shadowTops, type HeightGrid, type ShadowEntry } from './shade';
import type { Sun } from './sun';

export type TileRange = {
  readonly z: number;
  readonly west: number;
  readonly north: number;
  /** Inclusive. */
  readonly east: number;
  readonly south: number;
};
export type ViewBox = {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
};
export type ShadePicture = {
  readonly width: number;
  readonly height: number;
  readonly mask: Uint8ClampedArray;
};

export type GridReader = (range: TileRange) => Promise<HeightGrid>;

const MAX_TILES = 12;
/** One view and the surroundings the sun has asked for; about 3 MB each. */
const KEPT_GRIDS = 4;
const COARSER = 2;
const EQUATOR_M = 40_075_016.7;
/** Nothing near Sochi is higher, so no shadow drops further than this. */
export const HIGHEST_M = 3400;
/** A longer shadow needs a sun under 4 degrees and a ridge nobody can see. */
export const REACH_M = 45_000;

const RAD = Math.PI / 180;
const tileX = (lng: number, z: number) => ((lng + 180) / 360) * 2 ** z;
const tileY = (lat: number, z: number) =>
  ((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2) * 2 ** z;
const latOf = (y: number, z: number) =>
  Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / RAD;

const tilesIn = (r: TileRange) => (r.east - r.west + 1) * (r.south - r.north + 1);

/** The part of the view, within reach of its centre, whose heights are known. */
export function knownGround(view: ViewBox, reach: ViewBox): ViewBox | null {
  const [west, south, east, north] = DEM_BOUNDS;
  const box = {
    west: Math.max(view.west, reach.west, west),
    south: Math.max(view.south, reach.south, south),
    east: Math.min(view.east, reach.east, east),
    north: Math.min(view.north, reach.north, north),
  };
  return box.west < box.east && box.south < box.north ? box : null;
}

function covering(box: ViewBox, z: number): TileRange {
  const last = 2 ** z - 1;
  const clamp = (value: number) => Math.min(last, Math.max(0, Math.floor(value)));
  return {
    z,
    west: clamp(tileX(box.west, z)),
    east: clamp(tileX(box.east, z)),
    north: clamp(tileY(box.north, z)),
    south: clamp(tileY(box.south, z)),
  };
}

/** The finest tiles worth drawing at this zoom that stay within the budget. */
export function viewTiles(box: ViewBox, mapZoom: number): TileRange {
  let range = covering(box, DEM_MIN_ZOOM);
  const finest = Math.min(DEM_MAX_ZOOM, Math.ceil(mapZoom));
  for (let z = DEM_MIN_ZOOM + 1; z <= finest; z++) {
    const next = covering(box, z);
    if (tilesIn(next) > MAX_TILES) break;
    range = next;
  }
  return range;
}

const centreLat = ({ z, north, south }: TileRange) => latOf((north + south + 1) / 2, z);

/** The same ground at a coarser zoom, extended towards the sun. */
export function sunwardTiles(view: TileRange, sun: Sun): TileRange {
  const z = Math.max(DEM_MIN_ZOOM, view.z - COARSER);
  const scale = 2 ** (view.z - z);
  const tileM = (EQUATOR_M * Math.cos(centreLat(view) * RAD)) / 2 ** z;
  const reach = Math.min(REACH_M, HIGHEST_M / Math.tan(Math.max(0.01, sun.elevation))) / tileM;
  const x = Math.sin(sun.azimuth) * reach;
  const y = -Math.cos(sun.azimuth) * reach;
  const last = 2 ** z - 1;
  return {
    z,
    west: Math.max(0, Math.floor(view.west / scale + Math.min(0, x))),
    east: Math.min(last, Math.floor((view.east + 1) / scale + Math.max(0, x))),
    north: Math.max(0, Math.floor(view.north / scale + Math.min(0, y))),
    south: Math.min(last, Math.floor((view.south + 1) / scale + Math.max(0, y))),
  };
}

/** Corners as MapLibre wants them: clockwise from the north-west. */
export function cornersOf(range: TileRange): [LngLat, LngLat, LngLat, LngLat] {
  const lng = (x: number) => (x / 2 ** range.z) * 360 - 180;
  const west = lng(range.west);
  const east = lng(range.east + 1);
  const north = latOf(range.north, range.z);
  const south = latOf(range.south + 1, range.z);
  return [
    { lng: west, lat: north },
    { lng: east, lat: north },
    { lng: east, lat: south },
    { lng: west, lat: south },
  ];
}

async function assembleGrid(dem: DemArchive, range: TileRange): Promise<HeightGrid> {
  const columns = range.east - range.west + 1;
  const rows = range.south - range.north + 1;
  const width = columns * TILE_SIZE;
  const heights = new Float32Array(width * rows * TILE_SIZE);
  await Promise.all(
    Array.from({ length: columns * rows }, async (_, i) => {
      const column = i % columns;
      const row = Math.floor(i / columns);
      const tile = await dem.heights(range.z, range.west + column, range.north + row);
      for (let y = 0; y < TILE_SIZE; y++) {
        const line = tile.subarray(y * TILE_SIZE, (y + 1) * TILE_SIZE);
        heights.set(line, (row * TILE_SIZE + y) * width + column * TILE_SIZE);
      }
    }),
  );
  const cellM = (EQUATOR_M * Math.cos(centreLat(range) * RAD)) / (2 ** range.z * TILE_SIZE);
  return { width, height: rows * TILE_SIZE, cellM, heights };
}

/** A grid reader that keeps the last few grids: the slider asks for the same ones. */
export function createGridReader(dem: DemArchive): GridReader {
  const kept = new Map<string, Promise<HeightGrid>>();
  return (range) => {
    const key = [range.z, range.west, range.north, range.east, range.south].join();
    const hit = kept.get(key);
    kept.delete(key);
    const grid =
      hit ??
      assembleGrid(dem, range).catch((error: unknown) => {
        kept.delete(key);
        throw error;
      });
    kept.set(key, grid);
    const oldest = kept.size > KEPT_GRIDS ? kept.keys().next().value : undefined;
    if (oldest !== undefined) kept.delete(oldest);
    return grid;
  };
}

/** Shadow heights of the coarse grid, read at the coordinates of the fine one. */
function entryFrom(
  coarse: HeightGrid,
  tops: Float32Array,
  from: TileRange,
  to: TileRange,
): ShadowEntry {
  const scale = 2 ** (to.z - from.z);
  const left = (to.west / scale - from.west) * TILE_SIZE;
  const top = (to.north / scale - from.north) * TILE_SIZE;
  const { width, height, heights } = coarse;
  const at = (x: number, y: number) => {
    const i = y * width + x;
    return Math.max(tops[i] ?? 0, heights[i] ?? 0);
  };
  const within = (value: number, size: number) => Math.min(size - 1.001, Math.max(0, value));
  return (x, y) => {
    const cx = within((x + 0.5) / scale - 0.5 + left, width);
    const cy = within((y + 0.5) / scale - 0.5 + top, height);
    const i = Math.floor(cx);
    const j = Math.floor(cy);
    const u = cx - i;
    const v = cy - j;
    return (
      (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) +
      (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
    );
  };
}

/** Null when the answer is no longer wanted by the time the heights arrive. */
export async function shadePicture(
  read: GridReader,
  view: TileRange,
  sun: Sun,
  stillWanted: () => boolean,
): Promise<ShadePicture | null> {
  const around = sunwardTiles(view, sun);
  const [fine, coarse] = await Promise.all([read(view), read(around)]);
  if (!stillWanted()) return null;
  const entry = entryFrom(coarse, shadowTops(coarse, sun), around, view);
  const mask = shadeMask(fine, shadowTops(fine, sun, entry), sun);
  return { width: fine.width, height: fine.height, mask };
}
