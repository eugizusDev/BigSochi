'use client';

import { useEffect, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BASEMAPS, isBasemapOfflineCapable, type BasemapId } from '@bigsochi/domain';
import { MOTION } from '@bigsochi/ui';
import { useOfflineArchive } from '../lib/useOfflineArchive';
import { BasemapIcon } from './BasemapIcon';
import { ReliefPack } from './ReliefPack';

const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1).replace('.', ',');

export type MapControlsProps = {
  readonly basemap: BasemapId;
  readonly onBasemapChange: (id: BasemapId) => void;
  readonly tilesUrl: string;
  readonly online: boolean;
  readonly children?: ReactNode;
};

export function MapControls({
  basemap,
  onBasemapChange,
  tilesUrl,
  online,
  children,
}: MapControlsProps) {
  const { status, download, clear } = useOfflineArchive('tiles', tilesUrl);

  useEffect(() => {
    if (!online && !isBasemapOfflineCapable(basemap)) onBasemapChange('schematic');
  }, [online, basemap, onBasemapChange]);

  const pct =
    status.kind === 'downloading' && status.total > 0
      ? Math.round((status.received / status.total) * 100)
      : 0;

  return (
    <div className="mapctl">
      <div className="mapctl__layers" role="radiogroup" aria-label="Слой карты">
        {BASEMAPS.map((b) => {
          const disabled = !online && !b.offlineCapable;
          return (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={basemap === b.id}
              disabled={disabled}
              title={disabled ? 'Недоступно офлайн' : b.hint}
              className={`layerbtn${basemap === b.id ? ' layerbtn--active' : ''}`}
              onClick={() => onBasemapChange(b.id)}
            >
              {basemap === b.id && (
                <motion.span
                  layoutId="layer-pill"
                  className="layerbtn__pill"
                  transition={MOTION.spring.micro}
                />
              )}
              <span className="layerbtn__label">
                <BasemapIcon id={b.id} />
                <span>{b.label}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mapctl__offline">
        <AnimatePresence mode="wait" initial={false}>
          {status.kind === 'downloading' ? (
            <motion.div
              key="dl"
              className="offline offline--busy"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <span className="offline__bar" aria-hidden="true">
                <motion.span
                  className="offline__fill"
                  style={{ width: '100%', transformOrigin: 'left' }}
                  animate={{ scaleX: pct / 100 }}
                  transition={{ duration: 0.2 }}
                />
              </span>
              <span className="offline__text">Скачиваем {pct}%</span>
            </motion.div>
          ) : status.kind === 'ready' ? (
            <motion.div
              key="ready"
              className="offline offline--ready"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <span className="offline__dot" aria-hidden="true" />
              <span className="offline__text" role="status">
                {online ? 'Офлайн-карта' : 'Без сети ·'} {mb(status.bytes)}&nbsp;МБ
              </span>
              <button type="button" className="offline__clear" onClick={clear}>
                Удалить
              </button>
            </motion.div>
          ) : status.kind === 'error' ? (
            <motion.button
              key="err"
              type="button"
              className="offline offline--error"
              onClick={download}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              Не скачалось - повторить
            </motion.button>
          ) : (
            <motion.button
              key="idle"
              type="button"
              className="offline offline--idle"
              aria-label="Скачать карту офлайн"
              title="Скачать схему Сочи и обзор 400 км для работы без сети"
              onClick={download}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              whileHover={{ y: -1 }}
              transition={MOTION.spring.micro}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
              </svg>
              <span>Скачать карту офлайн</span>
            </motion.button>
          )}
        </AnimatePresence>
        {status.kind === 'ready' && <ReliefPack online={online} />}
      </div>

      <AnimatePresence>
        {!online && status.kind !== 'ready' && (
          <motion.p
            className="mapctl__offline-note"
            role="status"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            Нет сети. Доступна только схема.
          </motion.p>
        )}
      </AnimatePresence>
      {children}
    </div>
  );
}
