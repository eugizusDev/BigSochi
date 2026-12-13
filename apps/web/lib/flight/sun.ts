// The sun over Sochi and the sky it paints. Position: NOAA solar equations
// (declination and equation of time for the actual date). Palette: the sky
// keyframes and sun tint of the Yaraltay flight engine (`Pn`, `Fn`), copied
// verbatim and blended by sun elevation exactly as there. Directions use scene
// axes: +X east, +Y up, +Z south.

export type Rgb = [number, number, number];
export type Vec3 = { x: number; y: number; z: number };
export type SkyState = {
  /** Direction of the light that shades the ground: the sun, or the moon at night. */
  keyLight: Vec3;
  /** True direction of the sun (below the horizon at night), for the sky glow. */
  sunDirection: Vec3;
  sun: Rgb; sky: Rgb; zenith: Rgb; horizon: Rgb; glow: Rgb;
  stars: number; lamps: number; exposure: number;
};

export const SOCHI = { latDeg: 43.6, lonDeg: 39.73, utcOffsetH: 3 } as const;

type SkyKey = { at: number; zenith: Rgb; horizon: Rgb; glow: Rgb; sky: Rgb; exposure: number };
type TintKey = { at: number; tint: Rgb };

const SKY_KEYS: readonly SkyKey[] = [
  { at: -18, zenith: [0.004, 0.008, 0.024], horizon: [0.01, 0.018, 0.04], glow: [0, 0, 0], sky: [0.075, 0.1, 0.17], exposure: 2.3 },
  { at: -10, zenith: [0.012, 0.024, 0.07], horizon: [0.06, 0.07, 0.13], glow: [0.12, 0.06, 0.05], sky: [0.11, 0.13, 0.21], exposure: 2 },
  { at: -4, zenith: [0.035, 0.07, 0.19], horizon: [0.2, 0.16, 0.2], glow: [0.6, 0.2, 0.06], sky: [0.23, 0.23, 0.32], exposure: 1.7 },
  { at: 0, zenith: [0.06, 0.13, 0.32], horizon: [0.33, 0.29, 0.32], glow: [0.95, 0.38, 0.1], sky: [0.34, 0.33, 0.42], exposure: 1.5 },
  { at: 5, zenith: [0.05, 0.17, 0.42], horizon: [0.44, 0.45, 0.48], glow: [0.95, 0.52, 0.18], sky: [0.33, 0.36, 0.45], exposure: 1.3 },
  { at: 14, zenith: [0.02, 0.13, 0.5], horizon: [0.66, 0.72, 0.78], glow: [0.6, 0.45, 0.28], sky: [0.25, 0.35, 0.5], exposure: 1.1 },
  { at: 55, zenith: [0.012, 0.11, 0.5], horizon: [0.65, 0.74, 0.82], glow: [0.3, 0.25, 0.18], sky: [0.24, 0.35, 0.52], exposure: 1.02 },
];
const TINT_KEYS: readonly TintKey[] = [
  { at: -1, tint: [1, 0.32, 0.08] }, { at: 4, tint: [1, 0.5, 0.19] },
  { at: 12, tint: [1, 0.68, 0.36] }, { at: 30, tint: [1, 0.76, 0.48] },
];
const SUN_POWER = 2.9;
const SUN_RAMP_DEG = 14;
const MOON: Rgb = [0.34, 0.45, 0.7];
const MOON_POWER = 0.23;
const MOON_ELEVATION_DEG = 40;
// Grazing key light makes terrain normals flicker; keep it a hair above the horizon.
const LEAST_KEY_Y = 0.021;

const rad = (deg: number) => (deg * Math.PI) / 180;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

function dayOfYear(date: Date): number {
  const local = new Date(date.getTime() + SOCHI.utcOffsetH * 3600e3);
  const year = local.getUTCFullYear();
  const midnight = Date.UTC(year, local.getUTCMonth(), local.getUTCDate());
  return Math.floor((midnight - Date.UTC(year, 0, 1)) / 86400e3) + 1;
}

export function solarPosition(date: Date, hourLocal: number): { elevationDeg: number; azimuthRad: number; direction: Vec3 } {
  const g = ((2 * Math.PI) / 365) * (dayOfYear(date) - 1 + (hourLocal - SOCHI.utcOffsetH - 12) / 24);
  const eqTimeMin = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const solarMinutes = hourLocal * 60 + eqTimeMin + 4 * SOCHI.lonDeg - 60 * SOCHI.utcOffsetH;
  const hourAngle = rad(solarMinutes / 4 - 180);
  const lat = rad(SOCHI.latDeg);
  const east = -Math.cos(decl) * Math.sin(hourAngle);
  const north = Math.cos(lat) * Math.sin(decl) - Math.sin(lat) * Math.cos(decl) * Math.cos(hourAngle);
  const up = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle);
  const direction = { x: east, y: up, z: -north };
  return {
    elevationDeg: (Math.asin(Math.min(1, Math.max(-1, up))) * 180) / Math.PI,
    azimuthRad: Math.atan2(direction.z, direction.x),
    direction,
  };
}

function keyframe<K extends { at: number }>(keys: readonly K[], value: number): { low: K; high: K; t: number } {
  const first = keys[0], last = keys[keys.length - 1];
  if (!first || !last) throw new Error('empty keyframes');
  const n = keys.findIndex(k => k.at >= value);
  if (n === 0) return { low: first, high: first, t: 0 };
  if (n === -1) return { low: last, high: last, t: 0 };
  const low = keys[n - 1] ?? first, high = keys[n] ?? last;
  return { low, high, t: smoothstep(low.at, high.at, value) };
}

/** Yaraltay's sun ramp: rises with a slight S-curve over the first 14 degrees. */
function ramp(span: number, value: number): number {
  const n = clamp01(value / span);
  return n - (0.15 * Math.sin(2 * Math.PI * n)) / (2 * Math.PI);
}

function toward(azimuthRad: number, elevationRad: number): Vec3 {
  return {
    x: Math.cos(elevationRad) * Math.cos(azimuthRad),
    y: Math.sin(elevationRad),
    z: Math.cos(elevationRad) * Math.sin(azimuthRad),
  };
}

function lifted({ x, y, z }: Vec3): Vec3 {
  const ly = Math.max(LEAST_KEY_Y, y);
  const length = Math.hypot(x, ly, z);
  return { x: x / length, y: ly / length, z: z / length };
}

export function skyState(date: Date, hourLocal: number): SkyState {
  const { elevationDeg: a, azimuthRad, direction } = solarPosition(date, hourLocal);
  const k = keyframe(SKY_KEYS, a);
  const tint = keyframe(TINT_KEYS, a);
  const above = a > 0;
  return {
    keyLight: above ? lifted(direction) : toward(azimuthRad + Math.PI, rad(MOON_ELEVATION_DEG)),
    sunDirection: direction,
    sun: above
      ? scale(mix(tint.low.tint, tint.high.tint, tint.t), SUN_POWER * ramp(SUN_RAMP_DEG, a))
      : scale(MOON, MOON_POWER * (1 - smoothstep(-8, -2, a))),
    sky: mix(k.low.sky, k.high.sky, k.t),
    zenith: mix(k.low.zenith, k.high.zenith, k.t),
    horizon: mix(k.low.horizon, k.high.horizon, k.t),
    glow: mix(k.low.glow, k.high.glow, k.t),
    stars: 1 - smoothstep(-14, -7, a),
    lamps: 1 - smoothstep(-6, 1, a),
    exposure: k.low.exposure + (k.high.exposure - k.low.exposure) * k.t,
  };
}
