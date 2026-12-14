import { describe, expect, it } from 'vitest';
import { gateRadius } from './guidance.js';
import { gateError, guidance, inbound, navigatorAt, travelPace, travelSeconds } from './navigation.js';

const path = [{ x: 0, z: 2, at: 0 }, { x: 0, z: 0, at: 2 }];
const goal = { ...path[1]!, pathIndex: 1, nx: 0, nz: -1 };
const pilot = { x: 0, z: 2, agl: .3, heading: 0, speed: 140 };
const flat = () => 0;

describe('physical route guidance', () => {
  it('counts each slow approach in the fast travel estimate', () => {
    const course = { stops: [goal], length: 2, seconds: 2 / .14 };
    expect(travelSeconds(course, 1)).toBe(course.seconds);
    expect(travelPace(32, .2)).toBe(1);
    expect(travelPace(32, 2)).toBe(32);
    const direct = travelSeconds(course, 32);
    expect(direct).toBeGreaterThan(2);
    const withStop = { ...course, stops: [{ ...goal, at: 1, z: 1 }, goal] };
    expect(travelSeconds(withStop, 32)).toBeGreaterThan(direct + 1);
    expect(travelSeconds(withStop, 8)).toBeLessThan(course.seconds);
  });

  it('keeps neighbouring rings at normal speed while leaving one and approaching the next', () => {
    const first = { stops: [goal], length: 2, seconds: 2 / .14 };
    const pair = { stops: [goal, { x: 0, z: -.4, at: 2.4 }], length: 2.4, seconds: 2.4 / .14 };
    expect(travelSeconds(pair, 32) - travelSeconds(first, 32)).toBeCloseTo(.4 / .14);
  });

  it('uses the inbound leg even when the path turns at the gate', () => {
    expect(inbound([...path, { x: 1, z: 0, at: 3 }], 0, 1)).toEqual({ nx: 0, nz: -1 });
    expect(inbound(path, 1, 1)).toBeNull();
  });

  it('scores one forward crossing, interpolating both axes even at high travel speed', () => {
    const a = { x: -.2, z: 1 }, b = { x: .4, z: -2 };
    expect(gateError(a, b, .3, -.6, goal)).toBeCloseTo(0);
    expect(gateError(a, goal, .3, 0, goal)).toBeCloseTo(0);
    expect(gateError(goal, b, 0, -.6, goal)).toBeNull();
    expect(gateError(b, a, 0, 0, goal)).toBeNull();
    expect(gateError(a, { x: 0, z: .001 }, 0, 0, goal)).toBeNull();
  });

  it('rejects vertical, lateral and diagonal misses on long routes', () => {
    for (const [x, y] of [[0, .5], [.35, 0], [.12, .12]] as const) {
      expect(gateError({ x, z: 1 }, { x, z: -1 }, y, y, goal)).toBeGreaterThan(gateRadius(.96));
    }
  });

  it('commands a climb before reaching a ridge and turns back after a miss', () => {
    const nav = navigatorAt(path, 0, goal, pilot);
    const ridge = (_: number, z: number) => z > 1 && z < 1.4 ? 1 : 0;
    expect(guidance(pilot, path, goal, nav, flat, .3, 0, false).climb).toBe(0);
    expect(guidance(pilot, path, goal, nav, ridge, .3, 0, true).climb).toBeGreaterThan(0);
    const missed = { ...pilot, x: .17, z: -.01 };
    const input = guidance(missed, path, goal, nav, flat, .3, 0, true);
    expect(nav.returning).toBe(true);
    expect(input.boost).toBe(false);
    expect(input.turn).toBeLessThan(0);
  });

  it('reserves descent distance when leaving a high pass even if boost is held', () => {
    const high = { ...pilot, z: 6 };
    const nav = navigatorAt(path, 0, goal, high);
    const valley = (_: number, z: number) => z * .23;
    expect(guidance(high, path, goal, nav, flat, .3, 0, true).boost).toBe(true);
    expect(guidance(high, path, goal, nav, valley, .3, 0, true).boost).toBe(false);
  });
});
