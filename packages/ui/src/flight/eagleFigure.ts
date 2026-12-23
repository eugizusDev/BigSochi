// The golden eagle of the game, pre-rendered from the same rig: frame 0 soars,
// frames 1-11 are one wingbeat. A sprite keeps a second WebGL context and the
// 3D engine off a page that already runs a map.
const SHEET = { url: '/map/eagle-v1/flight.webp', cols: 4, rows: 3 } as const;
const SOAR = 0;
// Level wings on the way down: the frame closest to soaring, so a beat can
// begin and end there without a jump.
const LEVEL = 4;
const FIRST_BEAT = 1;
const LAST_BEAT = 11;
const FRAMES_PER_SECOND = 24;

export type EagleFigure = {
  /** Advances the wings; returns false once they are spread and still. */
  readonly beat: (dtS: number, working: boolean) => boolean;
  readonly place: (x: number, y: number, bank: number, scale: number) => void;
  readonly castShadow: (x: number, y: number, scale: number) => void;
  readonly remove: () => void;
};

const MAX_BANK_DEG = 30;

export function createEagle(host: HTMLElement): EagleFigure {
  const shadow = document.createElement('div');
  shadow.className = 'eagle-shadow';
  const root = document.createElement('div');
  root.className = 'eagle';
  const bird = document.createElement('div');
  bird.className = 'eagle__bird';
  bird.style.backgroundImage = `url(${SHEET.url})`;
  bird.style.backgroundSize = `${SHEET.cols * 100}% ${SHEET.rows * 100}%`;
  root.append(bird);
  for (const element of [shadow, root]) {
    element.setAttribute('aria-hidden', 'true');
    host.append(element);
  }

  let frame: number = SOAR;
  let clock = 0;
  const show = (next: number) => {
    if (next === frame && bird.style.backgroundPosition) return;
    frame = next;
    const x = (frame % SHEET.cols) / (SHEET.cols - 1);
    const y = Math.floor(frame / SHEET.cols) / (SHEET.rows - 1);
    bird.style.backgroundPosition = `${x * 100}% ${y * 100}%`;
  };
  show(SOAR);

  return {
    beat(dtS, working) {
      if (frame === SOAR) {
        if (!working) return false;
        clock = 0;
        show(LEVEL);
        return true;
      }
      clock += dtS;
      while (clock >= 1 / FRAMES_PER_SECOND) {
        clock -= 1 / FRAMES_PER_SECOND;
        if (frame === LEVEL && !working) {
          show(SOAR);
          return false;
        }
        show(frame === LAST_BEAT ? FIRST_BEAT : frame + 1);
      }
      return true;
    },
    place(x, y, bank, scale) {
      root.style.transform =
        `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) ` +
        `rotate(${(bank * MAX_BANK_DEG).toFixed(1)}deg) scale(${scale.toFixed(3)})`;
    },
    castShadow(x, y, scale) {
      shadow.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
    },
    remove() {
      root.remove();
      shadow.remove();
    },
  };
}
