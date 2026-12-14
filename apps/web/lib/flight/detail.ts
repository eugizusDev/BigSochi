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

// Hash each lattice point just once per octave. Pre-interpolate scanlines
// horizontally, then reuse the pair of rows for every texel between them.
function octave(sum: Float64Array, size: number, cells: number, seed: number, amplitude: number) {
  const index = new Uint16Array(size), weight = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    const p = i / size * cells;
    index[i] = Math.floor(p);
    weight[i] = fade(p - index[i]!);
  }
  const lattice = new Float64Array(cells + 1);
  function row(target: Float64Array, y: number) {
    for (let x = 0; x < cells; x++) lattice[x] = hash(x, y % cells, seed);
    lattice[cells] = lattice[0]!;
    for (let x = 0; x < size; x++) {
      const i = index[x]!, fx = weight[x]!;
      target[x] = lattice[i]! * (1 - fx) + lattice[i + 1]! * fx;
    }
  }
  let top = new Float64Array(size), bottom = new Float64Array(size), previous = -2;
  for (let y = 0; y < size; y++) {
    const iy = index[y]!, fy = weight[y]!;
    if (iy !== previous) {
      if (iy === previous + 1) [top, bottom] = [bottom, top];
      else row(top, iy);
      row(bottom, iy + 1);
      previous = iy;
    }
    for (let x = 0, k = y * size; x < size; x++, k++) {
      sum[k] = sum[k]! + (top[x]! * (1 - fy) + bottom[x]! * fy) * amplitude;
    }
  }
}

// Splat each seed into its 3x3 neighbourhood, including wrapped neighbours
// outside the texture. Only squared distances contribute to the output.
function worley(data: Uint8Array, size: number, cells: number, seed: number) {
  const edge = (i: number) => Math.min(size, Math.max(0, Math.ceil(i * size / cells)));
  for (let cy = -1; cy <= cells; cy++) for (let cx = -1; cx <= cells; cx++) {
    const wx = (cx + cells) % cells, wy = (cy + cells) % cells;
    const radius = 0.75 + hash(wx, wy, seed + 2) * 0.45;
    const px = cx + hash(wx, wy, seed), py = cy + hash(wx, wy, seed + 1);
    const start = edge(cx - 1), end = edge(cx + 2), bottom = edge(cy + 2);
    for (let y = edge(cy - 1); y < bottom; y++) {
      const dy = py - y / size * cells;
      if (Math.abs(dy) >= radius) continue;
      for (let x = start, k = (y * size + start) * 4 + 2; x < end; x++, k += 4) {
        const dx = px - x / size * cells;
        const value = (1 - (dx * dx + dy * dy) / (radius * radius)) * 255;
        if (value > data[k]!) data[k] = value;
      }
    }
  }
}

const contrast = (t: number) => Math.min(1, Math.max(0, (t - 0.5) * 2.1 + 0.5));

export function detailTexture(size: number): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const sum = new Float64Array(size * size);
  function fbm(channel: number, frequency: number, octaves: number, seed: number) {
    sum.fill(0);
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      octave(sum, size, frequency * 2 ** i, seed + i, 2 ** -i);
      norm += 2 ** -i;
    }
    for (let i = 0; i < sum.length; i++) {
      const t = sum[i]! / norm;
      data[4 * i + channel] = (channel === 1 ? 1 - Math.abs(t * 2 - 1) : contrast(t)) * 255;
    }
  }
  fbm(0, 24, 4, 7);
  fbm(1, 10, 5, 31);
  worley(data, size, 26, 53);
  fbm(3, 5, 5, 91);
  return data;
}
