import { describe, expect, it } from 'vitest';
import { haversineM } from '@bigsochi/domain';
import { planFlight, type FlightPlan } from './flightPlan';

const LAT = 43.6;
const KX = 111_320 * Math.cos((LAT * Math.PI) / 180);
const line = (metres: readonly (readonly [x: number, y: number])[]) => ({
  type: 'LineString' as const,
  coordinates: metres.map(([x, y]): [number, number] => [40 + x / KX, LAT + y / 111_132]),
});
const flat = [
  [0, 100],
  [1_000_000, 100],
] as const;

function plan(...args: Parameters<typeof planFlight>): FlightPlan {
  const flight = planFlight(...args);
  if (!flight) throw new Error('expected a flight');
  return flight;
}

function steepestTurn(flight: FlightPlan): number {
  const steps = 60 * flight.seconds;
  let worst = 0;
  for (let i = 1; i <= steps; i++) {
    const turn = Math.abs(flight.at(i / steps).bearing - flight.at((i - 1) / steps).bearing);
    worst = Math.max(worst, turn * 60);
  }
  return worst;
}

describe('planFlight', () => {
  it('starts and lands on the ends of the route', () => {
    const track = line([[0, 0], [2000, 500], [2500, 3000], [6000, 3500]]);
    const flight = plan(track, flat);
    for (const [progress, end] of [[0, track.coordinates[0]!], [1, track.coordinates.at(-1)!]] as const) {
      const { lng, lat } = flight.at(progress);
      expect(haversineM([lng, lat], end)).toBeLessThan(2);
    }
  });

  it('faces along the route', () => {
    expect(plan(line([[0, 0], [5000, 0]]), flat).at(0.5).bearing).toBeCloseTo(90, 1);
    expect(plan(line([[0, 0], [0, 5000]]), flat).at(0.5).bearing).toBeCloseTo(0, 1);
  });

  it('crosses tight switchbacks instead of swinging the camera', () => {
    const zigzag = Array.from({ length: 61 }, (_, i) => [i % 2 ? 60 : 0, i * 25] as const);
    const flight = plan(line([[0, -2500], ...zigzag, [0, 4000]]), flat);
    for (let i = 0; i <= 50; i++) expect(Math.abs(flight.at(i / 50).bearing)).toBeLessThan(25);
  });

  it('turns an out-and-back route around without a jump', () => {
    const flight = plan(line([[0, 0], [4000, 0], [0, 1]]), flat);
    expect(flight.at(0.1).bearing).toBeCloseTo(90, 0);
    expect(Math.abs(flight.at(0.9).bearing - flight.at(0.1).bearing)).toBeCloseTo(180, 0);
    expect(steepestTurn(flight)).toBeLessThan(60);
  });

  it('keeps the course continuous through a full loop', () => {
    const ring = Array.from({ length: 73 }, (_, i) => {
      const a = (i / 72) * 2 * Math.PI;
      return [1500 * Math.sin(a), 1500 * Math.cos(a)] as const;
    });
    const flight = plan(line(ring), flat);
    expect(steepestTurn(flight)).toBeLessThan(45);
    expect(flight.at(0.5).bank).toBeGreaterThan(0.3);
  });

  it('reports climbing and descending from the profile', () => {
    const heights = [[0, 100], [500_000, 1100], [1_000_000, 100]] as const;
    const flight = plan(line([[0, 0], [8000, 0]]), heights);
    expect(flight.at(0.25).grade).toBeCloseTo(0.25, 1);
    expect(flight.at(0.75).grade).toBeCloseTo(-0.25, 1);
    expect(flight.at(0).groundM).toBeCloseTo(100, 0);
  });

  it('gives long routes more time and a wider view, within limits', () => {
    const short = plan(line([[0, 0], [1500, 0]]), flat);
    const long = plan(line([[0, 0], [90_000, 0]]), flat);
    expect(short.seconds).toBe(18);
    expect(long.seconds).toBe(46);
    expect(long.viewM).toBeGreaterThan(short.viewM);
  });

  it('declines a route with no length', () => {
    expect(planFlight(line([[0, 0]]), flat)).toBeNull();
    expect(planFlight(line([[0, 0], [0, 0]]), flat)).toBeNull();
  });
});
