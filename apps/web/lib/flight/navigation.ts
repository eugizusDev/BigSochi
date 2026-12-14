// Projected kilometres, +Z south. A gate has one permanent inbound normal,
// shared by the mesh, the guidance computer and the swept collision test.
type Point = { x: number; z: number };
type Vertex = Point & { at: number };
type Pilot = Point & { heading: number; agl: number; speed: number };
type Gate = Vertex & { pathIndex: number; nx: number; nz: number };
type Ground = (x: number, z: number) => number;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const side = (p: Point, g: Gate) => (p.x - g.x) * g.nx + (p.z - g.z) * g.nz;

const finalKm = .2, rampPerKm = 24;
export const travelPace = (pace: number, distanceKm: number) =>
  clamp((distanceKm - finalKm) * rampPerKm, 1, pace);

// Integrate 1/pace over the linear ramp. Between rings the acceleration and
// braking zones meet halfway on short legs, without a full-speed section.
function approachKm(d: number, pace: number) {
  const cruise = Math.max(0, d - finalKm - pace / rampPerKm) / pace;
  const ramp = Math.log(travelPace(pace, d)) / rampPerKm;
  return cruise + ramp + Math.min(d, finalKm + 1 / rampPerKm);
}

export function travelSeconds(course: { stops: Vertex[]; length: number; seconds: number }, pace: number) {
  if (pace === 1) return course.seconds;
  let start = 0, equivalentKm = 0;
  for (const stop of course.stops) {
    const d = stop.at - start;
    equivalentKm += start === 0 ? approachKm(d, pace) : 2 * approachKm(d / 2, pace);
    start = stop.at;
  }
  return course.seconds * equivalentKm / course.length;
}

export function inbound(path: Vertex[], start: number, end: number) {
  const stop = path[end]!;
  let j = end;
  while (j > start && stop.at - path[j]!.at < .16) j--;
  const from = path[j]!;
  const d = gap(stop, from);
  if (d < .00001) return null;
  return { nx: (stop.x - from.x) / d, nz: (stop.z - from.z) / d };
}

// Return the radial error at the instant of crossing (0 is a bullseye).
// The open start prevents double scoring on a step ending exactly on the plane.
export function gateError(a: Point, b: Point, aboveA: number, aboveB: number, gate: Gate) {
  const from = side(a, gate), to = side(b, gate);
  if (from >= 0 || to < 0) return null;
  const t = -from / (to - from);
  const dx = a.x - gate.x + (b.x - a.x) * t;
  const dz = a.z - gate.z + (b.z - a.z) * t;
  return Math.hypot(dx * gate.nz - dz * gate.nx, aboveA + (aboveB - aboveA) * t);
}

export function navigatorAt(path: Vertex[], start: number, gate: Gate, pilot: Point) {
  let cursor = start;
  for (let i = start + 1; i <= gate.pathIndex; i++) {
    if (gap(path[i]!, pilot) < gap(path[cursor]!, pilot)) cursor = i;
  }
  return { cursor, returning: false };
}

function intercept(p: Pilot, path: Vertex[], goal: Gate, nav: ReturnType<typeof navigatorAt>) {
  // The cursor is only for guidance. Passing a bend, looping back or resuming
  // a saved course can never itself clear a gate.
  const end = goal.pathIndex;
  const look = clamp(p.speed * .002, .24, .58);
  const d = gap(p, goal);
  if (side(p, goal) >= 0 && (d < 1 || nav.cursor === end)) nav.returning = true;
  if (nav.returning) {
    // Fly out to the inbound side for another approach. Do not chase the
    // centre from behind or orbit a missed waypoint inside the turn radius.
    if (side(p, goal) > -1.05) return { x: goal.x - goal.nx * 1.65, z: goal.z - goal.nz * 1.65 };
    nav.returning = false;
    nav.cursor = end;
  }
  while (nav.cursor < end && gap(p, path[nav.cursor]!) < look) nav.cursor++;
  return path[nav.cursor]!;
}

export function guidance(p: Pilot, path: Vertex[], goal: Gate, nav: ReturnType<typeof navigatorAt>,
  ground: Ground, height: number, lift: number, boost: boolean) {
  const aim = intercept(p, path, goal, nav);
  const dx = aim.x - p.x, dz = aim.z - p.z, length = Math.max(.00001, Math.hypot(dx, dz));
  const error = Math.atan2(dx, -dz) - p.heading;
  const turn = clamp(Math.atan2(Math.sin(error), Math.cos(error)) * 2.45, -1, 1);
  const d = gap(p, goal);
  const base = ground(p.x, p.z);
  const target = ground(goal.x, goal.z) + height;
  // Forecast the clearance envelope, allowing about 55 m of climb per second.
  // Ease off the throttle before a steep climb, tight bend or the final approach.
  let deck = base + height;
  for (const ahead of [.35, .8, 1.4, 2.4]) {
    const reach = Math.min(d, ahead);
    const h = ground(p.x + dx / length * reach, p.z + dz / length * reach);
    deck = Math.max(deck, h + height - reach * 55 / p.speed);
  }
  const approach = clamp((d - .45) / 2.2, 0, 1);
  const desired = target + (deck - target) * approach;
  const climb = clamp((desired - base - p.agl) * 8 - lift / 90, -.67, 1);
  // A boosted descent can reach 380 m/s, but a controlled glide sheds only
  // 60 m/s. Leave enough distance to lose altitude before the gate.
  const canGlide = base + p.agl - target < .15 * d;
  return { turn, climb, boost: boost && canGlide && d > 3 && !nav.returning && Math.abs(turn) < .6 && climb < .4 };
}
