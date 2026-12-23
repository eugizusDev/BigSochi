// Connects the height archive to MapLibre and to the contour generator.
import maplibregl from 'maplibre-gl';
import { PMTiles } from 'pmtiles';
import { createDemArchive, TILE_SIZE, type DemArchive } from './demArchive';
import { DEM_MAX_ZOOM, DEM_URL } from './demSource';

const PROTOCOL = 'bsdem';

function decodeTerrarium(rgba: Uint8ClampedArray): Float32Array {
  const out = new Float32Array(TILE_SIZE * TILE_SIZE);
  for (let i = 0; i < out.length; i++) {
    const k = i * 4;
    out[i] = (rgba[k] ?? 0) * 256 + (rgba[k + 1] ?? 0) + (rgba[k + 2] ?? 0) / 256 - 32768;
  }
  return out;
}

function canvas2d(): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const canvas =
    typeof OffscreenCanvas === 'undefined'
      ? Object.assign(document.createElement('canvas'), { width: TILE_SIZE, height: TILE_SIZE })
      : new OffscreenCanvas(TILE_SIZE, TILE_SIZE);
  const context = canvas.getContext('2d', { willReadFrequently: true }) as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) throw new Error('Canvas 2D unavailable');
  return context;
}

// Colour management and premultiplication would silently change the heights.
const RAW: ImageBitmapOptions = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };

async function readImage(bytes: ArrayBuffer): Promise<Float32Array> {
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), RAW);
  const context = canvas2d();
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return decodeTerrarium(context.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data);
}

function encodeTerrarium(heights: Float32Array): Promise<ImageBitmap> {
  const image = new ImageData(TILE_SIZE, TILE_SIZE);
  heights.forEach((height, i) => {
    const value = height + 32768;
    const whole = Math.floor(value);
    image.data[i * 4] = whole >> 8;
    image.data[i * 4 + 1] = whole & 255;
    image.data[i * 4 + 2] = Math.floor((value - whole) * 256);
    image.data[i * 4 + 3] = 255;
  });
  return createImageBitmap(image, RAW);
}

let file: PMTiles | undefined;

async function storedTile(z: number, x: number, y: number, signal?: AbortSignal) {
  file ??= new PMTiles(new URL(DEM_URL, window.location.origin).href);
  const current = file;
  try {
    return await current.getZxy(z, x, y, signal);
  } catch (error) {
    // The reader remembers a failed header or directory forever. Open the file
    // afresh, so heights come back together with the network.
    if (!signal?.aborted && file === current) file = undefined;
    throw error;
  }
}

let shared: DemArchive | undefined;

export function demArchive(): DemArchive {
  shared ??= createDemArchive(async (z, x, y) => {
    const tile = z > DEM_MAX_ZOOM ? undefined : await storedTile(z, x, y);
    return tile ? readImage(tile.data) : null;
  });
  return shared;
}

let registered = false;

/** Idempotent. Must run before a style that uses `demTiles` is handed to a map. */
export function registerDemProtocol(): void {
  if (registered) return;
  registered = true;
  maplibregl.addProtocol(PROTOCOL, async ({ url }, abort) => {
    const [z = 0, x = 0, y = 0] = url
      .slice(PROTOCOL.length + 3)
      .split('/')
      .map(Number);
    const tile = await storedTile(z, x, y, abort.signal);
    // Stored tiles go to MapLibre as they are; only the gaps are synthesised.
    return { data: tile ? tile.data : await encodeTerrarium(await demArchive().heights(z, x, y)) };
  });
}
