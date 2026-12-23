// Loaded on demand: nobody pays for the contour generator until they ask for
// contour lines.
import maplibregl from 'maplibre-gl';
import mlcontour from 'maplibre-contour';
import { contourLevels } from './contourLevels';
import type { DemArchive } from './demArchive';
import { TILE_SIZE } from './demArchive';
import { DEM_MAX_ZOOM } from './demSource';

const PROTOCOL = 'bscontour';
let registered = false;

export function registerContourProtocol(dem: DemArchive): void {
  if (registered) return;
  registered = true;
  const manager = new mlcontour.LocalDemManager({
    demUrlPattern: '{z}/{x}/{y}',
    cacheSize: 60,
    encoding: 'terrarium',
    maxzoom: DEM_MAX_ZOOM,
    timeoutMs: 20_000,
    // Heights come decoded from the shared archive; the blob only carries them
    // through the library's image-shaped interface.
    getTile: async (url) => {
      const [z = 0, x = 0, y = 0] = url.split('/').map(Number);
      const heights = await dem.heights(z, x, y);
      return { data: new Blob([Float32Array.from(heights).buffer]) };
    },
    decodeImage: async (blob) => ({
      width: TILE_SIZE,
      height: TILE_SIZE,
      data: new Float32Array(await blob.arrayBuffer()),
    }),
  });
  maplibregl.addProtocol(PROTOCOL, async ({ url }, abort) => {
    const [z = 0, x = 0, y = 0] = url
      .slice(PROTOCOL.length + 3)
      .split('/')
      .map(Number);
    const tile = await manager.fetchContourTile(
      z,
      x,
      y,
      {
        levels: [...contourLevels(z)],
        overzoom: 1,
        contourLayer: 'contours',
        elevationKey: 'ele',
        levelKey: 'level',
      },
      abort,
    );
    return { data: tile.arrayBuffer };
  });
}
