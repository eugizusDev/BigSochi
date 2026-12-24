import { describe, expect, it } from 'vitest';
import { cursorPace } from './cursorPace';

const FRAME_MS = 1000 / 60;

function play(speed: number, frames: number) {
  const pace = cursorPace(0);
  let now = 1000;
  for (let i = 1; i <= frames; i++) {
    now += FRAME_MS;
    pace.moved((speed * i) / 60, now);
  }
  return { pace, now };
}

describe('cursorPace', () => {
  it('learns the speed of steady playback', () => {
    const { pace, now } = play(0.04, 60);
    expect(pace.speedAt(now)).toBeCloseTo(0.04, 3);
  });

  it('treats a jump along the slider as a new place, not a speed', () => {
    const { pace, now } = play(0.04, 60);
    pace.moved(0.8, now + FRAME_MS);
    expect(pace.speedAt(now + FRAME_MS)).toBe(0);
  });

  it('forgets the speed when the cursor rests', () => {
    const { pace, now } = play(0.04, 60);
    expect(pace.speedAt(now + 200)).toBe(0);
    expect(pace.sinceMoved(now + 200)).toBeCloseTo(200);
  });
});
