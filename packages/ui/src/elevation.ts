import type { ElevationSample } from '@bigsochi/domain';

// Elevation color scale from docs/design/01 (real regional anchors).
// Hex projections of the oklch tokens: MapLibre's color parser does not
// accept oklch(), so the gradient uses precomputed sRGB values.
const ELEVATION_STOPS: ReadonlyArray<readonly [number, string]> = [
  [0, '#0284c7'], // coast azure
  [200, '#0d9488'], // foothill emerald
  [800, '#57a773'], // mid-mountain green
  [1600, '#8b5cf6'], // alpine violet
  [2300, '#f5f7fa'], // snow
];

const TRANSPARENT = 'rgba(0,0,0,0)';
const FLAT_COLOR = '#0284c7';
const MAX_GRADIENT_STOPS = 24;

type Rgb = readonly [number, number, number];

const hexToRgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const rgbToHex = (c: Rgb): string =>
  `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// Piecewise-linear color for an elevation in meters, clamped to the scale.
export function elevationColor(elevationM: number): string {
  const first = ELEVATION_STOPS[0] as readonly [number, string];
  const last = ELEVATION_STOPS[ELEVATION_STOPS.length - 1] as readonly [number, string];
  if (elevationM <= first[0]) {
    return first[1];
  }
  if (elevationM >= last[0]) {
    return last[1];
  }
  for (let i = 1; i < ELEVATION_STOPS.length; i++) {
    const [ele, color] = ELEVATION_STOPS[i] as readonly [number, string];
    if (elevationM <= ele) {
      const [prevEle, prevColor] = ELEVATION_STOPS[i - 1] as readonly [number, string];
      const t = (elevationM - prevEle) / (ele - prevEle);
      const a = hexToRgb(prevColor);
      const b = hexToRgb(color);
      return rgbToHex([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
    }
  }
  return last[1];
}

// [progress, color] pairs for the route's line-gradient, downsampled to a
// strictly increasing list (MapLibre interpolate requires ascending inputs).
export function gradientStops(profile: readonly ElevationSample[]): [number, string][] {
  if (profile.length < 2) {
    return [
      [0, FLAT_COLOR],
      [1, FLAT_COLOR],
    ];
  }
  const step = Math.max(1, Math.floor(profile.length / MAX_GRADIENT_STOPS));
  const stops: [number, string][] = [];
  let lastProgress = -1;
  for (let i = 0; i < profile.length; i += step) {
    const s = profile[i] as ElevationSample;
    if (s.progress > lastProgress) {
      stops.push([s.progress, elevationColor(s.elevationM)]);
      lastProgress = s.progress;
    }
  }
  const tail = profile[profile.length - 1] as ElevationSample;
  if (tail.progress > lastProgress) {
    stops.push([tail.progress, elevationColor(tail.elevationM)]);
  }
  // Interpolate needs the domain to span 0..1 for a full line.
  const first = stops[0] as [number, string];
  if (first[0] > 0) {
    stops.unshift([0, first[1]]);
  }
  const end = stops[stops.length - 1] as [number, string];
  if (end[0] < 1) {
    stops.push([1, end[1]]);
  }
  return stops;
}

type GradientExpression = unknown[];

const toExpression = (stops: ReadonlyArray<readonly [number, string]>): GradientExpression => [
  'interpolate',
  ['linear'],
  ['line-progress'],
  ...stops.flatMap(([p, c]) => [p, c]),
];

// Full (final) gradient for a revealed route.
export function routeGradient(profile: readonly ElevationSample[]): GradientExpression {
  return toExpression(gradientStops(profile));
}

// Reveal-in-progress gradient: colors up to `p`, transparent beyond.
// This is the MapLibre substitute for Mapbox's line-trim-offset, which the
// MapLibre style spec does not have (docs/design/02, section 3).
export function revealGradient(
  stops: ReadonlyArray<readonly [number, string]>,
  p: number,
): GradientExpression {
  const EPS = 0.0005;
  if (p <= 0) {
    return toExpression([
      [0, TRANSPARENT],
      [1, TRANSPARENT],
    ]);
  }
  if (p >= 1 - EPS) {
    return toExpression(stops);
  }
  const visible: (readonly [number, string])[] = [];
  for (const s of stops) {
    if (s[0] < p) {
      visible.push(s);
    }
  }
  if (visible.length === 0) {
    visible.push([0, (stops[0] as readonly [number, string])[1]]);
  }
  const lastVisible = visible[visible.length - 1] as readonly [number, string];
  const cut = Math.max(p, lastVisible[0] + EPS);
  visible.push([cut, lastVisible[1]]);
  visible.push([Math.min(cut + EPS, 1 - EPS), TRANSPARENT]);
  visible.push([1, TRANSPARENT]);
  return toExpression(visible);
}

// Casing (contrast underlay) reveal, leading the colored line by a small margin.
export function casingRevealGradient(p: number, color = '#ffffff'): GradientExpression {
  return revealGradient(
    [
      [0, color],
      [1, color],
    ],
    p,
  );
}

export type PointTelemetry = {
  readonly elevationM: number;
  readonly distanceM: number;
  readonly slopePct: number;
};

/**
 * Sample elevation, cumulative distance, and smoothed instantaneous grade (%)
 * at a normalized progress (0..1) along an elevation profile.
 */
export function telemetryAtProgress(
  profile: readonly ElevationSample[],
  progress: number,
): PointTelemetry | null {
  if (profile.length === 0) {
    return null;
  }
  const p = Math.min(Math.max(progress, 0), 1);
  let lo = 0;
  let hi = profile.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((profile[mid] as ElevationSample).progress < p) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const cur = profile[lo] as ElevationSample;
  const prev = profile[Math.max(0, lo - 1)] as ElevationSample;
  const spanP = cur.progress - prev.progress;
  const ratio = spanP > 1e-9 ? Math.min(1, Math.max(0, (p - prev.progress) / spanP)) : 0;
  const elevationM = prev.elevationM + ratio * (cur.elevationM - prev.elevationM);
  const distanceM = prev.distanceM + ratio * (cur.distanceM - prev.distanceM);

  // Measure slope across at least ~80m window so GPS/DEM micro-steps do not jitter.
  let leftIdx = lo;
  while (leftIdx > 0 && distanceM - (profile[leftIdx] as ElevationSample).distanceM < 45) {
    leftIdx--;
  }
  let rightIdx = lo;
  while (
    rightIdx < profile.length - 1 &&
    (profile[rightIdx] as ElevationSample).distanceM - distanceM < 45
  ) {
    rightIdx++;
  }
  const left = profile[leftIdx] as ElevationSample;
  const right = profile[rightIdx] as ElevationSample;
  const dx = right.distanceM - left.distanceM;
  const rawSlope = dx >= 5 ? ((right.elevationM - left.elevationM) / dx) * 100 : 0;
  const slopePct = Math.max(-45, Math.min(45, rawSlope));

  return { elevationM, distanceM, slopePct };
}
