import { describe, expect, it } from 'vitest';
import type { ComputedRoute } from '@bigsochi/domain';
import { analyzeRouteTelemetry } from './routeTelemetry';

function makeRoute(elevations: readonly number[], stepM = 200): ComputedRoute {
  const totalM = Math.max(1, (elevations.length - 1) * stepM);
  let ascentM = 0;
  let descentM = 0;
  for (let i = 1; i < elevations.length; i++) {
    const diff = elevations[i]! - elevations[i - 1]!;
    if (diff > 0) ascentM += diff;
    else descentM += Math.abs(diff);
  }
  return {
    mode: 'foot',
    distanceM: totalM,
    durationS: 3600,
    ascentM,
    descentM,
    geometry: {
      type: 'LineString',
      coordinates: elevations.map((_, i) => [39.72 + i * 0.002, 43.58]),
    },
    profile: elevations.map((elevationM, i) => ({
      distanceM: i * stepM,
      elevationM,
      progress: i / Math.max(1, elevations.length - 1),
    })),
  };
}

describe('analyzeRouteTelemetry', () => {
  it('detects alpine peak and steep slope alerts on mountain climbs', () => {
    const summary = analyzeRouteTelemetry(makeRoute([400, 900, 1400, 1850, 1600], 2000));
    expect(summary.maxElevationM).toBe(1850);
    expect(summary.minElevationM).toBe(400);
    expect(summary.maxSlopePct).toBeCloseTo(25, 1);
    expect(summary.alerts.some((a) => a.tone === 'danger')).toBe(true);
    expect(summary.peakDistanceM).toBe(6000);
  });

  it('produces a calm status for flat coastal routes', () => {
    const summary = analyzeRouteTelemetry(makeRoute([12, 18, 22, 15, 10], 500));
    expect(summary.difficulty).toBe('easy');
    expect(summary.alerts).toHaveLength(1);
    expect(summary.alerts[0]?.tone).toBe('ok');
  });
});
