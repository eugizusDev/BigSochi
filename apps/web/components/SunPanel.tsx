'use client';

import type { CSSProperties } from 'react';
import type { ComputedRoute } from '@bigsochi/domain';
import type { SunMoment } from '@bigsochi/ui';
import { isDay, SUN_HOURS } from '../lib/sunMoment';
import { clock, sunSummary } from '../lib/sunSummary';
import type { SunTools } from '../lib/useSunTools';

export type SunPanelProps = {
  readonly sun: SunTools;
  readonly moment: SunMoment;
  readonly route: ComputedRoute | null;
  readonly onChange: (moment: SunMoment) => void;
  readonly onClose: () => void;
};

const { from, to, step } = SUN_HOURS;
const share = (hour: number) => `${(((hour - from) / (to - from)) * 100).toFixed(2)}%`;

function verdict({ sun, moment, route }: SunPanelProps): string {
  if (sun.mapFailed || sun.route?.status === 'failed')
    return 'Рельеф не загрузился. Проверьте сеть и сдвиньте время.';
  if (route && sun.route?.status === 'loading') return 'Считаем тени на маршруте…';
  if (route && sun.route?.status === 'ready') {
    const { durationS, distanceM } = route;
    const { stretches } = sun.route;
    return sunSummary({ startHour: moment.hour, durationS, distanceM, stretches });
  }
  if (moment.hour < sun.rise) return 'Солнце ещё не взошло.';
  if (moment.hour > sun.set) return 'Солнце уже село.';
  return 'Тёмным показаны склоны, которых солнце сейчас не касается.';
}

export function SunPanel(props: SunPanelProps) {
  const { sun, moment, route, onChange, onClose } = props;
  const track = { '--rise': share(sun.rise), '--set': share(sun.set) } as CSSProperties;
  const label = route ? 'Старт' : 'Время';
  return (
    <section className="sun-panel" aria-label="Солнце и тени">
      <div className="sun-panel__when">
        <output className="sun-panel__time" htmlFor="sun-hour">
          <small>{label}</small> {clock(moment.hour)}
        </output>
        <input
          type="date"
          aria-label="Дата"
          value={moment.day}
          required
          min="1950-01-01"
          max="2099-12-31"
          onChange={(event) => {
            // Half-typed dates arrive as an empty string: keep the last whole one.
            if (isDay(event.target.value)) onChange({ ...moment, day: event.target.value });
          }}
        />
      </div>
      <div className="sun-panel__slider" style={track}>
        <input
          id="sun-hour"
          type="range"
          aria-label={route ? 'Время старта' : 'Время суток'}
          aria-valuetext={clock(moment.hour)}
          min={from}
          max={to}
          step={step}
          value={moment.hour}
          onChange={(event) => onChange({ ...moment, hour: Number(event.target.value) })}
        />
        <span className="sun-panel__rise">восход {clock(sun.rise)}</span>
        <span className="sun-panel__set">закат {clock(sun.set)}</span>
      </div>
      <button type="button" className="sun-panel__close" aria-label="Закрыть" onClick={onClose}>
        <span className="sun-panel__close-word">Закрыть</span>
        <span className="sun-panel__close-sign" aria-hidden="true">
          ×
        </span>
      </button>
      <div className="sun-panel__words">
        <p className="sun-panel__verdict" role="status">
          {verdict(props)}
        </p>
        <p className="sun-panel__note">
          Только тень от рельефа: деревья, дома и облака не учтены. Восход и закат — для ровного
          горизонта.
        </p>
      </div>
    </section>
  );
}
