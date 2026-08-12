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

// Casing (white underlay) reveal, leading the colored line by a small margin.
export function casingRevealGradient(p: number): GradientExpression {
  return revealGradient(
    [
      [0, '#ffffff'],
      [1, '#ffffff'],
    ],
    p,
  );
}
