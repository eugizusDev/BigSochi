// Toroidal residency of fine relief tiles: a ring x ring window of tiles around
// the eagle lives in one texture, tile (tx, ty) always in slot (tx mod ring,
// ty mod ring), so a window that slides by one tile replaces one row or column.

export type TileId = { tx: number; ty: number };

const wrap = (value: number, size: number) => ((value % size) + size) % size;

export function ringSlot(tx: number, ty: number, ring: number): number {
  return wrap(ty, ring) * ring + wrap(tx, ring);
}

/** Existing tiles of the window centred on `center`, nearest first. */
export function wantedTiles(center: TileId, ring: number, available: ReadonlySet<string>): TileId[] {
  const half = ring / 2;
  const tiles: TileId[] = [];
  for (let ty = center.ty - half; ty < center.ty + half; ty++) {
    for (let tx = center.tx - half; tx < center.tx + half; tx++) {
      if (available.has(`${tx},${ty}`)) tiles.push({ tx, ty });
    }
  }
  const distance = (t: TileId) => (t.tx - center.tx) ** 2 + (t.ty - center.ty) ** 2;
  return tiles.sort((a, b) => distance(a) - distance(b) || a.ty - b.ty || a.tx - b.tx);
}
