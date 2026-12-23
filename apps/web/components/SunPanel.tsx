'use client';

import { useEffect, useState, type CSSProperties } from 'react';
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

const SPEECH_REST_MS = 700;
const { from, to, step } = SUN_HOURS;
const share = (hour: number) => `${(((hour - from) / (to - from)) * 100).toFixed(2)}%`;

function verdict({ sun, moment, route }: SunPanelProps): string {
  if (sun.mapFailed || sun.route?.status === 'failed')
    return 'Рельеф не загрузился. Проверьте сеть и сдвиньте время.';
  if (route && sun.route?.status === 'loading') return 'Считаем тени на маршруте…';
  if (route && sun.route?.status === 'ready') {
    const { durationS, distanceM } = route;
    // Its own time, so that start and shade always belong together.
    const { stretches, moment: at } = sun.route;
    return sunSummary({ startHour: at.hour, durationS, distanceM, stretches });
  }
  if (moment.hour < sun.rise) return 'Солнце ещё не взошло.';
  if (moment.hour > sun.set) return 'Солнце уже село.';
  return 'Тёмным показаны склоны, которых солнце сейчас не касается.';
}

/** Follows a value once it has rested: a reader must not hear every slider step. */
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), SPEECH_REST_MS);
    return () => window.clearTimeout(timer);
  }, [value]);
  return settled;
}

type DayFieldProps = { readonly day: string; readonly onChange: (day: string) => void };

/** Typing a year passes through 0002 and 0020: those stay in the field. */
function DayField({ day, onChange }: DayFieldProps) {
  const [draft, setDraft] = useState(day);
  useEffect(() => setDraft(day), [day]);
  return (
    <input
      type="date"
      aria-label="Дата"
      value={draft}
      required
      min="1950-01-01"
      max="2099-12-31"
      onChange={(event) => {
        setDraft(event.target.value);
        if (isDay(event.target.value)) onChange(event.target.value);
      }}
      onBlur={() => setDraft(day)}
    />
  );
}

export function SunPanel(props: SunPanelProps) {
  const { sun, moment, route, onChange, onClose } = props;
  const track = { '--rise': share(sun.rise), '--set': share(sun.set) } as CSSProperties;
  const words = verdict(props);
  const spoken = useSettled(words);
  const label = route ? 'Старт' : 'Время';
  return (
    <section className="sun-panel" aria-label="Солнце и тени">
      <div className="sun-panel__when">
        {/* The slider itself reads this out. */}
        <span className="sun-panel__time" aria-hidden="true">
          <small>{label}</small> {clock(moment.hour)}
        </span>
        <DayField day={moment.day} onChange={(day) => onChange({ ...moment, day })} />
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
        <p className="sun-panel__verdict">{words}</p>
        <p className="sr-only" role="status">
          {spoken}
        </p>
        <p className="sun-panel__note">
          Только тень от рельефа: деревья, дома и облака не учтены. Восход и закат — для ровного
          горизонта.
        </p>
      </div>
    </section>
  );
}
