// Deterministic game traffic on surveyed railway polylines. Distances are
// scene kilometres; these are illustrative schedules, not real services.
export type RailPoint = readonly [number, number, number]; // x, z in centimetres; edge flags
export type RailStop = readonly [string, number]; // name, point index
type Point = { x: number; z: number; flags: number; at: number };
type Stop = { name: string; at: number };
type Phase = { start: number; end: number; from: number; to: number; station: string | null };
export type TrainRoute = { points: Point[]; stops: Stop[]; length: number; duration: number;
  forward: Phase[]; backward: Phase[] };
export type TrainPose = { x: number; z: number; heading: number; tunnel: boolean; bridge: boolean };
export type TrainRun = { at: number; direction: 1 | -1; station: string | null };

export const TRAIN_DWELL_S = 25;
export const TRAIN_SPEED_KM_S = .025;

function phases(stops: readonly Stop[]): Phase[] {
  const result: Phase[] = [];
  let time = 0;
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i]!, next = stops[i + 1];
    result.push({ start: time, end: time + TRAIN_DWELL_S, from: stop.at, to: stop.at, station: stop.name });
    time += TRAIN_DWELL_S;
    if (next) {
      const duration = Math.abs(next.at - stop.at) / TRAIN_SPEED_KM_S;
      result.push({ start: time, end: time + duration, from: stop.at, to: next.at, station: null });
      time += duration;
    }
  }
  return result;
}

export function trainRoute(raw: readonly RailPoint[], stations: readonly RailStop[]): TrainRoute | null {
  if (raw.length < 2 || stations.length < 2) return null;
  const points: Point[] = [];
  let length = 0;
  for (const [x, z, flags] of raw) {
    if (![x, z, flags].every(Number.isFinite)) return null;
    const p = { x: x / 100000, z: z / 100000, flags, at: length };
    const prev = points.at(-1);
    if (prev) {
      length += Math.hypot(p.x - prev.x, p.z - prev.z);
      p.at = length;
    }
    points.push(p);
  }
  const stops: Stop[] = [];
  let last = -1;
  for (const [name, index] of stations) {
    if (!name || !Number.isInteger(index) || index <= last || !points[index]) return null;
    stops.push({ name, at: points[index]!.at });
    last = index;
  }
  if (length <= 0 || stops.at(-1)!.at <= stops[0]!.at) return null;
  const forward = phases(stops), backward = phases([...stops].reverse());
  const duration = forward.at(-1)!.end;
  return { points, stops, length, duration, forward, backward };
}

export function trainRun(route: TrainRoute, seconds: number, reverse = false): TrainRun {
  const timeline = reverse ? route.backward : route.forward;
  const direction = reverse ? -1 : 1;
  const t = ((seconds % route.duration) + route.duration) % route.duration;
  let left = 0, right = timeline.length - 1;
  while (left < right) {
    const middle = Math.floor((left + right) / 2);
    if (t >= timeline[middle]!.end) left = middle + 1;
    else right = middle;
  }
  const phase = timeline[left]!;
  if (phase.station) return { at: phase.from, direction, station: phase.station };
  const progress = (t - phase.start) / (phase.end - phase.start);
  const eased = progress * progress * (3 - 2 * progress);
  return { at: phase.from + (phase.to - phase.from) * eased, direction, station: null };
}

export function trainPose(route: TrainRoute, distance: number, direction: 1 | -1): TrainPose | null {
  if (distance < 0 || distance > route.length) return null;
  const points = route.points;
  let left = 1, right = points.length - 1;
  while (left < right) {
    const middle = Math.floor((left + right) / 2);
    if (points[middle]!.at < distance) left = middle + 1;
    else right = middle;
  }
  const a = points[left - 1]!, b = points[left]!, span = b.at - a.at;
  const t = span ? (distance - a.at) / span : 0;
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    heading: Math.atan2((b.x - a.x) * direction, (b.z - a.z) * direction),
    tunnel: !!(b.flags & 1), bridge: !!(b.flags & 2),
  };
}
