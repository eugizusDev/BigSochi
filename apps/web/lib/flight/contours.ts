// Contours live on the original PixelIsPoint DEM, not on the resized photo.
// The NW sample owns each cell. The last row/column use their neighbours'
// first samples, so a contour crosses a tile edge exactly once.
export type HeightTile = { heights: Float32Array };
export type Neighbours = { east?: HeightTile; south?: HeightTile; corner?: HeightTile };
type Segment = (level: number, x: number, y: number, endX: number, endY: number) => void;

export function traceContours(grid: HeightTile, side: number, neighbours: Neighbours, emit: Segment) {
  const { east, south, corner } = neighbours;
  const columns = east ? side : side - 1, rows = south ? side : side - 1;
  function sample(x: number, y: number) {
    if (y === side) return x === side ? corner?.heights[0] ?? NaN : south!.heights[x]!;
    if (x === side) return east!.heights[y * side]!;
    return grid.heights[y * side + x]!;
  }
  for (let y = 0; y < rows; y++) {
    let a = sample(0, y), d = sample(0, y + 1);
    for (let x = 0; x < columns; x++) {
      const b = sample(x + 1, y), c = sample(x + 1, y + 1);
      const first = Math.floor(Math.min(a, b, c, d) / 100) * 100 + 100;
      const high = Math.max(a, b, c, d);
      for (let h = first; h <= high; h += 100) {
        const top = (a < h) !== (b < h), right = (b < h) !== (c < h);
        const bottom = (d < h) !== (c < h), left = (a < h) !== (d < h);
        const tx = x + (h - a) / (b - a), bx = x + (h - d) / (c - d);
        const ly = y + (h - a) / (d - a), ry = y + (h - b) / (c - b);
        if (top && bottom && left && right) {
          // Resolve a saddle by the sign of the bilinear interpolant there.
          const across = (a - h) * (c - h) >= (b - h) * (d - h);
          emit(h, tx, y, across ? x + 1 : x, across ? ry : ly);
          emit(h, bx, y + 1, across ? x : x + 1, across ? ly : ry);
        } else if (top) {
          if (bottom) emit(h, tx, y, bx, y + 1);
          else emit(h, tx, y, left ? x : x + 1, left ? ly : ry);
        } else if (bottom) emit(h, bx, y + 1, left ? x : x + 1, left ? ly : ry);
        else if (left) emit(h, x, ly, x + 1, ry);
      }
      a = b;
      d = c;
    }
  }
}
