import { describe, expect, it } from 'vitest';
import { TRAIN_DWELL_S, trainPose, trainRoute, trainRun } from './trains.js';

describe('scheduled trains', () => {
  const route = trainRoute([[0, 0, 0], [10000, 0, 0], [20000, 0, 1]],
    [['A', 0], ['B', 1], ['C', 2]])!;

  it('dwells, departs smoothly, and stops at the next station', () => {
    expect(trainRun(route, 0)).toMatchObject({ at: 0, station: 'A' });
    expect(trainRun(route, TRAIN_DWELL_S + 2).at).toBeCloseTo(.05);
    expect(trainRun(route, TRAIN_DWELL_S + 4)).toMatchObject({ at: .1, station: 'B' });
  });

  it('travels in both directions and repeats without moving while paused', () => {
    const first = trainRun(route, 0, true);
    expect(first).toMatchObject({ at: .2, direction: -1, station: 'C' });
    expect(trainRun(route, route.duration)).toEqual(trainRun(route, 0));
    expect(trainRun(route, -route.duration)).toEqual(trainRun(route, 0));
    expect(trainRun(route, 28)).toEqual(trainRun(route, 28));
  });

  it('uses mapped geometry, direction and tunnel flag for every vehicle', () => {
    expect(trainPose(route, .15, 1)).toMatchObject({ x: .15, z: 0, tunnel: true });
    expect(trainPose(route, .05, -1)?.heading).toBeCloseTo(-Math.PI / 2);
    expect(trainPose(route, -.001, 1)).toBeNull();
  });

  it('rejects broken or unordered route data', () => {
    expect(trainRoute([[0, 0, 0]], [['A', 0], ['B', 0]])).toBeNull();
    expect(trainRoute([[0, 0, 0], [100, 0, 0]], [['A', 1], ['B', 0]])).toBeNull();
  });
});
