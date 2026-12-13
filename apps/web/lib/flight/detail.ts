// Tileable terrain detail texture, a port of the Yaraltay flight engine's
// detailWorker. Every lattice wraps modulo its frequency, so the texture
// repeats seamlessly. Channels, as the surface shader samples them at 57 m,
// 228 m and 912 m: R fine grain (contrasted fbm), G ridges (ridged fbm),
// B pebbles / crowns (Worley cells), A broad patches (contrasted fbm).

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 0x7fffffff);
  h = Math.imul(h ^ (h >>> 13), 0x4bf19f61);
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

function valueNoise(u: number, v: number, frequency: number, seed: number): number {
  const x = u * frequency, y = v * frequency;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = fade(x - ix), fy = fade(y - iy);
  const at = (dx: number, dy: number) => hash((ix + dx) % frequency, (iy + dy) % frequency, seed);
  const top = at(0, 0) * (1 - fx) + at(1, 0) * fx;
  const bottom = at(0, 1) * (1 - fx) + at(1, 1) * fx;
  return top * (1 - fy) + bottom * fy;
}

function fbm(u: number, v: number, frequency: number, octaves: number, seed: number): number {
  let sum = 0, norm = 0;
  for (let octave = 0, amplitude = 1; octave < octaves; octave++, amplitude /= 2) {
    sum += valueNoise(u, v, frequency * 2 ** octave, seed + octave) * amplitude;
    norm += amplitude;
  }
  return sum / norm;
}

function worley(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells, y = v * cells;
  let nearest = 2;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = Math.floor(x) + dx, cy = Math.floor(y) + dy;
      const wx = (cx + cells) % cells, wy = (cy + cells) % cells;
      const radius = 0.75 + hash(wx, wy, seed + 2) * 0.45;
      const distance = Math.hypot(cx + hash(wx, wy, seed) - x, cy + hash(wx, wy, seed + 1) - y) / radius;
      nearest = Math.min(nearest, distance);
    }
  }
  return Math.max(0, 1 - nearest * nearest);
}

const contrast = (t: number) => Math.min(1, Math.max(0, (t - 0.5) * 2.1 + 0.5));

export function detailTexture(size: number): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, i = (y * size + x) * 4;
      data[i] = contrast(fbm(u, v, 24, 4, 7)) * 255;
      data[i + 1] = (1 - Math.abs(fbm(u, v, 10, 5, 31) * 2 - 1)) * 255;
      data[i + 2] = worley(u, v, 26, 53) * 255;
      data[i + 3] = contrast(fbm(u, v, 5, 5, 91)) * 255;
    }
  }
  return data;
}
