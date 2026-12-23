// How fast the shared cursor travels along the route, and when it last moved.
const STILL_MS = 150;
const SEEK_STEP = 0.03;
const SMOOTHING = 0.3;

export type CursorPace = {
  /** Progress per second; zero for a jump along the slider or after a pause. */
  readonly speedAt: (now: number) => number;
  readonly sinceMoved: (now: number) => number;
  readonly moved: (position: number, now: number) => void;
};

export function cursorPace(start: number): CursorPace {
  let position = start;
  let movedAt = 0;
  let speed = 0;
  return {
    speedAt: (now) => (now - movedAt > STILL_MS ? 0 : speed),
    sinceMoved: (now) => now - movedAt,
    moved(next, now) {
      const step = next - position;
      const elapsedS = (now - movedAt) / 1000;
      const steady = step > 0 && step < SEEK_STEP && elapsedS > 0.001 && elapsedS < 0.5;
      speed = steady ? speed + (step / elapsedS - speed) * SMOOTHING : 0;
      position = next;
      movedAt = now;
    },
  };
}
