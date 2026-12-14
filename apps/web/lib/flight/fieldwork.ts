import { insideFlight, unproject } from './range.js';

type Point = { x: number; z: number };
export const surveySide = 864;
const half = surveySide / 2;
const bytes = surveySide * surveySide / 8;

// One bit per 1 km cell, independent of tile residency and device scale.
// The projected 400 km disc is slightly wider than 800 km in the north.
export function surveyed(encoded = '') {
  const mask = new Uint8Array(bytes);
  let count = 0;
  if (encoded.length === bytes * 4 / 3 && /^[A-Za-z0-9+/]+$/.test(encoded)) {
    const raw = atob(encoded);
    for (let i = 0; i < bytes; i++) {
      mask[i] = raw.charCodeAt(i);
      for (let n = mask[i]!; n; n &= n - 1) count++;
    }
  }
  function encode() {
    let raw = '';
    for (let i = 0; i < bytes; i += 8192) raw += String.fromCharCode(...mask.subarray(i, i + 8192));
    return btoa(raw);
  }
  function reveal(p: Point, radius: number) {
    for (let z = Math.floor(p.z - radius); z <= p.z + radius; z++) {
      for (let x = Math.floor(p.x - radius); x <= p.x + radius; x++) {
        if ((x + .5 - p.x) ** 2 + (z + .5 - p.z) ** 2 > radius ** 2) continue;
        const i = (z + half) * surveySide + x + half, bit = 1 << (i & 7);
        if (mask[i >> 3]! & bit || !insideFlight(unproject({ x: x + .5, z: z + .5 }))) continue;
        mask[i >> 3] = mask[i >> 3]! | bit;
        count++;
      }
    }
  }
  function paint(alpha: Uint8ClampedArray) {
    for (let i = 0; i < mask.length; i++) {
      const byte = mask[i]!;
      for (let bit = 0; bit < 8; bit++) alpha[(8 * i + bit) * 4 + 3] = byte & (1 << bit) ? 0 : 166;
    }
  }
  return { reveal, encode, paint, get count() { return count; } };
}

// Keep nearby discovery and eagle sight independent of the total catalogue size.
export function spatialIndex<T extends Point>(places: T[]) {
  const boxes = new Map<number, T[]>();
  const key = (x: number, z: number) => x + z * 1024;
  for (const p of places) {
    const cell = key(Math.floor(p.x / 5), Math.floor(p.z / 5));
    const bucket = boxes.get(cell) ?? [];
    bucket.push(p);
    boxes.set(cell, bucket);
  }
  return (p: Point, distance: number) => {
    const nearby: T[] = [];
    for (let z = Math.floor((p.z - distance) / 5); z <= (p.z + distance) / 5; z++) {
      for (let x = Math.floor((p.x - distance) / 5); x <= (p.x + distance) / 5; x++) {
        for (const q of boxes.get(key(x, z)) ?? []) {
          if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 <= distance ** 2) nearby.push(q);
        }
      }
    }
    return nearby;
  };
}
