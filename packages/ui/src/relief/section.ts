// A straight cut through the terrain between two points: no route, no roads.
// Pure arithmetic, so the numbers on screen are testable without a map.
import { haversineM, type LngLat } from '@bigsochi/domain';

export type SectionEnds = { readonly a: LngLat; readonly b: LngLat };

export type SectionLine = {
  readonly points: readonly LngLat[];
  readonly lengthM: number;
};

export type SectionSample = {
  readonly progress: number;
  readonly distanceM: number;
  readonly elevationM: number;
  readonly point: LngLat;
};

export type TerrainSection = {
  readonly samples: readonly SectionSample[];
  readonly lengthM: number;
  readonly minM: number;
  readonly maxM: number;
  /** Height of B above A; negative when the line goes down. */
  readonly netM: number;
  readonly steepest: { readonly pct: number; readonly atM: number };
};

// The survey is a 30 m grid: finer steps would only repeat interpolated values.
const STEP_M = 30;
const MIN_STEPS = 32;
const MAX_STEPS = 2000;
// Grade over a stretch a walker would feel. Between single samples the noise of
// a surface model (crowns, roofs) reads as cliffs that do not exist.
const GRADE_WINDOW_M = 100;

export function sectionLine(a: LngLat, b: LngLat): SectionLine {
  const lengthM = haversineM([a.lng, a.lat], [b.lng, b.lat]);
  const steps = Math.min(MAX_STEPS, Math.max(MIN_STEPS, Math.ceil(lengthM / STEP_M)));
  const points = Array.from({ length: steps + 1 }, (_, i): LngLat => {
    if (i === 0) return a;
    if (i === steps) return b;
    const t = i / steps;
    return { lng: a.lng + (b.lng - a.lng) * t, lat: a.lat + (b.lat - a.lat) * t };
  });
  return { points, lengthM };
}

export function terrainSection(line: SectionLine, heights: readonly number[]): TerrainSection {
  const { points, lengthM } = line;
  const last = points.length - 1;
  const samples = points.map((point, i): SectionSample => {
    const progress = i / last;
    return { progress, distanceM: progress * lengthM, elevationM: heights[i] ?? 0, point };
  });
  let minM = Infinity;
  let maxM = -Infinity;
  for (const { elevationM } of samples) {
    minM = Math.min(minM, elevationM);
    maxM = Math.max(maxM, elevationM);
  }
  return {
    samples,
    lengthM,
    minM,
    maxM,
    netM: (samples[last]?.elevationM ?? 0) - (samples[0]?.elevationM ?? 0),
    steepest: steepestStretch(samples, lengthM / last),
  };
}

function steepestStretch(samples: readonly SectionSample[], stepM: number) {
  let best = { pct: 0, atM: 0 };
  if (stepM <= 0) return best;
  const span = Math.min(samples.length - 1, Math.max(1, Math.ceil(GRADE_WINDOW_M / stepM)));
  for (let i = span; i < samples.length; i++) {
    const from = samples[i - span];
    const to = samples[i];
    if (!from || !to) continue;
    const pct = (Math.abs(to.elevationM - from.elevationM) / (span * stepM)) * 100;
    if (pct > best.pct) best = { pct, atM: (from.distanceM + to.distanceM) / 2 };
  }
  return best;
}
