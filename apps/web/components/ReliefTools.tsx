'use client';

import { useEffect, useState } from 'react';
import type { BasemapId } from '@bigsochi/domain';
import { canRender3d } from './hero3d/capability';

export type ReliefToolsProps = {
  readonly basemap: BasemapId;
  readonly tilt: boolean;
  readonly contours: boolean;
  readonly section: boolean;
  readonly sun: boolean;
  readonly onTilt: (on: boolean) => void;
  readonly onContours: (on: boolean) => void;
  readonly onSection: (on: boolean) => void;
  readonly onSun: (on: boolean) => void;
};

export function ReliefTools(props: ReliefToolsProps) {
  const { basemap, tilt, contours, section, sun } = props;
  const { onTilt, onContours, onSection, onSun } = props;
  // Decided after mount: the server cannot know the device, and a mismatch
  // would make React rebuild the controls.
  const [tiltable, setTiltable] = useState(false);
  useEffect(() => setTiltable(canRender3d()), []);
  // On a phone the tools fold behind one button. The row starts open when
  // a shared link has switched something on.
  const active = tilt || contours || section || sun;
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? active;
  const printedContours = basemap === 'terrain';

  return (
    <div className={`relief-tools${open ? ' relief-tools--open' : ''}`}>
      <button
        type="button"
        className="relief-tools__more"
        aria-expanded={open}
        aria-controls="relief-tools-row"
        aria-label={open ? 'Свернуть инструменты рельефа' : undefined}
        onClick={() => setChosen(!open)}
      >
        {/* The open row needs the width of the word. */}
        {open ? <span aria-hidden="true">×</span> : 'Рельеф'}
      </button>
      <div
        id="relief-tools-row"
        className="relief-tools__row"
        role="group"
        aria-label="Инструменты рельефа"
      >
        {tiltable && (
          <button
            type="button"
            aria-pressed={tilt}
            title="Объёмный рельеф. Правая кнопка мыши или два пальца — наклон и поворот"
            onClick={() => onTilt(!tilt)}
          >
            3D
          </button>
        )}
        <button
          type="button"
          aria-pressed={contours && !printedContours}
          disabled={printedContours}
          title={
            printedContours
              ? 'На слое «Рельеф» горизонтали уже нарисованы'
              : 'Линии равной высоты: через 100 м, вблизи через 50 и 20 м'
          }
          onClick={() => onContours(!contours)}
        >
          Горизонтали
        </button>
        <button
          type="button"
          aria-pressed={section}
          title="Профиль склона между двумя любыми точками, без маршрута"
          onClick={() => onSection(!section)}
        >
          Срез
        </button>
        <button
          type="button"
          aria-pressed={sun}
          title="Какие склоны в тени хребтов в выбранный день и час"
          onClick={() => onSun(!sun)}
        >
          Солнце
        </button>
      </div>
    </div>
  );
}
