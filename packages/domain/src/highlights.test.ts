import { describe, it, expect } from 'vitest';
import { bestInsertIndex } from './highlights';
import type { LngLat } from './geo';

// Three collinear points running roughly north along the same longitude.
// A - start, B - midpoint, C - end.
const waypointA: LngLat = { lng: 39.9, lat: 43.5 };
const waypointB: LngLat = { lng: 39.9, lat: 43.51 };
const waypointC: LngLat = { lng: 39.9, lat: 43.52 };

describe('bestInsertIndex', () => {
  it('places a midpoint candidate in segment 1 (between index 0 and 1)', () => {
    // The candidate sits exactly between A and B on the same longitude.
    // Inserting after index 0 (between A and B) has zero detour cost.
    const candidate: LngLat = { lng: 39.9, lat: 43.505 };
    const idx = bestInsertIndex([waypointA, waypointB, waypointC], candidate);
    expect(idx).toBe(1);
  });

  it('places a candidate near the end in the last segment', () => {
    // Close to waypointC means segment (B, C) is cheapest.
    const candidate: LngLat = { lng: 39.9, lat: 43.518 };
    const idx = bestInsertIndex([waypointA, waypointB, waypointC], candidate);
    expect(idx).toBe(2);
  });

  it('handles a degenerate 2-point input - only one segment, returns 1', () => {
    const candidate: LngLat = { lng: 39.9, lat: 43.505 };
    const idx = bestInsertIndex([waypointA, waypointC], candidate);
    expect(idx).toBe(1);
  });

  it('returns 1 when the candidate coincides with the first waypoint', () => {
    // On-waypoint candidate: detour cost for segment 0 collapses to
    // haversine(a,a) + haversine(a,b) - haversine(a,b) = 0, which is cheapest.
    const candidate: LngLat = { ...waypointA };
    const idx = bestInsertIndex([waypointA, waypointB, waypointC], candidate);
    expect(idx).toBe(1);
  });

  it('returns the last segment index when the candidate coincides with the last waypoint', () => {
    // Mirror of the above: zero excess on the last segment.
    const candidate: LngLat = { ...waypointC };
    const idx = bestInsertIndex([waypointA, waypointB, waypointC], candidate);
    expect(idx).toBe(2);
  });

  it('always returns a value in [1, n-1] for any 3-point input', () => {
    const candidate: LngLat = { lng: 40.0, lat: 44.0 };
    const idx = bestInsertIndex([waypointA, waypointB, waypointC], candidate);
    expect(idx).toBeGreaterThanOrEqual(1);
    expect(idx).toBeLessThanOrEqual(2);
  });
});
