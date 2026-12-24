import { describe, expect, it } from 'vitest';
import { CATCH_UP_S, chase, hasArrived, shotFor, unwrap, type Shot } from './chaseCamera';
import { planFlight } from './flightPlan';

const plan = planFlight(
  { type: 'LineString', coordinates: [[40, 43.6], [40.1, 43.6]] },
  [[0, 400], [1_000_000, 400]],
)!;
const shot = (over: Partial<Shot> = {}): Shot => ({
  lng: 40, lat: 43.6, zoom: 13, bearing: 0, pitch: 67, elevation: 500, ...over,
});

describe('chase camera', () => {
  it('looks ahead of the bird, along its course, at the drawn height', () => {
    const pose = plan.at(0.5);
    const view = shotFor(pose, plan, 720, 1.25);
    expect(view.lng).toBeGreaterThan(pose.lng);
    expect(view.lat).toBeCloseTo(pose.lat, 3);
    expect(view.elevation).toBeCloseTo(500, 0);
  });

  it('shows the planned width of ground whatever the size of the map', () => {
    const narrow = shotFor(plan.at(0), plan, 360, 1).zoom;
    expect(shotFor(plan.at(0), plan, 720, 1).zoom - narrow).toBeCloseTo(1, 5);
  });

  it('turns the short way through north', () => {
    expect(unwrap(10, 350)).toBe(370);
    expect(chase(shot({ bearing: 350 }), shot({ bearing: 10 }), 0.1).bearing).toBeGreaterThan(350);
    expect(chase(shot({ bearing: 350 }), shot({ bearing: 10 }), 0.1).bearing).toBeLessThan(370);
  });

  it('stays on a steadily moving target when aimed ahead by its own lag', () => {
    const speed = 0.002; // degrees per second
    let view = shot();
    for (let i = 1; i <= 60 * 6; i++) {
      const at = 40 + (speed * i) / 60;
      view = chase(view, shot({ lng: at + speed * CATCH_UP_S }), 1 / 60);
    }
    expect(Math.abs(view.lng - (40 + speed * 6))).toBeLessThan(speed * 0.02);
  });

  it('settles on the goal at any frame rate', () => {
    const goal = shot({ lng: 40.02, zoom: 12.4, bearing: 120, elevation: 900 });
    for (const fps of [20, 60, 144]) {
      let view = shot();
      for (let i = 0; i < fps * 5; i++) view = chase(view, goal, 1 / fps);
      expect(hasArrived(view, goal, 4000)).toBe(true);
    }
    expect(hasArrived(shot(), goal, 4000)).toBe(false);
  });
});
