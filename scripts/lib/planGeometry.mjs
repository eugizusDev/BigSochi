// Plane geometry shared by the development plan scripts. Metres, x east, y north.

export const METRES_PER_DEGREE = 111_320;

export const signedArea = (ring) =>
  ring.reduce((sum, [x, y], i) => {
    const [px, py] = ring.at(i - 1);
    return sum + (px * y - x * py) / 2;
  }, 0);

export function insideRing(ring, x, y) {
  let inside = false;
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring.at(i - 1);
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

export const centre = (ring) => [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length);

export const reachOf = (buildings) =>
  Math.max(...buildings.flatMap((b) =>
    [b.footprint, ...(b.parts ?? []).map((p) => p.footprint)].flat().map(([x, y]) => Math.hypot(x, y))));

/** Half the side of the modelled square of land. */
export const halfOf = (reach) => Math.ceil(reach * 1.6 + 70);

export const toLocal = ({ lat, lng }) => {
  const perLng = METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180);
  return (p) => [Math.round((p.lon - lng) * perLng * 2) / 2, Math.round((p.lat - lat) * METRES_PER_DEGREE * 2) / 2];
};
