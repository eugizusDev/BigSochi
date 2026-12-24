// Turns a walked track into the line an eagle would fly above it. Everything is
// a pure function of the position on the route, so playback, the elevation
// slider and the camera can never disagree.
import { flightPreviewSeconds, type ComputedRoute } from '@bigsochi/domain';

type Track = ComputedRoute['geometry'];
type Heights = readonly (readonly [position: number, metres: number])[];

export type FlightPose = {
  readonly lng: number;
  readonly lat: number;
  readonly groundM: number;
  /** Degrees clockwise from north, continuous: 370 follows 350, not 10. */
  readonly bearing: number;
  /** -1 is a full left turn, 1 a full right one. */
  readonly bank: number;
  /** Slope of the ground along the flight: 0.1 climbs 100 m per kilometre. */
  readonly grade: number;
};

export type FlightPlan = {
  readonly seconds: number;
  /** Ground width the camera should show, metres. */
  readonly viewM: number;
  readonly at: (progress: number) => FlightPose;
};

const SAMPLES = 480;
const HEIGHT_SCALE = 1_000_000;
const LAT_M = 111_132;
const LNG_M = 111_320;
// A hiker turns on a switchback; an eagle crosses it. Bends shorter than this
// share of the route disappear from the flown line.
const PATH_BLUR = { share: 0.012, minM: 90, maxM: 900 } as const;
const TURN_BLUR_S = 1.9;
const FULL_BANK_DEG_S = 26;
const VIEW = { seconds: 6, minM: 1700, maxM: 12_000 } as const;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Gaussian blur; `odd` mirrors values through the ends, which pins them. */
function blur(
  values: readonly number[],
  sigma: number,
  odd: boolean,
  weights?: readonly number[],
): number[] {
  const last = values.length - 1;
  const reach = Math.min(last, Math.ceil(sigma * 3));
  if (reach < 1) return [...values];
  const read = (i: number): number => {
    if (i >= 0 && i <= last) return values[i]!;
    const edge = i < 0 ? 0 : last;
    const inside = values[clamp(2 * edge - i, 0, last)]!;
    return odd ? 2 * values[edge]! - inside : inside;
  };
  return values.map((own, i) => {
    let sum = 0;
    let total = 0;
    for (let k = -reach; k <= reach; k++) {
      const trust = weights ? weights[clamp(i + k, 0, last)]! : 1;
      const w = Math.exp((-k * k) / (2 * sigma * sigma)) * trust;
      sum += read(i + k) * w;
      total += w;
    }
    return total > 1e-6 ? sum / total : own;
  });
}

function heightAt(heights: Heights, position: number): number {
  if (!heights.length) return 0;
  const at = position * HEIGHT_SCALE;
  let low = 0;
  let high = heights.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (heights[mid]![0] < at) low = mid + 1;
    else high = mid;
  }
  const end = heights[low]!;
  const start = heights[low - 1];
  if (!start || start[0] === end[0]) return end[1];
  return mix(start[1], end[1], clamp((at - start[0]) / (end[0] - start[0]), 0, 1));
}

/** The track in local metres, resampled at equal steps along its length. */
function resample(track: Track, lat0: number) {
  const kx = LNG_M * Math.cos((lat0 * Math.PI) / 180);
  const points = track.coordinates.map(([lng, lat]) => [lng! * kx, lat! * LAT_M] as const);
  const along = [0];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1]!;
    const [bx, by] = points[i]!;
    along.push(along[i - 1]! + Math.hypot(bx - ax, by - ay));
  }
  const totalM = along.at(-1) ?? 0;
  const xs: number[] = [];
  const ys: number[] = [];
  let leg = 1;
  for (let i = 0; i <= SAMPLES; i++) {
    const at = (i / SAMPLES) * totalM;
    while (leg < points.length - 1 && along[leg]! < at) leg++;
    const [ax, ay] = points[leg - 1]!;
    const [bx, by] = points[leg] ?? points[leg - 1]!;
    const span = (along[leg] ?? at) - along[leg - 1]!;
    const t = span > 0 ? clamp((at - along[leg - 1]!) / span, 0, 1) : 0;
    xs.push(mix(ax, bx, t));
    ys.push(mix(ay, by, t));
  }
  return { xs, ys, totalM, kx };
}

/** Continuous course; where the line doubles back the chord is short and mute. */
function course(xs: readonly number[], ys: readonly number[], sigma: number): number[] {
  const last = xs.length - 1;
  const half = 6;
  const angles: number[] = [];
  const trust: number[] = [];
  let previous: number | undefined;
  for (let i = 0; i <= last; i++) {
    const a = Math.max(0, i - half);
    const b = Math.min(last, i + half);
    const dx = xs[b]! - xs[a]!;
    const dy = ys[b]! - ys[a]!;
    let walked = 0;
    for (let k = a + 1; k <= b; k++) walked += Math.hypot(xs[k]! - xs[k - 1]!, ys[k]! - ys[k - 1]!);
    const straight = walked > 0 ? Math.hypot(dx, dy) / walked : 0;
    if (straight < 0.2) {
      angles.push(previous ?? 0);
      trust.push(0.02);
      continue;
    }
    let angle = (Math.atan2(dx, dy) * 180) / Math.PI;
    if (previous !== undefined) angle += 360 * Math.round((previous - angle) / 360);
    previous = angle;
    angles.push(angle);
    trust.push(straight);
  }
  return blur(angles, sigma, false, trust);
}

export function planFlight(track: Track, heights: Heights): FlightPlan | null {
  if (track.coordinates.length < 2) return null;
  const lat0 = track.coordinates[0]![1]!;
  const { xs, ys, totalM, kx } = resample(track, lat0);
  if (!(totalM > 0)) return null;

  const seconds = flightPreviewSeconds(totalM);
  const stepS = seconds / SAMPLES;
  const blurM = clamp(totalM * PATH_BLUR.share, PATH_BLUR.minM, PATH_BLUR.maxM);
  const sigma = (blurM / totalM) * SAMPLES;
  const x = blur(xs, sigma, true);
  const y = blur(ys, sigma, true);
  const ground = blur(
    xs.map((_, i) => heightAt(heights, i / SAMPLES)),
    Math.max(sigma, 0.8 / stepS),
    true,
  );
  const bearing = course(x, y, TURN_BLUR_S / stepS);

  const slope = (values: readonly number[], i: number) => {
    const a = Math.max(0, i - 2);
    const b = Math.min(SAMPLES, i + 2);
    return (values[b]! - values[a]!) / ((b - a) * stepS);
  };
  const bank = bearing.map((_, i) => clamp(slope(bearing, i) / FULL_BANK_DEG_S, -1, 1));
  const speed = totalM / seconds;
  const grade = ground.map((_, i) => slope(ground, i) / speed);

  return {
    seconds,
    viewM: clamp(speed * VIEW.seconds, VIEW.minM, VIEW.maxM),
    at(progress) {
      const position = clamp(progress, 0, 1) * SAMPLES;
      const i = Math.min(SAMPLES - 1, Math.floor(position));
      const t = position - i;
      const read = (values: readonly number[]) => mix(values[i]!, values[i + 1]!, t);
      return {
        lng: read(x) / kx,
        lat: read(y) / LAT_M,
        groundM: read(ground),
        bearing: read(bearing),
        bank: read(bank),
        grade: read(grade),
      };
    },
  };
}
