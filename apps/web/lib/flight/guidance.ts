type Point = { x: number; z: number; at: number };
type Ground = (x: number, z: number) => number;

export const gateRadius = (height: number) => Math.min(.15, Math.max(.08, height * .32));

// Keep the ridge in sight from the bird's actual eye position. Looking at a
// fixed point 900 m ahead would put the entire sky behind a rising glacier.
// Distances and elevations are in km, angles in radians.
export function skylinePitch(ground: Ground, x: number, z: number, y: number,
  heading: number, scale: number, fov: number, aim: number, gate?: { angle: number; weight: number }) {
  const sx = Math.sin(heading), sz = -Math.cos(heading);
  let slope = -Infinity;
  for (let i = 1; i <= 26; i++) {
    const d = .075 * i + .007 * i * i;
    const h = ground(x + sx * d, z + sz * d) * scale;
    slope = Math.max(slope, (h - y) / d);
  }
  // Keep the original trim over open water. Leave room to look up or down
  // under manual control even when the terrain is steering the view.
  const skyline = Math.atan(slope);
  const trim = Math.max(aim, skyline - .24 * fov + (aim + .08) * .55);
  if (!gate) return trim;
  // On the last kilometre the top of an uphill gate can be more than
  // a whole field of view above the crest. Let its rim leave the frame
  // before the horizon disappears, including in an overlay-free photo.
  const guide = Math.min(gate.angle - .34 * fov, skyline + .12 * fov);
  return trim + Math.max(0, guide - trim) * gate.weight;
}

// Show the current leg. Let the pilot see the ground underneath the course
// until the final approach, then bring the line to the actual ring altitude.
export function legRibbon(path: readonly Point[], ground: Ground, scale: number, height: number) {
  const floor = path.map(p => ground(p.x, p.z) * scale + height * .52);
  const end = path.length - 1;
  const deck = floor.slice();
  for (const dir of [1, -1]) {
    let last = dir === 1 ? 0 : end;
    for (let i = last + dir; i >= 0 && i <= end; i += dir) {
      const gap = Math.abs(path[i]!.at - path[last]!.at);
      deck[i] = Math.max(deck[i]!, deck[last]! - .42 * gap);
      last = i;
    }
  }
  for (const dir of [1, -1]) {
    let last = dir === 1 ? 0 : end;
    for (let i = last + dir; i >= 0 && i <= end; i += dir) {
      const gap = Math.abs(path[i]!.at - path[last]!.at);
      deck[i] = deck[i]! + (deck[last]! - deck[i]!) * Math.exp(-gap / .32);
      last = i;
    }
  }
  const vertices = new Float32Array(path.length * 3);
  const rise = floor[end]! + .48 * height - deck[end]!;
  const approach = Math.max(.65, 1.85 * height);
  for (const [i, p] of path.entries()) {
    const t = Math.max(0, 1 - (path[end]!.at - p.at) / approach);
    const y = Math.max(floor[i]! - .04, deck[i]! + rise * t * t * (3 - 2 * t));
    vertices.set([p.x, y, p.z], i * 3);
  }
  return vertices;
}

export function segment(x: number, y: number, a: number, b: number) {
  return { x, y, dx: a - x, dy: b - y, left: Math.min(x, a), right: Math.max(x, a),
    top: Math.min(y, b), bottom: Math.max(y, b) };
}

// A projected segment can cross the whole label with both endpoints outside.
// Test the two box axes and the segment's perpendicular.
export function crosses(route: readonly ReturnType<typeof segment>[], x: number, y: number, rx: number, ry: number) {
  for (const s of route) {
    if (x + rx < s.left || x - rx > s.right || y + ry < s.top || y - ry > s.bottom) continue;
    if (Math.abs((x - s.x) * s.dy - (y - s.y) * s.dx) <= Math.abs(s.dy) * rx + Math.abs(s.dx) * ry) return true;
  }
  return false;
}
