/** Minor and labelled contour steps in metres for a tile zoom. */
export function contourLevels(zoom: number): readonly [minor: number, major: number] {
  if (zoom <= 10) return [200, 1000];
  if (zoom <= 12) return [100, 500];
  if (zoom === 13) return [50, 250];
  return [20, 100];
}
