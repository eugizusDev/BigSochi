'use client';

import { useMemo } from 'react';
import {
  hasRelief,
  SectionChart,
  usePathLight,
  useTerrainSection,
  type LitPath,
  type SectionEnds,
  type SectionSample,
  type SunMoment,
} from '@bigsochi/ui';

export type SectionPanelProps = {
  readonly cut: SectionEnds | null;
  /** Shades the chart when the sun tool is on. */
  readonly sun: SunMoment | null;
  readonly onSwap: () => void;
  readonly onClose: () => void;
  readonly onCursor: (sample: SectionSample | null) => void;
};

const metres = (value: number) => Math.round(value).toLocaleString('ru-RU');
const signed = (value: number) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${metres(Math.abs(value))}`;

function formatLength(lengthM: number): string {
  if (lengthM < 1000) return `${metres(lengthM)} м`;
  return `${(lengthM / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} км`;
}

const LIGHT_POINTS = 200;

const degrees = (pct: number) => Math.round((Math.atan(pct / 100) * 180) / Math.PI);

export function SectionPanel({ cut, sun, onSwap, onClose, onCursor }: SectionPanelProps) {
  const covered = cut === null || (hasRelief(cut.a) && hasRelief(cut.b));
  const sunny = sun !== null;
  const { status, section, coarse } = useTerrainSection(covered ? cut : null);
  const path = useMemo<LitPath | null>(() => {
    if (!sunny || !section) return null;
    const last = section.samples.length - 1;
    const count = Math.min(LIGHT_POINTS, last);
    const points = Array.from(
      { length: count + 1 },
      (_, i) => section.samples[Math.round((i / Math.max(1, count)) * last)]?.point,
    ).filter((point) => point !== undefined);
    return { points, durationS: 0 };
  }, [sunny, section]);
  const light = usePathLight(path, sun);
  const facts = useMemo(() => {
    if (!section) return [];
    return [
      ['По прямой', formatLength(section.lengthM)],
      ['Высоты', `${metres(section.minM)}–${metres(section.maxM)} м`],
      ['От A к B', `${signed(section.netM)} м`],
      ['Круче всего', `${Math.round(section.steepest.pct)} % · ${degrees(section.steepest.pct)}°`],
    ] as const;
  }, [section]);

  return (
    <section className="cut-panel" aria-label="Срез рельефа">
      <header className="cut-panel__head">
        <h2>Срез A—B</h2>
        <dl aria-live="polite">
          {facts.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <button type="button" onClick={onSwap} title="Посмотреть с другой стороны">
          Развернуть
        </button>
        <button type="button" onClick={onClose}>
          Закрыть
        </button>
      </header>
      {!covered ? (
        <p className="cut-panel__note" role="status">
          Здесь нет данных о высотах. Перенесите точки ближе к Сочи.
        </p>
      ) : status === 'failed' ? (
        <p className="cut-panel__note" role="alert">
          Рельеф не загрузился. Проверьте сеть и передвиньте любую точку.
        </p>
      ) : section ? (
        <SectionChart
          section={section}
          light={path && light.status === 'ready' ? light.stretches : undefined}
          onCursor={onCursor}
        />
      ) : (
        <p className="cut-panel__note" role="status">
          Считаем высоты…
        </p>
      )}
      <p className="cut-panel__source">
        Перетащите A и B или коснитесь карты.{' '}
        {coarse
          ? 'За пределами Большого Сочи рельеф грубый, около 200 м на точку.'
          : 'Рельеф 30 м: в лесу высота включает кроны, острые вершины бывают ниже реальных.'}
      </p>
    </section>
  );
}
