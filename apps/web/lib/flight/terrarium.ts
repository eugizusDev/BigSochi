// Terrarium RGB elevation (as written by scripts/sochi-relief.py and served by
// the AWS terrain tiles): metres = R * 256 + G + B / 256 - 32768.

export function decodeTerrarium(rgba: Uint8ClampedArray | Uint8Array, pixels: number): Float32Array {
  const metres = new Float32Array(pixels);
  for (let i = 0; i < pixels; i++) {
    const j = i * 4;
    metres[i] = (rgba[j] ?? 0) * 256 + (rgba[j + 1] ?? 0) + (rgba[j + 2] ?? 0) / 256 - 32768;
  }
  return metres;
}
